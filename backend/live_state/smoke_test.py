"""Explicit CloudShell test: writes only unassigned node-98 latest state.
Direct Lambda invocations test DynamoDB conditions, not MQTT/rule delivery.
Leaves its marked test item for inspection. Refuses any pre-existing node-98 data.
"""
import json
import time
import uuid
import boto3


def main():
    session=boto3.Session(region_name='us-east-2')
    ddb=session.resource('dynamodb');device='node-98'
    for name in ('mis_devices','mis_device_state'):
        if ddb.Table(name).get_item(Key={'deviceId':device},ConsistentRead=True).get('Item'):
            raise SystemExit('node-98 already exists; stop and choose a reviewed test device')
    if ddb.Table('mis_telemetry').query(KeyConditionExpression='deviceId = :d',ExpressionAttributeValues={':d':device},Limit=1,ConsistentRead=True).get('Items'):
        raise SystemExit('node-98 has historical data; stop rather than reuse it')
    outputs=session.client('cloudformation').describe_stacks(StackName='mis-live-state')['Stacks'][0]['Outputs']
    function=next(o['OutputValue'] for o in outputs if o['OutputKey']=='FunctionName')
    client=session.client('lambda');stamp=int(time.time()*1000)-10000;marker=str(uuid.uuid4())
    cases=[('first',stamp,24,'updated'),('older',stamp-1000,10,'ignored_not_newer'),('duplicate',stamp,11,'ignored_not_newer'),('newer',stamp+1000,25,'updated')]
    for name,ts,temp,expected in cases:
        event={'v':1,'kind':'telemetry','source':'live','deviceId':device,'gatewayId':'gw-mock','ts':ts,'ingestedAt':int(time.time()*1000),'testRunId':marker,'readings':{'temperatureC':temp,'humidityPct':45},'state':{'mode':'auto','output':'off'}}
        result=client.invoke(FunctionName=function,InvocationType='RequestResponse',Payload=json.dumps(event).encode())
        body=json.loads(result['Payload'].read())
        if result.get('FunctionError') or body.get('status')!=expected:
            raise SystemExit(f'FAIL {name}: {body}')
        current=ddb.Table('mis_device_state').get_item(Key={'deviceId':device},ConsistentRead=True)['Item']
        expected_ts=stamp+1000 if name=='newer' else stamp
        expected_temp=25 if name=='newer' else 24
        if current.get('testRunId')!=marker or current['ts']!=expected_ts or current['readings']['temperatureC']!=expected_temp:
            raise SystemExit(f'FAIL {name}: stored state did not match expected result')
        print(f'PASS {name}: {expected}')
    print('Conditional writer verified in AWS. Marked node-98 state retained; nodes 01/02 untouched. MQTT path still needs observation after rule switch.')

if __name__=='__main__':main()

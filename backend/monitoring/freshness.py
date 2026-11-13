"""Read-only node freshness monitor. The scheduled event never supplies device IDs."""
import json
import os
import time
from decimal import Decimal

NODES=('node-01','node-02')
THRESHOLD_MS=300000


def classify(registry, sample, now):
    gateway=registry.get('gatewayId')
    if not isinstance(gateway,str) or not gateway:
        return {'stale':1,'reason':'no_assigned_gateway'}
    if not sample:
        return {'stale':1,'reason':'no_reading'}
    if sample.get('gatewayId')!=gateway:
        return {'stale':1,'reason':'gateway_mismatch'}
    if sample.get('source')!='live':
        return {'stale':1,'reason':'not_live'}
    ts=sample.get('ts')
    if (isinstance(ts,bool) or not isinstance(ts,(int,Decimal))
            or (isinstance(ts,Decimal) and (not ts.is_finite() or ts!=ts.to_integral_value()))
            or ts<=0 or ts>now+60000):
        return {'stale':1,'reason':'invalid_timestamp'}
    age=max(0,now-int(ts))
    return {'stale':int(age>THRESHOLD_MS),'reason':'old_reading' if age>THRESHOLD_MS else 'fresh','ageSeconds':age//1000}


def clients():
    import boto3
    ddb=boto3.resource('dynamodb')
    return ddb.Table('mis_devices'),ddb.Table('mis_device_state'),boto3.client('cloudwatch')


def handler(event, context):
    registry,states,cw=clients()
    results={}
    # Strong reads: a previous gateway's fresh row must not mask a reassignment.
    for device in NODES:
        assignment=registry.get_item(Key={'deviceId':device},ConsistentRead=True).get('Item',{})
        sample=states.get_item(Key={'deviceId':device},ConsistentRead=True).get('Item',{})
        results[device]=classify(assignment,sample,int(time.time()*1000))
    dimension={'Name':'Monitor','Value':os.environ['MONITOR_NAME']}
    metrics=[{'MetricName':'NodeStale','Dimensions':[dimension,{'Name':'DeviceId','Value':device}],
              'Value':result['stale'],'Unit':'Count'} for device,result in results.items()]
    metrics.append({'MetricName':'CheckSucceeded','Dimensions':[dimension],'Value':1,'Unit':'Count'})
    # No heartbeat is emitted on any failed read. A failed metric publish raises too.
    cw.put_metric_data(Namespace='MIS/Freshness',MetricData=metrics)
    print(json.dumps({'nodes':results,'status':'checked'}))
    return {'nodes':results,'thresholdSeconds':THRESHOLD_MS//1000}

"""Back up and prepare the existing rule; apply only on explicit --apply.
No CloudFormation adoption and no edits to history, SQL, or error handling.
"""
import argparse
import copy
import json
import subprocess
from pathlib import Path

SQL="SELECT *, 'live' AS source, timestamp() AS ingestedAt FROM 'mis/+/nodes/+/telemetry' WHERE kind = 'telemetry' AND deviceId = topic(4) AND gatewayId = topic(2)"
FIELDS=('sql','description','actions','ruleDisabled','awsIotSqlVersion','errorAction')

def aws(*args):
    return json.loads(subprocess.check_output(['aws',*args,'--region','us-east-2','--output','json','--no-cli-pager'],text=True) or '{}')

def payload(rule):
    return {k:rule[k] for k in FIELDS if k in rule}

def replacement(rule, arn):
    if rule.get('sql') != SQL or rule.get('ruleDisabled') is not False or rule.get('awsIotSqlVersion')!='2016-03-23':
        raise ValueError('Rule differs from reviewed active SQL/version; inspect before proceeding')
    actions=rule.get('actions',[])
    tables=[a.get('dynamoDBv2',{}).get('putItem',{}).get('tableName') for a in actions]
    if len(actions)!=2 or sorted(tables,key=str)!=['mis_device_state','mis_telemetry']:
        raise ValueError('Expected exactly the existing history and state DynamoDB actions')
    result=copy.deepcopy(payload(rule))
    result['actions']=[{'lambda':{'functionArn':arn}} if a.get('dynamoDBv2',{}).get('putItem',{}).get('tableName')=='mis_device_state' else a for a in result['actions']]
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--apply',action='store_true')
    args=parser.parse_args()
    before=Path('mis-live.before.json');after=Path('mis-live.after.json')
    if not args.apply:
        if before.exists() or after.exists():
            raise SystemExit('Backup/prepared files already exist; preserve and inspect them before rerunning')
        stack=aws('cloudformation','describe-stacks','--stack-name','mis-live-state')['Stacks'][0]
        if stack['StackStatus'] not in ('CREATE_COMPLETE','UPDATE_COMPLETE'):
            raise SystemExit('State-writer stack is not ready')
        arn=next(o['OutputValue'] for o in stack['Outputs'] if o['OutputKey']=='FunctionArn')
        rule=aws('iot','get-topic-rule','--rule-name','mis_live')['rule']
        updated=replacement(rule,arn)
        before.write_text(json.dumps(payload(rule),indent=2)+'\n')
        after.write_text(json.dumps(updated,indent=2)+'\n')
        print('Prepared mis-live.before.json (rollback) and mis-live.after.json. No AWS rule changed.')
    else:
        original=json.loads(before.read_text());updated=json.loads(after.read_text())
        current=payload(aws('iot','get-topic-rule','--rule-name','mis_live')['rule'])
        if current!=original:
            raise SystemExit('Rule changed since backup; refusing to overwrite it')
        stack=aws('cloudformation','describe-stacks','--stack-name','mis-live-state')['Stacks'][0]
        if stack['StackStatus'] not in ('CREATE_COMPLETE','UPDATE_COMPLETE'):
            raise SystemExit('State-writer stack is not ready')
        arn=next(o['OutputValue'] for o in stack['Outputs'] if o['OutputKey']=='FunctionArn')
        if updated!=replacement(original,arn):
            raise SystemExit('Prepared rule differs from the reviewed transformation')
        aws('iot','replace-topic-rule','--rule-name','mis_live','--topic-rule-payload','file://mis-live.after.json')
        verified=payload(aws('iot','get-topic-rule','--rule-name','mis_live')['rule'])
        if verified!=updated:
            raise SystemExit('Rule verification failed; inspect and use rollback if needed')
        print('Verified: history action preserved; latest state now uses the conditional Lambda.')

if __name__=='__main__':main()

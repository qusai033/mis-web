"""Discover existing resources; deploy only with --deploy. Run in CloudShell."""
import argparse
import json
import re
import subprocess
from pathlib import Path

REGION='us-east-2'

def aws(*args):
    return json.loads(subprocess.check_output(['aws',*args,'--region',REGION,'--output','json','--no-cli-pager'],text=True) or '{}')

def physical(stack,logical,kind):
    item=aws('cloudformation','describe-stack-resource','--stack-name',stack,'--logical-resource-id',logical)['StackResourceDetail']
    if item['ResourceType']!=kind or item['ResourceStatus'] not in ('CREATE_COMPLETE','UPDATE_COMPLETE'):
        raise RuntimeError(f'{stack}/{logical} is not a ready {kind}')
    return item['PhysicalResourceId']

def discover():
    for stack in ('mis-live-state','mis-read-api'):
        status=aws('cloudformation','describe-stacks','--stack-name',stack)['Stacks'][0]['StackStatus']
        if status not in ('CREATE_COMPLETE','UPDATE_COMPLETE','UPDATE_ROLLBACK_COMPLETE'):
            raise RuntimeError(f'{stack} is not stable: {status}')
    state=physical('mis-live-state','Function','AWS::Lambda::Function')
    api=physical('mis-read-api','Function','AWS::Lambda::Function')
    api_id=physical('mis-read-api','Api','AWS::ApiGatewayV2::Api')
    queue_url=physical('mis-live-state','Failures','AWS::SQS::Queue')
    queue_arn=aws('sqs','get-queue-attributes','--queue-url',queue_url,'--attribute-names','QueueArn')['Attributes']['QueueArn']
    recovery=aws('lambda','get-function-configuration','--function-name','mis-recovery-ingest')
    if recovery.get('State')!='Active':raise RuntimeError('Recovery function is not active')
    return {'StateFunction':state,'RecoveryFunction':recovery['FunctionName'],'ApiFunction':api,'ApiId':api_id,'FailureQueueName':queue_arn.rsplit(':',1)[1]}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--deploy',action='store_true');parser.add_argument('--reuse-email',action='store_true');args=parser.parse_args()
    parameters=discover();print(json.dumps(parameters,indent=2))
    if not args.deploy:
        print('Read-only discovery complete. Use --deploy to create/update mis-monitoring and subscribe your chosen email.');return
    if args.reuse_email:
        stack=aws('cloudformation','describe-stacks','--stack-name','mis-monitoring')['Stacks'][0]
        email=next(p['ParameterValue'] for p in stack['Parameters'] if p['ParameterKey']=='AlertEmail')
        print('Reusing the existing monitoring email subscription.')
    else:
        email=input('Email address you control for AWS alerts: ').strip()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email):raise SystemExit('Invalid email address; nothing deployed')
    parameters['AlertEmail']=email
    subprocess.run(['aws','cloudformation','deploy','--stack-name','mis-monitoring','--template-file',str(Path(__file__).with_name('template.json')),'--parameter-overrides',*[f'{k}={v}' for k,v in parameters.items()],'--capabilities','CAPABILITY_IAM','--region',REGION,'--no-cli-pager'],check=True)
    print('Confirm the AWS SNS subscription email. Alarm creation alone does not verify email delivery.')

if __name__=='__main__':main()


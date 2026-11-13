"""Separate stack: creates the state writer; does not adopt or change mis_live."""
import json
from pathlib import Path

def template():
    sub=lambda s:{'Fn::Sub':s}
    get=lambda name:{'Fn::GetAtt':[name,'Arn']}
    return {'AWSTemplateFormatVersion':'2010-09-09','Description':'Conditional latest live state writer',
      'Resources':{
        'Logs':{'Type':'AWS::Logs::LogGroup','Properties':{'RetentionInDays':14}},
        'Failures':{'Type':'AWS::SQS::Queue','Properties':{'MessageRetentionPeriod':1209600,'SqsManagedSseEnabled':True}},
        'Role':{'Type':'AWS::IAM::Role','Properties':{
          'AssumeRolePolicyDocument':{'Version':'2012-10-17','Statement':[{'Effect':'Allow','Principal':{'Service':'lambda.amazonaws.com'},'Action':'sts:AssumeRole'}]},
          'Policies':[{'PolicyName':'WriteLatestState','PolicyDocument':{'Version':'2012-10-17','Statement':[
            {'Effect':'Allow','Action':['dynamodb:PutItem'],'Resource':sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_device_state')},
            {'Effect':'Allow','Action':['logs:CreateLogStream','logs:PutLogEvents'],'Resource':get('Logs')},
            {'Effect':'Allow','Action':['sqs:SendMessage'],'Resource':get('Failures')}]}}]}},
        'Function':{'Type':'AWS::Lambda::Function','Properties':{'Runtime':'python3.12','Handler':'index.handler','Timeout':15,'MemorySize':128,'Role':get('Role'),'Environment':{'Variables':{'STATE_TABLE':'mis_device_state'}},'LoggingConfig':{'LogGroup':{'Ref':'Logs'}},'Code':{'ZipFile':Path(__file__).with_name('handler.py').read_text()}}},
        'InvokeConfig':{'Type':'AWS::Lambda::EventInvokeConfig','Properties':{'FunctionName':{'Ref':'Function'},'Qualifier':'$LATEST','MaximumRetryAttempts':2,'MaximumEventAgeInSeconds':3600,'DestinationConfig':{'OnFailure':{'Destination':get('Failures')}}}},
        'Permission':{'Type':'AWS::Lambda::Permission','Properties':{'FunctionName':{'Ref':'Function'},'Action':'lambda:InvokeFunction','Principal':'iot.amazonaws.com','SourceAccount':{'Ref':'AWS::AccountId'},'SourceArn':sub('arn:${AWS::Partition}:iot:${AWS::Region}:${AWS::AccountId}:rule/mis_live')}}},
      'Outputs':{'FunctionArn':{'Value':get('Function')},'FunctionName':{'Value':{'Ref':'Function'}},'LogGroup':{'Value':{'Ref':'Logs'}},'FailureQueueUrl':{'Value':{'Ref':'Failures'}}}}

if __name__=='__main__':
    Path(__file__).with_name('template.json').write_text(json.dumps(template(),indent=2)+'\n')

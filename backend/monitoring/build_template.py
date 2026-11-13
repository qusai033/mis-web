"""Monitoring-only stack: no changes to functions, rules or telemetry tables."""
import json
from pathlib import Path


def template():
    ref=lambda name:{'Ref':name}
    sub=lambda value:{'Fn::Sub':value}
    resources={
      'Alerts':{'Type':'AWS::SNS::Topic'},
      'Email':{'Type':'AWS::SNS::Subscription','Properties':{'TopicArn':ref('Alerts'),'Protocol':'email','Endpoint':ref('AlertEmail')}},
      'TopicPolicy':{'Type':'AWS::SNS::TopicPolicy','Properties':{'Topics':[ref('Alerts')],'PolicyDocument':{'Version':'2012-10-17','Statement':[{'Sid':'CloudWatchAlarms','Effect':'Allow','Principal':{'Service':'cloudwatch.amazonaws.com'},'Action':'sns:Publish','Resource':ref('Alerts'),'Condition':{'StringEquals':{'aws:SourceAccount':ref('AWS::AccountId')},'ArnLike':{'aws:SourceArn':sub('arn:${AWS::Partition}:cloudwatch:${AWS::Region}:${AWS::AccountId}:alarm:${AWS::StackName}-*')}}}]}}}
    }
    def alarm(logical,namespace,metric,dimensions,description,stat='Sum'):
        resources[logical]={'Type':'AWS::CloudWatch::Alarm','DependsOn':'TopicPolicy','Properties':{
          'AlarmName':sub('${AWS::StackName}-'+logical),'AlarmDescription':description,
          'Namespace':namespace,'MetricName':metric,'Dimensions':dimensions,
          'Statistic':stat,'Period':60,'EvaluationPeriods':1,'DatapointsToAlarm':1,
          'Threshold':1,'ComparisonOperator':'GreaterThanOrEqualToThreshold',
          'TreatMissingData':'notBreaching','AlarmActions':[ref('Alerts')],'OKActions':[ref('Alerts')]}}
    for prefix,param in [('State','StateFunction'),('Recovery','RecoveryFunction'),('Api','ApiFunction')]:
        dims=[{'Name':'FunctionName','Value':ref(param)}]
        alarm(prefix+'Errors','AWS/Lambda','Errors',dims,'Unhandled Lambda execution failure; inspect function logs.')
        alarm(prefix+'Throttles','AWS/Lambda','Throttles',dims,'Lambda invocation throttled; inspect concurrency and retries.')
    for metric in ('DestinationDeliveryFailures','AsyncEventsDropped'):
        alarm('State'+metric,'AWS/Lambda',metric,[{'Name':'FunctionName','Value':ref('StateFunction')}],'State-writer async delivery failure or dropped event; inspect function logs and failure destination.')
    alarm('StateFailureQueue','AWS/SQS','ApproximateNumberOfMessagesVisible',[{'Name':'QueueName','Value':ref('FailureQueueName')}],'Unprocessed failed state events. Inspect queue records before retrying; do not purge as a fix.','Maximum')
    alarm('ApiServerErrors','AWS/ApiGateway','5xx',[{'Name':'ApiId','Value':ref('ApiId')}],'HTTP API server error, including handled Lambda 500 responses; inspect API Lambda logs.')
    alarm('NotificationTest','MIS/MonitoringTest','TestOnly',[],'TEST ONLY: notification-path test; no production component was failed.')
    resources.update({
      'FreshnessLogs':{'Type':'AWS::Logs::LogGroup','Properties':{'RetentionInDays':14}},
      'FreshnessRole':{'Type':'AWS::IAM::Role','Properties':{
        'AssumeRolePolicyDocument':{'Version':'2012-10-17','Statement':[{'Effect':'Allow','Principal':{'Service':'lambda.amazonaws.com'},'Action':'sts:AssumeRole'}]},
        'Policies':[{'PolicyName':'ReadFreshnessPublishMetrics','PolicyDocument':{'Version':'2012-10-17','Statement':[
          {'Effect':'Allow','Action':['dynamodb:GetItem'],'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/'+t) for t in ('mis_devices','mis_device_state')],
           'Condition':{'ForAllValues:StringEquals':{'dynamodb:LeadingKeys':['node-01','node-02']}}},
          {'Effect':'Allow','Action':['cloudwatch:PutMetricData'],'Resource':'*','Condition':{'StringEquals':{'cloudwatch:namespace':'MIS/Freshness'}}},
          {'Effect':'Allow','Action':['logs:CreateLogStream','logs:PutLogEvents'],'Resource':{'Fn::GetAtt':['FreshnessLogs','Arn']}}
        ]}}]}},
      'FreshnessFunction':{'Type':'AWS::Lambda::Function','Properties':{
        'Runtime':'python3.12','Handler':'index.handler','Timeout':20,'MemorySize':128,
        'Role':{'Fn::GetAtt':['FreshnessRole','Arn']},'LoggingConfig':{'LogGroup':ref('FreshnessLogs')},
        'Environment':{'Variables':{'MONITOR_NAME':ref('AWS::StackName')}},
        'Code':{'ZipFile':Path(__file__).with_name('freshness.py').read_text()}}},
      'FreshnessSchedule':{'Type':'AWS::Events::Rule','Properties':{
        'ScheduleExpression':'rate(1 minute)','State':'ENABLED','Targets':[{'Id':'CheckNodes','Arn':{'Fn::GetAtt':['FreshnessFunction','Arn']},'RetryPolicy':{'MaximumEventAgeInSeconds':60,'MaximumRetryAttempts':0}}]}},
      'FreshnessPermission':{'Type':'AWS::Lambda::Permission','Properties':{
        'FunctionName':ref('FreshnessFunction'),'Action':'lambda:InvokeFunction','Principal':'events.amazonaws.com',
        'SourceAccount':ref('AWS::AccountId'),'SourceArn':{'Fn::GetAtt':['FreshnessSchedule','Arn']}}},
      'FreshnessInvokeConfig':{'Type':'AWS::Lambda::EventInvokeConfig','Properties':{
        'FunctionName':ref('FreshnessFunction'),'Qualifier':'$LATEST','MaximumRetryAttempts':0,'MaximumEventAgeInSeconds':60}}
    })
    monitor=[{'Name':'Monitor','Value':ref('AWS::StackName')}]
    for suffix,device in [('01','node-01'),('02','node-02')]:
        name='Node'+suffix+'Stale'
        alarm(name,'MIS/Freshness','NodeStale',monitor+[{'Name':'DeviceId','Value':device}],
              device+': live measurement is over five minutes old, missing, invalid or from a different gateway. Inspect freshness logs; sensor/network/root cause is not determined.','Maximum')
        resources[name]['Properties']['TreatMissingData']='missing'
    alarm('FreshnessCheckMissing','MIS/Freshness','CheckSucceeded',monitor,
          'Freshness checker is not publishing success metrics. Node status is unknown; inspect schedule, permissions and Lambda logs.','Maximum')
    resources['FreshnessCheckMissing']['Properties'].update(ComparisonOperator='LessThanThreshold',EvaluationPeriods=3,DatapointsToAlarm=3,TreatMissingData='breaching')
    alarm('FreshnessErrors','AWS/Lambda','Errors',[{'Name':'FunctionName','Value':ref('FreshnessFunction')}],'Freshness checker failed; inspect its logs.')
    return {'AWSTemplateFormatVersion' :'2010-09-09','Description':'MIS monitoring and email alerts; production resources unchanged',
      'Parameters':{**{p:{'Type':'String','MinLength':1} for p in ('StateFunction','RecoveryFunction','ApiFunction','FailureQueueName','ApiId')},'AlertEmail':{'Type':'String','AllowedPattern':r'[^\s@]+@[^\s@]+\.[^\s@]+','Description':'Address you control; confirm the SNS email subscription'}},
      'Resources':resources,'Outputs':{'AlertsTopicArn':{'Value':ref('Alerts')},'NotificationTestAlarm':{'Value':ref('NotificationTest')},'FreshnessFunctionName':{'Value':ref('FreshnessFunction')},'FreshnessLogGroup':{'Value':ref('FreshnessLogs')}}}

if __name__=='__main__':
    Path(__file__).with_name('template.json').write_text(json.dumps(template(),indent=2)+'\n')


"""Generate a self-contained CloudFormation template; does not call AWS."""
import json
from pathlib import Path

ref = lambda name: {'Ref': name}
sub = lambda value: {'Fn::Sub': value}
get = lambda name, field: {'Fn::GetAtt': [name, field]}

def template():
    resources = {
        'Api': {'Type': 'AWS::ApiGatewayV2::Api', 'Properties': {
            'Name': 'mis-read-api', 'ProtocolType': 'HTTP',
            'CorsConfiguration': {'AllowOrigins': [ref('WebsiteOrigin')], 'AllowMethods': ['GET', 'POST', 'OPTIONS'],
                                  'AllowHeaders': ['authorization', 'content-type'], 'MaxAge': 300}}},
        'Authorizer': {'Type': 'AWS::ApiGatewayV2::Authorizer', 'Properties': {
            'ApiId': ref('Api'), 'AuthorizerType': 'JWT', 'Name': 'CognitoAccessTokens',
            'IdentitySource': ['$request.header.Authorization'],
            'JwtConfiguration': {'Audience': [ref('ClientId')],
                                 'Issuer': sub('https://cognito-idp.${AWS::Region}.amazonaws.com/${UserPoolId}')}}},
        'Role': {'Type': 'AWS::IAM::Role', 'Properties': {
            'AssumeRolePolicyDocument': {'Version': '2012-10-17', 'Statement': [{'Effect': 'Allow',
                'Principal': {'Service': 'lambda.amazonaws.com'}, 'Action': 'sts:AssumeRole'}]},
            'Policies': [{'PolicyName': 'ReadAssignedDevices', 'PolicyDocument': {'Version': '2012-10-17', 'Statement': [
                {'Effect': 'Allow', 'Action': ['dynamodb:GetItem'], 'Resource': [sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_devices'), sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_device_state')]},
                {'Effect': 'Allow', 'Action': ['dynamodb:Query'], 'Resource': [sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_devices/index/ownerSub-index')]},
                {'Effect': 'Allow', 'Action': ['logs:CreateLogStream','logs:PutLogEvents'], 'Resource': [get('Logs','Arn')]}
            ]}}]}},
        'Function': {'Type': 'AWS::Lambda::Function', 'Properties': {
            'Runtime': 'python3.12', 'Handler': 'index.handler', 'Role': get('Role','Arn'), 'Timeout': 15, 'MemorySize': 128,
            'Environment': {'Variables': {'DEVICES_TABLE':'mis_devices','TELEMETRY_TABLE':'mis_telemetry','STATE_TABLE':'mis_device_state','CLIENT_ID':ref('ClientId'),'COMMANDS_TABLE':'mis_commands','IOT_ENDPOINT':'https://a2ds20sjbhaenl-ats.iot.us-east-2.amazonaws.com'}},
            'Code': {'ZipFile': Path(__file__).with_name('read_api.py').read_text()}}},
        'Logs': {'Type': 'AWS::Logs::LogGroup', 'Properties': {'RetentionInDays': 14}},
        'Integration': {'Type':'AWS::ApiGatewayV2::Integration','Properties': {'ApiId':ref('Api'),'IntegrationType':'AWS_PROXY',
            'IntegrationUri':get('Function','Arn'),'PayloadFormatVersion':'2.0','TimeoutInMillis':20000}},
        'Stage': {'Type':'AWS::ApiGatewayV2::Stage','Properties': {'ApiId':ref('Api'),'StageName':'$default','AutoDeploy':True,
            'DefaultRouteSettings':{'ThrottlingBurstLimit':20,'ThrottlingRateLimit':10}}},
        'Permission': {'Type':'AWS::Lambda::Permission','Properties': {'FunctionName':ref('Function'),'Action':'lambda:InvokeFunction',
            'Principal':'apigateway.amazonaws.com','SourceAccount':ref('AWS::AccountId'),
            'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/GET/devices*')}}
    }
    statements = resources['Role']['Properties']['Policies'][0]['PolicyDocument']['Statement']
    statements.extend([
        {'Effect':'Allow','Action':['dynamodb:UpdateItem'],'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_devices')]},
        {'Effect':'Allow','Action':['dynamodb:Query'],'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_telemetry')]},
        {'Effect':'Allow','Action':['dynamodb:GetItem','dynamodb:PutItem','dynamodb:UpdateItem'], 'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_commands')]},
        {'Effect':'Allow','Action':['dynamodb:ConditionCheckItem'],'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_devices')]},
        {'Effect':'Allow','Action':['iot:Publish'],'Resource':[sub('arn:${AWS::Partition}:iot:${AWS::Region}:${AWS::AccountId}:topic/mis/'+gateway+'/nodes/'+node+'/cmd') for gateway in ('gw-mock','gw-01') for node in ('node-01','node-02')]}
    ])
    resources['RegistrationPermission'] = {'Type':'AWS::Lambda::Permission','Properties':{'FunctionName':ref('Function'),'Action':'lambda:InvokeFunction','Principal':'apigateway.amazonaws.com','SourceAccount':ref('AWS::AccountId'),'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/POST/devices/register')}}
    resources['CommandPermission'] = {'Type':'AWS::Lambda::Permission','Properties':{'FunctionName':ref('Function'),'Action':'lambda:InvokeFunction','Principal':'apigateway.amazonaws.com','SourceAccount':ref('AWS::AccountId'),'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/POST/devices/*/commands')}}
    resources['Function']['Properties']['LoggingConfig'] = {'LogGroup':ref('Logs')}
    for name, route in [('RegistrationRoute','POST /devices/register'),('HistoryRoute','GET /devices/{deviceId}/history'),('DevicesRoute','GET /devices'),('StateRoute','GET /devices/{deviceId}/state'),('CommandRoute','POST /devices/{deviceId}/commands'),('CommandStatusRoute','GET /devices/{deviceId}/commands/{cmdId}')]:
        resources[name] = {'Type':'AWS::ApiGatewayV2::Route','Properties':{'ApiId':ref('Api'),'RouteKey':route,
            'Target':{'Fn::Join':['/', ['integrations',ref('Integration')]]},'AuthorizationType':'JWT','AuthorizerId':ref('Authorizer'),
            'AuthorizationScopes':['aws.cognito.signin.user.admin']}}
    for name, route, invoke, auth in (
        ('PublicReadings', 'GET /public/readings', 'GET/public/readings', 'NONE'),
        ('RemoveDevice', 'POST /devices/{deviceId}/remove', 'POST/devices/*/remove', 'JWT'),
    ):
        props = {'ApiId':ref('Api'), 'RouteKey':route, 'AuthorizationType':auth,
                 'Target':{'Fn::Join':['/', ['integrations',ref('Integration')]]}}
        if auth == 'JWT':
            props.update(AuthorizerId=ref('Authorizer'), AuthorizationScopes=['aws.cognito.signin.user.admin'])
        resources[name+'Route'] = {'Type':'AWS::ApiGatewayV2::Route','Properties':props}
        resources[name+'Permission'] = {'Type':'AWS::Lambda::Permission','Properties':{
            'FunctionName':ref('Function'),'Action':'lambda:InvokeFunction','Principal':'apigateway.amazonaws.com',
            'SourceAccount':ref('AWS::AccountId'),
            'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/'+invoke)}}
    resources.update({
        'AssistantLogs':{'Type':'AWS::Logs::LogGroup','Properties':{'RetentionInDays':14}},
        'AssistantQuota':{'Type':'AWS::DynamoDB::Table','Properties':{
            'BillingMode':'PAY_PER_REQUEST',
            'AttributeDefinitions':[{'AttributeName':'accountDay','AttributeType':'S'}],
            'KeySchema':[{'AttributeName':'accountDay','KeyType':'HASH'}],
            'TimeToLiveSpecification':{'AttributeName':'expiresAt','Enabled':True}}},
        'AssistantFailureAlarm':{'Type':'AWS::CloudWatch::Alarm','Properties':{
            'AlarmDescription':'Assistant retrieval, quota storage or model failures. Check the assistant log group.',
            'Namespace':'MIS/Assistant','MetricName':'Failures','Statistic':'Sum','Period':300,
            'EvaluationPeriods':1,'Threshold':3,'ComparisonOperator':'GreaterThanOrEqualToThreshold',
            'TreatMissingData':'notBreaching',
            'AlarmActions':{'Fn::If':['AssistantAlarmConfigured',[ref('AssistantAlarmTopicArn')],ref('AWS::NoValue')]}}},
        'AssistantRole':{'Type':'AWS::IAM::Role','Properties':{
            'AssumeRolePolicyDocument':{'Version':'2012-10-17','Statement':[{'Effect':'Allow','Principal':{'Service':'lambda.amazonaws.com'},'Action':'sts:AssumeRole'}]},
            'Policies':[{'PolicyName':'ReadDevicesAndInvokeModel','PolicyDocument':{'Version':'2012-10-17','Statement':[
                {'Effect':'Allow','Action':['dynamodb:GetItem'],'Resource':[sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/'+t) for t in ('mis_devices','mis_device_state')], 'Condition':{'ForAllValues:StringEquals':{'dynamodb:LeadingKeys':['node-01','node-02']}}},
                {'Effect':'Allow','Action':['dynamodb:UpdateItem'],'Resource':get('AssistantQuota','Arn')},
                {'Effect':'Allow','Action':['bedrock:InvokeModel'],'Resource':sub('arn:${AWS::Partition}:bedrock:us-east-1::foundation-model/amazon.nova-micro-v1:0')},
                {'Effect':'Allow','Action':['logs:CreateLogStream','logs:PutLogEvents'],'Resource':get('AssistantLogs','Arn')}
            ]}}]}},
        'AssistantFunction':{'Type':'AWS::Lambda::Function','Properties':{'Runtime':'python3.12','Handler':'index.handler','Timeout':28,'MemorySize':256,
            'Role':get('AssistantRole','Arn'),'LoggingConfig':{'LogGroup':ref('AssistantLogs')},'Environment':{'Variables':{
                'CLIENT_ID':ref('ClientId'),'ASSISTANT_QUOTA_TABLE':ref('AssistantQuota'),'ASSISTANT_DAILY_LIMIT':ref('AssistantDailyLimit')}},
            'Code':{'ZipFile':Path(__file__).with_name('assistant.py').read_text()}}},
        'AssistantIntegration':{'Type':'AWS::ApiGatewayV2::Integration','Properties':{'ApiId':ref('Api'),'IntegrationType':'AWS_PROXY','IntegrationUri':get('AssistantFunction','Arn'),'PayloadFormatVersion':'2.0','TimeoutInMillis':29000}},
        'AssistantRoute':{'Type':'AWS::ApiGatewayV2::Route','Properties':{'ApiId':ref('Api'),'RouteKey':'POST /assistant','Target':{'Fn::Join':['/',['integrations',ref('AssistantIntegration')]]},'AuthorizationType':'JWT','AuthorizerId':ref('Authorizer'),'AuthorizationScopes':['aws.cognito.signin.user.admin']}},
        'AssistantPermission':{'Type':'AWS::Lambda::Permission','Properties':{'FunctionName':ref('AssistantFunction'),'Action':'lambda:InvokeFunction','Principal':'apigateway.amazonaws.com','SourceAccount':ref('AWS::AccountId'),'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/POST/assistant')}}
    })
    resources['Stage']['Properties']['RouteSettings']={'POST /assistant':{'ThrottlingBurstLimit':2,'ThrottlingRateLimit':0.2}}
    resources.update({
        'RecoveryLogs': {'Type':'AWS::Logs::LogGroup','Properties':{'RetentionInDays':14}},
        'RecoveryRole': {'Type':'AWS::IAM::Role','Properties':{
            'AssumeRolePolicyDocument':{'Version':'2012-10-17','Statement':[{'Effect':'Allow','Principal':{'Service':'lambda.amazonaws.com'},'Action':'sts:AssumeRole'}]},
            'Policies':[{'PolicyName':'ReadRecoveryLog','PolicyDocument':{'Version':'2012-10-17','Statement':[
                {'Effect':'Allow','Action':['dynamodb:Scan'],'Resource':sub('arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_recovery_log')},
                {'Effect':'Allow','Action':['logs:CreateLogStream','logs:PutLogEvents'],'Resource':get('RecoveryLogs','Arn')}
            ]}}]}},
        'RecoveryFunction': {'Type':'AWS::Lambda::Function','Properties':{'Runtime':'python3.12','Handler':'index.handler','Timeout':10,'MemorySize':128,
            'Role':get('RecoveryRole','Arn'),'LoggingConfig':{'LogGroup':ref('RecoveryLogs')},
            'Environment':{'Variables':{'CLIENT_ID':ref('ClientId'),'ADMIN_SUB':ref('AdminUserSub')}},
            'Code':{'ZipFile':Path(__file__).with_name('recovery_admin.py').read_text()}}},
        'RecoveryIntegration': {'Type':'AWS::ApiGatewayV2::Integration','Properties':{'ApiId':ref('Api'),'IntegrationType':'AWS_PROXY','IntegrationUri':get('RecoveryFunction','Arn'),'PayloadFormatVersion':'2.0','TimeoutInMillis':15000}},
        'RecoveryRoute': {'Type':'AWS::ApiGatewayV2::Route','Properties':{'ApiId':ref('Api'),'RouteKey':'GET /admin/recovery',
            'Target':{'Fn::Join':['/',['integrations',ref('RecoveryIntegration')]]},'AuthorizationType':'JWT','AuthorizerId':ref('Authorizer'),'AuthorizationScopes':['aws.cognito.signin.user.admin']}},
        'RecoveryPermission': {'Type':'AWS::Lambda::Permission','Properties':{'FunctionName':ref('RecoveryFunction'),'Action':'lambda:InvokeFunction','Principal':'apigateway.amazonaws.com','SourceAccount':ref('AWS::AccountId'),
            'SourceArn':sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/GET/admin/recovery')}}
    })
    resources['Stage']['Properties']['RouteSettings']['GET /admin/recovery']={'ThrottlingBurstLimit':2,'ThrottlingRateLimit':1}
    # RouteSettings keys are plain strings, so CloudFormation cannot infer these dependencies.
    # Create routes before setting throttles; reverse that ordering during rollback/deletion.
    resources['Stage']['DependsOn'] = ['AssistantRoute', 'RecoveryRoute']
    return {'AWSTemplateFormatVersion':'2010-09-09','Description':'Ownership-checked Make It Smart device API',
        'Conditions':{'AssistantAlarmConfigured':{'Fn::Not':[{'Fn::Equals':[ref('AssistantAlarmTopicArn'),'']}]}},
        'Parameters':{
            'AssistantDailyLimit':{'Type':'String','Default':'20','AllowedPattern':'0|[1-9][0-9]{0,2}|1000',
                'Description':'Model calls per signed-in account per UTC day. 0 pauses model calls.'},
            'AssistantAlarmTopicArn':{'Type':'String','Default':'','AllowedPattern':r'^$|^arn:[a-z0-9-]+:sns:[a-z0-9-]+:[0-9]{12}:[a-zA-Z0-9_-]+$',
                'Description':'Optional existing SNS standard topic ARN in the stack region for assistant failure alerts.'},
            'AdminUserSub':{'Type':'String','Default':'','AllowedPattern':r'^$|^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$','Description':'Cognito subject allowed to view all recovery logs; blank disables access'},
            'WebsiteOrigin':{'Type':'String','AllowedPattern':r'https://[a-zA-Z0-9.-]+','Description':'Exact website origin, no trailing slash'},
            'UserPoolId':{'Type':'String','Default':'us-east-2_vIVsbw3Wy'},
            'ClientId':{'Type':'String','Default':'1fno7cq38bkb7ruf28844afd3u'}},
        'Resources':resources, 'Outputs':{'ApiUrl':{'Value':get('Api','ApiEndpoint')}}}

if __name__ == '__main__':
    path = Path(__file__).with_name('read-api.template.json')
    document = template()
    rendered = json.dumps(document, indent=2)+'\n'
    if len(rendered.encode()) > 51200:
        rendered = json.dumps(document, separators=(',', ':'))+'\n'
    if len(rendered.encode()) > 1048576:
        raise ValueError('Template exceeds the S3 template size limit')
    path.write_text(rendered)
    print(path)



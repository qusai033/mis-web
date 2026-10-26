import importlib.util
import unittest
from pathlib import Path

def load(file,name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).resolve().parents[1]/'monitoring'/file)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
build=load('build_template.py','monitor_build')

class MonitoringTests(unittest.TestCase):
    def setUp(self):self.t=build.template();self.r=self.t['Resources']
    def test_no_production_resources_or_compute_actions(self):
        self.assertEqual({r['Type'] for r in self.r.values()},{'AWS::SNS::Topic','AWS::SNS::TopicPolicy','AWS::SNS::Subscription','AWS::CloudWatch::Alarm','AWS::Logs::LogGroup','AWS::IAM::Role','AWS::Lambda::Function','AWS::Lambda::Permission','AWS::Lambda::EventInvokeConfig','AWS::Events::Rule'})
        alarms=[r['Properties'] for r in self.r.values() if r['Type']=='AWS::CloudWatch::Alarm']
        self.assertEqual(len(alarms),15)
        for a in alarms:
            self.assertEqual(a['AlarmActions'],[{'Ref':'Alerts'}]);self.assertIn(a['TreatMissingData'],('notBreaching','missing','breaching'))
    def test_dimensions_and_statistics(self):
        self.assertEqual(self.r['ApiServerErrors']['Properties']['Dimensions'],[{'Name':'ApiId','Value':{'Ref':'ApiId'}}])
        self.assertEqual(self.r['ApiServerErrors']['Properties']['MetricName'],'5xx')
        self.assertEqual(self.r['StateFailureQueue']['Properties']['Statistic'],'Maximum')
        self.assertEqual(self.r['StateErrors']['Properties']['Dimensions'],[{'Name':'FunctionName','Value':{'Ref':'StateFunction'}}])
    def test_topic_is_scoped_to_account_stack_alarms(self):
        s=self.r['TopicPolicy']['Properties']['PolicyDocument']['Statement'][0]
        self.assertEqual(s['Principal'],{'Service':'cloudwatch.amazonaws.com'})
        self.assertEqual(s['Condition']['StringEquals']['aws:SourceAccount'],{'Ref':'AWS::AccountId'})
        self.assertTrue(s['Condition']['ArnLike']['aws:SourceArn']['Fn::Sub'].endswith('alarm:${AWS::StackName}-*'))
    def test_test_alarm_cannot_change_devices(self):
        a=self.r['NotificationTest']['Properties']
        self.assertEqual(a['Namespace'],'MIS/MonitoringTest');self.assertEqual(a['Dimensions'],[])
        self.assertEqual(a['AlarmActions'],[{'Ref':'Alerts'}])
    def test_email_is_user_parameter_not_hardcoded(self):
        self.assertEqual(self.r['Email']['Properties']['Endpoint'],{'Ref':'AlertEmail'})
        self.assertNotIn('Default',self.t['Parameters']['AlertEmail'])

class DeploymentTests(unittest.TestCase):
    def test_no_deploy_flag_never_mutates_aws(self):
        from unittest.mock import patch
        deploy=load('deploy.py','monitor_deploy')
        with patch.object(deploy,'discover',return_value={'StateFunction':'actual-name'}),patch.object(deploy.subprocess,'run') as run,patch('sys.argv',['deploy.py']),patch('builtins.print'):
            deploy.main()
        run.assert_not_called()
    def test_discovery_uses_existing_stack_resources(self):
        from unittest.mock import patch
        deploy=load('deploy.py','monitor_discover')
        def fake(*args):
            if args[1]=='describe-stacks':return {'Stacks':[{'StackStatus':'CREATE_COMPLETE'}]}
            if args[1]=='get-queue-attributes':return {'Attributes':{'QueueArn':'arn:aws:sqs:us-east-2:123:actual-queue'}}
            if args[1]=='get-function-configuration':return {'State':'Active','FunctionName':'mis-recovery-ingest'}
            raise AssertionError(args)
        with patch.object(deploy,'aws',side_effect=fake),patch.object(deploy,'physical',side_effect=['state-actual','api-actual','api-id','https://queue']) as physical:
            params=deploy.discover()
        self.assertEqual(params['StateFunction'],'state-actual');self.assertEqual(params['ApiFunction'],'api-actual');self.assertEqual(params['FailureQueueName'],'actual-queue')
        self.assertEqual(physical.call_count,4)


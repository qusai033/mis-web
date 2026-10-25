import copy
import importlib.util
import itertools
import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).resolve().parents[1]/'live_state'/file)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
writer=load('state_writer','handler.py');switch=load('state_switch','switch_rule.py');builder=load('state_template','build_template.py')
class ConditionalFailure(Exception):
    response={'Error':{'Code':'ConditionalCheckFailedException'}}

class StateTests(unittest.TestCase):
    def setUp(self):
        self.event={'v':1,'kind':'telemetry','source':'live','deviceId':'node-01','gatewayId':'gw-mock','ts':100000000,'readings':{'temperatureC':24.5},'state':{'lastCmd':{'cmdId':'command','status':'applied'}}}
        self.table=Mock()
    def call(self,event=None):
        with patch.object(writer,'state_table',return_value=self.table),patch.object(writer.time,'time',return_value=100000):
            return writer.handler(self.event if event is None else event,None)
    def test_atomic_condition_and_full_state(self):
        self.assertEqual(self.call()['status'],'updated')
        args=self.table.put_item.call_args.kwargs
        self.assertEqual(args['ConditionExpression'],'attribute_not_exists(#device) OR #ts < :incoming')
        self.assertEqual(args['ExpressionAttributeNames'],{'#device':'deviceId','#ts':'ts'})
        self.assertEqual(args['ExpressionAttributeValues'],{':incoming':100000000})
        self.assertEqual(args['Item']['state'],self.event['state'])
        self.assertEqual(str(args['Item']['readings']['temperatureC']),'24.5')
    def test_old_or_duplicate_is_successful_noop(self):
        self.table.put_item.side_effect=ConditionalFailure()
        self.assertEqual(self.call()['status'],'ignored_not_newer')
    def test_infrastructure_error_propagates_for_retry(self):
        self.table.put_item.side_effect=RuntimeError('unavailable')
        with self.assertRaises(RuntimeError):self.call()
    def test_invalid_envelopes_never_write(self):
        for key,value in [('ts',True),('ts',100000000.5),('ts',100060001),('ts',1),('kind','recovery'),('source','recovery'),('v',True),('deviceId','bad'),('state',None),('gatewayId','bad')]:
            event=copy.deepcopy(self.event);event[key]=value
            with self.assertRaises(ValueError):self.call(event)
        self.table.put_item.assert_not_called()
    def test_arrival_permutations_in_conditional_table_model(self):
        for order in itertools.permutations([99999998,99999999,100000000]):
            stored={}
            def put(**args):
                item=args['Item']
                if stored and stored['ts']>=item['ts']:raise ConditionalFailure()
                stored.update(item)
            self.table.put_item.side_effect=put
            for ts in order:
                self.call(dict(self.event,ts=ts))
            self.assertEqual(stored['ts'],100000000)
    def test_switch_preserves_everything_except_state_action(self):
        rule={'sql':switch.SQL,'ruleDisabled':False,'awsIotSqlVersion':'2016-03-23','description':'keep','actions':[{'dynamoDBv2':{'roleArn':'role','putItem':{'tableName':t}}} for t in ['mis_telemetry','mis_device_state']],'errorAction':{'cloudwatchLogs':{'logGroupName':'errors','roleArn':'role'}}}
        before=copy.deepcopy(rule);after=switch.replacement(rule,'lambda-arn')
        self.assertEqual(rule,before)
        self.assertEqual(after['actions'][0],before['actions'][0])
        self.assertEqual(after['actions'][1],{'lambda':{'functionArn':'lambda-arn'}})
        for key in ('sql','description','ruleDisabled','awsIotSqlVersion','errorAction'):self.assertEqual(after[key],before[key])
        rule['actions'].append({'lambda':{'functionArn':'another'}})
        with self.assertRaises(ValueError):switch.replacement(rule,'lambda-arn')
    def test_template_scope_destination_and_no_rule_adoption(self):
        resources=builder.template()['Resources']
        self.assertFalse(any(r['Type']=='AWS::IoT::TopicRule' for r in resources.values()))
        statement=resources['Role']['Properties']['Policies'][0]['PolicyDocument']['Statement'][0]
        self.assertEqual(statement['Action'],['dynamodb:PutItem'])
        self.assertTrue(statement['Resource']['Fn::Sub'].endswith('table/mis_device_state'))
        self.assertIn('SourceAccount',resources['Permission']['Properties'])
        self.assertIn('SourceArn',resources['Permission']['Properties'])
        self.assertIn('OnFailure',resources['InvokeConfig']['Properties']['DestinationConfig'])

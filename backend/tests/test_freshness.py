import importlib.util
import os
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock,patch

spec=importlib.util.spec_from_file_location('freshness',Path(__file__).resolve().parents[1]/'monitoring'/'freshness.py')
fresh=importlib.util.module_from_spec(spec);spec.loader.exec_module(fresh)
NOW=1000000

class FreshnessTests(unittest.TestCase):
    def sample(self,**changes):return dict({'ts':NOW,'source':'live','gatewayId':'gw-mock'},**changes)
    def classify(self,sample):return fresh.classify({'gatewayId':'gw-mock'},sample,NOW)
    def test_five_minute_boundary_and_recovery(self):
        self.assertEqual(self.classify(self.sample(ts=NOW-300000))['stale'],0)
        self.assertEqual(self.classify(self.sample(ts=NOW-300001))['stale'],1)
        self.assertEqual(self.classify(self.sample(ts=NOW-1000))['stale'],0)
    def test_ninety_second_outage_is_not_stale(self):
        self.assertEqual(self.classify(self.sample(ts=NOW-90000))['stale'],0)
    def test_missing_nonlive_and_wrong_gateway(self):
        self.assertEqual(self.classify({})['reason'],'no_reading')
        self.assertEqual(self.classify(self.sample(source='recovery'))['reason'],'not_live')
        self.assertEqual(self.classify(self.sample(gatewayId='gw-old'))['reason'],'gateway_mismatch')
        self.assertEqual(fresh.classify({},self.sample(),NOW)['reason'],'no_assigned_gateway')
    def test_bad_timestamps_and_decimal(self):
        for ts in (True,None,'1000000',1.2,Decimal('NaN'),Decimal('Infinity'),Decimal('1.2'),0,NOW+60001):
            self.assertEqual(self.classify(self.sample(ts=ts))['reason'],'invalid_timestamp')
        self.assertEqual(self.classify(self.sample(ts=Decimal(NOW)))['stale'],0)
        self.assertEqual(self.classify(self.sample(ts=NOW+1000))['ageSeconds'],0)
    def clients(self):
        registry,states,cw=Mock(),Mock(),Mock()
        registry.get_item.return_value={'Item':{'gatewayId':'gw-mock'}}
        states.get_item.return_value={'Item':self.sample()}
        return registry,states,cw
    def test_only_fixed_nodes_and_metric_heartbeat_after_reads(self):
        registry,states,cw=self.clients()
        with patch.object(fresh,'clients',return_value=(registry,states,cw)),patch.object(fresh.time,'time',return_value=NOW/1000),patch.dict(os.environ,{'MONITOR_NAME':'mis-monitoring'}),patch('builtins.print'):
            result=fresh.handler({'deviceId':'node-99'},None)
        self.assertEqual(set(result['nodes']),{'node-01','node-02'})
        self.assertEqual([c.kwargs for c in states.get_item.call_args_list],[{'Key':{'deviceId':d},'ConsistentRead':True} for d in fresh.NODES])
        metric=cw.put_metric_data.call_args.kwargs
        self.assertEqual(metric['Namespace'],'MIS/Freshness')
        self.assertEqual([m['Value'] for m in metric['MetricData']],[0,0,1])
        self.assertEqual(metric['MetricData'][-1]['MetricName'],'CheckSucceeded')
        states.put_item.assert_not_called();registry.put_item.assert_not_called()
    def test_failed_reads_do_not_emit_false_success(self):
        registry,states,cw=self.clients();states.get_item.side_effect=RuntimeError('ddb unavailable')
        with patch.object(fresh,'clients',return_value=(registry,states,cw)):
            with self.assertRaises(RuntimeError):fresh.handler({},None)
        cw.put_metric_data.assert_not_called()
    def test_metric_publication_failure_is_not_swallowed(self):
        registry,states,cw=self.clients();cw.put_metric_data.side_effect=RuntimeError('cw unavailable')
        with patch.object(fresh,'clients',return_value=(registry,states,cw)),patch.dict(os.environ,{'MONITOR_NAME':'mis-monitoring'}):
            with self.assertRaises(RuntimeError):fresh.handler({},None)
    def test_template_heartbeat_missing_and_read_only_iam(self):
        spec=importlib.util.spec_from_file_location('fresh_template',Path(__file__).resolve().parents[1]/'monitoring'/'build_template.py')
        mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        r=mod.template()['Resources']
        heartbeat=r['FreshnessCheckMissing']['Properties']
        self.assertEqual(heartbeat['TreatMissingData'],'breaching');self.assertEqual(heartbeat['EvaluationPeriods'],3)
        self.assertEqual(r['Node01Stale']['Properties']['TreatMissingData'],'missing')
        self.assertEqual(r['FreshnessSchedule']['Properties']['ScheduleExpression'],'rate(1 minute)')
        statements=r['FreshnessRole']['Properties']['Policies'][0]['PolicyDocument']['Statement']
        self.assertEqual(statements[0]['Action'],['dynamodb:GetItem'])
        self.assertEqual(statements[1]['Condition']['StringEquals']['cloudwatch:namespace'],'MIS/Freshness')
        self.assertEqual(statements[0]['Condition']['ForAllValues:StringEquals']['dynamodb:LeadingKeys'],list(fresh.NODES))

class SubscriptionPreservationTests(unittest.TestCase):
    def test_deploy_reuses_stored_email_without_prompt(self):
        spec=importlib.util.spec_from_file_location('fresh_deploy',Path(__file__).resolve().parents[1]/'monitoring'/'deploy.py')
        mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        existing={'Stacks':[{'Parameters':[{'ParameterKey':'AlertEmail','ParameterValue':'confirmed@example.test'}]}]}
        with patch.object(mod,'discover',return_value={'StateFunction':'state'}),patch.object(mod,'aws',return_value=existing),patch.object(mod.subprocess,'run') as run,patch('builtins.input') as prompt,patch('builtins.print'),patch('sys.argv',['deploy.py','--deploy','--reuse-email']):
            mod.main()
        prompt.assert_not_called()
        args=run.call_args.args[0]
        self.assertIn('AlertEmail=confirmed@example.test',args);self.assertIn('CAPABILITY_IAM',args)

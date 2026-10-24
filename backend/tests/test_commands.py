import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import read_api as api

class Commands(unittest.TestCase):
    def setUp(self):
        os.environ['CLIENT_ID']='client'
        self.devices,self.states,self.commands=Mock(),Mock(),Mock()
        api._tables=self.devices,self.states
        self.devices.get_item.return_value={'Item':{'ownerSub':'me','gatewayId':'gw-mock'}}
        self.states.get_item.return_value={'Item':{'ts':100000,'source':'live','gatewayId':'gw-mock'}}
        self.commands.get_item.return_value={}
        self.body={'requestId':'11111111-1111-4111-8111-111111111111','action':'set_output','params':{'output':'on'}}
        self.event={'routeKey':'POST /devices/{deviceId}/commands','pathParameters':{'deviceId':'node-01'},'body':json.dumps(self.body),'requestContext':{'authorizer':{'jwt':{'claims':{'sub':'me','client_id':'client','token_use':'access'}}}}}
        self.patches=[patch.object(api,'command_table',return_value=self.commands),patch.object(api,'reserve_command'),patch.object(api,'publish_command'),patch.object(api.time,'time',return_value=100)]
        self.table,self.reserve,self.publish,self.clock=[p.start() for p in self.patches]
        for p in self.patches:self.addCleanup(p.stop)
    def call(self):
        r=api.handler(self.event,None);return r['statusCode'],json.loads(r['body'])
    def test_no_owner_no_publish(self):
        self.devices.get_item.return_value={'Item':{'ownerSub':'other'}}
        self.assertEqual(self.call()[0],404);self.publish.assert_not_called();self.reserve.assert_not_called()
    def test_validation_and_stale_block_publication(self):
        for params in [{'output':'toggle'},{'output':'on','gatewayId':'other'}]:
            self.event['body']=json.dumps(self.body|{'params':params});self.assertEqual(self.call()[0],400)
        self.event['body']=json.dumps(self.body);self.states.get_item.return_value['Item']['ts']=1
        self.assertEqual(self.call()[0],409);self.publish.assert_not_called()
    def test_threshold_bounds_types_and_nan(self):
        for value in [True,41,float('nan'),'26']:
            self.event['body']=json.dumps(self.body|{'action':'set_settings','params':{'tempThresholdC':value,'humidityThresholdPct':60}})
            self.assertEqual(self.call()[0],400)
        self.publish.assert_not_called()
    def test_command_reserved_before_publish_and_not_acknowledged(self):
        order=[];self.reserve.side_effect=lambda r:order.append('reserve');self.publish.side_effect=lambda r:order.append('publish')
        status,body=self.call();self.assertEqual(status,202);self.assertEqual(body['status'],'published');self.assertEqual(order,['reserve','publish'])
        record=self.publish.call_args.args[0];self.assertEqual(record['expiresAt'],160000);self.assertEqual(record['gatewayId'],'gw-mock')
    def test_duplicate_request_never_republishes(self):
        self.call();record=self.reserve.call_args.args[0];self.publish.reset_mock();self.reserve.reset_mock()
        self.commands.get_item.return_value={'Item':record};self.assertEqual(self.call()[0],200);self.publish.assert_not_called();self.reserve.assert_not_called()
        self.event['body']=json.dumps(self.body|{'params':{'output':'off'}});self.assertEqual(self.call()[0],409)
    def test_reservation_failure_never_publishes(self):
        self.reserve.side_effect=RuntimeError();self.assertEqual(self.call()[0],409);self.publish.assert_not_called()
    def test_publish_timeout_is_uncertain_not_success(self):
        self.publish.side_effect=TimeoutError();self.assertEqual(self.call()[1]['status'],'delivery_unknown')
    def test_ack_must_match_id_gateway_and_live_source(self):
        self.call();record=self.reserve.call_args.args[0];self.commands.get_item.return_value={'Item':record}
        self.event['routeKey']='GET /devices/{deviceId}/commands/{cmdId}';self.event['pathParameters']['cmdId']=record['cmdId']
        item=self.states.get_item.return_value['Item'];item['state']={'lastCmd':{'cmdId':'other','status':'applied'}}
        self.assertEqual(self.call()[1]['status'],'published')
        item['state']['lastCmd']['cmdId']=record['cmdId'];item['source']='recovery';self.assertEqual(self.call()[1]['status'],'published')
        item['source']='live';self.assertEqual(self.call()[1]['status'],'applied')
    def test_expiry_is_unconfirmed_not_not_executed(self):
        self.call();record=self.reserve.call_args.args[0];self.commands.get_item.return_value={'Item':record};self.clock.return_value=200
        self.assertEqual(self.call()[1]['status'],'unconfirmed');self.assertEqual(self.publish.call_count,1)

if __name__=='__main__':unittest.main()

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import read_api

class HistoryTests(unittest.TestCase):
    def setUp(self):
        os.environ['CLIENT_ID']='client'
        self.devices,self.states,self.telemetry=Mock(),Mock(),Mock()
        read_api._tables=self.devices,self.states
        self.devices.get_item.return_value={'Item':{'ownerSub':'me'}}
        self.telemetry.query.return_value={'Items':[]}
        self.event={'routeKey':'GET /devices/{deviceId}/history','pathParameters':{'deviceId':'node-01'},'requestContext':{'authorizer':{'jwt':{'claims':{'sub':'me','token_use':'access','client_id':'client'}}}}}
    def call(self):
        with patch('read_api.telemetry_table',return_value=self.telemetry),patch('read_api.time.time',return_value=100000):
            result=read_api.handler(self.event,None)
        return result['statusCode'],json.loads(result['body'])
    def test_denied_before_query(self):
        self.devices.get_item.return_value={'Item':{'ownerSub':'someone-else'}}
        self.assertEqual(self.call()[0],404)
        self.telemetry.query.assert_not_called()
    def test_missing_auth_denied(self):
        self.event['requestContext']={}
        self.assertEqual(self.call()[0],401)
        self.telemetry.query.assert_not_called()
    def test_owner_rechecked_after_query(self):
        self.devices.get_item.side_effect=[{'Item':{'ownerSub':'me'}},{'Item':{'ownerSub':'new'}}]
        self.assertEqual(self.call()[0],404)
    def test_bounded_time_query_and_sort(self):
        self.event['queryStringParameters']={'hours':'6'}
        self.telemetry.query.return_value={'Items':[{'ts':99999999,'source':'live'},{'ts':99999990,'source':'recovery'}],'LastEvaluatedKey':{'deviceId':'node-01','ts':99999990}}
        code,data=self.call()
        self.assertEqual(code,200)
        self.assertTrue(data['truncated'])
        self.assertEqual([p['source'] for p in data['points']],['recovery','live'])
        query=self.telemetry.query.call_args.kwargs
        self.assertEqual(query['Limit'],1000)
        self.assertFalse(query['ScanIndexForward'])
        self.assertEqual(query['ExpressionAttributeValues'],{':device':'node-01',':start':100000000-21600000,':end':100000000})
        self.states.get_item.assert_not_called()
    def test_invalid_ranges_and_unknown_parameters(self):
        for params in ({'hours':'0'},{'hours':'168'},{'deviceId':'node-02'},{'hours':'1 OR 1=1'}):
            self.event['queryStringParameters']=params
            self.assertEqual(self.call()[0],400)
        self.telemetry.query.assert_not_called()
    def test_empty_result(self):
        code,data=self.call()
        self.assertEqual(code,200)
        self.assertEqual(data['points'],[])
        self.assertFalse(data['truncated'])
    def test_query_failure_does_not_expose_data(self):
        self.telemetry.query.side_effect=RuntimeError('private details')
        code,data=self.call()
        self.assertEqual(code,500)
        self.assertNotIn('private',str(data))

    def test_calendar_pages_use_absolute_window_and_exclusive_cursor(self):
        self.event['queryStringParameters']={'start':'100','end':'900'}
        self.telemetry.query.return_value={'Items':[{'ts':500}],'LastEvaluatedKey':{'ts':500}}
        code,data=self.call()
        self.assertEqual((code,data['before']),(200,500))
        self.event['queryStringParameters']['before']='500'
        self.telemetry.query.return_value={'Items':[{'ts':499}]}
        code,data=self.call()
        self.assertEqual((code,data['before'],data['end']),(200,None,900))
        self.assertEqual(self.telemetry.query.call_args.kwargs['ExpressionAttributeValues'][':end'],499)

    def test_reject_calendar_cursor_outside_interval(self):
        self.event['queryStringParameters']={'start':'100','end':'900','before':'901'}
        self.assertEqual(self.call()[0],400)
        self.telemetry.query.assert_not_called()

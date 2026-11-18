import base64
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import read_api
from build_template import template

class ApiTests(unittest.TestCase):
    def setUp(self):
        os.environ['CLIENT_ID'] = 'client'
        self.devices, self.states = Mock(), Mock()
        read_api._tables = self.devices, self.states
        self.devices.get_item.return_value = {'Item': {'deviceId':'node-01','gatewayId':'gw-mock','ownerSub':'me'}}
        self.event = {'routeKey':'GET /devices/node-01/state','requestContext':{'authorizer':{'jwt':{'claims':{'sub':'me','client_id':'client','token_use':'access'}}}},'pathParameters':{'deviceId':'node-01'}}
        self.event['routeKey'] = 'GET /devices/{deviceId}/state'
    def call(self):
        result = read_api.handler(self.event, None)
        return result['statusCode'], json.loads(result['body'])
    def test_missing_auth_id_token_wrong_client_denied_without_database_reads(self):
        claims = self.event['requestContext']['authorizer']['jwt']['claims']
        for key, val in [('sub',''),('token_use','id'),('client_id','other')]:
            with patch.dict(claims, {key:val}):
                self.assertEqual(self.call()[0], 401)
        self.devices.get_item.assert_not_called()
        self.states.get_item.assert_not_called()
    def test_other_owner_denied_before_state_read(self):
        self.devices.get_item.return_value = {'Item':{'ownerSub':'someone-else'}}
        self.assertEqual(self.call()[0],404)
        self.states.get_item.assert_not_called()
    def test_ownership_change_during_read_denied(self):
        self.devices.get_item.side_effect = [{'Item':{'ownerSub':'me','gatewayId':'gw-mock'}},{'Item':{'ownerSub':'new-owner'}}]
        self.states.get_item.return_value = {'Item':{'ts':100}}
        self.assertEqual(self.call()[0],404)
    def test_old_reading_and_missing_data_explicit(self):
        self.states.get_item.return_value = {'Item':{'deviceId':'node-01','ts':1792625214962,'source':'live','gatewayId':'gw-mock'}}
        with patch('read_api.time.time', return_value=1792718109):
            code, body = self.call()
        self.assertEqual(code,200)
        self.assertTrue(body['stale'])
        self.assertEqual(body['reason'],'old_reading')
        self.assertEqual(body['sample']['ts'],1792625214962)
        self.states.get_item.return_value = {}
        self.assertEqual(self.call()[1]['reason'],'no_reading')
    def test_recent_reading_and_gateway_mismatch(self):
        self.states.get_item.return_value = {'Item':{'ts':100000,'source':'live','gatewayId':'gw-mock'}}
        with patch('read_api.time.time',return_value=110):
            self.assertFalse(self.call()[1]['stale'])
            self.states.get_item.return_value['Item']['gatewayId']='gw-01'
            self.assertEqual(self.call()[1]['reason'],'gateway_mismatch')
    def test_stale_gsi_cannot_leak_reassigned_device(self):
        self.event['routeKey']='GET /devices'
        self.devices.query.return_value={'Items':[{'deviceId':'node-01','ownerSub':'me'}]}
        self.devices.get_item.return_value={'Item':{'ownerSub':'other'}}
        self.assertEqual(self.call()[1]['devices'],[])
    def test_pagination_token_for_other_user_denied(self):
        self.event['routeKey']='GET /devices'
        token = base64.b64encode(json.dumps({'ownerSub':'other','deviceId':'node-01'}).encode()).decode()
        self.event['queryStringParameters']={'nextToken':token}
        self.assertEqual(self.call()[0],400)
        self.devices.query.assert_not_called()
    def test_template_has_protected_routes_and_scoped_command_permissions(self):
        resources = template()['Resources']
        routes=[r['Properties'] for r in resources.values() if r['Type']=='AWS::ApiGatewayV2::Route']
        self.assertEqual(len(routes),10)
        for r in routes:
            if r['RouteKey'] == 'GET /public/readings':
                self.assertEqual(r['AuthorizationType'], 'NONE')
                self.assertNotIn('AuthorizerId', r)
                continue
            self.assertEqual(r['AuthorizationType'],'JWT')
            self.assertEqual(r['AuthorizationScopes'],['aws.cognito.signin.user.admin'])
        statements=resources['Role']['Properties']['Policies'][0]['PolicyDocument']['Statement']
        actions={a for s in statements for a in s['Action'] if a.startswith('dynamodb:')}
        self.assertEqual(actions,{'dynamodb:GetItem','dynamodb:Query','dynamodb:PutItem','dynamodb:UpdateItem','dynamodb:ConditionCheckItem'})
        publish = next(s for s in statements if s['Action']==['iot:Publish'])
        self.assertEqual(len(publish['Resource']),4)
        self.assertNotIn('*',json.dumps(publish['Resource']))

if __name__ == '__main__': unittest.main()



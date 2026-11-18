import json
import os
import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import read_api
from build_template import template


class PublicAccessTests(unittest.TestCase):
    def setUp(self):
        self.registry, self.state = Mock(), Mock()
        self.registry.get_item.side_effect = [
            {'Item': {'gatewayId': 'gw-01', 'ownerSub': 'secret-owner', 'name': 'private name'}},
            {'Item': {'gatewayId': 'gw-mock'}},
        ]
        self.state.get_item.return_value = {'Item': {
            'ts': 99000, 'source': 'live', 'gatewayId': 'gw-01', 'sensorValid': True,
            'readings': {'temperatureC': Decimal('25.5'), 'humidityPct': 50, 'secret': 'x'},
            'state': {'output': 'on'}, 'ownerSub': 'secret-owner', 'rssi': -60,
        }}
        for ctx in (patch.object(read_api, '_tables', (self.registry, self.state)),
                    patch.dict(os.environ, {'CLIENT_ID': 'client'}),
                    patch.object(read_api.time, 'time', return_value=100)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def test_public_without_auth_projects_only_measurements_and_excludes_mock(self):
        response = read_api.handler({'routeKey': 'GET /public/readings'}, None)
        self.assertEqual(response['statusCode'], 200)
        rows = json.loads(response['body'])['devices']
        self.assertEqual(rows, [{'deviceId':'node-01', 'gatewayId':'gw-01', 'stale':False,
                                 'sample':{'ts':99000, 'gatewayId':'gw-01', 'source':'live',
                                           'sensorValid':True, 'readings':{'temperatureC':25.5,'humidityPct':50}}}])
        self.state.get_item.assert_called_once()

    def test_public_rejects_mismatched_state_and_invalid_values(self):
        self.registry.get_item.side_effect = None
        self.registry.get_item.return_value = {'Item': {'gatewayId':'gw-01'}}
        item = self.state.get_item.return_value['Item']
        item['gatewayId'] = 'gw-mock'
        body = json.loads(read_api.public_readings()['body'])
        self.assertTrue(all(row['sample'] is None and row['stale'] for row in body['devices']))
        item.update(gatewayId='gw-01', readings={'temperatureC':Decimal('NaN'), 'humidityPct':101})
        self.assertEqual(json.loads(read_api.public_readings()['body'])['devices'][0]['sample']['readings'], {})

    def test_removal_requires_auth_and_conditional_owner_update(self):
        event = {'routeKey':'POST /devices/{deviceId}/remove', 'pathParameters':{'deviceId':'node-01'}}
        self.assertEqual(read_api.handler(event,None)['statusCode'],401)
        self.registry.update_item.assert_not_called()
        event['requestContext'] = {'authorizer':{'jwt':{'claims':{'sub':'me','client_id':'client','token_use':'access'}}}}
        class DifferentOwner(Exception):
            response = {'Error':{'Code':'ConditionalCheckFailedException'}}
        self.registry.update_item.side_effect = DifferentOwner()
        self.assertEqual(read_api.handler(event,None)['statusCode'],404)
        self.registry.update_item.side_effect = None
        self.assertEqual(read_api.handler(event,None)['statusCode'],200)
        args = self.registry.update_item.call_args.kwargs
        self.assertEqual(args['ConditionExpression'],'ownerSub = :owner')
        self.assertEqual(args['ExpressionAttributeValues'][':owner'],'me')
        self.assertIn('claimOwnerSub = :owner', args['UpdateExpression'])
        self.assertIn('REMOVE ownerSub', args['UpdateExpression'])

    def test_only_new_readings_route_is_public(self):
        resources = template()['Resources']
        routes = [r['Properties'] for r in resources.values() if r['Type']=='AWS::ApiGatewayV2::Route']
        self.assertEqual([p['RouteKey'] for p in routes if p['AuthorizationType']=='NONE'], ['GET /public/readings'])

import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common import gateway_policy
from audit import table_report


class PolicyTests(unittest.TestCase):
    def test_gateway_policy_is_exact_and_cannot_control_other_gateways(self):
        policy = gateway_policy('123456789012', 'us-east-2')
        statements = {entry['Action'][0]: entry for entry in policy['Statement']}
        self.assertEqual(statements['iot:Connect']['Resource'], ['arn:aws:iot:us-east-2:123456789012:client/gw-01'])
        for statement in policy['Statement']:
            self.assertEqual(statement['Effect'], 'Allow')
            for resource in statement['Resource']:
                self.assertNotIn('*', resource)
                self.assertNotIn('gw-mock', resource)
        publish = statements['iot:Publish']['Resource']
        self.assertEqual(len(publish), 4)
        self.assertTrue(any(resource.endswith('/recovery') for resource in publish))
        self.assertFalse(any(resource.endswith('/cmd') for resource in publish))
        self.assertEqual(len(statements['iot:Receive']['Resource']), 2)

    def test_audit_distinguishes_wrong_sort_key_type(self):
        table = {'Table': {'TableStatus': 'ACTIVE', 'KeySchema': [
            {'AttributeName': 'deviceId', 'KeyType': 'HASH'}, {'AttributeName': 'ts', 'KeyType': 'RANGE'}],
            'AttributeDefinitions': [{'AttributeName': 'deviceId', 'AttributeType': 'S'}, {'AttributeName': 'ts', 'AttributeType': 'S'}]}}
        with patch('audit.aws', return_value=table) as call:
            result = table_report('mis_telemetry', [('deviceId', 'HASH', 'S'), ('ts', 'RANGE', 'N')])
            self.assertFalse(result['schemaMatches'])
            call.assert_called_once_with('dynamodb', 'describe-table', '--table-name', 'mis_telemetry')


if __name__ == '__main__':
    unittest.main()

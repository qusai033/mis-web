#!/usr/bin/env python3
"""Read-only readiness report. No IAM, tables, rules, or devices are changed."""
import json
from datetime import datetime, timezone
from common import aws, REGION

TABLES = {
    'mis_devices': [('deviceId', 'HASH', 'S')],
    'mis_device_state': [('deviceId', 'HASH', 'S')],
    'mis_telemetry': [('deviceId', 'HASH', 'S'), ('ts', 'RANGE', 'N')],
    'mis_commands': [('cmdId', 'HASH', 'S')],
    'mis_recovery_log': [('batchId', 'HASH', 'S'), ('part', 'RANGE', 'N')],
    'mis_gateways': [('gatewayId', 'HASH', 'S')],
}


def attempt(fn):
    try:
        return fn()
    except RuntimeError as error:
        return {'error': str(error)}


def table_report(name, expected):
    table = aws('dynamodb', 'describe-table', '--table-name', name)['Table']
    types = {item['AttributeName']: item['AttributeType'] for item in table['AttributeDefinitions']}
    actual = [(item['AttributeName'], item['KeyType'], types[item['AttributeName']]) for item in table['KeySchema']]
    return {'status': table['TableStatus'], 'schemaMatches': sorted(actual) == sorted(expected),
            'keySchema': actual, 'indexes': [item['IndexName'] for item in table.get('GlobalSecondaryIndexes', [])]}


def main():
    report = {'checkedAt': datetime.now(timezone.utc).isoformat(), 'region': REGION,
              'identity': aws('sts', 'get-caller-identity'), 'tables': {}}
    report['iotEndpoint'] = attempt(lambda: aws('iot', 'describe-endpoint', '--endpoint-type', 'iot:Data-ATS')['endpointAddress'])
    for name, keys in TABLES.items():
        report['tables'][name] = attempt(lambda: table_report(name, keys))
    report['nodes'] = []
    for node in ('node-01', 'node-02'):
        report['nodes'].append(attempt(lambda: aws('dynamodb', 'get-item', '--table-name', 'mis_devices', '--key', json.dumps({'deviceId': {'S': node}}), '--projection-expression', 'deviceId,gatewayId,#s,ownerSub', '--expression-attribute-names', '{"#s":"status"}').get('Item', {})))
    report['rules'] = attempt(lambda: aws('iot', 'list-topic-rules').get('rules', []))
    if isinstance(report['rules'], list):
        report['ruleDetails'] = {}
        for rule in report['rules']:
            if rule['ruleName'].startswith('mis_'):
                report['ruleDetails'][rule['ruleName']] = attempt(lambda: aws('iot', 'get-topic-rule', '--rule-name', rule['ruleName'])['rule'])
    # Query fields explicitly: do not include environment-variable values or client secrets.
    report['functions'] = attempt(lambda: aws('lambda', 'list-functions', '--query', "Functions[?starts_with(FunctionName, 'mis-')].{name:FunctionName,runtime:Runtime,arn:FunctionArn}"))
    report['recoveryFunction'] = attempt(lambda: aws('lambda', 'get-function-configuration', '--function-name', 'mis-recovery-ingest', '--query', '{name:FunctionName,state:State,lastUpdate:LastUpdateStatus,role:Role,runtime:Runtime}'))
    report['userPools'] = attempt(lambda: aws('cognito-idp', 'list-user-pools', '--max-results', '60', '--query', 'UserPools[].{id:Id,name:Name}'))
    report['httpApis'] = attempt(lambda: aws('apigatewayv2', 'get-apis', '--query', 'Items[].{name:Name,id:ApiId,endpoint:ApiEndpoint}'))
    report['gatewayPrincipals'] = attempt(lambda: aws('iot', 'list-thing-principals', '--thing-name', 'gw-01'))
    report['note'] = 'Resource presence is not an end-to-end test. Inspect rule actions, missing errors, schema matches, and certificate policy before changing anything.'
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()

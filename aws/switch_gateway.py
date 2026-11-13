#!/usr/bin/env python3
"""Move both existing node registrations together after stopping the EC2 mock publisher."""
import argparse
import json
from common import aws, REGION


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--mock-stopped', action='store_true', help='Confirm the EC2 mock publisher is stopped')
    args = parser.parse_args()
    rows = []
    for node in ('node-01', 'node-02'):
        item = aws('dynamodb', 'get-item', '--table-name', 'mis_devices', '--consistent-read',
                   '--key', json.dumps({'deviceId': {'S': node}})).get('Item', {})
        rows.append(item)
    print(json.dumps({'region': REGION, 'current': rows, 'targetGateway': 'gw-01'}, indent=2))
    if not args.apply:
        print('Plan only. Stop the EC2 mock first; then run with --apply --mock-stopped.')
        return
    if not args.mock_stopped:
        raise SystemExit('Stop the EC2 mock publisher, then add --mock-stopped.')
    if all(row.get('gatewayId', {}).get('S') == 'gw-01' for row in rows):
        print('Both nodes already point to gw-01. No changes needed.'); return
    if not all(row.get('gatewayId', {}).get('S') == 'gw-mock' for row in rows):
        raise SystemExit('Expected both registered nodes on gw-mock. Refusing to replace unexpected registry state.')
    updates = [{'Update': {'TableName': 'mis_devices', 'Key': {'deviceId': {'S': node}},
                'UpdateExpression': 'SET gatewayId = :new',
                'ConditionExpression': 'gatewayId = :old',
                'ExpressionAttributeValues': {':old': {'S': 'gw-mock'}, ':new': {'S': 'gw-01'}}}}
               for node in ('node-01', 'node-02')]
    aws('dynamodb', 'transact-write-items', '--transact-items', json.dumps(updates))
    print('Both gateway mappings updated atomically. Existing ownership and status preserved.')


if __name__ == '__main__':
    main()

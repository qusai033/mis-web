"""Provision a private claim code or an initial pairing card; never log the output."""
import argparse
import hashlib
import secrets
import time


def prepare(table, device, *, reclaim=None, pairing=False, revoke=False):
    key = {'deviceId': device}
    if pairing or revoke:
        # The operator must independently confirm a never-assigned physical node.
        guard = ('attribute_exists(deviceId) AND gatewayId = :gateway AND #s = :available '
                 'AND attribute_not_exists(ownerSub) AND attribute_not_exists(everClaimed) '
                 'AND attribute_not_exists(claimCodeHash) AND attribute_not_exists(claimOwnerSub)')
        values = {':gateway': 'gw-01', ':available': 'available'}
        code = None
        if revoke:
            guard += ' AND attribute_exists(pairingCodeHash)'
            update = 'REMOVE pairingCodeHash'
        else:
            code = 'mis1-' + secrets.token_hex(32)
            guard += ' AND attribute_not_exists(pairingCodeHash)'
            values[':hash'] = hashlib.sha256(code.encode()).hexdigest()
            update = 'SET pairingCodeHash = :hash'
        table.update_item(Key=key, ConditionExpression=guard, UpdateExpression=update,
                          ExpressionAttributeNames={'#s': 'status'}, ExpressionAttributeValues=values)
        return code

    item = table.get_item(Key=key, ConsistentRead=True).get('Item', {})
    if item.get('gatewayId') not in ('gw-mock', 'gw-01'):
        raise ValueError('Provision a registry entry with a supported gateway first.')
    owner = item.get('ownerSub')
    if owner and owner != reclaim:
        raise ValueError('Node has an owner. Refusing to change the assignment.')
    if reclaim and owner != reclaim:
        raise ValueError('Current owner does not match supplied sub.')
    code = secrets.token_hex(32)
    values = {':hash': hashlib.sha256(code.encode()).hexdigest(), ':expires': int(time.time()) + 3600,
              ':gateway': item['gatewayId'], ':available': 'available'}
    guard = ('attribute_exists(deviceId) AND gatewayId = :gateway '
             'AND attribute_not_exists(pairingCodeHash) AND ')
    update = 'SET claimCodeHash = :hash, claimExpiresAt = :expires, #s = :available'
    if owner:
        guard += 'ownerSub = :owner'
        values.update({':owner': owner, ':true': True})
        update += ', claimOwnerSub = :owner, everClaimed = :true REMOVE ownerSub'
    else:
        guard += 'attribute_not_exists(ownerSub)'
        if 'claimOwnerSub' in item:
            bound = item['claimOwnerSub']
            if not isinstance(bound, str) or not bound:
                raise ValueError('Invalid prior-owner binding. No code was issued.')
            # Keep the binding we observed, including on a retry after expiry.
            guard += ' AND claimOwnerSub = :bound'
            values[':bound'] = bound
        elif 'everClaimed' in item:
            raise ValueError('Previously assigned node has no verified owner binding. No code was issued.')
        else:
            guard += ' AND attribute_not_exists(everClaimed) AND attribute_not_exists(claimOwnerSub)'
    table.update_item(Key=key, ConditionExpression=guard, UpdateExpression=update,
                      ExpressionAttributeNames={'#s': 'status'}, ExpressionAttributeValues=values)
    return code


def main():
    import boto3
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--device', choices=['node-01', 'node-02'], required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--reclaim-own-node', help='Release briefly for re-registration by this exact owner only')
    mode.add_argument('--pairing-card', action='store_true', help='Use only upon verified first provisioning of a physical node')
    mode.add_argument('--revoke-pairing-card', action='store_true', help='Remove an unused card after verifying loss or compromise')
    args = parser.parse_args()
    table = boto3.resource('dynamodb', region_name='us-east-2').Table('mis_devices')
    try:
        code = prepare(table, args.device, reclaim=args.reclaim_own_node,
                       pairing=args.pairing_card, revoke=args.revoke_pairing_card)
    except ValueError as error:
        raise SystemExit(str(error)) from None
    except Exception as error:
        if getattr(error, 'response', {}).get('Error', {}).get('Code') == 'ConditionalCheckFailedException':
            raise SystemExit('The node is not eligible or its provisioning state changed. No code was issued.') from None
        raise
    if code is None:
        print('Unused pairing card revoked.')
    else:
        label = 'Private pairing card (one use; valid until revoked or used)' if args.pairing_card else 'Private claim code (one use; expires in one hour)'
        print(label + ':')
        print(code)
        print('Keep this code private. Do not share it in chat, logs, or Git.')


if __name__ == '__main__':
    main()

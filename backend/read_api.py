"""Read-only device API. Trust claims only from the configured API Gateway JWT authorizer."""
import base64
import json
import os
import re
import time
from decimal import Decimal

_tables = None

def tables():
    global _tables
    if _tables is None:
        import boto3
        ddb = boto3.resource('dynamodb')
        _tables = (ddb.Table(os.environ['DEVICES_TABLE']), ddb.Table(os.environ['STATE_TABLE']))
    return _tables


def response(status, body):
    return {'statusCode': status, 'headers': {'content-type': 'application/json', 'cache-control': 'no-store'},
            'body': json.dumps(body, default=lambda v: int(v) if v == int(v) else float(v), allow_nan=False)}


def owned(devices, device, sub):
    item = devices.get_item(Key={'deviceId': device}, ConsistentRead=True).get('Item', {})
    return item if item.get('ownerSub') == sub else None


def public_device(item):
    return {k: item[k] for k in ('deviceId', 'gatewayId', 'status', 'name') if k in item}


def handler(event, context):
    claims = event.get('requestContext', {}).get('authorizer', {}).get('jwt', {}).get('claims', {})
    sub = claims.get('sub')
    if (not isinstance(sub, str) or not sub or claims.get('token_use') != 'access'
            or claims.get('client_id') != os.environ['CLIENT_ID']):
        return response(401, {'error': 'Unauthorized'})
    route = event.get('routeKey')
    if route not in ('GET /devices', 'GET /devices/{deviceId}/state'):
        return response(404, {'error': 'Not found'})
    devices, states = tables()
    try:
        if route == 'GET /devices':
            args = {'IndexName': 'ownerSub-index', 'KeyConditionExpression': 'ownerSub = :owner',
                    'ExpressionAttributeValues': {':owner': sub}, 'Limit': 100}
            token = (event.get('queryStringParameters') or {}).get('nextToken')
            if token:
                try:
                    if len(token) > 2048:
                        raise ValueError()
                    key = json.loads(base64.b64decode(token, validate=True))
                    if (not isinstance(key, dict) or set(key) != {'ownerSub', 'deviceId'}
                            or key['ownerSub'] != sub or not isinstance(key['deviceId'], str)):
                        raise ValueError()
                    args['ExclusiveStartKey'] = key
                except (ValueError, TypeError):
                    return response(400, {'error': 'Invalid pagination token'})
            page = devices.query(**args)
            # GSI is eventually consistent: never authorize solely from its owner projection.
            items = []
            for candidate in page.get('Items', []):
                item = owned(devices, candidate['deviceId'], sub)
                if item:
                    items.append(public_device(item))
            next_key = page.get('LastEvaluatedKey')
            next_token = base64.b64encode(json.dumps(next_key).encode()).decode() if next_key else None
            return response(200, {'devices': items, 'nextToken': next_token})
        device = (event.get('pathParameters') or {}).get('deviceId', '')
        if not isinstance(device, str) or not re.fullmatch(r'node-[0-9]{2}', device):
            return response(404, {'error': 'Not found'})
        registry = owned(devices, device, sub)
        if not registry:
            return response(404, {'error': 'Not found'})
        item = states.get_item(Key={'deviceId': device}, ConsistentRead=True).get('Item')
        # Recheck ownership after the state read to narrow reassignment races.
        if not owned(devices, device, sub):
            return response(404, {'error': 'Not found'})
        now = int(time.time() * 1000)
        if not item:
            return response(200, {'deviceId': device, 'sample': None, 'stale': True, 'reason': 'no_reading', 'serverTime': now})
        sample = {k: item[k] for k in ('deviceId', 'gatewayId', 'ts', 'source', 'tsSource', 'readings', 'state', 'sensorValid', 'rssi') if k in item}
        ts = item.get('ts')
        valid_ts = isinstance(ts, (int, Decimal)) and not isinstance(ts, bool) and 0 < ts <= now + 60000
        age = max(0, now - int(ts)) if valid_ts else None
        reason = ('invalid_timestamp' if not valid_ts else 'gateway_mismatch' if item.get('gatewayId') != registry.get('gatewayId')
                  else 'not_live' if item.get('source') != 'live' else 'old_reading' if age > 30000 else None)
        return response(200, {'deviceId': device, 'sample': sample, 'stale': reason is not None,
                              'reason': reason, 'ageMs': age, 'serverTime': now})
    except Exception:
        # Do not log request events, bearer tokens, user attributes or raw database errors.
        print('Read API request failed')
        return response(500, {'error': 'Unable to load device data'})

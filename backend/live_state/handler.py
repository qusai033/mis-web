"""Latest live state only. History remains a separate IoT rule action."""
import json
import os
import re
import time
from decimal import Decimal


def state_table():
    import boto3
    return boto3.resource('dynamodb').Table(os.environ['STATE_TABLE'])


def handler(event, context):
    item = json.loads(json.dumps(event, allow_nan=False), parse_float=Decimal)
    ts = item.get('ts')
    now = int(time.time() * 1000)
    if (item.get('kind') != 'telemetry' or item.get('source') != 'live'
            or type(item.get('v')) is not int or item['v'] != 1
            or not re.fullmatch(r'node-[0-9]{2}', str(item.get('deviceId', '')))
            or not re.fullmatch(r'gw-[A-Za-z0-9-]{1,40}', str(item.get('gatewayId', '')))
            or type(ts) is not int or not now - 86400000 <= ts <= now + 60000
            or not isinstance(item.get('readings'), dict)
            or not isinstance(item.get('state'), dict)):
        raise ValueError('Invalid live telemetry envelope or timestamp')
    try:
        state_table().put_item(
            Item=item,
            ConditionExpression='attribute_not_exists(#device) OR #ts < :incoming',
            ExpressionAttributeNames={'#device': 'deviceId', '#ts': 'ts'},
            ExpressionAttributeValues={':incoming': ts})
    except Exception as exc:
        if getattr(exc, 'response', {}).get('Error', {}).get('Code') != 'ConditionalCheckFailedException':
            raise  # Infrastructure failures must be retried, not mislabeled as stale.
        status = 'ignored_not_newer'
    else:
        status = 'updated'
    print(json.dumps({'deviceId': item['deviceId'], 'ts': ts, 'status': status}))
    return {'deviceId': item['deviceId'], 'ts': ts, 'status': status}

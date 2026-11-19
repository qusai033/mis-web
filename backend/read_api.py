"""Device read/control API. Trust claims only from the configured JWT authorizer."""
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
    if route not in ('GET /devices', 'GET /devices/{deviceId}/state', 'GET /devices/{deviceId}/history'):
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
        if route == 'GET /devices/{deviceId}/history':
            return history_response(event, devices, device, sub)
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

# Commands use the same API authorizer, but are persisted before MQTT publication.
def command_table():
    import boto3
    return boto3.resource('dynamodb').Table(os.environ['COMMANDS_TABLE'])


def reserve_command(record):
    import boto3
    from boto3.dynamodb.types import TypeSerializer
    serialize = TypeSerializer().serialize
    boto3.client('dynamodb').transact_write_items(TransactItems=[
        {'ConditionCheck': {'TableName': os.environ['DEVICES_TABLE'],
            'Key': {'deviceId': {'S': record['deviceId']}},
            'ConditionExpression': 'ownerSub = :owner AND gatewayId = :gateway',
            'ExpressionAttributeValues': {':owner': {'S': record['ownerSub']}, ':gateway': {'S': record['gatewayId']}}}},
        {'Put': {'TableName': os.environ['COMMANDS_TABLE'],
            'Item': {k: serialize(v) for k, v in record.items()},
            'ConditionExpression': 'attribute_not_exists(cmdId)'}}])


def publish_command(record):
    import boto3
    from botocore.config import Config
    # Do not automatically republish after an ambiguous network response.
    client = boto3.client('iot-data', endpoint_url=os.environ['IOT_ENDPOINT'],
                          config=Config(connect_timeout=3, read_timeout=3, retries={'total_max_attempts': 1}))
    payload = {k: record[k] for k in ('cmdId', 'deviceId', 'gatewayId', 'action', 'issuedAt', 'expiresAt')}
    payload.update(v=1, kind='command', issuedBy=record['ownerSub'], params=json.loads(record['paramsJson']))
    client.publish(topic=f"mis/{record['gatewayId']}/nodes/{record['deviceId']}/cmd", qos=1,
                   retain=False, payload=json.dumps(payload).encode())


def parse_command(event):
    import math
    import uuid
    raw = event.get('body') or ''
    if len(raw) > 4096:
        raise ValueError('Command body is too large')
    if event.get('isBase64Encoded'):
        raw = base64.b64decode(raw, validate=True).decode()
    body = json.loads(raw)
    if not isinstance(body, dict) or set(body) != {'requestId', 'action', 'params'}:
        raise ValueError('Expected requestId, action and params only')
    if str(uuid.UUID(body['requestId'])) != body['requestId']:
        raise ValueError('requestId must be a canonical UUID')
    action, params = body['action'], body['params']
    if not isinstance(params, dict):
        raise ValueError('Invalid command parameters')
    if action == 'set_mode':
        valid = set(params) == {'mode'} and params['mode'] in ('auto', 'manual')
    elif action == 'set_output':
        valid = set(params) == {'output'} and params['output'] in ('on', 'off')
    elif action == 'set_settings':
        valid = set(params) == {'tempThresholdC', 'humidityThresholdPct'}
        for key, low, high in [('tempThresholdC', 10, 40), ('humidityThresholdPct', 10, 95)]:
            value = params.get(key)
            valid = valid and type(value) in (int, float) and math.isfinite(value) and low <= value <= high
    else:
        valid = False
    if not valid:
        raise ValueError('Unsupported action or invalid parameters')
    return body


def command_view(record, states):
    now = int(time.time() * 1000)
    status = record['status']
    if status not in ('applied', 'rejected'):
        latest = states.get_item(Key={'deviceId': record['deviceId']}, ConsistentRead=True).get('Item', {})
        ack = (latest.get('state') or {}).get('lastCmd') or {}
        if (latest.get('source') == 'live' and latest.get('gatewayId') == record['gatewayId']
                and record['issuedAt'] <= latest.get('ts', 0) <= now + 60000
                and ack.get('cmdId') == record['cmdId'] and ack.get('status') in ('applied', 'rejected')):
            status = ack['status']
            command_table().update_item(Key={'cmdId':record['cmdId']},
                UpdateExpression='SET #s = :s', ExpressionAttributeNames={'#s':'status'},
                ExpressionAttributeValues={':s':status})
        elif now >= record['expiresAt']:
            status = 'unconfirmed'
    return {k:record[k] for k in ('cmdId','deviceId','action','issuedAt','expiresAt')} | {'status':status}


read_handler = handler

def handler(event, context):
    import uuid
    route = event.get('routeKey', '')
    if route not in ('POST /devices/{deviceId}/commands', 'GET /devices/{deviceId}/commands/{cmdId}'):
        return read_handler(event, context)
    claims = event.get('requestContext', {}).get('authorizer', {}).get('jwt', {}).get('claims', {})
    owner = claims.get('sub')
    if not isinstance(owner, str) or not owner or claims.get('token_use') != 'access' or claims.get('client_id') != os.environ['CLIENT_ID']:
        return response(401, {'error':'Unauthorized'})
    device = (event.get('pathParameters') or {}).get('deviceId', '')
    if device not in ('node-01','node-02'):
        return response(404, {'error':'Not found'})
    try:
        devices, states = tables()
        registry = owned(devices, device, owner)
        if not registry:
            return response(404, {'error':'Not found'})
        commands = command_table()
        if route.startswith('GET '):
            cmd_id = (event.get('pathParameters') or {}).get('cmdId', '')
            if not isinstance(cmd_id,str) or len(cmd_id) != 36:
                return response(404, {'error':'Not found'})
            record = commands.get_item(Key={'cmdId':cmd_id}, ConsistentRead=True).get('Item')
            if not record or record.get('ownerSub') != owner or record.get('deviceId') != device:
                return response(404, {'error':'Not found'})
            return response(200, command_view(record, states))
        try:
            body = parse_command(event)
        except (ValueError, TypeError, AttributeError, UnicodeError):
            return response(400, {'error':'Invalid command. Check action, parameters and request ID.'})
        cmd_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"mis:{owner}:{device}:{body['requestId']}"))
        params_json = json.dumps(body['params'], sort_keys=True, separators=(',', ':'))
        def existing_response(record):
            if record.get('ownerSub') != owner or record.get('deviceId') != device or record.get('action') != body['action'] or record.get('paramsJson') != params_json:
                return response(409, {'error':'Request ID already used for another command'})
            return response(200, command_view(record, states))
        existing = commands.get_item(Key={'cmdId':cmd_id}, ConsistentRead=True).get('Item')
        if existing:
            return existing_response(existing)
        gateway = registry.get('gatewayId')
        if gateway not in ('gw-mock','gw-01'):
            return response(409, {'error':'Device gateway is not configured for control'})
        now = int(time.time() * 1000)
        latest = states.get_item(Key={'deviceId':device}, ConsistentRead=True).get('Item', {})
        ts = latest.get('ts', 0)
        if (latest.get('gatewayId') != gateway or latest.get('source') != 'live'
                or not isinstance(ts,(int,Decimal)) or not now-30000 <= ts <= now+5000):
            return response(409, {'error':'Device readings are stale. Restore the gateway before sending commands.'})
        record = {'cmdId':cmd_id,'deviceId':device,'gatewayId':gateway,'ownerSub':owner,
                  'action':body['action'],'paramsJson':params_json,'issuedAt':now,'expiresAt':now+60000,'status':'pending'}
        try:
            reserve_command(record)
        except Exception:
            # A duplicate request or changed owner can cancel the transaction. Never publish on failure.
            existing = commands.get_item(Key={'cmdId':cmd_id}, ConsistentRead=True).get('Item')
            if existing:
                return existing_response(existing)
            return response(409, {'error':'Command was not reserved. Refresh device ownership and retry.'})
        # Recheck after reservation; there is no cross-service atomic transaction with MQTT.
        current = owned(devices, device, owner)
        if not current or current.get('gatewayId') != gateway:
            return response(409, {'error':'Device assignment changed. Command was not published.'})
        try:
            publish_command(record)
            record['status'] = 'published'
        except Exception:
            record['status'] = 'delivery_unknown'
        try:
            commands.update_item(Key={'cmdId':cmd_id}, UpdateExpression='SET #s = :s',
                ConditionExpression='#s = :pending', ExpressionAttributeNames={'#s':'status'},
                ExpressionAttributeValues={':s':record['status'],':pending':'pending'})
        except Exception:
            pass  # Keep reserved record; never republish because a status update failed.
        return response(202, command_view(record, states))
    except Exception:
        print('Command API request failed')
        return response(500, {'error':'Command outcome could not be determined. Retry with the same request ID.'})


def telemetry_table():
    import boto3
    return boto3.resource('dynamodb').Table(os.environ['TELEMETRY_TABLE'])


def history_response(event, devices, device, owner):
    """One bounded query; never scan or silently present a partial window as complete."""
    params = event.get('queryStringParameters') or {}
    hours = params.get('hours', '1')
    now = int(time.time() * 1000)
    absolute = bool(set(params) & {'start', 'end', 'before'})
    query_end = now
    if absolute:
        try:
            if set(params) - {'start', 'end', 'before'}:
                raise ValueError()
            values = [params.get(key) for key in ('start', 'end')]
            if 'before' in params:
                values.append(params['before'])
            if any(not isinstance(v, str) or not v.isascii() or not v.isdecimal() or len(v) > 13 for v in values):
                raise ValueError()
            start, end, *cursor = map(int, values)
            if not (0 <= start <= end <= now + 32 * 86400000 and end - start <= 32 * 86400000):
                raise ValueError()
            if cursor and not start < cursor[0] <= end:
                raise ValueError()
            query_end = cursor[0] - 1 if cursor else end
        except ValueError:
            return response(400, {'error': 'Choose a valid calendar window of at most 32 days.'})
    else:
        if set(params) - {'hours'} or hours not in ('1', '6', '24'):
            return response(400, {'error': 'hours must be 1, 6 or 24'})
        end = now
        start = end - int(hours) * 3600000
    page = telemetry_table().query(
        KeyConditionExpression='deviceId = :device AND #ts BETWEEN :start AND :end',
        ExpressionAttributeNames={'#ts': 'ts', '#source': 'source'},
        ExpressionAttributeValues={':device': device, ':start': start, ':end': query_end},
        ProjectionExpression='deviceId, #ts, gatewayId, readings, #source, sensorValid',
        ScanIndexForward=False, Limit=1000, ConsistentRead=True)
    # Check again after reading, before returning any historical data.
    if not owned(devices, device, owner):
        return response(404, {'error': 'Not found'})
    points = sorted(page.get('Items', []), key=lambda item: item['ts'])
    key = page.get('LastEvaluatedKey')
    if absolute:
        return response(200, {'deviceId': device, 'start': start, 'end': end,
                              'points': points, 'truncated': bool(key and key['ts'] > start),
                              'before': int(key['ts']) if key and key['ts'] > start else None,
                              'limit': 1000})
    return response(200, {'deviceId': device, 'start': start, 'end': end,
                          'points': points, 'truncated': bool(key), 'limit': 1000})


def public_readings():
    devices, states = tables()
    now = int(time.time() * 1000)
    rows = []
    for device in ('node-01', 'node-02'):
        key = {'deviceId': device}
        reg = devices.get_item(Key=key, ConsistentRead=True).get('Item', {})
        if reg.get('gatewayId') != 'gw-01':
            continue
        item = states.get_item(Key=key, ConsistentRead=True).get('Item', {})
        ts = item.get('ts')
        sample = None
        if (item.get('source') == 'live' and item.get('gatewayId') == 'gw-01'
                and isinstance(ts, (int, Decimal)) and not isinstance(ts, bool)
                and (not isinstance(ts, Decimal) or ts.is_finite()) and 0 < ts <= now + 5000):
            reading = item.get('readings')
            reading = reading if isinstance(reading, dict) else {}
            valid = item.get('sensorValid') is True
            values = {}
            for field, low, high in (('temperatureC', -100, 150), ('humidityPct', 0, 100)):
                v = reading.get(field)
                if valid and isinstance(v, (int, Decimal)) and not isinstance(v, bool) and (not isinstance(v, Decimal) or v.is_finite()) and low <= v <= high:
                    values[field] = v
            sample = dict(ts=ts, readings=values, gatewayId='gw-01', source='live', sensorValid=valid)
        rows.append(dict(deviceId=device, gatewayId='gw-01', sample=sample,
                         stale=sample is None or now - ts > 30000))
    return response(200, {'devices': rows})


def remove_node(event, owner):
    device = (event.get('pathParameters') or {}).get('deviceId')
    if device not in ('node-01', 'node-02'):
        return response(404, {'error': 'Not found'})
    devices, _ = tables()
    try:
        devices.update_item(Key={'deviceId': device},
            UpdateExpression='SET #s = :removed, everClaimed = :yes, claimOwnerSub = :owner REMOVE ownerSub, claimCodeHash, claimExpiresAt, pairingCodeHash',
            ConditionExpression='ownerSub = :owner',
            ExpressionAttributeNames={'#s':'status'},
            ExpressionAttributeValues={':owner':owner, ':yes':True, ':removed':'removed'})
    except Exception as exc:
        if getattr(exc, 'response', {}).get('Error', {}).get('Code') == 'ConditionalCheckFailedException':
            return response(404, {'error': 'Not found'})
        raise
    return response(200, {'deviceId': device, 'removed': True})


# Registration consumes a high-entropy provisioning code in one conditional update.
previous_handler = handler

def handler(event, context):
    route = event.get('routeKey')
    if route == 'GET /public/readings':
        try:
            return public_readings()
        except Exception:
            return response(503, {'error': 'Public readings are temporarily unavailable.'})
    if route not in ('POST /devices/register', 'POST /devices/{deviceId}/remove'):
        return previous_handler(event, context)
    import hashlib
    claims = event.get('requestContext', {}).get('authorizer', {}).get('jwt', {}).get('claims', {})
    owner = claims.get('sub')
    if not isinstance(owner, str) or not owner or claims.get('token_use') != 'access' or claims.get('client_id') != os.environ['CLIENT_ID']:
        return response(401, {'error':'Unauthorized'})
    if route == 'POST /devices/{deviceId}/remove':
        try:
            return remove_node(event, owner)
        except Exception:
            return response(503, {'error': 'Removal could not be verified. Refresh your devices.'})
    try:
        raw = event.get('body') or ''
        if len(raw)>2048: raise ValueError()
        if event.get('isBase64Encoded'): raw=base64.b64decode(raw,validate=True).decode()
        body=json.loads(raw)
        if not isinstance(body,dict) or set(body)!={'deviceId','claimCode'}: raise ValueError()
        device,code=body['deviceId'],body['claimCode']
        if device not in ('node-01','node-02') or not isinstance(code,str) or not re.fullmatch('(?:mis1-)?[0-9a-f]{64}',code): raise ValueError()
    except (ValueError,TypeError,UnicodeError):
        return response(400,{'error':'Enter node-01 or node-02 and the private claim or pairing code supplied with it.'})
    try:
        devices,_=tables()
        # Retrying after a lost success response is safe; never disclose another owner.
        existing=devices.get_item(Key={'deviceId':device},ConsistentRead=True).get('Item',{})
        if existing.get('ownerSub')==owner:
            return response(200,{'device':public_device(existing),'alreadyRegistered':True})
        values={':owner':owner,':claimed':'claimed',':hash':hashlib.sha256(code.encode()).hexdigest()}
        guard='attribute_exists(deviceId) AND attribute_not_exists(ownerSub)'
        if code.startswith('mis1-'):
            guard+=' AND pairingCodeHash = :hash AND gatewayId = :physical AND attribute_not_exists(everClaimed) AND #status = :available AND attribute_not_exists(claimCodeHash) AND attribute_not_exists(claimOwnerSub)'
            values.update({':available':'available',':physical':'gw-01'})
        else:
            guard+=(' AND claimCodeHash = :hash AND claimExpiresAt > :now AND gatewayId IN (:mock, :physical)'
                    ' AND (claimOwnerSub = :owner OR (attribute_not_exists(claimOwnerSub) AND attribute_not_exists(everClaimed)))')
            values.update({':now':int(time.time()),':mock':'gw-mock',':physical':'gw-01'})
        try:
            result=devices.update_item(Key={'deviceId':device},
                UpdateExpression='SET ownerSub = :owner, #status = :claimed, everClaimed = :true REMOVE claimCodeHash, claimExpiresAt, pairingCodeHash, claimOwnerSub',
                ConditionExpression=guard,
                ExpressionAttributeNames={'#status':'status'},
                ExpressionAttributeValues={**values, ':true':True},
                ReturnValues='ALL_NEW')
        except Exception as exc:
            if getattr(exc,'response',{}).get('Error',{}).get('Code')!='ConditionalCheckFailedException': raise
            latest=devices.get_item(Key={'deviceId':device},ConsistentRead=True).get('Item',{})
            if latest.get('ownerSub')==owner:
                return response(200,{'device':public_device(latest),'alreadyRegistered':True})
            return response(409,{'error':'Unable to register this node. Check the private code and node availability.'})
        return response(201,{'device':public_device(result['Attributes']),'alreadyRegistered':False})
    except Exception:
        print('Registration request failed')  # Never log the event, token or code.
        return response(500,{'error':'Registration outcome is uncertain. Refresh your devices or retry the same details.'})

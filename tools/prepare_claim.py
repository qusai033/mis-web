"""Administrator-only provisioning. Never commit the printed code or save it in logs."""
import argparse
import hashlib
import secrets
import time
import boto3

p=argparse.ArgumentParser()
p.add_argument('--device',choices=['node-01','node-02'],required=True)
p.add_argument('--reclaim-own-node',help='Explicitly release this exact current owner sub for a same-account registration demonstration')
a=p.parse_args()
table=boto3.resource('dynamodb',region_name='us-east-2').Table('mis_devices')
item=table.get_item(Key={'deviceId':a.device},ConsistentRead=True).get('Item',{})
if item.get('gatewayId') not in ('gw-mock','gw-01'):raise SystemExit('Provision a registry entry with a supported gateway first')
owner=item.get('ownerSub')
if owner and owner!=a.reclaim_own_node:raise SystemExit('Node has an owner. Refusing to change the assignment.')
if a.reclaim_own_node and owner!=a.reclaim_own_node:raise SystemExit('Current owner does not match supplied sub')
code=secrets.token_hex(32)
values={':hash':hashlib.sha256(code.encode()).hexdigest(),':expires':int(time.time())+3600,':gateway':item['gatewayId'],':available':'available'}
condition='attribute_exists(deviceId) AND gatewayId = :gateway AND '
if owner:
    condition+='ownerSub = :owner';values[':owner']=owner
else:condition+='attribute_not_exists(ownerSub)'
table.update_item(Key={'deviceId':a.device},ConditionExpression=condition,
    UpdateExpression='SET claimCodeHash = :hash, claimExpiresAt = :expires, #s = :available REMOVE ownerSub',
    ExpressionAttributeNames={'#s':'status'},ExpressionAttributeValues=values)
print('Private one-time claim code (expires in one hour):')
print(code)
print('Register this node in the website using the intended account. Do not share this code in chat or commit it.')

import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock,patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import read_api
class Conflict(Exception):response={'Error':{'Code':'ConditionalCheckFailedException'}}
class RegistrationTests(unittest.TestCase):
 def setUp(self):
  os.environ['CLIENT_ID']='client';self.table=Mock();read_api._tables=(self.table,Mock())
  self.table.get_item.return_value={}
  self.table.update_item.return_value={'Attributes':{'deviceId':'node-02','ownerSub':'me','gatewayId':'gw-mock','claimCodeHash':'secret'}}
  self.event={'routeKey':'POST /devices/register','requestContext':{'authorizer':{'jwt':{'claims':{'sub':'me','client_id':'client','token_use':'access'}}}},'body':json.dumps({'deviceId':'node-02','claimCode':'a'*64})}
 def call(self):
  r=read_api.handler(self.event,None);return r['statusCode'],json.loads(r['body'])
 def test_auth_before_database(self):
  self.event['requestContext']={};self.assertEqual(self.call()[0],401);self.table.get_item.assert_not_called()
 def test_id_token_rejected(self):
  self.event['requestContext']['authorizer']['jwt']['claims']['token_use']='id';self.assertEqual(self.call()[0],401)
 def test_success_condition_expiry_and_no_secrets(self):
  code,body=self.call();self.assertEqual(code,201);self.assertNotIn('secret',str(body));self.assertNotIn('ownerSub',body['device'])
  args=self.table.update_item.call_args.kwargs
  for guard in ('attribute_not_exists(ownerSub)','claimCodeHash = :hash','claimExpiresAt > :now','attribute_exists(deviceId)'):self.assertIn(guard,args['ConditionExpression'])
  self.assertNotEqual(args['ExpressionAttributeValues'][':hash'],'a'*64)
  self.assertIn('REMOVE claimCodeHash, claimExpiresAt',args['UpdateExpression'])
 def test_bad_code_expired_owned_and_race_same_generic_response(self):
  self.table.update_item.side_effect=Conflict()
  for item in ({},{'ownerSub':'other'}):
   self.table.get_item.return_value={'Item':item};self.assertEqual(self.call()[0],409)
 def test_retry_same_owner_no_write(self):
  self.table.get_item.return_value={'Item':{'ownerSub':'me','deviceId':'node-02'}}
  self.assertEqual(self.call()[0],200);self.table.update_item.assert_not_called()
 def test_no_arbitrary_ids_fields_or_small_codes(self):
  for body in ({'deviceId':'node-99','claimCode':'a'*64},{'deviceId':'node-02','claimCode':'123'},{'deviceId':'node-02','claimCode':'a'*64,'ownerSub':'other'}):
   self.event['body']=json.dumps(body);self.assertEqual(self.call()[0],400)
  self.table.update_item.assert_not_called()
 def test_errors_not_mislabeled_as_claim_failures(self):
  self.table.update_item.side_effect=RuntimeError('private');self.assertEqual(self.call()[0],500)
 def test_pairing_consumes_only_matching_first_claim_on_physical_gateway(self):
  self.event['body']=json.dumps({'deviceId':'node-02','claimCode':'mis1-'+'a'*64})
  self.table.update_item.return_value={'Attributes':{'deviceId':'node-02','ownerSub':'me','gatewayId':'gw-01','pairingCodeHash':'secret'}}
  status,body=self.call()
  self.assertEqual(status,201)
  self.assertNotIn('secret',str(body))
  query=self.table.update_item.call_args.kwargs
  for guard in ('attribute_not_exists(ownerSub)','pairingCodeHash = :hash','gatewayId = :physical','attribute_not_exists(everClaimed)','attribute_not_exists(claimOwnerSub)'):
   self.assertIn(guard,query['ConditionExpression'])
  self.assertIn('everClaimed = :true',query['UpdateExpression'])
  self.assertIn('pairingCodeHash',query['UpdateExpression'].split(' REMOVE ')[1])
  self.assertEqual(query['ExpressionAttributeValues'][':physical'],'gw-01')

 def test_pairing_race_loser_denied_and_same_owner_can_retry(self):
  self.event['body']=json.dumps({'deviceId':'node-02','claimCode':'mis1-'+'a'*64})
  self.table.update_item.side_effect=Conflict()
  for winner,expected in [('other',409),('me',200)]:
   self.table.get_item.side_effect=[{}, {'Item':{'ownerSub':winner,'deviceId':'node-02'}}]
   self.assertEqual(self.call()[0],expected)

 def test_legacy_reclaim_requires_original_owner_when_bound(self):
  self.assertEqual(self.call()[0],201)
  self.assertIn('(claimOwnerSub = :owner OR (attribute_not_exists(claimOwnerSub) AND attribute_not_exists(everClaimed)))',
                self.table.update_item.call_args.kwargs['ConditionExpression'])

 def test_transfer_not_exposed(self):
  for route in ('POST /devices/{deviceId}/transfer', 'POST /devices/{deviceId}/transfer/accept'):
   self.event['routeKey']=route
   self.assertEqual(self.call()[0],404)
  self.table.update_item.assert_not_called()

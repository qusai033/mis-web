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

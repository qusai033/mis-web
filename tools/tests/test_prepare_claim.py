import hashlib
import unittest
from unittest.mock import Mock
from tools.prepare_claim import prepare


class PrepareClaimTests(unittest.TestCase):
    def test_pairing_card_hash_only_and_atomic_eligibility(self):
        table = Mock()
        code = prepare(table, 'node-01', pairing=True)
        self.assertRegex(code, r'^mis1-[0-9a-f]{64}$')
        update = table.update_item.call_args.kwargs
        self.assertEqual(update['ExpressionAttributeValues'][':hash'], hashlib.sha256(code.encode()).hexdigest())
        self.assertNotIn(code, str(update))
        for field in ('ownerSub', 'everClaimed', 'claimCodeHash', 'claimOwnerSub', 'pairingCodeHash'):
            self.assertIn(f'attribute_not_exists({field})', update['ConditionExpression'])
        self.assertEqual(update['ExpressionAttributeValues'][':gateway'], 'gw-01')

    def test_revoke_requires_unused_card(self):
        table = Mock()
        self.assertIsNone(prepare(table, 'node-01', revoke=True))
        update = table.update_item.call_args.kwargs
        self.assertIn('attribute_exists(pairingCodeHash)', update['ConditionExpression'])
        self.assertIn('attribute_not_exists(ownerSub)', update['ConditionExpression'])
        self.assertEqual(update['UpdateExpression'], 'REMOVE pairingCodeHash')

    def test_reclaim_is_bound_when_minted_and_preserved_if_reissued(self):
        table = Mock()
        table.get_item.return_value = {'Item': {'gatewayId': 'gw-01', 'ownerSub':'original'}}
        prepare(table, 'node-01', reclaim='original')
        update = table.update_item.call_args.kwargs
        self.assertIn('claimOwnerSub = :owner', update['UpdateExpression'])
        self.assertEqual(update['ExpressionAttributeValues'][':owner'], 'original')
        table.get_item.return_value = {'Item': {'gatewayId': 'gw-01', 'claimOwnerSub':'original'}}
        prepare(table, 'node-01')
        update = table.update_item.call_args.kwargs
        self.assertNotIn('claimOwnerSub', update['UpdateExpression'])
        self.assertIn('attribute_not_exists(pairingCodeHash)', update['ConditionExpression'])

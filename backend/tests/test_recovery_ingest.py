"""Offline contract checks for the user-supplied deployed recovery handler."""
import copy
import importlib.util
import io
import sys
import types
import unittest
from contextlib import redirect_stdout
from decimal import Decimal
from pathlib import Path
from unittest.mock import MagicMock, patch


class RecoveryIngestTests(unittest.TestCase):
    def setUp(self):
        self.now = 1_800_000_000_000
        self.ddb = MagicMock()
        self.tables = {name: MagicMock() for name in ('mis_telemetry', 'mis_recovery_log')}
        # Unexpected table access fails immediately, including latest state.
        self.ddb.Table.side_effect = self.tables.__getitem__
        fake = types.ModuleType('boto3')
        fake.resource = MagicMock(return_value=self.ddb)
        path = Path(__file__).resolve().parents[1] / 'recovery_ingest' / 'handler.py'
        spec = importlib.util.spec_from_file_location('captured_recovery_handler', path)
        self.module = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {'boto3': fake}), patch.dict('os.environ', {
            'TELEMETRY_TABLE': 'mis_telemetry', 'RECOVERY_LOG_TABLE': 'mis_recovery_log'
        }):
            spec.loader.exec_module(self.module)
        self.module._now_ms = lambda: self.now
        self.writer = self.tables['mis_telemetry'].batch_writer.return_value.__enter__.return_value
        self.batch = {
            'kind': 'recovery', 'v': 1, 'batchId': 'offline-test', 'gatewayId': 'gw-01',
            'part': 1, 'parts': 1, 'outageStart': self.now - 300_000,
            'outageEnd': self.now, 'uploadedAt': self.now, 'uploadUptimeMs': 400_000,
            'records': [{'deviceId': 'node-01', 'seq': 1, 'ts': self.now - 60_000,
                         'readings': {'temperatureC': 24.5, 'humidityPct': 45}}]
        }

    def invoke(self):
        with redirect_stdout(io.StringIO()):
            return self.module.handler(self.batch, None)

    def test_historical_write_keeps_original_time_and_uses_only_two_tables(self):
        self.assertEqual(self.invoke(), {'accepted': 1, 'rejected': 0})
        item = self.writer.put_item.call_args.kwargs['Item']
        self.assertEqual(item['ts'], self.now - 60_000)
        self.assertEqual(item['source'], 'recovery')
        self.assertEqual(item['readings']['temperatureC'], Decimal('24.5'))
        self.assertEqual([c.args[0] for c in self.ddb.Table.call_args_list],
                         ['mis_telemetry', 'mis_recovery_log'])
        self.assertEqual(self.tables['mis_recovery_log'].put_item.call_args.kwargs['Item']['accepted'], 1)

    def test_uptime_reconstructs_original_measurement_time(self):
        record = self.batch['records'][0]
        record.pop('ts')
        record.update(tsSource='uptime', uptimeMs=100_000)
        self.assertEqual(self.invoke()['accepted'], 1)
        self.assertEqual(self.writer.put_item.call_args.kwargs['Item']['ts'], self.now - 300_000)

    def test_invalid_records_are_rejected_without_history_writes(self):
        original = self.batch['records'][0]
        records = [copy.deepcopy(original) for _ in range(5)]
        records[0].pop('ts')
        records[1]['deviceId'] = 'unknown'
        records[2]['readings']['temperatureC'] = True
        records[3]['ts'] = self.now - 86_400_001
        records[4]['ts'] = self.now + 60_001
        self.batch['records'] = records
        self.assertEqual(self.invoke(), {'accepted': 0, 'rejected': 5})
        self.writer.put_item.assert_not_called()

    def test_rejection_log_is_capped_but_return_count_is_full(self):
        self.batch['records'] = [{} for _ in range(55)]
        self.assertEqual(self.invoke(), {'accepted': 0, 'rejected': 55})
        row = self.tables['mis_recovery_log'].put_item.call_args.kwargs['Item']
        self.assertEqual(len(row['rejected']), 50)

    def test_wrong_contract_is_rejected_before_any_write(self):
        self.batch['kind'] = 'telemetry'
        with self.assertRaises(ValueError):
            self.invoke()
        self.tables['mis_telemetry'].batch_writer.assert_not_called()
        self.tables['mis_recovery_log'].put_item.assert_not_called()


if __name__ == '__main__':
    unittest.main()

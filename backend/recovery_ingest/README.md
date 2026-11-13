# Recovery ingestion Lambda source capture

`handler.py` is the source pasted by Qusai from the deployed function on November 13, 2026. It is preserved without functional edits. This is a user-supplied source capture, not an independently downloaded or hash-verified AWS export.

## Recorded AWS configuration

| Setting | Value |
| --- | --- |
| Function | `mis-recovery-ingest` |
| Region | `us-east-2` |
| Runtime | Python 3.12 |
| Handler | `handler.handler` |
| TELEMETRY_TABLE | `mis_telemetry` |
| RECOVERY_LOG_TABLE | `mis_recovery_log` |
| IoT rule | `mis_recovery` |
| Topic | `mis/+/recovery` |

These settings were supplied in the project's earlier AWS audit/configuration output. Reconfirm them in AWS before any future deployment. The existing rule filters recovery messages and matches gatewayId to the topic; its Lambda invocation permission was also inspected earlier. This capture does not recreate or modify the rule, permissions, execution role, tables, or function.

The handler uses boto3 and requires access to write history items and recovery-log rows. The history key is `(deviceId, ts)`; the log key is `(batchId, part)`. It does not open or write `mis_device_state`. Existing timestamp keys are overwritten rather than appended, so redelivery does not create extra history keys, but this is not an exactly-once transaction across the two tables. Reprocessing can change ingestion metadata and age-based acceptance results.

## Validation and limits

Run `python3 -m unittest discover -s backend/tests -p test_recovery_ingest.py -v` from the repository root. Tests stub DynamoDB and the clock; no AWS credentials or live requests are needed. They cover history-only writes, original timestamps, float-to-Decimal conversion, uptime reconstruction, rejected records, rejection-log capping, and contract rejection.

The source capture intentionally does not strengthen validation or change deployed behavior. Full batch shape, sequence fields, sensor ranges/validity, uptime continuity across resets and ownership are not comprehensively validated by this handler. Some malformed messages raise rather than produce per-record rejections. A valid batch with no records logs zero accepted/zero rejected. Only the first 50 rejection details are retained. Partial writes can precede an exception; retry behavior and live ingestion require separate AWS evidence.

No deployment is required to capture this code. The existing read-API template does not deploy this standalone function. For any future packaging, place `handler.py` at the deployment package root to retain `handler.handler`; preserve the existing environment and IAM configuration.

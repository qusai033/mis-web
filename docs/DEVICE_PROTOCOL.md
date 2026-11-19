# Device interfaces

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Install the Nano and gateway firmware together. The inner BLE frames use binary version 2; MQTT uses JSON version 1. The updated BLE firmware requires the additional [authentication exchange](BLE_SECURITY.md) before it uses these frames. Multibyte BLE integers are little-endian, independent of C++ structure layout.

## BLE

Service: `7e400001-b5a3-f393-e0a9-e50e24dcca9e`. Telemetry characteristic replaces `0001` with `0002` (read); command characteristic uses `0003` (write with response). Advertised names are `node-01` and `node-02`.

Telemetry is exactly 20 bytes:

| Offset | Bytes | Meaning |
|---|---|---|
| 0 | 1 | Version = 2 |
| 1 | 1 | Node number, 1 or 2 |
| 2 | 1 | Flags: bit 0 sensor valid, bit 1 auto mode, bit 2 output on |
| 3 | 1 | Last command result: 0 none, 1 applied, 2 rejected |
| 4 | 2 | Sequence counter, wraps at 65536 |
| 6 | 2 | Signed temperature, hundredths of Celsius |
| 8 | 2 | Humidity, hundredths of percent |
| 10 | 2 | Signed temperature threshold, hundredths of Celsius |
| 12 | 2 | Humidity threshold, hundredths of percent |
| 14 | 4 | Last command token |
| 18 | 2 | Reserved, zero |

Command is exactly 12 bytes:

| Offset | Bytes | Meaning |
|---|---|---|
| 0 | 1 | Version = 2 |
| 1 | 1 | Target node number |
| 2 | 1 | Operation: 1 set mode, 2 set output, 3 set settings |
| 3 | 1 | Mode: 0 manual/1 auto; output: 0 off/1 on |
| 4 | 4 | Nonzero command token |
| 8 | 2 | Signed temperature threshold for operation 3 |
| 10 | 2 | Humidity threshold for operation 3 |

The node ignores malformed/wrong-target packets and does not apply its most recent token twice. Thresholds must both be valid (10–40 °C and 10–95%). A manual output command also selects manual mode. Auto mode turns the output on when either threshold is reached, and off on invalid sensor readings. Settings and deduplication state are volatile across resets.

## MQTT

All timestamps below are Unix milliseconds. Gateway identity is `gw-01`. Telemetry topics are `mis/gw-01/nodes/{deviceId}/telemetry`; commands use the corresponding `/cmd` suffix. Gateway status and recovery use `mis/gw-01/status` and `mis/gw-01/recovery`.

An operator or authenticated backend sends:

```json
{
  "v": 1,
  "kind": "command",
  "deviceId": "node-01",
  "cmdId": "unique-command-id",
  "issuedAt": 1790000000000,
  "expiresAt": 1790000060000,
  "action": "set_output",
  "params": {"output": "on"}
}
```

Replace example times with current times. Other actions are `set_mode` with `params.mode` (`auto`/`manual`), and `set_settings` with both `params.tempThresholdC` and `params.humidityThresholdPct`. IDs must be 1–36 characters. Commands must be unexpired with a lifetime of at most 120 seconds; an issue time up to five seconds ahead is tolerated. Topic and payload device IDs must match. The gateway remembers the last eight forwarded command IDs per node.

Telemetry contains `v`, `kind=telemetry`, `gatewayId`, `msgId`, `deviceId`, `seq`, `ts`, `tsSource`, `uptimeMs`, `rssi`, `sensorValid`, `readings` and `state`. Readings are `temperatureC`/`humidityPct`, or null when invalid. State contains `mode`, `output`, `settings`, and `lastCmd`. A matched reported token produces `lastCmd={cmdId,status,error}`; a BLE write or broker acknowledgment alone does not prove execution. A rapid sequence of commands can supersede an earlier report; final acceptance tests must inspect the matching acknowledgment for each command before sending the next.

Recovery contains `kind=recovery`, `gatewayId`, `batchId`, `part=1`, `parts=1`, `outageStart`, `outageEnd`, `uploadedAt`, `uploadUptimeMs`, `droppedCount`, and up to ten `records`. Each record uses the telemetry reading/state fields and its original gateway receipt time. A batch's outageStart/outageEnd bound that upload, not necessarily the entire network outage. The existing recovery Lambda must write history only. QoS 1 can deliver duplicates; ingestion must be idempotent using the existing device/timestamp key and must keep old records out of latest state.

The powered RAM buffer covers the required five-minute network outage at the nominal sampling rate. Power loss, BLE disconnection, an exhausted buffer, and extended MQTT outbox expiry are not guaranteed lossless. Physical tests and cloud persistence checks are required before claiming recovery success.

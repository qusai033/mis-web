# Hardware integration handoff

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Audience: the teammate preparing the two sensor nodes and physical gateway. Cloud owner/coordinator: Qusai Almustafa. This guide does not assign hardware responsibilities to Jerald or Rocco; confirm those in [TEAM.md](TEAM.md).

## 1. Resolve the board before flashing

The assignment target is **two nRF52840 nodes and an ESP32-S3 gateway**. Existing hardware source is in [PR 2](https://github.com/qusai033/mis-web/pull/2), reviewed at commit `92587bac87f338692b1f63fd9e6a89a7d98f37a6`. That source currently uses a classic ESP32 **`esp32dev` / ESP-WROOM-32 / 4 MB flash** gateway profile. It is not an S3 profile. A USB-C connector does not establish the chip variant.

Send a clear photograph of the module marking and board model before deciding the final PlatformIO environment. If using an S3, select the actual board/flash/PSRAM/USB configuration and compile/test it; do not blindly substitute a generic S3 name. If using the supplied classic board, obtain and record instructor approval before claiming assignment compliance. Neither decision is made by this documentation.

The node source assumes Arduino Nano 33 BLE, DHT11 data on D2 and LED_BUILTIN output. Confirm your exact Nano revision, sensor module, module voltage and output type. Nano 33 BLE I/O is 3.3 V and not 5 V tolerant. Check the sensor module's own datasheet and pull-up arrangement before wiring; do not connect a 5 V data signal directly. An external motor/relay requires a suitable driver and power design; this firmware's output demonstration uses the onboard LED.

| Item to record | Current source assumption | Actual hardware |
| --- | --- | --- |
| Node 1 / node 2 | Nano 33 BLE, nRF52840 | TBD: model/revision/photo |
| Gateway | esp32dev / ESP-WROOM-32 | TBD: required S3 or approved substitution |
| Sensor | DHT11 on D2 | TBD: exact module and supply |
| Output | LED_BUILTIN | TBD: LED or approved alternative |
| Wiring | Common ground and verified 3.3 V-compatible signal | TBD: labeled wiring photo/diagram |
| Network | 2.4 GHz personal Wi-Fi; no captive portal/enterprise login support in current firmware | TBD: test hotspot |

## 2. Use one matched firmware version

Download the [pinned hardware source](https://github.com/qusai033/mis-web/tree/92587bac87f338692b1f63fd9e6a89a7d98f37a6). Open its `firmware/` folder in PlatformIO. Compile/upload node builds one at a time: `nano01` for node-01 and `nano02` for node-02. The gateway and both nodes must use the same BLE version. Record the actual commit and tool/library versions after any teammate changes.

| Environment / dependency | Pinned source version |
| --- | --- |
| Nano platform / board | nordicnrf52 10.6.0 / nano33ble |
| ArduinoBLE | 1.3.7 |
| Adafruit DHT / Unified Sensor | 1.4.6 / 1.1.14 |
| Current classic gateway platform / board | espressif32 6.9.0 / esp32dev |
| NimBLE-Arduino / ArduinoJson | 1.4.2 / 6.21.5 |
| Serial monitor | 115200 baud |

The older [hardware setup](https://github.com/qusai033/mis-web/blob/92587bac87f338692b1f63fd9e6a89a7d98f37a6/docs/HARDWARE_SETUP.md) contains PlatformIO steps. Its statements that the website is demo-only are obsolete. Its recorded successful build applies only to the classic gateway with placeholder credentials; Nano/S3 builds and physical behavior still need evidence.

## 3. Fixed identities and cloud interface

| Setting | Value |
| --- | --- |
| Physical gateway MQTT client ID / gatewayId | `gw-01` |
| Existing EC2 mock | `gw-mock` |
| Node IDs / advertised names | `node-01`, `node-02` |
| AWS region | `us-east-2` |
| IoT Data-ATS host | `a2ds20sjbhaenl-ats.iot.us-east-2.amazonaws.com` |
| MQTT TLS port | 8883 |
| Live publish | `mis/gw-01/nodes/node-01/telemetry` and corresponding node-02 topic |
| Command subscribe | `mis/gw-01/nodes/+/cmd` |
| Recovery publish | `mis/gw-01/recovery` |
| Status publish | `mis/gw-01/status` |
| Message formats | Binary BLE v2; JSON MQTT v1; Unix timestamps in milliseconds |

Use a dedicated gw-01 certificate and exact-topic IoT policy. Generate the private key on the hardware computer; send only its CSR to the cloud operator. The reviewed hardware branch includes `aws/provision_gateway.py`: first preview, then apply once the operator verifies account/region/policy. It does not generate private keys. Keep the private key and local certificate manifest; do not send them in chat or commit them. Copy the example header to ignored `firmware/include/secrets.h` locally and provide the SSID, password, host, CA, certificate and key. Nano nodes do not need AWS credentials.

### BLE contract

Service UUID `7e400001-b5a3-f393-e0a9-e50e24dcca9e`; telemetry characteristic `7e400002-b5a3-f393-e0a9-e50e24dcca9e` (read/notify); command characteristic `7e400003-b5a3-f393-e0a9-e50e24dcca9e` (write with response).

Telemetry packets are exactly 20 bytes; commands are exactly 12 bytes, with little-endian integer encoding. Do not transmit a raw compiler-dependent C++ struct. Telemetry carries node ID, validity/mode/output flags, wrapping sequence, hundredths-of-unit readings/thresholds and last command token/result. Commands carry target node, operation, token and values. Use [the complete packet layout](https://github.com/qusai033/mis-web/blob/92587bac87f338692b1f63fd9e6a89a7d98f37a6/docs/DEVICE_PROTOCOL.md) and [protocol.h](https://github.com/qusai033/mis-web/blob/92587bac87f338692b1f63fd9e6a89a7d98f37a6/firmware/include/protocol.h) together. Old JSON-over-BLE sketches are incompatible.

### Live MQTT example

Illustrative values only; these fixed timestamps expire and must not be published as current measurements.

```json
{
  "v": 1, "kind": "telemetry", "gatewayId": "gw-01",
  "msgId": "boot-example-1", "deviceId": "node-01", "seq": 21,
  "ts": 1793200000000, "tsSource": "ntp", "uptimeMs": 100000,
  "rssi": -57, "sensorValid": true,
  "readings": {"temperatureC": 23.6, "humidityPct": 41.21},
  "state": {
    "mode": "auto", "output": "off",
    "settings": {"tempThresholdC": 26, "humidityThresholdPct": 60},
    "lastCmd": null
  }
}
```

The gateway supplies its receipt timestamp. Do not replace a buffered reading's original time with upload time. IoT adds `source=live` and ingestion time to the live rule output. Topic node/gateway must match the payload or the rule will discard it. Invalid sensors use `sensorValid=false` and null readings; the current recovery handler rejects nonnumeric readings, so account for those rejections instead of inventing values.

### Commands and acknowledgment

The authenticated backend publishes the following shape; a board must not depend on the human user's email. The backend currently includes gatewayId and issuedBy, though the reviewed gateway routes by its subscribed topic and payload deviceId.

```json
{
  "v": 1, "kind": "command", "gatewayId": "gw-01", "deviceId": "node-01",
  "cmdId": "00000000-0000-4000-8000-000000000001",
  "issuedBy": "example-cognito-subject",
  "issuedAt": 1793200000000, "expiresAt": 1793200060000,
  "action": "set_output", "params": {"output": "on"}
}
```

- `set_mode`: mode auto/manual. In auto, either threshold being reached turns the output on; invalid sensing turns it off.
- `set_output`: output on/off and enters manual mode. Manual output persists across samples, including invalid sensor readings.
- `set_settings`: require both tempThresholdC (10–40 °C) and humidityThresholdPct (10–95%) and validate atomically.
- The backend uses a 60-second command lifetime. Firmware rejects expired or malformed commands and tolerates only a small future issue-time difference. Use fresh time synchronization.
- Wait for the matching node report before issuing the next acceptance-test command. Live telemetry must report `state.lastCmd={"cmdId":"the-original-id","status":"applied","error":null}` or rejected with a reason. Broker PUBACK and a successful BLE write do not prove node execution.
- Gateway remembers eight forwarded IDs per node; the node suppresses its most recent token. This is bounded, volatile duplicate handling, not permanent exactly-once execution across reboot.

### Recovery envelope

```json
{
  "v": 1, "kind": "recovery", "gatewayId": "gw-01",
  "batchId": "boot-example-2", "part": 1, "parts": 1,
  "outageStart": 1793200000000, "outageEnd": 1793200300000,
  "uploadedAt": 1793200300000, "uploadUptimeMs": 400000,
  "droppedCount": 0,
  "records": [{
    "deviceId": "node-01", "seq": 21,
    "ts": 1793200000000, "tsSource": "ntp", "uptimeMs": 100000,
    "sensorValid": true,
    "readings": {"temperatureC": 23.6, "humidityPct": 41.21},
    "state": {"mode": "auto", "output": "off"}
  }]
}
```

The example shows one record only to explain fields, not sufficient evidence of a five-minute recovery. The reviewed gateway uploads at most ten records in each independently identified one-part batch. Its outageStart/outageEnd describe that upload's span; measure the actual network outage independently. Both nodes may contribute to a batch. The envelope must include `v=1` even though the older protocol prose omitted it from its field list.

The 512-record RAM queue holds nominally about 21 minutes at two samples per five seconds, before extra command updates. It does not survive reboot/power loss. Full queues drop the newest reading and increment a counter. The publisher keeps an in-flight upload until PUBACK, which still requires cloud persistence verification. NTP is required before TLS; pre-sync timestamps are reconstructed from monotonic uptime within the same powered boot.

## 4. Cut over without mixing mock and physical data

Do this only after board builds, local sensor behavior and BLE routing are ready. Do not begin publishing physical node-01/02 alongside the mock: the history/latest-state keys use node IDs, not gateway IDs.

1. Prepare gw-01 credentials without starting production MQTT publication. Review a current cloud audit from the hardware branch; do not recreate working rules/tables.
2. On EC2, stop the mock and check it is inactive:

   ```bash
   sudo systemctl stop mis-mock-gateway
   sudo systemctl is-active mis-mock-gateway
   ```

   `inactive` is expected (the status command may return nonzero). Keep it stopped throughout physical testing; prevent anyone or an instance restart from restarting it accidentally.
3. In CloudShell, from the hardware branch checkout, preview the registry change:

   ```bash
   python3 aws/switch_gateway.py
   ```

4. Verify both mappings are gw-mock and existing ownerSub values are preserved. Then apply the reviewed transition:

   ```bash
   python3 aws/switch_gateway.py --apply --mock-stopped
   ```

   It atomically maps both nodes to gw-01 without changing ownership. There is no general reverse option in that script. For fallback, stop physical MQTT publication and coordinate a reviewed reverse registry transaction before restarting the mock.
5. Start the physical gateway. Observe BLE connections to both IDs, NTP, TLS/MQTT, then fresh telemetry. IoT MQTT test client topic is `mis/gw-01/#`.
6. Confirm both registry mappings, latest-state gatewayId=gw-01, source=live, plausible readings and recent timestamps. Refresh the authenticated dashboard. Commands remain blocked while old/mismatched state is present; wait for matching physical telemetry.
7. Preserve the conditional latest-state rule. Never restore the earlier direct unconditional `mis_device_state` IoT action when following older AWS notes.

## 5. Physical acceptance checklist

| ID | Test | Pass evidence |
| --- | --- | --- |
| H01 | Build and identify every board | Final profiles, successful node01/node02/gateway logs; board photos and commit |
| H02 | Sample each sensor | Distinct IDs, valid/plausible readings at nominal five-second cadence; invalid-read flag demonstrated |
| H03 | BLE disconnect one node | Other node continues; disconnected node reconnects; no wrong-target command |
| H04 | Automatic logic | Threshold crossing causes expected output; invalid sensing turns auto output off |
| H05 | Manual control isolation | One node's matching cmdId acknowledgment and physical LED; the other unaffected by that command |
| H06 | Atomic threshold settings | Both valid settings apply; invalid request does not partially change settings |
| H07 | Cloud integration | gw-01 readings visible independently in latest state/history and browser; no mock publisher running |
| H08 | Powered network outage >=300 s | Both nodes buffered, original times recovered, drops/rejections reviewed, fresh live latest state after restore |
| H09 | Retry/reconnect behavior | Duplicate/expired commands and MQTT reconnection do not falsely report new execution; document reset limits |
| H10 | Evidence and handback | Serial logs, wiring, library versions, recovery report, screenshots and contribution details |

For H08, keep the gateway and nodes powered and BLE operational. Disconnect only Wi-Fi/upstream connectivity for at least five minutes, record actual start/end epoch milliseconds, and watch buffer growth. Restore the network, wait for backlog drain and fresh live samples, then run from the hardware checkout:

```bash
python3 aws/verify_recovery.py --start-ms START_MS --end-ms END_MS
```

Replace those two placeholders with measured values. At five-second sampling expect roughly 60 readings per healthy node for a five-minute outage; inspect boundary coverage, maximum gaps, seq behavior and original timestamps rather than using count alone. Verify latest state has a new live timestamp after the outage. The existing verifier is a summary, not an automatic pass/fail judge, and does not filter recovered rows by gateway identity; keep the mock stopped and inspect gw-01 provenance separately. Save actual outage timing because recovery batch intervals are not the full outage timer.

## Sources

- [Pinned firmware and AWS tools](https://github.com/qusai033/mis-web/tree/92587bac87f338692b1f63fd9e6a89a7d98f37a6)
- [Arduino Nano 33 BLE datasheet: I/O voltage](https://docs.arduino.cc/resources/datasheets/ABX00030-datasheet.pdf)
- [PlatformIO classic ESP32 profile](https://docs.platformio.org/en/stable/boards/espressif32/esp32dev.html)
- [Example S3 board profile, not a confirmed match to your board](https://docs.platformio.org/en/latest/boards/espressif32/esp32-s3-devkitc-1.html)

# Hardware source and reconnect verification

The original milestone firmware from `hardware-aws` is preserved at
`2755c69cbc5baa75814f24dd152d41d0b8968f98`. The team reported physical
integration on that generation of the code; the exact flashed binary was not
independently verified.

Pull request [#50](https://github.com/qusai033/mis-web/pull/50) added BLE address
checks and per-node authentication to `main`. GitHub compiled all three targets
and passed the host tests. Build success does not establish that the three boards
have been flashed together or that hardware recovery passed on this version. Use
[BLE setup and bench verification](BLE_SECURITY.md) before recording the final
demonstration. Record the exact source revision and actual board used.

- Gateway: ESP-WROOM-32, classic ESP32, PlatformIO `gateway` / `esp32dev`. The course specifies ESP32-S3; approval for substitution is not recorded.
- Nodes: Nano 33 BLE (nRF52840), PlatformIO `nano01` and `nano02`, DHT11 data at D2 and built-in LED. Use the wiring/voltage guidance in [hardware setup](HARDWARE_SETUP.md).
- Build from `firmware/` with `pio run -e gateway -e nano01 -e nano02`. Verify each target and USB port before uploading. Keep AWS settings in the ignored `secrets.h` and peer addresses and keys in the ignored `ble_secrets.h`. Update the gateway and both nodes together when switching BLE protocols.
- The [Firmware build workflow](../.github/workflows/firmware.yml) compiles all three targets with placeholder configuration on firmware pull requests. A successful run establishes compilation only. Record the actual flashed revision, board and serial output separately.
- Physical gateway `gw-01` uses AWS IoT Core in us-east-2 at `a2ds20sjbhaenl-ats.iot.us-east-2.amazonaws.com`. Production dashboard: https://main.dc7evz86u1m4w.amplifyapp.com.
- Gateway starts BLE after first MQTT connection. A cold boot without networking does not collect readings. Once running, RAM holds 128 queued readings (about 320 seconds at two samples each five seconds before extra samples); backlog uses groups of up to five. Loss of power discards the queue. Log drops rather than assuming losslessness.

## Reconnect test for #26

1. Record board labels, firmware commit/build, serial logs at 115200, and current valid AWS live readings from both nodes. Keep the mock stopped.
2. With the gateway and both nodes powered, interrupt Wi-Fi. Record start/end, queue and drops, MQTT state, and whether both nodes remain connected. Restore Wi-Fi and wait for both nodes to stream again. Record broker ACKs, historical recovery rows with original timestamps, and fresh latest state.
3. Repeat without resetting any board. When a node fails to return, note whether it advertises, appears in the gateway scan, connects, and returns a valid BLE packet. Capture MQTT/TLS errors and heap/free contiguous block diagnostics. Do not attribute the failure to BLE or TLS without that evidence.
4. Separately disconnect and restore BLE for each node while Wi-Fi stays up to isolate advertising/reconnection. A broker ACK does not prove that a DynamoDB write completed.

Normal physical operation was team-reported. No new flash, two-cycle pass, or TLS memory fix is claimed here.


## Evidence to attach to the handoff

| Item | Current record | Follow-up evidence |
| --- | --- | --- |
| Gateway and nodes | Reported ESP-WROOM-32, two Nano 33 BLE nodes, DHT11 and built-in LED | Board label and wired-node photograph |
| Source | Historical milestone revision and current authenticated firmware are recorded above | PlatformIO build/upload logs with exact Git revision and selected environment |
| Physical pipeline | Team reported live physical readings and cloud/dashboard integration | Serial BLE/MQTT markers, matching DynamoDB and dashboard sample |
| Repeated recovery | Test procedure above; earlier reports do not independently establish repeated stability | If available, preserve two successive cycles with queue and drop counts |
| ESP32-S3 requirement | Actual classic ESP32 configuration differs; no approval on record | Instructor's substitution decision or a validated ESP32-S3 build |

Flash one board at a time, verify the chip/port and intended node ID before uploading, then check the serial output before starting the next board. Do not commit the gateway's SSID/password, certificate, private key, or generated build output.

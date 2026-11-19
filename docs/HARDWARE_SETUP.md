# Hardware handoff: DHT11 + two Nano 33 BLE nodes + ESP-WROOM-32

For the authenticated BLE firmware, first read [BLE provisioning and coordinated flashing](BLE_SECURITY.md).

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

The website is deployed from main. See [firmware baseline](FIRMWARE_BASELINE.md) for the current source and reconnect checks.

## 1. Confirm the physical setup

The user confirmed **DHT11**. The defaults are **D2** for its data pin and **LED_BUILTIN** as the controlled output. The confirmed gateway is the **ELEGOO ESP-32 development board with ESP-WROOM-32 and USB-C**. The `gateway` environment uses PlatformIO **`esp32dev`**, the classic ESP32 with a standard **4 MB flash** profile, without PSRAM or an SD card. Check the detected flash size in the upload log; stop if it is smaller than 4 MB. USB-C is the connector shape; this board uses USB-to-UART for flashing and serial output, so no S3 native-USB build flag is enabled.

| Connection | Nano 33 BLE |
|---|---|
| DHT11 DATA / S | D2 (configurable in `platformio.ini`) |
| DHT11 ground / − | GND |
| DHT11 supply / + | 3V3 only if your module is rated to work at 3.3 V |
| DATA pull-up, if not already on module | 4.7–10 kΩ from DATA to 3V3 |
| Controlled output | Built-in LED; no external actuator needed |

Check the module's printed pin labels/datasheet: three-pin module pin order varies. A bare four-pin DHT11 has an unused pin. The Nano 33 BLE is **not 5 V tolerant**. If the DHT11 module needs 5 V power, use proper level translation and a 3.3 V DATA pull-up; do not connect a 5 V pulled-up signal directly to D2. Power off while wiring. External motors/relays need a suitable driver and power supply; this code is for the onboard LED.

The gateway needs a **2.4 GHz personal Wi-Fi network** (SSID/password). A phone hotspot is useful for the outage demonstration. Captive portals and WPA-Enterprise campus Wi-Fi are not implemented by this firmware.

## 2. Get the code and build tools

1. Open the main branch of `qusai033/mis-web` on GitHub.
2. Select **Code → Download ZIP**, unzip it, and keep the whole folder together.
3. On the computer connected to the boards, install VS Code and the official **PlatformIO IDE** extension.
4. In PlatformIO, open the repository's **`firmware`** folder. Its `platformio.ini` defines the builds.
5. Let PlatformIO download the pinned platforms/libraries. The first build can take several minutes.

No Wi-Fi password, AWS access key, or device private key belongs in GitHub. The Nano boards do not need AWS credentials.

## 3. Upload node 01, then node 02

Use the PlatformIO Project Tasks menu:

1. Connect only the first Nano with a data-capable USB cable.
2. Select **nano01 → General → Upload**.
3. Open **Monitor** at **115200 baud**. After five seconds, expect `node-01 sensorValid=1` with plausible temperature/humidity.
4. Disconnect it, connect the second Nano, and select **nano02 → General → Upload**.
5. Confirm it prints `node-02`. The same source is compiled with a different node number; do not manually change IDs in the C++ file.
6. Power both boards. They keep sampling and operating automatically even without a BLE gateway.

CLI equivalent from `firmware/`:

```bash
pio run -e nano01 -t upload
pio device monitor -b 115200
# Stop monitor, swap the connected board, then:
pio run -e nano02 -t upload
```

If upload cannot find a Nano, double-tap RESET to enter its bootloader, select the new serial port, and retry. A failed sensor read is logged and marked invalid. In auto mode, invalid sensor data turns the LED off. In manual mode, the explicitly chosen LED state remains.

## 4. Obtain the gateway certificate

Follow the CSR steps in `AWS_SETUP.md`. Generate the private key **on the teammate's computer** and keep it there. Send only the CSR to the person managing AWS. Receive the signed certificate and endpoint back. Use a separate `gw-01` identity, not the EC2 mock certificate.

Download Amazon Root CA 1 from the official source:

https://www.amazontrust.com/repository/AmazonRootCA1.pem

Copy `firmware/include/secrets.example.h` to `firmware/include/secrets.h`. Fill in:

- Wi-Fi SSID and password;
- actual IoT **Data-ATS endpoint in us-east-2**, without `https://` or a trailing path;
- complete root CA PEM;
- complete signed gateway certificate PEM;
- complete private-key PEM, preserving its original header/footer.

Keep `GATEWAY_ID` as `gw-01`. `secrets.h`, `certs/`, key files, and build outputs are gitignored. The example fallback permits compilation but cannot establish a real AWS connection.

## 5. Upload the gateway

First select **gateway → General → Build**. This can compile with `secrets.example.h`; successful compilation alone does not connect to Wi-Fi or AWS. Add the actual credentials to the ignored `secrets.h` before uploading for the integration test. CLI equivalent from `firmware/`: `pio run -e gateway`.

1. Use the updated `gateway` environment (`board = esp32dev`) described in Step 1.
2. Connect the gateway USB cable.
3. Select **gateway → General → Upload**.
4. Open the serial monitor at 115200 baud.
5. Expected progress: Wi-Fi and NTP, then MQTT connection and BLE startup, then BLE connections to both node IDs.
6. Every five seconds, the status line shows Wi-Fi/MQTT connectivity, queued readings, in-flight count, and dropped count.

Use a USB data cable and select the board's COM/serial port. Upload speed is set to 115200 for reliability. If the uploader stays on `Connecting...`, hold BOOT, press/release EN (RESET), then release BOOT once writing begins. Close the serial monitor before uploading. If no port appears, check the cable and install the driver matching the board's USB-to-UART chip; do not assume its chip model from the USB-C connector.

## 6. Understand the reliability behavior

- Both Nano telemetry packets are exactly 20 bytes; command packets are 12 bytes. They fit the default BLE payload size without depending on a large negotiated MTU.
- BLE is binary v2 in this package. Install both new Nano firmware and new gateway firmware together. Earlier JSON-over-BLE sketches are not compatible. AWS JSON/topics remain v1.
- Gateway polls connected nodes, deduplicates unchanged sequence numbers, and timestamps samples when received. It scans again for disconnected nodes.
- BLE acquisition runs separately from the Wi-Fi/TLS publisher. A powered gateway continues collecting during a Wi-Fi outage.
- RAM stores 128 readings, nominally about 5 minutes 20 seconds at two readings every five seconds. Command-generated state updates also use space. Full buffers drop the newest reading and increment a visible counter.
- Initial NTP synchronization and MQTT connection are required before BLE startup. The gateway cannot collect readings during an outage that starts before this initial connection.
- Recovered records are uploaded in arrays of up to five, preserving receipt timestamps. Each upload is an independently identified one-part batch. The original cloud recovery Lambda must store them only as history.
- The gateway keeps an upload until QoS 1 PUBACK. That proves broker receipt only; verify DynamoDB and Lambda separately.
- Buffering survives network outages, **not power loss or reset**. This meets the brief's powered-gateway outage scope; do not reset/power off the gateway during the demo.
- Gateway checks topic/device identity and command expiry before writing to one BLE node. Node reports the command result in telemetry; a successful publish is not proof of execution.
- This BLE link is unbonded. The updated firmware authenticates the peers and messages at the application layer. See [BLE Security](BLE_SECURITY.md) for what it protects and the physical tests needed before rollout.

## Validation status

Host-side C++ tests check packet encoding, target isolation, duplicate tokens, automatic/manual control, atomic threshold validation, and invalid sensor behavior. The classic ESP32 gateway build passed with `pio run -e gateway` using the placeholder credentials: firmware size 1,170,581 bytes of the default 1,310,720-byte application partition (89.3%). This verifies compilation and linking, not connection to hardware or AWS. Nano board builds remain unverified. Physical flashing, RF behavior, sensor readings, credentials, Wi-Fi reconnection, and AWS ingestion require the team's devices/account and are **not yet verified**.

## References

- [Arduino Nano 33 BLE](https://docs.arduino.cc/hardware/nano-33-ble/)
- [ArduinoBLE](https://github.com/arduino-libraries/ArduinoBLE)
- [Adafruit DHT library](https://github.com/adafruit/DHT-sensor-library)
- [NimBLE-Arduino](https://github.com/h2zero/NimBLE-Arduino)
- [ESP-MQTT, IDF 4.4 API used by the pinned core](https://docs.espressif.com/projects/esp-idf/en/v4.4/esp32/api-reference/protocols/mqtt.html)
- [PlatformIO installation](https://docs.platformio.org/en/latest/integration/ide/vscode.html)

- [PlatformIO ESP32 Dev Module profile](https://docs.platformio.org/en/latest/boards/espressif32/esp32dev.html)

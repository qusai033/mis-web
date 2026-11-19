# Make It Smart — project report and user manual

University of Arizona · ECE 413/513  
[Live website](https://main.dc7evz86u1m4w.amplifyapp.com/) ·
[Source repository](https://github.com/qusai033/mis-web) · [HTTP API reference](API.md)

Make It Smart monitors temperature and relative humidity at two locations. Each
sensor node drives its onboard LED independently. In automatic mode a valid reading
at or above either threshold switches the LED on; in manual mode the user chooses
the output. The LED is the demonstrated output for this environmental monitoring
prototype.

## 1. Project implementation and user manual

### How to use the website

1. Open the [Dashboard](https://main.dc7evz86u1m4w.amplifyapp.com/#/dashboard)
   to view public readings. Check each node's timestamp and freshness. A stale card
   is the last available observation. **Refresh readings** requests new data;
   **Pause updates** pauses browser polling while the sensors keep running.
2. Open **Account**, choose **Create account**, confirm the code received by email,
   and sign in. Back on the dashboard, use **Add a node to your account** with an
   eligible device ID and its private pairing or claim code. An already assigned
   node cannot be claimed by a different account. The team provisions the code
   privately; do not show it in a recording.
3. On a node you own, open its settings, enter both thresholds, and save. Select
   **Manual** to enable output control or **Auto** to resume the automatic rule.
   Observe that the selected node reports the new mode/output. A pending command,
   MQTT acknowledgment, or HTTP acceptance alone does not show that the LED changed.
4. Open the history view for an assigned node, choose the date range, and compare
   readings by timestamp. Recovered history may arrive after live reporting resumes.
   Review the timestamp and source before using a value as the latest measurement.
5. Any signed-in user can ask the Smart Assistant about the available readings.
   Only the configured administrator can view recovery accounting. Use **Sign out**
   on the Account page when finished.

### Hardware, wiring, and automatic control

- Two Arduino Nano 33 BLE boards (nRF52840), identified as `node-01` and
  `node-02`, each sample a DHT11 on D2 every five seconds. The onboard LED is
  the controlled output. Defaults are **26 °C** and **60% RH**. Automatic mode
  turns the LED off if the reading is invalid.
- The demonstrated gateway `gw-01` is the **ESP-WROOM-32** (classic ESP32).
  The assignment specifies ESP32-S3; use the name of the actual board in the
  demo and attach instructor approval if using the substitution.
- The following wiring is the repository's configuration for both nodes;
  verify supply and pull-up against the actual DHT11 module and attach a photo.
  See [Hardware Setup](HARDWARE_SETUP.md) for wiring, safe signal levels,
  PlatformIO environments and upload steps.

| Signal | Connection per node |
| --- | --- |
| DHT11 data | Nano D2; add the documented pull-up to 3.3 V if absent from the module |
| DHT11 ground | Nano GND |
| DHT11 supply | Nano 3V3 if the module supports it; follow the hardware guide if it requires 5 V |
| Output | Nano onboard LED, driven by firmware |

### Reading and command paths

```mermaid
flowchart LR
  N["Two Nano nodes"] -->|BLE| G["ESP32 gateway"]
  G -->|"MQTT over TLS"| I["AWS IoT Core"]
  I --> R["DynamoDB history and state"]
  R -->|"Lambda and API Gateway"| W["Web dashboard"]
```

The nodes report a device number, sample counter, validity, measurement, mode, output
and recent command result over BLE. The gateway timestamps readings and publishes by
node. AWS IoT rules route telemetry to DynamoDB history and to a Lambda that advances
latest state only for newer readings. HTTPS API Gateway and Lambda return public
snapshots or authorized views; the browser refreshes the display without changing
device state. See [Architecture](ARCHITECTURE.md) and [Device Protocol](DEVICE_PROTOCOL.md).

```mermaid
flowchart LR
  W["Owner dashboard"] -->|"HTTPS with Cognito token"| A["API checks ownership"]
  A -->|MQTT| I["Node command topic"]
  I --> G["ESP32 gateway"]
  G -->|BLE| N["Selected node"]
```

Amazon Cognito issues the access token, and the command Lambda checks the device's
ownership, parameters and action before publishing. The gateway requires the topic
and payload to identify the same node and rejects expired commands. The selected Nano
validates the command, updates its own output, and reports the command token with its
new state. The dashboard uses that reported result to show completion. The other Nano
runs independently. Browser-to-website HTTPS is served by Amplify; browser-to-API
HTTPS is served by API Gateway; gateway-to-IoT TLS uses the provisioned certificate.
See [Public access](PUBLIC_ACCESS.md), [Controls](CONTROL_SETUP.md), and [Authentication](AUTH_SETUP.md).

### BLE peer identity

A service UUID identifies the protocol and can be shared by both nodes. To distinguish
our actual boards, the updated firmware filters by the recorded peer address and
authenticates each link using a different key for each node. Fresh challenges and
message tags bind commands and readings to that session; counters reject replays.
This protects which devices the app trusts and which writes reach the LED. It does not
encrypt the BLE payload or block all radio connection attempts. See [BLE security and
provisioning](BLE_SECURITY.md) for the coordinated flash and bench verification. The
earlier physical results below predate this change.

### Offline recovery and Smart Assistant

During a network outage with the gateway powered and BLE running, node acquisition
continues in its own task. The gateway queues readings with their original reception
times. The 128-record queue covers about **5 minutes 20 seconds** at the nominal rate
with both nodes and an initially empty queue. After reconnecting it uploads the backlog
in batches. The recovery Lambda stores individual rows marked `recovery` in history
and writes upload accounting separately. It does not replace the latest state. The
queue is in RAM and cannot recover an outage that also cuts power to the gateway.
See [Recovery setup](RECOVERY_SETUP.md).

The read-only assistant uses **Amazon Nova Micro** through Amazon Bedrock. Its Lambda
loads the allowed public and assigned-device snapshots from DynamoDB, sends the
question with device IDs, measurements and quality/freshness metadata. Mode, output
and thresholds are included only for nodes assigned to that account. It then returns the answer and the retrieved source values separately. It has no device
command tools. Unsupported questions should be declined and control requests should
be directed to the owner's dashboard. See [Assistant setup](ASSISTANT_SETUP.md).

## 2. File descriptions

The [source file guide](FILE_GUIDE.md) describes the individual node and gateway
firmware files, packet/authentication helpers, Lambda handlers, web components,
deployment scripts and tests. The [README](../README.md) gives build commands.

## 3. Results

The following readings were provided from the physical `gw-01` pipeline or collected from the deployed API. They are
separate observations and should not be treated as one simultaneous measurement or
as evidence of two fresh readings at the time of the public API check.

| Source | Node | Captured timestamp (Unix ms) | Temperature | Humidity | Observed state |
| --- | --- | --- | --- | --- | --- |
| AWS IoT Core MQTT | `node-01` | 1794965653765 | 21.1 °C | 54% RH | Auto, LED off; sensor valid |
| Public dashboard API | `node-01` | 1794966488579 | 21.2 °C | 54% RH | Live source, fresh at capture |
| Public dashboard API | `node-02` | 1794964921620 | 21.6 °C | 54% RH | Live source, stale at capture |
| Public dashboard API, follow-up | `node-01` | 1795050484270 | 21.1 °C | 47% RH | Live source, stale at capture |
| Public dashboard API, follow-up | `node-02` | 1795046920242 | 22.2 °C | 48% RH | Live source, stale at capture |

The team has the original AWS IoT Core console capture for Figure 1. Include it in the private course submission after reviewing what it shows.

The team reported successful website registration and node control, physical reconnect
checks and five-minute recovery before the BLE authentication update. Earlier mock
runs exercised administrator recovery views, alert/recovery emails and assistant
boundaries; those runs are separate from physical acceptance. For the final report,
attach the following evidence from the demonstrated firmware revision:

| Evidence still needed | What it should show |
| --- | --- |
| Board/wiring photo and dashboard | Both physical nodes and gateway; device IDs, readings and timestamps. |
| Automatic, manual and targeted control | Before/after photos or screenshots of a threshold crossing and a manual change to one node, with the second node unchanged. Return the first node to auto. |
| ECE 513 recovery | Five-minute disconnect interval with BLE active; recovered DynamoDB history from **both** nodes with original timestamps; fresh live samples after reconnect. |
| Optional AI demonstration | Answer for both physical nodes that matches the source snapshot, and a question the data cannot answer. |
| BLE authentication update | Trusted links, an untrusted board rejected, wrong-key rejection, and reconnect plus control tests from the [bench checklist](BLE_SECURITY.md). |
| Final release identifiers | Exact flashed Git revision, final pitch and demo links, and ESP32-S3 substitution approval if applicable. |

## 4. Lessons learned

- We learned that infrastructure needs explicit deployment dependencies when a route
  setting contains only a string and CloudFormation cannot infer the route dependency.
- We learned that a valid sign-in does not establish device ownership or administrator
  access; both authorizations need their own checks.
- We learned that an MQTT broker acknowledgment is different from physical execution,
  which we verify using the node's reported command token and output.
- We learned to keep timestamped history separate from current state so delayed data
  can fill gaps without making the dashboard go backward.
- We learned that including an independent source snapshot lets users compare assistant
  answers with what each sensor actually reported.

## 5. Challenges and resolutions

- An API deployment failed when the stage referenced the assistant route before it
  existed. We corrected the CloudFormation dependency and verified the stage before
  deploying again.
- A CloudShell deployment failed when it could not find the ZIP and ran from the wrong
  directory. We documented how to extract the source and check the working directory
  before generating and deploying a template.
- A confirmed Cognito user could sign in but had no devices. We verified the registry
  assignment and kept an unassigned account to test the ownership boundary.
- Out-of-order telemetry could replace a newer state in an earlier design. We separated
  history ingestion from latest state updates and added a timestamp condition to the latter.
- Repeated dropped counts and partial scans were easy to misread in recovery logs.
  We labeled the per-part accounting and distinguished it from proof of complete
  recovery in DynamoDB.

## 6. Team contributions

Qusai Almustafa (ECE 513) led cloud/backend work, web integration, and testing and
coordination. Jerald Matthew Ocaya (ECE 513) led hardware implementation and
integration. Rocco A Pelano (ECE 413) contributed UI graphics, visual design and
documentation. The rubric requires agreed percentages for all six components;
fill in the table below with the team before submission. Each row must total 100%.

| Component | Qusai | Jerald | Rocco |
| --- | ---: | ---: | ---: |
| Hardware | TBD | TBD | TBD |
| Firmware | TBD | TBD | TBD |
| Cloud backend | TBD | TBD | TBD |
| Web application | TBD | TBD | TBD |
| Documentation | TBD | TBD | TBD |
| Demonstrations | TBD | TBD | TBD |

See [team roles](TEAM.md) for confirmed responsibilities.

## 7. References and AI tools

- [Arduino Nano 33 BLE](https://docs.arduino.cc/hardware/nano-33-ble/),
  [ArduinoBLE](https://github.com/arduino-libraries/ArduinoBLE),
  [Adafruit DHT library](https://github.com/adafruit/DHT-sensor-library),
  [Adafruit Unified Sensor](https://github.com/adafruit/Adafruit_Sensor),
  [NimBLE-Arduino](https://github.com/h2zero/NimBLE-Arduino), and
  [ArduinoJson](https://arduinojson.org/): hardware drivers, BLE and JSON.
- [Bluetooth SIG GATT specification](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/Core-60/out/en/host/generic-attribute-profile--gatt-.html)
  and [Arduino Cryptography Library](https://github.com/rweather/arduinolibs):
  BLE service conventions and the updated HMAC implementation.
- [PlatformIO](https://docs.platformio.org/) and [ESP-MQTT](https://docs.espressif.com/projects/esp-idf/en/v4.4.5/esp32/api-reference/protocols/mqtt.html):
  build configuration and gateway MQTT client.
- [AWS IoT Core](https://docs.aws.amazon.com/iot/), [DynamoDB](https://docs.aws.amazon.com/dynamodb/),
  [Lambda](https://docs.aws.amazon.com/lambda/), [API Gateway](https://docs.aws.amazon.com/apigateway/),
  [Cognito](https://docs.aws.amazon.com/cognito/), [Amplify Hosting](https://docs.aws.amazon.com/amplify/),
  and [CloudFormation](https://docs.aws.amazon.com/cloudformation/): cloud interfaces and deployment.
- [Vite](https://vite.dev/), [Amplify JS](https://docs.amplify.aws/),
  and [Playwright](https://playwright.dev/): web build, browser authentication, and tests.
- [Amazon Nova Micro](https://docs.aws.amazon.com/nova/latest/userguide/what-is-nova.html)
  and [Bedrock Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html):
  the project's read-only question-and-answer feature.
- ChatGPT/Codex supported development through coding assistance, troubleshooting,
  and documentation organization.

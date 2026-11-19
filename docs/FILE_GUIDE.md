# Source file guide

Use this guide to find the entry points for a demonstration or rebuild. Paths are
relative to the repository root.

| File or closely related files | Purpose |
| --- | --- |
| `firmware/src/nano.cpp` | Samples the DHT11, drives the onboard LED, and serves BLE telemetry and commands. One source file builds both node IDs. |
| `firmware/src/gateway.cpp` | Discovers and authenticates nodes, bridges BLE with AWS IoT Core over MQTT/TLS, routes commands by node, and uploads buffered samples after an outage. |
| `firmware/include/protocol.h` | Defines packet layouts, command validation, node state, and the automatic threshold rule. |
| `firmware/include/ble_auth.h`, `firmware/include/ble_crypto.h` | Define the authenticated BLE exchange, replay checks, and the hardware build's HMAC adapter. |
| `firmware/platformio.ini` | Selects board profiles, node IDs, sensor pin and pinned libraries. |
| `firmware/include/secrets.example.h`, `firmware/include/ble_secrets.example.h` | Document local configuration without shipping credentials. |
| `backend/read_api.py` | Implements the public snapshot and authorized device listing, registration, history, settings/commands and command status. |
| `backend/live_state/handler.py` | Writes a latest-state item only when valid live telemetry advances its timestamp. |
| `backend/recovery_ingest/handler.py` | Validates recovered samples, writes historical rows using original timestamps, and logs each part. |
| `backend/recovery_admin.py` | Returns paginated recovery accounting to the configured administrator. |
| `backend/assistant.py` | Loads allowed snapshots, calls Nova Micro in Bedrock, and returns the model answer plus the original sources. |
| `backend/monitoring/freshness.py` | Compares latest node timestamps with the freshness limit and reports monitoring metrics. |
| `backend/build_template.py`, `backend/live_state/build_template.py`, `backend/monitoring/build_template.py` | Build checked-in CloudFormation templates from the corresponding handler sources and resource definitions. |
| `aws/provision_gateway.py`, `aws/switch_gateway.py` | Prepare gateway IoT identity and plan the registry cutover. |
| `aws/verify_recovery.py` | Compares recovery accounting with the historical rows and latest states for a specified batch. |
| `index.html`, `src/main.js`, `src/styles.css` | Load the browser app; define page routes, Overview, project and references; style the responsive interface. |
| `src/auth.js`, `src/components/account.js` | Configure Cognito and render sign-up, confirmation, login, password reset and sign-out. |
| `src/device-api.js` | Calls the HTTP API, attaching a Cognito access token to protected requests. |
| `src/components/public-preview.js`, `src/components/live-dashboard.js` | Render public snapshots and the dashboard, refresh readings, and display confirmed per-node controls for owners. |
| `src/components/registration.js` | Submits a private claim code or pairing card to register an eligible node. |
| `src/components/history.js`, `src/components/date-range.js`, `src/components/chart.js`, `src/components/reading-time.js` | Select date windows, display and export historical readings, draw charts, and show timestamps and freshness. |
| `src/components/recovery.js`, `src/components/assistant.js` | Render admin recovery logs and the signed-in assistant with the source snapshot. |
| `src/demo.js` | Supplies simulated data to developer tests and fixtures. The production entry point uses the device API. |
| `tools/provision_ble.py`, `tools/prepare_claim.py` | Generate local BLE configuration and prepare private web registration codes, respectively. |
| `tools/check_cloud_access.py`, `tools/check_command_isolation.py`, `tools/package_milestone.py` | Verify selected live API access rules, check command isolation, and produce a source-only submission ZIP from a selected Git commit. |
| `firmware/tests/protocol_test.cpp`, `firmware/tests/ble_auth_test.cpp`, `backend/tests/`, `tests/` | Exercise packet and authentication rules, API and recovery behavior, and browser interactions with fixtures. |

See [API](API.md) for the current endpoint and payload reference and
[Device Protocol](DEVICE_PROTOCOL.md) for the inner packet and cloud message formats.

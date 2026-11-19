# Make It Smart

University of Arizona ECE 413/513 project: two nRF52840 sensor nodes, an ESP-WROOM-32 gateway, and an authenticated AWS dashboard.

**Website:** https://main.dc7evz86u1m4w.amplifyapp.com  
**Canonical source branch:** `main`

## Current system

Latest physical-node temperature and humidity are public. Sign in to use the read-only Amazon Nova Micro assistant or claim an eligible node. Owners can see history, change settings, send commands, and remove their own nodes from their account. Recovery uploads preserve original measurement times; conditional live-state updates protect the latest state.

Qusai reports the redesigned dashboard, physical controls, repeated reconnect checks, five-minute outage/recovery test, and notification checks completed on November 13, 2026. These are user-reported acceptance results, not hardware tests rerun during repository consolidation. See [current status and consolidation](docs/CONSOLIDATION.md).

## Source map

| Directory | Contents |
| --- | --- |
| `src/` | Authenticated web application |
| `backend/` | Device API, assistant, recovery ingestion/administration, ordered state and monitoring |
| `firmware/` | Nano node and classic ESP32 gateway firmware, including Jerald's committed MQTT diagnostics |
| `aws/` | Audit, provisioning, gateway cutover and verification tools |
| `tools/` | Claim-code preparation and cloud access/command-isolation checks |
| `docs/` | Setup guides, architecture, submission draft and evidence |

The local simulation modules remain developer test fixtures; the production app does not import them or offer a simulator route.

## Build and check

The pull request workflow uses Node 24 and Python 3.12. To run the same checks locally:

```bash
npm ci
npm run lint
npm run build
npm test
npm run test:dom
python3 -m unittest discover -s backend/tests -v
python3 -m unittest discover -s aws/tests -v
python3 -m unittest discover -s tools/tests -v
```

The DOM and Python tests use fixtures; no AWS credentials, sensor hardware, or model calls are needed. The Python tests also compare all three checked-in CloudFormation templates with their builders. If one differs, run the generator named in the failure and commit its output.

For a separate local firmware protocol check:

```bash
g++ -std=c++11 -Ifirmware/include firmware/tests/protocol_test.cpp -o /tmp/mis-protocol-test
/tmp/mis-protocol-test
```

Run `npm run dev` for local frontend development. Build output is `dist/`. Board builds use the pinned environments in [firmware/platformio.ini](firmware/platformio.ini); see [hardware setup](docs/HARDWARE_SETUP.md). Supply private credentials locally only.

## Setup and submission

- [Project report and user manual](docs/SUBMISSION_REPORT.md)
- [Source file guide](docs/FILE_GUIDE.md) and [BLE security and provisioning](docs/BLE_SECURITY.md)

- [Public readings and access rollout](docs/PUBLIC_ACCESS.md)
- [Captured recovery-ingest Lambda and recorded AWS settings](backend/recovery_ingest/README.md)
- [Current status and branch consolidation](docs/CONSOLIDATION.md)
- [Cloud deployment handoff](docs/DEPLOYMENT_HANDOFF.md)
- [API contract](docs/API.md), [account setup](docs/AUTH_SETUP.md), [node registration](docs/REGISTRATION_SETUP.md)
- [Hardware protocol](docs/DEVICE_PROTOCOL.md), [hardware setup](docs/HARDWARE_SETUP.md)
- [Architecture](docs/ARCHITECTURE.md), [submission draft](docs/SUBMISSION_REPORT.md), [submission checklist](docs/SUBMISSION_CHECKLIST.md)
- [Team contribution worksheet](docs/TEAM.md)
- [Cloud access checks](docs/CLOUD_ACCESS_CHECK.md)
- [Build the D2L milestone ZIP](docs/SUBMISSION_CHECKLIST.md#build-the-milestone-zip)

Older handoff documents retain dated evidence and pending items; the November 13 status in CONSOLIDATION.md supersedes their progress descriptions. Course requirements and team contributions still require team confirmation. The available hardware is ESP-WROOM-32; this repository does not establish instructor approval for any difference from the assignment's ESP32-S3 requirement.

## Deployment and credentials

Amplify serves `main`. The API CloudFormation stack `mis-read-api` uses WebsiteOrigin `https://main.dc7evz86u1m4w.amplifyapp.com` (no slash or fragment); Qusai reports the origin migration working. API resources use us-east-2; the assistant model uses us-east-1. Consolidating these sources does not require deploying backend stacks or flashing hardware.

Never commit private keys, certificates, passwords, tokens or claim codes. Frontend VITE_* values are public build inputs.

AI tools supported development through coding assistance, troubleshooting, and documentation organization. Preserve the website Resources disclosure and confirm actual contribution percentages before submission.

See the [firmware baseline and reconnect test](docs/FIRMWARE_BASELINE.md) for the hardware-aws source revision, build commands and evidence still needed.

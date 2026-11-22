# Make It Smart

University of Arizona ECE 413/513 project: two nRF52840 sensor nodes, an ESP-WROOM-32 gateway, and an authenticated AWS dashboard.

**Website:** https://main.dc7evz86u1m4w.amplifyapp.com  
**Repository:** [qusai033/mis-web](https://github.com/qusai033/mis-web) · default branch `main`

## Current system

Latest physical-node temperature and humidity are public. Sign in to use the read-only Amazon Nova Micro assistant or claim an eligible node. Owners can see history, change settings, send commands, and remove their own nodes from their account. Recovery uploads preserve original measurement times; conditional live-state updates protect the latest state.

Start with the [project report and user manual](docs/SUBMISSION_REPORT.md) for the dashboard, system design, results and contributions. The [source file guide](docs/FILE_GUIDE.md) maps the firmware, cloud handlers and web app.

The gateway profile targets a classic ESP-WROOM-32. The assignment specifies ESP32-S3; document the course staff's approval for a substitution or verify the required board before submission. The current source includes BLE peer authentication. The earlier physical demonstrations used the pre-authentication firmware; see the [firmware baseline](docs/FIRMWARE_BASELINE.md) for the record and the [BLE guide](docs/BLE_SECURITY.md) for the coordinated flash and physical checks.

## Source map

| Directory | Contents |
| --- | --- |
| `src/` | Authenticated web application |
| `backend/` | Device API, assistant, recovery ingestion/administration, ordered state and monitoring |
| `firmware/` | Nano node and classic ESP32 gateway firmware, including Jerald's committed MQTT diagnostics |
| `aws/` | Audit, provisioning, gateway cutover and verification tools |
| `tools/` | Claim-code preparation and cloud access/command-isolation checks |
| `docs/` | Project report, setup guides, architecture and validation record |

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

- [Final submission checklist](docs/SUBMISSION_CHECKLIST.md) and [pitch and demo runbook](docs/DEMO_RUNBOOK.md)
- [Hardware setup](docs/HARDWARE_SETUP.md), [BLE provisioning](docs/BLE_SECURITY.md), and [device protocol](docs/DEVICE_PROTOCOL.md)
- [Cloud deployment](docs/DEPLOYMENT_HANDOFF.md), [API contract](docs/API.md), [account setup](docs/AUTH_SETUP.md), and [node registration](docs/REGISTRATION_SETUP.md)
- [System architecture](docs/ARCHITECTURE.md), [validation record](docs/VALIDATION_RECORD.md), and [team roles](docs/TEAM.md)

Create a source archive from the reviewed Git revision:

```bash
python3 tools/package_milestone.py --final-review <reviewed-commit> --output Make-It-Smart-Final-Review.zip
```

The ZIP starts with a README for D2L. Fill in the pitch/demo links and course-private evaluator access in the submission copy. Attach the physical evidence before the final build. The report includes the team contribution percentages. Keep grader credentials out of GitHub; the historical milestone ZIP and its video are separate.

## Deployment and credentials

Amplify serves `main`. The API CloudFormation stack `mis-read-api` uses WebsiteOrigin `https://main.dc7evz86u1m4w.amplifyapp.com` (no slash or fragment); Qusai reports the origin migration working. API resources use us-east-2; the assistant model uses us-east-1. Consolidating these sources does not require deploying backend stacks or flashing hardware.

Never commit private keys, certificates, passwords, tokens or claim codes. Frontend VITE_* values are public build inputs.

AI tools supported development through coding assistance, troubleshooting, and documentation organization. See the website’s Resources page and the [report references](docs/SUBMISSION_REPORT.md#7-references-and-ai-tools).


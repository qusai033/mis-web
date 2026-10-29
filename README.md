# Make It Smart

University of Arizona ECE 413/513 IoT project: two nRF52840 sensor nodes, a required ESP32-S3 gateway and an authenticated website. Hardware integration remains in progress; current cloud tests use an EC2 mock gateway. The previously selected ESP-WROOM-32 is not the required ESP32-S3—confirm the board or obtain instructor approval before claiming compliance.

## Submission and hardware handoff

Start with [the documentation index](docs/START_HERE.md). It links the architecture, report draft, tested-results ledger, hardware integration instructions, deployment handoff and demonstration/release checklist. This package does not require an AWS redeployment.

## Current application

Plain HTML, CSS and JavaScript modules with Vite; AWS Amplify Auth for Cognito sign-up, sign-in and account recovery.

- AWS dashboard: assigned nodes, latest readings, stale-data labels, authenticated commands and historical telemetry.
- Add-node form: private expiring claim code, conditional ownership assignment, no takeover of an assigned node.
- Read-only LLM assistant: Amazon Nova Micro through Bedrock, using server-retrieved authorized latest readings. Live mock-backed answers for both nodes, an unsupported forecast and a control refusal were demonstrated on October 28; broader model/isolation/staleness tests remain listed in the validation record.
- Administrator recovery log: actual upload parts, accepted/rejected counts, dropped counts and bounded pagination; primary-account read and second-account denial demonstrated.
- Separate explicitly labeled local demo: simulated readings and controls, independent of AWS. The assistant reads AWS data after sign-in even when opened from a demo page.
- Overview, team names/course levels, system status, references and AI-use disclosure.

AWS API, tables and Lambdas are in **us-east-2**. The assistant invokes the regional Nova Micro model in **us-east-1**. API access tokens stay out of model requests; no model API key is exposed in the frontend.

## Run and check

Use Node 22.12+ or a newer supported LTS.

```bash
npm ci
npm run dev
npm test
npm run lint
npm run build
python3 -m unittest discover -s backend/tests -v
```

Build output is `dist/`. Existing public Cognito/API identifiers are configured in src/auth.js and src/device-api.js. No new Amplify variables are needed for the assistant. Deploy backend changes before the frontend; use the guide for each feature. Do not change the hosted branch or CORS origin without updating deployment configuration.

## Setup and handoff

- [Cognito accounts](docs/AUTH_SETUP.md)
- [Live dashboard](docs/LIVE_DASHBOARD.md), [commands](docs/CONTROL_SETUP.md), [history](docs/HISTORY_SETUP.md)
- [Node registration and private claim-code provisioning](docs/REGISTRATION_SETUP.md)
- [Read-only LLM setup and acceptance tests](docs/ASSISTANT_SETUP.md)
- [Administrator recovery log](docs/RECOVERY_SETUP.md)
- [API contract](docs/API.md)
- [Ordered latest state](docs/LIVE_STATE_SETUP.md), [cloud monitoring](docs/MONITORING_SETUP.md), [node freshness](docs/FRESHNESS_SETUP.md)
- [Team names and pending contribution details](docs/TEAM.md)
- [Submission evidence and remaining requirements](docs/SUBMISSION_CHECKLIST.md)

## Code map

| Path | Responsibility |
| --- | --- |
| src/main.js, src/styles.css | Routing, overview, team/reference pages and responsive styling |
| src/auth.js, src/components/account.js | Cognito account flows |
| src/device-api.js | Authenticated API requests |
| src/components/live-dashboard.js, history.js, registration.js | Owned-node dashboard, history and registration |
| src/components/assistant.js | Persistent assistant panel, plain-text answers and source snapshots |
| src/demo.js, src/components/chart.js | Separate in-memory demo and charts |
| backend/read_api.py | Ownership-checked reads, controls, history and registration |
| backend/assistant.py | Read-only authorized retrieval and Bedrock invocation |
| backend/build_template.py | Self-contained CloudFormation API template generator |
| backend/live_state, backend/monitoring | Ordered state and cloud health monitoring |
| tools/prepare_claim.py | Administrator-only expiring claim-code provisioning |
| tests, backend/tests | Frontend and backend verification |

## Submission status and AI usage

Cloud authentication, mock telemetry/control/history, recovery, ordered state and alarm emails have user-reported test evidence. Physical BLE routing, the required five-minute powered-gateway outage, firmware consolidation, responsive visual acceptance, contribution percentages and the final documentation/video remain pending. See the [validation record](docs/VALIDATION_RECORD.md) and checklist for precise status. The running EC2 mock script and deployed recovery-ingest handler still need to be captured in the final source archive. Local unit tests do not prove hardware or actual LLM behavior.

ChatGPT/Codex assisted with planning, code, tests, documentation and deployment instructions. The team deploys, integrates hardware, reviews the implementation and must explain the submitted work. See the Resources page for external references and disclosure. CSS/SVG visuals use no external imagery or font service.

Never commit private keys, certificates, AWS credentials, passwords or claim codes. Frontend VITE_* variables are public build inputs. Merge reviewed feature work into main for final submission after reconciling the currently hosted branch and hardware branch; this source tree is not yet the complete hardware submission.


# Consolidation and current status — November 13, 2026

## Canonical version

Use main for the website and final source package. Website: https://main.dc7evz86u1m4w.amplifyapp.com

The user reports the Amplify main deployment and the CloudFormation WebsiteOrigin migration working. The former deployment branch is no longer needed as a source branch; disconnect any obsolete Amplify branch deployment separately.

## Source reconciliation

- Preserve the deployed main frontend and backend implementation without code changes.
- Import firmware and AWS tools from codex/hardware-aws-handoff at e8ab14e464b87c4d08f649d74e6b2c9e9ac5bd11. This includes Jerald Ocaya's merged MQTT diagnostic changes (PR 17).
- Import access-check tools from tools/cloud-access-check at 8935f58c08fd852086c81634cda2a021a243ab9f, and the submission package from docs/submission-handoff at 324ca340a334adee1d6f90699cc5cd6dc11a4c37.
- Keep the current full backend instead of restoring the older read-only API from codex/read-device-api at 4345ceee00d6c15cbefba5ed3af175e96b1813c9. Retain its setup guide as historical reference; current configuration includes controls, registration, history, assistant and recovery administration.
- Preserve ESP32-NRF-handshake at 2cab9df58e3938087fceb86ccf02e0caf6803007 under archive/ble-handshake. It is an early BLE-only experiment, not the deployed IoT gateway.
- Incorporate hardware credential/build ignore rules, the expanded team worksheet and API test instructions. Supersede conflicting old README/checklist progress statements with this status.
- Preserve all five source heads as merge parents so original commits and conflict versions remain reachable after branch deletion. No history rewrite or squashing is required.

The committed gateway/node files are imported unchanged. The user's statement that the teammate pushed the working changes establishes the intended source; this consolidation does not independently compare flashed binaries with Git.

## Acceptance evidence

The user reports the redesigned dashboard deployment/visual review, repeated hardware reconnect check, and final physical demonstration checks completed. The demonstration checklist included both nodes, individually targeted controls, a five-minute powered-gateway network outage, recovery with original timestamps, latest-state protection, and notification/recovery emails.

Earlier pasted access and command-isolation outputs passed. Earlier assistant examples matched sources and declined control/forecast requests. These statements summarize conversation evidence; they do not replace a timestamped final report, recording or exported AWS results.

## Remaining submission work

- Attach the final physical demonstration video/screenshots and test evidence.
- Confirm team responsibilities and component percentages in TEAM.md.
- Confirm the board requirement/substitution with the course instructor; ESP-WROOM-32 is not ESP32-S3.
- Record exact flashed firmware version and wiring.
- The standalone recovery-ingest source was captured from Qusai's pasted deployed handler on November 13, 2026; see ../backend/recovery_ingest/README.md. An independent AWS code hash/configuration export and reconciliation of any other missing deployed resources remain needed before claiming a fully reproducible AWS source archive.
- Review historical handoff/report text against this current status before final submission.
- Delete merged source branches after verifying this consolidation landed; disconnect old Amplify branch deployments independently. Keep main.

No new live AWS tests, firmware flashing or physical measurements are claimed by this merge.

## Local consolidation validation

23 frontend unit tests, 76 backend tests, 2 AWS-tool tests, 28 tool tests, all 9 DOM scripts, scoped frontend lint, the production build, and host C++ protocol tests passed. These use local fixtures, not live AWS/hardware. The generated API template was refreshed to remove one extra trailing newline in its embedded read_api.py; resource definitions and executable logic did not change. Board-specific PlatformIO compilation was not rerun.

## Recovery-ingest capture

Added the user-supplied deployed handler without functional edits at backend/recovery_ingest/handler.py, with recorded configuration and known validation limits. Five isolated contract tests passed using fake DynamoDB tables and a fixed clock. No live AWS calls, IAM changes or Lambda deployments were performed.

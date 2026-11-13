# Submission preparation — ECE 413/513

Source: supplied Fall 2026 Make It Smart assignment. Statuses below distinguish user-reported cloud tests from unfinished physical integration.

## Demonstrated with EC2 mock

- Signup/login, separate dashboard nodes, command controls, telemetry history: user reported working.
- Unauthenticated list 401; unassigned account empty list; other-account state reads 404: pasted results verified.
- 90-second simulated network outage and recovered history: user reported success. This is NOT the required five-minute hardware test.
- Ordered latest-state Lambda: pasted newer/older/duplicate test passed; MQTT node01/02 updated logs verified.
- Error-notification path and freshness outage/recovery emails: user confirmed delivery.

## Still required or awaiting evidence

- Administrator recovery log: implemented with read-only IAM and server-side administrator subject checks; live access, record comparison and visual acceptance pending. See RECOVERY_SETUP.md.
- Website node registration: implemented in this change; cloud acceptance pending.
- Cross-account command and history API checks: pending explicit live results.
- Two nRF52840 nodes, appropriate sensors and outputs, automatic/manual logic, BLE targeted routing, reconnect tests: physical integration pending.
- ESP32-S3 required. Previously selected ESP-WROOM-32 differs; confirm required board or instructor-approved substitution. Do not describe substitution as approved without evidence.
- Powered physical gateway buffers BOTH nodes for at least five network-offline minutes and stores recovered individual history records with original times: pending.
- Team names and courses are recorded in TEAM.md. Actual contribution descriptions for Jerald/Rocco and per-component percentages (each component totals 100%) still need team confirmation.
- Responsive browser checks at mobile/tablet/desktop and screenshots: pending visual acceptance.
- References must list actual firmware libraries too; hardware branch must be integrated into the final source tree. This frontend branch is not yet the complete submission.
- Optional LLM: Bedrock Nova Micro integration implemented with ownership-checked latest readings and a separate read-only role. Live model access, grounded answers for both devices, unsupported-question handling and read-only demo are pending; local tests do not establish model behavior or extra-credit completion. See ASSISTANT_SETUP.md.

## Documentation and recordings

README/server and video links; API.md; hardware wiring and firmware setup; architecture diagram showing both data and command paths; significant file descriptions; results/screenshots; at least five full-sentence lessons and five challenges with actual resolutions; contribution percentage table; external/AI citations.

Pitch ≤5 minutes. Demonstration 15–20 minutes, maximum 20, covering user experience and implementation. Record required five-minute recovery as part of the physical demonstration, with timestamps and both nodes visible. Do not present generated/simulated values as physical sensor evidence.

Milestone November 20 11:59 PM: ≤5-minute physical one-node BLE/cloud/web demo and source archive; +3 extra credit per assignment. Final December 14 11:59 PM; late cutoff December 16 11:59 PM with 10-point deduction. Server accessible through December 18. Verify timezone with course staff.

Final archive includes device, gateway, server and frontend source and documentation; exclude installed node_modules, virtualenvs, build caches, credentials and device certificates. Consolidate reviewed branches into main and check Amplify/CORS before changing the hosted branch. The rubric both prohibits repository passwords and requests demo login details: clarify a private D2L channel for a dedicated demo account. No credentials in Git.


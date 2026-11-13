# Submission preparation — ECE 413/513

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Source: supplied Fall 2026 Make It Smart assignment. Statuses below distinguish user-reported cloud tests from unfinished physical integration.

Read [START_HERE.md](START_HERE.md) for the report draft, architecture, hardware handoff and release runbook. Detailed evidence and remaining cases are in [VALIDATION_RECORD.md](VALIDATION_RECORD.md).

## Demonstrated with EC2 mock

- Signup/login, separate dashboard nodes, command controls, telemetry history: user reported working.
- Unauthenticated list 401; unassigned account empty list; other-account state reads 404: pasted results verified.
- 90-second simulated network outage and recovered history: user reported success. This is NOT the required five-minute hardware test.
- Ordered latest-state Lambda: pasted newer/older/duplicate test passed; MQTT node01/02 updated logs verified.
- Error-notification path and freshness outage/recovery emails: user confirmed delivery.
- Recovery administration: October 28 screenshots show seven actual mock/test upload parts for the administrator and no records for the second account (administrator access denied).
- Actual Nova Micro answers: both-node status matches the source snapshots; unsupported forecast declined; control request directed to the dashboard without claiming execution. These are limited live examples, not exhaustive model validation.

## Still required or awaiting evidence

- Recovery log: admin read and second-account UI denial demonstrated; independent record comparison, large-table pagination and mobile visual acceptance remain open. See RECOVERY_SETUP.md.
- Website node registration: implemented; explicit cloud acceptance still pending (P01).
- Cross-account command and history API checks: pending explicit live results.
- Two nRF52840 nodes, appropriate sensors and outputs, automatic/manual logic, BLE targeted routing, reconnect tests: physical integration pending.
- ESP32-S3 required. Previously selected ESP-WROOM-32 differs; confirm required board or instructor-approved substitution. Do not describe substitution as approved without evidence.
- Powered physical gateway buffers BOTH nodes for at least five network-offline minutes and stores recovered individual history records with original times: pending.
- Team names and courses are recorded in TEAM.md. Actual contribution descriptions for Jerald/Rocco and per-component percentages (each component totals 100%) still need team confirmation.
- Responsive browser checks at mobile/tablet/desktop and screenshots: pending visual acceptance.
- References must list actual firmware libraries too; hardware branch must be integrated into the final source tree. This frontend branch is not yet the complete submission.
- Optional LLM: actual mock-backed status/forecast/control-boundary examples demonstrated; second-account assistant isolation and stale-data handling still need explicit live evidence. Model responses alone do not prove no command was published; read-only IAM is enforced separately. See ASSISTANT_SETUP.md and validation record.
- Running EC2 mock source, deployed recovery-ingest source and remaining account bootstrap configuration must be captured/reconciled before a complete final source archive can be claimed.

## Documentation and recordings

README/server and video links; API.md; hardware wiring and firmware setup; architecture diagram showing both data and command paths; significant file descriptions; results/screenshots; at least five full-sentence lessons and five challenges with actual resolutions; contribution percentage table; external/AI citations.

Pitch ≤5 minutes. Demonstration 15–20 minutes, maximum 20, covering user experience and implementation. Record required five-minute recovery as part of the physical demonstration, with timestamps and both nodes visible. Do not present generated/simulated values as physical sensor evidence.

Milestone November 20 11:59 PM: ≤5-minute physical one-node BLE/cloud/web demo and source archive; +3 extra credit per assignment. Final December 14 11:59 PM; late cutoff December 16 11:59 PM with 10-point deduction. Server accessible through December 18. Verify timezone with course staff.

Final archive includes device, gateway, server and frontend source and documentation; exclude installed node_modules, virtualenvs, build caches, credentials and device certificates. Consolidate reviewed branches into main and check Amplify/CORS before changing the hosted branch. The rubric both prohibits repository passwords and requests demo login details: clarify a private D2L channel for a dedicated demo account. No credentials in Git.



# Submission and hardware handoff

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Prepared October 28, 2026 (America/Phoenix). This is a reviewable documentation package, not a declaration that the physical project is complete. No AWS deployment is required for this documentation change.

## Read in this order

| Reader / task | Document |
| --- | --- |
| Hardware teammate starting integration | [Hardware handoff](HARDWARE_HANDOFF.md) |
| Understand data, controls and access | [Architecture](ARCHITECTURE.md) |
| Write the final report | [Submission report draft](SUBMISSION_REPORT.md) |
| Know exactly what has been demonstrated | [Validation record](VALIDATION_RECORD.md) |
| Plan the video and physical test | [Demo and release runbook](DEMO_RUNBOOK.md) |
| Operate the existing cloud deployment | [Deployment handoff](DEPLOYMENT_HANDOFF.md) |
| Complete individual responsibilities | [Team and contribution matrix](TEAM.md) |
| Track remaining requirements | [Submission checklist](SUBMISSION_CHECKLIST.md) |

## Current baseline

Web and cloud source is on `main`; Amplify serves https://main.dc7evz86u1m4w.amplifyapp.com. The hardware and captured recovery handler are in the same tree. Use [firmware baseline](FIRMWARE_BASELINE.md) for exact source, pinout, build instructions and evidence status.

The team reported the physical sensor-to-dashboard path running on two Nano 33 BLE nodes and `gw-01` using ESP-WROOM-32. The assignment calls for ESP32-S3. Do not label the classic ESP32 profile as an S3 build or assume a substitution was approved. Historical mock and cloud results remain in the validation record. The flashed-source identity, current repeat-outage serial/AWS logs, wiring photo and instructor decision are separate evidence items.

The final handoff still needs the filmed demo, actual board/label and build evidence, and any course-required contribution allocation. [Team responsibilities](TEAM.md) are already recorded.

No passwords, private keys, claim codes or access tokens belong in these documents or screenshots.

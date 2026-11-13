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

## Baseline

- Web/cloud source reviewed at commit `300cd080b8c9084c6acd2f6988fbf7314a17c31a`, hosted branch `codex/cognito-account-access`, including merged PRs 11 and 12.
- Hardware source reviewed at commit `92587bac87f338692b1f63fd9e6a89a7d98f37a6`, branch `codex/hardware-aws-handoff`, [PR 2](https://github.com/qusai033/mis-web/pull/2), still unmerged at preparation time.
- The hardware branch's claims that authentication, controls and the LLM are unfinished are historical. Use this package for current cloud status; use the pinned hardware source for firmware details.
- The web/cloud tree does not yet contain the hardware directory, the running EC2 mock script or the deployed recovery-ingest Lambda source. Final source consolidation is still required.

## Current readiness

Cloud/mock evidence includes login, assigned device views, controls/history (user reported), ordered latest state, recovery uploads, monitoring emails, actual Nova Micro answers and administrator isolation. Physical BLE, sensor/output integration and the required five-minute powered-gateway recovery remain unverified. Registration and cross-account command/history acceptance still need explicit results.

The implementation target is a required ESP32-S3 gateway. The existing firmware profile is `esp32dev` for the supplied ESP-WROOM-32. Confirm the actual board and either adapt/test an appropriate S3 profile or obtain documented instructor approval for substitution. Do not label the current profile an S3 build.

## Information still needed from the team

1. Exact gateway and Nano board variants, sensor/module part numbers, output device and wiring photograph.
2. Jerald's and Rocco's actual responsibilities; all three members' per-component contribution percentages.
3. Physical build/upload logs, test evidence, final wiring diagram and source commit.
4. Reviewed copies of the running EC2 `mock_gateway.py` and deployed `mis-recovery-ingest` handler, without secrets or certificates.
5. Final pitch/demo URLs and instructor-confirmed deadline timezone and credential-sharing channel.

No passwords, private keys, claim codes or access tokens belong in these documents or screenshots.

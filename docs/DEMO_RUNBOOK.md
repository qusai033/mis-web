# Demonstration and final release runbook

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

This is a script/checklist for the team to execute, not a record that the physical tests passed. Durations and deadlines below are carried forward from the supplied assignment notes; verify the official brief and timezone before scheduling submission.

## Before recording

- Confirm the required gateway board or documented substitution, both physical node identities and the reviewed firmware/cloud commits.
- Complete the hardware handoff acceptance tests. Switch the mock off and preserve the actual registry mapping and gw-01 provenance.
- Prepare a primary owner account and ordinary second account; keep passwords and browser tokens offscreen.
- Confirm current node values, command acknowledgments, history, recovery log, assistant and alarm email paths.
- Confirm all three contributors' descriptions and percentages; each person must explain the code they present.
- Record the network-loss start/end times independently and keep the gateway powered. Use a screen/serial display and physical node view that preserve timing evidence.

## Pitch: up to five minutes

| Time | Content |
| --- | --- |
| 0:00–0:40 | Problem and intended user: independent monitoring/control with authenticated access |
| 0:40–1:30 | Two nodes, gateway and cloud architecture; distinguish implemented hardware from mock evidence |
| 1:30–2:40 | Main dashboard, independent control and original-time history |
| 2:40–3:40 | Recovery design and read-only assistant with visible sources |
| 3:40–4:30 | Actual results, remaining limitations and team responsibilities |
| 4:30–5:00 | Closing demonstration goal and questions |

Use the physical setup reported by the team and identify the actual board on video. If an individual check is shown with test data instead, label it as such. See the [firmware baseline](FIRMWARE_BASELINE.md) for startup and recovery limits.

## Final demonstration: target 18 minutes, maximum 20

| Time | Presenter action / evidence |
| --- | --- |
| 0:00–1:00 | Introduce team, show board/sensor/output labels and physical wiring |
| 1:00–2:30 | Sign in; show two separate physical node readings and gw-01 provenance |
| 2:30–4:00 | Command node-01, inspect matching acknowledgment and physical output; show node-02 remains independently controlled |
| 4:00–5:00 | Demonstrate auto/manual behavior and settings with valid/invalid handling |
| 5:00–6:00 | Explain recovery buffer and record network-disconnect time; begin powered outage |
| 6:00–11:00 | Keep outage running for at least 300 seconds. Show continued BLE acquisition and rising queue; explain architecture, authentication and history. Do not cut the timing evidence or reset the gateway |
| 11:00–13:00 | Restore network, record restore time, observe backlog drain and new live updates; allow more time if required |
| 13:00–15:00 | Show recovered rows for BOTH nodes with original times, gaps/counts, drops/rejections and fresh live latest-state timestamp |
| 15:00–16:00 | Show second-account isolation and admin recovery denial; show registration with the approved procedure if required and already rehearsed |
| 16:00–17:00 | Ask assistant about both nodes, unsupported forecast and control request; compare source snapshots |
| 17:00–18:00 | Explain significant files, limitations, lessons, contributions and AI assistance |

Rehearse timing. If backlog drain or evidence inspection takes longer, reduce exposition rather than shortening the required outage. An automatic-mode output may change naturally while a command targets the other node; use stable conditions/manual settings to demonstrate target isolation clearly. A forecast refusal is not evidence of physical sensor accuracy.

## Final release gate

| Gate | Required result |
| --- | --- |
| Physical | H01–H10 evidence reviewed; board decision resolved |
| Authorization | Owner/non-owner checks for list, state, commands, history, assistant and admin routes |
| Registration | Correct/incorrect/expired code behavior and same-owner retry demonstrated |
| Interface | Mobile/tablet/desktop and keyboard checks complete |
| Documentation | Architecture, source map, setup, wiring, evidence, lessons/challenges and contribution matrix complete |
| Source | Current web/cloud plus reviewed firmware and missing deployed source consolidated into main |
| Hosting | Final website works after any branch/origin change; CORS and auth configuration verified |
| Archive | Source-only reviewed archive; no credentials, certificates, caches or installed dependencies |
| Submission | Pitch/demo URLs, source archive and private evaluator access delivered through approved channels |

Use main for the source archive and the Amplify production origin. Keep historical hardware branches as source references; preserve the exact build revision with the video.

## Assignment dates carried forward from the supplied brief

- November 20, 2026, 11:59 PM: physical one-node BLE/cloud/web milestone with source and a pitch/demo of at most five minutes; listed +3 extra credit.
- December 14, 2026, 11:59 PM: final submission.
- December 16, 2026, 11:59 PM: late cutoff with the stated 10-point deduction.
- Keep the submitted server accessible through December 18, 2026.

Confirm the instructor's timezone and current brief. Local preparation timestamps in this package use America/Phoenix.

## Confirmed team responsibilities

- **Qusai Almustafa (ECE 513):** AWS/cloud backend, web integration, testing and coordination.
- **Jerald Matthew Ocaya (ECE 513):** Hardware implementation and integration, including sensor nodes and the ESP32 gateway.
- **Rocco A Pelano (ECE 413):** UI graphics/visual design and project documentation.

These responsibilities were supplied by the team. Component percentages remain unconfirmed; do not infer percentages from commit counts. Confirm any course-required allocation before submission.

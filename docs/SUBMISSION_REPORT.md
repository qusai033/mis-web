# Make It Smart — submission report draft

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

**Status:** cloud/mock implementation demonstrated; physical integration and final evidence pending. Prepared October 28, 2026. The team must review this draft, complete marked items and retain the distinction between mock and physical evidence.

## Team and project purpose

Qusai Almustafa (ECE 513), Jerald Matthew Ocaya (ECE 513), and Rocco A Pelano (ECE 413) are building an authenticated IoT temperature/humidity monitoring and control system. Two independently identified sensor nodes report through a BLE-to-MQTT gateway. Users view their assigned devices, inspect recent/historical readings and issue targeted commands. A gateway buffer is intended to preserve readings during a powered network outage.

The project combines an Arduino-based node interface, a gateway transport layer, AWS IoT ingestion, DynamoDB storage, authenticated API services and a responsive browser interface. A read-only Amazon Nova Micro assistant answers questions from authorized latest-device snapshots. An administrator recovery page exposes actual ingest accounting without granting ordinary users access to all recovery records.

## Implemented architecture and behavior

See [ARCHITECTURE.md](ARCHITECTURE.md) for diagrams and [API.md](API.md) for request/response details. The browser uses Cognito access tokens; the backend verifies ownership rather than accepting an owner or gateway supplied by the browser. Registration consumes an expiring private claim code through a conditional registry update. Commands are reserved before MQTT publication and reported as applied only when matching live node acknowledgment is observed.

Live telemetry is written to history and to a conditional latest-state Lambda. That writer accepts only a newer timestamp, preventing delayed/duplicate messages from moving the current view backward. The recovery handler writes old buffered readings only to history, preserving original times and avoiding replacement of latest state. It also records per-part accepted/rejected accounting. The admin page does not equate a log row with complete recovery and does not sum potentially repeated dropped counts.

The assistant is a separate Lambda with no database write or MQTT publish permissions. It retrieves only owned node-01/node-02 records, sends projected readings/state and the question to Nova Micro, and displays an independent server source snapshot beside the answer. Each question is independent. It is not a forecasting model, a general diagnostic tool or an actuator controller.

## Implemented source and unfinished physical work

Web/cloud functions, API infrastructure, monitoring and browser components are in the hosted source branch reviewed at `300cd080b8c9084c6acd2f6988fbf7314a17c31a`. Hardware source is in unmerged PR 2 at `92587bac87f338692b1f63fd9e6a89a7d98f37a6`. Its classic ESP32 profile does not establish compatibility with the assignment's required ESP32-S3. The final board decision, Nano/gateway builds, wiring and physical acceptance are outstanding. The running mock and deployed recovery handler also need to be captured in the final source archive.

**Complete before submission:** actual board/module names, wiring figure, firmware build logs, five-minute physical recovery result, evidence filenames, video links, contribution matrix and final source commit.

## Demonstrated results

The [validation record](VALIDATION_RECORD.md) contains the evidence and limitations for each result. Supplied outputs established unauthenticated denial and second-account isolation for device listing/state. The user reported working cloud-backed dashboard controls/history and a roughly 90-second mock outage. Ordered-state tests showed first/newer readings accepted and older/duplicate readings ignored; actual IoT-triggered logs showed state updates for both nodes. Alarm and recovery emails were received.

On October 28, the admin page displayed seven historical mock/test upload parts, including parts with 26 and 24 accepted readings. A second account saw administrator denial without records. Actual Nova responses matched both nodes' displayed mock snapshots, identified simulation, declined an unsupported tomorrow-temperature forecast and directed a control request to the dashboard. The already-on output in that control example is not evidence of model execution. These are bounded demonstrations, not an exhaustive security, model accuracy or reliability certification.

The previous implementation run reported 76 Python tests, 20 frontend tests, seven DOM scripts, and successful build/lint checks. Automated AWS mocks cannot establish physical BLE behavior or live model output. Remaining registration, cross-account command/history, assistant isolation/staleness, responsive layout and physical cases are listed separately.

## Engineering lessons from the documented work

The following are project-level observations from the implementation record. Each teammate should review them and add their own specific experience rather than submitting them as invented personal reflections.

1. Resource dependencies must describe actual deployment order. A stage's route-settings keys are strings, so CloudFormation could not infer that the route had to exist first; explicit dependencies and a regression check were needed.
2. Authentication and authorization are different. A confirmed Cognito account can sign in while legitimately seeing no devices, and ownership does not grant recovery-administrator access.
3. Transport acknowledgment and application execution are different. A broker PUBACK or BLE write result cannot replace a matching node-reported command result or a database persistence check.
4. Historical recovery and current state need separate write paths. Preserving old timestamps while using a conditional latest-state writer prevents backlog from being mistaken for a current measurement.
5. An LLM answer needs visible evidence and a constrained capability boundary. Authorized source snapshots make factual comparison possible, while an IAM role without command/write privileges limits the consequences of generated text.

## Challenges and documented resolutions

1. **Stage rollback failure:** route-specific throttling was applied before POST /assistant existed, and rollback failed on the same setting. The Stage dependency was corrected; only the observed failed resource was skipped during rollback, and its baseline settings were checked before redeployment. Live recovery and assistant results later demonstrated those feature paths.
2. **CloudShell source-location errors:** unzip could not find the expected archive and subsequent commands ran from the home directory without the template. The workflow was clarified to upload the actual ZIP, check its filename, extract and enter the project folder before deployment.
3. **Account without assigned devices:** a valid second account returned an empty list and denied access to the primary user's node state. The registry's ownerSub assignment was used for the intended account; the second account's denial was retained as an authorization test.
4. **Old readings replacing current state:** the earlier direct state write was replaced with a timestamp-conditional Lambda while retaining the history action. Older/duplicate/newer smoke tests and actual MQTT logs verified the new ordering behavior.
5. **Recovery evidence being misinterpreted:** empty smoke tests, capped rejected lists and repeated dropped counts can make a dashboard misleading. The page displays actual per-part data, labels mock sources and partial scans, and states what the log does not prove; physical full-outage acceptance remains separate.

The later sign-in failure was reported resolved, but its precise cause was not established. Do not invent a password, cache or Cognito configuration diagnosis in the final report.

## Limitations and future improvements

Current evidence is primarily mock-backed. The firmware buffer is volatile and does not guarantee recovery after power loss; BLE is unbonded; bounded duplicate memories do not survive reset. Timestamp-based history keys can overwrite records sharing the same node/time key. History reads are bounded, and admin recovery scanning is not a globally newest-first query. Current ownership includes access to existing history, so unrelated-owner transfer requires a privacy policy and implementation beyond this demo.

The assistant retrieves latest snapshots only, can generate inaccurate language, and uses best-effort route throttling rather than a hard per-user cost quota. Device freshness in the UI and the cloud monitor intentionally use different thresholds. Final testing should report these limits instead of promising general lossless, secure or intelligent behavior.

## References and AI assistance

Source-level references are linked in the [architecture](ARCHITECTURE.md), [hardware handoff](HARDWARE_HANDOFF.md) and existing feature setup guides. Record the actual library versions used in the final firmware, not only proposed versions.

ChatGPT/Codex assisted with planning, source generation, troubleshooting, tests, deployment guidance and documentation. The team performs account deployment, physical assembly, integration tests, review and final submission, and must understand and explain the submitted work. Team members must verify this draft and complete the individual contribution table. Do not infer personal contribution percentages from generated code or commit counts.

## Final artifact placeholders

| Artifact | Final value |
| --- | --- |
| Deployed website | https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com (recheck at submission) |
| Final source commit / archive | TBD |
| Hardware wiring figure | TBD |
| Five-minute physical recovery evidence | TBD |
| Pitch URL | TBD |
| Demonstration URL | TBD |
| Private evaluator access instructions | TBD: approved submission channel, never repository passwords |

## Confirmed team responsibilities

- **Qusai Almustafa (ECE 513):** AWS/cloud backend, web integration, testing and coordination.
- **Jerald Matthew Ocaya (ECE 513):** Hardware implementation and integration, including sensor nodes and the ESP32 gateway.
- **Rocco A Pelano (ECE 413):** UI graphics/visual design and project documentation.

These responsibilities were supplied by the team. Component percentages remain unconfirmed; do not infer percentages from commit counts. Confirm any course-required allocation before submission.

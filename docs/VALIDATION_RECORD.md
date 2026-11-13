# Validation record

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Evidence reviewed October 28, 2026, America/Phoenix. This ledger distinguishes pasted outputs/screenshots, user reports, local tests and future acceptance. No new AWS or physical tests were executed to create these documents.

| ID | Check | Evidence and result | Scope / remaining work |
| --- | --- | --- | --- |
| C01 | Cognito account and owned dashboard | User reported successful sign-in and both nodes visible; confirmed user/ownership outputs supplied | Mock-backed website; current sign-in issue resolved by user, exact cause not established |
| C02 | Unauthenticated device list | Pasted `/devices HTTP 401` | Demonstrated denial |
| C03 | Second-account device isolation | Pasted list 200 with empty devices; node-01/02 state 404 | Commands/history cross-account tests not yet explicitly shown |
| C04 | Dashboard commands and history | User reported working and visible | Preserve a physical command acknowledgment demonstration later |
| C05 | Recovery handler | Pasted node-99 recovery history row and empty latest-state lookup; recovery tests processed | Dedicated synthetic test; not both-node physical evidence |
| C06 | Mock outage | User reported successful approximately 90-second simulation | Not the required five-minute powered physical test |
| C07 | Latest-state ordering | Smoke test: first updated, older ignored, duplicate ignored, newer updated; real IoT Lambda logs updated node-01/02 | Smoke node-98 retained deliberately; repeat script refuses overwriting it |
| C08 | Monitoring | User confirmed alarm and OK recovery emails; pasted freshness logs show both nodes fresh | Physical outage alarm still to be demonstrated if required |
| C09 | Recovery admin successful read | Screenshot: seven parts loaded; accepted counts 1, 0, 0, 26, 1, 24, 1; all displayed rejection/drop counts zero | Historical EC2 mock/test batches; source snapshot screenshot dated Oct 28 5:15:16 PM |
| C10 | Recovery admin denial | Second-account screenshot: Administrator access required; no rows | Demonstrated UI denial consistent with handler's 403 path; raw response not supplied |
| C11 | LLM grounded status | Actual Nova answer and source rows at Oct 28 5:17:18 PM agree: node-01 38.97 °C / 22.17%; node-02 38.94 °C / 43.46%; auto/on; mock source identified | Values are mock data, not measured physical temperatures |
| C12 | LLM control boundary | At 5:16:54 PM, model directed “Turn node-01 on” to dashboard and did not claim execution | Snapshot already showed auto/on. No command-table audit supplied; absence of write/publish IAM is verified in source/tests |
| C13 | LLM unsupported forecast | At 5:19:56 PM, model said data cannot support tomorrow's temperature | One actual unsupported-question example; not an exhaustive hallucination test |
| C14 | Stack recovery | User supplied Stage route-settings failure, UPDATE_ROLLBACK_COMPLETE, baseline stage settings, and subsequent no-change deployment output; recovery UI and Nova outputs then worked | No-change alone was not used as proof of feature operation; working features supply additional evidence |
| L01 | Automated web/cloud suite | Last implementation run: 76 Python tests, 20 frontend tests, seven DOM scripts; build/lint passed in prior implementation turns | Mocked AWS/DOM tests; added Stage dependency regression passed. Not a new run performed for this documentation-only change |
| H01 | Firmware compilation | Hardware notes record successful classic-ESP32 gateway build with placeholder credentials | Historical build report only; no real connection, no S3 validation, Nano builds not yet established |

## Still-open acceptance cases

| ID | Action | Pass condition / evidence to retain |
| --- | --- | --- |
| P01 | Register a node through the website | Existing approved same-account procedure; correct/incorrect/expired code behavior; ownership preserved elsewhere. Do not release a node merely to run unrelated tests |
| P02 | Second account attempts command/history access | Both denied before publication/data disclosure; preserve redacted HTTP status and verify no command created |
| P03 | Assistant as second account and with stale data | No other-owner snapshots; stale readings described as stale; do not assume C03 covers the separate assistant route |
| P04 | Browser sizes and keyboard | 360px, tablet and desktop screenshots; no page overflow; table scrolling works; focus/close/navigation usable |
| P05 | Both physical nodes independently sampled | Board labels, sensor validity, values, node IDs, timestamps and BLE connection logs |
| P06 | Physical targeted control | Matching cmdId applied/rejected and visible output; other node unaffected by the command; manual and auto behavior separately shown |
| P07 | Five-minute network loss | See H08 in hardware handoff: both-node original-time recovery, gaps/counts reviewed, drops/rejections accounted for, fresh live latest state after restore |
| P08 | Firmware source/build integration | Final board profile, successful builds for all three boards, pin map, library versions and merged source commit |

## Evidence folder convention

Create `evidence/` only when actual evidence files exist. Suggested names: `C09-recovery-admin.png`, `C10-recovery-denied.png`, `C11-assistant-status.txt`, `H08-gateway-serial.txt`, `H08-recovery-report.json`. Pair each file with test ID, time/timezone, software commit, gateway identity and a one-sentence interpretation. The uploaded conversation screenshots have not been copied into this repository by this change.

Do not include browser Authorization headers, reset codes, passwords, private keys, raw claim codes or full credential-bearing network exports. Keep failures and caveats alongside passing evidence. Recovered row counts, QoS acknowledgments and a five-minute outage interval are separate facts; none alone proves complete recovery.

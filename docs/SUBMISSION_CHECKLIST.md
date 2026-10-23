# Final submission checklist

Status describes implemented code, not hardware/account acceptance. Update this checklist with actual evidence during testing.

| Requirement | Current status | Evidence still required |
|---|---|---|
| Responsive plain HTML/CSS/JS site, HTTPS | Deployed demo confirmed by user | Desktop and phone screenshots |
| Two uniquely identified sensor nodes | DHT11 firmware prepared | Flash both boards, valid readings, distinguish node IDs |
| Independent automatic/manual output | Firmware and host logic tests prepared | LED test on each node and cross-node isolation |
| ESP-WROOM-32 BLE + Wi-Fi + MQTT/TLS | ELEGOO classic ESP32 target; gateway build passed | Flash physical board, certificate/TLS connection, memory/reconnect tests |
| Original timestamps and ≥5 min offline retention | 512-record powered-RAM queue and recovery messages implemented | Timed five-minute outage, ~60 records per node, no drops/gaps |
| IoT rules → DynamoDB | Earlier setup reported, read-only audit supplied | Correct schemas/rules and live records from physical gateway |
| Recovery only affects history | Existing recovery design expected | Active Lambda, permissions, original timestamps, latest state remains live |
| Accounts: registration/login/logout | Not integrated in vanilla site | Cognito flows and session expiry tests |
| Device ownership and admin RBAC | Not integrated | API rejects unauthenticated/other-user operations |
| API Gateway + Lambda commands | Not implemented in current repository | Authenticated API route tests; no direct browser AWS credentials |
| Real dashboard and reported command state | Demo only | Live API integration and hardware acknowledgment UI |
| Read-only LLM assistant | Local demo responder only | Chosen LLM, backend context retrieval, both-device answer and unsupported question |
| Admin provisioning and recovery logs | Status page only | Authenticated admin API and real logs |
| Project/team page | Roles + Qusai, other names pending | All team names and actual contributions |
| References / AI usage / API documentation | UI references and partial disclosure present | Firmware/backend sources, exact versions, endpoint examples, reviewed AI-use record |
| Repository contains no secrets | Ignore rules added | Check staged files/history before submission |

## Suggested demonstration order

1. Show HTTPS website and sign in as a standard user.
2. Show both registered nodes and current physical sensor readings.
3. Change only node-01 output; demonstrate node-02 is unaffected and actual acknowledgment appears.
4. Return node-01 to auto and demonstrate a threshold crossing; repeat for node-02.
5. Show an unauthorized/other-user request is rejected by the API.
6. Run the timed, powered-gateway five-minute network outage; show buffering and recovered original timestamps.
7. Show current state continues to use fresh live data after recovery.
8. Ask the final LLM assistant about both devices, ask an unsupported question, and try a control request that must not execute.
9. Show admin-only management/logs, team contributions, references, and AI disclosure.

## Team handoff

Hardware teammate: use the updated ELEGOO ESP-WROOM-32 target, verify detected flash size, wire DHT11 sensors, generate CSR, upload both node builds and gateway, record serial tests.

Qusai: run AWS audit in Ohio, finish gateway certificate policy/registry cutover, verify ingestion/recovery, then implement Cognito/API/LLM and connect the website.

Neither an MQTT PUBACK, a successful firmware compile, nor a green Amplify build alone is proof that the complete project meets the rubric.

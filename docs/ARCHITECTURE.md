# System architecture

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

## Scope and deployment

Make It Smart separates node sampling/control, gateway transport, cloud persistence and authenticated browser access. The team reported physical readings through `gw-01` (ESP-WROOM-32) and the production dashboard on Amplify main. Earlier EC2 mock tests are separate evidence. See [firmware baseline and reconnect test](FIRMWARE_BASELINE.md).

| Component | Responsibility / current source |
| --- | --- |
| Two Nano 33 BLE nodes | DHT11 sampling, auto/manual output, binary BLE v2; see `firmware/` |
| Physical gateway gw-01 | BLE collection/routing, original receipt timestamps, RAM buffering, MQTT TLS; see `firmware/` |
| EC2 gateway gw-mock | Simulates both nodes and outage/recovery; `/home/ubuntu/gateway/mock_gateway.py` under `mis-mock-gateway.service` |
| AWS IoT Core | Certificate-authenticated gateway topics and rules |
| DynamoDB | Registry, latest state, history, commands, recovery parts, gateway status |
| API Gateway + Cognito | JWT-protected web routes and browser-client authentication |
| Device API Lambda | Current ownership checks, registration, reads/history, command reservation/publication |
| Latest-state Lambda | Conditional timestamp write; older/duplicate live readings cannot replace newer state |
| Recovery-ingest Lambda | Writes individual recovered readings to history and a per-part recovery log; never latest state |
| Assistant Lambda | Retrieves permitted snapshots, reserves a per-account model call and invokes Amazon Nova Micro; no device or command writes |
| Recovery-admin Lambda | Read-only recovery log for configured Cognito administrator subject |
| CloudWatch / SNS | Error and freshness monitoring with confirmed alarm/recovery email delivery |

Most services operate in us-east-2. Bedrock Nova Micro is invoked in us-east-1. The website is hosted by Amplify; its static content delivery is separate from the regional data APIs.

## Telemetry and recovery

```mermaid
flowchart TD
  N["Two physical Nano 33 BLE nodes"] -- "BLE v2" --> G["gw-01: ESP-WROOM-32"]
  G -- "MQTT over TLS" --> I["AWS IoT Core"]
  I --> L["Live rule"]
  L --> H["Historical telemetry"]
  L --> W["Conditional latest-state Lambda"]
  W --> S["Latest live state"]
  I --> R["Recovery rule and ingest Lambda"]
  R --> H
  R --> B["Per-part recovery log"]
```

The live rule derives `source=live` and ingestion time and checks payload device/gateway against topic segments. One action writes history; the other invokes the conditional latest-state writer. The writer uses `attribute_not_exists(deviceId) OR stored ts < incoming ts`. This ordering is by timestamp, not sequence counter, and does not by itself verify physical measurement accuracy or registry membership.

Recovery uses the original gateway receipt time, not the later upload time. The supplied recovery handler accepts readings within 24 hours and allows up to 60 seconds of future clock difference. For pre-NTP readings it reconstructs time from gateway upload time and monotonic uptime. Invalid/null temperature or humidity is rejected by that handler. The supplied handler is captured in `backend/recovery_ingest/`; it was not independently exported from AWS.

History key `(deviceId, ts)` makes redelivery of the same record overwrite the same key. This is not universal exactly-once delivery: distinct samples with the same key collide, and broker acknowledgment does not prove successful DynamoDB ingestion. Recovery never writes latest state. Gateway status is stored separately in `mis_gateways`; current dashboard freshness is based on node timestamps and registry matching.

## Browser command path

```mermaid
sequenceDiagram
  participant U as Signed-in browser
  participant A as API and device Lambda
  participant I as AWS IoT Core
  participant G as Gateway
  participant N as Target node
  U->>A: Access token, requestId, action and params
  A->>A: Check owner, gateway and fresh state; reserve command
  A->>I: Publish one node's command topic
  I->>G: MQTT command with expiry and cmdId
  G->>N: Targeted BLE command
  N-->>G: Telemetry with command token/result
  G-->>I: Live telemetry with matching lastCmd
  Note over I,A: Ingestion updates latest state
  U->>A: Poll command status
  A-->>U: Applied/rejected only for matching live acknowledgment
```

Commands are `set_mode`, `set_output` and atomic `set_settings`. The server chooses the gateway/topic from registry state. A database transaction checks ownership/gateway while reserving the command. The issued command expires after 60 seconds. The web request ID deduplicates reservation/publication; the gateway and node also suppress bounded duplicates. Command status `published` is not `applied`, and `unconfirmed` does not mean definitely unexecuted. The model assistant is not on this path.

## Assistant and administration

```mermaid
flowchart TD
  U["Signed-in browser"] --> A["JWT API authorizer"]
  A --> L["Assistant Lambda: ownership checks"]
  L --> D["Authorized latest snapshots"]
  L --> B["Nova Micro: us-east-1"]
  B --> L
  A --> R["Recovery-admin Lambda: exact admin-sub check"]
  R --> T["Read-only recovery log"]
```

The assistant sends only the question and projected authorized device data to Bedrock. It has no tools, device/command database writes or MQTT write permissions. Its only DynamoDB write is to the separate assistant quota table. Answers are generated text and can be wrong; separate server-generated source rows make verification possible. The actual examples supplied on October 28 match both nodes' readings and refuse unsupported forecasts/control requests; this is limited acceptance evidence, not a guarantee for every prompt.

The recovery administrator is selected through `AdminUserSub`, not email, device ownership, a browser flag or Cognito's `aws.cognito.signin.user.admin` scope. Blank configuration denies everyone. The Lambda role only scans the recovery table and writes its logs. Ordinary owners retain their device dashboard without access to all recovery batches.

## Storage and boundaries

| Table | Key | Important boundary |
| --- | --- | --- |
| mis_devices | deviceId; ownerSub-index | Current owner/gateway and expiring hashed registration code |
| mis_device_state | deviceId | Latest ordered live state; recovery must not write here |
| mis_telemetry | deviceId + numeric ts | Individual historical records, live/recovery provenance |
| mis_commands | cmdId | Reserved command and status; callers cannot choose gateway/owner |
| mis_recovery_log | batchId + numeric part | Ingest accounting; at most 50 stored rejection details |
| mis_gateways | gatewayId | Gateway online/buffer status, not sufficient evidence of fresh node data |

Browser tokens are held through Amplify's session-storage provider. Device registry ownership is rechecked on sensitive reads. Registry reassignment gives the current owner access to existing history; the application is not a general multi-tenant transfer/privacy system. The classroom BLE link is unbonded. The updated firmware adds application peer authentication and replay checks, described in [BLE security](BLE_SECURITY.md). AWS credentials and BLE keys are compiled from ignored local headers; production hardware would need stronger key protection.

Dashboard/assistant samples become stale after 30 seconds. The scheduled freshness monitor uses more than five minutes plus its scheduling/alarm evaluation interval; do not promise an email at exactly the fifth minute. Recovery scanning is bounded and not globally chronological until all pages are loaded. See [API](API.md), [assistant](ASSISTANT_SETUP.md) and [recovery](RECOVERY_SETUP.md) for limits.

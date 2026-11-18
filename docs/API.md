# Web API contract

Base URL: https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com

All routes use Authorization: Bearer <Cognito access token>. The configured authorizer validates issuer/audience and requires aws.cognito.signin.user.admin (Cognito's user authentication scope, not a project administrator role). Lambda checks token_use/access, client_id and current ownership. Never place tokens or claim codes in URLs. JSON responses use no-store.

| Method/path | Request | Success |
|---|---|---|
| GET /devices | Optional nextToken from previous response | 200 {devices:[{deviceId,gatewayId,status?,name?}],nextToken} |
| POST /devices/register | {deviceId,claimCode}; node-01/02; 64 lowercase hexadecimal characters | 201 {device,alreadyRegistered:false}; existing same owner: 200 with true |
| GET /devices/{deviceId}/state | Owned node | 200 {deviceId,sample,stale,reason,ageMs?,serverTime} |
| GET /devices/{deviceId}/history | hours=1,6,24 | 200 {deviceId,start,end,points,truncated,limit:1000} |
| POST /devices/{deviceId}/commands | {requestId,action,params}; canonical UUID requestId | 202 {cmdId,deviceId,action,issuedAt,expiresAt,status}; repeat request: 200 |
| GET /devices/{deviceId}/commands/{cmdId} | Owned node and command issued by caller | 200 command status object |

Command actions: set_mode with {mode: auto/manual}; set_output with {output: on/off} (also enters manual mode); set_settings with both {tempThresholdC:10..40,humidityThresholdPct:10..95}. Ownership and recent matching live readings are required. Client supplies no owner, gateway or MQTT topic. Request IDs deduplicate publication; broker QoS1 still requires gateway deduplication. Applied/rejected status is observed through matching live lastCmd telemetry, never optimistically inferred. Unconfirmed does not mean definitely unexecuted.

Registration example (illustrative code, not a usable secret):

```json
{"deviceId":"node-02","claimCode":"<private 64-character provisioning code>"}
```

Errors: 400 invalid input; 401 missing/invalid session; authorizer may return 403; 404 unavailable/unowned device or command; 409 registration unavailable or command conflict/stale device; 500 service failure. Registration 409 does not reveal whether a node exists, belongs to someone else or has an expired code. For an uncertain registration outcome refresh devices or retry the same details. For uncertain commands preserve requestId.

Latest state considers >30-second readings stale. History returns the newest bounded page and explicitly marks truncation; no aggregation/full pagination yet. Current ownership permits historical access across gateway changes. Error responses and ownership checks must be tested against AWS after deployment; local mocks alone are not cloud acceptance evidence.


## POST /assistant

Cognito access token required. Body: `{ "question": "Status of both nodes" }` (1–500 characters; no other fields). Retrieves only owned node-01/node-02 latest state, calls Amazon Nova Micro and returns `{ answer, model, retrievedAt, sources }`. Each source includes device ID, sanitized gateway/source, mock label, timestamp, stale reason, sensor-valid flag, numeric readings, mode/output and thresholds. No chat history or client-provided device snapshot is accepted.

401: invalid authentication; 400: invalid question; 409: assignment changed; 429: shared throttle or account allowance exhausted (account responses include `code: assistant_daily_limit`, `retryAt` as Unix seconds, and a Retry-After header); 503: retrieval, quota, or model unavailable/paused. If no public or assigned data exists, the route returns a no-data reply without invoking the model. The answer is generated and may be inaccurate; sources are server retrieved. The Lambda can update only its separate quota table; it has no device or command write permissions. See [assistant setup](ASSISTANT_SETUP.md) for regions, costs, limits and live acceptance checks.

## GET /admin/recovery

Requires a valid browser-client Cognito access token **and** an exact subject match with the server-configured AdminUserSub. Empty configuration denies everyone. This permission is independent of device ownership. No new Cognito group or client-side role is used.

Optional `nextToken` is the opaque cursor returned by the previous page; no other query parameters are accepted. Returns `{ records, nextToken, pageSize: 50, fetchedAt }`. Each row contains batchId, gatewayId, part/parts, outageStart/outageEnd, uploadedAt/processedAt, accepted, droppedCount, recordedRejections and rejectionsMayBeTruncated. Missing/invalid numeric fields are null. Raw rejection details are not returned. A capped rejection list is not an exact total. Dropped counts may repeat across parts.

One bounded DynamoDB Scan per request; page order is sorted locally, not guaranteed globally newest. The browser loads at most ten pages and labels partial results. 401 unauthenticated, 403 not administrator, 400 invalid cursor/parameters, 503 database unavailable. No writes or device control. See [deployment and acceptance](RECOVERY_SETUP.md).

## Repeatable cloud access checks

Use [the cloud access check](CLOUD_ACCESS_CHECK.md) to verify the existing owner/admin and unassigned second account against the deployed read routes, with optional assistant checks. It saves a redacted report and never submits device commands or registration requests. Local tests do not establish a live AWS pass.


### Calendar queries

Device history accepts either the existing `hours=1|6|24` preset or a calendar window with inclusive UTC milliseconds `start` and `end` (maximum 32 elapsed days). The browser converts local calendar/time inputs, including DST offsets. For calendar results, use a returned `before` with the same window to page backwards in bounded DynamoDB queries. Ownership is checked before and after the query. No particular historical retention is promised.

The administrator recovery route accepts inclusive `start` and `end` (processing time) and an optional `gateway`. The opaque `before` cursor is tied to those filters. Results are ordered descending by processing timestamp, batch ID and part. The default unfiltered log keeps its existing scan pagination. Session activity is visit-only and is not a persisted command audit log.

Calendar recovery queries use server-side filtering and complete a bounded scan before returning ordered pages. Each page may examine up to ten scan responses of 200 examined items each (fewer if DynamoDB's per-response byte limit applies); a scan that cannot complete returns an explicit limit error rather than an incorrectly ordered result. Reads consume capacity for examined rows even when filters exclude them. Scans are not snapshots; new uploads can appear after a read. No GSI or retention change is required for this small installation. If the dataset exceeds the cap, add a time-bucket GSI with a sortable timestamp/batch/part key and backfill old rows before expanding the feature. That would add storage and write costs.

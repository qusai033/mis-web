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

401: invalid authentication; 400: invalid question; 404: no supported owned nodes; 409: assignment changed; 429: route throttled; 503: retrieval/model unavailable. The answer is generated and may be inaccurate; sources are server retrieved. The Lambda has no control/write permissions. See [assistant setup](ASSISTANT_SETUP.md) for regions, costs, limits and live acceptance checks.

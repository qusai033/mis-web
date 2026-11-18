# Deploy telemetry history

This update adds GET /devices/{deviceId}/history?hours=1 (also 6 or 24), protected by the existing JWT authorizer and current device ownership. Ownership is rechecked after the query. It queries mis_telemetry, never scans it or writes to it. The dashboard offers two charts and an accessible readings table, with live/recovery provenance and gateway IDs.

## Deployment

1. Download the `codex/telemetry-history` branch ZIP from GitHub and upload it to CloudShell.
2. Run:

```bash
unzip mis-web-codex-telemetry-history.zip
cd mis-web-codex-telemetry-history
aws cloudformation deploy \
  --stack-name mis-read-api \
  --template-file backend/read-api.template.json \
  --parameter-overrides WebsiteOrigin=https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com \
  --capabilities CAPABILITY_IAM \
  --region us-east-2 \
  --no-cli-pager
```

This updates the same stack/API and adds Query permission only for mis_telemetry. No new table or historical data migration is required. Existing live/command routes remain.

3. After the stack update succeeds, mark the history PR ready and merge it into `codex/cognito-account-access`. Wait for the existing Amplify branch deployment to finish.
4. Sign in as the device owner, open the AWS dashboard and scroll to history. Choose node-01/node-02 and Last hour/6 hours/24 hours. Refresh history explicitly after new or recovered data arrives. Live readings continue to refresh independently.

## Acceptance checks

- Each node's charts show real historical readings. Hover points or expand the table to inspect measured time, values, source and gateway.
- Recovered readings use amber squares; live readings use teal circles. There may be no recovered readings for these nodes yet: the earlier node-99 recovery smoke test does not populate node-01/node-02.
- Empty ranges show no data, not simulated values. Sensor-invalid or missing measurements are not plotted. Gaps over 30 seconds are not connected.
- Each response is limited to the newest 1,000 evaluated records (or DynamoDB's page-size boundary). A partial result shows a visible warning and the returned interval, rather than implying full-day coverage. This first version has no full-history pagination or aggregation.
- A currently assigned owner can view the node's historical records, including earlier gateways. There is no ownership-start-time boundary in the current registry schema; that policy would require an explicit data-model change before transferring nodes between unrelated users.
- Times are original measurement timestamps in the viewer's local timezone. Refresh history after a recovery upload to reveal backfilled readings.
- Repeat the second-account test against `/devices/node-01/history?hours=1` and node-02: expect 404 with a valid unassigned account access token. Without a token expect 401. Do not share tokens.

### Download one page

On the current production dashboard, sign in as the assigned owner, choose a node and time range, then select **Download this page (CSV)** when readings are shown. The file contains the same rows in measurement order, with the node ID, original timestamp in ISO 8601 UTC, temperature (°C), humidity (% RH), source and gateway. Unavailable values are blank; measured zero values remain zero. Calendar pagination exports just the currently displayed page, even when older pages exist.

The download is assembled locally and makes no additional API call. Selection changes, a failed or empty history request, sign-out, and account changes clear the previous export from the dashboard. Files already downloaded remain on the device. The CSV change needs an Amplify frontend build only.

## Verification status

Before this change, user-reported live checks confirmed unauthenticated /devices = 401, unassigned account /devices = 200 with an empty list, and both node state endpoints = 404. This does not yet verify the new history endpoint in AWS. Local history authorization, bounded query, owner reassignment, rendering, stale-response and failure-path tests cover this change. Run the cloud acceptance checks after deploying.

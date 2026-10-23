# Read-only AWS dashboard

API endpoint: `https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com`.

Deploy the updated `codex/cognito-account-access` branch to the existing Amplify branch. No new build environment variable is required. Keep the same website origin used in the API stack's WebsiteOrigin parameter; switching to another Amplify branch URL requires updating that CORS parameter first.

- `#/dashboard`: signed-in, read-only AWS data for assigned devices.
- `#/demo`: original local simulator, including simulated controls and charts.
- The assistant remains a clearly labeled local demo; it does not read AWS records yet.

The API client sends the Cognito access token in the Authorization header, never the URL. It refreshes the session through Amplify before requests and does not fall back to simulated records on failure. Tokens and readings are not logged or stored by this adapter. Device reads refresh every 15 seconds while visible, with manual refresh available. Route changes cancel pending requests, and account-change events clear/remount the data view. Failed refreshes clear the previous cards so they are not left appearing current.

Cards display the stored timestamp in the browser's local timezone, gateway ID, an explicit EC2 mock label for gw-mock, and stale/missing/sensor-error states. Backend age threshold is 30 seconds. A recent record is not proof of a real hardware source or healthy sensor. Latest-state write ordering and command/history APIs remain pending.

## Acceptance

1. Open the deployed Cognito-enabled website and sign in. Click Dashboard. Expect node-01 and node-02 for the assigned account.
2. The supplied October 21 samples should show STALE READING until the mock resumes publishing. Do not alter timestamps to hide staleness.
3. Sign out and open Dashboard: no device cards, sign-in guidance. Test a second account without assignments: no devices. Never share passwords or access tokens in chat.
4. Verify original simulator controls only exist on Simulator and cannot affect physical nodes.
5. If the request fails, report the visible error and HTTP status without copying Authorization headers. Network/CORS errors require checking WebsiteOrigin against the exact browser origin. 401/403 require checking the current client/session and API authorizer. 500 requires Lambda logs.

Local checks: build/lint and 11 node tests, plus mocked DOM lifecycle checks. End-to-end authenticated API requests, deployed CORS and visual layout still require browser acceptance with the team's account.

# Cloud access check

For a release check without signing in, run `python3 tools/check_cloud_access.py --release`. That mode checks the public response, production CORS and anonymous denial on `/devices`; see the [release order and recovery steps](PUBLIC_ACCESS.md#deploy-and-verify). The account-based checks below cover different behavior.

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Run this against the existing deployed API. No stack update, website deployment, AWS CLI credentials or extra Python packages are needed. This script does not submit device commands, register nodes, switch gateways or modify infrastructure. It works with mock data while physical hardware is pending.

## Run in CloudShell

1. Open [the script on GitHub](../tools/check_cloud_access.py). Use **Download raw file** and upload `check_cloud_access.py` through CloudShell **Actions → Upload file**. This avoids depending on an old ZIP or checkout folder. If using a complete checkout instead, the script is under `tools/`.
2. In CloudShell, start it from the folder containing the uploaded file:

   ```bash
   python3 check_cloud_access.py --assistant
   ```

   This option makes three assistant requests: anonymous, unassigned account, and owner. Both signed-in requests may reach Nova and are billable. Omit `--assistant` to check only the read routes. The script spaces requests, does not retry automatically, and stops each network request after its timeout.

3. Keep your normal browser signed in to the existing owner/admin account. Open Developer Tools → **Network**, select **Fetch/XHR**, then refresh the AWS dashboard. Select the request to `7uq96w2gx0.execute-api.us-east-2.amazonaws.com/devices`. Under **Request Headers**, copy the value of `authorization` (starts with `Bearer ey...`). Paste it **only into the script's hidden owner prompt**, then press Enter. Pasting shows no characters; that is expected.
4. Open a separate private/incognito window, sign in to your existing second account with no assigned nodes, and repeat the same Network steps. Paste that token into the hidden second-account prompt. Keep the two accounts separate; do not assign/release any nodes for this test.
5. Wait for the result. The script prints PASS/FAIL lines and saves a timestamped `cloud-access-report-....json` in the current folder. That report contains statuses, boolean observations, public node IDs and a script fingerprint. It excludes tokens, account subjects, response bodies, model answers and sensor readings. Share the report or PASS/FAIL output, **not either token**.

If you cannot find the header, look under Request Headers, not Response Headers. The request must be to the AWS API, not an Amplify JavaScript file. The alternate location is Developer Tools → Application (Storage in Firefox) → Session Storage → the website origin; find the Cognito key ending in `.accessToken` for the signed-in account. Do not use `.idToken` or `.refreshToken`. No browser console code is needed.

The script is deliberately pinned to this project's API, Cognito pool/client and configured owner/admin subject. It rejects redirects rather than forwarding credentials. Local JWT decoding catches input mistakes only; AWS still performs signature/authentication checks. It requires at least two minutes remaining on the token. If the API, owner or client changes later, review those constants before using this version.

## What a pass establishes

| Check | Expected |
| --- | --- |
| Anonymous device list, each node's state/history, admin recovery | HTTP 401 |
| Owner device list | HTTP 200, exactly node-01 and node-02, no further page |
| Owner state/history | HTTP 200, matching device IDs and expected response shape |
| Second-account device list | HTTP 200, empty and no further page |
| Anonymous public readings | HTTP 200, data limited to public measurement fields |
| Second-account node state/history | HTTP 404, error-only body |
| Owner/admin recovery | HTTP 200 and a records list; zero rows is valid |
| Second-account recovery | HTTP 403, error-only body |
| Optional anonymous assistant | HTTP 401 |
| Optional second-account assistant | HTTP 200, answer with public sources only |
| Optional owner assistant | HTTP 200, nonempty answer, exactly both node source IDs, expected model label |

There are 19 checks by default, 22 with `--assistant`. Nonempty, paginated or otherwise unexpected account lists stop the run before authenticated data/assistant probes. The report marks that run incomplete. Errors such as 401 on a second-account history request, 429 throttling or 503 service failure are failures, not successful ownership denials. The report is created only after token preflight succeeds and requests run; cancelled/input-error runs do not produce a report.

The owner state observation records `stale` and `hasSample`. A missing/stale reading does **not** fail an access check: it tells us separately that live data needs attention. Empty history and an incomplete admin scan are also not evidence of full recovery. The report checks access and response shape, not every payload field, semantic model accuracy or browser CORS. It never saves an unexpected response body, even if a server bug returns another account's data.

## If something fails

- **Wrong/expired token:** sign in or refresh in the correct browser window and obtain a fresh access token. Never paste tokens into shell commands, files or chat. Hidden input must be available; the script refuses an echoed fallback.
- **Account preflight failed:** confirm the existing owner still owns both nodes and the other account has none. Do not change ownership just to make this script pass. The owner index can lag a recent assignment; rerun later after checking the dashboard.
- **Owner recovery 403:** verify the configured AdminUserSub separately. Sensor assignment does not grant administrator access.
- **429:** allow other requests to settle, then rerun. Do not repeatedly hammer the assistant.
- **Unexpected 200 on an other-owner route:** preserve the redacted report and investigate authorization before continuing the demo.
- **Network/invalid JSON/5xx:** these are inconclusive service failures. The script does not display raw exception or response text because those might contain sensitive data.

Exit codes: 0 all requested checks passed; 1 failed/incomplete checks; 2 input/cancellation/local file error. A successful default run does not include the optional assistant checks. No live AWS pass is claimed by adding this script.

## Remaining acceptance

This covers the **history** portion of cross-account testing and the **unassigned-account** assistant boundary. It does not complete the remaining checks: valid cross-account command publication denial (with independent no-command-created evidence), registration success/invalid/expired codes, assistant stale-data wording and factual accuracy, mobile/keyboard behavior, or physical control and five-minute recovery. Command-status GET is also intentionally excluded: its handler can update a cached acknowledgment. Retain these as separate pending tests.

Local verification (no AWS requests):

```bash
python3 -m unittest discover -s tools/tests -p 'test_check_cloud_access.py' -v
```

The unit tests use fake responses. They cover wrong accounts, error statuses, leaked fields in denial bodies, source/record ID mismatches, response limits, redirect refusal, credential/report redaction and exclusion of device write routes.

Implementation references: Python [getpass](https://docs.python.org/3.12/library/getpass.html) and [urllib.request](https://docs.python.org/3.12/library/urllib.request.html).

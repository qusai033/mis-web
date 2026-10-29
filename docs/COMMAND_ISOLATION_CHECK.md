# Command isolation check with the EC2 mock

The earlier 21-check cloud-access run passed according to the user's supplied output. That run checked read routes and the assistant; it did not send command requests. This separate check verifies **valid cross-account command denial** and independently reads the expected `mis_commands` keys before and after each attempt.

No deployment is needed. Download and run this standalone script; it does not depend on the earlier access-check script or require merging other documentation/tooling PRs first.

## Before running

- Both node-01 and node-02 must still belong to the configured owner and use `gw-mock`. The script refuses `gw-01` and any other gateway. Do not start a hardware cutover, reassign nodes or operate controls concurrently.
- Keep the EC2 mock running. Its latest state for both nodes must be live and less than 30 seconds old. If needed, run `sudo systemctl start mis-mock-gateway` in the **EC2 Ubuntu terminal**. Do not change gateways or enable a physical publisher just to pass this test.
- Use AWS CloudShell in the existing project account. The operator needs `sts:GetCallerIdentity` and `dynamodb:GetItem` on `mis_devices`, `mis_device_state` and `mis_commands` in us-east-2. No DynamoDB write, IoT publish, IAM-change or deployment permission is used by the script. Do not add broad permissions if a read fails; inspect the existing operator access.
- Keep the owner signed in in your normal browser and the unassigned second account signed in in a separate private/incognito window.

Unlike the read-only access script, this test **does submit valid command requests as the second account**. Expected result: the API denies them before reservation/publication. Each request asks to retain the latest observed mode, so it does not deliberately toggle an output. If authorization is broken, the mock could still receive a command and update its acknowledgment. The mock guards are point-in-time checks, not a transaction lock; concurrent assignment/hardware changes are excluded from this procedure.

## Run

1. Open [check_command_isolation.py](../tools/check_command_isolation.py), choose **Download raw file**, and upload it using CloudShell **Actions → Upload file**.
2. From the folder containing that file:

   ```bash
   python3 check_command_isolation.py --run
   ```

3. Enter your owner access token at the first hidden prompt, and the unassigned second-account access token at the second. In each browser window: Developer Tools → Network → refresh the dashboard → select the AWS API `/devices` request → Request Headers → copy `authorization`. Paste only into the hidden prompt. The `Bearer ` prefix is accepted. Do not use the ID token or share either token in chat. You need fresh tokens with more than two minutes remaining.
4. Share the printed PASS/FAIL lines or the generated `command-isolation-report-....json`. It contains statuses, test request/command IDs and guard outcomes, not tokens, subjects, raw API responses or sensor readings.

Expected final output includes:

```text
PASS node-01: HTTP 404; expected command row absent after request: True
PASS node-02: HTTP 404; expected command row absent after request: True
PASS command isolation checks.
```

The script does not ask for a password or use the LLM. Normal API/Lambda/DynamoDB request charges still apply. Running it without `--run` only prints the plan; it does not prompt for credentials or contact AWS.

## What the script checks

1. Local token claims match this pool/client, the first token is the configured owner, and the second is a different account. This decoding only catches input mistakes; AWS authenticates the tokens on subsequent requests.
2. The AWS operator is in the expected project account. Consistent table reads confirm both assignments, gateway identities, fresh live state and recognized modes.
3. The owner's authenticated list returns exactly both mock nodes. The second account returns an empty, unpaginated list. Anything else stops the test before any POST.
4. For each node, the owner sends an empty command body, which must return HTTP 400 without executing a command. This is a route/validator probe: a missing route returning 404 cannot masquerade as successful cross-account denial.
5. The script rechecks mock ownership and freshness, generates a new request UUID, derives the command UUID using the backend's current contract, and checks that the key is absent. It never reuses or deletes an existing row.
6. The second account sends a valid `set_mode` request for the observed current mode. The response must be exactly an HTTP 404 error-only object. A consistent read must find no expected command row afterward, and the registry assignment must remain unchanged.

The script stops on the first failure and does not retry command requests. It still attempts the after-read following an unexpected HTTP status or timeout. An ambiguous response, read error or assignment change is never a pass. Each new manual run uses new IDs; investigate a failed run before starting another, because an unexpectedly accepted earlier request might already have reached the mock.

## Interpreting failures

| Reason | Next action |
| --- | --- |
| `wrong_owner_token`, `second_account_must_differ`, or token errors | Obtain fresh access tokens from the correct two browser sessions. |
| `mock_gateway_required`, `registry_owner_mismatch` | Stop. Review the intended current assignment; do not automatically rewrite it. |
| `fresh_mock_state_required` / `live_mock_state_required` | Check the EC2 mock service and latest dashboard data. |
| Owner/second list preflight failure | Check HTTP access and assignments. A recently changed ownership index may need time to settle; do not release a node to force a pass. |
| `owner_validation_probe_failed` | The owner command route did not return the expected validation response. Investigate the route/deployment or expired session before attempting cross-account commands. |
| `command_denial_or_absence_check_failed` | Preserve the report. Unexpected success or a matching command row requires investigation; do not continue to the second node or clean up evidence. |
| `cloud_read_or_response_error` | The test could not establish the result. Check operator read access, table presence and connectivity. Raw errors are deliberately not printed. |

Exit 0 means both requested checks passed; exit 1 means failure/incomplete cloud checks; exit 2 means an input or local setup/reporting problem. No file is created if input is cancelled before the run starts. If interrupted during a request, its outcome is unknown and no automatic retry/cleanup occurs.

## Scope and evidence

A passing report establishes HTTP denial and the absence of the expected command keys at the times read, for these two attempts and this command-ID contract. The reviewed backend reserves commands before MQTT publication, so this is useful independent evidence alongside the API status. It is **not a packet capture, proof about arbitrary future code, or physical output verification**. No successful owner command is submitted by this script. Registration success/expiry and physical routing/recovery remain separate acceptance tasks.

The 13 local unit tests use fake AWS/API objects. One also exercises the actual backend parser and reservation path with stubs to verify valid request shape and command-ID agreement. Local tests do not establish a live AWS pass.

```bash
python3 -m unittest discover -s tools/tests -p 'test_command_isolation.py' -v
```

References: [DynamoDB GetItem consistency](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_GetItem.html) and [Cognito access-token claims](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-access-token.html).

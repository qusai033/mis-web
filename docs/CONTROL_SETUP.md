# Authenticated dashboard control

Deploy the backend first, then deploy the frontend from this branch. This updates the existing `mis-read-api` CloudFormation stack and preserves its API endpoint. It uses the existing DynamoDB tables; it does not create or replace device data.

## 1. Prepare CloudShell

Download this branch's ZIP from GitHub while signed in, upload it through CloudShell Actions → Upload file, then:

```bash
unzip mis-web-codex-authenticated-device-control.zip
cd mis-web-codex-authenticated-device-control
```

Retrieve the current website origin so CORS remains aligned with the deployed website:

```bash
MIS_WEBSITE_ORIGIN=$(aws cloudformation describe-stacks \
  --stack-name mis-read-api --region us-east-2 \
  --query 'Stacks[0].Parameters[?ParameterKey==`WebsiteOrigin`].ParameterValue | [0]' \
  --output text --no-cli-pager)
echo "$MIS_WEBSITE_ORIGIN"
```

Expected: `https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com`. If blank or `None`, stop and inspect the stack parameters.

## 2. Update the API

```bash
aws cloudformation validate-template \
  --template-body file://backend/read-api.template.json \
  --region us-east-2 --no-cli-pager

aws cloudformation deploy \
  --stack-name mis-read-api \
  --template-file backend/read-api.template.json \
  --parameter-overrides "WebsiteOrigin=$MIS_WEBSITE_ORIGIN" \
  --capabilities CAPABILITY_IAM \
  --region us-east-2 --no-cli-pager
```

Wait for successful completion. The update adds JWT-protected POST command and GET command-status routes, command-table permissions, and permission to publish only the command topics for node-01/node-02 on gw-mock/gw-01. It does not grant device-state writes. The existing API URL is `https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com`.

## 3. Deploy the website

Merge the authenticated-device-control pull request into `codex/cognito-account-access` after the backend update succeeds. If the PR is a draft, mark it ready first. Let Amplify finish deploying that existing branch, then refresh the existing website. Keep the existing Cognito and API environment variables. A separate Amplify branch has a different origin and requires a corresponding CORS change.

## 4. Test with the EC2 mock

In the EC2 Ubuntu terminal:

```bash
sudo systemctl enable --now mis-mock-gateway
sudo journalctl -u mis-mock-gateway -n 20 --no-pager
```

1. Sign in to the website. Confirm both nodes show recent readings.
2. On node-01, choose Output on. Wait for “Applied — confirmed by the node” and the next reported output to show on. Output commands also enter manual mode. Node-02 should remain unchanged.
3. Choose Output off and wait for confirmation; then choose Auto to restore automatic operation.
4. Set both thresholds together and save. Wait for confirmation; verify the subsequent reported settings.
5. Sign out: the dashboard must no longer offer authenticated device control. A second account without assigned devices must see no controllable devices (this cloud test is still pending).
6. To test stale handling, stop the mock temporarily with `sudo systemctl stop mis-mock-gateway`, wait at least 30 seconds and refresh. Controls should be disabled. Restart it with `sudo systemctl start mis-mock-gateway` afterward.

Commands target the registry's gateway: currently `gw-mock`. They do not operate the teammate's hardware until the hardware is provisioned and assignments are intentionally changed.

## Delivery semantics and limits

- The API validates ownership, action parameters and recent live telemetry before reserving a command. A transaction checks ownership/gateway again when reserving it. Requests cannot select an arbitrary MQTT topic.
- Each request ID maps to one command ID. Retrying the same request returns its existing result without publishing it again. MQTT QoS 1 can still redeliver; gateway command-ID deduplication remains required.
- Published means sent to the broker, not executed. Applied/rejected requires matching `state.lastCmd` in live telemetry from the assigned gateway. The UI never optimistically changes reported output.
- A timeout may leave delivery unknown. Use the same-request retry shown in the dashboard. After expiry, “unconfirmed” means execution was not confirmed, not that it definitely did not happen.
- Commands expire after 60 seconds. One command is tracked per node in the current browser session; route changes preserve tracking, but full reloads do not. Inspect reported state after a reload before issuing another command.
- A crash between reservation and publication can leave an unconfirmed command. There is no atomic DynamoDB/MQTT transaction, automatic resend, or exactly-once guarantee.
- The acknowledgment is read from the latest telemetry and then cached in the command record. Concurrent commands from other tabs can replace an acknowledgment before it is observed. Avoid concurrent operators during the demo.
- Live AWS command execution and second-account isolation still need the above end-to-end tests. Local automated tests use mocked AWS services.

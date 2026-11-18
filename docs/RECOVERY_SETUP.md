# Administrator recovery log

The System page (`#/admin`) now reads actual processed recovery parts from `mis_recovery_log`. One row is one upload part, not one node or a complete recovery batch. It shows batch/part, gateway, outage interval, accepted records, recorded rejections, reported dropped count and processing time. `gw-mock` is labeled EC2 mock.

## Access model

A separate read-only Lambda requires a Cognito access token for the configured browser client and an exact `sub` match against the CloudFormation **AdminUserSub** parameter. Email addresses, browser UI state and client-supplied roles do not grant access. The default is blank: all signed-in users are denied until an administrator is explicitly configured. The existing `aws.cognito.signin.user.admin` token scope is not itself an administrator grant; the server-side subject check is required.

This is a single-administrator project feature, not a general organization role system. The administrator can view all recovery log rows, including test batches; ordinary device owners cannot. No Cognito user or group is changed. The role can only Scan `mis_recovery_log` and write its own logs, with no IoT or database write permissions.

## Deploy backend first

Download the GitHub ZIP for branch `feature/recovery-dashboard` and upload it to AWS CloudShell, then run:

```bash
unzip mis-web-feature-recovery-dashboard.zip
cd mis-web-feature-recovery-dashboard
python3 backend/build_template.py
aws cloudformation deploy \
  --stack-name mis-read-api \
  --template-file backend/read-api.template.json \
  --parameter-overrides \
    WebsiteOrigin=https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com \
    AdminUserSub=21fb9560-6001-70b6-4536-451e92c3d25e \
  --capabilities CAPABILITY_IAM \
  --region us-east-2 \
  --no-cli-pager
```

The subject above is the previously verified q1x@arizona.edu Cognito account. This explicitly enables administrator recovery access for that account. The command updates the existing API stack, adding a read-only Lambda, role, log group, protected route and integration. It does not change device assignments or ingest rules. Use the existing stack; do not deploy a duplicate API.

After success, mark the draft PR ready and merge into the currently hosted branch; wait for Amplify. Sign in with that existing account, open **System**, and scroll to **Recovery uploads**. Use Refresh logs and Load more. Do not recreate the Cognito account: a replacement would have a different subject.

The generated template is compact JSON when necessary to stay within the 51,200-byte inline deployment limit; edit Python sources and regenerate it rather than editing the embedded code. Existing assistant and device API resources remain in the template.

To disable recovery administration, redeploy the same template and WebsiteOrigin with `AdminUserSub=` (empty value). This changes the Lambda allowlist after the update propagates, without changing node ownership or other routes. Requests already in flight may complete. A newly configured administrator will require their verified Cognito subject, not their email.

## Live acceptance

1. Without a token, GET `/admin/recovery` returns 401. The page asks for sign-in and shows no records.
2. An ordinary signed-in account returns 403 and sees Administrator access required, even if it owns devices. The dashboard remains available to that account.
3. The configured administrator sees real records; compare one batch with CloudShell:

   ```bash
   aws dynamodb query \
     --table-name mis_recovery_log \
     --key-condition-expression 'batchId = :batch' \
     --expression-attribute-values '{":batch":{"S":"REPLACE_WITH_DISPLAYED_BATCH_ID"}}' \
     --consistent-read --region us-east-2 --no-cli-pager
   ```

4. Check accepted, part/parts, dropped count and timestamps. Empty smoke-test parts with accepted=0 must remain zero; they are not failed ingestion or invented sensor samples.
5. If more than 50 records exist, Load more follows the cursor, deduplicates matching batch/part rows and sorts loaded results by processedAt. Stop after ten pages (at most 500 evaluated records); the page explicitly labels partial results. If fewer records exist, test pagination locally rather than inserting fake production logs.
6. Sign out or change account during a pending load: old rows clear and the late response must not appear. Route navigation aborts/disposes the view.
7. During your next planned outage/reconnect test, refresh and locate the actual new batch. Compare BOTH nodes' historical recovery readings and current live state separately. Do not claim a complete recovery from the log alone.
8. Check 360px/mobile, tablet and desktop: wide table scrolls inside its container; keyboard buttons and status feedback are usable. Real browser visual acceptance is still pending.

## Honest interpretation of the log

- The ingest function stores at most 50 rejection details. The UI shows `50+` when that cap is reached; exact total rejection counts beyond the cap cannot be recovered from these rows.
- The gateway can repeat the same dropped count on every part. It is shown per row and never summed into a batch total.
- A processed part means that part reached ingestion; it does not prove all expected parts arrived, that nothing was lost, or that live latest state remained unaffected.
- Historical smoke tests remain visible. A gw-mock row is simulated gateway evidence, not physical hardware evidence.
- The existing table has no chronological index. One request does a bounded Scan of up to 50 records (also subject to DynamoDB's 1 MB response limit), with no automatic scan loop. Scan order is not chronological: sorting loaded rows does not make a partial result the globally newest records. Even a consistent-read scan is not a point-in-time snapshot across pages.
- Refresh starts over and clears old rows; reads incur DynamoDB/API/Lambda charges. The route has a best-effort burst 2 / rate 1 request per second throttle. This is suitable for the small class project; larger datasets need a queryable time index and explicit retention policy.
- No personal ownership metadata, raw rejected-record payloads, passwords, claim codes or tokens are returned or logged by this handler. Errors are generic and clear the displayed table.

## Verification

```bash
python3 -m unittest discover -s backend/tests -v
npm test
npm run lint
npm run build
```

`tests/recovery-dom.mjs` additionally uses jsdom (install separately or set JSDOM_PATH). Tests cover pre-read authorization, fail-closed configuration, cursor validation, fixed-size reads, redaction/projection, capped counts, pagination, escaping and stale-request cancellation. These tests stub AWS and do not replace live deployment/access checks.

References: [DynamoDB Scan](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html), [Scan API](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Scan.html).

## Review outage batches in the administrator view

The dashboard groups the loaded records by gateway and batch ID. Expand a batch to inspect each processed part, including reported dropped counts and possibly capped rejection counts. Duplicate rows are only counted once; conflicting versions and inconsistent metadata leave batch completeness unknown. Accepted totals describe only the observed parts.

“Not seen in loaded results” can mean the part is outside a processing-date filter, on a page you have not loaded, still arriving, or absent from the log. A finished scan or all declared parts observed does not, by itself, prove a physical outage/recovery test passed.

## Recovery from the October 28 stage rollback failure

The original assistant deployment attempted to set POST /assistant throttling before its route existed. Stage also failed during rollback when removing the nonexistent setting. The generator now explicitly makes Stage depend on AssistantRoute and RecoveryRoute. Local schema validation alone did not detect this ordering bug; a regression test now checks dependencies for every route-specific setting.

For the confirmed UPDATE_ROLLBACK_FAILED event naming only Stage, resume rollback while skipping only that resource:

```bash
aws cloudformation continue-update-rollback --stack-name mis-read-api --resources-to-skip Stage --region us-east-2 --no-cli-pager
aws cloudformation describe-stacks --stack-name mis-read-api --region us-east-2 --query 'Stacks[0].StackStatus' --output text --no-cli-pager
```

If the status is still in progress, check it again later. Do not redeploy until UPDATE_ROLLBACK_COMPLETE. Skipping a resource is not proof of consistency: compare the current stage configuration with the rolled-back stack template and reconcile differences before retrying the fixed deployment.

```bash
aws apigatewayv2 get-stage --api-id 7uq96w2gx0 --stage-name '$default' --region us-east-2 --query '{AutoDeploy:AutoDeploy,DefaultRouteSettings:DefaultRouteSettings,RouteSettings:RouteSettings}' --output json --no-cli-pager
aws cloudformation get-template --stack-name mis-read-api --template-stage Original --region us-east-2 --output json --no-cli-pager > rollback-template.json
python3 - <<'PYCODE'
import json
with open('rollback-template.json') as f:
    body = json.load(f)['TemplateBody']
if isinstance(body, str):
    body = json.loads(body)
print(json.dumps(body['Resources']['Stage']['Properties'], indent=2))
PYCODE
```

Use these read-only results to choose any reconciliation; do not reset the entire stage, delete the API, or skip unrelated resources. Download the updated feature branch before retrying deployment. A merged frontend does not establish that the assistant backend deployment succeeded.

[AWS continue-update-rollback guidance](https://docs.aws.amazon.com/cli/latest/reference/cloudformation/continue-update-rollback.html)

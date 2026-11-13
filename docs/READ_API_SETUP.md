# Deploy the read-only API (Ohio)

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

This stack adds API Gateway HTTP API, two JWT-protected GET routes, Lambda, a read-only IAM role, a 14-day log group and API Gateway invoke permission. It uses existing tables and Cognito. It does not create/change device ownership, telemetry ingestion, commands, hardware or the hosted website.

## CloudShell

Download ZIP from branch `codex/read-device-api`, upload to CloudShell, unzip and enter its repository folder. Use the actual origin of the Cognito-enabled website (scheme and hostname only, no path or trailing slash).

```bash
python3 backend/build_template.py
aws cloudformation validate-template --template-body file://backend/read-api.template.json --region us-east-2 --no-cli-pager
```

Set the origin, replacing the example if your deployed URL differs:

```bash
WEBSITE_ORIGIN='https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com'
aws cloudformation deploy \
  --stack-name mis-read-api \
  --template-file backend/read-api.template.json \
  --parameter-overrides WebsiteOrigin="$WEBSITE_ORIGIN" \
  --capabilities CAPABILITY_IAM \
  --region us-east-2 \
  --no-fail-on-empty-changeset
```

The deployer needs CloudFormation and permission to create the listed IAM/API Gateway/Lambda/Logs resources and pass the Lambda role. A permission error should be reviewed; do not grant broad administrator permissions blindly. On a deployment failure inspect stack events, not just the final generic failure message:

```bash
aws cloudformation describe-stack-events --stack-name mis-read-api --region us-east-2 --query 'StackEvents[?ResourceStatus==`CREATE_FAILED` || ResourceStatus==`UPDATE_FAILED`].[LogicalResourceId,ResourceStatusReason]' --output table --no-cli-pager
```

After deployment:

```bash
aws cloudformation describe-stacks --stack-name mis-read-api --region us-east-2 --query 'Stacks[0].Outputs' --output json --no-cli-pager
```

Share only the ApiUrl output; do not share access tokens. The next frontend update needs this URL to add the authenticated data view. Until then the website continues to show its labeled demo.

## API contract

Send the Cognito **access token** in `Authorization: Bearer …`. API Gateway validates signature, issuer, expiration and audience/client. Both routes require the scope `aws.cognito.signin.user.admin`, supplied by Cognito SRP sign-in. This scope is not a project administrator role. Lambda additionally checks token_use=access and the configured client ID, then checks ownership from the JWT sub. It never accepts a user ID supplied in the query as authorization. CORS only allows the configured website origin; CORS is not authorization.

- `GET /devices`: `{devices:[{deviceId,gatewayId,status?,name?}],nextToken:null|string}`. Query the next page with a URL-encoded nextToken if provided. At most 100 index candidates per page; ownership is rechecked against current base-table items because the index can lag reassignment. A page can be empty and still have a next token.
- `GET /devices/node-01/state`: `{deviceId,sample,stale,reason,ageMs?,serverTime}`. Sample preserves stored ts/readings/state/source/gatewayId and selected telemetry fields. Missing sample returns sample=null, stale=true, reason=no_reading. A reading older than 30 seconds is stale. Gateway mismatch, non-live source or invalid timestamp also mark stale. Freshness does not certify sensor health; the client must handle sensorValid=false/null readings separately.
- Missing/invalid auth: 401 (or API Gateway 403 on missing scopes). Nonowned/missing device: identical 404. Database failure: generic 500 without token/error detail leakage.

## Acceptance and limits

Unit tests: `python3 -m unittest discover -s backend/tests -v`. Tests cover ownership, reassignment, stale GSI data, pagination isolation, token type/client guards, freshness and read-only template actions. These are mocked unit tests, not proof of a deployed AWS authorizer or IAM configuration.

After frontend integration test unauthenticated, expired-token and second-account access, both owned nodes, stale labels and resumed fresh mock readings. Do not paste bearer tokens into chat. No unauthenticated Lambda function URL is created. Lambda is not a general JWT verifier; only trusted API Gateway authorizer context may reach it (AWS IAM operators retain their normal ability to invoke Lambda).

The supplied samples were last measured October 21, 2026 at 23:26:54 UTC (4:26:54 PM Arizona). Check the EC2 mock process/service and logs; do not change timestamps to make old data look fresh. Leave existing ingestion unchanged for now. Protecting latest-state writes against delayed MQTT messages is a separate pending change.

References: https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html

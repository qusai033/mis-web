# Protect latest live state from out-of-order telemetry

The existing mis_live rule directly writes both history and latest state. This change keeps its history action, SQL and error action unchanged and replaces only the latest-state action with a Lambda. The Lambda conditionally puts the entire incoming live item when no item exists or stored ts < incoming ts. Equal timestamps and older timestamps are successful no-ops. The check occurs in the write itself, not in a prior read, so concurrent invocations cannot reverse timestamp order.

## 1. Deploy the writer without changing the IoT rule

Download the codex/ordered-live-state branch ZIP from GitHub, upload through CloudShell Actions, then:

```bash
unzip mis-web-codex-ordered-live-state.zip
cd mis-web-codex-ordered-live-state
aws cloudformation deploy \
  --stack-name mis-live-state \
  --template-file backend/live_state/template.json \
  --capabilities CAPABILITY_IAM \
  --region us-east-2 \
  --no-cli-pager
```

This is a NEW stack, separate from mis-read-api. It creates the function, least-privilege role (PutItem only on mis_device_state), 14-day logs, 14-day encrypted SQS failure queue, asynchronous retry configuration, and an invocation permission restricted to mis_live in this account. It neither creates/adopts the existing rule nor edits data tables. No frontend deploy is needed.

## 2. Verify the conditional writer before switching traffic

CloudShell includes boto3; run:

```bash
python3 backend/live_state/smoke_test.py
```

Expected PASS first, older, duplicate, newer. This invokes the Lambda directly and verifies actual DynamoDB state after each invocation. It uses only unassigned node-98 and refuses to run if that ID already has registry, state or historical records. It leaves one marked test item for inspection and does not touch node-01/node-02. This tests the writer, not the IoT routing path. If it fails, stop; the existing rule is still unchanged.

## 3. Prepare a backup and review the replacement

```bash
python3 backend/live_state/switch_rule.py
cat mis-live.after.json
```

Expected: the unchanged mis_telemetry DynamoDB action plus the new Lambda action. mis-live.before.json is the rollback payload. Keep it. The script refuses unexpected SQL/actions or existing backup files. No rule changes until --apply.

## 4. Switch traffic

In the EC2 terminal, pause the mock:

```bash
sudo systemctl stop mis-mock-gateway
```

Allow outstanding publishes to finish (about 10 seconds), then in CloudShell:

```bash
python3 backend/live_state/switch_rule.py --apply
```

The script rechecks the deployed stack and current rule against the saved configuration, applies only the prepared replacement, and reads it back to verify. Stop if it reports a mismatch. There is no cross-service cutover transaction; pausing the publisher reduces overlap with in-flight old direct writes. The guarantee applies once the old action is no longer writing. Any other publishers for these nodes must also be paused during cutover.

Then restart the mock in EC2:

```bash
sudo systemctl start mis-mock-gateway
sudo systemctl is-active mis-mock-gateway
```

## 5. Verify the real IoT path

Confirm fresh dashboard readings and commands still work and history continues to fill. In CloudShell:

```bash
MIS_STATE_LOG_GROUP=$(aws cloudformation describe-stacks \
  --stack-name mis-live-state --region us-east-2 \
  --query 'Stacks[0].Outputs[?OutputKey==`LogGroup`].OutputValue | [0]' \
  --output text --no-cli-pager)
aws logs tail "$MIS_STATE_LOG_GROUP" --since 5m --region us-east-2 --no-cli-pager
```

Expected: node-01/node-02 with status updated. ignored_not_newer is expected for duplicate/older deliveries. Compare increasing latest-state timestamps and check source remains live. A later end-to-end MQTT test should publish deliberate out-of-order readings on an isolated test node; direct Lambda tests do not prove the whole MQTT path.

The existing IoT error action catches failures to deliver the rule action, not all later Lambda execution failures. The new function logs execution errors and routes exhausted asynchronous failures to its SQS queue. Inspect the queue if updates stop:

```bash
MIS_STATE_FAILURE_QUEUE=$(aws cloudformation describe-stacks \
  --stack-name mis-live-state --region us-east-2 \
  --query 'Stacks[0].Outputs[?OutputKey==`FailureQueueUrl`].OutputValue | [0]' \
  --output text --no-cli-pager)
aws sqs get-queue-attributes --queue-url "$MIS_STATE_FAILURE_QUEUE" \
  --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible \
  --region us-east-2 --no-cli-pager
```

No notification alarm is configured in this change.

## Rollback

Pause the EC2 mock. Review the saved backup, then in the same CloudShell directory:

```bash
aws iot replace-topic-rule --rule-name mis_live \
  --topic-rule-payload file://mis-live.before.json \
  --region us-east-2 --no-cli-pager
```

Restart the mock. This restores the original direct write behavior (and its out-of-order limitation). Keep the Lambda stack during investigation: already queued invocations may still execute. Do not delete the stack while the rule still references it. Do not use an old rollback file to overwrite later intentional rule changes.

## Boundaries

- Monotonicity is based on measurement ts per device, not ingestion time or sequence number. Devices must have usable synchronized clocks. Gateway changes do not reset the stored timestamp.
- Latest-state input must be v1 live telemetry with integer millisecond ts within the previous 24 hours and at most 60 seconds into the future, and readings/state objects. Invalid envelopes fail and ultimately reach the failure queue. Sensor-invalid states may still be stored so the UI can report the error.
- Existing corrupt or far-future state timestamps are not silently repaired. They require inspection. Equal-timestamp payloads do not overwrite state, even if their contents differ.
- This function does not add registry/gateway authorization. Existing IoT certificate/topic policy, rule topic checks and API ownership checks remain necessary. Topic-level publishing permissions must prevent impersonating another node/gateway.
- History remains an independent write; history and latest state are not atomic. Existing history keys can still be overwritten by a repeated deviceId/ts payload. Recovery behavior is unchanged.
- Local tests cover write conditions, arrival-order permutations in a model, invalid data, propagated infrastructure failures, rule preservation and IAM scope. Cloud tests must be run by the operator; no AWS changes were made while preparing this code.

References: https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_PutItem.html and https://docs.aws.amazon.com/lambda/latest/dg/services-iot.html

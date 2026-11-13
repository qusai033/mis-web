# Five-minute node freshness monitoring

Updates the existing mis-monitoring stack and reuses its confirmed SNS topic/email. Adds a read-only Lambda scheduled once a minute, two node freshness alarms, a checker heartbeat alarm and a checker error alarm. No website redeploy, device command, telemetry write or IoT-rule change is required.

## Deploy

Download the codex/node-freshness branch ZIP from GitHub and upload it into CloudShell:

```bash
unzip mis-web-codex-node-freshness.zip
cd mis-web-codex-node-freshness
python3 backend/monitoring/deploy.py --deploy --reuse-email
```

The script discovers existing AWS resource names and reads AlertEmail from mis-monitoring. It keeps the same SNS topic/subscription logical IDs and email. No new subscription confirmation should be required when that subscription remains unchanged. CAPABILITY_IAM acknowledges the new checker role, which has only GetItem on the two nodes in mis_devices/mis_device_state, PutMetricData restricted to MIS/Freshness, and its own log writes.

## Logic and timing

- Fixed monitored IDs: node-01 and node-02. Synthetic node-98/node-99 are excluded.
- Each minute, read the current registry gateway and latest state using consistent reads.
- A live measurement older than 300 seconds is stale; exactly 300 seconds is not yet stale. Missing state, missing registry gateway, wrong gateway, non-live source or invalid/far-future timestamp also mark that node unhealthy immediately on the next check.
- Source must be live. Recovered history cannot clear an alert. Sensor-invalid telemetry can still be fresh; this detects freshness, not sensor validity.
- Each node emits NodeStale=0/1. A one-period Maximum >=1 raises its alarm; new fresh readings produce 0 and the normal OK transition sends recovery notification. State transitions notify, rather than every minute. You may get initial OK notifications after creation.
- Alerts arrive after the age threshold plus the next scheduled check, CloudWatch evaluation and email delivery. Five minutes is the age threshold, not an exact delivery deadline. Recovery also takes a check/evaluation cycle, and Maximum may hold ALARM until a minute without stale observations.
- A 90-second outage normally stays below the threshold when it starts with fresh readings and reconnects successfully.
- CheckSucceeded=1 is emitted only after both nodes are read successfully, together with the node metrics. Read errors propagate; failed metric publication also raises. No false successful heartbeat is emitted for a failed check.
- FreshnessCheckMissing treats missing heartbeat data as breaching for three evaluation periods. CloudWatch can look back for older datapoints, so this is not an exact three-minute deadline. During missing checks, node status is unknown: node alarms treat missing data as missing, not healthy. Initial deployment can briefly trigger the heartbeat alarm before metrics begin.
- Scheduler/async event age and retry counts are bounded to avoid accumulating stale scheduled work. Every invocation evaluates current wall-clock state, not the timestamp in a delayed schedule event.
- No source-level message can change the monitored IDs or threshold. No automatic actuator commands/restarts are performed.

## Verify normal operation first

Allow several minutes, then in CloudShell:

```bash
aws cloudwatch describe-alarms \
  --alarm-names mis-monitoring-Node01Stale mis-monitoring-Node02Stale mis-monitoring-FreshnessCheckMissing mis-monitoring-FreshnessErrors \
  --region us-east-2 \
  --query 'MetricAlarms[].{Alarm:AlarmName,State:StateValue,Reason:StateReason}' \
  --output table --no-cli-pager

MIS_FRESH_LOG_GROUP=$(aws cloudformation describe-stacks \
  --stack-name mis-monitoring --region us-east-2 \
  --query 'Stacks[0].Outputs[?OutputKey==`FreshnessLogGroup`].OutputValue | [0]' \
  --output text --no-cli-pager)
aws logs tail "$MIS_FRESH_LOG_GROUP" --since 5m --region us-east-2 --no-cli-pager
```

With the mock running, expect the two nodes to report reason fresh and small ageSeconds, and all four new alarms to settle to OK. An OK state alone is not proof of execution: check the logs too.

## Optional real outage/recovery acceptance test

After normal operation is verified, in the EC2 Ubuntu terminal stop only the mock:

```bash
sudo systemctl stop mis-mock-gateway
```

Keep the terminal open. Wait until the latest readings are more than five minutes old and allow additional time for evaluation/email. Expect ALARM emails for Node01Stale and Node02Stale, not FreshnessCheckMissing. The checker should still be running and logging old_reading. Stopping the process generates no buffered readings during this test; this is different from the in-process 90-second network simulation.

Restart the mock whether or not an email arrives:

```bash
sudo systemctl start mis-mock-gateway
sudo systemctl is-active mis-mock-gateway
```

Wait for live readings, fresh logs and OK recovery emails. If no alarm arrives after roughly 8–10 minutes, restore the mock and inspect logs/alarm history instead of leaving it off. Do not lower production thresholds, alter live state rows or disable the schedule to test this path.

## Limits and operations

This detects old live state, not the exact cause of an outage. Synchronized device clocks are required; up to 60 seconds of future skew is tolerated. A fresh timestamp alone does not prove the sensor is physically functioning. Alerts continue for either fixed node even if it is intentionally retired; update the monitored IDs and alarms together when the project changes.

Planned outages longer than five minutes will alert. Use a documented maintenance window and restore alarm actions afterward if muting is needed; this release has no automatic maintenance mode. Keep the earlier error alarms and notification test. Standard Lambda, DynamoDB reads, custom metric, alarm and SNS charges may apply.

Local unit tests and CloudFormation validation cover this change; cloud deployment and real outage acceptance remain operator steps. No cloud resources were changed during code preparation.

References:
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html
- https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-scheduled-rule-pattern.html

# Cloud monitoring and email notifications

This adds a separate mis-monitoring CloudFormation stack. It does not edit the IoT rules, Lambda code, database tables, EC2 service, website or existing stacks. Its only alarm actions are SNS notifications; there are no automatic restarts, deletions or device commands.

## Coverage

Fifteen standard-resolution alarms:

- Errors and Throttles for the state writer, recovery ingest and dashboard API Lambdas (6).
- DestinationDeliveryFailures and AsyncEventsDropped for the state writer (2).
- ApproximateNumberOfMessagesVisible on the state-writer failure queue (1).
- HTTP API 5xx responses, including caught errors returned as HTTP 500 (1).
- A dedicated NotificationTest alarm on an unused custom metric (1).
- Stale readings for node-01/node-02, missing freshness checks, and freshness Lambda errors (4). See FRESHNESS_SETUP.md for timing and testing.

Failure counters trigger for at least one event in one 60-second period. Freshness alarm settings are described in FRESHNESS_SETUP.md. The queue uses Maximum; counters use Sum. For failure counters, missing data is not breaching, since no requests/recovery uploads can be normal. The checker heartbeat instead treats missing data as breaching. Alarm and recovery transitions notify the topic, not every individual event. CloudWatch/SNS delivery is not instantaneous. Standard AWS alarm/SNS charges may apply.

The freshness extension now detects old or missing live state for nodes 01/02, but does not diagnose whether the cause is the sensor, gateway, network or cloud ingestion. An empty queue does not prove success; queue metrics are approximate, and delivery failures have their own alarm. Inspect alarms, logs and latest timestamps together. Queue notifications cover only the state-writer destination, not a recovery destination that has not been configured.

## Deploy in CloudShell

Download the codex/cloud-monitoring branch ZIP from GitHub, upload it through CloudShell Actions, then:

```bash
unzip mis-web-codex-cloud-monitoring.zip
cd mis-web-codex-cloud-monitoring
python3 backend/monitoring/deploy.py
```

The first command discovers the actual function names, API ID and queue from mis-live-state and mis-read-api and verifies mis-recovery-ingest exists and is active. It is read-only. It fails if the expected existing resources are not ready.

Then (for an existing confirmed subscription use `--deploy --reuse-email`):

```bash
python3 backend/monitoring/deploy.py --deploy
```

Enter an email address you control when prompted. This explicitly creates/updates mis-monitoring and requests an SNS email subscription for that address. Check the AWS subscription email and click Confirm subscription. The address is supplied locally and stored in the AWS stack, not in the repository. Re-running with a different address changes the subscription and requires confirming the new address.

No frontend deployment or producer downtime is needed. Merge the monitoring PR to retain the infrastructure source in the project repository.

## Verify subscription and alarm setup

```bash
MIS_ALERT_TOPIC=$(aws cloudformation describe-stacks \
  --stack-name mis-monitoring --region us-east-2 \
  --query 'Stacks[0].Outputs[?OutputKey==`AlertsTopicArn`].OutputValue | [0]' \
  --output text --no-cli-pager)
aws sns list-subscriptions-by-topic --topic-arn "$MIS_ALERT_TOPIC" \
  --region us-east-2 \
  --query 'Subscriptions[].{Protocol:Protocol,SubscriptionArn:SubscriptionArn}' \
  --output table --no-cli-pager
aws cloudwatch describe-alarms --alarm-name-prefix mis-monitoring- \
  --region us-east-2 \
  --query 'MetricAlarms[].{Alarm:AlarmName,State:StateValue,Actions:ActionsEnabled}' \
  --output table --no-cli-pager
```

The subscription must show an ARN rather than PendingConfirmation. New alarms can initially show INSUFFICIENT_DATA; allow several minutes. Missing data eventually becomes OK by design, which does not by itself prove the metric dimensions are receiving data. Investigate any production ALARM rather than forcing it to OK.

## Test the notification path without interrupting telemetry

After confirming the subscription, run ONLY against the dedicated test alarm:

```bash
aws cloudwatch set-alarm-state \
  --alarm-name mis-monitoring-NotificationTest \
  --state-value OK --state-reason 'Prepare notification test' \
  --region us-east-2 --no-cli-pager
aws cloudwatch set-alarm-state \
  --alarm-name mis-monitoring-NotificationTest \
  --state-value ALARM --state-reason 'Intentional MIS notification-path test; no production failure' \
  --region us-east-2 --no-cli-pager
```

Confirm receipt of an ALARM email naming NotificationTest. CloudWatch resumes normal evaluation and may reset the alarm automatically; if it remains ALARM, reset only this test alarm to OK with the first command. You may receive OK emails as well. This verifies the alarm-to-SNS-to-email path; it does not induce or prove detection of a real Lambda error or failed-queue event. Do not publish invalid telemetry or purge the failure queue to test notifications.

If no email arrives, inspect the subscription confirmation, spam folder and alarm history:

```bash
aws cloudwatch describe-alarm-history \
  --alarm-name mis-monitoring-NotificationTest --history-item-type Action \
  --region us-east-2 --max-records 10 --no-cli-pager
```

## Responding to production alerts

- Lambda Errors: inspect the named function's logs around the alarm time; preserve failed payloads.
- Throttles: inspect concurrency/traffic before changing limits or retrying commands.
- API 5xx: inspect dashboard API logs; auth 401/403/404 responses are not this alarm's target.
- Failure queue: inspect messages and diagnose before controlled replay. Do not purge to clear an alarm. Visible depth can temporarily drop when messages are being inspected.
- DestinationDeliveryFailures/AsyncEventsDropped: inspect the destination permissions, queue availability and asynchronous configuration; not every lost record is guaranteed to be in the queue.

The original recovery Lambda can return accepted/rejected counts without raising an exception. Rejected recovery records therefore require recovery-log inspection; a Lambda Errors alarm alone will not detect them.

## Status and removal

Local template tests and validation are run before publishing. Live alarm creation, email confirmation and delivery testing remain operator steps. No AWS changes were made during code preparation.

Deleting only mis-monitoring removes these alarms/topic/subscription and the freshness checker/schedule without modifying ingestion or the website. Do not delete the mis-live-state or mis-read-api stacks as part of monitoring cleanup.

References:
- https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-types.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Notify_Users_Alarm_Changes.html
- https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-metrics.html


"""
Recovery ingest Lambda (contract v1).
Invoked by IoT rule `mis_recovery` with one recovery part as the event.
Writes every buffered reading as its own historical item in mis_telemetry
(source='recovery'). It NEVER writes mis_device_state, so recovered (older)
readings cannot overwrite a node's latest live status.
"""
import json
import os
import re
import time
from decimal import Decimal

import boto3

ddb = boto3.resource("dynamodb")
TELEMETRY = ddb.Table(os.environ["TELEMETRY_TABLE"])
RECOVERY_LOG = ddb.Table(os.environ["RECOVERY_LOG_TABLE"])

DEVICE_RE = re.compile(r"^node-[0-9]{2}$")
MAX_AGE_MS = 24 * 3600 * 1000      # reject readings older than 24 hours
MAX_FUTURE_MS = 60 * 1000          # allow 60 s of clock difference


def _now_ms():
    return int(time.time() * 1000)


def _is_number(v):
    return isinstance(v, (int, Decimal)) and not isinstance(v, bool)


def _resolve_ts(rec, batch):
    """Original reading time. If the gateway never synced NTP, rebuild it
    from uptime: ts = uploadedAt - (uploadUptimeMs - record.uptimeMs)."""
    if rec.get("tsSource") == "uptime":
        delta = int(batch["uploadUptimeMs"]) - int(rec["uptimeMs"])
        return int(batch["uploadedAt"]) - delta
    return int(rec["ts"])


def _validate(rec, ts, now):
    """Return an error string, or None if the record is acceptable."""
    if not DEVICE_RE.match(str(rec.get("deviceId", ""))):
        return "invalid deviceId"
    r = rec.get("readings") or {}
    if not _is_number(r.get("temperatureC")):
        return "missing temperatureC"
    if not _is_number(r.get("humidityPct")):
        return "missing humidityPct"
    if ts > now + MAX_FUTURE_MS or ts < now - MAX_AGE_MS:
        return "timestamp out of range"
    return None


def handler(event, context):
    # Convert floats to Decimal (DynamoDB does not accept Python floats).
    batch = json.loads(json.dumps(event), parse_float=Decimal)
    if batch.get("kind") != "recovery" or batch.get("v") != 1:
        raise ValueError("not a recovery v1 message")

    now = _now_ms()
    accepted, rejected = 0, []

    # batch_writer groups writes into batches of 25 and retries unprocessed items.
    # The (deviceId, ts) key makes QoS 1 redelivery harmless (same row is rewritten).
    with TELEMETRY.batch_writer(overwrite_by_pkeys=["deviceId", "ts"]) as bw:
        for i, rec in enumerate(batch.get("records", [])):
            try:
                ts = _resolve_ts(rec, batch)
            except (KeyError, TypeError, ValueError):
                rejected.append({"index": i, "error": "unresolvable timestamp"})
                continue
            err = _validate(rec, ts, now)
            if err:
                rejected.append({"index": i, "error": err})
                continue
            bw.put_item(Item={
                "deviceId": rec["deviceId"],
                "ts": ts,
                "seq": int(rec["seq"]),
                "gatewayId": batch["gatewayId"],
                "readings": rec["readings"],
                "state": rec.get("state"),
                "source": "recovery",
                "batchId": batch["batchId"],
                "ingestedAt": now,
            })
            accepted += 1

    # One log row per uploaded part, shown on the Admin page.
    RECOVERY_LOG.put_item(Item={
        "batchId": batch["batchId"],
        "part": int(batch["part"]),
        "parts": int(batch["parts"]),
        "gatewayId": batch["gatewayId"],
        "outageStart": int(batch["outageStart"]),
        "outageEnd": int(batch["outageEnd"]),
        "uploadedAt": int(batch["uploadedAt"]),
        "droppedCount": int(batch.get("droppedCount", 0)),
        "accepted": accepted,
        "rejected": rejected[:50],
        "processedAt": now,
    })
    print(json.dumps({"batchId": batch["batchId"], "part": int(batch["part"]),
                      "accepted": accepted, "rejected": len(rejected)}))
    return {"accepted": accepted, "rejected": len(rejected)}

"""Read-only recovery log for one explicitly configured Cognito administrator."""

import base64
import json
import os
import time
from decimal import Decimal


def response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body, allow_nan=False),
    }


def table():
    import boto3

    return boto3.resource("dynamodb").Table("mis_recovery_log")


def number(value):
    if isinstance(value, (int, Decimal)) and not isinstance(value, bool):
        if not isinstance(value, Decimal) or value.is_finite():
            if 0 <= value <= 9007199254740991 and value == int(value):
                return int(value)
    return None


def text(value, limit=1024):
    return value[:limit] if isinstance(value, str) else None


def public_record(item):
    result = {
        key: number(item.get(key))
        for key in (
            "part",
            "parts",
            "outageStart",
            "outageEnd",
            "uploadedAt",
            "processedAt",
            "accepted",
            "droppedCount",
        )
    }
    result.update(
        batchId=text(item.get("batchId")), gatewayId=text(item.get("gatewayId"), 128)
    )
    rejected = item.get("rejected")
    result["recordedRejections"] = len(rejected) if isinstance(rejected, list) else None
    # The ingest function retains only the first 50 rejection details.
    result["rejectionsMayBeTruncated"] = (
        isinstance(rejected, list) and len(rejected) >= 50
    )
    return result


def handler(event, context):
    claims = (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    )
    sub = claims.get("sub")
    if (
        not isinstance(sub, str)
        or not sub
        or claims.get("token_use") != "access"
        or not os.environ.get("CLIENT_ID")
        or claims.get("client_id") != os.environ.get("CLIENT_ID")
    ):
        return response(401, {"error": "Sign in to continue."})
    admin = os.environ.get("ADMIN_SUB", "")
    if not admin or sub != admin:
        return response(403, {"error": "Administrator access required."})
    if event.get("routeKey") != "GET /admin/recovery":
        return response(404, {"error": "Not found"})
    params = event.get("queryStringParameters") or {}
    fields = (
        "batchId",
        "part",
        "parts",
        "gatewayId",
        "outageStart",
        "outageEnd",
        "uploadedAt",
        "processedAt",
        "accepted",
        "rejected",
        "droppedCount",
    )
    names = {f"#f{i}": field for i, field in enumerate(fields)}
    args = {
        "Limit": 50,
        "ConsistentRead": True,
        "ProjectionExpression": ", ".join(names),
        "ExpressionAttributeNames": names,
    }
    try:
        if set(params) - {"nextToken"}:
            raise ValueError()
        token = params.get("nextToken")
        if token is not None:
            if not isinstance(token, str) or not 1 <= len(token) <= 4096:
                raise ValueError()
            key = json.loads(base64.b64decode(token, validate=True))
            if (
                not isinstance(key, dict)
                or set(key) != {"batchId", "part"}
                or not isinstance(key["batchId"], str)
                or not 1 <= len(key["batchId"]) <= 1024
                or type(key["part"]) is not int
                or not 1 <= key["part"] <= 9007199254740991
            ):
                raise ValueError()
            args["ExclusiveStartKey"] = key
    except (ValueError, TypeError, UnicodeError):
        return response(400, {"error": "Invalid recovery pagination request."})
    try:
        page = table().scan(**args)
        rows = [public_record(item) for item in page.get("Items", [])]
        rows.sort(key=lambda row: row["processedAt"] or 0, reverse=True)
        key = page.get("LastEvaluatedKey")
        token = (
            base64.b64encode(
                json.dumps(
                    {"batchId": key["batchId"], "part": int(key["part"])}
                ).encode()
            ).decode()
            if key
            else None
        )
        return response(
            200,
            {
                "records": rows,
                "nextToken": token,
                "pageSize": 50,
                "fetchedAt": int(time.time() * 1000),
            },
        )
    except Exception:
        print("Recovery log read failed")
        return response(
            503, {"error": "Recovery logs are unavailable. Try again later."}
        )

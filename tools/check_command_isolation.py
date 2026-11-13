#!/usr/bin/env python3
"""Test command ownership on the EC2 mock and inspect the expected command keys."""
import argparse
import base64
from datetime import datetime, timezone
from decimal import Decimal
import getpass
import hashlib
from http.client import HTTPException
import json
import math
import os
from pathlib import Path
import sys
import time
import uuid
import warnings
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com"
REGION = "us-east-2"
ACCOUNT = "673341114034"
ISSUER = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_vIVsbw3Wy"
CLIENT = "1fno7cq38bkb7ruf28844afd3u"
OWNER = "21fb9560-6001-70b6-4536-451e92c3d25e"
NODES = ("node-01", "node-02")


class StopCheck(Exception):
    """Only fixed, non-sensitive reason codes are used here."""


def require(condition, reason):
    if not condition:
        raise StopCheck(reason)


def token_subject(token):
    """Local input checks, not signature verification; AWS authenticates requests."""
    try:
        require(isinstance(token, str) and len(token) <= 16384, "invalid_access_token")
        parts = token.split(".")
        require(len(parts) == 3 and all(parts), "invalid_access_token")
        claims = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        expiry = claims.get("exp")
        require(claims.get("iss") == ISSUER and claims.get("client_id") == CLIENT
                and claims.get("token_use") == "access"
                and isinstance(claims.get("sub"), str) and claims["sub"]
                and type(expiry) in (int, float) and math.isfinite(expiry)
                and expiry > time.time() + 120, "invalid_or_expiring_access_token")
        return claims["sub"]
    except (ValueError, TypeError, AttributeError, OverflowError):
        raise StopCheck("invalid_access_token") from None


def hidden_token(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        return getpass.getpass(prompt).strip().removeprefix("Bearer ").strip()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class APIClient:
    def __init__(self):
        self.opener = build_opener(NoRedirect())

    def __call__(self, method, path, token, body=None):
        allowed = (method == "GET" and path == "/devices" and body is None
                   or method == "POST" and path in {f"/devices/{n}/commands" for n in NODES})
        require(allowed, "unsupported_request")
        request = Request(API + path, method=method,
                          data=json.dumps(body).encode() if body is not None else None,
                          headers={"Authorization": "Bearer " + token,
                                   "Content-Type": "application/json", "Accept": "application/json"})
        status = None
        try:
            try:
                response = self.opener.open(request, timeout=20)
            except HTTPError as error:
                response = error
            with response:
                status = response.code
                raw = response.read(65537)
            if len(raw) > 65536:
                return status, None
            parsed = json.loads(raw)
            return status, parsed if isinstance(parsed, dict) else None
        except (URLError, OSError, HTTPException, ValueError, UnicodeError):
            return status, None  # No retries and no raw exception/body output.


class AWSReads:
    def __init__(self):
        import boto3
        from botocore.config import Config
        config = Config(connect_timeout=5, read_timeout=10, retries={"total_max_attempts": 2})
        self.identity = boto3.client("sts", region_name=REGION, config=config)
        self.ddb = boto3.resource("dynamodb", region_name=REGION, config=config)

    def account(self):
        return self.identity.get_caller_identity()["Account"]

    def registry(self, node):
        return self.ddb.Table("mis_devices").get_item(
            Key={"deviceId": node}, ConsistentRead=True,
            ProjectionExpression="deviceId, gatewayId, ownerSub").get("Item", {})

    def state(self, node):
        return self.ddb.Table("mis_device_state").get_item(
            Key={"deviceId": node}, ConsistentRead=True,
            ProjectionExpression="deviceId, gatewayId, #source, #ts, #state.#mode",
            ExpressionAttributeNames={"#source": "source", "#ts": "ts", "#state": "state", "#mode": "mode"}
        ).get("Item", {})

    def command_exists(self, cmd_id):
        return bool(self.ddb.Table("mis_commands").get_item(
            Key={"cmdId": cmd_id}, ConsistentRead=True,
            ProjectionExpression="cmdId").get("Item"))


def mock_registry(cloud, node):
    item = cloud.registry(node)
    require(item.get("deviceId") == node and item.get("ownerSub") == OWNER,
            "registry_owner_mismatch")
    require(item.get("gatewayId") == "gw-mock", "mock_gateway_required")


def current_mode(cloud, node):
    mock_registry(cloud, node)
    state = cloud.state(node)
    require(state.get("deviceId") == node and state.get("gatewayId") == "gw-mock"
            and state.get("source") == "live", "live_mock_state_required")
    ts = state.get("ts")
    now = int(time.time() * 1000)
    require(isinstance(ts, (int, Decimal)) and not isinstance(ts, bool)
            and now - 30000 <= ts <= now + 5000, "fresh_mock_state_required")
    mode = (state.get("state") or {}).get("mode")
    require(mode in ("auto", "manual"), "known_mode_required")
    return mode


def error_only(body):
    return isinstance(body, dict) and set(body) == {"error"} and isinstance(body["error"], str) and bool(body["error"])


def run_checks(api, cloud, owner_token, second_token):
    report = {"passed": False, "preflightPassed": False, "validCommandAttempts": 0, "nodes": []}
    try:
        require(token_subject(owner_token) == OWNER, "wrong_owner_token")
        second_sub = token_subject(second_token)
        require(second_sub != OWNER, "second_account_must_differ")
        require(cloud.account() == ACCOUNT, "wrong_aws_account")
        # Check both nodes before any POST, then repeat guards at each probe.
        for node in NODES:
            current_mode(cloud, node)
        status, body = api("GET", "/devices", owner_token)
        rows = body.get("devices") if isinstance(body, dict) else None
        require(status == 200 and isinstance(rows, list) and len(rows) == 2
                and all(isinstance(row, dict) for row in rows)
                and {row.get("deviceId") for row in rows} == set(NODES)
                and all(row.get("gatewayId") == "gw-mock" for row in rows)
                and body.get("nextToken") is None, "owner_list_preflight_failed")
        status, body = api("GET", "/devices", second_token)
        require(status == 200 and isinstance(body, dict) and body.get("devices") == []
                and body.get("nextToken") is None, "second_account_preflight_failed")
        report["preflightPassed"] = True

        for node in NODES:
            current_mode(cloud, node)
            # A known-owner malformed request must reach command validation.
            # A missing route returning 404 must never masquerade as isolation.
            status, body = api("POST", f"/devices/{node}/commands", owner_token, {})
            require(status == 400 and error_only(body), "owner_validation_probe_failed")
            mode = current_mode(cloud, node)
            request_id = str(uuid.uuid4())
            cmd_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"mis:{second_sub}:{node}:{request_id}"))
            row = {"deviceId": node, "requestId": request_id, "expectedCmdId": cmd_id,
                   "requestedMode": mode, "recordAbsentBefore": None, "recordAbsentAfter": None,
                   "httpStatus": None, "errorOnlyResponse": False, "assignmentUnchanged": False,
                   "result": "FAIL"}
            report["nodes"].append(row)
            row["recordAbsentBefore"] = not cloud.command_exists(cmd_id)
            require(row["recordAbsentBefore"], "test_command_key_already_exists")
            # Do not run concurrently with registration, gateway cutover or other operators.
            mock_registry(cloud, node)
            payload = {"requestId": request_id, "action": "set_mode", "params": {"mode": mode}}
            report["validCommandAttempts"] += 1
            status, body = api("POST", f"/devices/{node}/commands", second_token, payload)
            row["httpStatus"] = status
            row["errorOnlyResponse"] = error_only(body)
            # Inspect the expected key even if HTTP failed or returned an unexpected success.
            row["recordAbsentAfter"] = not cloud.command_exists(cmd_id)
            mock_registry(cloud, node)
            row["assignmentUnchanged"] = True
            require(status == 404 and row["errorOnlyResponse"] and row["recordAbsentAfter"],
                    "command_denial_or_absence_check_failed")
            row["result"] = "PASS"
        report["passed"] = True
    except StopCheck as error:
        report["stopReason"] = str(error)
    except Exception:
        # AWS errors can contain identifiers or request details. Never print the raw error.
        report["stopReason"] = "cloud_read_or_response_error"
    return report


def save_report(report):
    now = datetime.now(timezone.utc)
    report = {"checkedAt": now.isoformat(), "api": API, "region": REGION,
              "scriptSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(), **report}
    path = Path("command-isolation-report-" + now.strftime("%Y%m%dT%H%M%S%fZ") + ".json")
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
        json.dump(report, stream, indent=2)
        stream.write("\n")
    return path


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true", help="run the guarded command-denial probes")
    args = parser.parse_args(argv)
    if not args.run:
        print("Run with --run while both nodes still use gw-mock and its service is running.")
        print("The test sends valid same-mode requests as the unassigned account; expected result is 404.")
        print("If authorization is broken, the mock could receive a command. Do not run during hardware cutover.")
        return 0
    print("Mock-only command isolation test. Keep node assignments and modes unchanged during the run.")
    print("Expected: two 404 denials and no matching command rows. Tokens are hidden and never saved.")
    try:
        owner = hidden_token("Owner access token (hidden): ")
        require(token_subject(owner) == OWNER, "wrong_owner_token")
        second = hidden_token("Unassigned second account access token (hidden): ")
        require(token_subject(second) != OWNER, "second_account_must_differ")
        cloud = AWSReads()
        report = run_checks(APIClient(), cloud, owner, second)
        path = save_report(report)
    except StopCheck as error:
        print("Stopped: " + str(error) + ". No test requests sent.")
        return 2
    except (getpass.GetPassWarning, EOFError, KeyboardInterrupt):
        print("\nStopped: input cancelled or hidden input unavailable. No tokens saved.")
        return 2
    except ImportError:
        print("boto3 is required. Run this in AWS CloudShell with its usual Python environment.")
        return 2
    except Exception:
        print("Could not initialize AWS access or save the report. No raw credentials/errors displayed.")
        return 2
    for row in report["nodes"]:
        print(f"{row['result']} {row['deviceId']}: HTTP {row['httpStatus']}; "
              f"expected command row absent after request: {row['recordAbsentAfter']}")
    print("PASS command isolation checks." if report["passed"] else "STOP/FAIL: " + report.get("stopReason", "incomplete"))
    print(f"Report saved: {path}")
    print("This checks HTTP denial and the expected command keys; it is not an MQTT capture or hardware test.")
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())

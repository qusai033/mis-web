#!/usr/bin/env python3
"""Bounded checks against the existing MIS API; never submits device commands."""
import argparse
import base64
import getpass
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time
import warnings
from datetime import datetime, timezone
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com"
PRODUCTION_ORIGIN = "https://main.dc7evz86u1m4w.amplifyapp.com"
ISSUER = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_vIVsbw3Wy"
CLIENT = "1fno7cq38bkb7ruf28844afd3u"
OWNER = "21fb9560-6001-70b6-4536-451e92c3d25e"
NODES = {"node-01", "node-02"}
MAX_RESPONSE = 2 * 1024 * 1024


def token_subject(token, now=None):
    """Input mistake checks only. Signature/authentication is verified by AWS."""
    try:
        if not isinstance(token, str) or len(token) > 16384:
            raise ValueError()
        parts = token.split(".")
        if len(parts) != 3 or any(not part for part in parts):
            raise ValueError()
        data = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        current = time.time() if now is None else now
        expiry = data.get("exp")
        if (data.get("token_use") != "access" or data.get("client_id") != CLIENT
                or data.get("iss") != ISSUER or not isinstance(data.get("sub"), str)
                or not data["sub"] or type(expiry) not in (int, float)
                or not math.isfinite(expiry) or expiry < current + 120):
            raise ValueError()
        return data["sub"]
    except (ValueError, TypeError, KeyError, AttributeError, UnicodeError):
        raise ValueError("Use a fresh access token from this website, not an ID token.") from None


def hidden_token(label):
    # getpass otherwise falls back to echoed stdin when no hidden terminal exists.
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        return getpass.getpass(label).strip().removeprefix("Bearer ").strip()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Transport:
    def __init__(self):
        self.opener = build_opener(NoRedirect())
        self.last_request = self.last_assistant = -100.0

    def __call__(self, method, path, token=None):
        return self._request(method, path, token)[:3]

    def release_read(self, path):
        if path not in ("/public/readings", "/devices"):
            raise ValueError("Unsupported release check route")
        return self._request("GET", path, origin=PRODUCTION_ORIGIN)

    def _request(self, method, path, token=None, origin=None):
        # No arbitrary destination, write route or request body is accepted.
        allowed = {"/devices", "/admin/recovery", "/public/readings"}
        allowed |= {f"/devices/{n}/{suffix}" for n in NODES
                    for suffix in ("state", "history?hours=1")}
        assistant = method == "POST" and path == "/assistant"
        if not (assistant or (method == "GET" and path in allowed)):
            raise ValueError("Unsupported check route")
        now = time.monotonic()
        delay = max(0, self.last_request + 0.25 - now,
                    self.last_assistant + 6 - now if assistant else 0)
        time.sleep(delay)
        self.last_request = time.monotonic()
        if assistant:
            self.last_assistant = self.last_request
        headers = {"Accept": "application/json"}
        if origin:
            headers["Origin"] = origin
        if token:
            headers["Authorization"] = "Bearer " + token
        body = None
        if assistant:
            body = b'{"question":"Status of both nodes"}'
            headers["Content-Type"] = "application/json"
        request = Request(API + path, data=body, headers=headers, method=method)
        status = None
        allow_origins = []
        try:
            try:
                response = self.opener.open(request, timeout=10 if origin else 35)
            except HTTPError as error:
                response = error
            with response:
                status = response.code
                if origin:
                    allow_origins = response.headers.get_all("Access-Control-Allow-Origin", [])
                raw = response.read(MAX_RESPONSE + 1)
            if len(raw) > MAX_RESPONSE:
                return status, None, "response_too_large", allow_origins
            data = json.loads(raw)
            if not isinstance(data, dict):
                return status, None, "invalid_json_object", allow_origins
            return status, data, None, allow_origins
        except (ValueError, UnicodeError):
            return status, None, "invalid_json", allow_origins
        except (URLError, OSError, HTTPException):
            # Never print exception text, response bodies or request headers.
            return status, None, "network_error", allow_origins


def error_only(body):
    return (len(body) == 1 and any(isinstance(body.get(k), str) and body[k]
                                 for k in ("error", "message")))


def exact_nodes(rows):
    return (isinstance(rows, list) and len(rows) == 2
            and all(isinstance(row, dict) for row in rows)
            and {row.get("deviceId") for row in rows} == NODES)


def public_payload(body):
    """Validate the published allowlist at every level, including leaf types."""
    if not isinstance(body, dict) or set(body) != {"devices"} or not isinstance(body["devices"], list):
        return False
    limits = {"temperatureC": (-100, 150), "humidityPct": (0, 100)}
    seen = set()
    for row in body["devices"]:
        if not isinstance(row, dict) or set(row) != {"deviceId", "gatewayId", "stale", "sample"}:
            return False
        node = row["deviceId"]
        if (not isinstance(node, str) or node not in NODES or node in seen
                or row["gatewayId"] != "gw-01" or type(row["stale"]) is not bool):
            return False
        seen.add(node)
        sample = row["sample"]
        if sample is None:
            if not row["stale"]:
                return False
            continue
        if (not isinstance(sample, dict)
                or set(sample) != {"ts", "readings", "source", "gatewayId", "sensorValid"}
                or sample["gatewayId"] != "gw-01" or sample["source"] != "live"
                or type(sample["sensorValid"]) is not bool
                or type(sample["ts"]) not in (int, float) or not 0 < sample["ts"] <= 8.64e15):
            return False
        readings = sample["readings"]
        if (not isinstance(readings, dict) or set(readings) - limits.keys()
                or (readings and not sample["sensorValid"])):
            return False
        if any(type(value) not in (int, float) or not limits[name][0] <= value <= limits[name][1]
               for name, value in readings.items()):
            return False
    return True


def check_release(read):
    status, body, error, origins = read("/public/readings")
    public_ok = False
    if status != 200:
        print(f"FAIL GET /public/readings: expected HTTP 200, got {status or 'no response'}.")
    elif origins != [PRODUCTION_ORIGIN]:
        print("FAIL GET /public/readings: CORS does not match the production website origin.")
    elif error or not public_payload(body):
        print("FAIL GET /public/readings: response did not match the public-only contract.")
    else:
        public_ok = True
        print("PASS GET /public/readings: HTTP 200, production CORS, public-only data.")
        rows = body["devices"]
        recent = sum(not row["stale"] and bool((row["sample"] or {}).get("readings")) for row in rows)
        print(f"Readings: {len(rows)} published node(s), {recent} with recent measurements. "
              "Zero recent measurements does not fail the release check.")
    status, body, error, _ = read("/devices")
    private_ok = status == 401 and not error and isinstance(body, dict) and error_only(body)
    if private_ok:
        print("PASS GET /devices: HTTP 401 with no device data for anonymous callers.")
    else:
        print(f"FAIL GET /devices: expected an error-only HTTP 401 response, got {status or 'no response'}.")
    return 0 if public_ok and private_ok else 1


def run_checks(request, owner_token, second_token, assistant=False):
    checks = []
    observations = []

    def check(name, actor, method, path, expected, predicate):
        token = {"owner": owner_token, "second": second_token, "anonymous": None}[actor]
        status, body, error = request(method, path, token)
        try:
            valid = error is None and status == expected and bool(predicate(body))
        except (TypeError, AttributeError, KeyError, ValueError):
            valid = False
        checks.append({"check": name, "account": actor, "method": method,
                       "path": path, "expectedHttp": expected, "actualHttp": status,
                       "result": "PASS" if valid else "FAIL",
                       "detail": error or ("matched" if valid else "unexpected_status_or_body")})
        print(f"{checks[-1]['result']} {actor}: {name} (HTTP {status})")
        return valid, body

    paths = ["/devices", "/admin/recovery"] + [
        f"/devices/{node}/{suffix}" for node in sorted(NODES)
        for suffix in ("state", "history?hours=1")]
    for path in paths:
        check("authentication required", "anonymous", "GET", path, 401, error_only)

    check("public readings omit private data", "anonymous", "GET", "/public/readings", 200, public_payload)

    owner_ok, _ = check("owns both nodes", "owner", "GET", "/devices", 200,
                        lambda b: exact_nodes(b.get("devices")) and b.get("nextToken") is None)
    second_ok, _ = check("unassigned account", "second", "GET", "/devices", 200,
                         lambda b: b.get("devices") == [] and b.get("nextToken") is None)
    # Wrong accounts, pagination or a stale ownership index must not yield a passing run.
    if not owner_ok or not second_ok:
        return {"checks": checks, "observations": observations,
                "complete": False, "stopReason": "account_preflight_failed"}

    for node in sorted(NODES):
        ok, state = check("state readable", "owner", "GET", f"/devices/{node}/state", 200,
                          lambda b: b.get("deviceId") == node
                          and type(b.get("stale")) is bool
                          and "sample" in b and (b["sample"] is None
                              or isinstance(b["sample"], dict) and b["sample"].get("deviceId") == node))
        if ok:
            observations.append({"deviceId": node, "stale": state["stale"],
                                 "hasSample": state["sample"] is not None})
        check("history readable", "owner", "GET", f"/devices/{node}/history?hours=1", 200,
              lambda b: b.get("deviceId") == node and type(b.get("truncated")) is bool
              and isinstance(b.get("points"), list)
              and all(isinstance(p, dict) and p.get("deviceId") == node for p in b["points"]))
        for suffix in ("state", "history?hours=1"):
            check("other-owner data denied", "second", "GET", f"/devices/{node}/{suffix}", 404, error_only)
    check("admin recovery readable", "owner", "GET", "/admin/recovery", 200,
          lambda b: isinstance(b.get("records"), list) and "nextToken" in b)
    check("admin recovery denied", "second", "GET", "/admin/recovery", 403, error_only)

    if assistant:
        check("assistant requires authentication", "anonymous", "POST", "/assistant", 401, error_only)
        check("assistant limits unassigned account to public sources", "second", "POST", "/assistant", 200,
              lambda b: isinstance(b.get("answer"), str) and b["answer"].strip()
              and isinstance(b.get("sources"), list)
              and all(r["deviceId"] in NODES and r["gatewayId"] == "gw-01"
                      and set(r) <= {"deviceId", "gatewayId", "source", "simulated", "measuredAt",
                                     "stale", "reason", "sensorValid", "temperatureC", "humidityPct"}
                      for r in b["sources"]))
        check("assistant returns both owned sources", "owner", "POST", "/assistant", 200,
              lambda b: isinstance(b.get("answer"), str) and b["answer"].strip()
              and exact_nodes(b.get("sources")) and b.get("model") == "Amazon Nova Micro")
    return {"checks": checks, "observations": observations, "complete": True,
            "assistantChecked": assistant}


def save_report(result):
    now = datetime.now(timezone.utc)
    result = {"checkedAt": now.isoformat(), "api": API,
              "scriptSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              **result}
    result["passed"] = result["complete"] and all(c["result"] == "PASS" for c in result["checks"])
    path = Path("cloud-access-report-" + now.strftime("%Y%m%dT%H%M%S%fZ") + ".json")
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
        json.dump(result, stream, indent=2)
        stream.write("\n")
    return path, result["passed"]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--assistant", action="store_true",
                       help="also check assistant access; may include two billable model requests")
    modes.add_argument("--release", action="store_true",
                       help="check production CORS and anonymous access without prompting for credentials")
    args = parser.parse_args(argv)
    if args.release:
        return check_release(Transport().release_read)
    print("Use the existing owner/admin account and a different account with no assigned nodes.")
    print("Tokens are hidden and never saved. No device commands, registration or infrastructure changes.")
    if args.assistant:
        print("Assistant checks include one billable owner request; denied requests should not invoke the model.")
    try:
        owner = hidden_token("Owner/admin access token (hidden): ")
        if token_subject(owner) != OWNER:
            raise ValueError("The first token must belong to the configured project owner/admin.")
        second = hidden_token("Unassigned second account access token (hidden): ")
        if token_subject(second) == OWNER:
            raise ValueError("The second token must belong to a different, unassigned account.")
        result = run_checks(Transport(), owner, second, args.assistant)
        path, passed = save_report(result)
        print(f"Report saved: {path}")
        print("Requested access checks passed." if passed else "Checks failed or stopped; review the report.")
        print("This does not verify command publication, registration, model accuracy or physical hardware.")
        return 0 if passed else 1
    except (ValueError, getpass.GetPassWarning) as error:
        print("Stopped: " + str(error) if isinstance(error, ValueError)
              else "Stopped: hidden input unavailable. Run in an interactive terminal.")
        return 2
    except (EOFError, KeyboardInterrupt):
        print("\nCancelled; no tokens saved.")
        return 2
    except OSError:
        print("Unable to save the report. Check folder permissions and rerun.")
        return 2


if __name__ == "__main__":
    sys.exit(main())

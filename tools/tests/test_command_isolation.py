import base64
import contextlib
from decimal import Decimal
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


ROOT = Path(__file__).resolve().parents[2]
check = module("check_command_isolation", ROOT / "tools/check_command_isolation.py")
backend = module("command_backend", ROOT / "backend/read_api.py")
SECOND_SUB = "test-second-account-subject"


def token(sub, **overrides):
    claims = {"sub": sub, "iss": check.ISSUER, "client_id": check.CLIENT,
              "token_use": "access", "exp": int(time.time()) + 3600, **overrides}
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return "header." + payload + ".signature"


OWNER_TOKEN = token(check.OWNER)
SECOND_TOKEN = token(SECOND_SUB)


class FakeCloud:
    def __init__(self):
        self.owner = check.OWNER
        self.gateway = "gw-mock"
        self.aws_account = check.ACCOUNT
        self.age = 0
        self.source = "live"
        self.mode = "auto"
        self.keys = []
        self.exists = False
        self.read_error_after_post = False

    def account(self):
        return self.aws_account

    def registry(self, node):
        return {"deviceId": node, "gatewayId": self.gateway, "ownerSub": self.owner}

    def state(self, node):
        return {"deviceId": node, "gatewayId": self.gateway, "source": self.source,
                "ts": Decimal(int(time.time() * 1000) - self.age), "state": {"mode": self.mode}}

    def command_exists(self, key):
        self.keys.append(key)
        if self.read_error_after_post:
            raise RuntimeError("SENSITIVE AWS DETAIL")
        return self.exists


class FakeAPI:
    def __init__(self, cloud):
        self.cloud = cloud
        self.calls = []
        self.owner_status = 400
        self.second_status = 404
        self.second_list = {"devices": [], "nextToken": None}
        self.create_row = False
        self.change_gateway = False
        self.fail_read = False

    def __call__(self, method, path, access, body=None):
        self.calls.append((method, path, access, body))
        if method == "GET":
            if access == OWNER_TOKEN:
                return 200, {"devices": [{"deviceId": n, "gatewayId": "gw-mock"} for n in check.NODES], "nextToken": None}
            return 200, self.second_list
        if access == OWNER_TOKEN:
            assert body == {}, "The owner must never receive a valid command probe"
            return self.owner_status, {"error": "Invalid command"}
        # Prove the negative probe is actually valid under the production parser.
        parsed = backend.parse_command({"body": json.dumps(body)})
        assert parsed["action"] == "set_mode" and parsed["params"]["mode"] == self.cloud.mode
        self.cloud.exists = self.create_row
        self.cloud.read_error_after_post = self.fail_read
        if self.change_gateway:
            self.cloud.gateway = "gw-01"
        return self.second_status, {"error": "Denied"} if self.second_status is not None else None


class IsolationTest(unittest.TestCase):
    def setup_pair(self):
        cloud = FakeCloud()
        return cloud, FakeAPI(cloud)

    def test_valid_probes_denied_with_independent_absence_reads(self):
        cloud, api = self.setup_pair()
        result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
        self.assertTrue(result["passed"])
        self.assertEqual(2, result["validCommandAttempts"])
        self.assertEqual(4, len(cloud.keys))
        self.assertEqual(cloud.keys[0], cloud.keys[1])
        self.assertEqual(cloud.keys[2], cloud.keys[3])
        self.assertNotEqual(cloud.keys[0], cloud.keys[2])
        self.assertEqual(4, sum(method == "POST" for method, _, _, _ in api.calls))
        self.assertTrue(all(n["assignmentUnchanged"] for n in result["nodes"]))

    def test_command_id_matches_backend_reservation_key(self):
        cloud, api = self.setup_pair()
        result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
        row = result["nodes"][0]
        captured = []
        # Allow ownership in a mocked backend to observe the ID it would reserve.
        devices = type("Devices", (), {"get_item": lambda _, **kw: {"Item": {"ownerSub": SECOND_SUB, "gatewayId": "gw-mock"}}})()
        states = type("States", (), {"get_item": lambda _, **kw: {"Item": cloud.state("node-01")}})()
        commands = type("Commands", (), {"get_item": lambda _, **kw: {}, "update_item": lambda _, **kw: {}})()
        event = {"routeKey": "POST /devices/{deviceId}/commands", "pathParameters": {"deviceId": "node-01"},
                 "requestContext": {"authorizer": {"jwt": {"claims": {"sub": SECOND_SUB, "token_use": "access", "client_id": check.CLIENT}}}},
                 "body": json.dumps({"requestId": row["requestId"], "action": "set_mode", "params": {"mode": "auto"}})}
        with patch.dict(os.environ, {"CLIENT_ID": check.CLIENT}), patch.object(backend, "tables", return_value=(devices, states)), \
                patch.object(backend, "command_table", return_value=commands), patch.object(backend, "reserve_command", side_effect=captured.append), \
                patch.object(backend, "publish_command"):
            response = backend.handler(event, None)
        self.assertEqual(202, response["statusCode"])
        self.assertEqual(row["expectedCmdId"], captured[0]["cmdId"])

    def test_unsafe_preconditions_send_no_posts(self):
        for key, value in (("owner", "someone-else"), ("gateway", "gw-01"), ("aws_account", "other"),
                           ("age", 60000), ("age", -60000), ("source", "recovery"), ("mode", "unknown")):
            with self.subTest(key=key):
                cloud, api = self.setup_pair()
                setattr(cloud, key, value)
                result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
                self.assertFalse(result["passed"])
                self.assertEqual(0, result["validCommandAttempts"])
                self.assertFalse(any(call[0] == "POST" for call in api.calls))

    def test_second_account_must_be_empty_and_unpaginated(self):
        for body in ({"devices": [{"deviceId": "node-01"}], "nextToken": None},
                     {"devices": [], "nextToken": "more"}):
            cloud, api = self.setup_pair()
            api.second_list = body
            result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
            self.assertFalse(result["passed"])
            self.assertFalse(any(call[0] == "POST" for call in api.calls))

    def test_same_account_and_wrong_token_kind_send_no_requests(self):
        for second in (OWNER_TOKEN, token(SECOND_SUB, token_use="id"), token(SECOND_SUB, exp=1)):
            cloud, api = self.setup_pair()
            result = check.run_checks(api, cloud, OWNER_TOKEN, second)
            self.assertFalse(result["passed"])
            self.assertEqual([], api.calls)

    def test_missing_route_or_failed_owner_probe_stops_before_valid_commands(self):
        for status in (401, 404, 429, 500):
            cloud, api = self.setup_pair()
            api.owner_status = status
            result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
            self.assertFalse(result["passed"])
            self.assertEqual(0, result["validCommandAttempts"])

    def test_wrong_statuses_and_timeouts_fail_without_retry_or_second_node(self):
        for status in (200, 202, 400, 401, 403, 409, 429, 500, None):
            cloud, api = self.setup_pair()
            api.second_status = status
            result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
            self.assertFalse(result["passed"])
            self.assertEqual(1, result["validCommandAttempts"])
            self.assertEqual(2, len(cloud.keys), "Still inspect the key after an ambiguous response")

    def test_row_found_even_with_404_is_a_failure(self):
        cloud, api = self.setup_pair()
        api.create_row = True
        result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
        self.assertFalse(result["passed"])
        self.assertFalse(result["nodes"][0]["recordAbsentAfter"])
        self.assertEqual(1, result["validCommandAttempts"])

    def test_preexisting_key_is_not_reused_or_deleted(self):
        cloud, api = self.setup_pair()
        cloud.exists = True
        result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
        self.assertFalse(result["passed"])
        self.assertEqual(0, result["validCommandAttempts"])

    def test_assignment_change_or_failed_cloud_read_is_inconclusive(self):
        for attribute in ("change_gateway", "fail_read"):
            cloud, api = self.setup_pair()
            setattr(api, attribute, True)
            result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
            self.assertFalse(result["passed"])
            self.assertEqual(1, result["validCommandAttempts"])
            self.assertNotIn("SENSITIVE", json.dumps(result))

    def test_report_contains_no_tokens_subjects_or_payload_data(self):
        cloud, api = self.setup_pair()
        result = check.run_checks(api, cloud, OWNER_TOKEN, SECOND_TOKEN)
        previous = os.getcwd()
        try:
            with tempfile.TemporaryDirectory() as folder:
                os.chdir(folder)
                path = check.save_report(result)
                text = path.read_text()
                self.assertEqual(0o600, path.stat().st_mode & 0o777)
        finally:
            os.chdir(previous)
        for secret in (OWNER_TOKEN, SECOND_TOKEN, check.OWNER, SECOND_SUB):
            self.assertNotIn(secret, text)

    def test_default_mode_never_prompts_or_calls_aws(self):
        with patch.object(check, "hidden_token") as hidden, patch.object(check, "AWSReads") as cloud, \
                contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(0, check.main([]))
            hidden.assert_not_called()
            cloud.assert_not_called()

    def test_no_redirect_or_arbitrary_api_route(self):
        self.assertIsNone(check.NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.com"))
        client = check.APIClient()
        for method, path in (("POST", "/devices/register"), ("GET", "//example.com"), ("POST", "/assistant")):
            with self.assertRaises(check.StopCheck):
                client(method, path, OWNER_TOKEN)
        with patch.object(client.opener, "open", side_effect=HTTPError(check.API, 302, "Redirect", {}, io.BytesIO(b'{}'))):
            status, _ = client("GET", "/devices", OWNER_TOKEN)
            self.assertEqual(302, status)


if __name__ == "__main__":
    unittest.main()

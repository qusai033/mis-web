import base64
import contextlib
from copy import deepcopy
from email.message import Message
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
import warnings
from unittest.mock import patch
from urllib.error import HTTPError, URLError

SPEC = importlib.util.spec_from_file_location("check_cloud_access", Path(__file__).parents[1] / "check_cloud_access.py")
cloud = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cloud)


def token(**overrides):
    claims = dict(sub=cloud.OWNER, token_use="access", client_id=cloud.CLIENT,
                  iss=cloud.ISSUER, exp=10000)
    claims.update(overrides)
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    return "header." + payload + ".signature"


class FakeAPI:
    def __init__(self, overrides=None):
        self.overrides = overrides or {}
        self.calls = []

    def __call__(self, method, path, access_token):
        self.calls.append((method, path, access_token))
        key = (access_token, path)
        if key in self.overrides:
            return self.overrides[key]
        if path == "/public/readings":
            return 200, {"devices": [{"deviceId":"node-01","gatewayId":"gw-01","stale":True,"sample":None}]}, None
        if access_token is None:
            return 401, {"message": "Unauthorized"}, None
        if path == "/devices":
            rows = [{"deviceId": n} for n in sorted(cloud.NODES)] if access_token == "owner-secret" else []
            return 200, {"devices": rows, "nextToken": None}, None
        if access_token == "second-secret" and path == "/assistant":
            return 200, {"answer":"A public answer","sources":[{"deviceId":"node-01","gatewayId":"gw-01"}]}, None
        if access_token == "second-secret":
            return (403 if path == "/admin/recovery" else 404), {"error": "Denied"}, None
        if path.endswith("/state"):
            node = path.split("/")[2]
            return 200, {"deviceId": node, "sample": {"deviceId": node, "readings": "SENSITIVE"}, "stale": False}, None
        if "history" in path:
            return 200, {"deviceId": path.split("/")[2], "points": [], "truncated": False}, None
        if path == "/admin/recovery":
            return 200, {"records": [{"batchId": "PRIVATE-BATCH"}], "nextToken": None}, None
        if path == "/assistant":
            return 200, {"answer": "PRIVATE-ANSWER", "model": "Amazon Nova Micro",
                         "sources": [{"deviceId": n} for n in sorted(cloud.NODES)]}, None
        raise AssertionError("Unexpected route")


class CloudChecksTest(unittest.TestCase):
    def run_check(self, api, assistant=True):
        with contextlib.redirect_stdout(io.StringIO()) as output:
            result = cloud.run_checks(api, "owner-secret", "second-secret", assistant)
        return result, output.getvalue()

    def test_complete_run_and_report_contain_no_secrets_or_response_data(self):
        api = FakeAPI()
        result, output = self.run_check(api)
        self.assertTrue(result["complete"])
        self.assertEqual(22, len(result["checks"]))
        self.assertTrue(all(c["result"] == "PASS" for c in result["checks"]))
        previous = os.getcwd()
        try:
            with tempfile.TemporaryDirectory() as folder:
                os.chdir(folder)
                path, passed = cloud.save_report(result)
                saved = path.read_text()
                self.assertTrue(passed)
                self.assertEqual(0o600, path.stat().st_mode & 0o777)
        finally:
            os.chdir(previous)
        for secret in ("owner-secret", "second-secret", "SENSITIVE", "PRIVATE-BATCH", "PRIVATE-ANSWER"):
            self.assertNotIn(secret, saved + output)
        self.assertTrue(all(method == "GET" or path == "/assistant" for method, path, _ in api.calls))

    def test_default_never_invokes_assistant(self):
        api = FakeAPI()
        result, _ = self.run_check(api, assistant=False)
        self.assertFalse(result["assistantChecked"])
        self.assertTrue(all(path != "/assistant" for _, path, _ in api.calls))

    def test_wrong_second_account_and_partial_lists_stop_before_other_reads(self):
        for body in ({"devices": [{"deviceId": "node-01"}], "nextToken": None},
                     {"devices": [], "nextToken": "more"}):
            api = FakeAPI({("second-secret", "/devices"): (200, body, None)})
            result, _ = self.run_check(api)
            self.assertFalse(result["complete"])
            self.assertFalse(any(token and path != "/devices" for _, path, token in api.calls))

    def test_expired_session_or_service_error_never_counts_as_ownership_denial(self):
        for status in (401, 429, 500, 503):
            result, _ = self.run_check(FakeAPI({("second-secret", "/devices/node-01/history?hours=1"):
                                              (status, {"error": "Failed"}, None)}))
            failed = [c for c in result["checks"] if c["result"] == "FAIL"]
            self.assertEqual(1, len(failed))

    def test_denial_with_leaked_data_fails(self):
        result, _ = self.run_check(FakeAPI({("second-secret", "/assistant"):
                                          (404, {"error": "Denied", "sources": [{"deviceId": "node-01"}]}, None)}))
        self.assertTrue(any(c["path"] == "/assistant" and c["result"] == "FAIL" for c in result["checks"]))

    def test_other_node_history_and_duplicate_assistant_sources_fail(self):
        result, _ = self.run_check(FakeAPI({
            ("owner-secret", "/devices/node-01/history?hours=1"):
                (200, {"deviceId": "node-01", "points": [{"deviceId": "node-02"}], "truncated": False}, None),
            ("owner-secret", "/assistant"):
                (200, {"answer": "OK", "model": "Amazon Nova Micro", "sources": [{"deviceId": "node-01"}] * 2}, None)}))
        self.assertEqual(2, sum(c["result"] == "FAIL" for c in result["checks"]))

    def test_missing_sample_is_reported_without_claiming_freshness(self):
        result, _ = self.run_check(FakeAPI({("owner-secret", "/devices/node-01/state"):
                                          (200, {"deviceId": "node-01", "sample": None, "stale": True}, None)}))
        self.assertIn({"deviceId": "node-01", "stale": True, "hasSample": False}, result["observations"])

    def test_token_input_checks(self):
        self.assertEqual(cloud.OWNER, cloud.token_subject(token(), now=1))
        for override in ({"exp": 100}, {"exp": True}, {"exp": float("nan")},
                         {"token_use": "id"}, {"client_id": "wrong"}, {"iss": "wrong"}, {"sub": None}):
            with self.assertRaises(ValueError):
                cloud.token_subject(token(**override), now=1)
        for value in ("SECRET", "a.!.b", "a.W10.b"):
            with self.assertRaisesRegex(ValueError, "fresh access token"):
                cloud.token_subject(value, now=1)

    def test_reusing_owner_as_second_never_calls_network(self):
        with patch.object(cloud, "hidden_token", return_value=token(exp=9999999999)), \
                patch.object(cloud, "Transport") as network, contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(2, cloud.main([]))
            network.assert_not_called()

    def test_hidden_input_refuses_echo_fallback(self):
        def unavailable(_):
            warnings.warn("Password input may be echoed.", cloud.getpass.GetPassWarning)
            self.fail("Must stop before reading echoed input")
        with patch.object(cloud.getpass, "getpass", side_effect=unavailable):
            with self.assertRaises(cloud.getpass.GetPassWarning):
                cloud.hidden_token("Token: ")

    def test_transport_failure_is_redacted_failure(self):
        result, output = self.run_check(FakeAPI({("owner-secret", "/devices/node-01/state"):
                                               (None, None, "network_error")}))
        failed = [c for c in result["checks"] if c["result"] == "FAIL"]
        self.assertEqual(1, len(failed))
        self.assertEqual("network_error", failed[0]["detail"])
        self.assertNotIn("owner-secret", output)


class TransportTest(unittest.TestCase):
    def test_write_routes_and_foreign_paths_are_rejected(self):
        client = cloud.Transport()
        for method, path in (("POST", "/devices/register"), ("POST", "/devices/node-01/commands"),
                             ("GET", "https://example.com"), ("GET", "//example.com")):
            with self.assertRaises(ValueError):
                client(method, path, "secret")

    def test_redirect_not_followed(self):
        self.assertIsNone(cloud.NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.com"))
        client = cloud.Transport()
        with patch.object(client.opener, "open", side_effect=HTTPError(cloud.API, 302, "Redirect", {}, io.BytesIO(b'{}'))):
            status, _, _ = client("GET", "/devices", "secret")
        self.assertEqual(302, status)

    def test_network_exception_does_not_escape_or_leak(self):
        client = cloud.Transport()
        with patch.object(client.opener, "open", side_effect=URLError("SENSITIVE-DETAIL")):
            self.assertEqual((None, None, "network_error"), client("GET", "/devices", "secret"))

    def test_response_limit_and_invalid_json(self):
        for body, expected in ((b"x" * (cloud.MAX_RESPONSE + 1), "response_too_large"),
                               (b"invalid", "invalid_json"), (b"[]", "invalid_json_object")):
            response = io.BytesIO(body)
            response.code = 200
            client = cloud.Transport()
            with patch.object(client.opener, "open", return_value=response):
                self.assertEqual((200, None, expected), client("GET", "/devices"))


class ReleaseCheckTest(unittest.TestCase):
    def test_public_contract_matches_real_empty_stale_and_recent_responses(self):
        base = {"deviceId": "node-01", "gatewayId": "gw-01", "stale": False, "sample": {
            "ts": 1795000000000, "source": "live", "gatewayId": "gw-01", "sensorValid": True,
            "readings": {"temperatureC": 21.5, "humidityPct": 42}
        }}
        for rows in ([], [base], [dict(base, stale=True, sample=None)]):
            self.assertTrue(cloud.public_payload({"devices": rows}))
        self.assertFalse(cloud.public_payload({"devices": [base, base]}))
        self.assertFalse(cloud.public_payload({"devices": [], "ownerSub": "PRIVATE"}))
        for key, value in (("sensorValid", False), ("state", "PRIVATE"), ("ts", True), ("ts", float("nan")),
                           ("readings", {"humidityPct": 101}), ("readings", {"temperatureC": {"private": True}})):
            row = deepcopy(base)
            row["sample"][key] = value
            with self.subTest(key=key, value=value):
                self.assertFalse(cloud.public_payload({"devices": [row]}))

    def test_empty_public_response_passes_but_network_http_cors_or_body_errors_fail(self):
        expected_origin = [cloud.PRODUCTION_ORIGIN]
        ok_public = (200, {"devices": []}, None, expected_origin)
        ok_private = (401, {"message": "Unauthorized"}, None, [])
        for public, private, code in (
            (ok_public, ok_private, 0),
            ((None, None, "network_error", []), ok_private, 1),
            ((404, {"message": "Not found"}, None, expected_origin), ok_private, 1),
            ((200, {"devices": []}, None, []), ok_private, 1),
            ((200, {"devices": []}, None, ["*"]), ok_private, 1),
            ((200, {"devices": []}, None, expected_origin * 2), ok_private, 1),
            ((200, {"devices": [], "ownerSub": "PRIVATE"}, None, expected_origin), ok_private, 1),
            (ok_public, (401, {"message": "Denied", "devices": ["PRIVATE"]}, None, []), 1),
            (ok_public, (200, {"devices": []}, None, []), 1),
        ):
            with self.subTest(public=public, private=private):
                responses = {"/public/readings": public, "/devices": private}
                with contextlib.redirect_stdout(io.StringIO()) as report:
                    self.assertEqual(code, cloud.check_release(responses.__getitem__))
                self.assertNotIn("PRIVATE", report.getvalue())
                if code == 0:
                    self.assertIn("0 with recent measurements", report.getvalue())

    def test_release_mode_sends_only_two_unauthenticated_gets_and_never_prompts(self):
        def reply(request, timeout):
            self.assertEqual("GET", request.method)
            self.assertIsNone(request.data)
            self.assertIsNone(request.get_header("Authorization"))
            self.assertEqual(cloud.PRODUCTION_ORIGIN, request.get_header("Origin"))
            self.assertEqual(10, timeout)
            headers = Message()
            headers.add_header("Access-Control-Allow-Origin", cloud.PRODUCTION_ORIGIN)
            if request.full_url == cloud.API + "/devices":
                raise HTTPError(request.full_url, 401, "Unauthorized", headers,
                                io.BytesIO(b'{"message":"Unauthorized"}'))
            self.assertEqual(cloud.API + "/public/readings", request.full_url)
            response = io.BytesIO(b'{"devices":[]}')
            response.code = 200
            response.headers = headers
            return response

        with patch.object(cloud, "hidden_token") as token_prompt, \
                patch.object(cloud, "save_report") as write_report, \
                patch.object(cloud, "build_opener") as opener, contextlib.redirect_stdout(io.StringIO()):
            opener.return_value.open.side_effect = reply
            self.assertEqual(0, cloud.main(["--release"]))
            self.assertEqual(2, opener.return_value.open.call_count)
            token_prompt.assert_not_called()
            write_report.assert_not_called()
        with self.assertRaises(ValueError):
            cloud.Transport().release_read("/assistant")


if __name__ == "__main__":
    unittest.main()

import base64
import json
import os
import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import recovery_admin
from build_template import template


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {"CLIENT_ID": "client", "ADMIN_SUB": "admin"})
        env.start()
        self.addCleanup(env.stop)
        self.db = Mock()
        self.db.scan.return_value = {"Items": []}
        mock = patch("recovery_admin.table", return_value=self.db)
        self.table = mock.start()
        self.addCleanup(mock.stop)
        self.event = {
            "routeKey": "GET /admin/recovery",
            "requestContext": {
                "authorizer": {
                    "jwt": {
                        "claims": {
                            "sub": "admin",
                            "client_id": "client",
                            "token_use": "access",
                        }
                    }
                }
            },
        }

    def call(self):
        r = recovery_admin.handler(self.event, None)
        self.assertEqual(r["headers"]["cache-control"], "no-store")
        return r["statusCode"], json.loads(r["body"])

    def test_unauthenticated_wrong_client_and_id_tokens_denied_before_reads(self):
        claims = self.event["requestContext"]["authorizer"]["jwt"]["claims"]
        for key, value in [("sub", ""), ("client_id", "other"), ("token_use", "id")]:
            with patch.dict(claims, {key: value}):
                self.assertEqual(self.call()[0], 401)
        self.table.assert_not_called()

    def test_nonadmin_cannot_use_groups_or_query_to_promote_self(self):
        self.event["requestContext"]["authorizer"]["jwt"]["claims"].update(
            sub="other", email="q1x@arizona.edu", **{"cognito:groups": ["admin"]}
        )
        self.event["queryStringParameters"] = {"admin": "true"}
        self.assertEqual(self.call()[0], 403)
        self.table.assert_not_called()

    def test_blank_admin_and_missing_client_configuration_fail_closed(self):
        with patch.dict(os.environ, {"ADMIN_SUB": ""}):
            self.assertEqual(self.call()[0], 403)
        with patch.dict(os.environ, {"CLIENT_ID": ""}):
            self.assertEqual(self.call()[0], 401)
        self.table.assert_not_called()

    def test_wrong_route_never_reads(self):
        self.event["routeKey"] = "POST /admin/recovery"
        self.assertEqual(self.call()[0], 404)
        self.table.assert_not_called()

    def test_empty_results_not_fabricated(self):
        code, body = self.call()
        self.assertEqual(code, 200)
        self.assertEqual(body["records"], [])
        self.assertIsNone(body["nextToken"])
        self.assertEqual(self.db.scan.call_args.kwargs["Limit"], 50)
        self.assertTrue(self.db.scan.call_args.kwargs["ConsistentRead"])
        self.assertIn("ProjectionExpression", self.db.scan.call_args.kwargs)
        self.db.scan.assert_called_once()

    def test_projection_counts_sorting_and_next_page(self):
        self.db.scan.return_value = {
            "Items": [
                {
                    "batchId": "old",
                    "part": 1,
                    "parts": 1,
                    "gatewayId": "gw-mock",
                    "processedAt": Decimal(100),
                    "accepted": Decimal(3),
                    "rejected": [{"secret": "not-exposed"}] * 50,
                    "ownerSub": "private",
                    "droppedCount": Decimal(2),
                },
                {
                    "batchId": "new",
                    "part": 1,
                    "parts": 2,
                    "processedAt": 200,
                    "rejected": [],
                },
            ],
            "LastEvaluatedKey": {"batchId": "cursor", "part": Decimal(2)},
        }
        code, body = self.call()
        self.assertEqual(code, 200)
        self.assertEqual(body["records"][0]["batchId"], "new")
        row = body["records"][1]
        self.assertEqual(row["accepted"], 3)
        self.assertEqual(row["recordedRejections"], 50)
        self.assertTrue(row["rejectionsMayBeTruncated"])
        self.assertEqual(row["droppedCount"], 2)
        self.assertNotIn("private", str(body))
        self.assertNotIn("not-exposed", str(body))
        self.event["queryStringParameters"] = {"nextToken": body["nextToken"]}
        self.call()
        self.assertEqual(
            self.db.scan.call_args.kwargs["ExclusiveStartKey"],
            {"batchId": "cursor", "part": 2},
        )

    def test_malformed_and_extra_cursor_fields_rejected(self):
        for key in (
            {"batchId": "x", "part": True},
            {"batchId": "x", "part": 1, "table": "other"},
            {"batchId": "", "part": 1},
            {"batchId": "x", "part": 0},
            [],
        ):
            self.event["queryStringParameters"] = {
                "nextToken": base64.b64encode(json.dumps(key).encode()).decode()
            }
            self.assertEqual(self.call()[0], 400)
        for params in (
            {"nextToken": "%%%bad"},
            {"nextToken": "a" * 4097},
            {"limit": "100000"},
            {"nextToken": ""},
        ):
            self.event["queryStringParameters"] = params
            self.assertEqual(self.call()[0], 400)
        self.table.assert_not_called()

    def test_read_failure_does_not_return_demo_or_private_errors(self):
        self.db.scan.side_effect = RuntimeError("secret")
        code, body = self.call()
        self.assertEqual(code, 503)
        self.assertNotIn("secret", str(body))
        self.assertNotIn("records", body)

    def test_invalid_numbers_and_missing_counts_remain_unknown(self):
        for value in (
            True,
            -1,
            Decimal("NaN"),
            Decimal("Infinity"),
            Decimal("1.5"),
            9007199254740992,
            "12",
        ):
            self.assertIsNone(recovery_admin.number(value))
        row = recovery_admin.public_record({"accepted": True, "rejected": "invalid"})
        self.assertIsNone(row["accepted"])
        self.assertIsNone(row["recordedRejections"])

    def test_stage_waits_for_every_route_with_specific_settings(self):
        resources = template()["Resources"]
        stage = resources["Stage"]
        routes = {name: resource["Properties"]["RouteKey"]
                  for name, resource in resources.items()
                  if resource["Type"] == "AWS::ApiGatewayV2::Route"}
        dependencies = stage.get("DependsOn", [])
        keys = {routes[name] for name in dependencies}
        self.assertEqual(keys, set(stage["Properties"]["RouteSettings"]))
        self.assertEqual(keys, {"POST /assistant", "GET /admin/recovery"})

    def test_infrastructure_is_read_only_disabled_by_default_and_scoped(self):
        spec = template()
        r = spec["Resources"]
        self.assertEqual(spec["Parameters"]["AdminUserSub"]["Default"], "")
        self.assertEqual(
            r["RecoveryFunction"]["Properties"]["Environment"]["Variables"][
                "ADMIN_SUB"
            ],
            {"Ref": "AdminUserSub"},
        )
        statements = r["RecoveryRole"]["Properties"]["Policies"][0]["PolicyDocument"][
            "Statement"
        ]
        actions = {a for s in statements for a in s["Action"]}
        self.assertEqual(
            actions, {"dynamodb:Scan", "logs:CreateLogStream", "logs:PutLogEvents"}
        )
        self.assertEqual(
            statements[0]["Resource"]["Fn::Sub"],
            "arn:${AWS::Partition}:dynamodb:${AWS::Region}:${AWS::AccountId}:table/mis_recovery_log",
        )
        self.assertEqual(r["RecoveryRoute"]["Properties"]["AuthorizationType"], "JWT")
        self.assertTrue(
            r["RecoveryPermission"]["Properties"]["SourceArn"]["Fn::Sub"].endswith(
                "/*/GET/admin/recovery"
            )
        )
        rendered = Path(__file__).resolve().parents[1] / "read-api.template.json"
        self.assertEqual(json.loads(rendered.read_text()), spec)
        self.assertLessEqual(rendered.stat().st_size, 1048576)

    def test_calendar_merges_scan_pages_before_sorting_and_pages_without_duplicates(self):
        self.event["queryStringParameters"]={"start":"0","end":"100","gateway":"gw-01"}
        def row(i):
            return {"batchId":f"b{i:02}", "part":1, "processedAt":10, "gatewayId":"gw-01"}
        self.db.scan.side_effect=[
            {"Items":[row(i) for i in range(30)],"LastEvaluatedKey":{"batchId":"b29","part":1}},
            {"Items":[row(i) for i in range(30,60)]},
        ]*2
        code, first=self.call()
        self.assertEqual(code,200)
        self.assertEqual([x["batchId"] for x in first["records"]],[f"b{i:02}" for i in reversed(range(10,60))])
        self.event["queryStringParameters"]["before"]=first["nextToken"]
        code, second=self.call()
        self.assertEqual(code,200)
        self.assertEqual([x["batchId"] for x in second["records"]],[f"b{i:02}" for i in reversed(range(10))])
        self.assertIsNone(second["nextToken"])
        self.assertIn("#f3 = :gateway",self.db.scan.call_args.kwargs["FilterExpression"])
        self.event["queryStringParameters"]["gateway"]="gw-mock"
        self.assertEqual(self.call()[0],400)

    def test_calendar_scan_budget_returns_no_partial_ordering(self):
        self.event["queryStringParameters"]={"start":"0","end":"100"}
        self.db.scan.return_value={"Items":[],"LastEvaluatedKey":{"batchId":"next","part":1}}
        code, data=self.call()
        self.assertEqual(code,422)
        self.assertNotIn("records",data)
        self.assertEqual(self.db.scan.call_count,10)


if __name__ == "__main__":
    unittest.main()

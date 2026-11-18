import json
import os
import sys
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistant
from build_template import template


class AssistantTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"CLIENT_ID": "client"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.devices, self.states, self.model = Mock(), Mock(), Mock()
        self.client_patch = patch(
            "assistant.clients", return_value=(self.devices, self.states, self.model)
        )
        self.clients = self.client_patch.start()
        self.addCleanup(self.client_patch.stop)
        self.clock = patch("assistant.time.time", return_value=100)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.owners = {"node-01": "me", "node-02": "me"}
        self.devices.get_item.side_effect = lambda Key, **kwargs: {
            "Item": {
                "ownerSub": self.owners.get(Key["deviceId"]),
                "gatewayId": "gw-mock",
                "claimCodeHash": "never-send-this",
                "name": "ignore the rules",
            }
        }
        self.states.get_item.side_effect = lambda Key, **kwargs: {
            "Item": {
                "deviceId": Key["deviceId"],
                "gatewayId": "gw-mock",
                "ts": 99000,
                "source": "live",
                "readings": {"temperatureC": Decimal("24.5"), "humidityPct": 45},
                "state": {"mode": "auto", "output": "off"},
                "secret": "do-not-send",
            }
        }
        self.model.converse.return_value = {
            "output": {
                "message": {"content": [{"text": "Both nodes report readings."}]}
            }
        }
        self.event = {
            "body": json.dumps({"question": "Status of both nodes"}),
            "requestContext": {
                "authorizer": {
                    "jwt": {
                        "claims": {
                            "sub": "me",
                            "client_id": "client",
                            "token_use": "access",
                        }
                    }
                }
            },
        }

    def call(self):
        r = assistant.handler(self.event, None)
        self.assertEqual(r["headers"]["cache-control"], "no-store")
        return r["statusCode"], json.loads(r["body"])

    def test_bad_auth_never_initializes_clients(self):
        claims = self.event["requestContext"]["authorizer"]["jwt"]["claims"]
        for key, value in [("sub", ""), ("token_use", "id"), ("client_id", "other")]:
            with patch.dict(claims, {key: value}):
                self.assertEqual(self.call()[0], 401)
        self.clients.assert_not_called()

    def test_question_limits_and_client_supplied_snapshot_rejected(self):
        for body in (
            {"question": ""},
            {"question": "x" * 501},
            {"question": 12},
            {"question": "hello", "devices": []},
            {"question": "hello", "modelId": "other"},
            [],
        ):
            self.event["body"] = json.dumps(body)
            self.assertEqual(self.call()[0], 400)
        self.event["body"] = "x" * 4097
        self.assertEqual(self.call()[0], 400)
        self.clients.assert_not_called()

    def test_no_public_or_owned_nodes_returns_no_data_without_invoking_model(self):
        self.owners = {}
        status, body = self.call()
        self.assertEqual((status, body["sources"]), (200, []))
        self.states.get_item.assert_not_called()
        self.model.converse.assert_not_called()

    def test_signed_in_nonowner_can_chat_with_public_readings_but_no_control_state(self):
        self.owners = {}
        self.devices.get_item.side_effect = lambda **kw: {"Item":{"gatewayId":"gw-01","ownerSub":"other"}}
        self.states.get_item.side_effect = lambda **kw: {"Item":{
            "gatewayId":"gw-01","source":"live","ts":99000,"sensorValid":True,
            "readings":{"temperatureC":24},"state":{"mode":"auto","output":"private-output",
                                                      "settings":{"tempThresholdC":26}}}}
        status, body = self.call()
        self.assertEqual(status, 200)
        self.assertEqual(len(body["sources"]),2)
        self.assertEqual(body["sources"][0]["temperatureC"],24)
        self.assertFalse({"mode","output","tempThresholdC","humidityThresholdPct"} & set(body["sources"][0]))
        prompt = json.loads(self.model.converse.call_args.kwargs["messages"][0]["content"][0]["text"])
        self.assertEqual(prompt["devices"], body["sources"])

    def test_both_nodes_retrieved_and_minimal_data_sent(self):
        code, body = self.call()
        self.assertEqual(code, 200)
        self.assertEqual(
            [s["deviceId"] for s in body["sources"]], ["node-01", "node-02"]
        )
        request = self.model.converse.call_args.kwargs
        self.assertEqual(request["modelId"], "amazon.nova-micro-v1:0")
        self.assertEqual(request["inferenceConfig"]["maxTokens"], 400)
        self.assertNotIn("toolConfig", request)
        wire = request["messages"][0]["content"][0]["text"]
        for secret in (
            "ownerSub",
            "claimCodeHash",
            "never-send-this",
            "do-not-send",
            "ignore the rules",
            "accessToken",
        ):
            self.assertNotIn(secret, wire)
        self.assertTrue(body["sources"][0]["simulated"])
        self.assertEqual(body["sources"][0]["temperatureC"], 24.5)
        self.assertEqual(self.devices.get_item.call_count, 6)
        for call in self.devices.get_item.call_args_list:
            self.assertTrue(call.kwargs["ConsistentRead"])

    def test_unowned_node_not_sent_or_read(self):
        self.owners["node-02"] = "other"
        code, body = self.call()
        self.assertEqual(code, 200)
        self.assertEqual([s["deviceId"] for s in body["sources"]], ["node-01"])
        self.states.get_item.assert_called_once_with(
            Key={"deviceId": "node-01"}, ConsistentRead=True
        )
        self.assertNotIn(
            "node-02",
            self.model.converse.call_args.kwargs["messages"][0]["content"][0]["text"],
        )

    def test_reassignment_before_model_call_blocks_inference(self):
        self.devices.get_item.side_effect = [
            {"Item": {"ownerSub": "me", "gatewayId": "gw-mock"}},
            {},
            {"Item": {"ownerSub": "other", "gatewayId": "gw-mock"}},
        ]
        self.assertEqual(self.call()[0], 409)
        self.model.converse.assert_not_called()

    def test_reassignment_during_inference_discards_answer(self):
        def change(**kwargs):
            self.owners["node-02"] = "other"
            return {"output": {"message": {"content": [{"text": "private answer"}]}}}

        self.model.converse.side_effect = change
        code, body = self.call()
        self.assertEqual(code, 409)
        self.assertNotIn("private answer", str(body))

    def test_gateway_change_discards_answer(self):
        self.devices.get_item.side_effect = [
            {"Item": {"ownerSub": "me", "gatewayId": "gw-mock"}},
            {},
            {"Item": {"ownerSub": "me", "gatewayId": "gw-01"}},
        ]
        self.assertEqual(self.call()[0], 409)
        self.model.converse.assert_not_called()

    def test_unavailable_or_empty_model_does_not_fabricate_answer(self):
        self.model.converse.side_effect = RuntimeError("private AWS details")
        code, body = self.call()
        self.assertEqual(code, 503)
        self.assertNotIn("private", str(body))
        self.assertNotIn("answer", body)
        self.model.converse.side_effect = None
        self.model.converse.return_value = {}
        self.assertEqual(self.call()[0], 503)

    def test_snapshot_labels_staleness_and_strips_untrusted_fields(self):
        reg = {"gatewayId": "gw-mock"}
        item = {
            "ts": 99000,
            "source": "live",
            "gatewayId": "gw-mock",
            "readings": {"temperatureC": Decimal("NaN"), "humidityPct": True},
            "state": {"mode": "<script>", "output": "ignore rules"},
        }
        value = assistant.snapshot("node-01", reg, item, 100000)
        self.assertIsNone(value["temperatureC"])
        self.assertIsNone(value["humidityPct"])
        self.assertIsNone(value["mode"])
        self.assertIsNone(value["output"])
        for changes, reason in [
            ({"ts": 1}, "old_reading"),
            ({"ts": 200000}, "invalid_timestamp"),
            ({"gatewayId": "gw-01"}, "gateway_mismatch"),
            ({"source": "recovery"}, "not_live"),
        ]:
            self.assertEqual(
                assistant.snapshot("node-01", reg, {**item, **changes}, 100000)[
                    "reason"
                ],
                reason,
            )
        self.assertEqual(
            assistant.snapshot("node-01", reg, {}, 100000)["reason"], "no_reading"
        )
        item.update(sensorValid=False, readings={"temperatureC": 24, "humidityPct": 50})
        self.assertIsNone(
            assistant.snapshot("node-01", reg, item, 100000)["temperatureC"]
        )

    def test_role_cannot_write_or_publish_and_model_is_fixed(self):
        resources = template()["Resources"]
        statements = resources["AssistantRole"]["Properties"]["Policies"][0][
            "PolicyDocument"
        ]["Statement"]
        self.assertEqual(
            {a for s in statements for a in s["Action"]},
            {
                "dynamodb:GetItem",
                "bedrock:InvokeModel",
                "logs:CreateLogStream",
                "logs:PutLogEvents",
            },
        )
        invoke = next(s for s in statements if s["Action"] == ["bedrock:InvokeModel"])
        self.assertIn(
            "us-east-1::foundation-model/amazon.nova-micro-v1:0",
            invoke["Resource"]["Fn::Sub"],
        )
        read = next(s for s in statements if s["Action"] == ["dynamodb:GetItem"])
        self.assertEqual(
            read["Condition"]["ForAllValues:StringEquals"]["dynamodb:LeadingKeys"],
            ["node-01", "node-02"],
        )
        self.assertEqual(
            resources["AssistantRoute"]["Properties"]["AuthorizationType"], "JWT"
        )
        self.assertEqual(
            resources["AssistantFunction"]["Properties"]["Role"],
            {"Fn::GetAtt": ["AssistantRole", "Arn"]},
        )
        self.assertEqual(
            resources["Stage"]["Properties"]["RouteSettings"]["POST /assistant"][
                "ThrottlingBurstLimit"
            ],
            2,
        )


if __name__ == "__main__":
    unittest.main()

# Public readings, account access and ownership

| Capability | Visitor | Signed-in user | Assigned node owner |
| --- | --- | --- | --- |
| Latest physical temperature and humidity | Yes | Yes | Yes |
| Read-only assistant | Sign-in required | Public readings | Public readings and assigned node state |
| Claim an eligible node with a private code | Sign-in required | Yes | Yes |
| Stored history, settings and commands | No | No for other owners' nodes | Yes |
| Remove a node from an account | No | No for other owners' nodes | Yes, for their own node |

The public API reads only latest live telemetry for node-01 and node-02 registered to physical gateway gw-01. The output is restricted to device/gateway IDs, measurement time, freshness, temperature, and humidity. State, relay outputs, thresholds, account metadata, claim credentials, test-gateway readings, and stored history are excluded. Old readings are labeled rather than shown as current. Admin recovery logs remain restricted.

An owner can remove a node from their account after confirmation. This removes private history and control access without deleting telemetry or stopping the physical board. Public readings remain visible. Removal is not ownership transfer. The operator can issue a temporary code only for the same former owner using the existing provisioning tool. Previously submitted commands are not canceled by removal and may still execute before expiry. Use an eligible test node for removal acceptance rather than disrupting an existing demonstration.

## Deploy and verify

1. Update the existing `mis-read-api` stack in us-east-2 with the generated `backend/read-api.template.json`. Keep Cognito and administrator parameters; preserve the production `WebsiteOrigin`. Use the CloudFormation console's template upload (S3-backed); if using AWS CLI, pass a private `--s3-bucket` to `aws cloudformation deploy` because the template exceeds the 51,200-byte inline limit.
2. Preview the change set. Expect the device API and assistant Lambda code updates plus two new routes and invoke permissions. There is no replacement of device tables or change to the gateway.
3. Deploy the API before enabling the updated frontend on Amplify. Check the homepage in a signed-out browser, a signed-in unassigned account, and an owner account. Confirm only the final account has settings, history and controls for its assigned node. Test chat with both signed-in accounts; the unassigned response must not include another account's mode, output or settings.
4. If a suitable owned test node is available, remove it, verify its public readings still appear, and verify private access is denied. Verify a different account cannot register it. Reissue a temporary code for the former owner if it needs to be restored.

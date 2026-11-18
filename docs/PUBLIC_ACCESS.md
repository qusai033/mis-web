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

1. Keep the current Amplify production release live while making a backend change. Update the existing `mis-read-api` stack in us-east-2 with the reviewed, generated `backend/read-api.template.json`. Preserve the Cognito and administrator parameters and the exact `WebsiteOrigin`, `https://main.dc7evz86u1m4w.amplifyapp.com` (no trailing slash). Use the console's template upload or a private `--s3-bucket` with `aws cloudformation deploy` because the template exceeds the inline size limit. Review the change set before executing. Wait for the stack itself to reach `UPDATE_COMPLETE`; a change set in `CREATE_COMPLETE` is only ready to execute. For a frontend-only release, skip the stack update.
2. Before merging a frontend change that Amplify auto-builds, run the anonymous production check from the repository root:

   ```bash
   python3 tools/check_cloud_access.py --release
   ```

   It sends only two read-only GET requests, both with the production website's `Origin` header. It requires HTTP 200, the exact CORS origin and the public-only payload for `/public/readings`, and an error-only HTTP 401 for `/devices`. Exit code 0 means both checks passed. An empty list or no recent sensor measurements can pass; a missing route, network failure, wrong CORS or private data fails with exit code 1. The check needs no credentials and prints no response bodies or readings.
3. On failure, hold the frontend release. If the stack did not finish, read its events; if the route is missing, verify the API in the existing stack; if CORS fails, compare `WebsiteOrigin` with the exact production URL. If the public contract fails or anonymous access changes, restore the last known-good backend configuration with a reviewed change set. Rerun after the fix. If the new frontend already went live and the previous build still matches the working backend, redeploy that last known-good frontend build while resolving the API issue.
4. After the check passes, release the frontend through Amplify and wait for the production build to finish. Open the homepage and dashboard in a private browser window. Confirm readings display or show a clear empty/stale state, and no private controls appear. Rerun the release check if the browser reports an API error; also confirm that Amplify built the expected commit with the production API URL. A passing API check does not verify the browser build or sensor health.

For broader acceptance, check a signed-in unassigned account and an owner account. Confirm only the owner has settings, history and controls for the assigned node. Test chat with both signed-in accounts; an unassigned account should not see another account's mode, output or settings. If a suitable owned test node is available, remove it, verify that its public readings remain and private access is denied, and verify a different account cannot claim it.

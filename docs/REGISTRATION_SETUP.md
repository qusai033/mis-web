# Register a node through the website

Deploy backend first, then merge the feature/node-registration PR into the current hosted branch. No existing assignments change merely by deploying.

```bash
unzip mis-web-feature-node-registration.zip
cd mis-web-feature-node-registration
aws cloudformation deploy --stack-name mis-read-api \
  --template-file backend/read-api.template.json \
  --parameter-overrides WebsiteOrigin=https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com \
  --capabilities CAPABILITY_IAM --region us-east-2 --no-cli-pager
```

After success, mark the PR ready, merge and wait for Amplify. Sign in to the AWS dashboard and expand Add a node to your account. Enter its ID and private claim code. On success, refresh readings if the ownership index has not caught up yet.

## Provisioning codes

Only an AWS administrator runs tools/prepare_claim.py. Codes have 256 bits of entropy, expire after one hour, and are stored only as SHA-256 hashes in mis_devices. A successful claim atomically requires no owner, the matching unexpired hash and a supported gateway; it sets ownerSub and consumes the hash/expiry. API responses never expose these fields. The browser keeps the code only in the input and clears it on success or route exit. Never commit codes, capture them in screenshots, or share them in chat. Existing API throttling applies; there is no separate per-user attempt counter.

For an existing unowned registry node:

```bash
python3 tools/prepare_claim.py --device node-02
```

The script refuses owned nodes. Both project nodes are currently assigned, so the above refusal is expected. Do not remove ownership merely to run an unrelated test.

## Explicit same-account demonstration with existing node-02

This optional step temporarily removes node-02 from your dashboard, while preserving gateway assignment, history and latest state. Run only when ready to immediately register it again using the SAME account. It does not interrupt telemetry or node-01.

```bash
python3 tools/prepare_claim.py --device node-02 \
  --reclaim-own-node 21fb9560-6001-70b6-4536-451e92c3d25e
```

Copy the printed code privately into Add a node on your main account. Confirm node-02 reappears and controls/history work. The conditional provisioning write refuses a different owner. If you leave before claiming or the code expires, generate a new code with the unowned command and complete registration. Reissuing a code invalidates the earlier code. A lost success response can be retried by the same owner without another write.

This demo is not an ownership-transfer system: current owners can see existing history. Do not hand a previously used node to an unrelated account until the team decides how historical access should be handled. Releasing an assignment cannot cancel commands already delivered to the gateway; perform the demo with no outstanding commands.

## Acceptance checks

1. Main-account same-account demonstration succeeds, device appears separately, latest/history still display.
2. Wrong code on an available node returns generic 409; expired and already-owned nodes use the same error.
3. Another account cannot claim an assigned node, even if it has an old code; no transfer endpoint exists.
4. Without an access token the registration route returns 401. ID tokens are rejected.
5. Repeat a successful request as the owning account: 200 alreadyRegistered; no ownership change.
6. Verify mobile layout at 360px, tablet and desktop: labels visible, code input contained, submit feedback readable, controls target only selected node.

Local tests cover auth, request shape, conditional write guards, conflicts, secret omission, retry semantics and UI disposal. Live registration, expired-code and cross-account command tests remain pending deployment. Never log request bodies in API access logs: they contain claim codes.

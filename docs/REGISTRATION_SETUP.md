# Register a node through the website

Deploy the reviewed backend template to the existing `mis-read-api` stack with its current production parameters before enabling the frontend on Amplify `main`. Keep the exact production WebsiteOrigin and existing AdminUserSub. No DynamoDB schema migration is required; the new fields are optional on existing rows.

## First-time pairing card

1. An AWS operator confirms that the registry row is an available, **never previously assigned** physical node attached to `gw-01`. Do not release an existing owner to test this flow. An old, unowned row without ownership evidence is not eligible for operator use.
2. From the repository checkout, run privately: `python3 tools/prepare_claim.py --device node-02 --pairing-card`. This stores only a hash. Transfer the printed code to the kit in a sealed card, either as text or a QR that encodes only the code, not a URL. Do not save it in Git, logs, or shared screenshots.
3. The recipient signs in, opens **Add a node to your account**, selects the ID printed on the kit and enters the private pairing code. A concurrent claim can only assign one owner. Refresh readings if the new assignment takes time to appear.
4. If an unused card is lost or compromised, verify the node and run `--revoke-pairing-card` before preparing a replacement. A card is valid until consumed or revoked. An already claimed node is not recoverable using its old card; there is no ownership-transfer route.
5. For live acceptance, use a never-assigned physical test node: sign in with two accounts, claim it from the intended first account, verify readings, then confirm the second account cannot replay the card or read the node. Do not use an already-owned production node for this check.

Temporary one-hour codes still work. The tool refuses to issue a temporary code while an unused pairing card is active. A same-account demonstration code is tied to the original owner, including when an expired code is reissued. If a registry row is marked previously assigned but has no verified prior-owner binding, the backend rejects its unbound code and the tool refuses to issue another. Have an operator verify the former owner's identity before restoring a binding. An unmarked legacy row may lack ownership evidence, so verify first-time eligibility independently.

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

Local tests cover auth, request shape, conditional write guards, conflicts, secret omission, retry semantics and UI disposal. Earlier temporary-code registration was demonstrated. Pairing-card rollout and two-account acceptance remain pending. Never log request bodies in API access logs: they contain claim codes.

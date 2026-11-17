# Proposed self-service registration and transfer (#24)

Decision requested: approve a sealed per-device QR secret for first claim, recipient-bound invitations for transfer, and no access to pre-transfer measurements. This proposal does not change current one-time claim codes. The Nano has no secure local pairing UI and BLE is unbonded; an advertised node ID or BLE presence does not prove ownership.

| Risk | Proposed control |
| --- | --- |
| Guessing or enumerating devices | Provision a high-entropy per-device secret once, as a concealed QR/recovery card. Store only a digest. Accept claims only for eligible unowned nodes, with generic errors and per-account/device rate limits. |
| Stolen or photographed QR | The QR is a possession credential until consumed; do not print it externally. Revoke compromised never-claimed secrets through verified support. A consumed secret can never take over an owned node. |
| Replay and simultaneous claims | Conditionally consume the secret and set ownership and ownership epoch in one DynamoDB update. Require a signed-in account and protect retries from performing another write. |
| Unauthorized transfer | Owner starts a short-lived server invitation bound to an explicit verified recipient account. Owner can cancel before acceptance. Accept only when owner, recipient, epoch, expiry, and single-use token all match. No public release endpoint. |
| Previous owner history and commands | Record an ownership cutover instant and gate latest state, history (including delayed recovery), commands, and assistant snapshots by the current ownership epoch. Check authorization again before responding. Drain/expire outstanding commands before cutover; until the command path can enforce epoch across dispatch, keep transfer disabled. |
| Lost device or account | Existing owner can revoke an invitation. Support recovery requires verified ownership; no identifier-only reclaim or automatic bypass. |
| Secrets in logs | Never log claim or invitation bodies, include secrets in URLs, or ship them in frontend source. |

Migration: keep existing assignments intact and existing claim route available. Enroll only newly provisioned unowned nodes initially. Existing history must be assigned a clear ownership boundary; if its provenance cannot be proven, deny it after transfer. Backfill the ownership fields before enabling the transfer API. Existing owners should keep their current access until transfer, and late samples must use the original measurement timestamp for access filtering.

Required checks before rollout: concurrent claims, wrong recipient, expired/used/canceled invitation, old-owner requests and in-flight commands, delayed recovery from before cutover, tampered date/cursor, same-account retry, and a two-account physical acceptance test. Registration remains on the current flow until the pairing and privacy policy are approved.

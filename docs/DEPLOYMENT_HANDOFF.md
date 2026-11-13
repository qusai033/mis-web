# Deployment and operator handoff

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

This guide describes the existing project deployment, not an instruction to recreate infrastructure. Last reviewed October 28, 2026. The final new-account bootstrap is incomplete until the existing tables, IoT roles/rules, Cognito configuration, EC2 setup and deployed recovery handler are captured as reproducible source/configuration.

## Service map

| Item | Current identifier |
| --- | --- |
| Website | https://codex-cognito-account-access.dc7evz86u1m4w.amplifyapp.com |
| API | https://7uq96w2gx0.execute-api.us-east-2.amazonaws.com |
| API stack | mis-read-api |
| Latest-state stack | mis-live-state |
| Monitoring stack | mis-monitoring |
| Cognito pool | us-east-2_vIVsbw3Wy |
| Browser client (no secret) | 1fno7cq38bkb7ruf28844afd3u |
| Recovery Lambda | mis-recovery-ingest |
| IoT endpoint | a2ds20sjbhaenl-ats.iot.us-east-2.amazonaws.com |
| EC2 instance | i-080224255cc1dacdf / DHTS-Server-Testing |
| EC2 service / source | mis-mock-gateway / /home/ubuntu/gateway/mock_gateway.py |
| Physical gateway | gw-01 (cutover pending) |
| Admin subject configured for recovery UI | 21fb9560-6001-70b6-4536-451e92c3d25e |

Identifiers are configuration, not login credentials. Most services are in us-east-2; Bedrock runtime is us-east-1. The browser client must remain secretless. AWS account email, SNS subscription email, Cognito login and device ownership are separate concepts: receiving alerts does not assign a node or make a user an administrator.

## Maintain the current environment

1. Work from the merged hosted branch or a reviewed feature branch based on it. Read the relevant feature guide before deployment.
2. Confirm the CloudShell folder actually contains `backend/build_template.py` and `backend/read-api.template.json`. A downloaded ZIP on your laptop is not yet a CloudShell file. Upload it first, check its real name, extract, and enter the extracted folder; stop after any failed command.
3. Generate the template from Python source. Stage must depend on AssistantRoute and RecoveryRoute before configuring per-route throttles. Never redeploy a pre-fix PR 11/12 ZIP.
4. Update the existing `mis-read-api` stack in us-east-2 with the correct WebsiteOrigin and AdminUserSub. See [recovery setup](RECOVERY_SETUP.md) for the exact command. Do not create a duplicate API or replace working tables.
5. Confirm stack success before relying on frontend changes. “No changes to deploy” only means template/parameters match; exercise actual endpoints as well.
6. Merge reviewed frontend work into the hosted branch and let Amplify finish. Verify sign-in, both nodes, controls/history, assistant and admin/non-admin behavior.
7. Update the validation record with actual results, not just a successful build or merge.

For future source builds use npm ci, npm test, npm run lint, npm run build, and the backend unittest suite as documented in README. These checks need the complete source tree and installed development tools; documentation-only edits do not require an AWS deployment.

## Feature guides

- [Accounts](AUTH_SETUP.md): current Cognito pool/client and browser account flows.
- [Dashboard](LIVE_DASHBOARD.md), [controls](CONTROL_SETUP.md), [history](HISTORY_SETUP.md): ownership-enforced API routes.
- [Registration](REGISTRATION_SETUP.md): private one-hour claim codes and optional same-account demonstration. Do not delete existing assignments merely to test unrelated features.
- [Ordered latest state](LIVE_STATE_SETUP.md): conditional writer; preserve history action and Lambda invoke permission.
- [Assistant](ASSISTANT_SETUP.md): Nova Micro model access, region, charges and limitations.
- [Recovery administration](RECOVERY_SETUP.md): exact administrator-subject allowlist, pagination and Stage rollback repair.
- [Monitoring](MONITORING_SETUP.md), [freshness](FRESHNESS_SETUP.md): alarm/SNS setup and checks. Preserve the confirmed SNS subscription address when updating.

Historical guides may name their original feature ZIP. For an existing deployment use the latest consolidated template, not those old ZIPs; the current template includes newer routes/resources and the dependency fix.

## Troubleshooting decisions

| Symptom | First check / interpretation |
| --- | --- |
| Unable to sign in | Website Cognito account/client, reset flow and actual Cognito error; an LLM deployment does not reset passwords |
| Signed in but no devices | ownerSub for that same Cognito subject; do not confuse an alert email with the owning account |
| Stale or wrong-gateway reading | Gateway publisher and registry mapping; dashboard threshold is 30 seconds |
| Command published but unconfirmed | Matching live lastCmd, target gateway/node and expiry; do not blindly resend under a new request ID |
| Assistant unavailable | Its separate Lambda/model access; frontend has no fabricated fallback |
| Admin denied | Expected for ordinary accounts; check AdminUserSub only for the intended administrator |
| No recovery rows | Actual ingest/log writes and pagination; no row is fabricated when empty |
| Stage route missing during deployment | Confirm the dependency fix and stack events; see recovery procedure before another update |
| ZIP/template not found | Upload/path/folder problem; do not continue running deployment commands from home without the source |

Never skip arbitrary rollback resources. For the documented incident only Stage failed rollback; it was skipped, then its baseline configuration was checked before the corrected deployment. Preserve that distinction from a future unrelated failure.

## Final consolidation and source completeness

Before moving hosting to main, review a merge of the current cloud/web branch and hardware PR 2. Preserve current frontend/API/docs when resolving the hardware branch's older copies. Reconcile overlapping README/checklist content rather than overwriting with the older demo-only versions. A source merge into main does not itself move Amplify hosting; if the site origin changes, reconcile API CORS and any applicable login redirect configuration and retest.

Capture and review these missing source/configuration items before the final release:

- Running EC2 mock_gateway.py and the systemd unit (redact credential contents; private paths are not credentials but should be checked).
- Deployed mis-recovery-ingest handler.py, environment variable names, dependencies and IAM/invoke configuration. Compare it with the handler supplied during development; do not assume deployed bytes still match.
- Existing IoT rule SQL/actions and table/index definitions, excluding private credentials, so the account setup is reproducible.
- Final hardware source, board profiles, pin diagram, library list, credential-free example configuration, and build instructions.

Package source from the final reviewed commit, not an entire working directory containing secrets or installed dependencies. Exclude secrets.h, private keys, certificates, claim codes, tokens, .env values, node_modules, virtual environments, .pio and caches. Inspect the archive contents before upload. Keep a release manifest with commit, artifact name, build results, hardware variants and evidence links. Do not delete existing test rows or cloud resources as part of packaging.

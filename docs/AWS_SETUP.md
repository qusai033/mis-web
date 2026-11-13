# AWS readiness and hardware cutover — us-east-2

> Historical handoff/evidence snapshot. For current deployment, source locations and November 13 user-reported acceptance, read [CONSOLIDATION.md](CONSOLIDATION.md). Earlier pending/mock-only descriptions below are not the current project status. Review before following deployment or board-selection instructions.

Do the audit first. Prior conversation records show six DynamoDB tables and an attempted recovery Lambda setup, but those records are not proof of the account's current state. These scripts do not assume missing resources should be recreated.

## 1. Run the read-only audit in CloudShell

In the Ohio region, open CloudShell. Download the hardware branch ZIP from GitHub on your computer, then use CloudShell **Actions → Upload file** to upload it. Unzip it and `cd` into the extracted repository folder (the folder containing `aws/`).

```bash
export AWS_DEFAULT_REGION=us-east-2
python3 aws/audit.py > aws-audit.json
cat aws-audit.json
```

Send the output for review. It excludes private keys, client secrets, and Lambda environment values. It lists the region/account, IoT endpoint, exact table keys, registry entries, IoT rule SQL/actions, Lambda names, user pools, APIs, and gateway principals. Errors are reported rather than converted into a claim that a resource exists. Audit requires permission to read those services.

Expected tables:

| Table | Partition key | Sort key |
|---|---|---|
| mis_devices | deviceId (S) | — |
| mis_device_state | deviceId (S) | — |
| mis_telemetry | deviceId (S) | ts (N) |
| mis_commands | cmdId (S) | — |
| mis_recovery_log | batchId (S) | part (N) |
| mis_gateways | gatewayId (S) | — |

Check that `mis_devices` also has `ownerSub-index`, used by the future authenticated API. Check rules match `gw-01` as well as the old mock, rather than only `gw-mock`. Recovery must target an active Lambda in us-east-2 and have permission for IoT to invoke it. The live rule should write `source=live`; recovery rows should use `source=recovery` and never update `mis_device_state`.

Do not create a second set of rules blindly. Duplicate ingestion rules and unconditional state writes can produce confusing results. Before final submission, review live-state ingestion for monotonic timestamp handling so delayed/duplicate live messages cannot replace a newer state.

## 2. Create the physical gateway identity, if missing

On the **hardware teammate's computer**, inside a private folder:

```bash
mkdir -p gw-01-certs
cd gw-01-certs
openssl req -new -newkey rsa:2048 -nodes \
  -keyout gw-01-private.pem.key -out gw-01.csr -subj '/CN=gw-01'
```

Keep the private key there; upload only `gw-01.csr` to CloudShell. From the extracted repository folder:

```bash
python3 aws/provision_gateway.py --csr "$HOME/gw-01.csr"
```

This prints the plan and exact-topic IoT policy without changing AWS. Verify the account and region. Then:

```bash
python3 aws/provision_gateway.py --csr "$HOME/gw-01.csr" --apply
```

The script creates or reuses the local manifest's certificate, creates `gw-01` if needed, and attaches the exact-topic policy. It does not generate private keys or change tables/rules. Keep `certs/gw-01/manifest.json` with the CSR so a retry reuses the certificate. If `gw-01` already has a certificate but there is no matching manifest, the script stops for review rather than silently issuing another one.

Download `certs/gw-01/gw-01-device.pem.crt` and `certs/gw-01/endpoint.txt` for your teammate. They combine those with their own private key and Amazon Root CA 1 in the gitignored `secrets.h`.

## 3. Stop the EC2 mock before using the same node IDs

Different gateway client IDs avoid MQTT client collisions, but **the DynamoDB keys still use the same node IDs**. Running the mock and hardware simultaneously as `node-01` and `node-02` mixes their data. Stop the mock Python process/service before hardware cutover.

```bash
python3 aws/switch_gateway.py
python3 aws/switch_gateway.py --apply --mock-stopped
```

First command previews current mappings. Second atomically changes both mappings from `gw-mock` to `gw-01`, preserving ownership and status. Unexpected existing mappings cause a failure rather than an overwrite.

## 4. Verify incoming readings before touching the website

In AWS IoT Core → MQTT test client, subscribe to:

```text
mis/gw-01/#
```

Expect separate telemetry topics for both nodes roughly every five seconds, valid sensor values, `gatewayId=gw-01`, and fresh original timestamps. In DynamoDB, verify both `mis_device_state` items and individual `mis_telemetry` rows.

Check the gateway's `droppedCount` remains zero. A TLS connection alone is not a completed ingestion test. Sensor failures produce null readings and `sensorValid=false`; the old recovery handler may reject these invalid records, which must be visible in its rejection log rather than treated as successful samples.

## 5. Verify isolated commands

From CloudShell, preview then send a command:

```bash
python3 aws/test_command.py node-01 on
python3 aws/test_command.py node-01 on --send
```

The first prints the exact topic/payload. The second sends a 60-second command. Only node-01 should enter manual mode and light its LED. Confirm the matching `cmdId` appears under `state.lastCmd` with `status=applied`. Node-02 must not change because of that command.

Return it to automatic mode:

```bash
python3 aws/test_command.py node-01 auto --send
```

Repeat for node-02. These are operator smoke tests using your AWS identity, not website authorization. The final application must use Cognito + API Gateway + Lambda and enforce ownership on every control request.

## 6. Run the required five-minute network outage

1. Keep both Nanos and the gateway powered. Confirm zero dropped records and valid readings first.
2. In CloudShell record `date +%s%3N` as **START_MS**.
3. Turn off the hotspot/router's network connectivity for at least five minutes. Do not power off/reset the gateway. Verify its serial `queued` count increases while both nodes keep sampling.
4. Restore Wi-Fi and record `date +%s%3N` as **END_MS**.
5. Wait for queued readings to drain and fresh live readings to resume.
6. Substitute those two numbers below:

```bash
python3 aws/verify_recovery.py --start-ms START_MS --end-ms END_MS
```

Expect approximately 60 recovered samples per healthy node for a five-minute outage, with small boundary differences. Inspect first/last timestamps, gaps, and Lambda rejection entries; a nonzero count is not enough. Latest state must have a **fresh live timestamp after the outage**, not a recovered timestamp. Save serial logs, the report, DynamoDB screenshots, and the network outage timing as evidence.

## What remains after hardware/cloud ingestion passes

- Cognito registration, confirmation, sign-in/out, password reset.
- Authenticated HTTP API and server-side device ownership/admin rules.
- Frontend API adapter replacing simulated data and commands.
- Command acceptance versus reported completion feedback in the real dashboard.
- Read-only backend LLM using authorized, current device context.
- Actual history/recovery UI, final team names, resource citations, API docs, and demonstration evidence.

The scripts in this package do not deploy those features or modify the existing live website.

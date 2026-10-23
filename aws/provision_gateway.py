#!/usr/bin/env python3
"""Plan or provision gw-01 from a teammate-generated CSR; never generate/handle its private key."""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import unquote
from common import aws, REGION, gateway_policy, json_arg


def save(path, data):
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(data, indent=2) + '\n')
    temp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--csr', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=Path('certs/gw-01'))
    parser.add_argument('--apply', action='store_true', help='Create/attach resources; omission prints the plan only')
    args = parser.parse_args()
    csr = args.csr.read_text()
    if '-----BEGIN CERTIFICATE REQUEST-----' not in csr or 'PRIVATE KEY' in csr:
        raise SystemExit('Expected a PEM CSR, not a private key. Nothing changed.')
    identity = aws('sts', 'get-caller-identity')
    account = identity['Account']; policy = gateway_policy(account, REGION)
    manifest_path = args.output / 'manifest.json'
    fingerprint = hashlib.sha256(csr.encode()).hexdigest()
    print(json.dumps({'account': account, 'region': REGION, 'thing': 'gw-01', 'policy': policy,
                      'createsCertificate': not manifest_path.exists(), 'apply': args.apply}, indent=2))
    if not args.apply:
        print('Plan only. Review it, then run the same command with --apply.')
        return
    args.output.mkdir(parents=True, exist_ok=True)
    if manifest_path.exists():
        saved = json.loads(manifest_path.read_text())
        if saved['csrSha256'] != fingerprint or saved['account'] != account or saved['region'] != REGION:
            raise SystemExit('Manifest does not match CSR/account/region. Use the original CSR/output folder.')
    else:
        # Check for an existing credential before creating a second identity accidentally.
        try:
            principals = aws('iot', 'list-thing-principals', '--thing-name', 'gw-01').get('principals', [])
            if principals:
                raise SystemExit('gw-01 already has a certificate. Reuse its existing files or review the audit before rotating it.')
        except RuntimeError as error:
            if 'ResourceNotFoundException' not in str(error):
                raise
        cert = aws('iot', 'create-certificate-from-csr', '--certificate-signing-request', csr, '--set-as-active')
        saved = {'account': account, 'region': REGION, 'csrSha256': fingerprint,
                 'certificateId': cert['certificateId'], 'certificateArn': cert['certificateArn']}
        # Checkpoint immediately; rerunning must not issue a new certificate from the same CSR.
        save(manifest_path, saved)
    cert = aws('iot', 'describe-certificate', '--certificate-id', saved['certificateId'])['certificateDescription']
    if cert['status'] != 'ACTIVE':
        raise SystemExit('Existing certificate is not ACTIVE; inspect it in IoT before proceeding.')
    (args.output / 'gw-01-device.pem.crt').write_text(cert['certificatePem'])
    try:
        aws('iot', 'describe-thing', '--thing-name', 'gw-01')
    except RuntimeError as error:
        if 'ResourceNotFoundException' not in str(error):
            raise
        aws('iot', 'create-thing', '--thing-name', 'gw-01')
    policy_name = 'mis-gw-01-exact-topics-v1'
    try:
        existing = aws('iot', 'get-policy', '--policy-name', policy_name)
        actual = json.loads(unquote(existing['policyDocument']))
        if actual != policy:
            raise SystemExit('Existing policy differs. Refusing to overwrite it; inspect it first.')
    except RuntimeError as error:
        if 'ResourceNotFoundException' not in str(error):
            raise
        aws('iot', 'create-policy', '--policy-name', policy_name, '--policy-document', json_arg(policy))
    aws('iot', 'attach-policy', '--policy-name', policy_name, '--target', saved['certificateArn'])
    aws('iot', 'attach-thing-principal', '--thing-name', 'gw-01', '--principal', saved['certificateArn'])
    endpoint = aws('iot', 'describe-endpoint', '--endpoint-type', 'iot:Data-ATS')['endpointAddress']
    (args.output / 'endpoint.txt').write_text(endpoint + '\n')
    print(f'Gateway identity ready. Certificate and endpoint: {args.output}. Private key remains with your teammate.')
    print('No device registry entries, IoT rules, database tables, or frontend settings were changed.')


if __name__ == '__main__':
    main()

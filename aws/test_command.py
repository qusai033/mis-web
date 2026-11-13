#!/usr/bin/env python3
"""Explicit operator smoke test. The eventual website must use an authenticated API instead."""
import argparse
import json
import time
import uuid
from common import aws


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('device', choices=['node-01', 'node-02'])
    parser.add_argument('action', choices=['auto', 'manual', 'on', 'off'])
    parser.add_argument('--send', action='store_true', help='Actually publish the command; otherwise show it')
    args = parser.parse_args()
    now = int(time.time() * 1000)
    command = {'kind': 'command', 'v': 1, 'cmdId': str(uuid.uuid4()), 'deviceId': args.device,
               'issuedAt': now, 'expiresAt': now + 60000, 'issuedBy': 'cloudshell-operator',
               'action': 'set_mode' if args.action in ('auto', 'manual') else 'set_output',
               'params': {'mode': args.action} if args.action in ('auto', 'manual') else {'output': args.action}}
    topic = f'mis/gw-01/nodes/{args.device}/cmd'
    print(json.dumps({'topic': topic, 'payload': command, 'willSend': args.send}, indent=2))
    if args.send:
        aws('iot-data', 'publish', '--topic', topic, '--qos', '1', '--cli-binary-format', 'raw-in-base64-out', '--payload', json.dumps(command))
        print('Published. Verify state.lastCmd.cmdId and status=applied in live telemetry. Publishing alone is not device acknowledgment.')


if __name__ == '__main__':
    main()

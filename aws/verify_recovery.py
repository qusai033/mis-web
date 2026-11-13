#!/usr/bin/env python3
"""Read-only evidence for a recorded outage window; run after live reporting resumes."""
import argparse
import json
import time
from common import aws


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start-ms', type=int, required=True)
    parser.add_argument('--end-ms', type=int, required=True)
    args = parser.parse_args()
    if args.start_ms >= args.end_ms:
        parser.error('start must be earlier than end')
    now = int(time.time() * 1000)
    summary = {'outageSeconds': (args.end_ms - args.start_ms) / 1000, 'nodes': {}}
    for node in ('node-01', 'node-02'):
        response = aws('dynamodb', 'query', '--table-name', 'mis_telemetry', '--consistent-read',
            '--key-condition-expression', 'deviceId = :node AND ts BETWEEN :start AND :end',
            '--expression-attribute-values', json.dumps({':node': {'S': node}, ':start': {'N': str(args.start_ms)}, ':end': {'N': str(args.end_ms)}}))
        recovered = [item for item in response.get('Items', []) if item.get('source', {}).get('S') == 'recovery']
        times = sorted(int(item['ts']['N']) for item in recovered)
        state = aws('dynamodb', 'get-item', '--table-name', 'mis_device_state', '--consistent-read', '--key', json.dumps({'deviceId': {'S': node}})).get('Item', {})
        latest = int(state.get('ts', {}).get('N', 0))
        summary['nodes'][node] = {
            'recoveredCount': len(times), 'firstRecoveredTs': times[0] if times else None,
            'lastRecoveredTs': times[-1] if times else None,
            'maximumGapSeconds': max((b - a for a, b in zip(times, times[1:])), default=0) / 1000,
            'latestTs': latest, 'latestSource': state.get('source', {}).get('S'),
            'latestGateway': state.get('gatewayId', {}).get('S'),
            'liveResumedAfterOutage': latest > args.end_ms and state.get('source', {}).get('S') == 'live',
            'latestAgeSeconds': (now - latest) / 1000 if latest else None,
        }
    summary['interpretation'] = 'A five-minute window at 5-second sampling should contain approximately 60 recovered rows per healthy node. Review boundary times, gaps, gateway droppedCount, and recovery log rejected rows; a nonzero count alone is not a pass.'
    print(json.dumps(summary, indent=2))


if __name__ == '__main__':
    main()

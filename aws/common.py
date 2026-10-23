"""Small AWS CLI adapter: uses the current CloudShell identity, never credentials in files."""
import json
import subprocess

REGION = 'us-east-2'


def aws(service, operation, *args, region=REGION):
    command = ['aws', service, operation, '--region', region, '--output', 'json', '--no-cli-pager', *args]
    result = subprocess.run(command, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(f'{service} {operation}: {result.stderr.strip()}')
    return json.loads(result.stdout) if result.stdout.strip() else {}


def json_arg(value):
    return json.dumps(value, separators=(',', ':'))


def gateway_policy(account, region, gateway='gw-01'):
    """Exact resources only: this certificate cannot impersonate another gateway."""
    root = f'arn:aws:iot:{region}:{account}:'
    prefix = f'mis/{gateway}'
    telemetry = [f'{prefix}/nodes/{node}/telemetry' for node in ('node-01', 'node-02')]
    commands = [f'{prefix}/nodes/{node}/cmd' for node in ('node-01', 'node-02')]
    return {'Version': '2012-10-17', 'Statement': [
        {'Effect': 'Allow', 'Action': ['iot:Connect'], 'Resource': [root + 'client/' + gateway]},
        {'Effect': 'Allow', 'Action': ['iot:Publish'], 'Resource': [root + 'topic/' + topic for topic in telemetry + [prefix + '/status', prefix + '/recovery']]},
        {'Effect': 'Allow', 'Action': ['iot:Subscribe'], 'Resource': [root + 'topicfilter/' + topic for topic in commands]},
        {'Effect': 'Allow', 'Action': ['iot:Receive'], 'Resource': [root + 'topic/' + topic for topic in commands]},
    ]}

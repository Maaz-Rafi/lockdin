"""Run bounded worker passes against the verified Production deployment."""

import os
from pathlib import Path
import subprocess
import sys


PROD_APP_URL = 'https://tapmi-lockd.in'
PROD_STORAGE = 'cbspfkhtjigovxjhfrst.supabase.co'
MAX_DRAIN_PASSES = 25


def main():
    passes = os.environ.get('WORKER_BATCH_PASSES', '4')
    if passes not in ('1', '2', '3', '4', '5', '6') or not os.environ.get('WORKER_TOKEN'):
        raise ValueError('Configure the production worker token and choose 1-6 passes.')
    max_passes = 1 if passes == '1' else MAX_DRAIN_PASSES
    env = os.environ.copy()
    env.update(
        WORKER_APP_URL=PROD_APP_URL,
        WORKER_STORAGE_HOST=PROD_STORAGE,
    )
    worker_dir = Path(__file__).resolve().parent
    for script in ('run.py', 'community.py'):
        subprocess.run([sys.executable, str(worker_dir / script), '--doctor'], env=env, timeout=30, check=True)
    failed = False
    for index in range(max_passes):
        print(f'Production batch pass {index + 1} (max {max_passes}).', flush=True)
        env['WORKER_PRIVATE_FIRST'] = str(index % 2)
        outputs = {}
        for script in ('community.py', 'run.py'):
            try:
                result = subprocess.run(
                    [sys.executable, str(worker_dir / script), '--once'],
                    env=env,
                    timeout=300,
                    capture_output=True,
                    text=True,
                )
                if result.stdout:
                    print(result.stdout, end='', flush=True)
                if result.stderr:
                    print(result.stderr, end='', file=sys.stderr, flush=True)
                outputs[script] = result.stdout or ''
                failed |= result.returncode != 0
            except subprocess.TimeoutExpired:
                print(f'{script} exceeded its five-minute limit. Check job status before retrying.', flush=True)
                return 1
        if (
            'No Community media job was available.' in outputs.get('community.py', '')
            and 'No document job was available.' in outputs.get('run.py', '')
        ):
            print('Production queues are empty.', flush=True)
            break
    print('Production batch finished with errors.' if failed else 'Production batch finished successfully.', flush=True)
    return int(failed)


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except ValueError as error:
        print(error, file=sys.stderr)
        raise SystemExit(1) from None
    except (subprocess.SubprocessError, OSError):
        print('Production worker setup failed. Check configuration and tool checks.', file=sys.stderr)
        raise SystemExit(1) from None

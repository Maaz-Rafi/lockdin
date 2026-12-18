"""Sequential document explain map-reduce background step runner."""
import argparse
import sys
from pathlib import Path
import requests

WORKER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(WORKER_DIR))
from run import config, worker_headers


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--once', action='store_true')
    parser.parse_args()

    values = config()
    origin = values.get('WORKER_APP_URL', '').rstrip('/')
    if not origin or not values.get('WORKER_TOKEN'):
        return 0
    try:
        res = requests.post(
            f'{origin}/api/internal/guide-explain-jobs/process',
            json={},
            headers=worker_headers(values),
            timeout=(8, 65),
            allow_redirects=False,
        )
        if res.status_code != 200:
            return 1
        data = res.json()
        if data.get('processed'):
            print(f"Processed document explain batch ({data.get('processedPages', 0)}/{data.get('totalPages', 0)} pages).", flush=True)
            return 0
        print('No document explain job was available.', flush=True)
        return 0
    except Exception:
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

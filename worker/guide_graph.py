"""Background helper for Guide Mode draft topic-graph jobs."""
import argparse
import sys
from pathlib import Path
import requests

WORKER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(WORKER_DIR))
from run import config, worker_headers  # noqa: E402


def process_one_guide_job() -> tuple[bool, bool]:
    values = config()
    url = values['WORKER_APP_URL'].rstrip('/') + '/api/internal/guide-graph-jobs/process'
    try:
        response = requests.post(
            url,
            json={},
            headers=worker_headers(values),
            timeout=(8, 60),
            allow_redirects=False,
        )
        if response.status_code != 200:
            return False, False
        payload = response.json()
        if payload.get('processed'):
            print(
                f"Guide topic-graph draft built (topics={payload.get('topicsDrafted', 0)}, "
                f"resources={payload.get('resourcesLinked', 0)}, questions={payload.get('questionsLinked', 0)}).",
                flush=True,
            )
            return True, True
        print('No Guide topic-graph job was available.', flush=True)
        return True, False
    except Exception:
        return False, False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    ok, _ = process_one_guide_job()
    return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())

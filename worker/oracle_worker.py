"""Sequential 24/7 document, media & presence-snapshot worker daemon for Oracle Cloud Always Free VM."""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
WORKER_DIR = Path(__file__).resolve().parent
PRESENCE_INTERVAL_SECONDS = 300
PURGE_INTERVAL_SECONDS = 900
IDLE_SLEEP_BASE_SECONDS = 15
IDLE_SLEEP_MAX_SECONDS = 60


def run_once(
    script_name: str,
    extra_env: dict[str, str] | None = None,
    extra_args: list[str] | None = None,
) -> tuple[bool, bool]:
    """Run one bounded pass of run.py or community.py. Returns (ok, had_job)."""
    env = os.environ.copy()
    if extra_env:
        env.update(extra_env)
    cmd = [sys.executable, str(WORKER_DIR / script_name), '--once']
    if extra_args:
        cmd.extend(extra_args)
    result = subprocess.run(
        cmd,
        cwd=str(ROOT),
        env=env,
        timeout=300,
        capture_output=True,
        text=True,
    )
    out = result.stdout or ''
    err = result.stderr or ''
    if out.strip():
        print(out.strip(), flush=True)
    if err.strip():
        print(err.strip(), file=sys.stderr, flush=True)
    empty_marker = (
        'No Community media job was available.'
        if script_name == 'community.py'
        else 'No document explain job was available.'
        if script_name == 'guide_explain.py'
        else 'No document job was available.'
    )
    had_job = empty_marker not in out
    return result.returncode == 0, had_job


def collect_presence_snapshot() -> bool:
    """Capture an aggregate 5-minute student presence snapshot via internal API."""
    try:
        import requests
        sys.path.insert(0, str(WORKER_DIR))
        from run import config, worker_headers

        values = config()
        url = values['WORKER_APP_URL'].rstrip('/') + '/api/internal/presence-snapshot'
        response = requests.post(
            url,
            json={'source': 'worker_collector'},
            headers=worker_headers(values),
            timeout=(8, 20),
            allow_redirects=False,
        )
        return response.status_code == 200
    except Exception:
        return False


def tick_semester_rollout() -> bool:
    """Execute scheduled future semester rollouts atomically when effective_from arrives."""
    try:
        import requests
        sys.path.insert(0, str(WORKER_DIR))
        from run import config, worker_headers

        values = config()
        url = values['WORKER_APP_URL'].rstrip('/') + '/api/internal/semester-rollout/tick'
        response = requests.post(
            url,
            json={},
            headers=worker_headers(values),
            timeout=(8, 20),
            allow_redirects=False,
        )
        return response.status_code == 200
    except Exception:
        return False


def purge_expired_guide_sessions() -> bool:
    """Purge expired 90-day Lockie sessions and cascade their turns cleanly."""
    try:
        import requests
        sys.path.insert(0, str(WORKER_DIR))
        from run import config, worker_headers

        values = config()
        url = values['WORKER_APP_URL'].rstrip('/') + '/api/internal/guide-sessions/purge'
        response = requests.post(
            url,
            json={},
            headers=worker_headers(values),
            timeout=(8, 20),
            allow_redirects=False,
        )
        return response.status_code == 200
    except Exception:
        return False


def drain_all() -> int:
    """Drain up to 10 queued jobs sequentially across document and media queues."""
    failed = False
    for index in range(10):
        env = {'WORKER_PRIVATE_FIRST': str(index % 2)}
        doc_ok, doc_job = run_once('run.py', env)
        media_ok, media_job = run_once('community.py', env)
        graph_ok, graph_job = run_once('guide_graph.py', env)
        explain_ok, explain_job = run_once('guide_explain.py', env)
        failed |= (not doc_ok) or (not media_ok) or (not graph_ok) or (not explain_ok)
        if not doc_job and not media_job and not graph_job and not explain_job:
            break
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()

    if args.once:
        return drain_all()

    print('LOCKD.IN Oracle sequential worker started (docs + Study Companion + Rescue + Community + Presence).', flush=True)
    cycle = 0
    idle_streak = 0
    last_snapshot = 0.0
    last_purge = 0.0
    while True:
        try:
            now = time.monotonic()
            if now - last_snapshot >= PRESENCE_INTERVAL_SECONDS:
                collect_presence_snapshot()
                tick_semester_rollout()
                last_snapshot = now
            should_purge = (now - last_purge >= PURGE_INTERVAL_SECONDS) or (last_purge == 0.0)
            env = {'WORKER_PRIVATE_FIRST': str(cycle % 2)}
            _, doc_job = run_once('run.py', env)
            _, media_job = run_once('community.py', env, None if should_purge else ['--skip-purge'])
            _, explain_job = run_once('guide_explain.py', env)
            if should_purge:
                purge_expired_guide_sessions()
                last_purge = now
            cycle += 1
            if doc_job or media_job or explain_job:
                idle_streak = 0
                continue
            idle_streak += 1
        except KeyboardInterrupt:
            print('Oracle worker stopped cleanly.', flush=True)
            return 0
        except Exception as exc:
            idle_streak += 1
            print(f'Worker cycle error: {type(exc).__name__}', file=sys.stderr, flush=True)
        sleep_seconds = min(IDLE_SLEEP_MAX_SECONDS, IDLE_SLEEP_BASE_SECONDS * (2 ** min(max(idle_streak - 1, 0), 2)))
        time.sleep(sleep_seconds)


if __name__ == '__main__':
    raise SystemExit(main())

"""Run bounded worker invocations against one verified staging Preview."""

import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import urljoin, urlsplit

import requests


STAGING_PREVIEW = 'https://lockdin-git-antigravity-final-launch-hukum-sarkars-projects.vercel.app'
STAGING_STORAGE = 'hlhjukqalaprooxxqqje.supabase.co'


def preview_cookie(share_url):
    url = urlsplit(share_url)
    if f'{url.scheme}://{url.netloc}' != STAGING_PREVIEW or not url.query or url.fragment:
        raise ValueError('The share URL must target the verified staging Preview.')
    with requests.Session() as session:
        response = session.get(share_url, timeout=(10, 20), allow_redirects=False)
        if response.is_redirect:
            target = urlsplit(urljoin(STAGING_PREVIEW, response.headers['Location']))
            if f'{target.scheme}://{target.netloc}' != STAGING_PREVIEW:
                raise ValueError('The staging share link was rejected or expired.')
        if not (response.ok or response.is_redirect):
            raise ValueError('The staging share link was rejected or expired.')
        cookie = session.cookies.get('_vercel_jwt')
        if not cookie or any(char in cookie for char in '\r\n;'):
            raise ValueError('Vercel did not issue a staging access cookie. Check the share link.')
        return '_vercel_jwt=' + cookie


def main():
    passes = os.environ.get('WORKER_BATCH_PASSES', '4')
    if passes not in ('1', '2', '3', '4', '5', '6') or not os.environ.get('WORKER_TOKEN'):
        raise ValueError('Configure the staging worker token and choose 1–6 passes.')
    cookie = preview_cookie(os.environ.get('WORKER_PREVIEW_SHARE_URL', ''))
    env = os.environ.copy()
    env.pop('WORKER_PREVIEW_SHARE_URL', None)
    env.update(WORKER_APP_URL=STAGING_PREVIEW, WORKER_STORAGE_HOST=STAGING_STORAGE,
               WORKER_PREVIEW_COOKIE=cookie)
    worker_dir = Path(__file__).resolve().parent
    for script in ('run.py', 'community.py'):
        subprocess.run([sys.executable, str(worker_dir / script), '--doctor'], env=env, timeout=30, check=True)
    failed = False
    for index in range(int(passes)):
        print(f'Staging batch pass {index + 1} of {passes}.', flush=True)
        env['WORKER_PRIVATE_FIRST'] = str(index % 2)
        for script in ('community.py', 'run.py'):
            try:
                result = subprocess.run([sys.executable, str(worker_dir / script), '--once'], env=env, timeout=300)
                failed |= result.returncode != 0
            except subprocess.TimeoutExpired:
                print(f'{script} exceeded its five-minute limit. Check the staging job status before retrying.', flush=True)
                return 1
    print('Staging batch finished with errors.' if failed else 'Staging batch finished successfully.', flush=True)
    return int(failed)


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except ValueError as error:
        print(error, file=sys.stderr)
        raise SystemExit(1) from None
    except (requests.RequestException, subprocess.SubprocessError, OSError):
        print('Staging access or worker setup failed. Check the Preview link and tool checks.', file=sys.stderr)
        raise SystemExit(1) from None

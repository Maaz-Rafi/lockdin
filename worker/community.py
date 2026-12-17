"""Outbound-only Community media worker. Never log signed URLs or uploaded content."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

import requests
from PIL import Image, ImageOps
import pypdfium2 as pdfium

from run import ProcessingError, check_storage_url, config, worker_headers


def command(name):
    return config().get('WORKER_' + name.upper() + '_PATH') or shutil.which(name)


def api(action, endpoint='community-media', **payload):
    values = config()
    response = requests.post(values['WORKER_APP_URL'].rstrip('/') + '/api/internal/' + endpoint,
                             json={'action': action, **payload},
                             headers=worker_headers(values),
                             timeout=(8, 45), allow_redirects=False)
    response.raise_for_status()
    return response.json()


def render(job, original, directory):
    output = directory / 'page-1.jpg'
    if job['kind'] == 'image':
        with Image.open(original) as source:
            expected = {'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WEBP'}[job['mime']]
            if source.format != expected or source.width * source.height > 25_000_000 or source.n_frames != 1:
                raise ValueError('Unsupported image.')
            image = ImageOps.exif_transpose(source).convert('RGB')
            image.thumbnail((1600, 1600))
            image.save(output, 'JPEG', quality=82, optimize=True)
        return [output]
    if job['kind'] == 'pdf':
        with original.open('rb') as stream:
            if not stream.read(5).startswith(b'%PDF-'):
                raise ValueError('Invalid PDF.')
        document = pdfium.PdfDocument(original)
        try:
            if not 1 <= len(document) <= 40:
                raise ValueError('PDF exceeds page limit.')
            paths = []
            for index in range(len(document)):
                page = document[index]
                try:
                    width, height = page.get_size()
                    if min(width, height) <= 0 or max(width, height) / min(width, height) > 30:
                        raise ValueError('Unsupported PDF dimensions.')
                    path = directory / f'page-{index+1}.jpg'
                    bitmap = page.render(scale=min(2, 1400 / max(width, height)))
                    try:
                        bitmap.to_pil().convert('RGB').save(path, 'JPEG', quality=73, optimize=True)
                    finally:
                        bitmap.close()
                    paths.append(path)
                finally:
                    page.close()
            return paths
        finally:
            document.close()
    ffmpeg, ffprobe = command('ffmpeg'), command('ffprobe')
    if not ffmpeg or not ffprobe:
        raise ValueError('FFmpeg and FFprobe are required.')
    accepted = {'audio/webm': 'matroska', 'audio/ogg': 'ogg', 'audio/mp4': 'mov'}[job['mime']]
    run = {'timeout': 25, 'check': True, 'stderr': subprocess.DEVNULL,
           'creationflags': subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0}
    result = subprocess.run([ffprobe, '-v', 'error', '-protocol_whitelist', 'file',
                             '-show_format', '-show_streams', '-of', 'json', str(original)],
                            stdout=subprocess.PIPE, **run)
    probe = json.loads(result.stdout)
    info = probe.get('format', {})
    streams = probe.get('streams', [])
    if accepted not in info.get('format_name', '').split(',') or len(streams) != 1 or streams[0].get('codec_type') != 'audio':
        raise ValueError('Invalid voice recording.')
    # Some browser WebM recordings omit container duration. Decode one extra
    # second, then measure the resulting container before publishing.
    limit = job['voiceSeconds']
    if info.get('duration') is not None and float(info['duration']) > limit + 0.1:
        raise ValueError('Voice note exceeds the duration limit.')
    audio = directory / 'audio.m4a'
    subprocess.run([ffmpeg, '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', str(original),
                    '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-t', str(limit + 1),
                    '-c:a', 'aac', '-b:a', '64k', '-ar', '24000', '-ac', '1',
                    '-movflags', '+faststart', str(audio)], stdout=subprocess.DEVNULL, **run)
    measured = subprocess.run([ffprobe, '-v', 'error', '-show_entries', 'format=duration',
                               '-of', 'default=noprint_wrappers=1:nokey=1', str(audio)],
                              stdout=subprocess.PIPE, **run)
    if not 0 < float(measured.stdout) <= limit + 0.1:
        raise ValueError('Voice note exceeds the duration limit.')
    return [audio]


def process(job):
    if not job['allowed']:
        raise ValueError('This file is disabled.')
    with tempfile.TemporaryDirectory(prefix='lockdin-hub-') as temp:
        directory = Path(temp)
        original = directory / 'original'
        checksum = hashlib.sha256()
        size = 0
        check_storage_url(job['download'])
        with requests.get(job['download'], stream=True, timeout=(8, 40), allow_redirects=False) as response:
            response.raise_for_status()
            with original.open('wb') as output:
                for chunk in response.iter_content(65536):
                    size += len(chunk)
                    if size > job['bytes']:
                        raise ValueError('File size mismatch.')
                    checksum.update(chunk)
                    output.write(chunk)
        if size != job['bytes']:
            raise ValueError('File size mismatch.')
        render_input = directory / 'render.json'
        render_input.write_text(json.dumps({key: job[key] for key in ('kind', 'mime', 'voiceSeconds')}), encoding='utf-8')
        subprocess.run([sys.executable, str(Path(__file__).resolve()), '--render', str(directory)],
                       timeout=100, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
        files = ([directory / 'audio.m4a'] if job['kind'] == 'voice'
                 else sorted(directory.glob('page-*.jpg'), key=lambda path: int(path.stem.split('-')[1])))
        if not files:
            raise ValueError('No preview files were generated.')
        if sum(file.stat().st_size for file in files) > 10 * 1048576:
            raise ValueError('Rendered files are too large.')
        key = {'id': job['id'], 'lease': job['lease']}
        tickets = api('prepare', **key, pages=len(files), checksum=checksum.hexdigest())['tickets']
        for file, url in zip(files, tickets, strict=True):
            check_storage_url(url)
            with file.open('rb') as stream:
                response = requests.put(url, data=stream, headers={
                    'Content-Type': 'audio/mp4' if job['kind'] == 'voice' else 'image/jpeg',
                }, timeout=(8, 35), allow_redirects=False)
                response.raise_for_status()
        api('complete', **key, pages=len(files))


def rescue_job():
    endpoint = 'rescue-media'
    try:
        job = api('claim', endpoint=endpoint).get('job')
    except requests.HTTPError as error:
        if error.response is not None and error.response.status_code == 404:
            return False
        raise
    if not job:
        return False
    key = {'id': job['id'], 'lease': job['lease']}
    try:
        with tempfile.TemporaryDirectory(prefix='lockdin-rescue-') as directory:
            target = Path(directory)
            original = target / 'original'
            check_storage_url(job['download'])
            with requests.get(job['download'], stream=True, timeout=(8, 30), allow_redirects=False) as response:
                response.raise_for_status()
                size = 0
                with original.open('wb') as output:
                    for chunk in response.iter_content(65536):
                        size += len(chunk)
                        if size > job['bytes']:
                            raise ValueError('File size mismatch.')
                        output.write(chunk)
            if size != job['bytes']:
                raise ValueError('File size mismatch.')
            (target / 'render.json').write_text(json.dumps({'kind': 'pdf'}), encoding='utf-8')
            subprocess.run([sys.executable, str(Path(__file__).resolve()), '--render', directory],
                           timeout=90, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            pages = sorted(target.glob('page-*.jpg'), key=lambda path: int(path.stem.split('-')[1]))
            if not pages or sum(page.stat().st_size for page in pages) > 10 * 1048576:
                raise ValueError('Rendered files are incomplete or too large.')
            tickets = api('tickets', endpoint=endpoint, **key, pages=len(pages))['tickets']
            for page, url in zip(pages, tickets, strict=True):
                check_storage_url(url)
                with page.open('rb') as stream:
                    requests.put(url, data=stream, headers={'Content-Type': 'image/jpeg'},
                                 timeout=(8, 25), allow_redirects=False).raise_for_status()
            api('complete', endpoint=endpoint, **key, pages=len(pages))
    except Exception:
        try:
            api('fail', endpoint=endpoint, **key)
        except requests.RequestException:
            pass
        raise
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--doctor', action='store_true')
    parser.add_argument('--once', action='store_true')
    parser.add_argument('--skip-purge', action='store_true')
    parser.add_argument('--render', type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.render:
        directory = args.render
        metadata = json.loads((directory / 'render.json').read_text(encoding='utf-8'))
        render(metadata, directory / 'original', directory)
        return 0
    if args.doctor:
        values = config()
        status = {'ffmpeg': bool(command('ffmpeg')), 'ffprobe': bool(command('ffprobe')),
                  'endpoint': bool(values.get('WORKER_APP_URL')), 'credential': bool(values.get('WORKER_TOKEN'))}
        print(json.dumps(status))
        return 0 if all(status.values()) else 1
    print('Community media worker started.', flush=True)
    last_purge = 0
    while True:
        job = None
        try:
            if not args.skip_purge and (time.monotonic() - last_purge > 60 or not last_purge):
                api('purge')
                last_purge = time.monotonic()
            job = api('claim', voice=bool(command('ffmpeg') and command('ffprobe'))).get('job')
            if job:
                process(job)
                print('Community attachment processed.', flush=True)
            elif rescue_job():
                print('Rescue Kit quiz preview processed.', flush=True)
            elif args.once:
                print('No Community media job was available.', flush=True)
        except (ValueError, KeyError, OSError, subprocess.SubprocessError, requests.RequestException, pdfium.PdfiumError, ProcessingError) as error:
            if job:
                try:
                    api('fail', id=job['id'], lease=job['lease'])
                except requests.RequestException:
                    pass
            status = error.response.status_code if isinstance(error, requests.HTTPError) and error.response is not None else None
            print(f'Community media operation failed ({type(error).__name__}{f", HTTP {status}" if status else ""}).', flush=True)
            if args.once:
                return 1
        if args.once:
            return 0
        time.sleep(3)


if __name__ == '__main__':
    raise SystemExit(main())

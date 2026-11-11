"""Outbound-only document worker. Never log job URLs, tokens, or document text."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import zipfile
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
FORMATS = {
    'application/pdf': 'pdf',
    'application/vnd.ms-powerpoint': 'ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'image/jpeg': 'jpeg',
    'image/png': 'png',
}


class ProcessingError(Exception):
    pass


def config():
    values = {}
    path = ROOT / '.env.worker.local'
    if path.exists():
        for line in path.read_text(encoding='utf-8').splitlines():
            if '=' in line and not line.lstrip().startswith('#'):
                key, value = line.split('=', 1)
                values[key.strip()] = value.strip().strip('"').strip("'")
    values.update({k: v for k, v in os.environ.items() if k.startswith('WORKER_') or k in ('SOFFICE_PATH', 'TESSERACT_PATH')})
    return values


def office_path():
    value = config().get('SOFFICE_PATH') or shutil.which('soffice')
    if value:
        return value
    for location in ('C:/Program Files/LibreOffice/program/soffice.com', 'C:/Program Files/LibreOffice/program/soffice.exe'):
        if Path(location).exists():
            return location
    return None


def ocr_path():
    return config().get('TESSERACT_PATH') or shutil.which('tesseract') or ('C:/Program Files/Tesseract-OCR/tesseract.exe' if Path('C:/Program Files/Tesseract-OCR/tesseract.exe').exists() else None)


def doctor():
    values = config()
    result = {'python_dependencies': all(importlib.util.find_spec(m) is not None for m in ('pypdfium2', 'PIL', 'requests', 'pytesseract', 'olefile')), 'libreoffice': bool(office_path()), 'ocr': bool(ocr_path()), 'worker_credential_configured': bool(values.get('WORKER_TOKEN')), 'app_url_configured': bool(values.get('WORKER_APP_URL'))}
    print(json.dumps(result))
    return all(result.values())


def api(action, payload):
    import requests
    values = config()
    origin = values.get('WORKER_APP_URL', '').rstrip('/')
    url = urlparse(origin)
    if url.scheme != 'https' and not (url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1')):
        raise ProcessingError('invalid_configuration')
    if not values.get('WORKER_TOKEN'):
        raise ProcessingError('invalid_configuration')
    response = requests.post(origin + '/api/internal/resource-jobs/' + action, json=payload, headers={'Authorization': 'Bearer ' + values['WORKER_TOKEN']}, timeout=(10, 90), allow_redirects=False)
    if response.status_code != 200:
        raise ProcessingError('job_request_failed')
    return response.json()


def convert_to_pdf(original, target):
    office = office_path()
    if not office:
        raise ProcessingError('conversion_failed')
    if original.suffix.lower() == '.ppt':
        import olefile
        if not olefile.isOleFile(str(original)):
            raise ProcessingError('invalid_file')
        with olefile.OleFileIO(str(original)) as document:
            if not document.exists('PowerPoint Document') or any(
                any(part.lower() in ('vba', 'macros', '_vba_project') for part in path)
                for path in document.listdir(streams=True, storages=True)
            ):
                raise ProcessingError('invalid_file')
    else:
        if not zipfile.is_zipfile(original):
            raise ProcessingError('invalid_file')
        with zipfile.ZipFile(original) as archive:
            if len(archive.infolist()) > 20000 or sum(i.file_size for i in archive.infolist()) > 250_000_000:
                raise ProcessingError('too_large')
            if '[Content_Types].xml' not in archive.namelist() or 'ppt/presentation.xml' not in archive.namelist() or any('vbaproject' in i.filename.lower() for i in archive.infolist()):
                raise ProcessingError('invalid_file')
    profile = target / 'office-profile'
    (profile / 'user').mkdir(parents=True)
    (profile / 'user' / 'registrymodifications.xcu').write_text('''<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item><item oor:path="/org.openoffice.Office.Common/Load"><prop oor:name="UpdateDocMode" oor:op="fuse"><value>0</value></prop></item></oor:items>''', encoding='utf-8')
    try:
        result = subprocess.run([office, '-env:UserInstallation=' + profile.as_uri(), '--headless', '--nologo', '--norestore', '--convert-to', 'pdf:impress_pdf_Export', '--outdir', str(target), str(original)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180, creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
    except subprocess.TimeoutExpired:
        raise ProcessingError('worker_timeout') from None
    output = target / (original.stem + '.pdf')
    if result.returncode or not output.exists():
        raise ProcessingError('conversion_failed')
    return output


def scanned_pdf(original, target, max_edge):
    from PIL import Image, ImageOps, UnidentifiedImageError
    expected = 'PNG' if original.suffix.lower() == '.png' else 'JPEG'
    try:
        with Image.open(original) as source:
            if source.format != expected or getattr(source, 'n_frames', 1) != 1:
                raise ProcessingError('invalid_file')
            if source.width * source.height > 40_000_000:
                raise ProcessingError('too_large')
            source.thumbnail((max_edge, max_edge))
            output = target / 'scan.pdf'
            ImageOps.exif_transpose(source).convert('RGB').save(output, 'PDF')
            return output
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise ProcessingError('invalid_file') from None


def render_document(original, target, max_pages=300, max_edge=2000):
    """Local conversion entrypoint, also used by deterministic worker tests."""
    import pypdfium2 as pdfium
    kind = original.suffix.lower()
    if kind in ('.ppt', '.pptx'):
        source = convert_to_pdf(original, target)
    elif kind in ('.jpeg', '.jpg', '.png'):
        source = scanned_pdf(original, target, max_edge)
    else:
        source = original
    with source.open('rb') as handle:
        if handle.read(5) != b'%PDF-':
            raise ProcessingError('invalid_file')
    doc = pdfium.PdfDocument(str(source))
    warnings = set()
    pages, chunks = [], []
    started = time.monotonic()
    try:
        if len(doc) < 1 or len(doc) > max_pages:
            raise ProcessingError('too_many_pages')
        for index in range(len(doc)):
            if time.monotonic() - started > 600:
                raise ProcessingError('worker_timeout')
            page = doc[index]
            width, height = page.get_size()
            image = page.render(scale=max_edge / max(width, height)).to_pil().convert('RGB')
            path = target / f'{index+1:04d}.jpg'
            image.save(path, 'JPEG', quality=85, optimize=True)
            if path.stat().st_size > 2_097_152:
                image.save(path, 'JPEG', quality=65, optimize=True)
            if path.stat().st_size > 2_097_152:
                raise ProcessingError('too_large')
            textpage = page.get_textpage()
            try:
                text = textpage.get_text_range().replace('\x00', '').strip()
            finally:
                textpage.close()
            if len(text) < 25:
                if ocr_path():
                    import pytesseract
                    pytesseract.pytesseract.tesseract_cmd = ocr_path()
                    try:
                        data = pytesseract.image_to_data(image, output_type=pytesseract.Output.DICT, timeout=30)
                        text = ' '.join(word for word in data['text'] if word.strip()).strip()
                        confidence = [float(score) for score in data['conf'] if float(score) >= 0]
                        if len(text) < 25 or not confidence or sum(confidence) / len(confidence) < 55:
                            warnings.add('ocr_low_confidence')
                    except (RuntimeError, pytesseract.TesseractError):
                        warnings.add('ocr_low_confidence')
                else:
                    warnings.add('ocr_unavailable')
            text = text[:5000]
            if not text:
                warnings.add('some_pages_without_text')
            for offset in range(0, len(text), 2000):
                content = text[offset:offset+2200].strip()
                if content:
                    chunks.append({'page_number': index+1, 'chunk_index': len(chunks), 'content': content})
            pages.append({'page_number': index+1, 'width': image.width, 'height': image.height})
            page.close()
    finally:
        doc.close()
    if not chunks:
        warnings.add('no_extractable_text')
    return pages, chunks, ','.join(sorted(warnings))


def process(job):
    import requests
    cache = ROOT / '.worker-cache'
    cache.mkdir(exist_ok=True)
    if not cache.resolve().is_relative_to(ROOT):
        raise ProcessingError('invalid_configuration')
    with tempfile.TemporaryDirectory(dir=cache) as directory:
        target = Path(directory)
        kind = FORMATS.get(job['mimeType'])
        if not kind:
            raise ProcessingError('invalid_file')
        original = target / ('source.' + kind)
        digest = hashlib.sha256()
        total = 0
        with requests.get(job['originalUrl'], stream=True, timeout=(10, 60), allow_redirects=False) as response:
            if response.status_code != 200:
                raise ProcessingError('invalid_file')
            with original.open('wb') as handle:
                for block in response.iter_content(65536):
                    total += len(block)
                    if total > 52_428_800:
                        raise ProcessingError('too_large')
                    digest.update(block)
                    handle.write(block)
        if total != job['fileSize']:
            raise ProcessingError('invalid_file')
        pages, chunks, warnings = render_document(original, target, job['maxPages'], job['maxEdge'])
        base = {'jobId': job['id'], 'lease': job['lease']}
        for offset in range(0, len(pages), 20):
            tickets = api('tickets', {**base, 'pages': [p['page_number'] for p in pages[offset:offset+20]]})['tickets']
            for ticket in tickets:
                with (target / f"{ticket['page']:04d}.jpg").open('rb') as image:
                    response = requests.put(ticket['url'], data=image, headers={'Content-Type': 'image/jpeg', 'x-upsert': 'true'}, timeout=(10, 60), allow_redirects=False)
                if response.status_code not in (200, 201):
                    raise ProcessingError('upload_failed')
        api('complete', {**base, 'pages': pages, 'chunks': chunks, 'warnings': warnings, 'checksum': digest.hexdigest()})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--doctor', action='store_true')
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    if args.doctor:
        return 0 if doctor() else 1
    print('LOCKD.IN worker started. Stop with Ctrl+C. No document contents or credentials are logged.', flush=True)
    while True:
        job = None
        try:
            supported = ['application/pdf', 'image/jpeg', 'image/png']
            if office_path():
                supported.append('application/vnd.openxmlformats-officedocument.presentationml.presentation')
                if importlib.util.find_spec('olefile'):
                    supported.append('application/vnd.ms-powerpoint')
            job = api('claim', {'workerId': 'local-worker', 'supportedMimes': supported})['job']
            if job:
                process(job)
                print('Document previews and index completed.', flush=True)
        except Exception as error:
            reason = str(error) if isinstance(error, ProcessingError) else 'conversion_failed'
            print('Processing unavailable or failed; check worker prerequisites and admin job status.', flush=True)
            if job:
                try:
                    api('fail', {'jobId': job['id'], 'lease': job['lease'], 'reason': reason})
                except Exception:
                    pass  # Lease expiry safely makes an interrupted job retryable.
            if args.once:
                return 1
        if args.once:
            return 0
        time.sleep(10)


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print('Worker stopped. Queued documents remain safe.')

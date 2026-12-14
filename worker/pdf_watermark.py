"""Unified server-side PDF & preview image watermarking built on pypdfium2 + Pillow."""
import argparse
import ctypes
import math
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont
import pypdfium2 as pdfium
import pypdfium2.raw as c

MAX_PDF_BYTES = 52_428_800  # 50 MB
MAX_PDF_PAGES = 300


class WatermarkError(RuntimeError):
    """Fail-closed PDF watermarking error."""


def _wide_string(text: str):
    raw = text.encode('utf-16-le') + b'\x00\x00'
    buf = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    return ctypes.cast(buf, ctypes.POINTER(ctypes.c_ushort)), buf


def _stamp_text(doc_raw, page_raw, font, text: str, font_size: float,
                r: int, g: int, b: int, a: int, angle_deg: float, x: float, y: float):
    obj = c.FPDFPageObj_CreateTextObj(doc_raw, font, float(font_size))
    if not obj:
        raise WatermarkError('pdf_text_object_failed')
    ptr, buf = _wide_string(text)
    if not c.FPDFText_SetText(obj, ptr):
        raise WatermarkError('pdf_text_set_failed')
    c.FPDFPageObj_SetFillColor(obj, int(r), int(g), int(b), int(a))
    rad = math.radians(angle_deg)
    cos_a = math.cos(rad)
    sin_a = math.sin(rad)
    c.FPDFPageObj_Transform(obj, cos_a, sin_a, -sin_a, cos_a, float(x), float(y))
    c.FPDFPage_InsertObject(page_raw, obj)
    # Keep buffer alive through InsertObject
    del buf


def _visible_box(page) -> tuple[float, float, float, float]:
    left = bottom = 0.0
    try:
        box = page.get_cropbox()
        if box and len(box) == 4:
            left, bottom, right, top = box
            if right > left and top > bottom:
                return float(left), float(bottom), float(right - left), float(top - bottom)
    except Exception:
        pass
    w, h = page.get_size()
    return 0.0, 0.0, float(w), float(h)


def watermark_pdf(
    input_path: Path,
    output_path: Path,
    student_name: str,
    student_email: str,
    access_date_ist: str,
    max_bytes: int = MAX_PDF_BYTES,
    max_pages: int = MAX_PDF_PAGES,
) -> dict:
    """Stamp repeating faint diagonal LOCKD.IN watermark and student footer on every PDF page."""
    in_path = Path(input_path)
    out_path = Path(output_path)

    if not in_path.is_file():
        raise WatermarkError('source_missing')
    size = in_path.stat().st_size
    if size <= 0 or size > max_bytes:
        raise WatermarkError('pdf_too_large')
    with in_path.open('rb') as handle:
        if not handle.read(5).startswith(b'%PDF-'):
            raise WatermarkError('invalid_pdf')

    safe_name = ' '.join(str(student_name or 'Student').split())[:60]
    safe_email = ' '.join(str(student_email or '').split())[:100]
    safe_date = ' '.join(str(access_date_ist or '').split())[:32]
    footer_text = f'Downloaded by {safe_name} \u00b7 {safe_email} \u00b7 {safe_date} \u00b7 tapmi-lockd.in'

    doc = pdfium.PdfDocument(str(in_path))
    try:
        page_count = len(doc)
        if page_count < 1 or page_count > max_pages:
            raise WatermarkError('too_many_pages')

        font = c.FPDFText_LoadStandardFont(doc.raw, b'Helvetica')
        if not font:
            raise WatermarkError('pdf_font_failed')

        for index in range(page_count):
            page = doc[index]
            try:
                left, bottom, width, height = _visible_box(page)
                if width <= 0 or height <= 0:
                    raise WatermarkError('invalid_page_dimensions')

                # Repeating diagonal LOCKD.IN grid (~10% opacity slate-blue, readable over graphics)
                diag_size = max(16.0, min(46.0, min(width, height) * 0.055))
                cols = (0.14, 0.56)
                rows = (0.22, 0.52, 0.80)
                for rx in cols:
                    for ry in rows:
                        _stamp_text(
                            doc.raw,
                            page.raw,
                            font,
                            'LOCKD.IN',
                            diag_size,
                            79, 115, 145, 26,
                            28.0,
                            left + width * rx,
                            bottom + height * ry,
                        )

                # Scale footer slightly on narrow pages so the full email + domain stay visible
                footer_size = max(6.0, min(8.0, width / max(65, len(footer_text) * 0.65)))
                _stamp_text(
                    doc.raw,
                    page.raw,
                    font,
                    footer_text,
                    footer_size,
                    32, 43, 54, 215,
                    0.0,
                    left + 18.0,
                    bottom + 10.0,
                )

                if not c.FPDFPage_GenerateContent(page.raw):
                    raise WatermarkError('pdf_generate_content_failed')
            finally:
                page.close()

        doc.save(str(out_path))
    finally:
        doc.close()

    if not out_path.is_file() or out_path.stat().st_size <= 0:
        raise WatermarkError('output_missing')

    verify = pdfium.PdfDocument(str(out_path))
    try:
        if len(verify) != page_count:
            raise WatermarkError('output_page_mismatch')
        first_tp = verify[0].get_textpage()
        try:
            first_text = first_tp.get_text_range()
        finally:
            first_tp.close()
        if 'LOCKD.IN' not in first_text or 'tapmi-lockd.in' not in first_text:
            raise WatermarkError('output_watermark_missing')
    finally:
        verify.close()

    return {'pages': page_count, 'bytes': out_path.stat().st_size}


def apply_preview_image_watermark(image: Image.Image, watermark_text: str = 'LOCKD.IN') -> Image.Image:
    """Composite a subtle repeating diagonal watermark onto a rendered JPEG preview page (~9% opacity)."""
    base = image.convert('RGBA')
    width, height = base.size
    overlay = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    font_size = max(22, min(52, round(min(width, height) / 22)))
    try:
        font = ImageFont.truetype('DejaVuSans-Bold.ttf', font_size)
    except Exception:
        try:
            font = ImageFont.truetype('C:/Windows/Fonts/arial.ttf', font_size)
        except Exception:
            font = ImageFont.load_default()

    tile_w = max(280, round(width * 0.48))
    tile_h = max(180, round(height * 0.30))
    tile = Image.new('RGBA', (tile_w, tile_h), (0, 0, 0, 0))
    tile_draw = ImageDraw.Draw(tile)
    tile_draw.text((24, tile_h // 2 - font_size // 2), watermark_text, fill=(79, 115, 145, 24), font=font)
    rotated = tile.rotate(28, expand=True, resample=Image.Resampling.BICUBIC)

    rw, rh = rotated.size
    for y in range(-rh // 3, height + rh // 3, max(120, rh // 2)):
        for x in range(-rw // 3, width + rw // 3, max(160, rw - 20)):
            overlay.alpha_composite(rotated, (x, y))

    # Avoid unused draw variable warning
    del draw
    combined = Image.alpha_composite(base, overlay).convert('RGB')
    return combined


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='Server-side PDF watermarking utility')
    parser.add_argument('--input', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--name', required=True)
    parser.add_argument('--email', required=True)
    parser.add_argument('--date', required=True)
    args = parser.parse_args(argv)
    try:
        watermark_pdf(Path(args.input), Path(args.output), args.name, args.email, args.date)
        return 0
    except Exception as exc:
        reason = str(exc) if isinstance(exc, WatermarkError) else 'watermark_failed'
        sys.stderr.write(reason + '\n')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

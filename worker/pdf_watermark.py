"""Unified server-side brand watermarking utility for PDF, PPTX, DOCX, XLSX, and Images.

Policy (Stage 1 Revised):
- NO student name, email, or personal identity inside watermarks.
- Watermark downloaded files with LOCKD.IN / tapmi-lockd.in branding only.
- Preserve editability on PPTX (slide masters/layouts), DOCX (headers), and XLSX (print header/footer).
- Fail closed if stamping or verification fails.
"""
import argparse
import ctypes
import math
from pathlib import Path
import zipfile

from PIL import Image, ImageDraw, ImageFont
import pypdfium2 as pdfium
import pypdfium2.raw as c

MAX_PDF_BYTES = 52_428_800  # 50 MB
MAX_PDF_PAGES = 300
BRAND_TEXT = 'LOCKD.IN'
BRAND_FOOTER = 'LOCKD.IN · tapmi-lockd.in'


class WatermarkError(RuntimeError):
    """Fail-closed watermarking error."""


def _wide_string(text: str):
    raw = text.encode('utf-16-le') + b'\x00\x00'
    buf = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    return ctypes.cast(buf, ctypes.POINTER(ctypes.c_ushort)), buf


def _stamp_pdf_text(
    doc_raw, page_raw, font, text: str, font_size: float,
    r: int, g: int, b: int, a: int, angle_deg: float, x: float, y: float,
):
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
    _student_name: str = '',
    _student_email: str = '',
    _access_date_ist: str = '',
    max_bytes: int = MAX_PDF_BYTES,
    max_pages: int = MAX_PDF_PAGES,
) -> dict:
    """Stamp repeating faint diagonal LOCKD.IN watermark and brand footer on every PDF page (zero PII)."""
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

                diag_size = max(16.0, min(46.0, min(width, height) * 0.055))
                cols = (0.14, 0.56)
                rows = (0.22, 0.52, 0.80)
                for rx in cols:
                    for ry in rows:
                        _stamp_pdf_text(
                            doc.raw, page.raw, font, BRAND_TEXT, diag_size,
                            79, 115, 145, 26, 28.0,
                            left + width * rx, bottom + height * ry,
                        )

                footer_size = max(7.0, min(9.0, width / max(50, len(BRAND_FOOTER) * 0.7)))
                _stamp_pdf_text(
                    doc.raw, page.raw, font, BRAND_FOOTER, footer_size,
                    32, 43, 54, 190, 0.0,
                    left + 18.0, bottom + 10.0,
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


def watermark_pptx(input_path: Path, output_path: Path, logo_path: Path | None = None) -> dict:
    """Add editable LOCKD.IN brand footer & optional corner badge across PPTX slide masters/layouts."""
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.util import Inches, Pt

    in_path = Path(input_path)
    out_path = Path(output_path)
    if not in_path.is_file() or not zipfile.is_zipfile(in_path):
        raise WatermarkError('invalid_pptx')

    prs = Presentation(str(in_path))
    slide_w = prs.slide_width or Inches(10)
    slide_h = prs.slide_height or Inches(7.5)
    stamped_masters = 0
    stamped_slides = 0

    for master in prs.slide_masters:
        try:
            box = master.shapes.add_textbox(Inches(0.35), slide_h - Inches(0.42), slide_w - Inches(0.7), Inches(0.32))
            tf = box.text_frame
            p = tf.paragraphs[0] if tf.paragraphs else tf.add_paragraph()
            run = p.add_run()
            run.text = BRAND_FOOTER
            run.font.size = Pt(9)
            run.font.color.rgb = RGBColor(79, 115, 145)
            if logo_path and logo_path.is_file():
                try:
                    master.shapes.add_picture(str(logo_path), slide_w - Inches(0.55), slide_h - Inches(0.48), height=Inches(0.28))
                except Exception:
                    pass
            stamped_masters += 1
        except Exception:
            continue

    # Also ensure slides that hide master shapes show a subtle footer
    for slide in prs.slides:
        try:
            box = slide.shapes.add_textbox(Inches(0.35), slide_h - Inches(0.36), Inches(3.2), Inches(0.28))
            tf = box.text_frame
            p = tf.paragraphs[0] if tf.paragraphs else tf.add_paragraph()
            run = p.add_run()
            run.text = BRAND_FOOTER
            run.font.size = Pt(8)
            run.font.color.rgb = RGBColor(91, 107, 122)
            stamped_slides += 1
        except Exception:
            continue

    if stamped_masters == 0 and stamped_slides == 0:
        raise WatermarkError('pptx_no_stampable_surfaces')

    prs.save(str(out_path))
    if not out_path.is_file() or not zipfile.is_zipfile(out_path):
        raise WatermarkError('pptx_output_invalid')
    return {'slides': len(prs.slides), 'masters': stamped_masters, 'bytes': out_path.stat().st_size}


def watermark_docx(input_path: Path, output_path: Path) -> dict:
    """Add editable LOCKD.IN header watermark to every DOCX section without flattening body text."""
    from docx import Document
    from docx.shared import Pt, RGBColor

    in_path = Path(input_path)
    out_path = Path(output_path)
    if not in_path.is_file() or not zipfile.is_zipfile(in_path):
        raise WatermarkError('invalid_docx')

    doc = Document(str(in_path))
    for section in doc.sections:
        header = section.header
        para = header.paragraphs[0] if header.paragraphs else header.add_paragraph()
        if BRAND_FOOTER not in para.text:
            run = para.add_run((' · ' if para.text.strip() else '') + BRAND_FOOTER)
            run.font.size = Pt(8.5)
            run.font.color.rgb = RGBColor(79, 115, 145)

    doc.save(str(out_path))
    if not out_path.is_file() or not zipfile.is_zipfile(out_path):
        raise WatermarkError('docx_output_invalid')
    return {'sections': len(doc.sections), 'bytes': out_path.stat().st_size}


def watermark_xlsx(input_path: Path, output_path: Path) -> dict:
    """Add LOCKD.IN branding to XLSX print header/footer on every sheet while preserving formulas."""
    from openpyxl import load_workbook

    in_path = Path(input_path)
    out_path = Path(output_path)
    if not in_path.is_file() or not zipfile.is_zipfile(in_path):
        raise WatermarkError('invalid_xlsx')

    wb = load_workbook(str(in_path))
    for ws in wb.worksheets:
        ws.oddHeader.right.text = BRAND_TEXT
        ws.oddFooter.left.text = BRAND_FOOTER

    wb.save(str(out_path))
    if not out_path.is_file() or not zipfile.is_zipfile(out_path):
        raise WatermarkError('xlsx_output_invalid')
    return {'sheets': len(wb.worksheets), 'bytes': out_path.stat().st_size}


def watermark_image(input_path: Path, output_path: Path, logo_path: Path | None = None) -> dict:
    """Add a compact LOCKD.IN brand mark in the bottom-right corner of an image."""
    in_path = Path(input_path)
    out_path = Path(output_path)
    if not in_path.is_file():
        raise WatermarkError('source_missing')

    with Image.open(in_path) as img:
        fmt = (img.format or 'PNG').upper()
        base = img.convert('RGBA')
        w, h = base.size

        badge_size = max(24, min(64, round(min(w, h) * 0.08)))
        if logo_path and logo_path.is_file():
            try:
                with Image.open(logo_path) as logo:
                    badge = logo.convert('RGBA').resize((badge_size, badge_size), Image.Resampling.LANCZOS)
                    alpha = badge.split()[3].point(lambda p: round(p * 0.72))
                    badge.putalpha(alpha)
                    base.alpha_composite(badge, (max(8, w - badge_size - 14), max(8, h - badge_size - 14)))
            except Exception:
                pass
        else:
            draw = ImageDraw.Draw(base)
            font = ImageFont.load_default()
            draw.text((max(8, w - 130), max(8, h - 22)), BRAND_FOOTER, fill=(32, 43, 54, 180), font=font)

        if fmt in ('JPEG', 'JPG'):
            base.convert('RGB').save(out_path, format='JPEG', quality=90)
        else:
            base.save(out_path, format='PNG')

    if not out_path.is_file() or out_path.stat().st_size <= 0:
        raise WatermarkError('image_output_invalid')
    return {'bytes': out_path.stat().st_size}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='Server-side brand watermarking utility')
    parser.add_argument('--format', default='pdf', choices=['pdf', 'pptx', 'docx', 'xlsx', 'image'])
    parser.add_argument('--input', required=True)
    parser.add_argument('--output', required=True)
    parser.add_argument('--logo', default='public/lockdin-logo.png')
    # Optional legacy flags preserved for backwards compatibility (never embedded)
    parser.add_argument('--name', default='')
    parser.add_argument('--email', default='')
    parser.add_argument('--date', default='')
    args = parser.parse_args(argv)
    try:
        in_path = Path(args.input)
        out_path = Path(args.output)
        logo = Path(args.logo) if args.logo else None
        if args.format == 'pdf':
            watermark_pdf(in_path, out_path)
        elif args.format == 'pptx':
            watermark_pptx(in_path, out_path, logo)
        elif args.format == 'docx':
            watermark_docx(in_path, out_path)
        elif args.format == 'xlsx':
            watermark_xlsx(in_path, out_path)
        elif args.format == 'image':
            watermark_image(in_path, out_path, logo)
        return 0
    except Exception as exc:
        reason = str(exc) if isinstance(exc, WatermarkError) else 'watermark_failed'
        import sys
        sys.stderr.write(reason + '\n')
        return 1


if __name__ == '__main__':
    raise SystemExit(main())

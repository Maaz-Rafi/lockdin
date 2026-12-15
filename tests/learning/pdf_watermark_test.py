import random
from pathlib import Path
import sys
import tempfile
import unittest

from PIL import Image
import pypdfium2 as pdfium
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'worker'))
import pdf_watermark  # noqa: E402


def _extract_pdf_page_texts(pdf_path: Path) -> list[str]:
    doc = pdfium.PdfDocument(str(pdf_path))
    texts = []
    try:
        for i in range(len(doc)):
            page = doc[i]
            tp = page.get_textpage()
            try:
                texts.append(tp.get_text_bounded())
            finally:
                tp.close()
                page.close()
    finally:
        doc.close()
    return texts


def _create_sample_pdf(path: Path, pages: int, with_image: bool = False):
    c = canvas.Canvas(str(path), pagesize=(595, 842))
    img_path = path.parent / 'embed.png'
    if with_image:
        Image.new('RGB', (160, 100), (40, 90, 140)).save(img_path)
    for idx in range(pages):
        c.setFont('Helvetica', 14)
        c.drawString(72, 760, f'LOCKD.IN Test Page {idx + 1}')
        if with_image:
            c.drawImage(ImageReader(str(img_path)), 72, 540, width=200, height=120)
        c.showPage()
    c.save()


class PdfWatermarkTests(unittest.TestCase):
    def test_small_and_image_pdf_are_watermarked_without_altering_original(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / 'small_with_image.pdf'
            out = root / 'watermarked.pdf'
            _create_sample_pdf(src, pages=3, with_image=True)
            before_bytes = src.read_bytes()

            meta = pdf_watermark.watermark_pdf(
                src, out, 'Maaz Rafi', 'maaz@tapmi.edu.in', '15 Dec 2026'
            )

            self.assertEqual(meta['pages'], 3)
            self.assertEqual(src.read_bytes(), before_bytes)
            texts = _extract_pdf_page_texts(out)
            self.assertEqual(len(texts), 3)
            for page_text in texts:
                self.assertIn('LOCKD.IN', page_text)
                self.assertIn('tapmi-lockd.in', page_text)
                self.assertNotIn('Maaz Rafi', page_text)
                self.assertNotIn('maaz@tapmi.edu.in', page_text)

    def test_large_graphics_and_image_multipage_pdf(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / 'large_graphics.pdf'
            out = root / 'large_graphics_watermarked.pdf'
            noisy = Image.frombytes('RGB', (1400, 1400), random.Random(7).randbytes(1400 * 1400 * 3))
            c = canvas.Canvas(str(src), pagesize=(612, 792))
            for n in range(5):
                c.setFillColorRGB(0.12, 0.25, 0.42)
                c.rect(40, 680, 520, 60, fill=1, stroke=0)
                c.setFillColorRGB(0, 0, 0)
                c.drawString(56, 705, f'LOCKD.IN Large Graphics Page {n + 1}')
                c.drawImage(ImageReader(noisy), 60, 140, width=480, height=480)
                c.showPage()
            c.save()
            self.assertGreater(src.stat().st_size, 5_000_000)

            meta = pdf_watermark.watermark_pdf(
                src, out, 'Priya Nair', 'priya@tapmi.edu.in', '15 Dec 2026'
            )
            self.assertEqual(meta['pages'], 5)
            texts = _extract_pdf_page_texts(out)
            self.assertEqual(len(texts), 5)
            for page_text in texts:
                self.assertIn('LOCKD.IN', page_text)
                self.assertNotIn('priya@tapmi.edu.in', page_text)

    def test_pptx_docx_xlsx_and_image_brand_stamping_preserves_editability(self):
        from pptx import Presentation
        from docx import Document
        from openpyxl import Workbook, load_workbook

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pptx_in = root / 'deck.pptx'
            pptx_out = root / 'deck_stamped.pptx'
            prs = Presentation()
            slide = prs.slides.add_slide(prs.slide_layouts[1])
            slide.shapes.title.text = 'Session 1 Slides'
            prs.save(str(pptx_in))
            res_pptx = pdf_watermark.watermark_pptx(pptx_in, pptx_out)
            self.assertGreater(res_pptx['slides'], 0)
            reopened_prs = Presentation(str(pptx_out))
            self.assertEqual(reopened_prs.slides[0].shapes.title.text, 'Session 1 Slides')

            docx_in = root / 'notes.docx'
            docx_out = root / 'notes_stamped.docx'
            d = Document()
            d.add_paragraph('Editable study paragraph')
            d.save(str(docx_in))
            res_docx = pdf_watermark.watermark_docx(docx_in, docx_out)
            self.assertGreater(res_docx['sections'], 0)
            reopened_doc = Document(str(docx_out))
            self.assertEqual(reopened_doc.paragraphs[0].text, 'Editable study paragraph')
            self.assertIn('LOCKD.IN', reopened_doc.sections[0].header.paragraphs[0].text)

            xlsx_in = root / 'sheet.xlsx'
            xlsx_out = root / 'sheet_stamped.xlsx'
            wb = Workbook()
            ws = wb.active
            ws['A1'] = 10
            ws['A2'] = '=A1*2'
            wb.save(str(xlsx_in))
            res_xlsx = pdf_watermark.watermark_xlsx(xlsx_in, xlsx_out)
            self.assertGreater(res_xlsx['sheets'], 0)
            reopened_wb = load_workbook(str(xlsx_out), data_only=False)
            self.assertEqual(reopened_wb.active['A2'].value, '=A1*2')
            self.assertIn('LOCKD.IN', reopened_wb.active.oddFooter.left.text)

            img_in = root / 'diagram.png'
            img_out = root / 'diagram_stamped.png'
            Image.new('RGB', (400, 300), (240, 240, 240)).save(img_in)
            res_img = pdf_watermark.watermark_image(img_in, img_out)
            self.assertGreater(res_img['bytes'], 0)

    def test_300_page_boundary_succeeds_and_301_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pdf_300 = root / 'p300.pdf'
            out_300 = root / 'p300_out.pdf'
            _create_sample_pdf(pdf_300, pages=300, with_image=False)
            meta = pdf_watermark.watermark_pdf(
                pdf_300, out_300, 'Boundary User', 'b@tapmi.edu.in', '15 Dec 2026'
            )
            self.assertEqual(meta['pages'], 300)
            texts = _extract_pdf_page_texts(out_300)
            self.assertEqual(len(texts), 300)
            self.assertIn('Boundary User', texts[-1])

            pdf_301 = root / 'p301.pdf'
            out_301 = root / 'p301_out.pdf'
            _create_sample_pdf(pdf_301, pages=301, with_image=False)
            with self.assertRaisesRegex(pdf_watermark.WatermarkError, 'too_many_pages'):
                pdf_watermark.watermark_pdf(
                    pdf_301, out_301, 'Boundary User', 'b@tapmi.edu.in', '15 Dec 2026'
                )
            self.assertFalse(out_301.exists())

    def test_invalid_or_oversized_pdf_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            corrupt = root / 'corrupt.pdf'
            corrupt.write_bytes(b'not-a-pdf')
            out = root / 'out.pdf'
            with self.assertRaisesRegex(pdf_watermark.WatermarkError, 'invalid_pdf'):
                pdf_watermark.watermark_pdf(
                    corrupt, out, 'Test User', 't@tapmi.edu.in', '15 Dec 2026'
                )

            small = root / 'tiny.pdf'
            _create_sample_pdf(small, pages=1)
            with self.assertRaisesRegex(pdf_watermark.WatermarkError, 'pdf_too_large'):
                pdf_watermark.watermark_pdf(
                    small, out, 'Test User', 't@tapmi.edu.in', '15 Dec 2026', max_bytes=10
                )

    def test_preview_image_watermark_applies_pixels(self):
        blank = Image.new('RGB', (1200, 1600), (255, 255, 255))
        stamped = pdf_watermark.apply_preview_image_watermark(blank, 'LOCKD.IN')
        self.assertEqual(stamped.size, (1200, 1600))
        self.assertEqual(stamped.mode, 'RGB')
        # White blank page should have non-white diagonal watermark pixels baked in
        extrema = stamped.getextrema()
        self.assertTrue(any(lo < 255 for lo, _ in extrema))


if __name__ == '__main__':
    unittest.main()

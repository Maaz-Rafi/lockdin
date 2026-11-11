import importlib.util
from pathlib import Path
import tempfile
import unittest
import random
import subprocess
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from pptx import Presentation
from pptx.util import Inches
from PIL import Image, ImageDraw, ImageFont
ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('learning_worker',ROOT/'worker/run.py')
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
FIXTURES = ROOT/'test-results/learning-fixtures'
FIXTURES.mkdir(parents=True,exist_ok=True)
text = 'Assets are economic resources controlled by a business. Liabilities describe obligations to creditors. Equity represents the owners residual interest after subtracting obligations from resources.'


def fixtures():
    pdf=FIXTURES/'accounting.pdf'
    document=canvas.Canvas(str(pdf))
    for n in range(2):
        document.drawString(50,780,f'Accounting concepts — page {n+1}')
        for i, sentence in enumerate(text.split('. ')):
            document.drawString(50,740-i*25,sentence)
        document.showPage()
    document.save()
    deck=Presentation()
    for title,body in [('Anthropology Chapter','Culture shapes shared practices and values.'),('Field methods','Ethnography studies everyday life through observation.')]:
        slide=deck.slides.add_slide(deck.slide_layouts[1]);slide.shapes.title.text=title;slide.placeholders[1].text=body
    deck.save(str(FIXTURES/'anthropology.pptx'))
    image=Image.new('RGB',(1400,1800),'white');draw=ImageDraw.Draw(image)
    font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',40)
    draw.text((80,150),'Student revision notes: Culture and society',font=font,fill='black')
    draw.text((80,250),'Observation helps us study everyday practices.',font=font,fill='black')
    image.save(FIXTURES/'scan.pdf','PDF')
    image.save(FIXTURES/'scan.png')
    image.save(FIXTURES/'scan.jpeg')
    # A valid PDF above the buffered serverless response limit, without course content.
    noisy = Image.frombytes('RGB', (1500, 1500), random.Random(1).randbytes(6_750_000))
    large = canvas.Canvas(str(FIXTURES/'large.pdf'))
    large.drawImage(ImageReader(noisy), 30, 60, 500, 500)
    large.drawString(50,780,text)
    large.save()


class WorkerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls): fixtures()

    def test_pdf_pages_and_page_citations(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            pages,chunks,warnings=worker.render_document(FIXTURES/'accounting.pdf',Path(temp))
            self.assertEqual(len(pages),2)
            self.assertEqual({c['page_number'] for c in chunks},{1,2})
            self.assertTrue(any('Assets' in c['content'] for c in chunks))
            self.assertTrue((Path(temp)/'0001.jpg').exists())
            self.assertLessEqual(max(pages[0]['width'],pages[0]['height']),2001)

    def test_pptx_conversion_preserves_slides(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            pages,chunks,warnings=worker.render_document(FIXTURES/'anthropology.pptx',Path(temp))
            self.assertEqual(len(pages),2)
            self.assertTrue(any('Ethnography' in c['content'] for c in chunks))

    def test_scanned_pdf_ocr(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            pages,chunks,warnings=worker.render_document(FIXTURES/'scan.pdf',Path(temp))
            self.assertEqual(len(pages),1)
            self.assertTrue(any('Culture' in c['content'] for c in chunks))

    def test_scanned_image_previews_and_ocr(self):
        for extension in ('jpeg', 'png'):
            with self.subTest(extension=extension), tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
                pages, chunks, _ = worker.render_document(FIXTURES/f'scan.{extension}', Path(temp))
                self.assertEqual(len(pages),1)
                self.assertTrue(any('Culture' in c['content'] for c in chunks))
                self.assertTrue((Path(temp)/'0001.jpg').exists())

    def test_legacy_powerpoint_conversion(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            target = Path(temp)
            subprocess.run([worker.office_path(), '-env:UserInstallation='+(target/'fixture-profile').as_uri(),
                            '--headless','--convert-to','ppt:MS PowerPoint 97','--outdir',str(target),
                            str(FIXTURES/'anthropology.pptx')],check=True,timeout=120,
                           stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            legacy = target/'anthropology.ppt'
            pages, chunks, _ = worker.render_document(legacy,target)
            self.assertEqual(len(pages),2)
            self.assertTrue(any('Ethnography' in c['content'] for c in chunks))
            (FIXTURES/'anthropology.ppt').write_bytes(legacy.read_bytes())

    def test_private_text_and_docx_keep_readable_page_citations(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            target = Path(temp)
            plain = target / 'notes.txt'
            plain.write_text('Ethnography explores shared practices.\n' * 45, encoding='utf-8')
            pages, chunks, _ = worker.render_document(plain, target)
            self.assertEqual(len(pages), 2)
            self.assertEqual({c['page_number'] for c in chunks}, {1, 2})
            self.assertTrue((target / '0002.jpg').exists())
            subprocess.run([worker.office_path(), '-env:UserInstallation=' + (target / 'docx-fixture').as_uri(),
                            '--headless', '--convert-to', 'docx', '--outdir', str(target), str(plain)],
                           check=True, timeout=120, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            pages, chunks, _ = worker.render_document(target / 'notes.docx', target)
            self.assertTrue(pages)
            self.assertTrue(any('Ethnography' in c['content'] for c in chunks))
            plain.write_bytes(b'\x00\xff\x0f')
            with self.assertRaisesRegex(worker.ProcessingError, 'invalid_file'):
                worker.render_document(plain, target)

    def test_mislabeled_scan_is_rejected(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            fake = Path(temp)/'invalid.png'
            fake.write_bytes((FIXTURES/'scan.jpeg').read_bytes())
            with self.assertRaisesRegex(worker.ProcessingError,'invalid_file'):
                worker.render_document(fake, Path(temp))

    def test_page_limit_rejects_before_activation(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            with self.assertRaises(worker.ProcessingError):
                worker.render_document(FIXTURES/'accounting.pdf',Path(temp),max_pages=1)


if __name__=='__main__':unittest.main()

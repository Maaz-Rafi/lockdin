import importlib.util
from pathlib import Path
import tempfile
import unittest
from reportlab.pdfgen import canvas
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

    def test_page_limit_rejects_before_activation(self):
        with tempfile.TemporaryDirectory(dir=FIXTURES) as temp:
            with self.assertRaises(worker.ProcessingError):
                worker.render_document(FIXTURES/'accounting.pdf',Path(temp),max_pages=1)


if __name__=='__main__':unittest.main()

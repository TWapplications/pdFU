# Test forms for "Find the fields for me" (auto-detect), each with the fields a person would expect
# (top-left origin, points): typed ____ and ☐, drawn lines, boxed government-style form, Word table.
# With PyMuPDF installed it also makes scanned copies (a picture, slightly turned, with specks) and
# scanned copies with an OCR word layer.
import json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures'))
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('DejaVu', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
W, H = 612, 792
truth = {}
def T(name, x, y, w, h, t='text'): truth[cur].append({'x': x, 'y': y, 'w': w, 'h': h, 'type': t})

# A: typed underscores and dot leaders, ☐ check boxes (a Word-style form)
cur = 'ad_underscores'; truth[cur] = []
c = canvas.Canvas(cur + '.pdf', pagesize=(W, H)); f = 'Helvetica'
c.setFont('Helvetica-Bold', 16); c.drawString(72, H - 72, 'Visitor Registration')
def us(x, y, label, n, t='text'):
    c.setFont(f, 11); c.drawString(x, H - y, label + ' ' + '_' * n)
    lw = c.stringWidth(label + ' ', f, 11); uw = c.stringWidth('_' * n, f, 11)
    T(label, x + lw, y - 13, uw, 15, t)
us(72, 120, 'Full name:', 40); us(72, 150, 'Company:', 25); us(360, 150, 'Date:', 15, 'date')
us(72, 180, 'Phone:', 20); us(320, 180, 'Email:', 26)
c.setFont(f, 11); s = 'Address ' + '.' * 70; c.drawString(72, H - 210, s)
lw = c.stringWidth('Address ', f, 11); T('Address', 72 + lw, 210 - 13, c.stringWidth('.' * 70, f, 11), 15)
c.setFont(f, 11); c.drawString(72, H - 250, 'Reason for visit:')
x = 72
for lab in ['Meeting', 'Delivery', 'Interview', 'Other']:
    c.setFont('DejaVu', 12); c.drawString(x, H - 272, '☐'); T(lab, x, 272 - 10, 9, 10, 'check')
    c.setFont(f, 11); c.drawString(x + 15, H - 272, lab); x += 110
us(72, 320, 'Host name:', 30)
us(72, 360, 'Visitor signature:', 34, 'signature')
c.setFont(f, 9); c.drawString(72, H - 400, 'Please return this form to reception. Underlined text is not a field:')
c.setFont(f, 11); c.drawString(72, H - 420, 'Important notice'); c.line(72, H - 422, 72 + c.stringWidth('Important notice', f, 11), H - 422)
c.save()

# B: labels with drawn lines, dashed lines made of tiny pieces, a label above its line
cur = 'ad_lines'; truth[cur] = []
c = canvas.Canvas(cur + '.pdf', pagesize=(W, H))
c.setFont('Helvetica-Bold', 15); c.drawString(72, H - 72, 'Equipment Loan Request')
c.setLineWidth(0.7)
def ln(x, y, label, x2, t='text'):
    c.setFont('Helvetica', 11); c.drawString(x, H - y, label)
    x1 = x + c.stringWidth(label, 'Helvetica', 11) + 6; c.line(x1, H - y - 2, x2, H - y - 2); T(label, x1, y - 14, x2 - x1, 14, t)
ln(72, 120, 'Employee name', 330); ln(350, 120, 'ID number', 540)
ln(72, 150, 'Department', 540)
# dashed: many tiny segments
c.setFont('Helvetica', 11); c.drawString(72, H - 180, 'Item requested'); x1 = 72 + c.stringWidth('Item requested', 'Helvetica', 11) + 6
xx = x1
while xx < 540: c.line(xx, H - 182, min(xx + 2, 540), H - 182); xx += 4
T('Item', x1, 180 - 14, 540 - x1, 14)
# label below the line (signature style)
c.line(72, H - 250, 280, H - 250); c.setFont('Helvetica', 8); c.drawString(72, H - 260, 'Signature of employee'); T('sig', 72, 250 - 22, 208, 21, 'signature')
c.line(330, H - 250, 540, H - 250); c.drawString(330, H - 260, 'Date'); T('date', 330, 250 - 16, 210, 15, 'date')
# a line spanning margin to margin with label sitting on it
c.setFont('Helvetica', 11); c.drawString(72, H - 300, 'Purpose:'); c.line(72, H - 302, 540, H - 302)
T('Purpose', 72 + c.stringWidth('Purpose:', 'Helvetica', 11) + 3, 300 - 14, 540 - 72 - c.stringWidth('Purpose:', 'Helvetica', 11) - 3, 14)
c.line(72, H - 326, 540, H - 326); T('Purpose 2', 72, 326 - 16, 468, 15)
# decorative rule under the heading (long, near the top, text right above) - not a field
c.setLineWidth(2); c.line(72, H - 80, 540, H - 80)
c.save()

# C: boxed government-style form: label in the box's top-left, table, square boxes, signature box
cur = 'ad_boxes'; truth[cur] = []
c = canvas.Canvas(cur + '.pdf', pagesize=(W, H))
c.setFont('Helvetica-Bold', 14); c.drawString(54, H - 60, 'INSPECTION REPORT')
c.setLineWidth(0.8)
def box(x, y, w, h, label, t='text'):
    c.rect(x, H - y - h, w, h); c.setFont('Helvetica', 7); c.drawString(x + 3, H - y - 8, label)
    T(label, x + 2, y + 10, w - 4, h - 11, t)
box(54, 80, 300, 30, '1. SITE NAME'); box(354, 80, 204, 30, '2. INSPECTION DATE', 'date')
box(54, 110, 504, 30, '3. ADDRESS')
box(54, 140, 168, 30, '4. INSPECTOR'); box(222, 140, 168, 30, '5. LICENCE NO.'); box(390, 140, 168, 30, '6. PHONE')
# table drawn with lines: header + 5 rows, 4 columns
top = 190; cols = [54, 110, 330, 440, 558]; rh = 20
c.setFont('Helvetica-Bold', 9)
for i, hd in enumerate(['No.', 'Item checked', 'Result', 'Initials']): c.drawString(cols[i] + 3, H - top - 14, hd)
for r in range(7): c.line(54, H - top - r * rh, 558, H - top - r * rh)
for x in cols: c.line(x, H - top, x, H - top - 6 * rh)
for r in range(1, 6):
    for i in range(4): T('cell', cols[i] + 1, top + r * rh + 1, cols[i + 1] - cols[i] - 2, rh - 2)
# square check boxes drawn as rects
c.setFont('Helvetica', 10); c.drawString(54, H - 345, 'Overall result:')
for i, lab in enumerate(['Pass', 'Fail', 'Re-inspect']):
    x = 140 + i * 90; c.rect(x, H - 347, 9, 9); c.drawString(x + 14, H - 345, lab); T(lab, x, 338, 9, 9, 'check')
# comments box: big, label inside top-left
c.rect(54, H - 470, 504, 105); c.setFont('Helvetica', 7); c.drawString(57, H - 373, '7. COMMENTS'); T('comments', 56, 375, 500, 93, 'multiline')
# signature row
box(54, 490, 330, 40, '8. SIGNATURE OF INSPECTOR', 'signature'); box(384, 490, 174, 40, '9. DATE SIGNED', 'date')
# an info box full of text: not a field
c.rect(54, H - 600, 504, 50); c.setFont('Helvetica', 8)
c.drawString(58, H - 562, 'This report must be kept on site for 12 months. Copies are to be sent to the regional office within 7 days'); c.drawString(58, H - 574, 'of the inspection. Failure to do so may result in further action.')
c.save()

# D: Word-exported table: borders as thin filled rectangles, label column + answer column
cur = 'ad_wordtable'; truth[cur] = []
c = canvas.Canvas(cur + '.pdf', pagesize=(W, H))
c.setFont('Helvetica-Bold', 14); c.drawString(72, H - 70, 'New Starter Details')
rows = ['First name', 'Surname', 'Start date', 'Job title', 'Manager', 'Emergency contact']
top = 90; rh = 24; xs = [72, 220, 540]
c.setFillColorRGB(0, 0, 0)
for r in range(len(rows) + 1): c.rect(72, H - top - r * rh - 0.5, 468, 0.5, stroke=0, fill=1)
for x in xs: c.rect(x - 0.25, H - top - len(rows) * rh, 0.5, len(rows) * rh, stroke=0, fill=1)
c.setFillColorRGB(0.85, 0.88, 0.95)
for r, lab in enumerate(rows):
    c.setFillColorRGB(0.9, 0.92, 0.96); c.rect(72.3, H - top - (r + 1) * rh + 0.3, 147.5, rh - 0.8, stroke=0, fill=1)
    c.setFillColorRGB(0, 0, 0); c.setFont('Helvetica', 10); c.drawString(78, H - top - r * rh - 16, lab)
    T(lab, 221, top + r * rh + 1, 318, rh - 2, 'date' if 'date' in lab else 'text')
# a filled heading bar with white text: not a field
c.setFillColorRGB(0.2, 0.3, 0.5); c.rect(72, H - 300, 468, 20, stroke=0, fill=1); c.setFillColorRGB(1, 1, 1); c.drawString(78, H - 294, 'Office use only')
c.setFillColorRGB(0, 0, 0); c.setFont('Helvetica', 10); c.drawString(72, H - 330, 'Payroll number:'); c.rect(160, H - 336, 150, 18); T('payroll', 161, 319, 148, 16)
c.drawString(330, H - 330, 'Approved'); c.rect(385, H - 332, 10, 10); T('Approved', 385, 322, 10, 10, 'check')
c.save()
try:
    import pymupdf, random
    from PIL import Image, ImageFilter
    for key in list(truth):
        page = pymupdf.open(key + '.pdf')[0]
        pix = page.get_pixmap(dpi=150, colorspace=pymupdf.csGRAY)
        im = Image.frombytes('L', (pix.width, pix.height), pix.samples).rotate(0.35, resample=Image.BICUBIC, fillcolor=255).filter(ImageFilter.GaussianBlur(0.6))
        px = im.load(); random.seed(1)
        for _ in range(4000): px[random.randrange(im.width), random.randrange(im.height)] = random.randrange(120, 230)
        im.save('_scan.png')
        for kind in ('scan', 'ocr'):
            out = pymupdf.open(); p = out.new_page(width=page.rect.width, height=page.rect.height); p.insert_image(p.rect, filename='_scan.png')
            if kind == 'ocr':
                for b in page.get_text('dict')['blocks']:
                    for l in b.get('lines', []):
                        for sp in l['spans']:
                            if sp['text'].strip() and '☐' not in sp['text']: p.insert_text(sp['origin'], sp['text'], fontsize=sp['size'], fontname='helv', render_mode=3)
            out.save(f'{kind}_{key}.pdf'); truth[f'{kind}_{key}'] = truth[key]
        os.remove('_scan.png')
except ImportError:
    print('PyMuPDF not installed: no scanned copies')
json.dump(truth, open('ad_truth.json', 'w'), indent=0)
print({k: len(v) for k, v in truth.items()})

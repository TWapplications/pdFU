# Makes fixtures/qs_*.pdf: forms to sign with Quick sign. The same delivery slip with other data, and forms that only look like it
import io, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
W, H = letter
here = os.path.dirname(os.path.abspath(__file__)) + '/fixtures/'
B = 'Helvetica-Bold'

def slip(c, no, customer, address, items, title='DELIVERY SLIP', company='Northwind Supply Ltd.', labels=('Received by', 'Date'), extra=(), ink=False, drop=0, foot='Goods remain the property of Northwind until paid.'):
    T = lambda x, y, s, size=10, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s))
    T(60, 60, title, 20, B); T(60, 80, company, 11, B); T(60, 94, '14 Harbour Road, Unit 6')
    T(400, 60, 'Slip no:'); T(460, 60, no); T(400, 76, 'Ordered:'); T(460, 76, '0' + no[-1] + '/11/2026')
    T(60, 130, 'Customer:', 10, B); T(125, 130, customer); T(60, 146, 'Deliver to:', 10, B); T(125, 146, address)
    y = 185; [T(x, y, s, 10, B) for x, s in ((60, 'Item'), (140, 'Description'), (420, 'Ordered'), (490, 'Shipped'))]; c.line(60, H - y - 5, 552, H - y - 5)
    for a, d, n in items: y += 18; T(60, y, a); T(140, y, d); T(420, y, n); T(490, y, n)
    y += 40 + drop
    for s in extra: T(60, y, s); y += 16
    T(60, y, 'I have checked the goods above and they arrived complete and undamaged.'); y += 60
    c.line(130, H - y, 330, H - y); T(60, y, labels[0]); c.line(400, H - y, 520, H - y); T(365, y, labels[1])
    if ink:
        c.setLineWidth(1.6); p = c.beginPath(); p.moveTo(150, H - y + 4)
        for i in range(14): p.lineTo(155 + i * 9, H - y + (22 if i % 2 else 3))
        c.drawPath(p); c.setLineWidth(1)
    y += 34; T(60, y, 'Print name:'); c.line(130, H - y, 330, H - y)
    T(60, 740, foot, 8)
    return y

def file(name, *pages):
    c = canvas.Canvas(here + name, pagesize=letter, invariant=1)
    for f in pages: f(c); c.showPage()
    c.save()
I1 = [('A-100', 'Galvanized bracket', '12'), ('A-101', 'Hinge', '4')]
I2 = [('C-%d' % i, d, str(i)) for i, d in enumerate(['Door closer', 'Lock set', 'Threshold', 'Weather strip', 'Kick plate', 'Viewer', 'Door stop', 'Push bar', 'Pull handle'], 2)]
one = lambda c: slip(c, '20411', 'Acme Ltd', '5 King Street', I1)
two = lambda c: slip(c, '20977', 'Riverside Builders', '88 Mill Lane, Dock 2', I2)
three = lambda c: slip(c, '21003', 'Baker & Sons', '1 Station Road', I1[:1], drop=30)
file('qs_a.pdf', one); file('qs_b.pdf', two); file('qs_three.pdf', one, two, three); file('qs_signed.pdf', lambda c: slip(c, '20500', 'Acme Ltd', '5 King Street', I1, ink=True))
# the same company, another form: a quote. Not to be signed as a slip
file('qs_quote.pdf', lambda c: slip(c, '7001', 'Acme Ltd', '5 King Street', I1, title='QUOTATION', labels=('Prepared by', 'Valid until'), foot='Prices are valid for thirty days.'))
# the slip after the company changed it: some of the words are the same
file('qs_changed.pdf', lambda c: slip(c, '30001', 'Acme Ltd', '5 King Street', I1, title='PROOF OF DELIVERY', company='Northwind Group Inc.', extra=['Returns are accepted for ten days with this paper.'], foot='Northwind Group Inc., all rights reserved.'))

def page(c, kind):                               # a page of an agreement: words only, or the page to sign
    T = lambda x, y, s, size=10, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s))
    if kind == 'sign':
        T(60, 60, 'SIGNATURES', 16, B); T(60, 90, 'The parties have signed this agreement on the dates below.')
        for x, who in ((60, 'THE CLIENT'), (330, 'THE CONTRACTOR')):
            T(x, 150, who, 10, B)
            for k, l in enumerate(('Signature', 'Name', 'Date')): y = 200 + 40 * k; c.line(x + 60, H - y, x + 230, H - y); T(x, y, l)
    else:
        T(60, 60, 'SERVICE AGREEMENT' if kind == 0 else 'Terms, part %d' % kind, 18, B)
        for k in range(18): T(60, 100 + 20 * k, 'Clause %d: the contractor does the work in the way that was agreed for part %s.' % (k + 1, 'abcdefgh'[kind]))
file('qs_contract.pdf', lambda c: page(c, 0), lambda c: page(c, 'sign')); file('qs_contract2.pdf', *[(lambda k: lambda c: page(c, k))(k) for k in range(4)], lambda c: page(c, 'sign'))

# scans of the slip: pictures, slightly turned, with no words in them
import pypdfium2 as pdfium
from PIL import Image
from reportlab.lib.utils import ImageReader
def scan(src, out, turn):
    im = pdfium.PdfDocument(here + src)[0].render(scale=200 / 72).to_pil().convert('L').rotate(turn, fillcolor=255, resample=Image.BICUBIC); buf = io.BytesIO(); im.save(buf, 'JPEG', quality=60); buf.seek(0)
    c = canvas.Canvas(here + out, pagesize=letter, invariant=1); c.drawImage(ImageReader(buf), 0, 0, W, H); c.showPage(); c.save()
scan('qs_a.pdf', 'qs_scan_a.pdf', 0.3); scan('qs_b.pdf', 'qs_scan_b.pdf', -0.4)

# a form with fields to fill in and a line to sign, and an inspection sheet with three lines and two boxes to mark
def fill(c, no):
    T = lambda x, y, s, size=10, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s)); F = c.acroForm
    T(60, 60, 'VENDOR REGISTRATION', 18, B); T(400, 60, 'Request ' + no); y = 110
    for n, l in (('company', 'Company'), ('contact', 'Contact person'), ('amount', 'Amount asked'), ('day', 'Date filled in')): T(60, y, l); F.textfield(name=n, x=170, y=H - y - 5, width=220, height=18, borderWidth=1); y += 30
    T(60, y, 'We pay taxes in this province'); F.checkbox(name='taxes', x=260, y=H - y - 2, size=12); y += 30
    T(60, y, 'Region'); F.choice(name='region', value='Choose', options=['Choose', 'East', 'West'], x=170, y=H - y - 5, width=120, height=18, borderWidth=1); y += 60
    T(60, y, 'Authorized signature'); c.line(170, H - y - 2, 390, H - y - 2)
file('qf_a.pdf', lambda c: fill(c, 'A-17')); file('qf_b.pdf', lambda c: fill(c, 'B-42'))
def sheet(c, unit, n):
    T = lambda x, y, s, size=10, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s))
    T(60, 60, 'INSPECTION SHEET', 18, B); T(60, 90, 'Unit:'); T(100, 90, unit); y = 130
    for i in range(n): T(60, y, 'Reading %d taken at the pump: %d psi' % (i + 1, 40 + i)); y += 15
    y += 20
    for l in ('Accepted', 'Rejected'): c.rect(60, H - y - 1, 10, 10); T(78, y, l); y += 20
    y += 30
    for l in ('Inspector', 'Supervisor', 'Initials'): T(60, y, l); c.line(130, H - y - 2, 290, H - y - 2); T(330, y, 'Date'); c.line(360, H - y - 2, 460, H - y - 2); y += 45
file('qs_sheet1.pdf', lambda c: sheet(c, 'P-101', 3)); file('qs_sheet2.pdf', lambda c: sheet(c, 'P-207', 8))

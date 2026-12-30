# Makes fixtures/ticks.pdf (tick boxes in and beside tables, drawn in the ways programs draw them) and ticks_scan.pdf (the same as a picture)
import io, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
W, H = letter
here = os.path.dirname(os.path.abspath(__file__)) + '/fixtures/'
B = 'Helvetica-Bold'
def draw(c, form):
    T = lambda x, y, s, size=10, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s))
    def box(x, y, on=None, s=10):                # (y: the bottom)
        c.setLineWidth(1); c.rect(x, H - y, s, s)
        if on == 'x': c.line(x + 2, H - y + 2, x + s - 2, H - y + s - 2); c.line(x + 2, H - y + s - 2, x + s - 2, H - y + 2)
        if on == 'v': c.setLineWidth(1.4); c.line(x + 2, H - y + 5, x + 4, H - y + 2); c.line(x + 4, H - y + 2, x + s - 1.5, H - y + s - 1.5)
        if on == 't': T(x + 1.7, y - 1.5, 'X', 10, B)
    T(60, 60, 'INSPECTION', 16, B)
    xs, y = [60, 130, 330, 400, 470], 90          # lines round the cells, a tick box in two of the columns
    rows = [('Code', 'Check', 'Yes', 'No'), ('1', 'Mill test reports included', 'v', ''), ('2', 'Welds looked at', '', 'x'), ('3', 'Paint', 't', ''), ('4', 'Labels', '', '')]
    c.setLineWidth(0.8)
    for i in range(6): c.line(60, H - 90 - 20 * i, 470, H - 90 - 20 * i)
    for x in xs: c.line(x, H - 90, x, H - 190)
    for i, r in enumerate(rows):
        b = 104 + 20 * i; T(64, b, r[0], 10, 'Helvetica' if i else B); T(134, b, r[1], 10, 'Helvetica' if i else B)
        for k in (2, 3):
            if i: box(xs[k] + 28, b + 1, r[k] or None)
            else: T(xs[k] + 24, b, r[k], 10, B)
    # as on the user's form: one line with two boxes, below another line
    c.setLineWidth(1); c.setStrokeGray(.6); c.line(60, H - 230, 560, H - 230); c.setStrokeGray(0)
    T(64, 248, 'Mill Test Reports required for above item(s):  yes', 10, B); w = c.stringWidth('Mill Test Reports required for above item(s):  yes', B, 10); box(64 + w + 7, 249, None, 11); T(64 + w + 24, 248, 'no', 10, B); box(64 + w + 40, 249, 'x', 11)
    # no lines round the cells
    for i, r in enumerate([('Part', 'Checked', 'Weight'), ('Beam', 'v', '120'), ('Plate', '', '45'), ('Bolt', 'x', '2')]):
        b = 300 + 22 * i; T(64, b, r[0], 10, 'Helvetica' if i else B); T(320, b, r[2], 10, 'Helvetica' if i else B)
        box(200, b + 1, r[1] or None) if i else T(186, b, r[1], 10, B)
    # boxes for letters: not tick boxes
    T(64, 420, 'Postal code')
    for i, l in enumerate('K1A0B1'): c.rect(140 + 14 * i, H - 423, 14, 14); T(143 + 14 * i, 420, l)
    if form:
        T(64, 470, 'Item', 10, B); T(200, 470, 'Received', 10, B); T(320, 470, 'Count', 10, B)
        for i, (a, on, n) in enumerate([('Gloves', True, '6'), ('Helmets', False, '2'), ('Vests', True, '9')]):
            b = 492 + 22 * i; T(64, b, a); T(320, b, n); c.acroForm.checkbox(name='r%d' % i, checked=on, x=215, y=H - b - 2, size=12, borderWidth=1)
c = canvas.Canvas(here + 'ticks.pdf', pagesize=letter, invariant=1); draw(c, True); c.showPage(); c.save()
import pypdfium2 as pdfium
from reportlab.lib.utils import ImageReader
b = io.BytesIO(); c = canvas.Canvas(b, pagesize=letter, invariant=1); draw(c, False); c.showPage(); c.save()
im = pdfium.PdfDocument(b.getvalue())[0].render(scale=200 / 72).to_pil().convert('L'); b = io.BytesIO(); im.save(b, 'JPEG', quality=70); b.seek(0)
c = canvas.Canvas(here + 'ticks_scan.pdf', pagesize=letter, invariant=1); c.drawImage(ImageReader(b), 0, 0, W, H); c.showPage(); c.save()

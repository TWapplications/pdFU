# Makes fixtures/mtr_*.pdf: mill test reports to sign with Quick sign. Nearly everything on them is a value, so two of them share few words.
# Each kind comes as 1 (taught) and 2 (other values, two more lines of text, so what is below moves a little)
import io, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
import pypdfium2 as pdfium
W, H = letter
here = os.path.dirname(os.path.abspath(__file__)) + '/fixtures/'
B = 'Helvetica-Bold'
V = {1: dict(cust='NORTHSIDE VALVE & FITTING INC', addr='1200 INDUSTRIAL PARKWAY EAST', po='PO-88412', cert='C-20411', date='Mar 3, 2026', heat='A7731', mat='ASTM A182 F316/316L', desc='2" 150 RF WN FLANGE SCH 40', insp='R. Delgado', notes=['Material is free of mercury contamination.'],
     rows=[('A7731', '0.021', '1.45', '0.030', '0.003', '16.8', '10.2', '2.05', '0.041')]),
     2: dict(cust='PRAIRIE PIPING SUPPLY', addr='77 RIVER BEND ROAD', po='PO-90133', cert='C-20977', date='Nov 27, 2026', heat='K2205', mat='ASTM A105N', desc='6" 300 RF BLIND FLANGE', insp='M. Okafor', notes=['Material is free of mercury contamination.', 'Normalized at 1650 F, held two hours, cooled in still air.', 'Hardness taken on the hub of one piece per heat.'],
     rows=[('K2205', '0.190', '1.02', '0.011', '0.006', '0.08', '0.05', '0.01', '0.004'), ('K2206', '0.200', '1.05', '0.012', '0.005', '0.09', '0.06', '0.01', '0.004')])}
def report(c, v, line='rule', step=7, title='MATERIAL TEST REPORT', signed=False):
    T = lambda x, y, s, size=8, f='Helvetica': (c.setFont(f, size), c.drawString(x, H - y, s))
    L = lambda x1, y1, x2, y2, w=.5: (c.setLineWidth(w), c.line(x1, H - y1, x2, H - y2))
    T(50, 50, 'GRANITE FORGE CORP.', 16, B); T(50, 62, '400 Foundry Street, Millbrook'); T(350, 50, title, 13, B); T(350, 64, 'EN 10204 Type 3.1')
    for i, (a, b, d, e) in enumerate([('Sold to:', v['cust'], 'Certificate no.:', v['cert']), ('', v['addr'], 'Date:', v['date']), ('P.O. number:', v['po'], 'Heat number:', v['heat']), ('Specification:', v['mat'], 'Description:', v['desc'])]):
        T(50, 90 + 12 * i, a, 8, B); T(115, 90 + 12 * i, b, 9 if i == 0 else 8); T(330, 90 + 12 * i, d, 8, B); T(400, 90 + 12 * i, e)
    y = 150; T(50, y, 'CHEMICAL ANALYSIS (%)', 9, B); xs = [50, 110, 165, 220, 275, 330, 385, 440, 495, 560]; y0 = y + 6
    for r in [('Heat', 'C', 'Mn', 'P', 'S', 'Cr', 'Ni', 'Mo', 'N')] + v['rows']:
        L(50, y + 6, 560, y + 6); y += 14; [T(xs[k] + 4, y + 2, s) for k, s in enumerate(r)]
    L(50, y + 6, 560, y + 6); [L(x, y0, x, y + 6) for x in xs]
    y += 26; T(50, y, 'MECHANICAL PROPERTIES', 9, B)
    for r in [('Heat', 'Yield (ksi)', 'Tensile (ksi)', 'Elongation %', 'Reduction %', 'Hardness HB')] + [(q[0], str(36 + 3 * i + len(q[1])), str(75 + 7 * i), str(30 + i), str(60 + i), str(160 - 9 * i)) for i, q in enumerate(v['rows'])]:
        y += 13; [T(50 + 85 * k, y, s) for k, s in enumerate(r)]
    if line == 'cap':                            # small print right above the line, with values in it, and what the line is for below it
        T(330, 40, 'Page 1 of 1', 7); y = 285
        for s in v['notes'] + ['Heat %s was made to %s, order %s, and tested on %s.' % (v['heat'], v['mat'], v['po'], v['date']), 'This report may only be copied in full.']: T(50, y, s, 7); y += 8
        y += 21; L(50, y, 210, y); T(300, y - 3, v['date']); L(290, y, 400, y); T(50, y + 9, 'Quality Manager, ' + v['insp'], 7); T(290, y + 9, 'Date', 7); return y
    y = 285
    for s in v['notes']: T(50, y, s); y += step
    y += 25; T(50, y, 'We certify that the values above are correct and meet the specification.'); y += 34
    T(50, y, 'Tested by:', 8, B); T(100, y, v['insp']); T(330, y, 'Date:', 8, B); T(360, y, v['date']); y += 26
    T(50, y, 'Reviewed by:', 8, B); T(330, y, 'Date:', 8, B)
    if line == 'rule': L(110, y + 2, 290, y + 2)
    if line == 'under': T(108, y, '_' * 40)
    if line == 'dots': T(108, y, '.' * 80)
    if line == 'cell': [L(50, y + k, 560, y + k) for k in (-16, 5, 26)]; [L(x, y - 16, x, y + 26) for x in (50, 320, 560)]
    if signed:
        c.setLineWidth(1.3); p = c.beginPath(); p.moveTo(130, H - y + 3); [p.lineTo(136 + i * 9, H - y + (20 if i % 2 else 2)) for i in range(12)]; c.drawPath(p)
    T(50, y + 40, 'Granite Forge Corp. keeps a record of this report for ten years.', 7)
    return y
def save(name, draw, scan=None, ocr=False):
    c = canvas.Canvas(here + name if not scan else io.BytesIO(), pagesize=letter, invariant=1); draw(c); c.showPage()
    if not scan: c.save(); return
    b = io.BytesIO(c.getpdfdata()); im = pdfium.PdfDocument(b)[0].render(scale=200 / 72).to_pil().convert('L'); (turn, dx, dy) = scan
    im = im.rotate(turn, fillcolor=255, resample=3, translate=(dx, dy)); b = io.BytesIO(); im.save(b, 'JPEG', quality=55); b.seek(0)
    c = canvas.Canvas(here + name, pagesize=letter, invariant=1); c.drawImage(ImageReader(b), 0, 0, W, H)
    if ocr:                                      # the scanner's own hidden text, a little off, as they are
        class Hidden:
            def __getattr__(self, k): return lambda *a, **q: None
        c.translate(dx * .36 + 1.5, -dy * .36 - 1.2); h = type('T', (Hidden,), {'setFont': lambda s, f, z: setattr(s, 'f', (f, z)), 'drawString': lambda s, x, y, t: None if set(t) <= set('_.') else (lambda o: (o.setTextRenderMode(3), o.setFont(*s.f), o.setTextOrigin(x, y), o.textOut(t), c.drawText(o)))(c.beginText())})(); draw(h)
    c.showPage(); c.save()
if __name__ == '__main__':
    for n in (1, 2):
        for k in ('rule', 'under', 'dots', 'cell', 'cap'): save('mtr_%s%d.pdf' % (k, n), lambda c: report(c, V[n], k))
        t = [(0.35, 0, 0), (-0.3, 9, 14)][n - 1]; save('mtr_scan%d.pdf' % n, lambda c: report(c, V[n]), t); save('mtr_ocr%d.pdf' % n, lambda c: report(c, V[n]), t, True)
    t = lambda n: [(0.35, 0, 0), (-1.0, 14, -9)][n - 1]
    for n in (1, 2): save('mtr_capscan%d.pdf' % n, lambda c: report(c, V[n], 'cap'), t(n)); save('mtr_capocr%d.pdf' % n, lambda c: report(c, V[n], 'cap'), t(n), True)
    save('mtr_signed.pdf', lambda c: report(c, V[2], signed=True)); save('mtr_other.pdf', lambda c: report(c, V[2], title='CERTIFICATE OF ORIGIN'))

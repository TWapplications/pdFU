# Drawings for measure.js, at 1" = 1'-0" (6 points are 1 inch): lengths, a circle, a crossing, a scale in the title block.
import os
from reportlab.pdfgen import canvas
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures'); os.makedirs(D, exist_ok=True)
W, H = 792, 612
def sheet(c, scale, title='PIPE SPOOL, SIDE VIEW', turn=0):
    y = lambda v: H - v
    c.setLineWidth(1); c.rect(20, y(592), 752, 572); c.setFont('Helvetica-Bold', 13); c.drawString(520, y(560), title); c.setFont('Helvetica', 10)
    if scale: c.drawString(520, y(578), 'SCALE: ' + scale)
    c.line(100, y(400), 670, y(400)); c.line(100, y(385), 100, y(415)); c.line(670, y(385), 670, y(415)); c.drawString(365, y(395), "7'-11\"")   # 570 pt: 95 in
    c.rect(150, y(394), 216, 144)                                                                                                        # 36 x 24 in: 864 sq in, 6 sq ft
    c.circle(550, y(200), 48); c.line(480, y(300), 620, y(300)); c.line(500, y(280), 560, y(340))                                           # the lines cross at 520, 300
    if turn: c.setPageSize((H, W)); c.setPageRotation(turn)      # (reportlab swaps the sides of a turned page)
    c.showPage(); c.setPageSize((W, H))
def file(name, *pages):
    c = canvas.Canvas(os.path.join(D, name), pagesize=(W, H), invariant=1)
    for p in pages: sheet(c, *p)
    c.save()
file('ms_draw.pdf', ('1" = 1\'-0"',), (None, 'SHEET TWO'), ('1" = 1\'-0"', 'TURNED SHEET', 90))
file('ms_plain.pdf', (None,))

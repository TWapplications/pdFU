# A form whose fields "Find the fields for me" leaves out, for missfields.js: shaded boxes without lines, round
# buttons, a very short line, a space after a word, a printed value. Also a scanned copy (needs PyMuPDF).
import json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures'))
from reportlab.pdfgen import canvas
W, H = 612, 792; t = []
c = canvas.Canvas('miss.pdf', pagesize=(W, H), invariant=1); c.setFont('Helvetica-Bold', 16); c.drawString(72, H - 60, 'Order form')
def T(n, x, y, w, h, k='text', **e): t.append(dict(name=n, x=x, y=y, w=w, h=h, type=k, **e))
def lab(s, x, y, size=10): c.setFont('Helvetica', size); c.setFillGray(0); c.drawString(x, H - y, s)
for i, n in enumerate(['Customer', 'Contact', 'Purchase order']):                # pale boxes, no border
    y = 90 + i * 30; lab(n, 72, y + 13); c.setFillColorRGB(.91, .94, .98); c.rect(170, H - y - 18, 200, 18, stroke=0, fill=1); T(n, 170, y, 200, 18, like=2)
lab('Shipping:', 72, 203); x = 140
for n in ['Pickup', 'Courier', 'Mail']:                                             # round buttons
    c.setLineWidth(.8); c.circle(x + 5, H - 200, 5); lab(n, x + 14, 203); T(n, x, 195, 10, 10, 'radio', like=2); x += 80
lab('Qty', 72, 243); c.setLineWidth(.6); c.line(92, H - 245, 114, H - 245); T('Qty', 92, 228, 22, 17)      # a very short line
lab('Heat treatment', 72, 280); T('Heat treatment', 146, 270, 200, 14)                 # nothing drawn at all
lab('Part number', 72, 313); c.setFont('Courier', 10); c.drawString(150, H - 313, 'AX-20418'); T('Part number', 150, 304, 48, 12, value='AX-20418')
c.setDash(1, 5); c.setLineWidth(.6); lab('Approval signature', 72, 363); c.line(170, H - 365, 400, H - 365); c.setDash(); T('Approval signature', 170, 336, 230, 28, 'signature')    # sparse dots
c.setFillColorRGB(.95, .95, .95); c.roundRect(72, H - 480, 460, 80, 6, stroke=0, fill=1); lab('Notes', 72, 394); T('Notes', 72, 400, 460, 80, 'multiline')
c.save(); json.dump(t, open('miss.json', 'w'), indent=0)
import fitz
d = fitz.open('miss.pdf'); p = d[0].get_pixmap(dpi=170); o = fitz.open(); q = o.new_page(width=W, height=H)
q.insert_image(q.rect, stream=p.tobytes('jpeg', jpg_quality=70)); o.save('scan_miss.pdf', deflate=True)

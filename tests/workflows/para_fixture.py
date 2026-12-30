# Makes fixtures/para.pdf, the text paragraph.js edits. Usage: python3 para_fixture.py fixtures/para.pdf
import sys
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph, Frame, Spacer, Table
from reportlab.lib.styles import ParagraphStyle as PS
from reportlab.lib.pagesizes import letter
c = canvas.Canvas(sys.argv[1], pagesize=letter, invariant=1, pageCompression=1)
b = PS('b', fontName='Times-Roman', fontSize=11, leading=14.5)
lorem = 'The carrier agrees to pick up the goods at the address of the shipper and to deliver them to the consignee in good order. '
def put(x, top, w, h, *flow): Frame(x, 792 - top - h, w, h, 0, 0, 0, 0).addFromList(list(flow), c)
put(72, 72, 468, 30, Paragraph('Terms of carriage', PS('h', fontName='Helvetica-Bold', fontSize=18, leading=22)))
put(72, 110, 462, 70, Paragraph(lorem + 'A <b>signed copy</b> of this agreement is kept by <i>both parties</i> until every invoice is paid, and a copy may be asked for at any time.', b))
put(72, 180, 468, 62, Paragraph((lorem * 2) + 'Claims must be sent in writing within nine days.', PS('j', parent=b, alignment=4, firstLineIndent=22)))
put(120, 250, 372, 50, Paragraph('This notice is centred on the page and is long enough that it needs to go on to a second line, and it even ends on a short third line of text here.', PS('c', parent=b, alignment=1)))
bl = PS('bl', parent=b, leftIndent=16, bulletIndent=2)
put(72, 310, 300, 100, Paragraph('Keep every receipt you are given on the road, since the office needs the originals to pay you back.', bl, bulletText='\u2022'), Paragraph('Call the dispatcher when you will be late.', bl, bulletText='\u2022'), Paragraph('1. A numbered point which is also long enough that it has to go on to a second line below it.', PS('n', parent=b, leftIndent=14, firstLineIndent=-14)))
t = Table([['Item', 'Pieces', 'Weight'], ['Plywood sheets', '2', '125 lb'], ['Steel brackets', '3', '150 lb'], ['Total', '5', '275 lb']], colWidths=[150, 80, 80], rowHeights=16); t.wrapOn(c, 400, 100); t.drawOn(c, 72, 792 - 490)
c.setFont('Helvetica', 10)
for i, l in enumerate(['Acme Lumber Supply Ltd.', '1200 Industrial Road', 'Winnipeg MB', 'R3C 1A1']): c.drawString(400, 792 - 330 - i * 12.5, l)
col = PS('col', fontName='Helvetica', fontSize=9.5, leading=12)
put(72, 520, 220, 130, Paragraph('Left column. ' + lorem * 2, col), Spacer(1, 6), Paragraph('A second paragraph of the left column which also takes more than one line.', col))
put(320, 520, 220, 130, Paragraph('Right column. ' + lorem * 2, col), Spacer(1, 6), Paragraph('And a second paragraph on the right that is over a line long as well.', col))
put(72, 670, 468, 60, Paragraph('The yard has 125 m<super size=7>2</super> of floor that is kept free at all times<super size=7>1</super> for the pallets of the customer, and the gate stays open until six on every working day of the week.', b))
c.showPage()
put(72, 72, 400, 80, Paragraph('A second page. ' + lorem * 2, b)); c.showPage()
c.save()

# Makes fixtures/tables.pdf and tables.json: pages with tables of many kinds, each with the rows that should come out, and pages without any
import json, os
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.pdfbase.pdfmetrics import stringWidth as sw
W, H = letter
here = os.path.dirname(os.path.abspath(__file__)) + '/fixtures/'
c = canvas.Canvas(here + 'tables.pdf', pagesize=letter, invariant=1)
truth = []                                       # per page: a list of tables, a table: { merged, rows }

def T(x, y, s, size=9, font='Helvetica', a='l'):
    c.setFont(font, size)
    (c.drawString if a == 'l' else c.drawRightString if a == 'r' else c.drawCentredString)(x, H - y, s)
def L(x1, y1, x2, y2, w=0.6): c.setLineWidth(w); c.line(x1, H - y1, x2, H - y2)
def wrap(s, w, size=9, font='Helvetica'):
    out = ['']
    for q in s.split():
        t = (out[-1] + ' ' + q).strip()
        if sw(t, font, size) > w and out[-1]: out.append(q)
        else: out[-1] = t
    return out
def page(*tables): truth.append(list(tables)); c.showPage()
B = 'Helvetica-Bold'

# 1 all lines drawn, a title across the top, wrapped words, a cell two rows high
T(60, 50, 'Price list for the spring season', 15, B); T(60, 72, 'Prices are per piece and do not include taxes. Ask the office about larger orders and pick-up times.')
xs, y = [60, 130, 330, 400, 480], 90
rows = [['A-100', 'Galvanized steel bracket with four holes and two rubber feet, packed in boxes of ten', '12', '1,250.00'], ['A-101', 'Hinge', '4', '18.50'], ['00123', 'Door closer, heavy, left and right handed models', '1', '99.95'], ['A-103', '', '', '7.00']]
L(60, y, 480, y); T(270, y + 13, 'Hardware', 10, B, 'c'); y += 20; L(60, y, 480, y)
for i, h in enumerate(['Code', 'Description', 'Pieces', 'Price']): T(xs[i] + 4, y + 13, h, 9, B)
y += 20; L(60, y, 480, y); top = y - 20
for r in rows:
    d = wrap(r[1], 190); h = 8 + 11 * len(d)
    T(64, y + 12, r[0]); [T(134, y + 12 + 11 * k, q) for k, q in enumerate(d)]; T(396, y + 12, r[2], a='r'); T(476, y + 12, r[3], a='r'); y += h; L(60, y, 480, y)
for x in xs: L(x, top if 60 < x < 480 else 90, x, y)
T(60, y + 30, 'All goods stay our property until they are paid for in full.')
page({'merged': 1, 'rows': [['Hardware', None, None, None], ['Code', 'Description', 'Pieces', 'Price']] + rows})

# 2 an invoice: only lines between the columns, one tall box, many rows
T(60, 50, 'INVOICE', 18, B); T(400, 50, 'Invoice no.'); T(470, 50, '20411'); T(400, 64, 'Date'); T(470, 64, 'March 3, 2026')
for i, s in enumerate(['Bill to:', 'Northern Supply Ltd.', '12 Harbour Street', 'Halifax NS B3H 2T5']): T(60, 90 + 12 * i, s)
xs, y = [60, 110, 380, 460, 550], 160
for i, h in enumerate(['Qty', 'Description', 'Unit price', 'Amount']): T(xs[i] + 5, y + 14, h, 9, B)
L(60, y, 550, y); L(60, y + 20, 550, y + 20); L(60, y + 260, 550, y + 260)
for x in xs: L(x, y, x, y + 260)
rows = [['2', 'Hydraulic hose, 3/8 inch', '$45.00', '$90.00'], ['10', 'Hose clamp', '$1.25', '$12.50'], ['1', 'Labour, two hours', '$180.00', '$180.00'], ['4', 'Filter', '$22.10', '$88.40'], ['1', 'Shop supplies', '$15.00', '$15.00']]
for i, r in enumerate(rows):
    yy = y + 36 + 16 * i; T(100, yy, r[0], a='r'); T(115, yy, r[1]); T(455, yy, r[2], a='r'); T(545, yy, r[3], a='r')
page({'rows': [['Qty', 'Description', 'Unit price', 'Amount']] + rows})

# 3 a statement without lines: sections, amounts below nothing, minus as brackets
T(306, 60, 'Statement of earnings', 14, B, 'c'); T(306, 76, 'For the year ended December 31', 9, a='c')
rows = [['', '2026', '2025'], ['Revenue', None, None], ['Sales', '1,204,300', '1,100,250'], ['Services', '88,120', '91,002'], ['Expenses', None, None], ['Wages', '(640,000)', '(610,400)'], ['Rent', '(120,000)', '(118,000)'], ['Loss on sale of equipment', '-', '(2,310)'], ['Net earnings', '532,420', '460,542']]
for i, r in enumerate(rows):
    yy = 110 + 17 * i; bold = B if i in (0, 1, 4, 8) else 'Helvetica'
    T(80 + (12 if i in (2, 3, 5, 6, 7) else 0), yy, r[0], 10, bold)
    for k in (1, 2):
        if r[k]: T([0, 400, 500][k], yy, r[k], 10, bold, 'r')
page({'rows': [[q or '' for q in r] for r in rows]})

# 4 lines between the rows only, wrapped words in two columns
xs, y = [60, 200, 420, 540], 80
data = [['Task', 'What is done', 'By'], ['Check the brakes', 'Pads, discs and lines are looked at and measured, worn ones are written down', 'Shop'], ['Change the oil', 'Oil and filter', 'Driver'], ['Look over the tires and the spare tire', 'Tread depth and pressure of every tire', 'Driver'], ['Lights', 'All of them', 'Driver']]
L(60, y, 540, y, 1)
for i, r in enumerate(data):
    cells = [wrap(q, xs[k + 1] - xs[k] - 14) for k, q in enumerate(r)]; n = max(map(len, cells))
    for k, ls in enumerate(cells): [T(xs[k] + 3, y + 13 + 11 * j, q, 9, 'Helvetica' if i else B) for j, q in enumerate(ls)]
    y += 11 * n + 9; L(60, y, 540, y, 0.4)
page({'rows': data})

# 5 no tables here: two columns of writing, a list, a letter's address with the date across
words = 'The carrier agrees to pick up the goods at the address of the shipper and to deliver them to the consignee in good order within the time given on the first page'.split()
def flow(x, y, w, n, k=0):
    for i in range(n):
        s = ''
        while sw(s + ' ' + words[k % len(words)], 'Helvetica', 9) < w: s = (s + ' ' + words[k % len(words)]).strip(); k += 1
        T(x, y + 11 * i, s)
T(60, 60, 'Acme Lumber Supply Ltd.'); T(430, 60, 'March 3, 2026'); T(60, 72, '1200 Industrial Road'); T(60, 84, 'Winnipeg MB  R3C 1A1')
flow(60, 120, 230, 14); flow(320, 120, 230, 14, 5)
for i, s in enumerate(['Keep every receipt you are given', 'Call the dispatcher', 'Lock the trailer at night', 'Fill in the log']): T(70, 310 + 14 * i, str(i + 1) + '.'); T(90, 310 + 14 * i, s)
T(420, 314, 'Yard office'); T(420, 326, 'Gate 4'); T(420, 338, 'Open all day'); T(420, 350, 'Ask for the key')
for i, s in enumerate(['Bring your papers along when you come to the office on Monday', 'Park behind the building']): T(70, 400 + 14 * i, '\u2022'); T(84, 400 + 14 * i, s)
T(60, 460, 'Yours truly,'); T(60, 500, 'The dispatcher')
page()

# 6, 7 a table that goes on over the page, with its heading again
head, rows = ['Unit', 'Date', 'Litres', 'Cost'], [[str(400 + i), f'2026-03-{i % 28 + 1:02d}', f'{100 + i * 7.5:.1f}', f'${150 + i * 11.25:,.2f}'] for i in range(50)]
for part in (rows[:32], rows[32:]):
    T(60, 40, 'Fuel report'); y = 60; xs = [60, 140, 260, 360, 460]; n = len(part) + 1
    for i, r in enumerate([head] + part):
        for k, q in enumerate(r): T(xs[k] + 4, y + 20 * i + 13, q, 9, 'Helvetica' if i else B)
    for i in range(n + 1): L(60, y + 20 * i, 460, y + 20 * i)
    for x in xs: L(x, y, x, y + 20 * n)
    T(306, 770, 'Page', 8, a='c')
    page({'rows': [head] + part})

# 8 shaded rows, no lines, empty cells, numbers to the right, centred words
rows = [['Part', 'Status', 'On hand', 'Ordered'], ['Belt 40', 'OK', '12', ''], ['Belt 42', 'Low', '1', '20'], ['Bearing', 'Out', '', '15'], ['Chain, by the foot', 'OK', '150', ''], ['Sprocket', 'Low', '2', '']]
for i, r in enumerate(rows):
    y = 80 + 18 * i; c.setFillColorRGB(*((0.2, 0.3, 0.5) if not i else (0.93, 0.95, 0.98) if i % 2 else (1, 1, 1))); c.rect(60, H - y - 18, 440, 18, 0, 1); c.setFillGray(1 if not i else 0); f = 'Helvetica' if i else B
    T(66, y + 12, r[0], 9, f); T(260, y + 12, r[1], 9, f, 'c'); T(400, y + 12, r[2], 9, f, 'r'); T(490, y + 12, r[3], 9, f, 'r')
c.setFillGray(0); page({'rows': rows})

# 9 no lines, long words that go on below, with the other columns empty there
rows = [['Item', 'Description', 'Qty', 'Price'], ['1', 'Repair of the rear door, new seals and hinges fitted, painted', '1', '640.00'], ['2', 'Wash', '2', '80.00'], ['3', 'Replace the marker lights on both sides and check the wiring', '6', '132.00'], ['4', 'Grease', '1', '12.00']]
y = 90
for i, r in enumerate(rows):
    d = wrap(r[1], 170); T(60, y, r[0]); [T(100, y + 11 * k, q) for k, q in enumerate(d)]; T(320, y, r[2], a='r'); T(400, y, r[3], a='r'); y += 11 * len(d) + 8
page({'rows': rows})

# 10 a turned page (sideways in the file, upright on screen)
c.setPageRotation(90); c.saveState(); c.translate(0, 0); c.rotate(90); c.translate(0, -W)
rows = [['Load', 'From', 'To', 'Miles'], ['7001', 'Winnipeg', 'Fargo', '222'], ['7002', 'Fargo', 'Omaha', '430'], ['7003', 'Omaha', 'Dallas', '660']]
for i, r in enumerate(rows):
    for k, q in enumerate(r): c.setFont('Helvetica' if i else B, 10); c.drawString(80 + 120 * k + 4, W - 80 - 22 * i - 15, q)
for i in range(5): c.line(80, W - 80 - 22 * i, 560, W - 80 - 22 * i)
for k in range(5): c.line(80 + 120 * k, W - 80, 80 + 120 * k, W - 80 - 88)
c.restoreState(); page({'rows': rows}); c.setPageRotation(0)

# 11 two tables: a tight heading over one without lines; one with a cell that goes down over two rows
rows = [['Description of the goods as shipped', 'Pieces', 'Weight'], ['Plywood sheets', '2', '125 lb'], ['Steel', '3', '150 lb'], ['Pipe', '9', '80 lb']]
xs = [60, 60 + sw(rows[0][0], 'Helvetica', 10) + 4.5]; xs.append(xs[1] + sw('Pieces', 'Helvetica', 10) + 4.5)
for i, r in enumerate(rows): [T(xs[k], 80 + 22 * i, q, 10) for k, q in enumerate(r)]
y = 220; X = [60, 160, 300, 400]
two = [['Region', 'Office', 'Phones'], ['West', 'Calgary', '12'], [None, 'Regina', '7'], ['East', 'Halifax', '5']]
for i, r in enumerate(two): [T(X[k] + 4, y + 20 * i + 13, q, 9, 'Helvetica' if i else B) for k, q in enumerate(r) if q]
for i in range(5): L(160 if i == 2 else 60, y + 20 * i, 400, y + 20 * i)
L(60, y + 60, 160, y + 60)
for x in X: L(x, y, x, y + 80)
page({'rows': rows}, {'merged': 1, 'rows': two})

# 12 lines round the cells drawn as thin filled boxes with two line widths, minus signs, percent, foreign amounts
rows = [['Account', 'Change', 'Share', 'Euro'], ['Cash', '-1,204.50', '12.5%', '1.250,00 \u20ac'], ['Loans', '330.00-', '7%', '80,50 \u20ac'], ['Card 4111 1111 1111 1111', '($45.10)', '0.25%', '3,00 \u20ac']]
X = [60, 230, 320, 400, 490]
for i, r in enumerate(rows):
    for k, q in enumerate(r): T(X[k] + 4 if not k else X[k + 1] - 4, 80 + 20 * i + 13, q, 9, 'Helvetica' if i else B, 'r' if k else 'l')
for i in range(5): c.rect(60, H - 80 - 20 * i - 0.5, 430, 1 if i < 2 else 0.5, 0, 1)
for x in X: c.rect(x, H - 160, 0.5, 80, 0, 1)
page({'rows': rows})
c.save(); json.dump(truth, open(here + 'tables.json', 'w'), ensure_ascii=False, indent=0)

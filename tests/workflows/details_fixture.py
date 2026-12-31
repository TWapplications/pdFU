"""Made-up forms for details.js: python3 details_fixture.py writes fixtures/dt_*.pdf"""
import pymupdf as f, os
O = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', '')
n = [0]
def field(p, x, y, w, name=None, tip=None, items=None, limit=0, h=18):
    k = f.Widget(); n[0] += 1; k.field_name = name or f'Text{n[0]}'; k.rect = f.Rect(x, y, x + w, y + h); k.border_color = (.4, .5, .7); k.text_fontsize = 11
    if items: k.field_type = f.PDF_WIDGET_TYPE_COMBOBOX; k.choice_values = items; k.field_value = items[0]
    else: k.field_type = f.PDF_WIDGET_TYPE_TEXT
    if tip: k.field_label = tip
    if limit: k.text_maxlen = limit
    p.add_widget(k)
T = lambda p, x, y, t, s=11, b=False: p.insert_text((x, y), t, fontsize=s, fontname='hebo' if b else 'helv')
# 1: words at the left, code names that say nothing
d = f.open(); p = d.new_page(); T(p, 60, 60, 'Vendor registration', 20, True); y = 90
for label, kw in [('Company name:', {}), ('Contact person:', {}), ('Title:', {}), ('Street address:', {}), ('City:', {}), ('Province:', dict(items=[' ', 'Alberta', 'Nova Scotia', 'Ontario'])), ('Postal code:', dict(limit=6)), ('Telephone:', {}), ('E-mail:', {}), ('PO number:', {}), ('Item name:', {})]:
    T(p, 60, y + 13, label); field(p, 200, y, 260, **kw); y += 30
d.save(O + 'dt_vendor.pdf', deflate=True)
# 2: words above the boxes, two on a line, headings, other people, and names that disagree
d = f.open(); p = d.new_page(); T(p, 60, 50, 'Application', 20, True); T(p, 60, 80, 'About you', 13, True)
for x, t, k in [(60, 'First name', 'a1'), (240, 'Last name', 'a2'), (420, 'Middle name', 'a3')]: T(p, x, 100, t, 9); field(p, x, 104, 150, k)
T(p, 60, 150, 'City'); field(p, 100, 137, 130, 'b1'); T(p, 250, 150, 'Province / State'); field(p, 345, 137, 60, 'b2'); T(p, 420, 150, 'ZIP'); field(p, 445, 137, 90, 'b3')
T(p, 60, 180, 'Phone / Email'); field(p, 200, 167, 200, 'b4'); T(p, 60, 210, 'Supplier'); field(p, 200, 197, 200, 'name'); field(p, 200, 227, 200, 'contact_email'); T(p, 60, 270, 'Adresse / Address'); field(p, 200, 257, 200, 'b5')
T(p, 60, 310, 'Emergency contact', 13, True); T(p, 60, 340, 'Name'); field(p, 200, 327, 200, 'c1'); T(p, 60, 370, 'Phone'); field(p, 200, 357, 200, 'c2')
T(p, 60, 410, 'Office use', 13, True); T(p, 60, 440, 'Reviewed on behalf of'); field(p, 200, 427, 200, 'c3', tip='Name of the person who approved this'); T(p, 60, 500, 'Customer information', 13, True); T(p, 60, 530, 'See above'); field(p, 200, 517, 200, 'd1', tip='Your country')
d.save(O + 'dt_apply.pdf', deflate=True)
# 3: one box for all of the address; the same name twice
d = f.open(); p = d.new_page(); T(p, 60, 60, 'Mailing list', 20, True)
for y, t in [(100, 'Full name'), (130, 'Mailing address'), (160, 'Cell phone'), (190, 'Name')]: T(p, 60, y, t); field(p, 200, y - 13, 330, f'q{y}')
d.save(O + 'dt_list.pdf', deflate=True)

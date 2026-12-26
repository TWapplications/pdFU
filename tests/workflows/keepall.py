"""Test files for keepall.js, and a look inside what pdFU saved (pikepdf: another program's view)."""
import json, sys
import pikepdf
from pikepdf import Array, Dictionary as D, Name as N, String

def page(q, text, extra=b'', res=None):
    font = q.make_indirect(D(Type=N.Font, Subtype=N.Type1, BaseFont=N.Helvetica))
    r = D(Font=D(F1=font)); [r.__setitem__(k, v) for k, v in (res or {}).items()]
    p = q.make_indirect(D(Type=N.Page, MediaBox=Array([0, 0, 612, 792]), Resources=r,
        Contents=q.make_stream(b'BT /F1 18 Tf 72 700 Td (' + text.encode() + b') Tj ET\n' + extra)))
    q.pages.append(pikepdf.Page(p)); return q.pages[-1].obj

def field(q, pg, name, value, y, **kw):
    w = q.make_indirect(D(Type=N.Annot, Subtype=N.Widget, FT=N.Tx, T=String(name), V=String(value), F=4, P=pg, Rect=Array([72, y, 300, y + 22])))
    for k, v in kw.items(): w['/' + k] = v
    pg['/Annots'] = Array(list(pg.get('/Annots', [])) + [w]); q.Root.AcroForm.Fields.append(w); return w

def form(q, need=True, font=N.Helvetica):
    q.Root.AcroForm = q.make_indirect(D(Fields=Array([]), DA=String('/Helv 11 Tf 0 g'), DR=D(Font=D(Helv=q.make_indirect(D(Type=N.Font, Subtype=N.Type1, BaseFont=font))))))
    if need: q.Root.AcroForm.NeedAppearances = True

def layers(path):
    q = pikepdf.new(); on, off, un = (q.make_indirect(D(Type=N.OCG, Name=String(n))) for n in ('Walls', 'HiddenPipes', 'OnlyPage3'))
    for i in range(3):
        l = {'/Properties': D(L1=on, L2=off) if i < 2 else D(L1=on, L2=off, L3=un)}
        page(q, f'Sheet {i + 1}', b'/OC /L1 BDC 0 0 1 rg 100 500 60 60 re f EMC /OC /L2 BDC 1 0 0 rg 200 500 60 60 re f EMC\n' + (b'/OC /L3 BDC 0 1 0 rg 300 500 60 60 re f EMC\n' if i == 2 else b''), l)
    q.Root.OCProperties = D(OCGs=Array([on, off, un]), D=D(Order=Array([String('Group'), Array([on, off]), un]), ON=Array([on, un]), OFF=Array([off])))
    q.Root.Lang = String('en-CA')
    q.Root.PageLabels = D(Nums=Array([0, D(S=N.r)]))
    q.attachments['notes.txt'] = b'attached words'
    q.save(path)

def filled(path, who, font=N.Helvetica):
    q = pikepdf.new(); form(q, font=font); pg = page(q, 'Claim form'); field(q, pg, 'name', who, 600)
    a = field(q, pg, 'a', '2', 560); field(q, pg, 'b', '3', 520)
    t = field(q, pg, 'sum', '5', 480, AA=D(C=D(S=N.JavaScript, JS=String('AFSimple_Calculate("SUM", new Array("a", "b"));')))); q.Root.AcroForm.CO = Array([t])
    page(q, 'Page two of ' + who); q.save(path)

def mixed(path):
    """page 1 has the secret; page 2 a form, page 3 plain"""
    q = pikepdf.new(); form(q); p1 = page(q, 'Salary ZEBRA77'); p2 = page(q, 'Your details'); page(q, 'Terms')
    field(q, p1, 'pay', 'ZEBRA77 dollars', 600); field(q, p2, 'name', 'Ann', 600)
    with q.open_outline() as o:
        o.root += [pikepdf.OutlineItem('Pay ZEBRA77', 0), pikepdf.OutlineItem('Details', 1), pikepdf.OutlineItem('Terms', 2)]
    q.save(path)

def look(path, password=''):
    try: q = pikepdf.open(path, password=password)
    except pikepdf.PasswordError: return {'locked': True}
    r = q.Root; oc = r.get('/OCProperties'); af = r.get('/AcroForm')
    names = lambda a: [str(x.Name) for x in (a or [])]
    def walk(f, pre=''):
        t = str(f.get('/T', '')); n = pre + ('.' if pre and t else '') + t
        kids = [k for k in f.get('/Kids', []) if '/T' in k]
        return [x for k in kids for x in walk(k, n)] if kids else [[n, str(f.get('/V', '')), str(f.AA.C.JS) if '/AA' in f and '/C' in f.AA else '']]
    onpage = [w.objgen for p in q.pages for w in p.obj.get('/Annots', []) if w.get('/Subtype') == N.Widget]
    with q.open_outline() as o: marks = [i.title for i in o.root]
    text = b''.join(x.read_bytes() for x in q.objects if isinstance(x, pikepdf.Stream) and x.get('/Subtype') != N.Image)
    full = text + b''.join(repr(x).encode() for x in q.objects if isinstance(x, (D, pikepdf.Dictionary)))
    return {'locked': False, 'pages': len(q.pages), 'rotate': [int(p.obj.get('/Rotate', 0)) for p in q.pages], 'attached': list(q.attachments), 'lang': str(r.get('/Lang', '')), 'labels': '/PageLabels' in r,
            'layers': names(oc.OCGs) if oc else [], 'off': names(oc.D.get('/OFF')) if oc else [], 'fields': [x for f in (af.Fields if af else []) for x in walk(f)],
            'co': [str(x.T) for x in af.get('/CO', [])] if af else [], 'need': bool(af and af.get('/NeedAppearances', False)), 'widgets': len(onpage), 'fonts': sorted(str(k) for k in af.DR.Font.keys()) if af and '/DR' in af and '/Font' in af.DR else [],
            'marks': marks, 'comments': [str(a.Contents) for p in q.pages for a in p.obj.get('/Annots', []) if a.get('/Subtype') == N.Text],
            'secret': b'ZEBRA77' in full or 'ZEBRA77'.encode('utf-16-be') in full, 'problems': [str(x) for x in (q.check_pdf_syntax() if hasattr(q, 'check_pdf_syntax') else q.check())]}

if __name__ == '__main__':
    cmd, path, *rest = sys.argv[1:]
    if cmd == 'look': print(json.dumps(look(path, *rest)))
    else: {'layers': layers, 'filled': filled, 'filled2': lambda p, w: filled(p, w, N('/Times-Roman')), 'mixed': mixed}[cmd](path, *rest)

# leftout.js: "make <file>" writes a PDF whose pages point at each other in every way we know; "scan <file>" looks for
# the secret in every object of a saved PDF with qpdf (nothing of pdFU's own code). Prints JSON.
import sys, json, zlib, pikepdf
from pikepdf import Name, Dictionary, Array, String, Stream
cmd, path = sys.argv[1:3]
W = b'SECRETWORD'
if cmd == 'make':
    p = pikepdf.new(); ind = p.make_indirect
    font = ind(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    def pic(tag, rgb):
        s = Stream(p, bytes(rgb) * 16); s.Type = Name.XObject; s.Subtype = Name.Image; s.Width = 4; s.Height = 4; s.ColorSpace = Name.DeviceRGB; s.BitsPerComponent = 8; s.QPTag = String(tag); return ind(s)
    def form(text, res=None):
        s = Stream(p, text); s.Type = Name.XObject; s.Subtype = Name.Form; s.BBox = Array([0, 0, 200, 200])
        if res is not None: s.Resources = res
        return ind(s)
    nested = ind(Dictionary(XObject=Dictionary(Deep=pic('KEPT deep', (0, 0, 255)), Sly=pic('SECRETWORD in a shared form list', (1, 1, 1)))))
    shared = ind(Dictionary(Font=Dictionary(F1=font), XObject=ind(Dictionary(Im1=pic('KEPT picture', (255, 0, 0)), Im2=pic('SECRETWORD picture', (0, 255, 0)), Im3=pic('KEPT in a form without a list', (9, 9, 9)),
        Fm1=form(b'q 50 0 0 50 0 0 cm /Deep Do Q', nested), Fm2=form(b'q 50 0 0 50 60 0 cm /Im3 Do Q'), Fm3=form(b'BT /F1 12 Tf 0 0 Td (SECRETWORD form) Tj ET')))))
    def page(ops):
        g = p.add_blank_page(page_size=(612, 792)); g.obj.Resources = shared
        g.obj.Contents = ind(Array([ind(Stream(p, x)) for x in ops])); return g.obj      # a list kept in an object of its own
    a = page([b'BT /F1 24 Tf 72 700 Td (PAGE ONE) Tj ET', b'q 90 0 0 90 72 300 cm /Im#31 Do Q q 1 0 0 1 200 300 cm /Fm1 Do /Fm2 Do Q'])
    b = page([b'BT /F1 24 Tf 72 700 Td (SECRETWORD 4417) Tj ET', b'q 90 0 0 90 72 300 cm /Im2 Do Q /Fm3 Do'])
    c = page([b'BT /F1 24 Tf 72 700 Td (PAGE THREE) Tj ET'])
    link = lambda **k: ind(Dictionary(Type=Name.Annot, Subtype=Name.Link, Border=Array([0, 0, 0]), **k))
    def field(pg, name, val, parent, y):
        ap = form(b'BT /F1 12 Tf 2 4 Td (' + val.encode() + b') Tj ET', Dictionary(Font=Dictionary(F1=font)))
        return ind(Dictionary(Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String(name), V=String(val), DA=String('/F1 12 Tf 0 g'), Rect=Array([72, y, 272, y + 20]), P=pg, Parent=parent, F=4, AP=Dictionary(N=ap)))
    top = ind(Dictionary(T=String('form'), Kids=Array([])))
    f1, f2 = field(a, 'name', 'KEPT answer', top, 100), field(b, 'pay', 'SECRETWORD answer', top, 100)
    top.Kids = Array([f1, f2]); p.Root.AcroForm = ind(Dictionary(Fields=Array([top]), DR=Dictionary(Font=Dictionary(F1=font)), DA=String('/F1 12 Tf 0 g')))
    a.Annots = Array([link(Rect=Array([72, 600, 200, 620]), Dest=Array([b, Name.XYZ, 0, 792, 0])), link(Rect=Array([72, 560, 200, 580]), A=Dictionary(S=Name.GoTo, D=Array([b, Name.Fit]))),
                      link(Rect=Array([72, 520, 200, 540]), Dest=Array([c, Name.Fit])), f1])
    b.Annots = Array([f2, ind(Dictionary(Type=Name.Annot, Subtype=Name.Text, Rect=Array([10, 10, 30, 30]), Contents=String('SECRETWORD note')))])
    p.docinfo['/Subject'] = 'plain'; p.attachments['x.txt'] = b'SECRETWORD attachment'
    p.Root.OpenAction = Dictionary(S=Name.JavaScript, JS=String('var a="SECRETWORD"'))
    p.save(path)
q = pikepdf.open(path); leaks, kept = [], []
for o in q.objects:
    s = repr(o).encode()
    if isinstance(o, Stream):
        s += b''.join(str(v).encode() for v in o.values() if isinstance(v, String))
        try: s += o.read_bytes()
        except Exception as e: leaks.append('unreadable ' + str(o.objgen))
    if W in s: leaks.append(str(o.objgen))
    if isinstance(o, Stream) and '/QPTag' in o: kept.append(str(o.QPTag))
nums = {g.obj.objgen: i for i, g in enumerate(q.pages)}; links = []
for i, g in enumerate(q.pages):
    for a in g.obj.get('/Annots', []):
        if a.get('/Subtype') != '/Link': continue
        d = a.get('/Dest') if '/Dest' in a else a.A.D if '/A' in a else None
        links.append(None if d is None else nums.get(d[0].objgen, 'lost'))
print(json.dumps({'pages': len(q.pages), 'leaks': leaks, 'pictures': sorted(k for k in kept if 'KEPT' in k), 'links': links, 'problems': [str(x) for x in q.check_pdf_syntax()]}))

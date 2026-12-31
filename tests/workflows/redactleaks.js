// What a redacted copy, a deleted page and "Save as new PDF" leave behind. Files made to be awkward: a picture, a drawing or a
// page's own drawing code shared between pages, of which another page only shows a part; other programs' comments; scans.
// Every object of the saved files is searched with PyMuPDF, not with pdFU.
const { chromium } = require('playwright'), fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (c) => execFileSync('python3', ['-c', c], { maxBuffer: 1 << 26 }).toString().trim();
if (!process.argv[2] || process.argv[2] === 'make') py(`
import pymupdf as fitz, random, zlib
O='${OUT}rl_'
random.seed(5)
W,H=600,300
def noise(marked=True):            # left half: the secret pattern; right half: another
  return bytes(random.randrange(256) for _ in range(W*H//25))
small=noise()
px=bytearray()
for y in range(H):
  for x in range(W): v=small[(y//5)*(W//5)+x//5]; px+=bytes([v if x<W//2 else v//2, 90, 200])
px=bytes(px); open(O+'px.bin','wb').write(px)
def image(d, data=px, w=W, h=H):
  x=d.get_new_xref(); d.update_object(x,'<</Type/XObject/Subtype/Image/Width %d/Height %d/ColorSpace/DeviceRGB/BitsPerComponent 8>>'%(w,h)); d.update_stream(x,data,new=True); return x
def form(d,code,bbox='0 0 600 300',res=''):
  x=d.get_new_xref(); d.update_object(x,'<</Type/XObject/Subtype/Form/BBox[%s]/Resources<</Font<</F1 %d 0 R>>%s>>>>'%(bbox,font(d),res)); d.update_stream(x,code.encode(),new=True); return x
fonts={}
def font(d):
  if id(d) not in fonts:
    x=d.get_new_xref(); d.update_object(x,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); fonts[id(d)]=x
  return fonts[id(d)]
def content(d,p,code,xobj='',res=None):
  x=d.get_new_xref(); d.update_object(x,'<<>>'); d.update_stream(x,code.encode(),new=True); d.xref_set_key(p.xref,'Contents','%d 0 R'%x)
  d.xref_set_key(p.xref,'Resources',res or '<</Font<</F1 %d 0 R>>/XObject<<%s>>>>'%(font(d),xobj)); return x
keep=[]
def new(n,w=300,h=300):
  d=fitz.open(); keep.append(d)
  for i in range(n): d.new_page(width=w,height=h)
  return d
T=lambda s,x,y,z=14: 'BT /F1 %d Tf %d %d Td (%s) Tj ET '%(z,x,y,s)
SEC=T('SECRET-A77',40,220)
# one picture over two pages
d=new(2); i=image(d); content(d,d[0],'q 600 0 0 300 0 0 cm /I Do Q '+T('one',20,20),'/I %d 0 R'%i); content(d,d[1],'q 600 0 0 300 -300 0 cm /I Do Q '+T('two',20,20),'/I %d 0 R'%i); d.save(O+'tiled.pdf')
# the same, the picture in the file twice; cut by a clip instead of the edge of the page; a page that is turned
d=new(2); i=image(d); j=image(d); content(d,d[0],'q 600 0 0 300 0 0 cm /I Do Q','/I %d 0 R'%i); content(d,d[1],'q 150 0 150 300 re W n .5 0 0 .5 0 0 cm 600 0 0 300 0 0 cm /I Do Q '+T('two',20,20),'/I %d 0 R'%j); d[0].set_rotation(90); d[1].set_rotation(270); d.save(O+'twice.pdf')
# the picture goes by a name that means something else elsewhere
d=new(2); i=image(d)
for n,nm in ((0,'Parent'),(1,'P')): content(d,d[n],'q 600 0 0 300 %d 0 cm /%s Do Q '%(-300*n,nm)+T('two',20,20),'/%s %d 0 R'%(nm,i))
d.save(O+'named.pdf')
# a drawing (form) with words in it, shown in two parts, inside another form
d=new(2); f=form(d,SEC+T('PUBLIC',400,220)); g=form(d,'q 1 0 0 1 0 0 cm /In Do Q',res='/XObject<</In %d 0 R>>'%f); content(d,d[0],'/Fm Do','/Fm %d 0 R'%f); content(d,d[1],'q 1 0 0 1 -300 0 cm /G Do Q '+T('two',20,20),'/G %d 0 R'%g); d.save(O+'form.pdf')
# one sheet cut into two pages with crop boxes: the drawing code itself is shared
d=new(2,600,300); c=content(d,d[0],SEC+T('PUBLIC',400,220)); content(d,d[1],''); d.xref_set_key(d[1].xref,'Contents','%d 0 R'%c); d[0].set_cropbox(fitz.Rect(0,0,300,300)); d[1].set_cropbox(fitz.Rect(300,0,600,300)); d.save(O+'crop.pdf')
# a letterhead every page shows whole, a set of little icons in one picture, and a page header in a stream of its own: other pages stay as they are
d=new(3); i=image(d); s=image(d,bytes(120*40*3),120,40); L='q 260 0 0 130 20 160 cm /I Do Q '
hd=d.get_new_xref(); d.update_object(hd,'<<>>'); d.update_stream(hd,('q '+T('A header on every page, long enough to matter to anyone who counts the letters in it',10,285,6)+'Q '+'0 0 0 rg '*30).encode(),new=True)
for n in range(3):
  c=content(d,d[n],L+'q %d 20 20 20 re W n 60 0 0 20 %d 20 cm /S Do Q '%(20,20-20*n)+T('page %d'%(n+1),20,100),'/I %d 0 R/S %d 0 R'%(i,s)); d.xref_set_key(d[n].xref,'Contents','[%d 0 R %d 0 R]'%(hd,c))
d.save(O+'letterhead.pdf')
# other programs' comments on page 2
d=new(2); d[0].insert_text((40,60),'SECRET-A77 and 47',fontsize=14); p=d[1]; p.insert_text((40,60),'Public words',fontsize=14)
def mark(a,t,who='SECRET-A77 author'):
  a.set_info(content=t,title=who,subject=who); a.update()
  if who=='Sam': return a
  d.xref_set_key(a.xref,'RC',fitz.get_pdf_str('<body><p>'+t+'</p></body>')); d.xref_set_key(a.xref,'PrivateThing',fitz.get_pdf_str('SECRET-A77 private')); return a
h=mark(p.add_highlight_annot(fitz.Rect(40,48,130,66)),'see SECRET-A77'); h.set_popup(fitz.Rect(150,50,280,120))
mark(p.add_rect_annot(fitz.Rect(40,90,120,130)),'also SECRET-A77'); mark(p.add_line_annot((40,150),(120,150)),'harmless remark','Sam')
r=d.get_new_xref(); d.update_object(r,'<</Type/Annot/Subtype/Text/Rect[40 200 60 220]/IRT %d 0 R/Contents(reply SECRET-A77)/T(x)/F 28>>'%h.xref)
q=d.get_new_xref(); d.update_object(q,'<</Type/Annot/Subtype/FreeText/Rect[40 20 200 40]/F 2/DA(/Helv 10 Tf 0 g)/Contents(hidden SECRET-A77)>>')
k,v=d.xref_get_key(p.xref,'Annots'); d.xref_set_key(p.xref,'Annots',v[:-1]+' %d 0 R %d 0 R]'%(r,q))
p.add_freetext_annot(fitz.Rect(40,240,200,260),'Shown words',fontsize=11); p.insert_link({'kind':fitz.LINK_URI,'from':fitz.Rect(40,180,120,195),'uri':'https://example.com/x'}); d.save(O+'annots.pdf')
# a scan (no words in it) and a page with words, for comments and bookmarks made in pdFU
s=new(1); s[0].insert_text((40,60),'SECRET-A77',fontsize=20); pm=s[0].get_pixmap(dpi=100)
d=new(2); d[0].insert_image(d[0].rect,pixmap=pm); d[1].insert_text((40,60),'Public words',fontsize=14); d.set_toc([[1,'About SECRET-A77',2],[1,'Chapter',2]]); d.save(O+'scan.pdf')
d=new(2); d[0].insert_text((40,60),'Unit 47 of the house',fontsize=20); d[1].insert_text((40,60),'Public words',fontsize=14); d.set_toc([[1,'Unit 47',2],[1,'All of the rest',2]]); d.save(O+'short.pdf')
# two pages with one list of pictures
d=new(2); i=image(d); j=image(d,bytes([1,2,3])*400,20,20); R=d.get_new_xref(); d.update_object(R,'<</Font<</F1 %d 0 R>>/XObject<</I %d 0 R/J %d 0 R>>>>'%(font(d),i,j))
content(d,d[0],'q 200 0 0 100 20 100 cm /I Do Q',res='%d 0 R'%R); content(d,d[1],'q 50 0 0 50 20 100 cm /J Do Q '+T('two',20,20),res='%d 0 R'%R); d.save(O+'list.pdf')
# a list for each page, naming the same picture; and the picture itself in the file twice, or inside a drawing the page does use
for name in ('lists','copies','inform'):
  d=new(2); i=image(d); j=image(d,bytes([1,2,3])*400,20,20); k=image(d) if name=='copies' else i
  content(d,d[0],'q 200 0 0 100 20 100 cm /I Do Q','/I %d 0 R'%i)
  if name=='inform': f=form(d,'q 50 0 0 50 20 100 cm /J Do Q',res='/XObject<</I %d 0 R/J %d 0 R>>'%(i,j)); content(d,d[1],'/F Do '+T('two',20,20),'/F %d 0 R'%f)
  else: content(d,d[1],'q 50 0 0 50 20 100 cm /J Do Q '+T('two',20,20),'/I %d 0 R/J %d 0 R'%(k,j))
  d.save(O+name+'.pdf')
# the same picture named, not used, in the other places a file can keep one: a pattern, a comment's look, a drawn font, a mask
for name in ('inpattern','inmark','infont','inmask','instate'):
  d=new(2); i=image(d); j=image(d,bytes([1,2,3])*400,20,20); both='/XObject<</I %d 0 R/J %d 0 R>>'%(i,j); J='q 50 0 0 50 0 0 cm /J Do Q'
  content(d,d[0],'q 200 0 0 100 20 100 cm /I Do Q','/I %d 0 R'%i); F='/Font<</F1 %d 0 R%s>>'; x=d.get_new_xref(); say=T('two',20,20); more=''
  if name=='inpattern': d.update_object(x,'<</Type/Pattern/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 50 50]/XStep 50/YStep 50/Resources<<%s>>>>'%both); d.update_stream(x,J.encode(),new=True); say+='/Pattern cs /X scn 0 100 200 100 re f'; more='/Pattern<</X %d 0 R>>'%x
  if name in ('inmark','inmask'): d.update_object(x,'<</Type/XObject/Subtype/Form/BBox[0 0 50 50]/Group<</S/Transparency/CS/DeviceGray>>/Resources<<%s>>>>'%both); d.update_stream(x,J.encode(),new=True)
  if name=='inmask': say='q /X gs 0 100 200 100 re f Q '+say; more='/ExtGState<</X<</SMask<</S/Luminosity/G %d 0 R>>>>>>'%x
  if name=='instate':                    # a drawing state nothing asks for, with a mask that shows the picture
    d.update_object(x,'<</Type/XObject/Subtype/Form/BBox[0 0 50 50]/Group<</S/Transparency/CS/DeviceGray>>/Resources<<%s>>>>'%both); d.update_stream(x,b'/I Do',new=True); more='/ExtGState<</X<</SMask<</S/Luminosity/G %d 0 R>>>>>>'%x
  f3=''
  if name=='infont':
    y=d.get_new_xref(); d.update_object(y,'<<>>'); d.update_stream(y,('50 0 d0 '+J).encode(),new=True)
    d.update_object(x,'<</Type/Font/Subtype/Type3/FontBBox[0 0 50 50]/FontMatrix[.02 0 0 .02 0 0]/CharProcs<</a %d 0 R>>/Encoding<</Type/Encoding/Differences[97/a]>>/FirstChar 97/LastChar 97/Widths[50]/Resources<<%s>>>>'%(y,both)); f3='/X %d 0 R'%x; say+=' BT /X 30 Tf 50 150 Td (a) Tj ET'
  content(d,d[1],say,res='<<'+F%(font(d),f3)+more+'>>')
  if name=='inmark': r=d.get_new_xref(); d.update_object(r,'<</Type/Annot/Subtype/Stamp/Rect[100 100 150 150]/F 4/AP<</N %d 0 R>>>>'%x); d.xref_set_key(d[1].xref,'Annots','[%d 0 R]'%r)
  d.save(O+name+'.pdf')
# a picture painted as a pattern: cut over two pages; and as a background both pages show whole
def pat(d,i,m,w=600,h=300):
  x=d.get_new_xref(); d.update_object(x,'<</Type/Pattern/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 %d %d]/XStep %d/YStep %d/Matrix[%s]/Resources<</XObject<</I %d 0 R>>>>>>'%(w,h,w,h,m,i)); d.update_stream(x,('q %d 0 0 %d 0 0 cm /I Do Q'%(w,h)).encode(),new=True); return x
for name in ('pattern','backdrop'):
  d=new(2); i=image(d)
  for n in range(2):
    x=pat(d,i,'1 0 0 1 %d 0'%(-300*n)) if name=='pattern' else pat(d,i,'1 0 0 1 0 0',300,300)
    content(d,d[n],'/Pattern cs /P scn 0 0 300 300 re f 0 g '+T('page %d'%(n+1),20,20),res='<</Font<</F1 %d 0 R>>/Pattern<</P %d 0 R>>>>'%(font(d),x))
  d.save(O+name+'.pdf')
# a small tile repeated: page 1 shows the left half of the second one, page 2 the right half of the first; also with many tiles, as
# the fill of words, and a texture both pages show in full, many times
def tiles(name,w,area1,area2,paint=None):
  d=new(2); i=image(d); h=w
  for n,a in enumerate((area1,area2)):
    x=pat(d,i,'1 0 0 1 0 0',w,h); body='/Pattern cs /P scn '+(paint or '%s re f')%(a if not paint else ())
    content(d,d[n],body+' 0 g '+T('page %d'%(n+1),20,20),res='<</Font<</F1 %d 0 R>>/Pattern<</P %d 0 R>>>>'%(font(d),x))
  d.save(O+name+'.pdf')
tiles('tile2',150,'150 150 75 150','75 150 75 150'); tiles('tilemany',20,'200 100 10 200','10 100 10 200'); tiles('texture',20,'0 100 300 200','0 100 300 200')
tiles('tiletext',300,'','',"BT /F1 120 Tf 10 180 Td (WWW) Tj ET")
`);
// does anything of the secret remain: its words in any object, or its picture (any object with the left half's dots)
const search = (f) => py(`
import pymupdf as fitz
fitz.TOOLS.mupdf_display_errors(False)
px=open('${OUT}rl_px.bin','rb').read(); d=fitz.open('${f}'); hit=[]
for x in range(1,d.xref_length()):
  s=b''
  try: o=d.xref_object(x)
  except Exception: continue
  try: s=d.xref_stream(x) or b''
  except Exception: pass
  t=o+' '+s.decode('latin1')
  for w in ('SECRET','A77'):
    if w in t or w.encode('utf-16-be').hex() in t.lower(): hit.append('words in %d'%x); break
  if len(s)==len(px) and s==px: hit.append('picture in %d'%x)
import json
print(json.dumps({'hit':hit,'text':[p.get_text().strip().replace('\\n',' ') for p in d],'annots':[[a.type[1]+':'+a.info['content'] for a in p.annots()] for p in d],'links':[l.get('uri') for p in d for l in p.get_links()],'toc':[t[1] for t in d.get_toc()],'n':len(d)}))`);
(async () => {
  const b = await chromium.launch(), errs = [];
  const start = async (f) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; }); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', OUT + 'rl_' + f + '.pdf'); await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(300); return p; };
  const box = (p, x, y, w, h, page = 0) => p.evaluate(([x, y, w, h, page]) => { snapshot(); S.items.push({ id: S.nextId++, page, kind: 'redact', color: '#000000', x, y, w, h, width: 2 }); changed(); }, [x, y, w, h, page]);
  const made = async (p, o = {}) => { const f = OUT + `rl_out${process.pid}.pdf`; fs.writeFileSync(f, Buffer.from(await p.evaluate(async (o) => { const u = await buildPdf({ redacted: true, ...o }); busy(false); return [...u]; }, o))); return JSON.parse(search(f)); };
  const parts = {
    async shared() {
      console.log('== something two pages share, covered on one, partly out of sight on the other');
      for (const [f, bx, what] of [['tiled', [40, 60, 120, 60], 'one picture over two pages'], ['twice', [40, 60, 120, 60], 'the picture in the file twice, cut by a clip, pages turned'], ['named', [40, 60, 120, 60], 'the picture under an odd name'], ['form', [30, 60, 120, 30], 'a drawing with words, inside another'], ['crop', [30, 60, 120, 30], 'one sheet cut into pages with crop boxes'], ['pattern', [40, 60, 120, 60], 'a picture painted as a pattern'], ['tile2', [150, 40, 70, 60], 'a pattern, the box on its second tile'], ['tilemany', [195, 40, 20, 60], 'a pattern of many small tiles, a part of each'], ['tiletext', [20, 40, 120, 80], 'words filled with a picture']]) {
        const p = await start(f); await box(p, ...bx); const r = await made(p); check(!r.hit.length && r.n === 2, what + ': nothing of it is left', r.hit.join(', ') + ' | ' + r.text.join(' / ')); await p.close();
      }
      const p = await start('letterhead'); await box(p, 20, 185, 60, 20); let r = await made(p); check(/page 2/.test(r.text[1]) && /page 3/.test(r.text[2]) && r.text[0] === '', 'a box on page 1\'s own words: the other pages keep their text', r.text.join(' / '));
      await box(p, 60, 60, 100, 40); r = await made(p); check(/page 2/.test(r.text[1]) && /page 3/.test(r.text[2]), 'a box on a letterhead the other pages show whole: they keep their text too', r.text.join(' / ')); await p.close();
      { const w = await start('texture'); await box(w, 60, 60, 100, 40); r = await made(w); check(/page 2/.test(r.text[1]), 'and with a texture both pages show', r.text.join(' / ')); await w.close(); }
      { const w = await start('backdrop'); await box(w, 60, 60, 100, 40); r = await made(w); check(/page 2/.test(r.text[1]), 'the same with a background painted as a pattern', r.text.join(' / ')); await w.close(); }
      const q = await start('tiled'); await box(q, 40, 60, 120, 60); await q.evaluate(() => { saveAs(true); }); await q.waitForSelector('#dlg-msg[open]'); const say = await q.textContent('#dlg-msg'); check(/page 2/i.test(say), 'the window says page 2 becomes a picture too, and why', say.replace(/\s+/g, ' ').slice(0, 420)); await q.screenshot({ path: OUT + 'rl_say.png' });
      const d = q.waitForEvent('download', { timeout: 60000 }); await q.click('#msg-ok'); const o = OUT + 'rl_ui.pdf'; await (await d).saveAs(o); r = JSON.parse(search(o)); check(!r.hit.length, 'and the saved copy is clean', r.hit.join()); await q.close();
    },
    async comments() {
      console.log("== other programs' comments");
      const p = await start('annots'); await box(p, 30, 45, 140, 25); let r = await made(p); check(!r.hit.length, 'a redacted copy: none of their words are left', r.hit.join()); check(r.annots[1].some((a) => /^Highlight/.test(a)) && r.annots[1].some((a) => /^Square/.test(a)) && r.annots[1].every((a) => a.endsWith(':')), 'the marks themselves still show', r.annots[1].join('; ')); check(/Shown words/.test(JSON.stringify(r)) || r.annots[1].some((a) => /^FreeText/.test(a)), 'and so do words typed on the page'); check(r.links.join() === 'https://example.com/x', 'links still work', r.links.join());
      r = await made(p, { editable: true }); check(!r.hit.length, 'other pages kept editable: the ones that repeat the covered words are gone', r.hit.join()); check(r.annots[1].some((a) => a === 'Line:harmless remark'), 'the others are kept', r.annots[1].join('; ')); await p.close();
    },
    async words() {
      console.log('== comments and bookmarks when the other pages stay editable');
      const note = (p, t) => p.evaluate((t) => { S.items.push({ id: S.nextId++, page: 1, kind: 'note', x: 200, y: 200, w: 20, h: 20, color: '#ffd200', text: t, author: 'me', nm: 'qp-' + Math.random() }); changed(); }, t);
      let p = await start('scan'); await note(p, 'check SECRET-A77'); await box(p, 30, 40, 160, 30); let r = await made(p, { editable: true }); check(!r.hit.length, 'a scan, where the covered words can\'t be read: they are all left out', r.hit.join() + ' ' + r.toc.join()); await p.close();
      p = await start('short'); await note(p, 'ask about 47'); await note(p, 'the rest of the pages are fine'); await box(p, 80, 40, 40, 30); r = await made(p, { editable: true }); const t = JSON.stringify([r.annots, r.toc]); check(!/47/.test(t), 'a number of two figures counts', t); check(/the rest of the pages/.test(t) && /All of the rest/.test(t), 'comments without it stay', t); await p.close();
      p = await start('short'); await p.evaluate(() => { S.items.push({ id: S.nextId++, page: 0, kind: 'text', x: 60, y: 150, text: 'Quibble', size: 14, color: '#000000' }); changed(); }); await note(p, 'quibble again'); await note(p, 'fine'); await box(p, 50, 140, 120, 40); r = await made(p, { editable: true }); check(!/quibble/i.test(JSON.stringify(r)) && /fine/.test(JSON.stringify(r.annots)), 'text added in pdFU and then covered counts too', JSON.stringify([r.text, r.annots])); await p.close();
      p = await start('short'); await note(p, 'the plan of the house'); await box(p, 110, 40, 60, 30); r = await made(p, { editable: true }); check(/the plan of the house/.test(JSON.stringify(r.annots)), 'little words such as "of the" under a box don\'t take every comment with them', JSON.stringify(r.annots)); await p.close();
    },
    async pages() {
      console.log('== pages deleted, and pages saved as a new PDF');
      const f = OUT + `rl_out${process.pid}.pdf`, get = async (p, how) => { fs.writeFileSync(f, Buffer.from(await p.evaluate(how))); return JSON.parse(search(f)); };
      let p, r; const kinds = [['list', 'one list for both pages'], ['lists', 'a list each'], ['copies', 'the picture in the file twice'], ['inform', 'named in a drawing that is used'], ['inpattern', 'named in a pattern'], ['inmark', "named in a comment's look"], ['infont', 'named in a drawn font'], ['inmask', 'named in a mask'], ['instate', 'in a mask nothing uses']];
      for (const [n, what] of kinds) { p = await start(n); r = await get(p, async () => { await rebuildPages([{ src: 'doc', i: 1, w: 300, h: 300, rot: 0 }], 0); return [...await buildPdf()]; }); check(!r.hit.length && /^two/.test(r.text[0]), `page 1 deleted (${what}): its picture is gone from the file`, r.hit.join()); await p.close(); }
      const extract = async (p, n, answer) => { await p.click('#b-pages'); await p.waitForSelector('#org-grid .org-card'); await p.locator('#org-grid .org-card').nth(n).locator('.org-pv').click(); const d = p.waitForEvent('download', { timeout: 15000 }).catch(() => null); await p.click('#org-extract'); await p.click('#org-ins-menu [data-k=xsave]'); let asked = ''; if (answer !== undefined) { await p.waitForSelector('#dlg-sharecov[open]', { timeout: 4000 }).then(async () => { asked = await p.textContent('#dlg-sharecov'); await p.screenshot({ path: OUT + 'rl_ask.png' }); await p.click(answer); }).catch(() => {}); } const x = answer === '#sharecov-cancel' ? await Promise.race([d, p.waitForTimeout(1500)]) : await d; if (x) await x.saveAs(f); return [asked, x ? JSON.parse(search(f)) : null]; };
      for (const [n, what] of kinds) { p = await start(n); const [, q] = await extract(p, 1); check(!q.hit.length && /^two/.test(q.text[0]), `page 2 saved as a new PDF (${what}): page 1\'s picture is not in it`, q.hit.join()); await p.close(); }
      p = await start('annots'); await box(p, 30, 45, 140, 25); let [a, z] = await extract(p, 0, '#sharecov-red'); check(!!a, 'a page with a Redact box saved as a new PDF: asks', a.replace(/\s+/g, ' ').slice(0, 300)); check(z && !z.hit.length && z.n === 1, 'the redacted choice: what was under the box is gone', z?.hit.join()); await p.close();
      p = await start('annots'); await box(p, 30, 45, 140, 25); [a, z] = await extract(p, 0, '#sharecov-cancel'); check(!!a && !z, 'Cancel saves nothing'); await p.close();
      p = await start('annots'); await box(p, 30, 45, 140, 25); [a, z] = await extract(p, 0, '#sharecov-plain'); check(!!a && /SECRET/.test(z?.text[0]), 'as it is: saved with the box still removable'); await p.close();
      p = await start('annots'); await box(p, 30, 45, 140, 25); [a, z] = await extract(p, 1, '#sharecov-red'); check(!a && z, 'only pages without a box: doesn\'t ask'); await p.close();
    },
  };
  for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(parts)) if (parts[k]) try { await parts[k](); } catch (e) { check(false, k, e.stack.split('\n').slice(0, 3).join(' ')); }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

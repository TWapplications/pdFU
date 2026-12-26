// Links that name their place in the file ("chapter 2") still go to the right page once pages are added to another PDF,
// saved as a new PDF, or in a redacted copy. The saved files are read with pypdf, not with pdFU.
const { chromium } = require('playwright'), fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (c) => execFileSync('python3', ['-c', c]).toString().trim();
// every link of a file as "page>words on the page it goes to"; a name is looked up in the file, as a reader does
const links = (f) => py(`
from pypdf import PdfReader
r=PdfReader('${f}'); pg=[p.extract_text().strip() for p in r.pages]; ref=[p.indirect_reference.idnum for p in r.pages]; nd={}
def tree(t):
  t=t.get_object(); l=t.get('/Names') or []
  for i in range(0,len(l),2): nd[str(l[i])]=l[i+1].get_object()
  for k in t.get('/Kids') or []: tree(k)
c=r.trailer['/Root']
if '/Names' in c and '/Dests' in c['/Names']: tree(c['/Names']['/Dests'])
for k,v in (c.get('/Dests') or {}).items(): nd[k]=v.get_object()
def go(d):
  d=d.get_object() if hasattr(d,'get_object') else d
  if d is None: return 'none'
  if isinstance(d,(str,bytes)):
    d=nd.get(str(d))
    if d is None: return 'BROKEN'
    if isinstance(d,dict): d=d['/D']
  i=d.raw_get(0) if hasattr(d,'raw_get') else d[0]
  if isinstance(i,int): return pg[i]
  return pg[ref.index(i.idnum)] if getattr(i,'idnum',None) in ref else 'LOST'
o=[]
for n,p in enumerate(r.pages):
  for a in p.get('/Annots') or []:
    a=a.get_object()
    if a.get('/Subtype')!='/Link': continue
    x=a.get('/A'); o.append(pg[n]+'>'+go(a.get('/Dest') if x is None else x.get('/D')))
print('; '.join(o))`);
py(`
from pypdf import PdfWriter
from pypdf.generic import *
import io, pymupdf as fitz
def make(out, tag, n, named):
  d=fitz.open()
  for i in range(n): d.new_page(width=300,height=300).insert_text((40,60),'%s%d'%(tag,i+1),fontsize=24)
  w=PdfWriter(clone_from=io.BytesIO(d.tobytes())); N=NameObject; P=w.pages; T=TextStringObject; F=FloatObject
  dest=lambda i: ArrayObject([P[i].indirect_reference,N('/XYZ'),F(0),F(300),NullObject()])
  # names in a tree of two levels, one of them a dictionary; and the old kind of list
  kid=lambda a,b: w._add_object(DictionaryObject({N('/Limits'):ArrayObject([T(a[0]),T(b[0])]),N('/Names'):ArrayObject([T(a[0]),a[1],T(b[0]),b[1]])}))
  if named:
    w._root_object[N('/Names')]=DictionaryObject({N('/Dests'):DictionaryObject({N('/Kids'):ArrayObject([kid(('chap',dest(1)),('early',dest(0))),kid(('last',DictionaryObject({N('/D'):dest(2)})),('zed',dest(1)))])})})
    w._root_object[N('/Dests')]=DictionaryObject({N('/oldname'):dest(2)})
  y=0
  def link(page,**k):
    global y
    a=DictionaryObject({N('/Type'):N('/Annot'),N('/Subtype'):N('/Link'),N('/Rect'):ArrayObject([F(40),F(200-y),F(200),F(215-y)]),N('/Border'):ArrayObject([NumberObject(0)]*3)}); y+=5
    for q,v in k.items(): a[N('/'+q)]=v
    P[page].setdefault(N('/Annots'),ArrayObject()).append(w._add_object(a))
  goto=lambda d: DictionaryObject({N('/S'):N('/GoTo'),N('/D'):d})
  if named:
    link(0,Dest=T('chap')); link(0,A=goto(T('last'))); link(0,Dest=N('/oldname')); link(0,A=goto(T('nowhere'))); link(0,Dest=dest(1)); link(0,A=goto(ArrayObject([NumberObject(2),N('/Fit')])))
    link(0,A=DictionaryObject({N('/S'):N('/URI'),N('/URI'):T('https://example.com')}))
  else:                                    # the same name, another place
    w._root_object[N('/Names')]=DictionaryObject({N('/Dests'):DictionaryObject({N('/Names'):ArrayObject([T('chap'),dest(2)])})}); link(0,Dest=T('chap'))
  w.write(out)
y=0
make('${OUT}nl_host.pdf','host',3,False); y=0; make('${OUT}nl_report.pdf','rep',3,True)`);
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const open = async (f) => { await p.setInputFiles('#file-input', f); const n = f.split('/').pop(); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base, n); await p.waitForTimeout(400); };
  const saved = async (f, how) => { fs.writeFileSync(f, Buffer.from(await p.evaluate(how))); return links(f); };
  check(links(OUT + 'nl_report.pdf').startsWith('rep1>rep2; rep1>rep3; rep1>rep3; rep1>BROKEN; rep1>rep2; rep1>rep3'), 'the test file itself', links(OUT + 'nl_report.pdf'));
  const add = async (pick) => {               // the report's pages (pick) after the host's, through the Pages view
    await p.click('#b-pages'); await p.waitForSelector('#org-grid .org-card'); await p.evaluate(async (a) => orgInsertFiles([new File([new Uint8Array(a)], 'nl_report.pdf', { type: 'application/pdf' })], 3), [...fs.readFileSync(OUT + 'nl_report.pdf')]);
    await p.waitForFunction(() => document.querySelectorAll('#org-grid .org-card').length === 6); await p.evaluate((pick) => { ORG.list = ORG.list.filter((e) => e.src === 'doc' || pick.includes(e.i)); renderOrg(); }, pick);
    await p.click('#org-done'); await p.waitForFunction((n) => S.pages.length === n && !document.querySelector('#busy').classList.contains('on'), 3 + pick.length); await p.waitForTimeout(300);
  };
  await open(OUT + 'nl_host.pdf'); await add([0, 1, 2]);
  let got = await saved(OUT + 'nl_a.pdf', async () => [...await buildPdf()]);
  check(got === 'host1>host3; rep1>rep2; rep1>rep3; rep1>rep3; rep1>none; rep1>rep2; rep1>rep3; rep1>none', 'added to a PDF that uses the same name: each link goes to its own page', got);
  check(py(`from pypdf import PdfReader\nprint('example.com' in str([a.get_object() for a in PdfReader('${OUT}nl_a.pdf').pages[3]['/Annots']]))`) === 'True', 'web links are left alone');
  await p.evaluate(() => { S.dirty = false; closeDocument(); }); await open(OUT + 'nl_host.pdf'); await add([0, 2]);
  got = await saved(OUT + 'nl_b.pdf', async () => [...await buildPdf()]); check(got === 'host1>host3; rep1>none; rep1>rep3; rep1>rep3; rep1>none; rep1>none; rep1>rep3; rep1>none' && !/rep2/.test(got), 'a link to a page that was left out goes nowhere, not to a wrong page', got);
  await p.evaluate(() => { S.dirty = false; closeDocument(); }); await open(OUT + 'nl_report.pdf');
  got = await saved(OUT + 'nl_c.pdf', async () => { S.items.push({ id: 99, page: 1, kind: 'redact', color: '#000000', x: 30, y: 30, w: 200, h: 50, width: 2 }); const u = await buildPdf({ redacted: true }); busy(false); return [...u]; });
  check(/^rep1>; rep1>rep3; rep1>rep3; rep1>none; rep1>; rep1>rep3/.test(got), 'a redacted copy: they work there too', got);
  await p.evaluate(() => { S.items = []; S.dirty = false; });
  got = await saved(OUT + 'nl_d.pdf', async () => { const d = new Map([['doc', await PDFLib.PDFDocument.load(S.baseBytes)]]), out = await PDFLib.PDFDocument.create(); await layPages(out, d, [2, 0].map((i) => ({ src: 'doc', i }))); return [...await out.save()]; });
  check(got === 'rep1>none; rep1>rep3; rep1>rep3; rep1>none; rep1>none; rep1>rep3; rep1>none', 'pages saved as a new PDF', got);
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

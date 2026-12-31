// Editing a line that OCR read: the words get the size they have on the picture (from their width), not the guess from the line's height
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'ocrsize.pdf');
  // as after OCR: 12 pt words on the picture, under them the same ones unseen, a size too small and stretched to the width
  execFileSync('python3', ['-c', `
import pymupdf
t='Every shortcut and a search box'; q=pymupdf.open(); s=q.new_page(); s.insert_text((72,100),t,fontsize=12); w=pymupdf.get_text_length(t,fontsize=12)
d=pymupdf.open(); p=d.new_page(); p.insert_image(p.rect,pixmap=s.get_pixmap(dpi=150)); k=w/pymupdf.get_text_length(t,fontsize=9.5)
p.insert_text((72,100),t,fontsize=9.5,render_mode=3,morph=(pymupdf.Point(72,100),pymupdf.Matrix(k,1)))
p.insert_text((72,200),'Printed words that show',fontsize=9.5,fontname='tiro',morph=(pymupdf.Point(72,200),pymupdf.Matrix(1.2,1))); d.save(r'${f}')`]);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(8000);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.[0]?.base && document.querySelector('.textLayer span')); await p.waitForTimeout(300);
  const r = await p.evaluate(async () => { const pg = S.pages[0], l = await pageRuns(pg); return Promise.all(l.map(async (q) => { const it = await lineItem(pg, q); return { t: q.text, size: it.size, w: q.w, now: textSize(it).w }; })); });
  const [o, s] = [r.find((q) => /shortcut/.test(q.t)), r.find((q) => /Printed/.test(q.t))]; check(Math.abs(o.size - 12) < 0.2 && Math.abs(o.now - o.w) < 2, 'the size on the picture, and as wide', JSON.stringify(o)); check(Math.abs(s.size - 9.5) < 0.05, 'words that show keep the size the PDF gives', JSON.stringify(s));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

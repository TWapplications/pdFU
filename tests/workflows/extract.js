// Pages: Extract, "Save as new PDF…", saves the selected pages as a PDF of their own, in the order shown, with markups and
// any turning, named after the file and the pages; the open file is left as it is.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 820 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.addInitScript(() => {             // the Save dialog hands back a file in the browser's private storage
    window.showSaveFilePicker = async ({ suggestedName }) => { window.__saved = suggestedName; return (await navigator.storage.getDirectory()).getFileHandle('out.pdf', { create: true }); };
  });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(400);
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 900, page: 2, kind: 'rect', x: 100, y: 100, w: 120, h: 60, color: '#e53935', width: 3 }); QuickPDF.changed(); });
  await p.click('#b-pages'); await p.waitForTimeout(700);
  await p.click('#org-grid .org-card >> nth=4', { position: { x: 60, y: 60 } });
  await p.click('#org-rr');                                   // page 5 turned right
  await p.click('#org-grid .org-card >> nth=2', { position: { x: 60, y: 60 }, modifiers: ['Control'] });
  await p.click('#org-extract'); await p.click('#org-ins-menu [data-k=xsave]'); await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const f = await (await (await navigator.storage.getDirectory()).getFileHandle('out.pdf')).getFile(), bytes = new Uint8Array(await f.arrayBuffer());
    const d = await PDFLib.PDFDocument.load(bytes);
    return { n: d.getPageCount(), rot: d.getPages().map((pg) => pg.getRotation().angle), name: window.__saved,
             here: [QuickPDF.S.pages.length, document.querySelectorAll('#org-grid .org-card').length] };
  });
  check(r.n === 2, 'the new PDF has the 2 selected pages', r.n);
  check(r.name === 'five (pages 3,5).pdf', 'named after the file and its pages', r.name);
  check(r.rot[0] === 0 && r.rot[1] === 90, 'page 5 keeps its turn', r.rot.join(','));
  check(r.here[1] === 5, 'this file is unchanged (still 5 pages)', r.here.join(','));
  // open the new PDF: pages 3 and 5, in the order shown
  await p.click('#org-cancel'); await p.waitForTimeout(400);
  const bytes = await p.evaluate(async () => Array.from(new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle('out.pdf')).getFile()).arrayBuffer())));
  await p.evaluate(() => { QuickPDF.S.dirty = false; });
  await p.setInputFiles('#file-input', { name: 'out.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await p.waitForFunction(() => QuickPDF.S.fileName === 'out.pdf' && QuickPDF.S.pages[1]?.proxy); await p.waitForTimeout(500);
  const txt = await p.evaluate(async () => Promise.all(QuickPDF.S.pages.map(async (pg) => (await pg.proxy.getTextContent()).items.map((t) => t.str).join(''))));
  check(/3/.test(txt[0]) && /5/.test(txt[1]), 'pages 3 and 5, in the order shown', txt.join(' | '));
  const red = await p.evaluate(async () => { const O = QuickPDF.S.pdfjs.OPS, ol = await QuickPDF.S.pages[0].proxy.getOperatorList({ annotationMode: QuickPDF.S.pdfjs.AnnotationMode.ENABLE });
    return ol.fnArray.some((f, i) => f === O.setStrokeRGBColor && /^#e5393[45]$/i.test(String(ol.argsArray[i][0]).length === 7 ? ol.argsArray[i][0] : '#' + [...ol.argsArray[i]].map((v) => (+v).toString(16).padStart(2, '0')).join(''))); });
  check(red, 'the red box drawn on page 3 comes along');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

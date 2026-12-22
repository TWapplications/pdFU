// More → Save a non-editable copy…: form answers and markups become part of the page. The copy has no fill-in fields
// and no editable markups (pdFU doesn't lift them back), yet shows the answers and the markups; comments are left
// out unless kept; the working file stays as it was.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 950 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await require('./qpmsg')(p);
  await p.addInitScript(() => { window.showSaveFilePicker = async ({ suggestedName }) => { window.__saved = suggestedName; return (await navigator.storage.getDirectory()).getFileHandle('locked.pdf', { create: true }); }; });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'filled_report.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  await p.click('#b-form'); await p.waitForTimeout(800); await p.click('#fp-auto'); await p.waitForTimeout(2000);
  await p.evaluate(() => { const it = QuickPDF.S.items.find((i) => i.name === 'Heat Number'); it.value = 'ZQ-LOCK-77'; QuickPDF.changed(); });
  await p.click('#fb-done'); await p.waitForTimeout(1500);
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 990, page: 0, kind: 'rect', x: 300, y: 400, w: 120, h: 50, color: '#e53935', width: 3 },
                                                  { id: 991, page: 0, kind: 'note', x: 50, y: 50, text: 'internal remark', author: 'me' }); QuickPDF.changed(); });
  await p.click('#b-more'); await p.click('#more-menu [data-act="lock"]'); await p.waitForTimeout(3000);
  const name = await p.evaluate(() => window.__saved);
  check(name === 'filled_report (non-editable).pdf', 'named "(non-editable)"', name);
  check(await p.evaluate(() => QuickPDF.S.items.some((i) => i.id === 990) && QuickPDF.S.fields.size > 0), 'the working file is unchanged (markup and fields still there)');
  const bytes = await p.evaluate(async () => Array.from(new Uint8Array(await (await (await (await navigator.storage.getDirectory()).getFileHandle('locked.pdf')).getFile()).arrayBuffer())));
  const raw = await p.evaluate(async (arr) => { const d = await PDFLib.PDFDocument.load(new Uint8Array(arr)); let annots = 0; for (const pg of d.getPages()) annots += pg.node.Annots()?.size() || 0;
    return { form: !!d.catalog.get(PDFLib.PDFName.of('AcroForm')), annots, meta: !!d.getInfoDict().get(PDFLib.PDFName.of('QuickPDF')) }; }, bytes);
  check(!raw.form && raw.annots === 0, 'no fill-in fields and no annotations left (comments left out)', JSON.stringify(raw));
  check(!raw.meta, 'pdFU\'s note to make markups editable again is gone', raw.meta);
  await p.evaluate(() => { QuickPDF.S.dirty = false; QuickPDF.S.list.forEach((e) => (e.stash = null)); });
  await p.setInputFiles('#file-input', { name: 'locked.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await p.waitForFunction(() => QuickPDF.S.fileName === 'locked.pdf' && QuickPDF.S.pages[0]?.proxy); await p.waitForTimeout(800);
  const st = await p.evaluate(async () => {
    const O = QuickPDF.S.pdfjs.OPS, pg = QuickPDF.S.pages[0], txt = (await pg.proxy.getTextContent()).items.map((t) => t.str).join(' ');
    const ol = await pg.proxy.getOperatorList({ annotationMode: QuickPDF.S.pdfjs.AnnotationMode.DISABLE });
    const red = ol.fnArray.some((f, i) => f === O.setStrokeRGBColor && JSON.stringify([...ol.argsArray[i]]).match(/229|e53935/i));
    return { items: QuickPDF.S.items.length, fields: [...(QuickPDF.S.fields?.values() || [])].flat().length, value: /ZQ-LOCK-77/.test(txt), sign: /Sign here/.test(txt), red };
  });
  check(st.value, 'the typed answer shows as part of the page', JSON.stringify(st));
  check(st.red, 'the markup shows as part of the page');
  check(!st.sign, 'an empty signature box leaves no "Sign here" behind');
  check(st.items === 0 && st.fields === 0, 'opened again: nothing to edit (no markups, no fields)', `${st.items} markups, ${st.fields} fields`);
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

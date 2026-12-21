// "Shrink long text to fit" on a form field: on by default for new fields. A value too long for its box is drawn
// smaller in the form builder and in the saved file (readers still type at the set size), the saved field is
// marked so pdFU shrinks it again as it's filled in; turned off, the set size is kept.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const LONG = '46 KSI minimum, tested twice at room temperature';
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 950 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'filled_report.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  await p.click('#b-form'); await p.waitForTimeout(800);
  await p.click('#fp-auto'); await p.waitForTimeout(2000);
  const fit0 = await p.evaluate(() => QuickPDF.S.items.find((i) => i.name === 'Yield Strength')?.fit);
  check(fit0 === true, 'new fields shrink long text by default', fit0);
  // a long value in two fields, one with the tick box off
  await p.evaluate((v) => { for (const n of ['Yield Strength', 'Tensile Strength']) { const it = QuickPDF.S.items.find((i) => i.name === n); it.value = v; if (n === 'Tensile Strength') it.fit = false; } QuickPDF.changed(); }, LONG);
  await p.waitForTimeout(500);
  const shown = await p.evaluate((v) => [...document.querySelectorAll('svg text')].filter((t) => t.textContent === v).map((t) => +t.getAttribute('font-size')), LONG);
  check(shown.length === 2 && shown[0] < 4.5 && shown[1] > 5.5, 'the form builder draws it smaller (and not with the box off)', shown.join(', '));
  // the tick box in the panel
  const box = await p.evaluate(() => { const it = QuickPDF.S.items.find((i) => i.name === 'Yield Strength'); QuickPDF.S.selected = new Set([it.id]); return true; });
  await p.click('#fb-done'); await p.waitForTimeout(1500);
  const bytes = await p.evaluate(async () => Array.from(await QuickPDF.buildPdf()));
  const saved = await p.evaluate(async (arr) => { const d = await PDFLib.PDFDocument.load(new Uint8Array(arr)), fm = d.getForm(), out = {};
    for (const n of ['Yield Strength', 'Tensile Strength']) { const t = fm.getTextField(n); let ap = t.acroField.getWidgets()[0].getNormalAppearance(); if (ap instanceof PDFLib.PDFRef) ap = d.context.lookup(ap);
      const s = new TextDecoder().decode(PDFLib.decodePDFRawStream(ap).decode());
      out[n] = { ap: +(s.match(/([\d.]+) Tf/) || [])[1], da: +(t.acroField.getDefaultAppearance().match(/([\d.]+) Tf/) || [])[1], fit: t.acroField.dict.get(PDFLib.PDFName.of('QPFit')) === PDFLib.PDFBool.True }; }
    return out; }, bytes);
  const y = saved['Yield Strength'], t = saved['Tensile Strength'];
  check(y.ap < 6 && y.da === 7.5 && y.fit, 'saved: drawn smaller, readers type at the set size, marked to fit', JSON.stringify(y));
  check(t.ap === 7.5 && !t.fit, 'saved with the box off: the set size', JSON.stringify(t));
  // pdf.js (pdFU filling it in) shrinks a long typed value in a marked field, and only there
  await p.evaluate(() => { QuickPDF.S.dirty = false; });
  await p.setInputFiles('#file-input', { name: 'fit.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await p.waitForFunction(() => QuickPDF.S.fileName === 'fit.pdf' && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(800);
  const fitBack = await p.evaluate(async () => { await QuickPDF.enterFormMode(); const r = QuickPDF.S.items.filter((i) => i.kind === 'field' && /Yield|Tensile/.test(i.name)).map((i) => i.name + ':' + i.fit).sort().join(' ');
    QuickPDF.cancelFormMode(); return r; }).catch((e) => e.message);
  check(fitBack === 'Tensile Strength:false Yield Strength:true', 'opened again, the form builder knows which fields shrink', fitBack);
  const drawn = await p.evaluate(async () => {
    const pj = QuickPDF.S.pdfjs, doc = QuickPDF.S.pdf, pg = QuickPDF.S.pages[0].proxy;
    const anns = await pg.getAnnotations(), set = (n, v) => doc.annotationStorage.setValue(anns.find((a) => a.fieldName === n).id, { value: v });
    set('Yield Strength', 'A much longer answer than this little box could ever hold'); set('Tensile Strength', '76'); set('Elongation', 'A much longer answer than this box could hold');
    const ol = await pg.getOperatorList({ annotationMode: pj.AnnotationMode.ENABLE_STORAGE });
    const sizes = []; ol.fnArray.forEach((f, i) => { if (f === pj.OPS.setFont) sizes.push(ol.argsArray[i][1]); });
    return sizes; });
  check(drawn.some((s) => s < 4.5) && drawn.includes(7.5), 'filled in pdFU: long text shrinks, short text keeps its size', drawn.join(', '));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

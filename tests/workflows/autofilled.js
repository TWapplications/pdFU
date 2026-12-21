// "Find the fields for me" on a filled-in report (a mill test report): a field over each value, holding it, in the
// page's own size and alignment: table values named after their column headings, underlined values and
// "Label: value" lines after their labels, an empty "Label:" among them; no slivers between a frame and its table,
// no field for the note sentence; the saved fields keep the values and the page's text size.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 950 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'filled_report.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  await p.click('#b-form'); await p.waitForTimeout(800);
  await p.click('#fp-auto'); await p.waitForTimeout(2000);
  const f = await p.evaluate(() => Object.fromEntries(QuickPDF.S.items.filter((i) => i.kind === 'field').map((i) => [i.name, { v: i.value, t: i.ftype, a: i.align, fs: i.fontSize, bg: i.bg, w: i.w, h: i.h, x: i.x }])));
  const has = (n, v) => f[n] && f[n].v === v;
  check(has('C', '.19') && has('Mn', '1.08') && has('N', '.0046') && has('Sn', '---'), 'chemistry values under their headings', ['C', 'Mn', 'N', 'Sn'].map((n) => n + '=' + f[n]?.v).join(' '));
  check(has('Yield Strength', '46') && has('Hardness', '146') && has('Charpy @ - 50°', '83, 76, 57, (72)'), 'mechanical values, headings without their (units)', Object.keys(f).filter((k) => /Yield|Hard|Charpy/.test(k)).join(', '));
  check(f.C?.a === 1 && f.C?.fs === 7.5 && f.C?.bg === '#ffffff', 'centred, the page\'s size, covering the print', JSON.stringify(f.C));
  check(has('Heat Number', '8149M6-CY7638') && has('Date', 'October 26, 2026') && has('Inspection Certificate', 'EN 10204 Type 3.1'), 'underlined values after their labels');
  check(f.Date?.t === 'text', 'a filled-in date stays as typed (text)', f.Date?.t);
  check(has('Heat code', 'LTT') && has('Condition of Material', 'Normalized @ 1670° F 30 min'), '"Label: value" lines');
  check(has('Grain Size', '') && f['Grain Size'].bg !== '#ffffff', 'an empty "Grain Size:" among them gets an empty field');
  check(!Object.values(f).some((x) => x.h < 8), 'no thin slivers between a frame and its table');
  check(!Object.keys(f).some((k) => /^Note|information/i.test(k)), 'the note sentence is not a field');
  check(!!f.Signed && f.Signed.t === 'signature', 'the signature line is still found');
  // the leftmost column's field stays inside its own cell (not out to the table's frame)
  const colC = await p.evaluate(() => { const pg = QuickPDF.S.pages[0]; return QuickPDF.S.items.find((i) => i.name === 'C').x; });
  check(colC > 30, 'the first column\'s field stays inside its cell', colC.toFixed(1));
  await p.click('#fb-done'); await p.waitForTimeout(1500);
  const saved = await p.evaluate(async () => { const d = await PDFLib.PDFDocument.load(await QuickPDF.buildPdf()); const fm = d.getForm();
    const t = fm.getTextField('Yield Strength'); let ap = t.acroField.getWidgets()[0].getNormalAppearance(); if (ap instanceof PDFLib.PDFRef) ap = d.context.lookup(ap); const s = new TextDecoder().decode(PDFLib.decodePDFRawStream(ap).decode());
    return { v: t.getText(), heat: fm.getTextField('Heat Number').getText(), size: (s.match(/([\d.]+) Tf/) || [])[1] }; }).catch((e) => ({ err: e.message }));
  check(saved.v === '46' && saved.heat === '8149M6-CY7638', 'the saved form holds the values', JSON.stringify(saved));
  check(saved.size === '7.5', 'the saved field is drawn at the page\'s text size (not squeezed to fit)', saved.size);
  // the same report with an empty box under "C.E." (a heading one row shorter than the rest)
  await p.setInputFiles('#file-input', SP + 'filled_report2.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base && QuickPDF.S.fileName === 'filled_report2.pdf').catch(() => {}); await p.waitForTimeout(800);
  const c2 = await p.evaluate(async () => (await QuickPDF.detectPageFields(QuickPDF.S.pages[0])).filter((c) => /^C ?E/i.test(c.label || '')).map((c) => c.label + '=' + (c.value ?? '')));
  check(c2.length === 1 && c2[0] === 'CE=.40', 'an empty box under a heading is part of it: one "CE" field, no "CE 2"', c2.join(', '));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

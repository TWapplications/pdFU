// Edit fields opened and left without a change, then one field added: every field is in the file once. A file that has one twice is put right when its form is changed
const { chromium } = require('playwright'), path = require('path'), BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
(async () => {
  const b = await chromium.launch(); let bad = 0; const check = (ok, n, d = '') => { if (!ok) bad++; console.log(ok ? '  ok  ' : '  FAIL', n, ok ? '' : ' [' + d + ']'); };
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  const open = async (f) => { await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(400); };
  const add = (y) => p.evaluate((y) => { S.items.push({ id: S.nextId++, kind: 'field', ftype: 'text', page: 0, x: 300, y, w: 120, h: 18, name: 'F' + y, value: '' }); }, y), edit = () => p.evaluate(() => enterFormMode()), done = () => p.evaluate(() => applyFormMode());
  const inFile = () => p.evaluate(async () => { const d = await PDFLib.PDFDocument.load(await buildPdf({})), N = (n) => PDFLib.PDFName.of(n); return d.getPages().flatMap((g) => (g.node.Annots()?.asArray() || []).map((r) => d.context.lookup(r)).filter((a) => String(a.get(N('Subtype'))) === '/Widget')).length; });
  const left = () => p.evaluate(() => S.items.filter(isField).length);
  await open(path.join(__dirname, 'fixtures', 'spaces.pdf')); await edit(); await add(400); await done(); check(await inFile() === 1, 'one field made', await inFile());
  await edit(); await done(); check(await left() === 0 && await inFile() === 1, 'left without a change: nothing stays behind', await left());
  await edit(); await add(500); await done(); check(await inFile() === 2, 'one more: two in the file', await inFile());
  await p.evaluate(() => undo()); await p.waitForTimeout(500); check(await inFile() === 1, 'undone: one', await inFile()); await p.evaluate(() => redo()); await p.waitForTimeout(500); check(await inFile() === 2, 'redone: two', await inFile());
  const twice = await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(), g = d.addPage([612, 792]), f = d.getForm().createTextField('Carrier'), at = { x: 100, y: 600, width: 150, height: 18 }; f.addToPage(g, at); f.addToPage(g, at); f.addToPage(g, { ...at, y: 500 }); return [...await d.save()]; });
  await open({ name: 'Twice.pdf', mimeType: 'application/pdf', buffer: Buffer.from(twice) }); check(await inFile() === 3, 'a file with a field twice in one spot', await inFile());
  await edit(); await done(); check(await inFile() === 2, 'its form opened and done: once in each spot', await inFile());
  const ink = await p.evaluate(async () => { const P = PDFLib, d = await P.PDFDocument.create(); d.addPage([612, 792]); FORM.orig = []; FORM.drFonts = []; const mk = (ftype, name, y, o) => ({ ...newFieldItem(ftype, S.pages[0], 300, y, 120, 18), name, color: '#1d4ed8', ...o }); const out = await P.PDFDocument.load(await writeFormFields(await d.save(), [mk('text', 'Blue', 400, { value: 'Blue words' }), mk('text', 'Set', 430, { value: 'Blue words', fontSize: 9 }), mk('dropdown', 'Pick', 460, { options: ['One'], value: 'One' })])); return out.getForm().getFields().map((f) => { const ap = f.acroField.getWidgets()[0].getAppearances().normal, t = new TextDecoder().decode(P.decodePDFRawStream(out.context.lookup(ap)).decode()); return /0\.11\d* 0\.30\d* 0\.84\d* rg/.test(t); }); });
  check(ink.join() === 'true,true,true', 'starting text is drawn in the chosen colour', ink.join());
  check(!errs.length, 'no errors', errs.join()); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

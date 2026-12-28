// What the independent review of build 316 found, each one done again: a covered scan from another PDF when pages of both are saved as
// one redacted PDF, an attachment that a page is tied to by its own copy, and Ctrl+Z while pictures are still being pasted. And one found on the way: two forms with the same field numbers.
const { chromium } = require('playwright'); const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  const start = async () => {
    const c = await b.newContext({ viewport: { width: 1240, height: 1000 } }), p = await c.newPage(); p.on('pageerror', (e) => check(false, 'page error', e.message));
    await c.addInitScript(() => { delete window.showSaveFilePicker; localStorage.setItem('quickpdf-redact-ocr', 'false'); });
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib, null, { timeout: 60000 });
    await p.evaluate(() => {
      window.P = PDFLib; window.N = (n) => P.PDFName.of(n);
      window.inside = async (bytes) => { const d = await P.PDFDocument.load(bytes, { updateMetadata: false }), l = new TextDecoder('latin1'); return d.context.enumerateIndirectObjects().map(([, o]) => { if (o instanceof P.PDFRawStream) { let t = ''; try { t = l.decode(P.decodePDFRawStream(o).decode()); } catch (e) { t = l.decode(o.contents); } return o.dict + t; } return String(o); }).join('\n'); };
      window.file = (cx, name, t) => { const s = cx.register(cx.flateStream(t, { Type: 'EmbeddedFile' })), n = P.PDFHexString.fromText(name); return cx.register(cx.obj({ Type: 'Filespec', F: n, UF: n, EF: { F: s, UF: s }, AFRelationship: 'Data' })); };
    });
    return p;
  };
  const open = async (p, bytes, name) => { await p.setInputFiles('#file-input', { name, mimeType: 'application/pdf', buffer: Buffer.from(bytes, 'base64') }); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base && !isBusy(), name); };
  const plain = (p, words) => p.evaluate(async (w) => { const d = await P.PDFDocument.create(); d.addPage([612, 792]).drawText(w, { x: 60, y: 700, size: 14 }); return d.saveAsBase64(); }, words);

  // a scan is covered in one PDF, and pages of it are saved with those of another one that is showing: the same warning as on its own
  const scan = async (covered) => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), cx = d.context, g = d.addPage([612, 792]), px = new Uint8Array(80 * 40 * 3).map((_, i) => (i * 7) % 200);
      g.node.normalize(); g.node.Resources().set(N('XObject'), cx.obj({ I: cx.register(cx.flateStream(px, { Type: 'XObject', Subtype: 'Image', Width: 80, Height: 40, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 })) })); g.node.set(N('Contents'), cx.register(cx.flateStream('q 300 0 0 150 60 500 cm /I Do Q')));
      const h = d.addPage([612, 792]); h.drawText('Links', { x: 60, y: 700, size: 14 }); h.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 300, 160, 320], Border: [0, 0, 0], A: { S: 'URI', URI: P.PDFString.of('https://www.pdfu.app/') } }))); return d.saveAsBase64(); }), 'scan.pdf');
    await p.evaluate((y) => { S.items.push({ id: S.nextId++, page: 0, kind: 'redact', x: 80, y, w: 100, h: 60, color: '#000000' }); changed(); }, covered ? 160 : 600);        // on the scan, or on empty paper
    await open(p, await plain(p, 'First file'), 'main.pdf'); await p.click('#b-pages'); await p.waitForFunction(() => ORG.on); await p.click('#org-insert'); await p.click('#org-ins-menu [data-k=tab]'); await p.waitForFunction(() => ORG.list.filter((e) => e.src === 'ext').length === 2 && !isBusy());
    await p.evaluate(() => { ORG.sel = new Set(ORG.list.map((e) => e.id)); }); const dl = p.waitForEvent('download'); p.evaluate(() => { orgSaveSelected(); }); await p.click('#sharecov-red'); await dl; await p.waitForTimeout(500);
    const m = await p.evaluate(() => (document.querySelector('#dlg-msg').open ? document.querySelector('#dlg-msg').innerText : '')); check(/is a picture/.test(m) === covered, covered ? 'pages of two PDFs, redacted: a covered scan in the other one is said' : 'pages of two PDFs, redacted: nothing said about empty paper', m); await p.context().close();
  };

  // two forms whose fields have the same number inside the PDF: what is typed in one says nothing about the other
  const answers = async () => {
    const p = await start(), form = (v) => p.evaluate(async (v) => { const d = await P.PDFDocument.create(), g = d.addPage([612, 792]), h = d.addPage([612, 792]), f = d.getForm().createTextField('Name'); f.setText(v); f.addToPage(g, { x: 60, y: 600, width: 200, height: 24 }); h.drawText('Links', { x: 60, y: 700, size: 14 });
      ['https://www.pdfu.app/?who=zebra77', 'https://www.pdfu.app/help'].forEach((u, k) => h.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 300 + 40 * k, 160, 320 + 40 * k], Border: [0, 0, 0], A: { S: 'URI', URI: P.PDFString.of(u) } })))); return d.saveAsBase64(); }, v);
    await open(p, await form('Zebra77'), 'theirs.pdf'); await p.evaluate(() => { S.items.push({ id: S.nextId++, page: 0, kind: 'redact', x: 50, y: 160, w: 230, h: 40, color: '#000000' }); changed(); });
    await open(p, await form('mine'), 'mine.pdf'); await p.waitForSelector('.qp-field'); await p.click('.qp-field'); await p.keyboard.type(' too'); await p.keyboard.press('Tab');
    await p.click('#b-pages'); await p.waitForFunction(() => ORG.on); await p.click('#org-insert'); await p.click('#org-ins-menu [data-k=tab]'); await p.waitForFunction(() => ORG.list.filter((e) => e.src === 'ext').length === 2 && !isBusy());
    const same = await p.evaluate(async () => { const x = [...ORG.ext.values()][0], a = (await x.pages[0].proxy.getAnnotations()).filter((v) => v.fieldName).map((v) => v.id); return a.length === 1 && a[0] in S.formVals; });
    await p.evaluate(() => { ORG.sel = new Set(ORG.list.filter((e) => e.src === 'ext').map((e) => e.id)); }); const dl = p.waitForEvent('download'); p.evaluate(() => { orgSaveSelected(); }); await p.click('#sharecov-red'); const t = await p.evaluate((b64) => inside(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))), require('fs').readFileSync(await (await dl).path()).toString('base64'));
    check(same, 'two forms: the same number in both'); check(!/zebra77/i.test(t) && /pdfu\.app\/help/.test(t), 'pages of two forms, redacted: a covered answer of the other one is not left in a link', (t.match(/.{30}zebra77.{5}/i) || [''])[0]); await p.context().close();
  };

  const tied = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), cx = d.context, a = d.addPage(), z = d.addPage(), one = file(cx, 'one.xml', 'SECRET-ONE');
      d.catalog.set(N('Names'), cx.obj({ EmbeddedFiles: { Names: [P.PDFHexString.fromText('one.xml'), one, P.PDFHexString.fromText('two.xml'), file(cx, 'two.xml', 'SECRET-TWO')] } })); a.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [10, 10, 30, 30], FS: file(cx, 'one.xml', 'SECRET-ONE') })));
      a.node.set(N('AF'), cx.obj([file(cx, 'one.xml', 'SECRET-ONE'), file(cx, 'one.xml', 'OTHER-ONE')])); z.node.set(N('AF'), cx.obj([file(cx, 'one.xml', 'SECRET-ONE')])); return d.saveAsBase64({ useObjectStreams: false }); }), 'tied.pdf');
    const r = await p.evaluate(async () => { await loadAttached(); const n = async () => { const b = await buildPdf(), t = await inside(b), d = await P.PDFDocument.load(b, { updateMetadata: false }); return [...new Set(t.match(/SECRET-\w+|OTHER-ONE/g))].sort().join() + ' ' + d.getPages().map((g) => d.context.lookup(g.node.get(N('AF')))?.size?.() || 0).join(); }; const o = [await n()]; await dropAttached(ATT.list.find((a) => a.name === 'one.xml')); o.push(await n()); undo(); await sleep(500); while (isBusy()) await sleep(50); o.push(await n()); return o; });
    check(r[1] === 'OTHER-ONE,SECRET-TWO 1,0', 'attached: taken out, a page\'s own copy of it goes too; another file of that name stays', JSON.stringify(r)); check(r[2] === r[0], 'attached: Ctrl+Z brings all back', JSON.stringify(r)); await p.context().close();
  };

  const paste = async () => {
    const p = await start(); await open(p, await plain(p, 'First file'), 'first.pdf');
    const r = await p.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = c.height = 40; const png = await new Promise((ok) => c.toBlob(ok)), real = window.createImageBitmap; let slow = 300; window.createImageBitmap = async (...a) => { await sleep(slow); return real(...a); };
      const go = (...files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, pic = (n) => new File([png], n, { type: 'image/png' }), now = () => [S.items.length, S.undo.length].join(), o = {};
      snapshot(); S.items.push({ id: S.nextId++, page: 0, kind: 'rect', x: 50, y: 50, w: 50, h: 50, color: '#e53935', width: 2 }); changed();
      go(pic('a.png'), pic('b.png')); await sleep(400); undo(); o.said = document.querySelector('#status').textContent; await sleep(700); o.between = now();          // Ctrl+Z after the first, before the second
      slow = 20; go(pic('a.png'), pic('b.png'), pic('c.png')); await sleep(500); o.three = now() + ',' + S.selected.size; undo(); o.out = now(); redo(); o.back = S.items.length; undo(); undo(); o.start = now(); redo();
      go(pic('a.png')); await sleep(300); o.one = now(); undo(); o.gone = now();
      slow = 150; go(pic('a.png'), pic('b.png')); await sleep(60); go(pic('c.png')); await sleep(900); o.again = now(); undo(); o.less = now(); undo(); o.none = now();       // pasted again before the first was there: both, one step each
      go(pic('a.png')); await sleep(60); go(pic('b.png')); await sleep(30); undo(); await sleep(700); o.both = now(); go(pic('a.png')); await sleep(500); o.after = now(); undo(); return o; });
    check(r.again === '4,3' && r.less === '3,2' && r.none === '1,1', 'pasting: twice in a row, both come, one step each', JSON.stringify(r)); check(r.both === '1,1' && r.after === '2,2', 'pasting: Ctrl+Z takes back what is still on its way, and the next one works', JSON.stringify(r));
    check(r.between === '1,1' && r.said === 'Nothing was pasted.', 'pasting: Ctrl+Z while they are read, and none comes; what was there stays', JSON.stringify(r)); check(r.three === '4,2,3' && r.out === '1,1' && r.back === 4 && r.start === '0,0', 'pasting: three together are one step', JSON.stringify(r)); check(r.one === '2,2' && r.gone === '1,1', 'pasting: one picture as before', JSON.stringify(r));
    p.on('dialog', (d) => d.accept()); await p.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['no picture'], 'bad.png', { type: 'image/png' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }); await p.waitForFunction(() => document.querySelector('#dlg-msg').open);
    check(/could not be read/.test(await p.evaluate(() => document.querySelector('#dlg-msg').innerText)) && await p.evaluate(() => S.items.length + ',' + S.undo.length) === '1,1', 'pasting: a broken picture is said, and leaves no empty step'); await p.context().close();
  };
  await Promise.all([['scan', () => scan(true)], ['paper', () => scan(false)], ['answers', answers], ['tied', tied], ['paste', paste]].map(([k, f]) => f().catch((e) => check(false, k, e.stack.slice(0, 600)))));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nall good'); process.exit(fails ? 1 : 0);
})();

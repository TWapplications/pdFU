// What the independent review of build 315 found, each one done again: a photo in slices next to another picture, attached files and
// covered words when pages of several PDFs are saved as one redacted PDF, pictures pasted while another tab is opened, a logo on a
// signature field, an attachment that is also a paperclip on a page, links that only keep a place across the page, and what is said about links.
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
      window.raw = (cx, w, h, at) => { const px = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(at(x, y), (y * w + x) * 3); return cx.register(cx.flateStream(px, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 })); };
      window.code = (d, g, t, X) => { g.node.normalize(); g.node.Resources().set(N('XObject'), d.context.obj(X)); g.node.set(N('Contents'), d.context.obj([...(g.node.Contents()?.asArray?.() || []), d.context.register(d.context.flateStream('\n' + t + '\n'))])); };
      window.inside = async (bytes) => { const d = await P.PDFDocument.load(bytes, { updateMetadata: false }), l = new TextDecoder('latin1'); return d.context.enumerateIndirectObjects().map(([, o]) => { if (o instanceof P.PDFRawStream) { let t = ''; try { t = l.decode(P.decodePDFRawStream(o).decode()); } catch (e) { t = l.decode(o.contents); } return o.dict + t; } return String(o); }).join('\n'); };
      window.file = (cx, name, t) => { const s = cx.register(cx.flateStream(t, { Type: 'EmbeddedFile' })), n = P.PDFHexString.fromText(name); return cx.register(cx.obj({ Type: 'Filespec', F: n, UF: n, EF: { F: s, UF: s }, AFRelationship: 'Data' })); };
      window.web = (d, g, url, y = 300) => g.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, y, 160, y + 20], Border: [0, 0, 0], A: { S: 'URI', URI: P.PDFString.of(url) } })));
      window.cover = (page, x, y, w, h) => { S.items.push({ id: S.nextId++, page, kind: 'redact', x, y, w, h, color: '#000000' }); changed(); };
    });
    return p;
  };
  const buf = (name, bytes) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes, 'base64') });
  const open = async (p, bytes, name) => { await p.setInputFiles('#file-input', buf(name, bytes)); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base && !isBusy(), name); };
  const plain = (p, words = 'Second file') => p.evaluate(async (w) => { const d = await P.PDFDocument.create(); d.addPage([612, 792]).drawText(w, { x: 60, y: 700, size: 14 }); return d.saveAsBase64(); }, words);

  const slices = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => {
      const d = await P.PDFDocument.create(), cx = d.context, wave = (dy) => (x, y) => { const v = 128 + 100 * Math.sin(x / 30 + (y + dy) / 40); return [v, 128 + 90 * Math.cos((y + dy) / 35 + x / 50), 200 - v / 2]; }, noise = (x, y) => [230 - (x % 40), 60 + 30 * Math.sin(y / 9), 40];
      const stack = (list, h) => code(d, d.addPage([612, 792]), list.map((_, k) => `q 400 0 0 ${h} 100 ${700 - h * (k + 1)} cm /P${k} Do Q`).join(' '), Object.fromEntries(list.map((at, k) => ['P' + k, raw(cx, 400, h, at)])));
      stack([wave(0), wave(80), wave(160), noise], 80);                                       // three slices of a photo, then another picture
      stack([noise, wave(0), wave(80), wave(160)], 80);                                       // … above them
      stack([wave(0), wave(50), wave(100), wave(150), wave(200), noise], 50);                 // … after five
      stack([wave(0), wave(80), noise, (x, y) => noise(x, y + 80)], 80);                      // two photos of two slices each
      // a drawing in thin slices, with lines lying right on some of the seams
      stack(Array.from({ length: 12 }, (_, k) => (x, y) => { const Y = y + 20 * k; return Y % 40 === 0 || Y % 33 === 0 || x % 80 === 0 ? [20, 20, 20] : [255, 255, 255]; }), 20);
      return d.saveAsBase64({ useObjectStreams: false }); }), 'slices.pdf');
    const r = await p.evaluate(async () => { setTool('edittext'); const o = []; for (const pg of S.pages) o.push((await picsOf(pg)).map((g) => g.parts.length).join('+')); return o; });
    check(r[0] === '3+1' && r[1] === '1+3' && r[2] === '5+1', 'pictures: a photo in slices and the picture next to it are two', r.join(' ')); check(r[3] === '2+2', 'pictures: two photos in slices are two', r[3]); check(r[4] === '12', 'pictures: a drawing in thin slices is still one', r[4]);
    const g = await p.evaluate(async () => { const pg = S.pages[0]; picSelect(pg, (await picsOf(pg))[0]); const ok = await picChange({ gone: true }), l = await picsOf(pg); return [ok, l.length, Math.round(l[0]?.f.y)].join(); });
    check(g === 'true,1,332', 'pictures: deleting the photo leaves the other one', g); await p.context().close();
  };

  const combined = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), g = d.addPage([612, 792]); g.drawText('Write to sam.lee@example.com today', { x: 60, y: 700, size: 14 }); d.addPage([612, 792]).drawText('Page two', { x: 60, y: 700, size: 14 }); return d.saveAsBase64(); }), 'main.pdf');
    const other = await p.evaluate(async () => { const d = await P.PDFDocument.create(), cx = d.context, g = d.addPage([612, 792]), h = d.addPage([612, 792]); g.drawText('From another file', { x: 60, y: 700, size: 14 }); h.drawText('Not saved', { x: 60, y: 700, size: 14 });
      g.node.set(N('AF'), cx.obj([file(cx, 'a.xml', 'SECRET-PAGE')])); g.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [10, 10, 30, 30], FS: file(cx, 'b.xml', 'SECRET-CLIP') }))); g.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [50, 10, 70, 30], Contents: P.PDFString.of('SECRET-REMARK about sam') })));
      web(d, g, 'mailto:sam.lee@example.com'); web(d, g, 'https://www.pdfu.app/help.html', 340); web(d, h, 'https://www.pdfu.app/lee', 340); return d.saveAsBase64({ useObjectStreams: false }); });
    await p.evaluate(() => { cover(0, 55, 75, 300, 25); }); await p.evaluate(() => openOrganizer?.()).catch(() => {}); if (!await p.evaluate(() => ORG.on)) await p.click('#b-org').catch(() => {}); await p.waitForFunction(() => ORG.on);
    await p.evaluate(async (b64) => { const u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); await orgInsertFiles([new File([u], 'other.pdf', { type: 'application/pdf' })]); }, other); await p.waitForFunction(() => ORG.list.some((e) => e.src === 'ext') && !isBusy());
    const save = async (how) => { await p.evaluate(() => { ORG.sel = new Set(ORG.list.filter((e) => (e.src === 'ext' && e.i === 0) || (e.src === 'doc' && e.i === 0)).map((e) => e.id)); }); const dl = p.waitForEvent('download'); p.evaluate(() => { orgSaveSelected(); }); await p.click(how); const f = await dl, t = await p.evaluate((b64) => inside(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))), require('fs').readFileSync(await f.path()).toString('base64')); await p.waitForTimeout(300); const m = await p.evaluate(() => (document.querySelector('#dlg-msg').open ? document.querySelector('#dlg-msg').innerText : '')); if (m) await p.click('#msg-ok'); return { t, m, name: f.suggestedFilename() }; };
    let r = await save('#sharecov-red'); check(!/SECRET/.test(r.t) && !/EmbeddedFile/.test(r.t), 'pages of two PDFs, redacted: no attached file, no remark', (r.t.match(/SECRET-\w+/g) || []).join()); check(!/sam\.lee/.test(r.t) && /pdfu\.app\/help/.test(r.t), 'pages of two PDFs, redacted: what is covered in one is not in a link of the other');
    check(/Redacted pages saved/.test(r.m) && /sam\.lee@example\.com/.test(r.m) && !/pdfu/.test(r.m), 'pages of two PDFs, redacted: says which address was left out', r.m);
    r = await save('#sharecov-plain'); check(/SECRET-PAGE/.test(r.t) && /sam\.lee/.test(r.t) && !r.m, 'pages of two PDFs, as they are: everything stays', r.m); await p.context().close();
  };

  const paste = async () => {
    const p = await start(); await open(p, await plain(p, 'First file'), 'first.pdf'); await open(p, await plain(p), 'second.pdf');
    const r = await p.evaluate(async () => { await openEntryAt(S.list.findIndex((e) => e.name === 'first.pdf')); const c = document.createElement('canvas'); c.width = c.height = 40; const png = await new Promise((ok) => c.toBlob(ok)), real = window.createImageBitmap; let slow = 500; window.createImageBitmap = async (...a) => { const s = slow; await sleep(s); return real(...a); };
      const go = async () => { const dt = new DataTransfer(); for (const n of ['a.png', 'b.png']) dt.items.add(new File([png], n, { type: 'image/png' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); };
      const o = {}; await go(); await sleep(100); await openEntryAt(S.list.findIndex((e) => e.name === 'second.pdf')); await sleep(1600); o.second = [S.fileName, S.items.length, S.undo.length].join(); S.dirty = false; await openEntryAt(S.list.findIndex((e) => e.name === 'first.pdf')); o.first = [S.items.length, S.undo.length].join();
      slow = 20; await go(); await sleep(600); o.both = S.items.length + ',' + S.selected.size; undo(); await sleep(300); o.undone = S.items.length; return o; });
    check(r.second === 'second.pdf,0,0', 'pasting: none of the pictures lands in another PDF', r.second); check(r.first === '0,0', 'pasting: nothing left behind in the first', r.first); check(r.both === '2,2' && r.undone === 0, 'pasting: two pictures, one Ctrl+Z', JSON.stringify(r)); await p.context().close();
  };

  const signed = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), cx = d.context, g = d.addPage([612, 792]), w = cx.register(cx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: P.PDFString.of('Signature'), Rect: [100, 300, 300, 340], F: 4, P: g.ref })); g.node.addAnnot(w); d.catalog.set(N('AcroForm'), cx.obj({ Fields: [w] })); return d.saveAsBase64(); }), 'sign.pdf'); await p.waitForFunction(() => S.sigFields?.length === 1);
    const r = await p.evaluate(() => { const g = fieldBox(S.sigFields[0]), at = { page: 0, x: g.x + 10, y: g.y + 5, w: g.w - 20, h: g.h - 10, color: '#1e40af', width: 2 }, say = (...l) => { S.items = l.map((it, k) => ({ id: 900 + k, ...at, ...it })); try { const [f] = fieldRows(); return f.value + (f.empty ? '!' : ''); } finally { S.items = []; } };
      const logo = { kind: 'signature', pic: true, img: 'k' }, mine = { kind: 'signature', img: 'k' }; return [say(), say(logo), say({ kind: 'stamp', pic: true, img: 'k' }), say(mine), say(logo, mine), say({ kind: 'stamp', img: 'k', sigLine: true })].join(' | '); });
    check(r === 'Not signed! | Has a picture: is it signed?! | Has a picture: is it signed?! | Signed | Signed | Signed', 'fields: a logo or a picture stamp is not a signature', r); await p.context().close();
  };

  const clips = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => {
      const d = await P.PDFDocument.create(), cx = d.context, a = d.addPage(), z = d.addPage(), one = file(cx, 'one.xml', 'SECRET-ONE'), two = file(cx, 'two.xml', 'SECRET-TWO'), same = file(cx, 'one.xml', 'SECRET-ONE'), other = file(cx, 'one.xml', 'OTHER-ONE');
      d.catalog.set(N('Names'), cx.obj({ EmbeddedFiles: { Names: [P.PDFHexString.fromText('one.xml'), one, P.PDFHexString.fromText('two.xml'), two] } }));
      const clip = (g, FS, x) => { const r = cx.register(cx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [x, 10, x + 20, 30], FS })); g.node.addAnnot(r); return r; }; const r = clip(a, one, 10); a.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [90, 10, 120, 30], Parent: r }))); clip(z, same, 10); clip(z, two, 50); clip(z, other, 90); web(d, z, 'https://www.pdfu.app/'); return d.saveAsBase64({ useObjectStreams: false }); }), 'clips.pdf');
    const r = await p.evaluate(async () => { await loadAttached(); const n = async () => { const d = await P.PDFDocument.load(await buildPdf()), t = await inside(await buildPdf()); return d.getPages().map((g) => (d.context.lookup(g.node.get(N('Annots')))?.size?.() || 0)).join() + ' ' + [...new Set(t.match(/SECRET-\w+|OTHER-ONE/g))].sort().join(); }; const o = [await n()]; await dropAttached(ATT.list.find((a) => a.name === 'one.xml')); o.push(await n(), document.querySelector('#status').textContent); undo(); await sleep(500); while (isBusy()) await sleep(50); o.push(await n()); return o; });
    check(r[1] === '0,3 OTHER-ONE,SECRET-TWO', 'attached: taken out, its paperclips go too; another file\'s stay', JSON.stringify(r)); check(/paperclip on page 1, 2\b/.test(r[2]), 'attached: says so', r[2]); check(r[3] === r[0], 'attached: Ctrl+Z brings all back', JSON.stringify(r)); await p.context().close();
  };

  const links = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), a = d.addPage([612, 792]), z = d.addPage([612, 792]); a.drawText('Mail sam.lee@acmeparts.com about 250 pieces, order 48213', { x: 60, y: 700, size: 12 }); a.setRotation(P.degrees(90)); a.setCropBox(20, 30, 560, 700); z.drawText('Visit us at www.acmeparts.com', { x: 60, y: 700, size: 14 });
      ['https://www.acmeparts.com/help', 'https://www.pdfu.app/help/250', 'mailto:sam.lee@acmeparts.com', 'https://www.pdfu.app/order?id=48213', 'mailto:office@acmeparts.com', 'https://sam@www.acmeparts.com/x'].forEach((u, k) => web(d, z, u, 100 + 30 * k)); return d.saveAsBase64(); }), 'links.pdf');
    const r = await p.evaluate(async () => { const o = {}, pg = S.pages[0], T = pg.transform, q = apply6(T, 60, 700), w = apply6(T, 420, 714); cover(0, Math.min(q[0], w[0]) - 4, Math.min(q[1], w[1]) - 4, Math.abs(q[0] - w[0]) + 8, Math.abs(q[1] - w[1]) + 8);
      S.items.push({ id: S.nextId++, page: 1, kind: 'link', color: '#1a56db', x: 60, y: 300, w: 50, h: 14, line: true, lk: 'v', to: 0, toX: 200 });
      const tell = {}, one = await buildPdf({ redacted: true, editable: true, tell }), dest = async (b) => { const pdf = await S.pdfjs.getDocument(docParams(b.slice())).promise, a = (await (await pdf.getPage(2)).getAnnotations()).filter((x) => x.dest).map((x) => x.dest.slice(2, 4).map((v) => v && Math.round(v)).join()); closeDoc(pdf); return a.join(' '); };
      o.urls = [...(await inside(one)).matchAll(/\/URI \(([^)]*)\)/g)].map((m) => m[1]).sort().join(' '); o.notes = linkNotes([[tell, null]]).join('|'); o.first = await dest(one); window.again = one; return [o, bytesToBase64(one)]; });
    check(r[0].urls === 'https://www.acmeparts.com/help https://www.pdfu.app/help/250 mailto:office@acmeparts.com', 'links: harmless ones stay, the others go', r[0].urls); check(['sam.lee@acmeparts.com', '48213', 'sam@www'].every((t) => r[0].notes.includes(t)) && !/250|office/.test(r[0].notes), 'links: says which ones went', r[0].notes);
    await p.evaluate(() => { S.dirty = false; }); await open(p, r[1], 'again.pdf');
    const z = await p.evaluate(async () => { const pdf = await S.pdfjs.getDocument(docParams((await buildPdf()).slice())).promise, a = (await (await pdf.getPage(2)).getAnnotations()).filter((x) => x.dest).map((x) => x.dest.slice(2, 4).map((v) => v && Math.round(v)).join()); closeDoc(pdf); return a.join(' '); });
    check(r[0].first === z && /^\d+,\d+$/.test(z), 'links: one that only keeps a place across the page still goes there after saving again', r[0].first + ' → ' + z);
    // Share: the same notes, before anything is sent
    const p2 = await start(); await open(p2, await p2.evaluate(async () => { const d = await P.PDFDocument.create(), a = d.addPage([612, 792]), z = d.addPage([612, 792]), im = raw(d.context, 80, 40, (x, y) => [x * 3, y * 6, 90]); code(d, a, 'q 300 0 0 150 60 500 cm /I Do Q', { I: im }); a.drawText('Call sam.lee@example.com', { x: 60, y: 700, size: 14 }); z.drawText('Two', { x: 60, y: 700, size: 14 }); web(d, z, 'mailto:sam.lee@example.com'); web(d, z, 'https://www.pdfu.app/', 340); return d.saveAsBase64(); }), 'share.pdf');
    await p2.evaluate(() => { window.sent = 0; navigator.share = async () => { sent++; }; cover(0, 55, 75, 300, 25); cover(0, 80, 160, 100, 60); }); p2.evaluate(() => { shareFile(); }); await p2.click('#sharecov-red'); await p2.waitForFunction(() => document.querySelector('#dlg-msg').open, null, { timeout: 60000 });
    const m = await p2.evaluate(() => [document.querySelector('#dlg-msg').innerText, sent]); check(/Before you send it/.test(m[0]) && /sam\.lee@example\.com/.test(m[0]) && /is a picture/.test(m[0]) && m[1] === 0, 'share: says it before sending', JSON.stringify(m)); if (process.env.SHOTS) await p2.screenshot({ path: `${process.env.SHOTS}/share_notes.png`, scale: 'css' });
    await p2.click('#msg-ok'); await p2.waitForTimeout(300); check(await p2.evaluate(() => sent) === 1, 'share: then sends it'); await p2.context().close(); await p.context().close();
  };
  const only = process.env.PART, parts = { slices, combined, paste, signed, clips, links };
  await Promise.all(Object.entries(parts).filter(([k]) => !only || only === k).map(([k, f]) => f().catch((e) => check(false, k, e.stack.slice(0, 600)))));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nall good'); process.exit(fails ? 1 : 0);
})();

// What the independent review of build 312 found, each one done again: what a redacted copy brings along (background, attached
// files, link addresses, spots on a turned page), attached files taken out for good, pictures that touch, leftovers of a deleted
// picture, a file attached while another tab is opened, links on a copied page, a cropped picture saved, and unsigned fields.
const { chromium } = require('playwright'); const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  const start = async () => {
    const c = await b.newContext({ viewport: { width: 1240, height: 1000 } }), p = await c.newPage(); p.on('pageerror', (e) => check(false, 'page error', e.message));
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib, null, { timeout: 60000 });
    await p.evaluate(() => {
      window.P = PDFLib; window.N = (n) => P.PDFName.of(n);
      window.raw = (cx, w, h, at) => { const px = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(at(x, y), (y * w + x) * 3); return cx.register(cx.flateStream(px, { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 })); };
      window.code = (d, g, t, X) => { g.node.normalize(); const r = g.node.Resources(); if (X) r.set(N('XObject'), X instanceof P.PDFRef ? X : d.context.obj(X)); g.node.set(N('Contents'), d.context.obj([...(g.node.Contents()?.asArray?.() || []), d.context.register(d.context.flateStream('\n' + t + '\n'))])); };
      // everything in a file, as text: every stream taken apart
      window.inside = async (bytes) => { const d = await P.PDFDocument.load(bytes, { updateMetadata: false }), l = new TextDecoder('latin1'); return d.context.enumerateIndirectObjects().map(([, o]) => { if (o instanceof P.PDFRawStream) { let t = ''; try { t = l.decode(P.decodePDFRawStream(o).decode()); } catch (e) { t = l.decode(o.contents); } return o.dict + t; } return String(o); }).join('\n'); };
      window.images = async (bytes) => { const d = await P.PDFDocument.load(bytes, { updateMetadata: false }); return d.context.enumerateIndirectObjects().map(([, o]) => o).filter((o) => o.dict?.get(N('Subtype')) === N('Image')); };
      window.redact = (page, x, y, w, h) => S.items.push({ id: S.nextId++, page, kind: 'redact', x, y, w, h, color: '#000000' });
    });
    return p;
  };
  const open = async (p, bytes, name) => { await p.setInputFiles('#file-input', { name, mimeType: 'application/pdf', buffer: Buffer.from(bytes, 'base64') }); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base && !isBusy(), name); };
  const idle = (p) => p.waitForFunction(() => !isBusy() && !PIC.busy);

  const background = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(); d.addPage([792, 612]); d.addPage([612, 792]); d.addPage([612, 792]); return d.saveAsBase64(); }), 'bg.pdf');
    const r = await p.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 600; const g = c.getContext('2d'); g.fillStyle = '#e0e0ff'; g.fillRect(0, 0, 1200, 600); g.fillStyle = '#ff0000'; g.fillRect(230, 250, 60, 60); g.fillStyle = '#008000'; g.fillRect(590, 100, 40, 40);
      const k = newImgKey(); S.images[k] = c.toDataURL('image/jpeg', 0.95); S.bg = { ...bgDefaults(), kind: 'image', img: k, ar: 2, fit: 'fill', opacity: 1 };
      const reds = async (bytes) => { let n = 0, all = 0; for (const o of await images(bytes)) { if (String(o.dict.get(N('Filter'))) !== '/DCTDecode') continue; all++; const im = await createImageBitmap(new Blob([o.contents])), q = document.createElement('canvas'); q.width = im.width; q.height = im.height; const t = q.getContext('2d'); t.drawImage(im, 0, 0); const px = t.getImageData(0, 0, q.width, q.height).data; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] < 80 && px[i + 2] < 80) n++; } return [all, n]; };
      const look = async (bytes, i) => { const pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise, pg = await pdf.getPage(i + 1), vp = pg.getViewport({ scale: 1 }), q = document.createElement('canvas'); q.width = vp.width; q.height = vp.height; await pg.render({ canvasContext: q.getContext('2d'), viewport: vp }).promise; closeDoc(pdf); return q.getContext('2d').getImageData(0, 0, q.width, q.height).data; };
      const plain = await buildPdf(), o = { before: await reds(plain) }; redact(0, 0, 200, 300, 200);
      for (const editable of [false, true]) { const out = await buildPdf({ redacted: true, editable }), a = await look(plain, 1), z = await look(out, 1); let far = 0; for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - z[i])); let green = 0; const flat = await look(out, 0); for (let i = 0; i < flat.length; i += 4) if (flat[i] < 60 && flat[i + 1] > 90 && flat[i + 2] < 60) green++; o[editable] = [...await reds(out), far, green > 50]; }
      o.kept = S.images[S.bg.img] === c.toDataURL('image/jpeg', 0.95); return o; });
    check(r.before[1] > 1000, 'background: the picture has something at its side', JSON.stringify(r.before));
    for (const e of ['false', 'true']) check(r[e][0] > 0 && r[e][1] === 0, `background: what is cut off on the other pages is not in the copy (editable: ${e})`, JSON.stringify(r[e]));
    check(r.false[2] < 40 && r.true[2] < 40 && r.false[3], 'background: every page looks the same as before', JSON.stringify(r)); check(r.kept, 'background: the open file keeps the whole picture'); await p.context().close();
  };

  const attached = async () => {
    const p = await start(), make = () => p.evaluate(async () => {
      const d = await P.PDFDocument.create(), cx = d.context, a = d.addPage(), z = d.addPage(); a.drawText('Page one'); z.drawText('Page two');
      const file = (name, t) => { const s = cx.register(cx.flateStream(t, { Type: 'EmbeddedFile' })), n = P.PDFHexString.fromText(name); return cx.register(cx.obj({ Type: 'Filespec', F: n, UF: n, EF: { F: s, UF: s }, AFRelationship: 'Data' })); };
      const one = file('one.xml', 'SECRET-ONE'), two = file('two.xml', 'SECRET-TWO'), three = file('three.xml', 'SECRET-THREE');
      d.catalog.set(N('Names'), cx.obj({ EmbeddedFiles: { Names: [P.PDFHexString.fromText('one.xml'), one, P.PDFHexString.fromText('two.xml'), two] } })); d.catalog.set(N('AF'), cx.obj([one, two]));
      z.node.set(N('AF'), cx.obj([one])); a.node.normalize(); a.node.Resources().set(N('Font'), cx.obj({ AF: cx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' }) }));
      z.node.addAnnot(cx.register(cx.obj({ Type: 'Annot', Subtype: 'FileAttachment', Rect: [10, 10, 30, 30], FS: three, Contents: P.PDFString.of('fine') }))); return d.saveAsBase64({ useObjectStreams: false }); });
    await open(p, await make(), 'att.pdf');
    let r = await p.evaluate(async () => { redact(0, 40, 40, 200, 40); const o = []; for (const editable of [false, true]) { const t = await inside(await buildPdf({ redacted: true, editable })); o.push((t.match(/SECRET-\w+/g) || []).join() + (/EmbeddedFile/.test(t) ? '!' : '')); } S.items = []; return o; });
    check(r.join('|') === '|', 'attached: a redacted copy leaves every one out, also those tied to a page', r.join('|'));
    await p.evaluate(async () => { await loadAttached(); await dropAttached(ATT.list.find((a) => a.name === 'one.xml')); }); await idle(p);
    r = await p.evaluate(async () => { const v = await buildPdf(), t = await inside(v); return [[...new Set(t.match(/SECRET-\w+/g))].sort().join(), ATT.list.map((a) => a.name).join(), /Font[^>]*\/AF/.test(t)]; });
    check(r[0] === 'SECRET-THREE,SECRET-TWO' && r[1] === 'two.xml', 'attached: one taken out is gone, the others stay', r.join(' | ')); check(r[2], 'attached: a font that happens to be called AF is left alone');
    await p.evaluate(async () => { undo(); }); await p.waitForTimeout(400); await idle(p); check(await p.evaluate(async () => (await inside(await buildPdf())).includes('SECRET-ONE')), 'attached: Ctrl+Z brings it back');
    // a slow file, and another tab meanwhile
    await p.evaluate(() => { S.dirty = false; }); const two = await p.evaluate(async () => { const d = await P.PDFDocument.create(); d.addPage(); return d.saveAsBase64(); }); await open(p, two, 'second.pdf');
    r = await p.evaluate(async () => { const f = new File(['slow one'], 'slow.txt'); f.arrayBuffer = async () => { await sleep(900); return new TextEncoder().encode('slow one').buffer; }; const j = attachFiles([f]); const busyNow = isBusy(); await sleep(100); busy(false); const at = S.list.findIndex((e) => e.name === 'att.pdf'); await openEntryAt(at); await Promise.race([j, sleep(2500)]); await sleep(300); const o = [busyNow, S.fileName, ATT.list.map((a) => a.name).join(), document.querySelector('#dlg-msg')?.open]; document.querySelector('#msg-ok')?.click(); return o; });
    check(r[0] === true, 'attached: nothing else can be clicked while the file is read'); check(r[1] === 'att.pdf' && !r[2].includes('slow'), 'attached: a slow file never lands in another PDF', r.join(' | ')); await p.context().close();
  };

  const pictures = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => {
      const d = await P.PDFDocument.create(), cx = d.context, noise = (s) => (x, y) => { const v = 128 + 60 * Math.sin(x / 9 + s) + 50 * Math.cos(y / 7 + s * 2); return [v, 255 - v, (s * 70 + x) % 255]; };
      const wave = (dy) => (x, y) => { const v = 128 + 100 * Math.sin(x / 30 + (y + dy) / 40); return [v, 128 + 90 * Math.cos((y + dy) / 35 + x / 50), 200 - v / 2]; };
      const pair = (a, z) => code(d, d.addPage([612, 792]), 'q 400 0 0 100 100 600 cm /A Do Q q 400 0 0 100 100 500 cm /B Do Q', { A: a, B: z });
      pair(raw(cx, 400, 100, noise(1)), raw(cx, 400, 100, noise(4)));                                   // two banners that touch
      pair(raw(cx, 400, 100, () => [200, 30, 30]), raw(cx, 400, 100, () => [30, 30, 200]));             // … in plain colours
      pair(raw(cx, 400, 100, wave(0)), raw(cx, 400, 100, wave(100)));                                   // one photo in two slices
      code(d, d.addPage([612, 792]), [0, 1, 2, 3, 4].map((k) => `q 400 0 0 20 100 ${600 - 20 * k} cm /W${k} Do Q`).join(' '), Object.fromEntries([0, 1, 2, 3, 4].map((k) => ['W' + k, raw(cx, 400, 20, () => [250, 250, 250 - k])])));      // five plain slices
      code(d, d.addPage([612, 792]), 'q 400 0 0 100 100 600 cm /A Do Q q 400 0 0 100 100 500 cm /B Do Q', { A: raw(cx, 400, 100, wave(0)), B: raw(cx, 380, 95, wave(100)) });      // other sizes: never slices
      // pages that share a drawing's list of pictures: Pic is shown on the first of them only
      const pic = raw(cx, 60, 40, () => [1, 2, 3]), other = raw(cx, 60, 40, () => [9, 200, 9]), res = cx.register(cx.obj({ XObject: { Pic: pic, Other: other } })), form = (t) => cx.register(cx.flateStream(t, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 612, 792], Resources: res }));
      code(d, d.addPage([612, 792]), '/F1 Do', { F1: form('q 120 0 0 80 100 600 cm /Pic Do Q') }); code(d, d.addPage([612, 792]), '/F2 Do', { F2: form('q 120 0 0 80 100 400 cm /Other Do Q') });
      return d.saveAsBase64({ useObjectStreams: false }); }), 'pics.pdf');
    const r = await p.evaluate(async () => { setTool('edittext'); const o = []; for (const pg of S.pages) o.push((await picsOf(pg)).map((g) => g.parts.length).join('+')); return o; });
    check(r[0] === '1+1' && r[1] === '1+1', 'pictures: two that touch are two', r.join(' ')); check(r[2] === '2' && r[3] === '5', 'pictures: slices of one are still one', r.join(' ')); check(r[4] === '1+1', 'pictures: with other sizes, two', r[4]);
    const g = await p.evaluate(async () => { const o = {}, n = async (i) => (await picsOf(S.pages[i])).length; for (const i of [0, 2]) { picSelect(S.pages[i], (await picsOf(S.pages[i]))[0]); o['ok' + i] = await picChange({ gone: true }); o['left' + i] = await n(i); }
      const was = await inside(S.baseBytes), sig = '\u0001\u0002\u0003\u0001\u0002\u0003\u0001\u0002\u0003'; picSelect(S.pages[5], (await picsOf(S.pages[5]))[0]); o.ok5 = await picChange({ gone: true }); const now = await inside(await buildPdf()); o.had = was.includes(sig); o.has = now.includes(sig); o.other = (await picsOf(S.pages[6])).length; return o; });
    check(g.ok0 && g.left0 === 1, 'pictures: deleting one leaves its neighbour', JSON.stringify(g)); check(g.ok2 && g.left2 === 0, 'pictures: deleting a sliced one takes all of it', JSON.stringify(g)); check(g.had && g.ok5 && !g.has && g.other === 1, 'pictures: a deleted one leaves the file, however deep the pages list it', JSON.stringify(g));
    await p.context().close();
    // a photo that sticks out of a cropped page: saved as it shows
    const q = await start(); await open(q, await q.evaluate(async () => { const d = await P.PDFDocument.create(), c = document.createElement('canvas'); c.width = 400; c.height = 200; const t = c.getContext('2d'); t.fillStyle = '#d02020'; t.fillRect(0, 0, 200, 200); t.fillStyle = '#2020d0'; t.fillRect(200, 0, 200, 200);
      const j = await d.embedJpg(c.toDataURL('image/jpeg', 0.95)); for (const turn of [0, 90]) { const g = d.addPage([612, 792]); g.drawImage(j, { x: 100, y: 400, width: 200, height: 100 }); g.setCropBox(0, 0, 200, 792); g.setRotation(P.degrees(turn)); } const g = d.addPage([612, 792]); g.drawImage(j, { x: 100, y: 400, width: 200, height: 100 }); return d.saveAsBase64(); }), 'crop.pdf');
    const f = await q.evaluate(async () => { const o = []; for (const pg of S.pages) { picSelect(pg, (await picsOf(pg))[0]); const { blob, ext } = await picFile(PIC.sel.g), im = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const t = c.getContext('2d'); t.drawImage(im, 0, 0); const px = t.getImageData(0, 0, c.width, c.height).data; let red = 0, blue = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 150 && px[i + 2] < 90) red++; if (px[i + 2] > 150 && px[i] < 90 && px[i + 3] > 128) blue++; } o.push([ext, im.width, im.height, +(red / (px.length / 4)).toFixed(2), blue]); } return o; });
    for (const i of [0, 1]) check(f[i][3] > 0.97 && f[i][4] < 0.01 * f[i][1] * f[i][2] && Math.abs(f[i][1] - f[i][2]) <= 2 && f[i][1] >= 199, `pictures: saved as cut off by the page${i ? ' (turned)' : ''}`, JSON.stringify(f[i])); check(f[2][0] === '.jpg' && f[2][1] === 400, 'pictures: one that shows whole is saved as it was', JSON.stringify(f[2])); await q.context().close();
  };

  const links = async () => {
    const p = await start(), make = () => p.evaluate(async () => { const d = await P.PDFDocument.create(), a = d.addPage([612, 792]), z = d.addPage([612, 792]), c = d.addPage([612, 792]); a.drawText('Write to sam.lee@example.com today', { x: 60, y: 700, size: 14 }); a.setRotation(P.degrees(90)); a.setCropBox(20, 30, 560, 700); z.drawText('Contact', { x: 60, y: 700, size: 14 }); c.drawText('Terms and prices', { x: 60, y: 700, size: 14 });
      const link = (g, A) => g.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 300, 160, 320], Border: [0, 0, 0], ...A }))); link(c, { A: { S: 'URI', URI: P.PDFString.of('mailto:sam.lee@example.com') } }); link(c, { A: { S: 'URI', URI: P.PDFString.of('https://www.pdfu.app/help.html') } }); link(c, { Dest: [a.ref, 'XYZ', 200, 400, null] }); return d.saveAsBase64(); });
    await open(p, await make(), 'links.pdf');
    const r = await p.evaluate(async () => { const o = {}, pg = S.pages[0], T = pg.transform; const at = (x, y) => apply6(T, x, y);
      S.items.push({ id: S.nextId++, page: 1, kind: 'link', color: '#1a56db', x: 60, y: 80, w: 50, h: 14, line: true, lk: 'a', url: 'mailto:sam.lee@example.com' }, { id: S.nextId++, page: 1, kind: 'link', color: '#1a56db', x: 60, y: 180, w: 50, h: 14, line: true, lk: 'b', to: 0, toX: 200, toY: 400 }, { id: S.nextId++, page: 1, kind: 'link', color: '#1a56db', x: 60, y: 280, w: 50, h: 14, line: true, lk: 'c', url: 'https://www.pdfu.app/' });
      S.bm = [{ id: 1, title: 'Prices', page: 0, x: 200, y: 400, open: false, kids: [] }]; const q = at(60, 700), w = at(320, 716), box = [Math.min(q[0], w[0]) - 4, Math.min(q[1], w[1]) - 4, Math.abs(q[0] - w[0]) + 8, Math.abs(q[1] - w[1]) + 8]; redact(0, ...box);
      const want = (() => { const [u, v] = at(200, 400); return [Math.round(u), Math.round(pg.h - v)]; })();
      for (const editable of [false, true]) { const tell = {}, bytes = await buildPdf({ redacted: true, editable, tell }), t = await inside(bytes), pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise, spots = []; for (let i = 1; i <= 3; i++) for (const a of await (await pdf.getPage(i)).getAnnotations()) if (a.dest) spots.push(a.dest.slice(2, 4).map(Math.round).join()); const ol = await pdf.getOutline(); if (ol) spots.push(ol[0].dest.slice(2, 4).map(Math.round).join()); closeDoc(pdf);
        o[editable] = { sam: /sam\.lee|73616d2e6c6565|00730061006D002E/i.test(t), web: (t.match(/www\.pdfu\.app/g) || []).length > 1, links: (tell.gone || []).length, spots: [...new Set(spots)].join(' '), n: spots.length }; }
      o.want = want.join(); return o; });
    for (const e of ['false', 'true']) { check(!r[e].sam && r[e].links === 2, `links: an address that repeats what is covered is not in the copy (editable: ${e})`, JSON.stringify(r[e])); check(r[e].web, `links: others stay (editable: ${e})`); check(r[e].spots === r.want && r[e].n === (e === 'true' ? 3 : 2), `links: they still go to the same spot of a flat page (editable: ${e})`, JSON.stringify([r[e], r.want])); }
    // the copy of a page has links of its own
    const s = await p.evaluate(async () => { S.items = [0, 1].map((k) => ({ id: S.nextId++, page: 2, kind: 'link', group: 'lk77', color: '#1a56db', x: 60, y: 80 + 20 * k, w: 50, h: 14, line: true, lk: 'g', url: 'https://www.pdfu.app/' })); const src = (i) => ({ src: 'doc', i, rot: 0 }); await rebuildPages([src(0), src(1), src(2), src(2), src(2)], 0); return S.pages.map((_, i) => S.items.filter((it) => it.page === i)).map((l) => (l.length ? l.length + ':' + linkParts(l[0]).length : '-')).join(' ') + ' ' + new Set(S.items.map((i) => i.group)).size; });
    check(s === '- - 2:2 2:2 2:2 3', 'links: those on a copied page are its own', s); await p.context().close();
  };

  const signed = async () => {
    const p = await start(); await open(p, await p.evaluate(async () => { const d = await P.PDFDocument.create(), cx = d.context, g = d.addPage([612, 792]), w = cx.register(cx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: P.PDFString.of('Signature'), Rect: [100, 300, 300, 340], F: 4, P: g.ref })); g.node.addAnnot(w); d.catalog.set(N('AcroForm'), cx.obj({ Fields: [w] })); return d.saveAsBase64(); }), 'sign.pdf'); await p.waitForFunction(() => S.sigFields?.length === 1);
    const r = await p.evaluate(() => { const g = fieldBox(S.sigFields[0]), at = { page: 0, x: g.x + 10, y: g.y + 5, w: g.w - 20, h: g.h - 10, color: '#1e40af', width: 2 }, pts = [[at.x, at.y + 5], [at.x + 60, at.y + 20], [at.x + 160, at.y + 8]], say = (it) => { S.items = [{ id: 900, ...at, ...it }]; try { return fieldRows()[0].value; } finally { S.items = []; } };
      const main = { main: 'SIGN HERE', sub: '' }; return { highlight: say({ kind: 'highlight' }), pen2: say({ kind: 'pen', hl: true, points: pts }), box: say({ kind: 'rect' }), arrow: say({ kind: 'arrow', x1: at.x, y1: at.y, x2: at.x + 160, y2: at.y + 20 }), redact: say({ kind: 'redact' }), stamp: say({ kind: 'stamp', ...main }), signature: say({ kind: 'signature', strokes: [[[0, 0], [1, 1]]] }), pen: say({ kind: 'pen', points: pts }), typed: say({ kind: 'text', text: 'Jordan Ellis', size: 12 }) }; });
    check(['highlight', 'pen2', 'box', 'arrow', 'redact', 'stamp'].every((k) => r[k] === 'Not signed'), 'fields: a highlight, a box, an arrow or SIGN HERE is not a signature', JSON.stringify(r)); check(['signature', 'pen', 'typed'].every((k) => r[k] === 'Signed'), 'fields: a signature, ink or a typed name is', JSON.stringify(r)); await p.context().close();
  };
  const only = process.env.PART, parts = { background, attached, pictures, links, signed };
  await Promise.all(Object.entries(parts).filter(([k]) => !only || only === k).map(([k, f]) => f().catch((e) => check(false, k, e.stack.slice(0, 500)))));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nall good'); process.exit(fails ? 1 : 0);
})();

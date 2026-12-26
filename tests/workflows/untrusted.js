// What pdFU reads back from a file could have been changed by someone else: its own list of markups inside a PDF, a backup.
// Nothing in them may become part of the app's page, and even if it did, no script but pdFU's own may run. Also: the limits an
// author set (no copying, low quality printing), bookmarks with odd links, and a password changed while the recovery copy is written.
const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (code) => execFileSync('python3', ['-c', 'import pymupdf as fitz\n' + code]).toString().trim();
(async () => {
  py(`
d=fitz.open()
for i in range(2): d.new_page(width=400,height=400).insert_text((40,60),'Secret words on page %d'%(i+1),fontsize=20)
d.save('${OUT}un_plain.pdf')
P=fitz.PDF_PERM_ACCESSIBILITY|fitz.PDF_PERM_ANNOTATE|fitz.PDF_PERM_MODIFY
d.save('${OUT}un_limits.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='owner1',permissions=int(P|fitz.PDF_PERM_PRINT))
d.save('${OUT}un_free.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,owner_pw='owner1',permissions=int(P|fitz.PDF_PERM_PRINT|fitz.PDF_PERM_PRINT_HQ|fitz.PDF_PERM_COPY))
d.set_toc([[1,'web',1],[1,'odd',1]])
for x in range(1,d.xref_length()):
  try: t=d.xref_get_key(x,'Title')[1]
  except Exception: continue
  if t in ('web','odd'):
    for k in ('Dest','A'): d.xref_set_key(x,k,'null')
    d.xref_set_key(x,'A','<</S/URI/URI(%s)>>'%('https://example.com/a' if t=='web' else 'oddscheme:open-me'))
d.save('${OUT}un_marks.pdf')`);
  const { b: ctx } = await require('./profile')({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] }), errs = [];
  const start = async (f) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); if (f) await load(p, f); return p; };
  const load = async (p, f) => { await p.setInputFiles('#file-input', OUT + f); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base && !document.querySelector('#busy').classList.contains('on'), f); await p.waitForTimeout(500); };

  // ---- a script that got into the page anyway
  let p = await start('un_plain.pdf');
  let r = await p.evaluate(async () => { window.__ran = 0; const d = document.createElement('div'); d.innerHTML = '<img src="x:" onerror="__ran++"><svg onload="__ran++"></svg><button onclick="__ran++">b</button>'; document.body.append(d); d.querySelector('button').click();
    const s = document.createElement('script'); s.textContent = '__ran++'; document.body.append(s); await new Promise((ok) => setTimeout(ok, 400)); d.remove(); s.remove(); return window.__ran; });
  check(r === 0, 'only the app\'s own scripts can run', r + ' ran');

  // ---- the list of markups in a PDF, changed in every place there is
  const EVIL = '1" data-evil="1"><g data-evil="2"></g><i x="';
  const made = await p.evaluate(async (EVIL) => {
    const c = document.createElement('canvas'); c.width = c.height = 4; S.images.pic1 = c.toDataURL();
    const B = { page: 0, x: 60, y: 90, w: 80, h: 40, color: '#e53935', width: 2 }, L = { page: 0, x1: 50, y1: 200, x2: 150, y2: 220, color: '#e53935', width: 2 }, dots = [[[0.1, 0.1], [0.9, 0.8]]];
    const one = [{ kind: 'highlight', ...B }, { kind: 'redact', ...B }, { kind: 'cloud', ...B }, { kind: 'rrect', ...B }, { kind: 'ellipse', ...B, rot: 10 }, { kind: 'rect', ...B, dash: 'dot' }, { kind: 'line', ...L }, { kind: 'arrow', ...L }, { kind: 'check', ...B }, { kind: 'marker', ...B, n: 3 },
      { kind: 'bubble', ...B, text: 'hello', size: 12 }, { kind: 'pen', page: 0, points: [[10, 10], [40, 60]], color: '#e53935', width: 2 }, { kind: 'signature', ...B, strokes: dots, aspect: 2 }, { kind: 'signature', ...B, img: 'pic1' },
      { kind: 'text', page: 0, x: 60, y: 90, text: 'Some <b> & "words"', size: 14, color: '#112233', font: { css: 'Arial, "Liberation Sans"', key: 'sans' }, underline: true, cover: { x: 50, y: 80, w: 60, h: 20, c: '#ffffff' }, runs: [{ t: 'Some', b: true, i: false, u: true, s: false }] },
      { ...stampFromDesign({ id: 'x', main: 'OK', color: '#1e40af', border: 'dash', shape: 'round', arcT: 'TOP', worn: 40, ink: 0.8, rows: [{ p: ['OK <1>'], f: 1, c: '#ff0000', n: true }], sigLine: true, lineStyle: 'dash' }), ...B, sigStrokes: dots, sigColor: '#0d2a8a' }].map((o, i) => ({ id: i + 1, ...o }));
    one[15].kind = 'stamp';
    const clean = cleanMarks(JSON.parse(JSON.stringify(one)), 2), same = one.filter((o, i) => JSON.stringify(o) !== JSON.stringify(clean[i])).map((o) => { const c = clean[one.indexOf(o)]; return o.kind + JSON.stringify(Object.keys(o).filter((k) => JSON.stringify(o[k]) !== JSON.stringify(c?.[k])).map((k) => [k, o[k], c?.[k]])); });
    // every value in every markup, one at a time
    const bad = [], host = document.createElement('div'); let n = 0, left = 0;
    const spots = (v, at = []) => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [[...at, k], ...spots(x, [...at, k])]) : []);
    for (const o of one) for (const at of spots(o)) for (const evil of [EVIL, { toString: 1 }, [EVIL], null, 1e999, 99999, 0, -5]) {
      const c = JSON.parse(JSON.stringify(o)); let q = c; for (const k of at.slice(0, -1)) q = q[k]; q[at.at(-1)] = evil; n++; if (window.__trace) console.log(o.kind + ' ' + at.join('.') + ' = ' + JSON.stringify(evil));
      try { for (const it of cleanMarks([c], 2)) { left++; const s = itemSvg(it, 1); host.innerHTML = `<svg>${s}</svg>`; if (host.querySelector('[data-evil],i')) bad.push(o.kind + ' ' + at.join('.')); } } catch (e) { bad.push(o.kind + ' ' + at.join('.') + ' ' + e.message); }
    }
    // and one real file with a changed list
    S.items = one.slice(0, 1); S.nextId = 9; changed(); const { PDFDocument, PDFName, PDFHexString } = PDFLib, d = await PDFDocument.load(await buildPdf(), { updateMetadata: false }), info = d.getInfoDict(), m = JSON.parse(info.get(PDFName.of('QuickPDF')).decodeText());
    m.items[0].x = EVIL; m.items.push({ ...one[0], id: 7, color: EVIL }, { ...one[0], id: 7, page: 99 }, { kind: 'text', id: 8, page: 0, x: 60, y: 200, text: 'fine <b>', size: 14, color: '#000000' });
    m.hf = { fc: 'Page {page}', size: EVIL, color: EVIL, font: EVIL }; m.wm = { text: 'DRAFT', size: EVIL, color: '#808080', opacity: EVIL }; info.set(PDFName.of('QuickPDF'), PDFHexString.fromText(JSON.stringify(m)));
    return { same, bad: [...new Set(bad)], n, left, file: [...await d.save()] };
  }, EVIL);
  check(!made.same.length, 'ordinary markups come through exactly as they were', made.same.join()); check(!made.bad.length, `changed values never reach the page (${made.n} tried, ${made.left} drawn)`, made.bad.slice(0, 6).join('; '));
  await p.close(); fs.writeFileSync(OUT + 'un_evil.pdf', Buffer.from(made.file)); p = await start('un_evil.pdf');
  r = await p.evaluate(async () => ({ evil: document.querySelectorAll('[data-evil]').length, items: S.items.map((i) => [i.kind, i.color, i.text]), ids: new Set(S.items.map((i) => i.id)).size, hf: [S.hf.size, S.hf.color, S.hf.fc], wm: [S.wm.size, S.wm.text], ok: (await buildPdf()).length > 500 }));
  check(!r.evil && r.items.length === 2 && r.ids === 2 && r.items[1][2] === 'fine <b>' && r.ok, 'a PDF with a changed list: opens, the good markups work, nothing gets into the page', JSON.stringify(r.items)); check(r.hf.join() === '9,#000000,Page {page}' && r.wm.join() === '100,DRAFT', 'its header and watermark too', JSON.stringify([r.hf, r.wm]));

  // ---- a backup
  r = await p.evaluate((EVIL) => {
    const D = { id: 's1', main: 'OK', color: '#1e40af', border: 'double', worn: 30, rows: [{ p: ['OK <1> & "2"', { k: 'date', f: 'MMM D, YYYY' }], f: 1, c: '#ff0000' }, { p: ['two'], f: 0.6 }] }, sig = { id: 'g1', name: 'Me <x>', aspect: 2, w: 100, strokes: [[[0, 0], [1, 1]]], color: '#112233' };
    const read = (d, s) => backupRead({ [STAMPS_KEY]: JSON.stringify([d]), [SIG_KEY]: JSON.stringify({ fav: 'g1', items: [s] }) }), good = read(D, sig), same = JSON.stringify([good[STAMPS_KEY][0], good[SIG_KEY].items[0]]) === JSON.stringify([D, sig]);
    const spots = (v, at = []) => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [[...at, k], ...spots(x, [...at, k])]) : []), host = document.createElement('div'), bad = []; let n = 0;
    for (const [o, w] of [[D, 0], [sig, 1]]) for (const at of spots(o)) for (const evil of [EVIL, [EVIL], { a: EVIL }]) {
      const c = JSON.parse(JSON.stringify(o)); let q = c; for (const k of at.slice(0, -1)) q = q[k]; q[at.at(-1)] = evil; n++;
      try { const g = w ? read(D, c) : read(c, sig);
        for (const d of g[STAMPS_KEY] || []) { const it = { kind: 'stamp', x: 0, y: 0, w: 100, h: 40, ...stampFromDesign(d) }; host.innerHTML = `<svg>${itemSvg(it, 1)}</svg>`; if (host.querySelector('[data-evil],i')) bad.push('stamp ' + at.join('.')); }
        for (const s of g[SIG_KEY]?.items || []) { host.innerHTML = `<svg>${itemSvg({ kind: 'signature', x: 0, y: 0, w: 100, h: 50, width: 2, ...s }, 1)}</svg>`; if (host.querySelector('[data-evil],i')) bad.push('signature ' + at.join('.')); }
      } catch (e) { bad.push(at.join('.') + ' ' + e.message); }
    }
    return { same, bad: [...new Set(bad)], n };
  }, EVIL);
  check(r.same, 'a good backup comes through as it was'); check(!r.bad.length, `a changed one: nothing in it reaches the page (${r.n} tried)`, r.bad.slice(0, 6).join('; ')); await p.close();

  // ---- the author's limits
  const clip = (p) => p.evaluate(() => navigator.clipboard.readText()), pick = (p) => p.evaluate(() => { const l = document.querySelector('.textLayer'), g = window.getSelection(), q = document.createRange(); q.selectNodeContents(l); g.removeAllRanges(); g.addRange(q); });
  p = await start('un_limits.pdf'); await p.bringToFront(); await p.evaluate(() => navigator.clipboard.writeText('before')); await p.waitForFunction(() => document.querySelector('.textLayer')?.textContent.includes('Secret')); await pick(p); await p.keyboard.press('Control+c');
  check(await p.waitForSelector('#dlg-pass[open]', { timeout: 3000 }).then(() => true, () => false) && (await clip(p)) === 'before', 'no copying allowed: Ctrl+C asks for the permissions password'); await p.click('#pass-cancel').catch(() => {}); check((await clip(p)) === 'before', 'Cancel: nothing copied', await clip(p));
  await pick(p); { const b = await p.evaluate(() => { const r = document.querySelector('.textLayer span').getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2]; }); await p.mouse.click(...b, { button: 'right' }); await p.click('#ctx-menu [data-a="copy"], #ctx-menu >> text=/^Copy/'); }
  check(await p.waitForSelector('#dlg-pass[open]', { timeout: 3000 }).then(() => true, () => false), 'and so does Copy in the menu'); await p.fill('#pass-input', 'owner1').catch(() => {}); await p.click('#pass-ok').catch(() => {}); await p.waitForTimeout(1500); check(/Secret words/.test(await clip(p)), 'with that password: copied', await clip(p));
  const dpi = async (p) => p.evaluate(async () => { const was = CanvasRenderingContext2D.prototype.drawImage, sizes = [], f = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (...a) { sizes.push(this.width); return f.apply(this, a); }; window.print = () => {}; const v = window.printWithViewer; let viewer = false; window.printWithViewer = async () => { viewer = true; }; await printDoc(); await new Promise((ok) => setTimeout(ok, 300)); HTMLCanvasElement.prototype.toBlob = f; window.printWithViewer = v; return [viewer, sizes[0] ? Math.round(sizes[0] / 400 * 72) : 0]; });
  await p.close(); p = await start('un_limits.pdf'); r = await dpi(p); check(!r[0] && r[1] >= 140 && r[1] <= 150, 'printing in low quality only: 150 dots an inch', r.join()); await p.close();
  p = await start('un_free.pdf'); await p.bringToFront(); await p.evaluate(() => navigator.clipboard.writeText('before')); await pick(p); await p.keyboard.press('Control+c'); await p.waitForTimeout(400); check(/Secret words/.test(await clip(p)) && !(await p.isVisible('#dlg-pass')), 'copying allowed: Ctrl+C just copies', await clip(p)); r = await dpi(p); check(r[0] === true || r[1] >= 290, 'no such limit: full quality', r.join()); await p.close();

  // ---- bookmarks that link somewhere
  p = await start('un_marks.pdf'); r = await p.evaluate(async () => { const out = []; window.open = (u) => { out.push(u); return null; }; const said = []; for (const b of S.bm) { const go = bmGo(b); await new Promise((ok) => setTimeout(ok, 300)); const d = document.querySelector('#dlg-msg'); if (d.open) { said.push(d.textContent.includes('open this kind')); document.querySelector('#msg-ok').click(); } await go; } return { out, said, urls: S.bm.map((b) => b.url) }; });
  check(r.out.join() === 'https://example.com/a' && r.said.join() === 'false,true', 'a web page opens after asking, any other kind of link doesn\'t', JSON.stringify(r)); check(r.urls[1] === 'oddscheme:open-me', '(it stays in the file as it was)'); await p.close();

  // ---- the password changes while the recovery copy is being written
  p = await start('un_plain.pdf'); r = await p.evaluate(async () => {
    const out = [], wait = async () => { while (DRAFT.busy) await new Promise((ok) => setTimeout(ok, 20)); }, look = async () => { const r = await idbTx([DRAFT_STORE, DRAFT_BYTES], 'readonly', (tx, o) => { const a = tx.objectStore(DRAFT_STORE).get(draftKey()), b = tx.objectStore(DRAFT_BYTES).get(draftKey()); a.onsuccess = () => (o.meta = a.result); b.onsuccess = () => (o.bytes = b.result); });
      const opens = async (pw) => { try { const d = await S.pdfjs.getDocument({ ...docParams(new Uint8Array(r.bytes).slice()), ...(pw ? { password: pw } : {}) }).promise; closeDoc(d); return true; } catch (e) { return false; } }; const pw = lockSecret(S.lock || {}) || ''; let meta = !r.meta.sealed && !pw; if (r.meta.sealed) try { await unseal(r.meta.sealed, pw); meta = true; } catch (e) { /* another password */ } return [meta, await opens(pw), pw ? await opens('') : false].join(); };
    const real = protect, slow = idbTx; S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 200, w: 90, h: 50, color: '#e53935', width: 2 }); changed(); await wait();
    for (const [when, lock] of [['put', { user: 'one', perms: null, owner: null }], ['put', { user: 'two', perms: null, owner: null }], ['protect', { user: 'three', perms: null, owner: null }], ['put', null]]) {
      DRAFT.bytes = null; const swap = () => { S.lock = lock; DRAFT.bytes = null; window.idbTx = slow; window.protect = real; };
      if (when === 'put') window.idbTx = async (...a) => { const x = await slow(...a); swap(); return x; }; else window.protect = async (...a) => { const x = await real(...a); swap(); return x; };
      await writeDraft(); await wait(); await writeDraft(); await wait(); await new Promise((ok) => setTimeout(ok, 100)); await writeDraft(); await wait(); out.push(await look());
    } window.idbTx = slow; window.protect = real; await dropDraft(); S.dirty = false; return out; });
  check(r.join(' ') === 'true,true,false true,true,false true,true,false true,true,false', 'password set, changed or removed meanwhile: both parts of the recovery copy follow', r.join(' ')); await p.close();
  check(!errs.length, 'no page errors', errs.join(' | ')); await ctx.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

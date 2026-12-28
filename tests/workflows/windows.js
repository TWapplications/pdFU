// Several pdFU windows (the Windows app): a tab moves from one to another with all it has, and at no moment do two windows
// have the same work, or none. The real windows/bridge.js on both sides, a stand-in for Windows. (windows/test does the real thing.)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1300, height: 760 } }), errs = [];
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf')).toString('base64');
  await c.addInitScript((b64) => {
    const put = IDBObjectStore.prototype.put, strip = (v) => { if (!v || typeof v !== 'object' || v instanceof Blob || ArrayBuffer.isView(v)) return v; if (v instanceof FileSystemHandle) return null; if (Array.isArray(v)) return v.map(strip); return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)])); };
    IDBObjectStore.prototype.put = function (v, ...k) { return put.call(this, strip(v), ...k); };       // (this kind of file can't be kept there)
    const hear = [], say = (data, additionalObjects = []) => hear.forEach((f) => f({ data, additionalObjects }));
    window.five = () => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    window.file = async (n, bytes) => { const d = await navigator.storage.getDirectory(), h = await d.getFileHandle(n, { create: true }); if (bytes) { const w = await h.createWritable(); await w.write(bytes); await w.close(); } return h; };
    const got = async (m, hs) => {
      asked.push([m.what, m]);
      if (m.what === 'ready') { const t = new URLSearchParams(location.search).get('tab'); if (t) say({ event: 'tab', token: t, fresh: true }); return; }
      if (m.what === 'mailfile') return say({ id: m.id }, [await file('mail ' + m.name, new Uint8Array(0))]);
      if (m.what === 'where') return say({ id: m.id, path: 'S:\\' + hs[0].name });
      if (m.what === 'dragtab') { took = hs[0]?.name || ''; await new Promise((r) => setTimeout(r, 200)); return say({ id: m.id, x: 5, y: 6, to: 7, result: letgo }); }
      if (m.what === 'printers') return say({ id: m.id, usual: '', names: [] });
      if (m.what === 'recent') return say({ id: m.id, gone: [], off: true });
      say({ id: m.id });
    };
    Object.assign(window, { asked: [], took: null, letgo: 'desktop', sayTo: say, chrome: window.chrome || {} });
    window.chrome.webview = { addEventListener: (n, f) => hear.push(f), postMessage: (m) => got(m, []), postMessageWithAdditionalObjects: (m, h) => got(m, [...h]) };
  }, pdf);
  await c.addInitScript({ path: path.join(__dirname, '..', '..', 'windows', 'bridge.js') });
  const sl = (t) => new Promise((r) => setTimeout(r, t)), said = [];
  const open = async (token = '') => { const p = await c.newPage(); p.on('pageerror', (e) => { errs.push(e.stack.slice(0, 300)); console.log('ERR', e.stack.slice(0, 300)); }); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); }); await p.goto(URL + (token ? '?tab=' + token : '')); await p.waitForFunction(() => window.QuickPDF && window.PDFLib, null, { timeout: 20000 }); return p; };
  const until = (p, f, a, t = 15000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
  const wish = async (p) => { for (let i = 0; i < 100; i++) { const w = await p.evaluate(() => { const k = asked.findIndex((x) => x[0] === 'window'); return k < 0 ? null : asked.splice(k, 1)[0][1]; }); if (w) return w; await sl(50); } return null; };
  const give = (p, names) => p.evaluate(async (ns) => { const hs = []; for (const n of ns) { const h = await file(n); if (!(await h.getFile()).size) await file(n, five()); hs.push(h); } await addEntries(hs.map((h) => ({ handle: h, name: h.name }))); }, names);
  const mark = (p, n = 1) => p.evaluate((n) => { for (let i = 0; i < n; i++) { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90 + 20 * i, y: 90, w: 80, h: 60, color: '#d00000', width: 2, opacity: 1 }); changed(); } }, n);
  const drafts = (p) => p.evaluate(async () => (await idbTx([DRAFT_STORE], 'readonly', (tx, o) => { const r = tx.objectStore(DRAFT_STORE).getAll(); r.onsuccess = () => (o.v = r.result); })).v.map((d) => [d.name, d.win === SESSION, JSON.parse(d.items || '[]').length]));
  const st = (p) => p.evaluate(() => ({ tabs: S.list.map((e, i) => (i === S.listIdx ? '*' : '') + e.name + ((i === S.listIdx ? S.dirty : e.stash) ? '!' : '')).join(' '), items: S.items.length, undo: S.undo.length, page: currentPage(), zoom: S.zoom, busy: document.querySelector('#busy').classList.contains('on'), dlg: document.querySelector('dialog[open]')?.innerText || '', h: !!S.fileHandle, start: document.querySelector('#empty').classList.contains('show') }));
  const pull = async (p, name) => { await until(p, () => !isBusy() && !OUT.on && !tabBusy); await sl(300); const r = await p.locator('#tablist .tab', { hasText: name }).boundingBox(); await p.mouse.move(r.x + 30, r.y + 12); await p.mouse.down(); await p.mouse.move(r.x + 36, r.y + 70, { steps: 5 }); await sl(100); };
  const bin = (p, name) => p.evaluate(async (n) => { const f = await (await file(n)).getFile(); return [f.size, (await PDFLib.PDFDocument.load(await f.arrayBuffer())).getPageCount()]; }, name);

  let A = await open(); await give(A, ['One.pdf', 'Two.pdf', 'Three.pdf']); await A.evaluate(() => openEntry(1)); await mark(A, 3); await A.evaluate(() => { undo(); setZoom(1.35); goToPage(3); });
  // pulled out of the row and let go on the desktop
  await pull(A, 'Two'); await A.mouse.up(); let w = await wish(A); check(w?.placed && w.x === 5 && w.y === 6, 'a tab pulled out, let go on the desktop: a window there', JSON.stringify(w));
  check((await st(A)).busy, 'nobody can change it while it moves'); let B = await open(w.token); await until(B, () => S.list.length === 1 && !WINS.moving); await until(A, () => !WINS.moving); await sl(300);
  let a = await st(A), z = await st(B);
  check(z.tabs === '*Two.pdf!' && z.items === 2 && z.undo === 2 && z.page === 3 && Math.abs(z.zoom - 1.35) < 0.01 && z.h && !z.busy && !z.dlg, 'there: its two unsaved marks, Undo, the page and the zoom', JSON.stringify(z));
  check(/One\.pdf/.test(a.tabs) && !/Two/.test(a.tabs) && /\*/.test(a.tabs) && !a.items && !a.busy, 'and gone here, the next tab open', JSON.stringify(a));
  let d = await drafts(B); check(JSON.stringify(d) === '[["Two.pdf",true,2]]', 'one recovery copy: the new window\'s', JSON.stringify(d));
  await B.evaluate(() => redo()); check((await st(B)).items === 3, 'Redo came along too'); await B.evaluate(() => undo());
  // both at work, both saving: each its own file
  await mark(A, 1); await Promise.all([A.keyboard.press('Control+s'), B.keyboard.press('Control+s')]); await until(A, () => !S.dirty); await until(B, () => !S.dirty); const one = (await st(A)).tabs.match(/\*(\S+\.pdf)/)[1];
  const reads = (p, n) => p.evaluate(async (n) => { const h = await file(n), x = await S.pdfjs.getDocument(docParams(new Uint8Array(await (await h.getFile()).arrayBuffer()))).promise, m = (await readMarks(x, new Uint8Array(await (await h.getFile()).arrayBuffer()))).items.length; return m; }, n);
  check(await reads(A, one) === 1 && await reads(A, 'Two.pdf') === 2, 'both windows save at the same time: each file has its own marks', [await reads(A, one), await reads(A, 'Two.pdf')].join()); await sl(300); check(!(await drafts(A)).length, 'saved: no recovery copies left', JSON.stringify(await drafts(A)));
  // the same file, opened in the other window
  await give(A, ['Two.pdf']).catch(() => {}); await sl(400); check(!/Two/.test((await st(A)).tabs) && await B.evaluate(() => asked.some((x) => x[0] === 'front')) && /other window/.test(await A.innerText('#status')), 'a file that is open in the other window: that one comes to the front', JSON.stringify([await st(A), await A.innerText('#status')]));
  await give(A, ['Two.pdf', 'Four.pdf']); await sl(400); check(/\*Four\.pdf/.test((await st(A)).tabs) && !/Two/.test((await st(A)).tabs), 'with another: only that one opens here', (await st(A)).tabs);
  // to the other window; that one is busy; then not
  await mark(A, 2); await A.evaluate(() => { letgo = 'window'; }); await B.evaluate(() => openSettings()); await sl(300);
  const carry = async (from, to, name) => { await pull(from, name); await from.mouse.up(); const w = await wish(from); await to.evaluate((t) => sayTo({ event: 'tab', token: t }), w.token); return w; };
  w = await carry(A, B, 'Four'); check(w.to === 7, 'let go over another window: it goes there'); await A.waitForSelector('#dlg-msg[open]'); a = await st(A); check(/stays here/.test(a.dlg) && /\*Four\.pdf!/.test(a.tabs) && a.items === 2 && a.undo === 2, 'a window is open there: it stays, with its work', JSON.stringify(a));
  await A.click('#msg-ok'); await B.click('#set-close'); await carry(A, B, 'Four'); await until(B, () => S.list.length === 2 && !WINS.moving); await until(A, () => !WINS.moving); a = await st(A); z = await st(B); check(!/Four/.test(a.tabs) && z.tabs === 'Two.pdf *Four.pdf!' && z.items === 2, 'then it goes there, beside its tab', JSON.stringify([a, z]));
  // the same file by another way in both, both changed (Save as over it): neither is thrown away
  await B.evaluate(async () => { await openEntry(0); }); await mark(B, 1); await A.evaluate(async () => { const h = await file('Two.pdf'); S.list.push({ handle: h, name: 'Two.pdf' }); updateFileSwitcher(); await openEntry(S.list.length - 1); }); await mark(A, 4);
  await carry(A, B, 'Two'); await A.waitForSelector('#dlg-msg[open]'); a = await st(A); z = await st(B); check(/open in the other window too/.test(a.dlg) && a.items === 6 && z.items === 3, 'the same file changed in both: it says so, both keep their work', JSON.stringify([a.items, z.items, a.dlg])); await A.click('#msg-ok');
  await B.keyboard.press('Control+s'); await until(B, () => !S.dirty); await A.keyboard.press('Control+s'); await A.waitForSelector('#dlg-msg[open]', { timeout: 6000 }).catch(() => {}); a = await st(A); check(/has changed/.test(a.dlg) && await reads(B, 'Two.pdf') === 3, 'one saved it: the other is asked before it replaces that', a.dlg.slice(0, 80)); await A.locator('#dlg-msg button', { hasText: 'Cancel' }).click();
  await A.evaluate(async () => { S.dirty = false; await closeListFile(S.listIdx); });
  // the window is closed in the middle: at each moment somebody has the work
  await A.evaluate(() => { letgo = 'desktop'; }); await give(A, ['Five.pdf']); await mark(A, 2); await pull(A, 'Five'); await A.mouse.up(); w = await wish(A);
  let C = await open(); await C.evaluate((t) => { WINS.bc.addEventListener('message', (e) => { if (e.data.t === 'tab') window.gotIt = e.data.data; }); winSay(t.split('.')[0], 'want', { id: t }); }, w.token); await until(C, () => !!window.gotIt); await C.close();        // it asks for the tab, gets it, and is gone
  await A.waitForSelector('#dlg-msg[open]', { timeout: 15000 }).catch(() => {}); a = await st(A); check(/stays here/.test(a.dlg) && /\*Five\.pdf!/.test(a.tabs) && a.items === 2 && a.undo === 2, 'the new window dies on the way: it stays where it was', JSON.stringify(a)); await A.click('#msg-ok'); await sl(1600);
  d = (await drafts(A)).filter((x) => x[0] === 'Five.pdf'); check(d.length === 1 && d[0][1] && d[0][2] === 2, 'still with its recovery copy', JSON.stringify(d));
  await pull(A, 'Five'); await A.mouse.up(); w = await wish(A); const slow = async () => { const late = await c.newPage(); late.on('pageerror', (e) => errs.push(e.message)); await late.addInitScript(() => { const p = BroadcastChannel.prototype.postMessage; BroadcastChannel.prototype.postMessage = function (m) { if (m.t === 'got') { setTimeout(() => p.call(this, m), 2500); return; } return p.call(this, m); }; }); return late; };
  let late = await slow(); await late.goto(URL + '?tab=' + w.token); await until(late, () => S.pdf && S.items.length === 2); await A.close(); await until(late, () => !WINS.moving, null, 20000); z = await st(late); check(z.tabs === '*Five.pdf!' && z.items === 2 && !z.busy, 'the old window dies on the way: the new one has it', JSON.stringify(z));
  d = (await drafts(late)).filter((x) => x[0] === 'Five.pdf' && x[1]); check(d.length === 1, 'with a recovery copy', JSON.stringify(d));
  // too late: the old window had given up and kept it
  A = await open(); if (await A.isVisible('#dlg-recover')) await A.click('#rec-later'); await sl(700); if (await A.isVisible('#dlg-recover')) await A.click('#rec-later'); await give(A, ['Six.pdf', 'Seven.pdf']); await A.evaluate(() => openEntry(1)); await mark(A, 1);
  await A.evaluate(() => { const h = winHear; window.real = h; window.winHear = (id, ms, f) => h(id, ms === 120000 ? 900 : ms, f); }); await pull(A, 'Seven'); await A.mouse.up(); w = await wish(A); late = await slow(); await late.goto(URL + '?tab=' + w.token);
  await A.waitForSelector('#dlg-msg[open]', { timeout: 15000 }).catch(() => {}); a = await st(A); check(/stays here/.test(a.dlg) && a.items === 1, 'the new window is far too slow: it stays here', JSON.stringify(a)); await A.click('#msg-ok');
  check(await until(late, () => asked.some((x) => x[0] === 'close')) && !(await st(late)).items, 'and the slow one lets go of its copy and closes', JSON.stringify(await st(late))); await sl(1600); d = (await drafts(A)).filter((x) => x[0] === 'Seven.pdf'); check(d.length === 1 && d[0][1], 'one recovery copy, here', JSON.stringify(d)); await late.close(); await A.evaluate(() => { window.winHear = window.real; });
  // clean ones, no handle, and protected: what goes along
  await A.evaluate(async () => { S.list.push({ file: new File([five()], 'Loose.pdf', { type: 'application/pdf' }), name: 'Loose.pdf' }); updateFileSwitcher(); }); await pull(A, 'Loose'); await A.mouse.up(); check(await until(A, () => took === 'mail Loose.pdf'), 'one that isn\'t a file yet: a copy of it is what a program would get', await A.evaluate(() => took));
  w = await wish(A); C = await open(w.token); await until(C, () => S.list.length === 1 && !WINS.moving); check((await st(C)).tabs === '*Loose.pdf' && await C.evaluate(() => S.pages.length) === 5, 'and it moves too', JSON.stringify(await st(C)));
  await A.evaluate(() => { letgo = 'dropped'; took = null; }); await pull(A, 'Six'); await A.mouse.up(); await sl(500); check(await A.evaluate(() => took) === 'Six.pdf' && /Six/.test((await st(A)).tabs) && /copy went along/.test(await A.innerText('#status')), 'let go in an email: the file itself, and the tab stays');
  await pull(A, 'Seven'); await A.mouse.up(); await sl(1200); check(/^mail Seven/.test(await A.evaluate(() => took)) && /with your changes/.test(await A.innerText('#status')), 'with changes: a copy with them', await A.evaluate(() => took));
  await A.evaluate(() => { letgo = 'app'; took = null; S.items.push({ id: S.nextId++, kind: 'redact', page: 0, x: 72, y: 60, w: 200, h: 60 }); changed(); }); await pull(A, 'Seven'); await A.mouse.up(); await A.waitForSelector('#dlg-sharecov[open]', { timeout: 6000 }).catch(() => {}); check(await A.evaluate(() => took) === '' && await A.isVisible('#dlg-sharecov'), 'something under a Redact box: nothing goes before it is asked about'); await A.keyboard.press('Escape'); await sl(300);
  await A.evaluate(() => { letgo = 'desktop'; }); await pull(A, 'Seven'); await A.mouse.up(); w = await wish(A); check(!!w, 'but to its own window it goes without a question'); C = await open(w.token); await until(C, () => S.list.length === 1 && !WINS.moving); check((await st(C)).items === 2, 'the box included');
  // let go over the page of its own window, as in a maximized one: a window too; back on the row: never mind
  await A.evaluate(() => { letgo = 'own'; S.list.push({ file: new File([five()], 'Own.pdf', { type: 'application/pdf' }), name: 'Own.pdf' }); updateFileSwitcher(); }); await pull(A, 'Own'); await A.mouse.up(); w = await wish(A); check(w?.placed && w.x === 5, 'let go over the page of the same window: its own window too');
  { const O = await open(w.token); await until(O, () => S.list.length === 1 && !WINS.moving); await until(A, () => !WINS.moving); check((await st(O)).tabs === '*Own.pdf', 'there it is'); await O.close(); }
  await A.evaluate(() => { S.list.push({ file: new File([five()], 'Own.pdf', { type: 'application/pdf' }), name: 'Own.pdf' }); updateFileSwitcher(); }); await pull(A, 'Own'); await A.evaluate(() => { const r = document.querySelector('#tabs').getBoundingClientRect(); window.dispatchEvent(new DragEvent('dragover', { clientX: r.x + 50, clientY: r.y + 10, cancelable: true })); }); await A.mouse.up(); await sl(900); check(!(await A.evaluate(() => asked.some((x) => x[0] === 'window'))) && /Own/.test((await st(A)).tabs), 'let go back on the row: it stays'); await A.evaluate(() => closeListFile(S.list.findIndex((e) => e.name === 'Own.pdf')));
  await A.evaluate(() => { document.querySelector('#toast').classList.remove('on'); goToPage(3); WINS.tabIn = true; const d = new DataTransfer(); d.items.add(new File(['x'], 'x.pdf')); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, cancelable: true })); }); check(/Drop to add this tab to this window/.test(await A.innerText('#drop-hint')), 'a tab over another window: it says so');
  if (process.env.SHOTS) for (const t of ['light', 'dark']) { await A.evaluate((x) => document.querySelector(`#set-theme [data-theme=${x}]`).click(), t); await sl(200); await A.screenshot({ path: `${process.env.SHOTS}/drop_${t}.png` }); }
  await A.evaluate(() => { WINS.tabIn = false; window.dispatchEvent(new DragEvent('dragleave')); }); check(!(await A.isVisible('#drop-hint')), 'and is gone after'); await A.evaluate(() => { letgo = 'desktop'; });
  // the only tab: the window itself
  await until(A, () => !WINS.moving && S.list.length === 1); await pull(A, 'Six'); await A.mouse.up(); await sl(600); check(await A.evaluate(() => asked.some((x) => x[0] === 'place' && x[1].x === 5)) && !(await wish(A)), 'the only tab: the window itself goes there');
  await A.evaluate(() => { letgo = 'window'; }); await carry(A, C, 'Six'); check(await until(A, () => asked.some((x) => x[0] === 'close')), 'the only tab, to another window: this one closes');
  // right-click
  await C.locator('#tablist .tab').first().click({ button: 'right' }); check(/Move to its own window.*Close.*Close the others/s.test(await C.innerText('#ctx-menu')), 'right-click on a tab', await C.innerText('#ctx-menu')); if (process.env.SHOTS) for (const t of ['light', 'dark']) { await C.evaluate((x) => document.querySelector(`#set-theme [data-theme=${x}]`).click(), t); await sl(200); await C.screenshot({ path: `${process.env.SHOTS}/tabmenu_${t}.png` }); }
  await C.click('#ctx-menu [data-a=own]'); w = await wish(C); check(w && !w.placed, 'Move to its own window'); const D = await open(w.token); await until(D, () => S.list.length === 1 && !WINS.moving); check((await st(D)).items === 2 && (await st(C)).tabs === '*Six.pdf', 'done', JSON.stringify([await st(C), await st(D)]));
  // stamps, signatures and the look: changed in one, there in the other, and nothing put back
  await C.evaluate(() => { S.stamps.push({ id: 'x1', main: 'FROM C' }); saveStamps(); S.sigs.items.push({ id: 'g1', name: 'Sig C', strokes: [[[0, 0], [1, 1]]], aspect: 2 }); saveSigs(); }); await until(D, () => S.stamps.some((s) => s.id === 'x1') && !!sigById('g1'));
  await D.evaluate(() => { S.stamps.push({ id: 'x2', main: 'FROM D' }); saveStamps(); S.sigs.items.push({ id: 'g2', name: 'Sig D', strokes: [[[0, 0], [1, 1]]], aspect: 2 }); saveSigs(); }); await sl(300);
  check(await C.evaluate(() => ['x1', 'x2'].every((i) => S.stamps.some((s) => s.id === i)) && !!sigById('g1') && !!sigById('g2') && JSON.parse(localStorage.getItem(STAMPS_KEY)).filter((s) => /^x/.test(s.id)).length === 2), 'a stamp and a signature made in each: both windows have both');
  await D.evaluate(() => document.querySelector('#set-theme [data-theme=dark]').click()); check(await until(C, () => document.documentElement.classList.contains('dark')), 'Dark in one: dark in both');
  await sl(3000); await D.evaluate(() => { document.querySelector('#b-settings').click(); }); await sl(300); check(await D.isVisible('#set-taskbar-off'), 'Windows shows no recent files: Settings says so'); if (process.env.SHOTS) await D.screenshot({ path: `${process.env.SHOTS}/tboff.png` });
  check(!errs.length, 'no page errors', errs.join(' ; ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(' FAIL ', e.stack.slice(0, 600)); process.exit(1); });

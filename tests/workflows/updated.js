// A new version while files are open: Save and restart saves every one of them and really restarts; so does Restart without
// saving; Cancel stays. With the real service worker, and a second version of pdFU that appears on the server.
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const SITE = process.env.QP_SITE || path.join(__dirname, '..', '..', 'site'), FX = path.join(__dirname, 'fixtures', 'five.pdf'); let build = 1;
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
const types = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json', json: 'application/json' };
const srv = http.createServer((q, r) => { const n = q.url.split('?')[0].replace(/\/$/, '/index.html'), f = path.join(SITE, n); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (n === '/sw.js') b = b + `\n// build ${build}`; r.writeHead(200, { 'Content-Type': types[n.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(b); });
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const URL = `http://127.0.0.1:${srv.address().port}/`, b = await chromium.launch(), errs = [];
  const run = async (name, { files = 1, edit = [0], press = '#msg-ok', typing = false, twice = false, ask = false }) => {
    const c = await b.newContext({ viewport: { width: 1300, height: 800 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    // GitHub's small test browser dies when a file handle is kept in a database (recent files, recovery copies); here it is refused instead
    await p.addInitScript(() => { const put = IDBObjectStore.prototype.put, holds = (v) => v instanceof FileSystemHandle || (v && typeof v === 'object' && !(v instanceof Blob) && !ArrayBuffer.isView(v) && Object.values(v).some(holds)); IDBObjectStore.prototype.put = function (v, ...k) { if (holds(v)) throw new DOMException('not in this test', 'DataCloneError'); return put.call(this, v, ...k); }; });
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF && navigator.serviceWorker.controller, null, { timeout: 20000 });
    const pdf = fs.readFileSync(FX).toString('base64');
    await p.evaluate(async ([b64, n]) => { const d = await navigator.storage.getDirectory(), l = []; for (let i = 0; i < n; i++) { const h = await d.getFileHandle(`f${i}.pdf`, { create: true }), w = await h.createWritable(); await w.write(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))); await w.close(); l.push(h); } window.hs = l; LAUNCH.wait.push(...l); takeLaunched(); }, [pdf, files]);
    await p.waitForFunction((n) => QuickPDF.S.list.length === n && QuickPDF.S.pages.length === 5, files); await p.waitForTimeout(300);
    const before = await p.evaluate(async () => Promise.all(hs.map(async (h) => (await h.getFile()).size)));
    for (const i of edit) { if (files > 1) { await p.evaluate((i) => openEntry(i), i); await p.waitForTimeout(300); } await p.evaluate(() => { snapshot(); QuickPDF.S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 80, y: 80, w: 60, h: 40, color: '#e53935', width: 2 }); changed(); }); }
    if (typing) { await p.evaluate(() => QuickPDF.setTool('text')); const r = await p.locator('.page').first().boundingBox(); await p.mouse.click(r.x + 200, r.y + 150); await p.keyboard.type('still typing'); }
    if (ask) await p.evaluate((how) => { localStorage.setItem('quickpdf.foldersNever.v1', 'true'); S.folderTipShown = true; let ok = false, n = 0; for (const h of hs) { h.queryPermission = async () => (ok ? 'granted' : 'prompt'); h.requestPermission = async () => { if (!navigator.userActivation.isActive) throw new DOMException('User activation is required to request permissions.', 'SecurityError'); n++; if (n === 1 && how === 'late') throw new DOMException('User activation is required to request permissions.', 'SecurityError'); if (n === 1 && how === 'no') return 'denied'; ok = true; return 'granted'; }; } }, ask);
    const next = async () => { build++; await p.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update(); }); await p.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting, null, { timeout: 20000 }); await p.waitForTimeout(400); };
    await next(); if (twice) await next();
    await p.waitForSelector('#update.on'); await p.evaluate(() => { window.same = true; }); await p.click('#update-go'); await p.waitForSelector('#dlg-msg[open]'); await p.click(press); const more = { late: 'One more click to save', no: 'Not saved yet' }[ask]; if (more) { const seen = await p.waitForFunction((t) => document.querySelector('#dlg-msg[open] #msg-title')?.textContent === t, more, { timeout: 8000 }).then(() => true, () => false); check(seen, `${name}: says so`); await p.click('#msg-ok'); }
    const again = await p.waitForFunction(() => !window.same && window.QuickPDF, null, { timeout: 12000 }).then(() => true, () => false);
    const now = await p.evaluate(async () => { const d = await navigator.storage.getDirectory(), l = []; for await (const h of d.values()) if (/^f\d/.test(h.name)) l.push([h.name, (await h.getFile()).size]); return l.sort().map((x) => x[1]); });
    const say = again ? '' : await p.evaluate(() => [document.querySelector('#status').textContent, document.querySelector('dialog[open]')?.innerText, S.dirty, anyUnsaved()].join(' | ')).catch((e) => e.message);
    check(press === '#msg-cancel' ? !again : again, `${name}: ${press === '#msg-cancel' ? 'stays' : 'restarts'}`, say);
    check(now.every((v, i) => (press === '#msg-ok' && edit.includes(i) ? v !== before[i] : v === before[i])), `${name}: ${press === '#msg-ok' ? 'every changed file is saved' : 'nothing is saved'}`, now + ' / ' + before); await c.close();
  };
  const all = [['one file', {}], ['a text box still open', { typing: true }], ['two of three files', { files: 3, edit: [0, 2] }], ['a second new version meanwhile', { twice: true }], ['Chrome has to ask first', { ask: 'yes' }], ['too long after the click', { ask: 'late' }], ['not allowed at first', { ask: 'no' }], ['Restart without saving', { press: '#msg-other' }], ['Cancel', { press: '#msg-cancel' }]];
  await Promise.all([0, 1, 2].map(async (k) => { for (const [n, o] of all.filter((x, i) => i % 3 === k)) await run(n, o).catch((e) => check(false, n, e.message.slice(0, 300))); }));
  check(!errs.length, 'no page errors', errs.join('; ')); await b.close(); srv.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

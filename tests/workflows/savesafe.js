// Saving: a file someone else saved in the meantime is never replaced without asking, and nothing pressed while a copy is
// being made (Undo above all) can change what goes into it.
const { execFileSync } = require('child_process'), fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  execFileSync('python3', [__dirname + '/keepall.py', 'mixed', OUT + 'ss.pdf']);
  const { b, p } = await require('./profile')({ viewport: { width: 1280, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const bytes = [...fs.readFileSync(OUT + 'ss.pdf')];
  // a real file handle (the browser's own private folder), as Chrome and the Windows app give
  await p.evaluate(async (a) => { window.__h = async (n) => (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }); window.__put = async (n, d) => { const w = await (await __h(n)).createWritable(); await w.write(d); await w.close(); };
    FileSystemFileHandle.prototype.queryPermission = async () => 'granted'; window.__orig = new Uint8Array(a); await __put('a.pdf', __orig); await __put('b.pdf', __orig); await openFiles([{ handle: await __h('a.pdf'), name: 'a.pdf' }]); }, bytes);
  await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(500);
  const mark = (x) => p.evaluate((x) => { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 1, x, y: 300, w: 90, h: 50, color: '#e53935', width: 2 }); changed(); }, x);
  const size = (n) => p.evaluate(async (n) => (await (await __h(n)).getFile()).size, n), idle = () => p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on') && !document.querySelector('dialog[open]'));
  const asked = async () => { await p.evaluate(() => { window.__s = save(); }); await Promise.race([p.waitForSelector('#dlg-msg[open]', { timeout: 6000 }), p.evaluate(() => window.__s)]).catch(() => {}); return p.evaluate(() => (document.querySelector('#dlg-msg').open ? document.querySelector('#msg-title').textContent : '')); };
  await mark(60); let q = await asked(); check(!q && !(await p.evaluate(() => S.dirty)), 'an ordinary save asks nothing', q);
  await mark(160); q = await asked(); check(!q, 'nor does the next one (its own save is not someone else)', q);
  await mark(260); await p.evaluate(async () => { const d = await (await (await __h('a.pdf')).getFile()).arrayBuffer(); await new Promise((r) => setTimeout(r, 30)); await __put('a.pdf', d); });
  q = await asked(); check(!q, 'a new time but the same contents (a synced folder): nothing to ask', q);
  await mark(360); await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 30)); const d = new Uint8Array(__orig.length + 9).fill(32); d.set(__orig); await __put('a.pdf', d); }); const theirs = await size('a.pdf');
  q = await asked(); check(q === 'This file has changed', 'saved by someone else: asks', q); await p.screenshot({ path: OUT + 'savesafe.png' });
  await p.click('#msg-cancel'); await idle(); check(await size('a.pdf') === theirs && await p.evaluate(() => S.dirty), 'Cancel: their file is untouched, yours is still unsaved');
  await p.evaluate(async () => { window.showSaveFilePicker = async () => __h('mine.pdf'); }); q = await asked(); await p.click('#msg-ok'); await idle(); await p.waitForFunction(() => !S.dirty);
  check(await size('a.pdf') === theirs && await size('mine.pdf') > 1000 && await p.evaluate(() => S.fileName) === 'mine.pdf', 'Save a copy: both are there');
  await mark(60); q = await asked(); check(!q, 'and the copy saves as usual', q);
  // another tab in between, then back: still knows
  await mark(100); await p.evaluate(async () => addEntries([{ handle: await __h('b.pdf'), name: 'b.pdf' }])); await p.waitForFunction(() => S.fileName === 'b.pdf'); await p.evaluate(async () => { await __put('mine.pdf', __orig); await openEntry(0); }); await p.waitForFunction(() => S.fileName === 'mine.pdf' && S.dirty);
  q = await asked(); check(q === 'This file has changed', 'after a visit to another tab: asks', q); await p.click('#msg-other'); await idle(); await p.waitForFunction(() => !S.dirty); check(await size('mine.pdf') !== bytes.length, 'Replace it: yours is saved');
  await mark(130); await p.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('mine.pdf')); q = await asked(); check(!q && !(await p.evaluate(() => S.dirty)), 'the file is gone: saved again, nothing to lose', q);

  // Save as that fails: the Save window has already put an empty file there
  const there = (n) => p.evaluate(async (n) => { try { return (await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()).size; } catch (e) { return -1; } }, n);
  const failAs = async (n) => { await p.evaluate((n) => { window.showSaveFilePicker = async () => __h(n); window.__cw = FileSystemFileHandle.prototype.createWritable; FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('full', 'QuotaExceededError'); }; window.__s = saveAs(); }, n);
    await p.waitForSelector('#dlg-msg[open]'); const t = await p.evaluate(() => { FileSystemFileHandle.prototype.createWritable = __cw; return document.querySelector('#dlg-msg').textContent; }); await p.click('#msg-ok'); await p.evaluate(() => __s); return t; };
  await mark(140); let said = await failAs('new.pdf');
  check(await there('new.pdf') === -1 && /Nothing was saved to new\.pdf/.test(said) && await p.evaluate(() => S.dirty), 'Save as fails: no empty file is left behind, the work is still unsaved', said.slice(0, 160));
  await p.evaluate(() => __put('full.pdf', __orig)); await failAs('full.pdf'); check(await there('full.pdf') === bytes.length, 'a file that has something in it stays');
  await p.evaluate(() => __put('b.pdf', new Uint8Array(0))); await failAs('b.pdf'); check(await there('b.pdf') === 0, 'nor is a file taken away that is open in a tab'); await p.evaluate(() => __put('b.pdf', __orig));
  await p.evaluate(async () => { window.showSaveFilePicker = async () => __h('z.zip'); FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('no', 'UnknownError'); }; await saveBlob(new Blob(['x']), 'z.zip', 'Zip', 'application/zip', '.zip'); FileSystemFileHandle.prototype.createWritable = __cw; });
  check(await there('z.zip') === -1, 'an export that goes to Downloads instead leaves none either');

  // keys while a redacted copy is being made
  await p.evaluate(async () => { S.dirty = false; await openEntry(1); }); await p.waitForFunction(() => S.fileName === 'b.pdf' && S.pages.length === 3 && S.pages[0].base); await p.waitForTimeout(400);
  await p.evaluate(() => { for (const page of [0, 1, 2]) { snapshot(); S.items.push({ id: S.nextId++, page, kind: 'redact', color: '#000000', x: 60, y: 70, w: 250, h: 40, width: 2 }); } changed(); window.__p = buildPdf({ redacted: true }).then((u) => { busy(false); window.__u = [...u]; }); });
  await p.waitForFunction(() => document.querySelector('#busy').classList.contains('on')); for (let k = 0; k < 4; k++) await p.keyboard.press('Control+z'); await p.keyboard.press('Delete');
  const left = await p.evaluate(async () => { const n = S.items.length, on = document.querySelector('#busy').classList.contains('on'); await __p; return [n, on]; }); check(left[1] && left[0] === 3, 'Undo waits while the redacted copy is made', left.join());
  // even if something does change it meanwhile, the copy is of the moment it was asked for
  await p.evaluate(async () => { const w = buildPdf({ redacted: true }); S.items = []; const u = await w; busy(false); window.__u = [...u]; }); fs.writeFileSync(OUT + 'ss_red.pdf', Buffer.from(await p.evaluate(() => __u)));
  const dark = execFileSync('python3', ['-c', `import fitz\nd=fitz.open('${OUT}ss_red.pdf')\nprint(','.join(str(d[i].get_pixmap(colorspace=fitz.csGRAY).pixel(150,90)[0]) for i in range(3)))`]).toString().trim(); check(dark === '0,0,0', 'and the copy has every box, whatever happens meanwhile', dark);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

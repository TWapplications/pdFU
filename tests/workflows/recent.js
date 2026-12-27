// Recent files on the start screen: files opened with a link to them (Open dialog, Explorer, drag) are listed,
// newest first, without repeats; one click opens one again; × takes one off; Clear empties the list; a file that
// has gone is taken off with a message. (The test's files live in the browser's private storage.)
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { b, p } = await require('./profile')({ viewport: { width: 1280, height: 860 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.dialog = d.message(); d.accept(); });
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const files = { 'Report A.pdf': 'five.pdf', 'Report B.pdf': 'v1.pdf', 'Gone.pdf': 'five.pdf' };
  for (const [name, src] of Object.entries(files)) {
    await p.evaluate(async ([n, data]) => { const root = await navigator.storage.getDirectory(), h = await root.getFileHandle(n, { create: true }), w = await h.createWritable(); await w.write(new Uint8Array(data)); await w.close(); }, [name, [...fs.readFileSync(SP + src)]]);
  }
  const open = (n) => p.evaluate(async (n) => { const h = await (await navigator.storage.getDirectory()).getFileHandle(n); await QuickPDF.openFiles([{ handle: h, name: n }]); }, n);
  const close = () => p.evaluate(async () => { while (QuickPDF.S.list.length) await QuickPDF.closeListFile(0); });
  for (const n of ['Gone.pdf', 'Report B.pdf', 'Report A.pdf', 'Report B.pdf']) { await open(n); await p.waitForTimeout(500); await close(); await p.waitForTimeout(300); }
  await p.waitForTimeout(500);
  const rows = () => p.$$eval('#recent .rc-name', (r) => r.map((x) => x.textContent).join(' | '));
  check(await rows() === 'Report B | Report A | Gone', 'listed newest first, no repeats', await rows());
  await p.screenshot({ path: process.env.QP_SHOT || '/dev/null' }).catch(() => {});
  // a picture you opened is listed too, saved as a PDF or not, and opens again from there
  await p.evaluate(async () => { const c = new OffscreenCanvas(60, 40), x = c.getContext('2d'); x.fillStyle = '#38c'; x.fillRect(0, 0, 60, 40); const h = await (await navigator.storage.getDirectory()).getFileHandle('Photo.png', { create: true }), w = await h.createWritable(); await w.write(await c.convertToBlob()); await w.close(); });
  await open('Photo.png'); await p.waitForTimeout(500); const made = await p.evaluate(() => S.fileName); await close(); await p.waitForTimeout(400); check(await rows() === 'Photo.png | Report B | Report A | Gone' && made === 'Photo.pdf', 'a picture is listed too, with its own name', await rows());
  await p.locator('#recent .rc-row', { hasText: 'Photo.png' }).click(); await p.waitForTimeout(700); check(await p.evaluate(() => S.fileName) === 'Photo.pdf', 'and opens again from the list'); await close(); await p.waitForTimeout(300); await p.locator('#recent .rc-row', { hasText: 'Photo.png' }).locator('.rc-x').click({ force: true }); await p.waitForTimeout(300); check(await rows() === 'Report B | Report A | Gone', 'and can be taken off', await rows());
  // a very long name ends in … and leaves the card as wide as it was
  const wide = () => p.evaluate(() => { const c = document.querySelector('#empty .card').getBoundingClientRect(), r = document.querySelector('#recent').getBoundingClientRect(), n = document.querySelector('#recent .rc-name'); return { card: c.width, inside: r.left >= c.left && r.right <= c.right, cut: n.scrollWidth > n.clientWidth, dots: getComputedStyle(n).textOverflow }; });
  const w0 = await wide(), was = await p.$eval('#recent .rc-name', (e) => { const t = e.textContent; e.textContent = 'sdkljhsdfkjhsdfkjh_'.repeat(8); return t; }), w1 = await wide();
  check(w0.card === w1.card && w1.inside && w1.cut && w1.dots === 'ellipsis', 'a long name ends in … and the card keeps its width', JSON.stringify([w0, w1]));
  if (process.env.QP_LONG) await p.screenshot({ path: process.env.QP_LONG });
  await p.$eval('#recent .rc-name', (e, t) => { e.textContent = t; }, was);
  // Settings → Start screen: how many (1 to 10, a drop-down), and off hides the list
  await p.click('#b-settings'); await p.waitForTimeout(300);
  check(await p.$eval('#set-recent-n', (s) => [...s.options].map((o) => o.value).join(',')) === '1,2,3,4,5,6,7,8,9,10' && await p.isChecked('#set-recent-on') && await p.inputValue('#set-recent-n') === '6',
    'Settings: on, 6, and a drop-down of 1 to 10');
  await p.selectOption('#set-recent-n', '2'); await p.waitForTimeout(300);
  check(await rows() === 'Report B | Report A', 'choosing 2 shows the last 2', await rows());
  await p.uncheck('#set-recent-on'); await p.waitForTimeout(300);
  check(await rows() === '' && await p.isDisabled('#set-recent-n'), 'unticked: no recent files, the number is greyed', await rows());
  await p.check('#set-recent-on'); await p.selectOption('#set-recent-n', '10'); await p.waitForTimeout(300);
  await p.click('#set-close'); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  check(await rows() === 'Report B | Report A | Gone', 'ticked again: back, and the choice is kept after a restart', await rows());
  await p.click('#recent [data-rc="1"]'); await p.waitForTimeout(1200);
  check(await p.evaluate(() => QuickPDF.S.fileName) === 'Report A.pdf', 'one click opens it again');
  await close(); await p.waitForTimeout(500);
  check((await rows()).startsWith('Report A | Report B'), 'and it moves to the top', await rows());
  // a file that has gone
  await p.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('Gone.pdf'));
  await p.click('#recent .rc-row:has-text("Gone")'); await p.waitForTimeout(800);
  check(/isn't where it was/.test(errs.dialog || '') && !(await rows()).includes('Gone'), 'a file that has gone is taken off, with a message', errs.dialog);
  await p.hover('#recent [data-rc="1"]'); await p.click('#recent [data-rcx="1"]'); await p.waitForTimeout(300);
  check(await rows() === 'Report A', '× takes one off', await rows());
  await p.click('#recent .rc-clear'); await p.waitForTimeout(300);
  check(await rows() === '', 'Clear empties the list');
  // Edge forgets it may read a file once the app closes. Files in a quick saving folder: asked for the folder, once; others: per file
  await p.evaluate(async (data) => {
    const root = await navigator.storage.getDirectory(), put = async (d, n) => { const h = await d.getFileHandle(n, { create: true }), w = await h.createWritable(); await w.write(new Uint8Array(data)); await w.close(); return h; };
    const jobs = await root.getDirectoryHandle('Jobs', { create: true }), sub = await jobs.getDirectoryHandle('May', { create: true });
    for (const h of [await put(root, 'Loose.pdf'), await put(sub, 'Two.pdf'), await put(jobs, 'One.pdf')]) await QuickPDF.openFiles([{ handle: h, name: h.name }]);
    await QuickPDF.addFolder(jobs);
  }, [...fs.readFileSync(SP + 'five.pdf')]);
  await p.waitForTimeout(600); await close(); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  await p.evaluate(() => { window.__asked = []; window.__deny = new Set(); const ok = new Set();
    for (const C of [FileSystemFileHandle, FileSystemDirectoryHandle]) {
      const viaFolder = (h) => h.kind === 'file' && h.name !== 'Loose.pdf' && ok.has('Jobs');
      C.prototype.queryPermission = async function () { return ok.has(this.name) || viaFolder(this) ? 'granted' : 'prompt'; };
      C.prototype.requestPermission = async function () { window.__asked.push(this.name); if (window.__deny.has(this.name)) return 'denied'; ok.add(this.name); return 'granted'; }; } });
  const again = async (n) => { await p.click(`#recent .rc-row:has-text("${n}")`); await p.waitForTimeout(1000); const r = await p.evaluate(() => [QuickPDF.S.fileName, window.__asked.splice(0).join()]); await close(); await p.waitForTimeout(400); return r.join(' < '); };
  await p.evaluate(() => { window.__deny.add('Jobs'); window.__deny.add('One.pdf'); });
  let g = await again('One'); check(g === ' < Jobs,One.pdf', 'folder and file both refused: nothing opens', g);
  await p.evaluate(() => window.__deny.delete('One.pdf'));
  g = await again('One'); check(g === 'One.pdf < Jobs,One.pdf', 'folder refused: the file alone can still be allowed', g);
  await p.evaluate(() => window.__deny.clear());
  g = await again('Two'); check(g === 'Two.pdf < Jobs', 'a file in a quick saving folder (or inside one): asks for the folder', g);
  g = await again('Two') + ' ' + await again('One'); check(g === 'Two.pdf <  One.pdf < ', 'then no more questions for that folder', g);
  g = await again('Loose'); check(g === 'Loose.pdf < Loose.pdf', 'a file elsewhere is asked for by itself', g);
  check(await rows() === 'Loose | One | Two', 'and nothing is listed twice', await rows());
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

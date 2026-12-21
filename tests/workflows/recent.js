// Recent files on the start screen: files opened with a link to them (Open dialog, Explorer, drag) are listed,
// newest first, without repeats; one click opens one again; × takes one off; Clear empties the list; a file that
// has gone is taken off with a message. (The test's files live in the browser's private storage.)
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), errs = [];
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
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

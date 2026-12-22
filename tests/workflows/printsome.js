// More → Print some pages…: asks which pages (the one you're on filled in), takes 3 or 1-3, 7, says plainly when
// the pages don't exist, and hands the viewer a print copy of just those pages, in that order.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const c = await b.newContext({ viewport: { width: 1280, height: 820 } });
  await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { get: () => true });
    const make = URL.createObjectURL; window.__blobs = {}; URL.createObjectURL = (o) => { const u = make(o); window.__blobs[u] = o; return u; }; });
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  const answers = [], msgs = [];
  p.on('dialog', async (d) => { msgs.push(d.message()); if (d.type() === 'prompt') { msgs.default = await p.evaluate(() => document.getElementById('msg-input').value); d.accept(answers.shift()); } else d.accept(); });
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  // the stand-in print is on the frame itself: the PDF viewer's page would replace one set on its window
  await p.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME')
    { Object.defineProperty(n, 'contentWindow', { value: { focus() {}, print() { window.__printed = window.__blobs[n.src].arrayBuffer().then((t) => Array.from(new Uint8Array(t))); } } }); n.dispatchEvent(new Event('load')); } }).observe(document.body, { childList: true }));
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0].base); await p.waitForTimeout(500);
  await p.evaluate(() => QuickPDF.goToPage(3)); await p.waitForTimeout(500);
  const pagesOf = async () => { const arr = await p.evaluate(async () => (window.__printed ? await window.__printed : null)); if (!arr) return null;
    await p.evaluate(() => { window.__printed = null; });
    return p.evaluate(async (a) => { const d = await PDFLib.PDFDocument.load(new Uint8Array(a)); return d.getPageCount(); }, arr); };
  // the page you're on
  answers.push(undefined);                                   // Enter: the page filled in
  await p.click('#b-more'); await p.click('#more-menu [data-act="printsome"]'); await p.waitForFunction(() => window.__printed, null, { timeout: 20000 }).catch(() => {});
  check(String(msgs.default) === '4', 'the page you\'re on is filled in', msgs.default);
  check(await pagesOf() === 1, 'prints just that page');
  // a range and a page; then a page that isn't there first
  answers.push('9', '1-3, 5');
  await p.click('#b-more'); await p.click('#more-menu [data-act="printsome"]'); await p.waitForFunction(() => window.__printed, null, { timeout: 20000 }).catch(() => {});
  check(msgs.some((m) => /has 5 pages, so 9 can't be printed/.test(m)), 'a page that isn\'t there: says so, and asks again', msgs.filter((m) => /pages/.test(m)).slice(-1)[0]);
  await p.waitForTimeout(3000); if (process.env.DEBUG) console.log(msgs, answers);
  const n4 = await pagesOf();
  check(n4 === 4, '1-3, 5 prints four pages', n4);
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

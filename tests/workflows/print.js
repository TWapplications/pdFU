// Print turns each sheet to suit its page: a landscape page prints on a landscape sheet and a portrait page on a
// portrait one, in the same print job, on A4 and Letter, without spilling onto extra sheets.
// (The print dialog itself can't be driven; the print copy is caught just before it opens and printed to PDF.)
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = __dirname + '/out/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), c = await b.newContext(), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME') {
    n.contentWindow.print = () => { const d = n.contentDocument;
      for (const im of d.images) { const cv = document.createElement('canvas'); cv.width = im.naturalWidth / 4; cv.height = im.naturalHeight / 4; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); im.src = cv.toDataURL('image/jpeg', 0.6); }
      window.__printed = d.documentElement.outerHTML; }; } }).observe(document.body, { childList: true }));
  await p.setInputFiles('#file-input', SP + 'mixed.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
  await p.click('#b-print'); await p.waitForFunction(() => window.__printed, null, { timeout: 30000 });
  const html = await p.evaluate(() => window.__printed);
  const kinds = (html.match(/class="p (wide|tall)"/g) || []).map((s) => s.slice(9, -1)).join(',');
  check(kinds === 'wide,wide,tall', 'pages are marked landscape, landscape, portrait', kinds);
  for (const fmt of ['A4', 'Letter']) {
    const q = await c.newPage(); await q.setContent(html); await q.waitForTimeout(300);
    await q.pdf({ path: OUT + 'print_' + fmt + '.pdf', preferCSSPageSize: true, format: fmt });
    const boxes = (fs.readFileSync(OUT + 'print_' + fmt + '.pdf', 'latin1').match(/\/MediaBox \[[^\]]*\]/g) || []).map((m) => { const n = m.match(/[\d.]+/g).map(Number); return n[2] > n[3] ? 'L' : 'P'; }).join('');
    check(boxes === 'LLP', `${fmt}: three sheets, landscape, landscape, portrait`, boxes);
    await q.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

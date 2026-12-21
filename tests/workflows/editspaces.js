// Edit text keeps runs of spaces: PDFs store "Name:   Taylor" as "Name:" and "Taylor" with one wide gap, which
// Edit text used to turn into a single space, pulling the value to the left.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'spaces.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  const edit = async (word) => {
    const pos = await p.evaluate(async (w) => { const pg = QuickPDF.S.pages[0]; const tc = await pg.proxy.getTextContent(); const it = tc.items.find((i) => i.str.includes(w));
      const m = QuickPDF.S.pdfjs.Util.transform(pg.transform, it.transform); const r = pg.el.getBoundingClientRect(), z = r.width / pg.w;
      return [r.left + (m[4] + it.width / 2) * z, r.top + (m[5] - Math.abs(m[3]) * 0.35) * z]; }, word);
    await p.evaluate(() => QuickPDF.setTool('edittext')); await p.mouse.click(...pos); await p.waitForTimeout(500);
    const ed = await p.evaluate(() => document.querySelector('.editor')?.textContent ?? null);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    return ed;
  };
  check(await edit('Taylor') === 'Name:   Taylor', 'three spaces stay three', await p.evaluate(() => JSON.stringify(QuickPDF.S.items.at(-1)?.text)));
  check(await edit('0100') === 'Phone: 555 0100', 'single spaces stay single');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

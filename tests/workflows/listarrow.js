// A drop-down list shows a small arrow while a form is filled in, so people see it is a list; it is on screen only: never in the saved or printed PDF
const { chromium } = require('playwright'); const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], p = await b.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 }); p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base);
  await p.evaluate(async () => {
    await enterFormMode(); const f = (o) => S.items.push({ id: S.nextId++, page: 0, kind: 'field', w: 130, h: 18, x: 100, fontSize: 0, font: 'Helv', border: true, ...o });
    f({ ftype: 'dropdown', name: 'Empty', y: 200, options: ['One', 'Two'] }); f({ ftype: 'dropdown', name: 'Chosen', y: 240, options: ['One', 'Two'], value: 'Two' }); f({ ftype: 'text', name: 'Typed', y: 280 }); changed(); await applyFormMode();
  });
  await p.waitForFunction(() => document.querySelectorAll('.qp-field').length === 3, null, { timeout: 15000 }); await p.waitForTimeout(600);
  const arrows = () => p.$$eval('.qp-field', (l) => l.map((e) => (/url\(/.test(getComputedStyle(e).backgroundImage) ? 'v' : '-')).join(''));
  check(await arrows() === 'vv-', 'an arrow on the lists, none on the text box', await arrows());
  await p.hover('.f-combobox'); check(await arrows() === 'vv-', 'also with the mouse on it');
  if (process.env.QP_SHOTS) for (const t of ['light', 'dark']) { await p.evaluate((t) => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, t); const r = await p.locator('.f-combobox').first().boundingBox(); await p.screenshot({ path: `${process.env.QP_SHOTS}/listarrow-${t}.png`, clip: { x: r.x - 60, y: r.y - 40, width: 420, height: 200 } }); }
  fs.writeFileSync(OUT + 'listarrow.pdf', Buffer.from(await p.evaluate(async () => [...await QuickPDF.buildPdf()])));
  const [X, Y, W, H] = [100, 200, 130, 18].map((v) => v * 2), im = execFileSync('pdftoppm', ['-r', 144, '-f', 1, '-l', 1, '-x', X + W - 44, '-y', Y + 6, '-W', 36, '-H', H - 12, '-gray', OUT + 'listarrow.pdf']); const px = im.subarray(im.length - 36 * (H - 12));
  check(px.every((v) => v > 200), 'no arrow in the saved PDF', Math.min(...px));
  check(!errs.length, 'no page errors', errs.join(' | ')); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.message.slice(0, 600)); process.exit(1); });

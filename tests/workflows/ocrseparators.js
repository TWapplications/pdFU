// OCR keeps real separators ("LOT | HEAT", "+0.002 / -0.000", "PASS / FAIL", "12/21/2026") but no dust or table
// borders, and a word is never doubled when the two readings split it differently ("Cr Cr0.98").
// The fixture is a 220 dpi scan of a material test report with a boxed table whose borders are short.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'ocr_separators.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(800);
  await p.click('#b-ocr'); await p.waitForTimeout(500); await p.check('#dlg-ocr input[value="all"]').catch(() => {}); await p.click('#ocr-ok');
  await p.waitForFunction(() => !document.querySelector('#dlg-ocr').open, null, { timeout: 240000 }); await p.waitForTimeout(1200);
  const lines = (await p.evaluate(async () => (await QuickPDF.S.pages[0].proxy.getTextContent()).items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join(''))).split('\n').map((s) => s.trim()).filter(Boolean);
  const all = lines.join('\n'), report = lines.filter((l) => /REPORT/.test(l)), table = lines.slice(-6);
  check(report.length >= 3 && report.every((l) => /REPORT \| LOT 817-AX \| ISO/.test(l)), 'the | between words is kept', report.join(' / '));
  check(/LOT \| ?HEAT|LOT \|HEAT/i.test(all), '"LOT | HEAT" keeps its |');
  check(/\+0\.002 ?\/ ?-0\.000/.test(all), '"+0.002 / -0.000" keeps its /');
  check(/PASS ?\/ ?FAIL/.test(all), '"PASS / FAIL" keeps its /');
  check(/12\/21\/2026/.test(all), 'the date 12/21/2026 is whole');
  check(!/\b(\w{2,}) \1\S/.test(all), 'no word doubled ("Cr Cr0.98")', (all.match(/\b(\w{2,}) \1\S/) || [''])[0]);
  check(table.length === 6 && table.every((l) => !/[|/]/.test(l)), 'no | or / from the borders of the table', table.join(' / '));
  check(/ACCEPTED/.test(all) && /HT-26-0481/.test(all) && /Alloy 4140/.test(all), 'the rest still reads');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

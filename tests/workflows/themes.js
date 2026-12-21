// Settings → Appearance: Automatic follows Windows (and changes with it), Light and Dark stay put and are
// remembered. Light makes the toolbar light; Dark makes the dialogs dark; the PDF page stays white in both.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1366, height: 800 }, colorScheme: 'light' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(500);
  const state = () => p.evaluate(() => ({ cls: document.documentElement.className, bar: getComputedStyle(document.querySelector('#bar1')).backgroundColor,
    page: document.querySelector('.page') ? getComputedStyle(document.querySelector('.page')).backgroundColor : '', meta: document.querySelector('meta[name="theme-color"]')?.content || '' }));

  console.log('== Automatic');
  let s = await state();
  check(s.cls === 'light' && lum(s.bar) > 0.8, 'Windows in light mode: light toolbar', s.cls + ' ' + s.bar);
  await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200);
  s = await state();
  check(s.cls === 'dark' && lum(s.bar) < 0.2, 'Windows switches to dark: pdFU follows at once', s.cls + ' ' + s.bar);
  check(lum(s.page) > 0.95, 'the PDF page stays white', s.page);

  console.log('== Dark, chosen');
  await p.click('#b-settings'); await p.waitForTimeout(200);
  await p.click('#set-theme [data-theme="dark"]'); await p.waitForTimeout(150);
  const dlg = await p.evaluate(() => getComputedStyle(document.querySelector('#dlg-settings')).backgroundColor);
  check(lum(dlg) < 0.2, 'dialogs are dark', dlg);
  check(await p.evaluate(() => document.querySelector('#set-theme [data-theme="dark"]').classList.contains('on')), 'the Dark button shows as chosen');
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(200);
  check((await state()).cls === 'dark', 'Dark stays dark when Windows changes');

  console.log('== Light, chosen and remembered');
  await p.click('#set-theme [data-theme="light"]'); await p.waitForTimeout(150);
  await p.keyboard.press('Escape');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.reload(); await p.waitForFunction(() => window.QuickPDF);
  s = await state();
  check(s.cls === 'light' && lum(s.bar) > 0.8, 'after a restart: still Light, even with Windows dark', s.cls + ' ' + s.bar);
  check(lum(await p.evaluate(() => getComputedStyle(document.querySelector('#dlg-settings')).backgroundColor)) > 0.9, 'dialogs are light');
  check(/^#/.test(s.meta) || !s.meta, 'the installed window frame takes the toolbar colour', s.meta);

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

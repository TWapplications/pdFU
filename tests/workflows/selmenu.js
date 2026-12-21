// The font and line style boxes open pdFU's own list (not the browser's): pick with the mouse while typing in a
// text box (the box keeps the focus and gets the font), keyboard (Enter opens, a letter jumps, Enter picks, Esc
// closes), and the line style list.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base);
  const open = () => p.evaluate(() => document.querySelector('#sel-menu').classList.contains('open'));
  await p.evaluate(() => QuickPDF.setTool('text')); const r = await p.locator('.page').first().boundingBox();
  await p.mouse.click(r.x + 300, r.y + 60); await p.keyboard.type('Hello');
  await p.click('#i-font'); await p.waitForTimeout(200);
  check(await open(), 'clicking the font box opens pdFU\'s list');
  check(await p.evaluate(() => getComputedStyle(document.querySelector('#sel-menu button[style*="Courier"]')).fontFamily.includes('Courier')), 'each font is shown in itself');
  await p.locator('#sel-menu button', { hasText: 'Courier' }).click(); await p.waitForTimeout(200);
  check(!(await open()), 'picking closes the list');
  check(await p.evaluate(() => document.activeElement?.classList.contains('editor')), 'still typing in the text box');
  await p.keyboard.type(' world'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const it = await p.evaluate(() => { const i = QuickPDF.S.items.at(-1); return [i.text, i.font?.std]; });
  check(it[0] === 'Hello world' && it[1] === 'Courier', 'the box got the font and kept the typing', it.join(' / '));
  await p.focus('#i-font'); await p.keyboard.press('Enter'); await p.waitForTimeout(100);
  check(await open(), 'Enter on the box opens the list');
  await p.keyboard.press('t'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.querySelector('#i-font').value) === 'std:Times', 'a letter jumps to a font, Enter picks it');
  await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  check(!(await open()), 'Esc closes the list');
  await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(200);
  await p.click('#i-dash'); await p.locator('#sel-menu button', { hasText: 'Dotted' }).click(); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.querySelector('#i-dash').value) === 'dot', 'the line style list works too');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

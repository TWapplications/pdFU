// Edit text: the button on the style bar puts a thin box round every piece of text that can be changed; off to begin
// with, remembered, only with Edit text, also on pages scrolled to and round text already changed.
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], ctx = await b.newContext({ viewport: { width: 1300, height: 800 } });
  const open = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); return p; };
  const p = await open(), boxes = (i) => p.evaluate((i) => (QuickPDF.S.pages[i].ann.querySelector('.text-boxes')?.getAttribute('d').match(/M/g) || []).length, i), runs = await p.evaluate(async () => (await pageRuns(QuickPDF.S.pages[0])).length);
  check(!await p.isVisible('#f-boxes'), 'no button with Select'); await p.evaluate(() => QuickPDF.setTool('edittext')); check(await p.isVisible('#f-boxes') && await boxes(0) === 0, 'Edit text has it, off to begin with');
  await p.click('#f-boxes'); await p.waitForTimeout(200); check(runs > 0 && await boxes(0) === runs, 'on: a box round every piece of text', runs + '/' + await boxes(0));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/textboxes.png' });
  await p.evaluate(() => QuickPDF.S.pages[3].el.scrollIntoView()); await p.waitForFunction(() => QuickPDF.S.pages[3].ann.querySelector('.text-boxes'), null, { timeout: 8000 }).catch(() => {}); check(await boxes(3) > 0, 'and on pages scrolled to');
  await p.evaluate(() => QuickPDF.S.pages[0].el.scrollIntoView()); await p.waitForTimeout(300); const r = await p.evaluate(async () => { const pg = QuickPDF.S.pages[0], r = (await pageRuns(pg))[0], b = pg.el.getBoundingClientRect(), z = QuickPDF.S.zoom; return [b.left + (r.x + r.w / 2) * z, b.top + (r.top + r.bottom) / 2 * z]; });
  await p.mouse.click(...r); await p.waitForFunction(() => QuickPDF.S.editor); check(await boxes(0) === runs - 1, 'the piece being edited has only its own'); await p.keyboard.press('End'); await p.keyboard.type(' new'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); check(await p.evaluate(() => QuickPDF.S.items.length) === 1 && await boxes(0) === runs, 'changed: its box is round the new words', await boxes(0));
  await p.evaluate(() => QuickPDF.setTool('select')); check(await boxes(0) === 0, 'gone with another tool');
  const q = await open(); await q.evaluate(() => QuickPDF.setTool('edittext')); await q.waitForTimeout(300); check(await q.evaluate(() => !!document.querySelector('.text-boxes') && document.querySelector('#f-boxes').classList.contains('on')), 'remembered');
  check(!errs.length, 'no errors', errs.join(' | ')); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})();

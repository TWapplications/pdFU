// Ctrl+B / I / U: bold, italic and underline while typing in a text box and for selected text boxes,
// without typing letters or adding bookmarks; Ctrl+B still adds a bookmark when no text box is in play.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(800);
  const item = () => p.evaluate(() => { const i = QuickPDF.S.items.find((x) => x.kind === 'text'); return i && { text: i.text, b: !!i.font?.bold, i: !!i.font?.italic, u: !!i.underline }; });
  const bms = () => p.evaluate(() => JSON.stringify(QuickPDF.S.bm || []).split('"id"').length - 1);
  const on = (k) => p.evaluate((k) => document.getElementById('f-' + k).classList.contains('on'), k);
  const bm0 = await bms();

  console.log('== while typing');
  await p.evaluate(() => QuickPDF.setTool('text'));
  const r = await p.locator('.page').first().boundingBox();
  await p.mouse.click(r.x + 120, r.y + 120);
  await p.keyboard.type('Hello');
  await p.keyboard.press('Control+b'); await p.waitForTimeout(150);
  check(await on('bold'), 'Ctrl+B lights up B');
  await p.keyboard.press('Control+i'); await p.keyboard.press('Control+u'); await p.waitForTimeout(150);
  check(await on('italic') && await on('underline'), 'Ctrl+I and Ctrl+U light up I and U');
  check(await p.evaluate(() => document.activeElement === QuickPDF.S.editor?.ta), 'the text box keeps focus');
  await p.keyboard.type(' there'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  let it = await item();
  check(it && it.text === 'Hello there', 'no letters were typed by the shortcuts', it && it.text);
  check(it && it.b && it.i && it.u, 'the text is bold, italic and underlined', JSON.stringify(it));
  check(await bms() === bm0, 'Ctrl+B while typing adds no bookmark');

  console.log('== a selected text box');
  await p.evaluate(() => { QuickPDF.setTool('select'); const i = QuickPDF.S.items.find((x) => x.kind === 'text'); QuickPDF.S.selected = new Set([i.id]); });
  await p.locator('#viewer').focus();
  await p.keyboard.press('Control+b'); await p.keyboard.press('Control+u'); await p.waitForTimeout(300);
  it = await item();
  check(it && !it.b && it.i && !it.u, 'Ctrl+B / Ctrl+U turn bold and underline off again', JSON.stringify(it));
  check(await bms() === bm0, 'no bookmark while a text box is selected');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  it = await item();
  check(it && it.u, 'Undo brings the underline back', JSON.stringify(it));

  console.log('== nothing selected');
  await p.evaluate(() => { QuickPDF.S.selected.clear(); });
  await p.keyboard.press('Control+b'); await p.waitForTimeout(300);
  check(await bms() === bm0 + 1, 'Ctrl+B adds a bookmark when no text box is in play');

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

// Every drop-down menu by keyboard: Esc closes it and nothing else, arrows move (columns and rows too), Enter picks.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1500, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(400);
  const isOpen = (m) => p.evaluate((m) => document.querySelector(m).classList.contains('open'), m), at = (m) => p.evaluate((m) => QuickPDF.menuItems(m).indexOf(document.activeElement), m), count = (m) => p.evaluate((m) => QuickPDF.menuItems(m).length, m);
  for (const [m, btn] of [['#more-menu', '#b-more'], ['#shapes-menu', '#b-shapes'], ['#hl-menu', '#b-hl'], ['#view-menu', '#b-view'], ['#hide-menu', '#b-hide'], ['#sig-menu', '#b-sign'], ['#stamp-menu', '#b-stamp'], ['#zoom-menu', '#zoom-label']]) {
    await p.click(btn); const n = await count(m);
    await p.keyboard.press('ArrowDown'); const first = await at(m);
    const seen = new Set([first]); for (let i = 0; i < n * 2; i++) { await p.keyboard.press('ArrowDown'); seen.add(await at(m)); }
    for (let i = 0; i < n + 2; i++) { await p.keyboard.press('Tab'); if ((await at(m)) < 0) break; seen.add(await at(m)); }
    await p.keyboard.press('End'); const end = await at(m); if (m === '#zoom-menu') await p.keyboard.press('ArrowUp');   // (Home in the "Other size" box is the box's own)
    await p.keyboard.press('Home'); const home = await at(m);
    // (the stamp menu ends with a date: arrows leave it alone, Tab reaches it)
    check(first === 0 && home === 0 && end === n - (m === '#stamp-menu' ? 2 : 1) && !seen.has(-1), `${m}: arrows, Home and End`, `${n} items, ${seen.size} reached`);
    check(seen.size === n, `${m}: every item can be reached`);
    const tool = await p.evaluate(() => QuickPDF.S.tool);
    await p.keyboard.press('Escape'); check(!(await isOpen(m)) && tool === (await p.evaluate(() => QuickPDF.S.tool)), `${m}: Esc closes it and nothing else`);
    await p.keyboard.press('v');
  }
  // Up from nothing goes to the last one; the arrows go around the ends
  await p.click('#b-more'); await p.keyboard.press('ArrowUp'); check((await at('#more-menu')) === (await count('#more-menu')) - 1, 'Up first: the last one'); await p.keyboard.press('ArrowDown'); check(await p.evaluate(() => document.activeElement.dataset.act) === 'word', 'Down past the end: the top of the same column', await p.evaluate(() => document.activeElement.dataset.act + '')); await p.keyboard.press('Home'); if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/menu.png' });
  await p.keyboard.press('Enter'); await p.waitForSelector('#dlg-hf[open], dialog[open]'); check(!(await isOpen('#more-menu')), 'Enter picks: Header & footer opens, the menu closes'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // Space picks too, and isn't the favourite-signature key while a menu is open
  await p.click('#b-shapes'); await p.keyboard.press('ArrowDown'); await p.keyboard.press(' '); check(!(await isOpen('#shapes-menu')) && !['select', 'signature'].includes(await p.evaluate(() => QuickPDF.S.tool)), 'Space picks a shape', await p.evaluate(() => QuickPDF.S.tool)); await p.keyboard.press('Escape');
  // the stamp sizes redraw the menu: the place is kept
  await p.click('#b-stamp'); await p.focus('#stamp-menu [data-h]'); await p.keyboard.press('ArrowRight'); const i = await at('#stamp-menu'); await p.keyboard.press('Enter'); check((await isOpen('#stamp-menu')) && (await at('#stamp-menu')) === i, 'a stamp size keeps the menu open and the place in it'); await p.keyboard.press('Escape');
  // right-click menu, and Pages: Esc closes the small menu, not the Pages view
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 'r', kind: 'rect', page: 0, x: 60, y: 60, w: 120, h: 80, color: '#d32f2f', width: 3 }); QuickPDF.changed(); QuickPDF.goToPage(0); }); await p.waitForTimeout(200);
  await p.evaluate(() => QuickPDF.setTool('select'));
  const xy = await p.evaluate(() => { const r = document.querySelector('.page svg').getBoundingClientRect(), z = r.width / QuickPDF.S.pages[0].w; return [r.left + 61 * z, r.top + 100 * z]; });
  await p.mouse.click(xy[0], xy[1], { button: 'right' });
  if (await isOpen('#ctx-menu')) { await p.keyboard.press('ArrowDown'); check((await at('#ctx-menu')) === 0, 'right-click menu: arrows'); await p.keyboard.press('Escape'); check(!(await isOpen('#ctx-menu')) && (await p.evaluate(() => QuickPDF.S.selected.size)) === 1, 'Esc closes it, the item stays selected'); } else check(false, 'right-click menu opens');
  await p.click('#b-pages'); await p.waitForSelector('.org-ins', { state: 'attached' }); await p.locator('.org-ins').first().click({ force: true }); await p.keyboard.press('ArrowDown'); check((await at('#org-ins-menu')) === 0, 'Pages, + menu: arrows'); await p.keyboard.press('Escape');
  check(!(await isOpen('#org-ins-menu')) && (await p.evaluate(() => document.body.classList.contains('organizing'))), 'Esc closes the + menu, not the Pages view');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

// The Pages side panel: "Edit pages" opens the Pages view; ⋯ (or right-click) on a page turns, duplicates, adds, saves or deletes just that one.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { chromium } = require('playwright'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => S.pages.length === 5 && S.pages[0].base); await p.waitForTimeout(500);
  await p.evaluate(() => { S.items.push({ id: S.nextId++, kind: 'rect', page: 1, x: 100, y: 100, w: 80, h: 50, color: '#e53935', width: 2 }); changed(); });
  const st = () => p.evaluate(() => ({ n: S.pages.length, w: S.pages.map((x) => Math.round(x.w)), on: S.items.map((i) => i.page).join(), org: ORG.on, menu: document.querySelector('#ctx-menu').classList.contains('open') }));
  const idle = async () => { await p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on')); await p.waitForTimeout(350); };
  const pick = async (i, a, how = 'dots') => { const th = p.locator('#thumbs .thumb').nth(i); await th.scrollIntoViewIfNeeded(); if (how === 'dots') { await th.hover(); await th.locator('.th-dots').click(); } else await th.click({ button: 'right' }); await p.click(`#ctx-menu [data-a=${a}]`); await idle(); };
  check(await p.locator('#thumbs .thumb.cur .th-dots').count() === 1, 'the page showing has its ⋯');
  const s0 = await st(); await p.locator('#thumbs .thumb').nth(1).hover(); await p.locator('#thumbs .thumb').nth(1).locator('.th-dots').click(); check((await st()).menu && await p.textContent('#ctx-menu .hd') === 'Page 2', '⋯ opens the menu of that page');
  if (process.env.QP_SHOTS) for (const t of ['light', 'dark']) { await p.evaluate((t) => document.documentElement.classList.toggle('light', t === 'light'), t); await p.screenshot({ path: `${process.env.QP_SHOTS}/pagemenu_${t}.png` }); }
  await p.keyboard.press('Escape'); check(!(await st()).menu, 'Esc closes it');
  await pick(1, 'rr'); let s = await st(); check(s.w[1] === Math.round(await p.evaluate(() => S.pages[1].w)) && s.w[1] !== s0.w[1] && s.w[0] === s0.w[0] && s.on === '1', 'turned: only that page, its markup with it', JSON.stringify(s));
  await p.keyboard.press('Control+z'); await idle(); check((await st()).w[1] === s0.w[1], 'Ctrl+Z turns it back');
  await pick(1, 'dup', 'right'); s = await st(); check(s.n === 6 && s.on === '1,2', 'duplicated, markup too', s.on); await p.keyboard.press('Control+z'); await idle();
  await pick(0, 'blank'); s = await st(); check(s.n === 6 && s.on === '2' && await p.evaluate(() => currentPage()) === 1, 'a blank page after page 1', s.on); await p.keyboard.press('Control+z'); await idle();
  await pick(4, 'del'); s = await st(); check(s.n === 4 && s.on === '1', 'deleted'); await p.keyboard.press('Control+z'); await idle(); check((await st()).n === 5, 'and put back');
  const [dl] = await Promise.all([p.waitForEvent('download'), (async () => { await p.evaluate(() => { delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; }); await pick(1, 'own'); })()]);
  const n = await p.evaluate(async (a) => (await PDFLib.PDFDocument.load(new Uint8Array(a))).getPageCount(), [...require('fs').readFileSync(await dl.path())]); check(n === 1 && /page 2/.test(dl.suggestedFilename()) && !(await st()).org && (await st()).n === 5, 'saved on its own', dl.suggestedFilename());
  await pick(2, 'add'); check(await p.evaluate(() => ORG.on && [...ORG.sel][0] === ORG.list[2].id && document.querySelector('#org-ins-menu').classList.contains('open')), 'Add other pages: the Pages view, that page chosen, its Add menu open');
  await p.click('#org-ins-menu [data-k=blank]'); await p.click('#org-done'); await idle(); check((await st()).n === 6 && await p.evaluate(() => S.items[0].page) === 1, 'and it goes after that page');
  await p.click('#th-edit'); check((await st()).org, 'Edit pages opens the Pages view'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.click('#side-tabs [data-side=notes]'); check(await p.isHidden('#th-edit'), 'not on the other panels');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

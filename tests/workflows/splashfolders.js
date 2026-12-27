// Settings → Quick saving folders → "Show them on the start screen": off by default (the start screen shows no
// folders); on, it shows the folders ticked below it; unticking one hides it.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { b, p } = await require('./profile')({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.evaluate(async () => { const root = await navigator.storage.getDirectory(); for (const n of ['Job files', 'Reports']) await QuickPDF.addFolder(await root.getDirectoryHandle(n, { create: true })); });
  await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  const shown = () => p.$$eval('#recent [data-rcf]', (r) => r.map((x) => x.textContent.replace('📁', '').trim()).join(', '));
  check(await shown() === '', 'off by default: no folders on the start screen', await shown());
  await p.click('#b-settings'); await p.waitForTimeout(400);
  check(await p.isDisabled('#set-splash [data-splash="Reports"]'), 'the folder tick boxes wait for the main one');
  await p.check('#set-splash-on'); await p.waitForTimeout(300);
  await p.screenshot({ path: process.env.QP_SHOT || '/dev/null' }).catch(() => {});
  await p.uncheck('#set-splash [data-splash="Job files"]'); await p.waitForTimeout(300);
  await p.click('#set-close'); await p.waitForTimeout(300);
  check(await shown() === 'Reports', 'on: the ticked folders show, unticked ones don\'t', await shown());
  await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  check(await shown() === 'Reports', 'remembered after a restart', await shown());
  // order, nicknames, and no more than three rows
  await p.evaluate(async () => { const root = await navigator.storage.getDirectory(); for (const n of ['Global2', 'Quotes']) await QuickPDF.addFolder(await root.getDirectoryHandle(n, { create: true })); }); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(600);
  const gear = async (a) => { await p.waitForTimeout(450); await p.click('#recent [data-rcgear]'); if (await p.isVisible('#ctx-menu')) await p.click(`#ctx-menu [data-a=${a}]`); };
  await gear('edit'); await p.waitForTimeout(400); await p.locator('#set-splash .sf-row', { hasText: 'Global2' }).locator('.sf-nick').click(); await p.keyboard.type('MTR'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check(/MTR\s+Global2/.test(await p.innerText('#set-splash')), 'Edit opens Settings; a nickname shows with the real name'); await p.locator('#set-splash .sf-row', { hasText: 'Quotes' }).locator('.sf-nick').click(); await p.keyboard.type('zzz'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); check(await p.isVisible('#dlg-settings') && !/zzz/.test(await p.innerText('#set-splash')), 'Esc keeps the old name, and Settings open');
  await p.click('#set-close'); check(await shown() === 'Reports, MTR, Quotes', 'the start screen shows the nickname', await shown());
  const chip = (t) => p.locator('#recent .rc-folder', { hasText: t }); await chip('Quotes').dragTo(chip('Reports'), { targetPosition: { x: 5, y: 10 } }); await p.waitForTimeout(400); check(await shown() === 'Quotes, Reports, MTR', 'dragged to the front', await shown());
  await chip('MTR').focus(); await p.keyboard.press('Alt+ArrowLeft'); await p.waitForTimeout(300); check(await shown() === 'Quotes, MTR, Reports' && await p.evaluate(() => document.activeElement.textContent) === 'MTR', 'Alt and an arrow key too', await shown());
  await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800); check(await shown() === 'Quotes, MTR, Reports', 'order and nickname stay after a restart', await shown());
  check(await p.evaluate(async () => (await QuickPDF.loadFolders()).map((h) => h.name).join()) === 'Job files,Quotes,Global2,Reports', 'the one that is not shown keeps its place; the folders keep their names');
  // Reorder: says so, a click opens nothing, and a folder dragged down gets a row of its own; back up, and it is gone
  { const grid = () => p.evaluate(() => [...document.querySelectorAll('.rc-frow:not(.rc-newrow)')].map((r) => [...r.querySelectorAll('[data-rcf]')].map((x) => x.textContent.trim()).join('+')).join(' / ')), shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); }; await p.click('#recent [data-rcgear]'); await p.waitForTimeout(500); await shot('gear'); await p.keyboard.press('Escape'); check(!(await p.isVisible('#ctx-menu')), 'Esc closes the gear menu'); await gear('reorder'); await p.waitForTimeout(200); await shot('ro');
    check(await p.isVisible('.rc-newrow') && await p.innerText('[data-rcmove]') === 'Done', 'Reorder shows where they can go'); await chip('MTR').dragTo(p.locator('.rc-newrow')); await p.waitForTimeout(400); check(await grid() === 'Quotes+Reports / MTR', 'dragged down: a row of its own', await grid());
    await chip('Reports').dragTo(chip('MTR'), { targetPosition: { x: 80, y: 12 } }); await p.waitForTimeout(400); check(await grid() === 'Quotes / MTR+Reports', 'and another beside it', await grid()); await p.click('[data-rcmove]'); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800); check(await grid() === 'Quotes / MTR+Reports' && !(await p.isVisible('.rc-newrow')), 'the rows stay after a restart', await grid()); await shot('ro2');
    { const m = await chip('Reports').boundingBox(), y0 = m.y; await p.mouse.move(m.x + 20, m.y + 12); await p.mouse.down(); await p.mouse.move(m.x + 26, m.y + 14, { steps: 3 }); await p.waitForTimeout(150); check(Math.abs((await chip('Reports').boundingBox()).y - y0) < 1 && await p.isVisible('.rc-newrow'), 'nothing jumps when a drag begins'); await shot('ro3'); await p.mouse.up(); await p.waitForTimeout(200); } await chip('MTR').focus(); await p.keyboard.press('Alt+ArrowUp'); await p.waitForTimeout(200); await chip('Reports').focus(); await p.keyboard.press('Alt+ArrowUp'); await p.waitForTimeout(200); check(await grid() === 'Quotes+MTR+Reports', 'back up: one row again', await grid()); }
  // the same in Settings, by the dots
  { const order = () => p.evaluate(async () => (await QuickPDF.loadFolders()).map((h) => h.name).join()), grip = async (n) => { const r = await p.locator('#set-splash [data-grip]').nth(n).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    await gear('edit'); await p.waitForTimeout(400); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/sf.png' }); const a = await grip(3), z = await grip(0); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(z[0], z[1] - 4, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(300); check(await order() === 'Reports,Job files,Quotes,Global2', 'Settings: dragged to the top', await order());
    await p.locator('#set-splash [data-grip]').first().focus(); for (let i = 0; i < 3; i++) { await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(150); } check(await order() === 'Job files,Quotes,Global2,Reports', 'and back down with Alt and the arrow keys', await order()); await p.click('#set-close'); check(await shown() === 'Quotes, MTR, Reports', 'the start screen follows', await shown()); }
  await p.evaluate(async () => { const root = await navigator.storage.getDirectory(); for (let i = 0; i < 12; i++) await QuickPDF.addFolder(await root.getDirectoryHandle('A folder with quite a long name ' + i, { create: true })); }); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  const rows = () => p.evaluate(() => new Set([...document.querySelectorAll('.rc-folder')].filter((x) => !x.hidden).map((x) => x.offsetTop)).size), more = await p.innerText('.rc-more'); check(await rows() === 3 && /^\+ \d+ more$/.test(more), 'three rows at most', more);
  await p.click('.rc-more'); check(await rows() > 3 && await p.innerText('.rc-more') === 'Show fewer', 'the rest on a click'); await p.click('.rc-more'); check(await rows() === 3, 'and back');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

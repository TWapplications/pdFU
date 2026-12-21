// The installed app's title bar (Window Controls Overlay): Undo / Redo move up beside the window buttons, with the
// file's name; the Edit group leaves the toolbar. In a browser tab (no overlay) they stay in the toolbar.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const wco of [false, true]) {
    console.log(wco ? '== installed app with the title bar overlay' : '== browser tab');
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    if (wco) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'windowControlsOverlay', { value: { visible: true, addEventListener() {}, getTitlebarAreaRect: () => new DOMRect(0, 0, innerWidth - 140, 33) } }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
    const where = await p.evaluate(() => [document.querySelector('#b-undo').closest('#titlebar, .grp.edit').id || 'edit', document.querySelector('#b-redo').closest('#titlebar, .grp.edit').id || 'edit',
      getComputedStyle(document.querySelector('#titlebar')).display, getComputedStyle(document.querySelector('.grp.edit')).display]);
    if (wco) check(where[0] === 'titlebar' && where[1] === 'titlebar' && where[2] === 'flex' && where[3] === 'none', 'Undo / Redo are in the title bar and the Edit group is gone', where.join());
    else check(where[0] === 'edit' && where[1] === 'edit' && where[2] === 'none' && where[3] !== 'none', 'Undo / Redo stay in the toolbar; no title bar strip', where.join());
    await p.evaluate(() => QuickPDF.setTool('rect'));
    const r = await p.locator('.page').first().boundingBox();
    await p.mouse.move(r.x + 50, r.y + 50); await p.mouse.down(); await p.mouse.move(r.x + 150, r.y + 120); await p.mouse.up(); await p.waitForTimeout(200);
    if (wco) check(/^• five\.pdf/.test(await p.textContent('#tb-title')), 'the title bar shows the file name, with • when unsaved');
    await p.click('#b-undo'); await p.waitForTimeout(200);
    check(await p.evaluate(() => QuickPDF.S.items.length) === 0, 'Undo takes the box away');
    await p.click('#b-redo'); await p.waitForTimeout(200);
    check(await p.evaluate(() => QuickPDF.S.items.length) === 1, 'Redo brings it back');
    await ctx.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

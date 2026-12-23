// Corner radius: a small live picture of the box while the number changes, gone 2 seconds after the last change.
const { chromium } = require('playwright'); const path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1440, height: 700 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForSelector('.tab'); await p.waitForTimeout(700);
    const pop = () => p.evaluate(() => { const e = document.querySelector('#rad-pop'), r = e.querySelector('.rp'), q = e.getBoundingClientRect(); return { on: getComputedStyle(e).visibility === 'visible', rx: +(r?.getAttribute('rx') || 0), h: +(r?.getAttribute('height') || 0), w: +(r?.getAttribute('width') || 0), stroke: r?.getAttribute('stroke'), text: e.textContent, inside: q.left >= 0 && q.right <= innerWidth }; });
    await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(150);
    check(!(await pop()).on, `${theme}: nothing until you touch it`);
    await p.click('#i-radius'); const seen = [];
    for (const v of ['5', '15', '30', '80']) { await p.fill('#i-radius', v); await p.waitForTimeout(260); seen.push(await pop()); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/rad_${theme}_${v}.png`, clip: { x: 760, y: 55, width: 680, height: 200 } }); }
    check(seen.every((s) => s.on && s.inside) && seen[0].rx < seen[1].rx && seen[1].rx < seen[2].rx && Math.abs(seen[3].rx - seen[3].h / 2) < 0.1, `${theme}: the picture gets rounder as the number goes up`, JSON.stringify(seen.map((s) => s.rx)));
    check(seen[1].text === 'Radius 15' && seen[3].text === 'As round as this preview size goes', `${theme}: and says so`, seen.map((s) => s.text).join(' / '));
    await p.fill('#i-radius', '12'); await p.waitForTimeout(1300); const mid = await pop(); await p.waitForTimeout(1200);
    check(mid.on && !(await pop()).on, `${theme}: it stays about 2 seconds, then goes`);
    const g = await p.locator('.page').first().boundingBox(); await p.mouse.move(g.x + 80, g.y + 90); await p.mouse.down(); await p.mouse.move(g.x + 380, g.y + 170, { steps: 4 }); await p.mouse.up();
    await p.evaluate(() => QuickPDF.setTool('select')); await p.mouse.click(g.x + 80, g.y + 130); await p.waitForTimeout(200);
    await p.fill('#i-radius', '20'); await p.waitForTimeout(260); const own = await pop();
    check(own.on && Math.abs(own.w / own.h - 300 / 80) < 0.1, `${theme}: a picked box shows its own shape`, `${own.w} x ${own.h}`);
    await p.fill('#i-radius', '60'); await p.waitForTimeout(200); const full = await pop(); check(full.text === 'As round as this box goes', `${theme}: a picked box at its roundest says so`, full.text); await p.fill('#i-radius', '20'); await p.waitForTimeout(150);
    await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    check(await p.evaluate(() => QuickPDF.S.items.at(-1).radius) === 20, `${theme}: and gets the new corners`);
    await p.mouse.click(g.x + 400, g.y + 400); await p.waitForTimeout(300);
    check(!(await pop()).on, `${theme}: a click elsewhere puts it away`);
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

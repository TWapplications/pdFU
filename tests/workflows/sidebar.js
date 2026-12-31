// The style bar pulled all the way to the left or right of the page stands up there; pulled away again it lies down.
const { chromium } = require('playwright'); const path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/', F = path.join(__dirname, 'fixtures', 'ocr_tables.pdf');
const fails = []; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails.push(n); };
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all([[1440, 860, 'light'], [1000, 760, 'dark']].map(async ([w, h, theme]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, locale: 'en-US' }); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); const N = `${w} ${theme}`;
    const start = async () => { await p.goto(URL); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', F); await p.waitForSelector('.page canvas'); await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(300); };
    await start();
    const at = () => p.evaluate(() => { const g = document.querySelector('#g-style'), r = g.getBoundingClientRect(), v = document.querySelector('#viewer'), q = v.getBoundingClientRect(), W = v.clientWidth;
      const kids = [...g.querySelectorAll('button, input, select, .label')].filter((e) => e.offsetWidth).map((e) => [e, e.getBoundingClientRect()]).filter(([e]) => !e.closest('.swfold #sw-wrap'));
      return { side: g.classList.contains('side'), fold: g.classList.contains('swfold'), l: Math.round(r.left - q.left), r: Math.round(q.left + W - r.right), t: Math.round(r.top - q.top), w: Math.round(r.width), h: Math.round(r.height), in: r.left >= q.left && r.right <= q.left + W + 1 && r.top >= q.top && r.bottom <= q.bottom + 1,
        neat: kids.every(([e, a], i) => a.left >= r.left - 1 && a.right <= r.right + 1 && a.top >= r.top && a.bottom <= r.bottom && kids.every(([f, z], j) => j <= i || e.contains(f) || a.right <= z.left + 1 || z.right <= a.left + 1 || a.bottom <= z.top + 1 || z.bottom <= a.top + 1)) }; });
    const grab = async () => { const g = await p.locator('#sty-grip').boundingBox(); await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down(); return [g.x + g.width / 2, g.y + g.height / 2]; };
    const drag = async (x, y) => { await grab(); await p.mouse.move(x, y, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(150); return at(); };
    const flat = await at(), R = await p.evaluate(() => document.querySelector('#viewer').getBoundingClientRect().left + document.querySelector('#viewer').clientWidth);
    const L = await drag(4, 300); check(!flat.side && L.side && L.l < 12 && L.in && L.neat && L.w < 60, `${N}: pulled to the left it stands up there`, JSON.stringify(L));
    for (const t of ['text', 'pen', 'check', 'highlight', 'bubble', 'rect']) { await p.evaluate((t) => QuickPDF.setTool(t), t); await p.waitForTimeout(120); const o = await at(); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sd_${w}_${t}.png`, clip: { x: 0, y: 0, width: 420, height: h } }); check(o.side && o.in && o.neat, `${N}: ${t}: all of it fits`, JSON.stringify(o)); }
    // pop-ups open beside it, over nothing of it
    const beside = (s) => p.evaluate((s) => { const a = document.querySelector(s).getBoundingClientRect(), g = document.querySelector('#g-style').getBoundingClientRect(); return a.width > 0 && (a.left >= g.right || a.right <= g.left) && a.left >= 0 && a.right <= innerWidth && a.bottom <= innerHeight; }, s);
    await p.hover('#i-width'); await p.waitForTimeout(250); check(await beside('#ttip'), `${N}: the hover card is beside it`);
    await p.click('#i-radius'); await p.waitForTimeout(100); check(await beside('#rad-pop'), `${N}: so is the corner preview`); await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur());
    await p.evaluate(() => QuickPDF.setTool('text')); await p.click('#i-font'); await p.waitForTimeout(100); check(await beside('#sel-menu'), `${N}: and the font list`); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sd_${w}_font.png`, clip: { x: 0, y: 0, width: 420, height: h } }); await p.keyboard.press('Escape');
    await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(100);
    // away from the side: it lies down again, its dots under the mouse
    await p.evaluate(() => QuickPDF.setTool('pen')); await p.waitForTimeout(100);        // (a short one: a box's bar fills a small window from side to side)
    await grab(); await p.mouse.move(40, 330, { steps: 3 }); const near = await at(); await p.mouse.move(130, 340, { steps: 6 }); const g1 = await p.locator('#sty-grip').boundingBox(), away = await at(); await p.mouse.up();
    check(near.side && !away.side && Math.abs(g1.x + 10 - 130) < 14 && Math.abs(g1.y + g1.height / 2 - 340) < 14 && away.w > 200, `${N}: pulled away it lies down, still under the mouse`, JSON.stringify([near, away, g1])); await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(100);
    const RR = await drag(R - 2, 320); check(RR.side && RR.r < 12 && RR.in && RR.neat, `${N}: and it stands at the right`, JSON.stringify(RR)); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sd_${w}_right.png` });
    await p.keyboard.press('Control+f'); await p.waitForTimeout(250); check(await p.evaluate(() => { const a = document.querySelector('#g-style').getBoundingClientRect(), f = document.querySelector('#find').getBoundingClientRect(); return f.width > 0 && (a.top >= f.bottom || a.left >= f.right || a.right <= f.left); }), `${N}: under the search box, not over it`); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    const inn = await drag(R - 300, 330); check(!inn.side && inn.in, `${N}: pulled away from the right it lies down`, JSON.stringify(inn)); await drag(R - 2, 320);
    for (const [W, H] of [[w, 420], [w, 280], [420, 320], [700, 600]]) { await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(250); const o = await at(); check(o.in && o.neat, `${N}: a window of ${W} by ${H}: all of it in view`, JSON.stringify(o)); if (o.side && o.fold && H === 420) { await p.click('#sw-cur'); check(await beside('#sw-wrap'), `${N}: the colours open beside it`); await p.click('#sw-cur'); } }
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); const back = await at(); await start(); const again = await at();
    check(back.side && !back.fold && again.side && again.r === back.r && Math.abs(again.t - back.t) < 2, `${N}: big again, and opened again: still standing there`, JSON.stringify([back, again]));
    await p.dblclick('#sty-grip'); await p.waitForTimeout(200); const d = await at(); check(!d.side && d.t === 8, `${N}: a double-click puts it back at the top`, JSON.stringify(d)); await c.close();
  }));
  check(!errs.length, 'no page errors', errs.join(' | '));
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

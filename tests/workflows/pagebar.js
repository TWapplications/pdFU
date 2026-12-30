// The page bar (find, zoom, turn, page number, side panel) sits in the status bar: it never covers the page or anything else.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const h0 = await p.evaluate(() => document.querySelector('#statusbar').offsetHeight);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0].base); await p.waitForTimeout(400);
  check(await p.evaluate(() => document.querySelector('#statusbar').offsetHeight) === h0, 'opening a file does not move the bar');
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 'r', kind: 'rect', page: 0, x: 60, y: 60, w: 50, h: 40, color: '#d32f2f', width: 2 }); QuickPDF.changed(); });
  const look = () => p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), v = r('#viewer'), n = r('#pagenav');
    const parts = [...document.querySelectorAll('#status, #lock-badge, #b-props, #unsaved, #pagenav')].map((e) => e.getBoundingClientRect()).filter((x) => x.width), hit = parts.some((a, i) => parts.some((c, j) => j > i && a.left < c.right - 1 && c.left < a.right - 1));
    return { clear: n.top >= v.bottom - 0.5, inside: n.left >= 0 && n.right <= innerWidth, hit, solid: getComputedStyle(document.querySelector('#pagenav')).opacity === '1' }; });
  for (const w of [1920, 1366, 1000, 700, 560, 420]) { await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(150); const g = await look(); check(g.clear && g.inside && !g.hit && g.solid, `${w} wide: off the page, fits, touches nothing`, JSON.stringify(g)); }
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.click('#nav-next'); await p.waitForTimeout(500); check(await p.inputValue('#nav-input') === '2', 'next page'); await p.fill('#nav-input', '5'); await p.press('#nav-input', 'Enter'); await p.waitForTimeout(500); check(await p.inputValue('#nav-input') === '5', 'type a page number');
  const z = await p.textContent('#zoom-label'); await p.click('#b-zin'); await p.waitForTimeout(200); check(await p.textContent('#zoom-label') !== z, 'zoom in');
  await p.evaluate(() => setPct(100)); const pct = () => p.textContent('#zoom-label'); await p.hover('#zoom-label'); await p.mouse.wheel(0, -100); await p.waitForTimeout(80); await p.mouse.wheel(0, -100); await p.waitForTimeout(80); check(await pct() === '120%', 'the wheel over the % zooms in, a step a notch', await pct());
  await p.mouse.wheel(0, 100); await p.waitForTimeout(80); check(await pct() === '110%', 'and out', await pct()); for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -12); await p.waitForTimeout(80); check(await pct() === '120%', 'a touchpad is not faster', await pct());
  await p.click('#zoom-label'); check(await p.evaluate(() => { const r = document.querySelector('#zoom-menu').getBoundingClientRect(); return document.querySelector('#zoom-menu').contains(document.elementFromPoint(r.left + 40, r.top + 60)) && r.right <= innerWidth && r.top > 0; }), 'the zoom menu opens above it, on top of the page'); await p.keyboard.press('Escape');
  // 100% is true size, as in Adobe Reader: an inch of paper is 96 pixels
  const inch = () => p.evaluate(() => S.pages[0].el.getBoundingClientRect().width / S.pages[0].w * 72), lbl = () => p.textContent('#zoom-label'), near = (a, b) => Math.abs(a - b) < 0.3;
  await p.click('#zoom-label'); await p.click('#zoom-menu [data-z="100"]'); check(near(await inch(), 96) && await lbl() === '100%', '100% in the menu is true size', `${await inch()} ${await lbl()}`);
  await p.click('#b-zin'); check(near(await inch(), 105.6) && await lbl() === '110%', 'the next step is 110%'); await p.click('#b-zout'); check(await lbl() === '100%', 'and back');
  await p.click('#zoom-label'); check(await p.textContent('#zoom-menu .on') === '100%', 'the menu marks it'); await p.fill('#zoom-custom', '135'); await p.press('#zoom-custom', 'Enter'); check(near(await inch(), 129.6) && await lbl() === '135%', 'a typed size'); await p.keyboard.press('Control+0'); check(near(await inch(), 96), 'Ctrl+0');
  const next = (v) => p.evaluate((v) => { localStorage.setItem('quickpdf.zoom.v1', v); localStorage.removeItem('quickpdf.zoom.true'); openZoom(); const a = zoomPct(); openZoom(); return [a, zoomPct()].join(); }, v);
  check(await next('1') === '100,100', 'chosen as 100% before: true size now, and it stays'); check(await next('1.5') === '113,113', 'another size chosen before looks the same as it did');
  await p.hover('#nav-rr'); await p.waitForTimeout(400); check(await p.evaluate(() => { const t = document.querySelector('#ttip'), r = t.getBoundingClientRect(); return t.classList.contains('on') && r.bottom <= document.querySelector('#nav-rr').getBoundingClientRect().top + 1 && r.right <= innerWidth; }), 'hover cards show above it');
  if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/pagebar.png' });
  await p.click('#b-pages'); await p.waitForTimeout(400); check(await p.isHidden('#pagenav'), 'put away in the Pages view'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); check(await p.isVisible('#pagenav'), 'and back after it');
  await p.click('#b-form'); await p.waitForTimeout(700); const f = await look(); check(f.clear && !f.hit, 'making a form: off the page too', JSON.stringify(f));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

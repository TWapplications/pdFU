// The search box's colour dot: orange to begin with, five to pick from, the marks on the page follow at once, the match
// you are on has an outline in every colour, the search word keeps the cursor, and the choice is remembered.
const { chromium } = require('playwright'); const path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/', F = path.join(__dirname, 'fixtures', 'filled_report.pdf');
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const [theme, w] of [['light', 1366], ['dark', 700]]) {
    const c = await b.newContext({ viewport: { width: w, height: 700 } }); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const open = async () => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(URL); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', F); await p.waitForSelector('.page canvas'); await p.waitForTimeout(500);
      await p.click('#nav-find'); await p.keyboard.type('e'); await p.waitForFunction(() => document.querySelectorAll('svg.find polygon').length > 3); await p.waitForTimeout(200); return p; };
    const look = (p) => p.evaluate(() => { const q = (s) => getComputedStyle(document.querySelector(s)), cur = q('svg.find polygon.cur'), o = q('svg.find polygon:not(.cur)'); return { cur: cur.fill, other: o.fill, line: cur.stroke, plain: o.stroke, more: +cur.fillOpacity > +o.fillOpacity, dot: q('#find-col i').backgroundColor, typing: document.activeElement.id }; });
    let p = await open(), s = await look(p); const O = 'rgb(255, 140, 0)';
    check(s.cur === O && s.other === O && s.dot === O && s.more && s.line === 'rgb(17, 17, 17)' && s.plain === 'none', `${theme}: orange to begin with, an outline on the one you are on`, JSON.stringify(s));
    await p.click('#find-col');
    const m = await p.evaluate(() => { const r = document.querySelector('#find-cols').getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.width > 0, n: [...document.querySelectorAll('#find-cols button')].map((x) => x.getAttribute('aria-label')).join(), on: document.querySelector('#find-cols .on').getAttribute('aria-label') }; });
    check(m.in && m.n === 'Orange,Yellow,Green,Blue,Pink' && m.on === 'Orange', `${theme}: five colours, orange first and chosen`, JSON.stringify(m));
    await p.keyboard.press('Escape'); check(!(await p.isVisible('#find-cols')) && await p.isVisible('#find-input'), `${theme}: Esc closes the colours, not the search`);
    await p.click('#find-col'); await p.click('#find-cols [aria-label=Blue]'); s = await look(p);
    check(s.cur === 'rgb(34, 211, 238)' && s.other === s.cur && s.dot === s.cur && s.line === 'rgb(17, 17, 17)' && s.typing === 'find-input' && !(await p.isVisible('#find-cols')), `${theme}: blue at once, and you can type on`, JSON.stringify(s));
    await p.keyboard.press('Enter'); check(/^2 of/.test(await p.textContent('#find-count')), `${theme}: Enter still goes to the next one`);
    await p.close(); p = await open(); s = await look(p); check(s.cur === 'rgb(34, 211, 238)', `${theme}: opened again: still blue`, s.cur);
    // the dots at its left end move it, like the style bar's
    { const at = () => p.evaluate(() => { const r = document.querySelector('#find').getBoundingClientRect(), v = document.querySelector('#viewer').getBoundingClientRect(), g = document.querySelector('#find-grip').getBoundingClientRect(), y = document.querySelector('#g-style').getBoundingClientRect();
        return { r: Math.round(v.right - r.right), l: Math.round(r.left), t: Math.round(r.top - v.top), in: r.left >= v.left && r.right <= innerWidth && r.top >= v.top && r.bottom <= v.bottom, grip: !!document.elementFromPoint(g.left + 9, g.top + 9)?.closest('#find-grip'), typing: document.activeElement.id, clear: !y.width || y.right <= r.left || y.left >= r.right || y.bottom <= r.top || y.top >= r.bottom }; });
      const drag = async (dx, dy) => { const g = await p.locator('#find-grip').boundingBox(); await p.mouse.move(g.x + 9, g.y + 10); await p.mouse.down(); await p.mouse.move(g.x + 9 + dx, g.y + 10 + dy, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200); };
      await p.hover('#find-grip'); await p.waitForTimeout(250); check(await p.evaluate(() => document.querySelector('#ttip.on')?.innerText.includes('Move the search box') && document.querySelector('#ttip .d').innerText === 'Drag to move\nDouble-click to reset position'), `${theme}: the dots have the same hover card`);
      const a = await at(); check(a.t === 8 && a.in && a.grip, `${theme}: at the top right to begin with`, JSON.stringify(a));
      await drag(-60, 220); const m1 = await at(); check(Math.abs(m1.t - a.t - 220) < 3 && m1.l < a.l && m1.typing === 'find-input', `${theme}: its dots move it, the search word keeps the cursor`, JSON.stringify([a, m1]));
      await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(250); const y = await p.evaluate(() => { const g = document.querySelector('#g-style').getBoundingClientRect(), v = document.querySelector('#viewer'); return [Math.round(g.left - (v.clientWidth - g.width) / 2), g.top - v.getBoundingClientRect().top]; }); check(Math.abs(y[0]) < 2 && y[1] === 8, `${theme}: the style bar has its place in the middle again`, y.join());
      await drag(0, -190); check((await at()).clear, `${theme}: near the top the style bar makes way for it`); await p.evaluate(() => QuickPDF.setTool('select'));
      await drag(3000, 3000); const far = await at(); check(far.in, `${theme}: never off the edge`);
      await p.click('#find-col'); check(await p.evaluate(() => { const r = document.querySelector('#find-cols').getBoundingClientRect(); return r.width > 0 && r.bottom <= innerHeight && r.right <= innerWidth; }), `${theme}: its colours open upwards there`); await p.click('#find-col');
      for (const [W, H] of [[420, 320], [w, 280], [380, 700]]) { await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(300); const s2 = await at(); check(s2.in && s2.grip, `${theme}: the window shrinks to ${W} by ${H}: still in view, with its dots`, JSON.stringify(s2)); }
      await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(300); const back = await at(); check(Math.abs(back.l - far.l) < 3 && Math.abs(back.t - far.t) < 3, `${theme}: big again: back in your spot`, JSON.stringify([far, back]));
      await p.close(); p = await open(); const re = await at(); check(Math.abs(re.l - far.l) < 3 && Math.abs(re.t - far.t) < 3, `${theme}: opened again: still in that spot`, JSON.stringify([far, re]));
      await p.dblclick('#find-grip'); await p.waitForTimeout(250); const z = await at(); check(z.t === 8 && z.r === a.r && z.l === a.l && await p.evaluate(() => !localStorage.getItem('quickpdf.findBar.v1')), `${theme}: a double-click puts it back`, JSON.stringify([a, z])); }
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join('; ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

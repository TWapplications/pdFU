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
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join('; ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

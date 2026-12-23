// The style bar floats over the top of the page: there when a tool or the picked item has a colour, gone when not. The
// page must not move when it comes and goes, it keeps clear of the search box, the top of the page can still be
// scrolled into view, and with many tabs open the current one stays in view.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/';
const F = path.join(__dirname, 'fixtures', 'ocr_tables.pdf');
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const [w, theme] of [[1920, 'light'], [1440, 'dark'], [1100, 'light'], [900, 'dark'], [800, 'light'], [740, 'light']]) {
    const c = await b.newContext({ viewport: { width: w, height: 700 } });
    await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    const buf = fs.readFileSync(F);
    await p.setInputFiles('#file-input', Array.from({ length: 14 }, (_, i) => ({ name: `Service report number ${i + 1}.pdf`, mimeType: 'application/pdf', buffer: buf })));
    await p.waitForFunction(() => document.querySelectorAll('.tab').length === 14 && document.querySelector('.page canvas'));
    await p.click('.tab.cur .nm'); await p.keyboard.press('Control+PageDown'); await p.waitForTimeout(400);
    for (let i = 0; i < 9; i++) { await p.keyboard.press('Control+PageDown'); await p.waitForTimeout(350); }
    const look = () => p.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect(), g = r('#g-style'), t = r('.tab.cur'), l = r('#tablist'), a = r('#tab-add'), v = r('#viewer');
      return { on: g.width > 0, top: r('.page').top, mid: Math.abs(g.left + g.width / 2 - v.left - document.querySelector('#viewer').clientWidth / 2) < 2, cur: t.left >= l.left - 1 && t.right <= l.right + 1, clash: g.width > 0 && g.top < v.top + 4,
        out: g.right > innerWidth + 1 || a.right > innerWidth + 1, h: g.height, list: l.width, side: document.documentElement.scrollWidth > innerWidth };
    });
    const seen = {}, bad = [];
    for (const t of ['select', 'text', 'pen', 'rect', 'bubble', 'highlight', 'check', 'signature', 'redact', 'edittext', 'hand', 'select']) {
      await p.evaluate((x) => QuickPDF.setTool(x), t); await p.waitForTimeout(80);
      const s = seen[t] = await look();
      if (!s.cur) bad.push(t + ': current tab out of view'); if (s.clash) bad.push(t + ': over the toolbar'); if (s.out || s.side) bad.push(t + ': off the edge');
      if (process.env.SHOTS && await p.mouse.move(700, 500) === undefined && ['select', 'text', 'rect', 'bubble'].includes(t)) await p.screenshot({ path: `${process.env.SHOTS}/sb_${w}_${t}.png`, clip: { x: 0, y: 0, width: w, height: 170 } });
    }
    check(!bad.length, `${w} wide, 14 tabs: the style bar never over the toolbar, the current tab is in view`, bad.join('; '));
    const tops = [...new Set(Object.values(seen).map((s) => s.top))];
    check(tops.length === 1, `${w}: the page stays where it is whichever tool`, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.top]))));
    {
      check(!seen.select.on && !seen.hand.on && seen.text.on && seen.pen.on && seen.rect.on && seen.highlight.on && seen.edittext.on, `${w}: Style only with tools that use it`, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.on]))));
      check(['text', 'rect', 'pen'].every((k) => seen[k].mid && seen[k].h < 50), `${w}: it sits in the middle, on one line`, JSON.stringify([seen.text, seen.rect]));
      await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(100);
      const up = await p.evaluate(() => { const v = document.querySelector('#viewer'), at = v.scrollTop; v.scrollTop = 0; const o = [document.querySelector('.page').getBoundingClientRect().top, document.querySelector('#g-style').getBoundingClientRect().bottom]; v.scrollTop = at; return o; });
      check(up[0] >= up[1], `${w}: scrolled up, the top of the page is clear of it`, up.join());
      await p.keyboard.press('Control+f'); await p.waitForTimeout(250);
      const cl = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), a = r('#g-style'), b = r('#find'); return a.width > 0 && b.width > 0 && (a.right <= b.left || a.top >= b.bottom || a.bottom <= b.top) && a.left >= 0; });
      check(cl, `${w}: beside or under the search box, never over it`); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
      await p.evaluate(() => QuickPDF.setTool('select')); await p.waitForTimeout(100);
      const box = await p.evaluate(() => { const r = document.querySelector('.page').getBoundingClientRect(); return { x: r.left, y: Math.max(r.top, document.querySelector('#viewer').getBoundingClientRect().top) + 50 }; });
      await p.evaluate(() => QuickPDF.setTool('rect')); await p.mouse.move(box.x + 60, box.y + 60); await p.mouse.down(); await p.mouse.move(box.x + 200, box.y + 140, { steps: 4 }); await p.mouse.up();
      await p.evaluate(() => QuickPDF.setTool('select')); await p.waitForTimeout(150);
      const off = await look(); await p.mouse.click(box.x + 60, box.y + 100); await p.waitForTimeout(200); const picked = await look();
      if (await p.isVisible('#sw-cur')) await p.click('#sw-cur'); await p.click('#swatches .swatch:nth-child(4)'); await p.waitForTimeout(150);
      const col = await p.evaluate(() => QuickPDF.S.items.at(-1).color);
      const still = await look(); await p.keyboard.press('Escape'); await p.mouse.click(box.x + 330, box.y + 330); await p.waitForTimeout(200); const gone = await look();
      check(!off.on && picked.on && still.on && !gone.on && picked.top === off.top, `${w}: picking a box brings Style back, letting go hides it`, JSON.stringify([off.on, picked.on, still.on, gone.on]));
      check(/^#4[0-9a-f]a/i.test(col) || col === '#43a047', `${w}: and its colour can be changed`, col);
    }
    await p.evaluate(() => QuickPDF.setTool('select')); await p.waitForTimeout(150);
    const row = () => p.evaluate(() => { const l = document.querySelector('#tablist'), g = [...document.querySelectorAll('.tab-go')]; return { x: Math.round(l.scrollLeft), end: l.scrollLeft + l.clientWidth >= l.scrollWidth - 1, shown: g.every((b) => b.offsetWidth > 0), off: g.map((b) => b.disabled).join(), fade: l.className }; });
    const slid = async () => { for (let x = -1, same = 0, i = 0; same < 3 && i < 40; i++) { await p.waitForTimeout(80); const n = await p.$eval('#tablist', (e) => e.scrollLeft); same = n === x ? same + 1 : 0; x = n; } };   // the slide has finished
    if ((await row()).shown) {
      for (let i = 0; i < 12 && !(await row()).end; i++) { await p.click('.tab-go[data-go="1"]'); await slid(); }
      const far = await row(); await p.keyboard.press('v'); await p.waitForTimeout(150); const stay = await row();
      for (let i = 0; i < 12 && (await row()).x > 0; i++) { await p.click('.tab-go[data-go="-1"]'); await slid(); }
      const near = await row();
      check(far.end && far.off === 'false,true' && far.fade === 'more-l' && near.x === 0 && near.off === 'true,false' && near.fade === 'more-r', `${w}: the arrows go to both ends, and only the side with more fades`, JSON.stringify([far, near]));
      check(stay.x === far.x, `${w}: looking along the tabs isn't undone`, `${far.x} ${stay.x}`);
    } else check(w === 1920, `${w}: no arrows when every tab fits`);
    if (w === 1440) {
      await p.evaluate(() => QuickPDF.setTool('text'));
      check(await p.$eval('#swatches .swatch.on', (e) => { const s = getComputedStyle(e); return s.outlineStyle === 'solid' && s.borderRadius === '50%'; }), 'round colours with a ring on the chosen one');
    }
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

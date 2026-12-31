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
      const own = () => p.evaluate(() => { const c = document.querySelector('#cur-color'), it = QuickPDF.S.items.at(-1); return [getComputedStyle(c).visibility, c.value === it.color.toLowerCase(), it.color, document.querySelector('#swatches .swatch.on')?.dataset.c || '']; });
      const o1 = await own(); await p.evaluate(() => { const c = document.querySelector('#cur-color'); c.value = '#12ab9f'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(100); const o2 = await own();
      check(o1[0] === 'visible' && o1[1] && o2[0] === 'visible' && o2[1] && o2[2] === '#12ab9f' && !o2[3], `${w}: any colour works for it too, starting from its own`, JSON.stringify([o1, o2]));
      if (await p.isVisible('#sw-cur')) await p.click('#sw-cur'); await p.click('#swatches .swatch:nth-child(4)'); await p.waitForTimeout(150);
      const col = await p.evaluate(() => QuickPDF.S.items.at(-1).color);
      const still = await look(); await p.keyboard.press('Escape'); await p.mouse.click(box.x + 330, box.y + 330); await p.waitForTimeout(200); const gone = await look();
      check(!off.on && picked.on && still.on && !gone.on && picked.top === off.top, `${w}: picking a box brings Style back, letting go hides it`, JSON.stringify([off.on, picked.on, still.on, gone.on]));
      check(/^#4[0-9a-f]a/i.test(col) || col === '#43a047', `${w}: and its colour can be changed`, col);
    }
    if (w === 1440 || w === 740) {                       // moved by its dots
      const at = () => p.evaluate(() => { const g = document.querySelector('#g-style').getBoundingClientRect(), v = document.querySelector('#viewer').getBoundingClientRect(); return { l: Math.round(g.left - v.left), t: Math.round(g.top - v.top), in: g.left >= v.left && g.right <= innerWidth && g.top >= v.top && g.bottom <= v.bottom, page: document.querySelector('.page').getBoundingClientRect().top }; });
      const drag = async (dx, dy) => { const g = await p.locator('#sty-grip').boundingBox(); await p.mouse.move(g.x + 9, g.y + 10); await p.mouse.down(); await p.mouse.move(g.x + 9 + dx, g.y + 10 + dy, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150); };
      const box = await p.locator('.page').first().boundingBox(), vt = await p.evaluate(() => document.querySelector('#viewer').getBoundingClientRect().top);
      await p.evaluate(() => QuickPDF.setTool('text')); await p.waitForTimeout(150); await p.mouse.click(box.x + 120, vt + 330); await p.keyboard.type('Hello');
      await p.hover('#sty-grip'); await p.waitForTimeout(250); check(await p.evaluate(() => { const d = document.querySelector('#ttip.on .d'); return d?.innerText === 'Drag to move\nDrag to a side to stand it up\nDouble-click to reset position' && d.getBoundingClientRect().height < 64 && document.querySelector('#ttip b')?.textContent === 'Move this bar' && !!document.querySelector('#ttip b svg'); }), `${w}: its hover card: icon and title, then a line each`);
      const a = await at(); await drag(w < 800 ? -30 : -60, 200); const b1 = await at();
      check(Math.abs(b1.t - a.t - 200) < 3 && b1.l < a.l && b1.page === a.page, `${w}: its dots move it, the page stays`, JSON.stringify([a, b1]));
      await p.keyboard.type(' you'); check(await p.evaluate(() => QuickPDF.S.editor && /Hello you/.test(QuickPDF.S.editor.ta.value ?? QuickPDF.S.editor.ta.textContent)), `${w}: and typing carries on`); await p.keyboard.press('Escape');
      await p.evaluate(() => QuickPDF.setTool('hand')); await p.evaluate(() => QuickPDF.setTool('rect')); await p.waitForTimeout(150); const c1 = await at(); check(c1.t === b1.t && c1.page === a.page, `${w}: it stays there with another tool`, JSON.stringify([b1, c1]));
      await drag(0, 3000); check((await at()).in, `${w}: never off the edge`);
      if (await p.isVisible('#sw-cur')) { await p.click('#sw-cur'); check(await p.evaluate(() => document.querySelector('#sw-wrap').getBoundingClientRect().bottom <= innerHeight), `${w}: its colours open upwards there`); await p.click('#sw-cur'); }
      const far = await at();
      for (const [W, H] of [[w - 60, 480], [420, 320], [w, 280], [420, 700]]) {      // from the corner to a tiny window
        await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(300);
        const s = await at(), grip = await p.evaluate(() => { const r = document.querySelector('#sty-grip').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#sty-grip') !== null; });
        check(s.in && grip, `${w}: the window shrinks to ${W} by ${H}: all of it still in view, and it can be taken hold of`, JSON.stringify(s));
      }
      await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(300); const back = await at();
      check(Math.abs(back.l - far.l) < 3 && Math.abs(back.t - far.t) < 3, `${w}: big again: back in your spot`, JSON.stringify([far, back]));
      { const q = await c.newPage(); await q.goto(URL); await q.waitForFunction(() => window.QuickPDF); await q.setInputFiles('#file-input', F); await q.waitForSelector('.page canvas'); await q.evaluate(() => QuickPDF.setTool('rect')); await q.waitForTimeout(300);
        const l = await q.evaluate(() => { const g = document.querySelector('#g-style'); return [g.offsetLeft, g.offsetTop]; }); await q.close(); check(Math.abs(l[0] - far.l) < 3 && Math.abs(l[1] - far.t) < 3, `${w}: opened again: still in that spot`, JSON.stringify([far, l])); }
      await p.dblclick('#sty-grip'); await p.waitForTimeout(200); const d = await look(); check(d.mid && (await at()).t === 8 && await p.evaluate(() => !localStorage.getItem('quickpdf.styleBar.v1')), `${w}: a double-click puts it back in the middle`, JSON.stringify(d));
    }
    await p.evaluate(() => QuickPDF.setTool('select')); await p.waitForTimeout(150);
    const row = () => p.evaluate(() => { const l = document.querySelector('#tablist'), g = [...document.querySelectorAll('.tab-go')]; return { x: Math.round(l.scrollLeft), end: l.scrollLeft + l.clientWidth >= l.scrollWidth - 1, shown: g.every((b) => b.offsetWidth > 0), off: g.map((b) => b.disabled).join(), fade: l.className }; });
    const slid = async () => { for (let x = -1, same = 0, i = 0; same < 3 && i < 40; i++) { await p.waitForTimeout(80); const n = await p.$eval('#tablist', (e) => e.scrollLeft); same = n === x ? same + 1 : 0; x = n; } };   // the slide has finished
    if ((await row()).shown) {
      for (let i = 0; i < 12 && !(await row()).end; i++) { await p.click('.tab-go[data-go="1"]'); await slid(); }
      const far = await row(); await p.keyboard.press('v'); await p.waitForTimeout(150); const stay = await row();
      for (let i = 0; i < 12 && (await row()).x > 0; i++) { await p.click('.tab-go[data-go="-1"]'); await slid(); }
      const near = await row();
      check(far.end && far.off === 'false,true' && far.fade === 'more-l' && near.x === 0 && near.off === 'true,false' && near.fade === 'more-r', `${w}: the arrows go to both ends, and only the side with more works`, JSON.stringify([far, near]));
      check(stay.x === far.x, `${w}: looking along the tabs isn't undone`, `${far.x} ${stay.x}`);
      const c = await p.evaluate(() => { const l = document.querySelector('#tablist'), r = l.getBoundingClientRect(), t = [...l.children].map((e) => e.getBoundingClientRect()), [a, b] = [...document.querySelectorAll('.tab-go')].map((g) => g.textContent); return { a, b, left: t.filter((q) => q.left < r.left - 8).length, right: t.filter((q) => q.right > r.right + 8).length }; });
      check(c.a === '' && +c.b === c.right && c.right > 0 && !c.left, `${w}: the arrow says how many more there are, the one with nothing behind it no number`, JSON.stringify(c));
      const n = await p.evaluate(() => S.list.length); await p.click('.tab-go[data-go="1"]', { button: 'right' }); await p.waitForTimeout(150); const m = await p.evaluate(() => { const e = document.querySelector('#ctx-menu'), r = e.getBoundingClientRect(); return { n: e.querySelectorAll('button').length, open: e.classList.contains('open'), in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, cur: e.querySelectorAll('.cur').length }; });
      check(m.open && m.n === n && m.in && m.cur === 1, `${w}: right-click on an arrow lists all open files`, JSON.stringify(m)); await p.click('#ctx-menu button >> nth=-1'); await p.waitForFunction((n) => S.listIdx === n - 1, n); await p.waitForTimeout(500);
      check(await p.evaluate(() => { const l = document.querySelector('#tablist').getBoundingClientRect(), t = document.querySelector('.tab.cur').getBoundingClientRect(); return t.left >= l.left - 1 && t.right <= l.right + 1 && !document.querySelector('#ctx-menu').classList.contains('open'); }), `${w}: a click there opens that file, and its tab is in view`);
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

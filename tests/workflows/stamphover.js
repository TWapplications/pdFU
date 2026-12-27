// The hover card under a stamp or a numbered marker on the page: that a double-click changes it. Only once the mouse is still,
// only where a double-click does it, clear of the stamp, and gone as soon as something else happens.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || d === '' ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  const run = async (theme) => {
    const c = await b.newContext({ viewport: { width: 1200, height: 860 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 }), p = await c.newPage(); p.on('pageerror', (e) => check(false, 'page error', e.message));
    await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => S.pages[0]?.base && !isBusy());
    const at = (id, dx = 0.5, dy = 0.5) => p.evaluate(([id, dx, dy]) => { const it = S.items.find((i) => i.id === id), o = outerBox(it), r = S.pages[it.page].el.getBoundingClientRect(); return [r.left + (o.x + o.w * dx) * S.zoom, r.top + (o.y + o.h * dy) * S.zoom]; }, [id, dx, dy]);
    const tip = () => p.evaluate(() => { const t = document.querySelector('#ttip'); return t.classList.contains('on') ? t.innerText.replace(/\s+/g, ' ').trim() : ''; }), wait = (ms = 750) => p.waitForTimeout(ms), away = async () => { await p.mouse.move(300, 700); await wait(100); };
    const shot = (n) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/tip_${theme}_${n}.png` }) : null);
    const rest = async (id, dx, dy) => { await p.mouse.move(...(await at(id, dx, dy))); await wait(); return tip(); };
    await p.evaluate(() => { goToPage(0); const v = viewer.getBoundingClientRect(), r = S.pages[0].el.getBoundingClientRect(), low = (v.bottom - r.top) / S.zoom - 75, st = (y, more = {}) => ({ id: S.nextId++, page: 0, kind: 'stamp', color: '#c62828', x: 160, y, w: 170, h: 60, ...stampFromDesign({ id: 'q', main: 'RECEIVED', date: 'MMM D, YYYY' }), ...more }); window.ids = [st(90), st(low), { id: S.nextId++, page: 0, kind: 'marker', n: 3, x: 420, y: 120, w: 24, h: 24, size: 14, color: '#e53935' }, { id: S.nextId++, page: 0, kind: 'rect', x: 400, y: 200, w: 80, h: 50, width: 2, color: '#e53935' }]; S.items.push(...ids); ids = ids.map((i) => i.id); changed(); setTool('select'); });
    const [one, low, mark, box] = await p.evaluate(() => ids); await away();
    await p.mouse.move(...(await at(one, 0.2))); await wait(120); await p.mouse.move(...(await at(one, 0.6)), { steps: 6 }); check(await tip() === '', 'not while the mouse passes by');
    check(await rest(one) === 'Stamp Double-click to change its wording, size or pages', 'a stamp: says so once the mouse is still', await tip()); await shot('stamp');
    const clear = () => p.evaluate(() => { const t = document.querySelector('#ttip').getBoundingClientRect(), it = tipItem, o = outerBox(it), r = S.pages[0].el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), top = r.top + o.y * S.zoom, bot = r.top + (o.y + o.h) * S.zoom; return (t.top >= bot + 6 || t.bottom <= top - 6) && t.bottom <= v.bottom && t.top >= v.top; });
    check(await clear(), 'beside the stamp, not over it'); await p.mouse.move(...(await at(one, 0.4))); await wait(80); check(await tip() !== '', 'stays while the mouse moves over it'); await away(); check(await tip() === '', 'gone when the mouse leaves');
    await rest(low); check(await clear() && await p.evaluate(() => document.querySelector('#ttip').classList.contains('up')), 'above it at the bottom of the window'); await shot('low');
    await p.mouse.click(...(await at(low))); check(await tip() === '', 'gone on a click'); await p.mouse.move(...(await at(low, 0.45))); await wait(); check(await tip() !== '' && await clear(), 'a chosen one too, clear of its handles'); await shot('chosen'); await p.keyboard.press('Escape'); check(await tip() === '', 'gone on a key'); await away();
    check(await rest(mark) === '1 Numbered marker Double-click to change its number', 'a numbered marker', await tip()); check(await rest(box, 0.5, 0) === '', 'nothing on a plain box'); await away();
    await p.evaluate(() => setTool('highlight')); check(await rest(one) === '', 'not with another tool'); await p.evaluate(() => setTool('select')); await away();
    await rest(one); await p.mouse.wheel(0, 120); await wait(150); check(await tip() === '', 'gone when the page scrolls'); await p.evaluate(() => { viewer.scrollTop = 0; }); await wait(150);
    // the drag, and what it says is true
    let q = await at(one); await p.mouse.move(...q); await p.mouse.down(); await p.mouse.move(q[0] + 30, q[1] + 20, { steps: 4 }); await wait(); check(await tip() === '', 'not during a drag'); await p.mouse.up(); await away();
    await rest(one); await p.mouse.dblclick(...(await at(one))); check(await p.isVisible('#dlg-stamp') && await tip() === '', 'a double-click opens its options, the card is gone'); await wait(); check(await tip() === '', 'and stays away while they are open'); await p.keyboard.press('Escape'); await away();
    await p.evaluate((id) => { Object.assign(S.items.find((i) => i.id === id), { pic: true, img: null, lines: undefined }); }, one); check(/change its size or pages/.test(await rest(one)), 'a picture stamp has no wording', await tip()); await away();
    await p.hover('#b-stamp'); await wait(250); check(/^Stamp/.test(await tip()) && !/Double-click to change/.test(await tip()), 'the buttons keep their own cards', await tip()); await c.close();
  };
  await Promise.all(['light', 'dark'].map((t) => run(t).catch((e) => check(false, t, e.stack.slice(0, 500)))));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nall good'); process.exit(fails ? 1 : 0);
})();

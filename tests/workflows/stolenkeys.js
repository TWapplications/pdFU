// A browser extension that takes S and Esc for itself while the mouse is over the page: pdFU's keys work all the same,
// act once, and never while typing, in a menu or in a window
const { chromium } = require('playwright'); const path = require('path');
const U = process.env.QP_URL || 'http://127.0.0.1:8125', F = path.join(__dirname, 'fixtures') + '/';
let bad = 0; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : ' FAIL  ') + what + (ok || d === '' ? '' : '  → ' + JSON.stringify(d))); if (!ok) bad++; };
const ext = (where, early) => `(() => { let over = false; const on = () => { document.addEventListener('mouseover', (e) => { over = !!e.target.closest('.page'); }, true);
  ${where}.addEventListener('keydown', (e) => { if (over && ['s', 'v', 'Escape'].includes(e.key)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); }; ${early ? 'on()' : "addEventListener('load', on)"}; })()`;
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all([['none', ''], ['on the document', ext('document', true)], ['on the window, after pdFU', ext('window', false)], ['on the window, before pdFU', ext('window', true)]].map(async ([name, init]) => {
    const c = await b.newContext({ viewport: { width: 1400, height: 850 } }); if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(U + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 500; c.height = 200; c.getContext('2d').fillRect(20, 20, 460, 160); localStorage.setItem('quickpdf.signatures.v1', JSON.stringify({ fav: 'a', items: [{ id: 'a', name: 'A', aspect: 2.5, img: c.toDataURL(), imgKey: 'ka', w: 130, line: 0.8 }] })); });
    await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', F + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(900);
    const tool = () => p.evaluate(() => QuickPDF.S.tool), key = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(k === 's' ? 160 : 80); };
    const over = async () => { await p.mouse.move(560, 400); await p.mouse.move(600, 420, { steps: 3 }); await p.waitForTimeout(100); };
    await over(); await key('s'); const a = await tool(); await key('Escape'); const e = await tool(); await key(' '); const sp = await tool(); await p.mouse.move(605, 425); await key('Escape');
    check(a === 'signature' && e === 'select' && sp === 'signature' && await tool() === 'select', `extension ${name}: S, Esc, Space, Esc`, [a, e, sp, await tool()]);
    if (init) { await p.waitForTimeout(1050); const cdp = await c.newCDPSession(p), up = (key, code, vk) => cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); await up('s', 'KeyS', 83); await up('PrintScreen', 'PrintScreen', 44); await p.waitForTimeout(160); check(await tool() === 'select', `extension ${name}: the S that comes with Print Screen is not a signature`, await tool()); await p.waitForTimeout(1050); }
    // once only: Esc puts the tool down first, a second Esc lets go of what is selected
    await p.evaluate(() => { const S = QuickPDF.S; S.items.push({ id: S.nextId++, page: 0, kind: 'rect', x: 50, y: 50, w: 60, h: 40, color: '#ff0000', width: 2 }); QuickPDF.changed(); S.selected = new Set([S.items[0].id]); });
    let runs = await p.evaluate(() => { const S = QuickPDF.S; window.__n = 0; const m = S.selected.clear.bind(S.selected); S.selected.clear = () => { window.__n++; m(); }; return 0; });
    await key('Escape'); runs = await p.evaluate(() => window.__n); check(runs === 1, `extension ${name}: a key acts once`, runs);
    // two keys in a hurry, on a computer too busy to look back at the first before the second comes
    if (!init) { const q = await p.evaluate(async () => { const S = QuickPDF.S, real = window.setTimeout; QuickPDF.setTool('select'); document.activeElement.blur(); window.__late = []; window.setTimeout = (f, t, ...a) => (t === 0 ? window.__late.push(f) : real(f, t, ...a)); window.__real = real; return S.tool; });
      await p.keyboard.press('Escape'); await p.keyboard.press('s'); const n = await p.evaluate(() => { window.setTimeout = window.__real; const n = window.__late.length; window.__tools = window.__late.map((f) => { f(); return QuickPDF.S.tool; }); return n; }); check(n >= 2 && (await p.evaluate(() => window.__tools)).every((t) => t === 'signature'), 'two keys right after each other each act once', [q, n, await tool()]); await key('Escape'); }
    // typing an s in a text box stays typing (an extension leaves boxes alone, or takes the letter: never a tool)
    await key('t'); await p.mouse.click(600, 420); await p.waitForSelector('.editor'); await p.keyboard.type('vs'); await p.waitForTimeout(100);
    check(await p.isVisible('.editor') && await tool() === 'text', `extension ${name}: letters while typing don't switch tools`, await tool());
    await p.evaluate(() => { document.querySelector('.editor').blur(); QuickPDF.setTool('select'); });
    // in a menu Esc only closes the menu (the Sign button picks up the favourite as it opens); in a window letters do nothing
    await p.click('#b-sign'); await p.waitForSelector('#sig-menu.open'); await key('Escape'); const menu = await p.evaluate(() => document.querySelector('#sig-menu').classList.contains('open'));
    check(!menu && await tool() === 'signature', `extension ${name}: Esc in a menu closes only the menu`, [menu, await tool()]);
    await p.evaluate(() => { QuickPDF.setTool('select'); document.querySelector('#help').showModal(); document.activeElement.blur(); }); await key('s'); check(await tool() === 'select', `extension ${name}: S in a window does nothing`); await p.evaluate(() => document.querySelector('#help').close());
    await c.close();
  }));
  check(!errs.length, 'no page errors', errs); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();

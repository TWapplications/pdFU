// Measure: the colour of one measurement (the dot in the list) and of all of them (Colour at the top)
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'mscolour.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open(); p=d.new_page(); p.insert_text((72,80),'Sheet 1 of a drawing'); p.draw_line((100,300),(400,300)); d.save(r'${f}')`]);
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1200, height: 760 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const T = (s) => `${theme}: ${s}`, shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/col_${theme}_${n}.png` }); }, cols = () => p.evaluate(() => S.items.filter((i) => i.kind === 'measure').map((i) => i.color).join());
    const open = async () => { await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.[0]?.base); await p.waitForTimeout(300); await p.evaluate(() => setTool('measure')); await p.waitForFunction(() => MS.ready); }; await open();
    await p.evaluate(() => { msSetScale([0], 50, '1:50'); for (const y of [300, 350, 400]) { const it = msNew(S.pages[0], [[100, y], [400, y]], 'dist'); it.id = S.nextId++; S.items.push(it); } changed(); });
    check(await p.evaluate(() => document.querySelector('#g-style').classList.contains('off')), T('the floating bar stays away')); const old = (await cols()).split(',')[0];
    const dots = p.locator('.ms-row .ms-dot'); check(await dots.count() === 3, T('a dot on each row')); await dots.nth(1).click(); check(await p.isVisible('#ms-pop') && await p.evaluate(() => document.querySelector('#ms-pop .on').dataset.c === S.items[1].color), T('opens the colours, its own ringed')); await shot('pop');
    const undo = await p.evaluate(() => S.undo.length); await p.click('#ms-pop [data-c="#e53935"]'); check(await cols() === `${old},#e53935,${old}` && !(await p.isVisible('#ms-pop')) && await p.evaluate((n) => S.undo.length === n + 1 && S.colors.measure !== '#e53935', undo), T('only that one; new ones as before'), await cols());
    check(await p.evaluate(() => getComputedStyle(document.querySelectorAll('.ms-row .ms-dot i')[1]).backgroundColor === 'rgb(229, 57, 53)'), T('its dot shows it')); await dots.nth(2).click(); await p.evaluate(() => { const i = document.querySelector('#ms-pop input'); i.value = '#00897b'; i.dispatchEvent(new Event('change', { bubbles: true })); }); check((await cols()).endsWith('#00897b'), T('any other colour')); await dots.nth(2).click(); check(await p.evaluate(() => document.querySelector('#ms-pop .custom').classList.contains('on')), T('ringed the next time')); await p.keyboard.press('Escape'); check(!(await p.isVisible('#ms-pop')) && await p.evaluate(() => S.tool === 'measure'), T('Esc closes it, Measure stays on'));
    await dots.nth(0).click(); await dots.nth(0).click(); check(!(await p.isVisible('#ms-pop')), T('a second click closes it')); await p.mouse.move(300, 600); await shot('rows');
    await p.click('#ms-col'); await shot('all'); await p.click('#ms-pop [data-c="#2e7d32"]'); check(await cols() === Array(3).fill('#2e7d32').join() && await p.evaluate(() => msNew(S.pages[0], [[0, 0], [9, 9]]).color === '#2e7d32'), T('Colour at the top: all of them, and new ones'), await cols()); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); check(/#e53935/.test(await cols()), T('undone in one step'), await cols());
    await dots.nth(0).click(); await p.mouse.click(300, 700); check(!(await p.isVisible('#ms-pop')), T('a click elsewhere closes it')); await p.waitForTimeout(500);
    await open(); check(await p.evaluate(() => S.colors.measure === '#2e7d32'), T('remembered the next time')); await c.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

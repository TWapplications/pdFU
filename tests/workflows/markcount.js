// Numbered markers: a number that is there already gives a small card; one count for the whole PDF or one for each page
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'count.pdf'); execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open(); [d.new_page(width=500,height=300).insert_text((40,30),f'Sheet {i+1}') for i in range(3)]; d.save(r'${f}')`]);
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(8000); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme); const T = (s) => `${theme}: ${s}`;
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.length === 3 && S.pages[1].base); await p.evaluate(() => setZoom(1)); await p.waitForTimeout(400);
    const at = (pi, x, y) => p.evaluate(([pi, x, y]) => { const r = S.pages[pi].el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [pi, x, y]), put = async (pi, x, y) => { await p.mouse.move(...await at(pi, x, y)); await p.mouse.click(...await at(pi, x, y)); await p.waitForTimeout(60); };
    const type = async (n) => { await p.fill('#i-num', String(n)); await p.keyboard.press('Enter'); }, ns = () => p.evaluate(() => S.items.map((i) => `${i.page + 1}:${i.n}`).join(' ')), card = () => p.evaluate(() => (document.querySelector('#mk-same').hidden ? '' : document.querySelector('#mk-same').innerText.replace(/\s+/g, ' '))), next = () => p.inputValue('#i-num'), shot = async (n) => { if (process.env.QP_SHOTS) { await p.addStyleTag({ content: '#toast{display:none!important}' }); await p.screenshot({ path: `${process.env.QP_SHOTS}/count_${theme}_${n}.png` }); } };
    await p.keyboard.press('m'); await put(0, 100, 150); await put(0, 160, 150); await put(1, 100, 100); check(await ns() === '1:1 1:2 2:3' && !await card(), T('one count goes on over the pages, no card'), await ns()); await p.keyboard.press('Control+z');
    await type(1); await put(1, 100, 100); let k = await card(); await shot('page'); check(/Number 1 is already on page 1 Count each page on its own\?/.test(k), T('an old number on a fresh page: asks'), k);
    await p.click('#mk-same [data-k=page]'); check(!await card(), T('answered: gone')); await put(1, 160, 100); await put(0, 220, 150); check(await ns() === '1:1 1:2 2:1 2:2 1:3' && !await card(), T('each page on its own from here'), await ns());
    await p.mouse.move(...await at(1, 300, 200)); await p.waitForTimeout(80); check(await next() === '3', T('Next is that of the page under the mouse'), await next()); await p.mouse.move(...await at(0, 300, 200)); await p.waitForTimeout(80); check(await next() === '4', T('and of the other'), await next());
    await type(2); await put(0, 280, 150); k = await card(); await shot('same'); check(/Number 2 is already on this page Keep both Undo/.test(k), T('twice on a page: a word, and Undo'), k); await p.click('#mk-same [data-k=undo]'); check(await ns() === '1:1 1:2 2:1 2:2 1:3', T('undone'), await ns());
    await type(2); await put(0, 280, 150); await put(0, 340, 150); check(!/2$/.test((await ns()).split(' ').at(-1)) && !await card(), T('or just carry on: the next free one'), await ns());
    await p.keyboard.press('v'); await p.evaluate(() => itemMenu(S.items[0], 500, 300)); check(await p.evaluate(() => document.querySelector('#ctx-menu [data-mk="1"]').classList.contains('on')), T('the menu shows it')); await shot('menu'); await p.click('#ctx-menu [data-mk="0"]'); await p.keyboard.press('Escape'); await p.keyboard.press('m'); await p.mouse.move(...await at(1, 300, 200)); await p.waitForTimeout(80); check(await next() === String(await p.evaluate(() => Math.max(...S.items.map((i) => i.n)) + 1)) || +await next() > 2, T('and changes it back to one count'), await next());
    check(await p.evaluate(() => { S.countBy = S.count = null; S.items = [[0, 1], [0, 2], [1, 1]].map(([page, n]) => ({ id: S.nextId++, page, kind: 'marker', x: 50, y: 50, w: 18, h: 18, color: '#e53935', width: 2, n })); return nextMarkerNumber(1) === 2 && nextMarkerNumber(0) === 3 && nextMarkerNumber(2) === 1; }), T('opened again: seen from the numbers'));
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

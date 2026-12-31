// Measure: which pages the scale is for (this page, all pages, some pages)
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'scalepages.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open()
for i in range(5):
  p=d.new_page(); p.draw_line((100,300),(400,300)); p.insert_text((72,80),'Sheet %d'%(i+1))
d.save(r'${f}')`]);
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: theme === 'light' ? 1280 : 420, height: 800 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const T = (s) => `${theme}: ${s}`, shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/scale_${theme}_${n}.png` }); };
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.length === 5 && S.pages[0].base); await p.waitForTimeout(300);
    await p.evaluate(() => setTool('measure')); await p.waitForFunction(() => MS.ready); const type = async (a, bb) => { await p.evaluate(() => msAskScale(0)); await p.click('#ms-type'); await p.click('#ms-sys [data-v=rat]'); await p.fill('#ms-a', a); await p.fill('#ms-b', bb); }, ks = () => p.evaluate(() => S.pages.map((_, i) => msScale(i)?.by || '-').join()), say = () => p.evaluate(() => (document.querySelector('#ms-to-say').hidden ? '' : document.querySelector('#ms-to-say').textContent)), set = async () => { await p.click('#ms-ok'); await p.waitForTimeout(100); };
    await type('1', '50'); check(await p.evaluate(() => MS.to === 'this' && document.querySelector('#ms-to .on').textContent === 'This page (1)' && document.querySelector('#ms-pages').hidden), T('starts on This page')); await shot('this'); await set(); check(await ks() === '1:50,-,-,-,-', T('this page only'), await ks());
    await type('1', '20'); await p.click('#ms-to [data-v=list]'); await p.fill('#ms-pages', '9'); check(/from 1 to 5/.test(await say()), T('a page that is not there'), await say()); await p.click('#ms-ok'); check(await p.isVisible('#dlg-ms') && await p.evaluate(() => document.activeElement.id === 'ms-pages' && document.querySelector('#ms-to-say').classList.contains('bad')), T('is not taken'));
    await p.fill('#ms-pages', '2-3, 5'); check(/Page 1, the one/.test(await say()), T('says that this page is not one of them'), await say()); await shot('list'); check(await p.evaluate(() => { const d = document.querySelector('#dlg-ms'); return d.scrollWidth <= d.clientWidth; }), T('fits the window')); await set(); check(await ks() === '1:50,1:20,1:20,-,1:20', T('some pages'), await ks());
    await p.evaluate(() => { S.items.push({ id: S.nextId++, page: 2, kind: 'measure', m: 'dist', points: [[100, 300], [400, 300]], unit: 'mm', k: S.ms.k[2].k, by: S.ms.k[2].by, color: '#1e88e5' }); changed(); });
    await type('1', '100'); await p.click('#ms-to [data-v=all]'); check(/^Pages 2.*5 already have a scale \(1:20\)/.test(await say()), T('says which pages have their own'), await say()); await shot('all'); await set(); check(await ks() === Array(5).fill('1:100').join() && await p.evaluate(() => S.items.at(-1).by === '1:100'), T('all pages, and what is measured follows'), await ks());
    // the length on the drawing: the choice is kept between the two windows
    await p.evaluate(() => msAskScale(0)); await p.click('#ms-to [data-v=all]'); await p.click('#ms-know'); await p.evaluate(() => msAskLength(0, 300)); check(await p.evaluate(() => document.querySelector('#ms-to .on').dataset.v === 'all'), T('by a known length: still All pages')); await p.fill('#ms-val', '3 m'); await set(); check(new Set((await ks()).split(',')).size === 1 && /from 3 m/.test(await ks()), T('set for all'), await ks());
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

// Pages: a tick box on every page, Select all / Clear, and Extract: the ticked pages in a new tab (not saved yet, the file stays as it is)
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
let fails = 0; const errs = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all(['light', 'dark'].map(async (theme) => {
    const c = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: process.env.QP_SHOTS ? 2 : 1 }), p = await c.newPage(), T = (s) => `${theme}: ${s}`; p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(9000);
    await require('./qpmsg')(p); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const shot = async (n) => { if (process.env.QP_SHOTS) { await p.addStyleTag({ content: '#toast{display:none!important}' }); await p.screenshot({ path: `${process.env.QP_SHOTS}/ex_${theme}_${n}.png` }); } }, soon = () => p.waitForTimeout(250);
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0]?.base); await soon();
    await p.evaluate(() => { QuickPDF.S.items.push({ id: 900, page: 2, kind: 'rect', x: 100, y: 100, w: 120, h: 60, color: '#e53935', width: 3 }); QuickPDF.changed(); });
    const ck = (i) => p.locator('#org-grid .org-ck').nth(i), on = () => p.evaluate(() => [...document.querySelectorAll('.org-card')].map((e, i) => (e.classList.contains('sel') && e.querySelector('.org-ck').getAttribute('aria-checked') === 'true' ? i + 1 : '')).join('')), list = () => p.evaluate(() => QuickPDF.S.list.map((e) => e.name).join('|'));
    await p.click('#b-pages'); await p.waitForTimeout(500); check(await on() === '' && await p.innerText('#org-all') === 'Select all', T('opens with nothing ticked')); await shot('open');
    await p.click('#org-extract'); check(!(await p.isVisible('#org-ins-menu')) && /Tick the pages first/.test(await p.innerText('#toast')), T('nothing ticked: Extract says so'));
    await ck(0).click(); await ck(4).click(); await ck(0).click(); await ck(2).click(); check(await on() === '35' && await p.innerText('#org-all') === 'Clear', T('ticked with plain clicks, the others stay'), await on());
    await p.click('#org-all'); const l = [await on()]; await p.click('#org-all'); l.push(await on()); await p.click('#org-all'); await ck(1).click(); await ck(3).click({ modifiers: ['Shift'] }); l.push(await on()); await p.click('#org-all'); await ck(2).focus(); await p.keyboard.press('Space'); l.push(await on()); check(l.join() === ',12345,234,3', T('Clear, Select all, Shift ticks all in between, and the space bar'), l.join());
    await ck(4).click(); await p.click('#org-extract'); await soon(); check(/Open in new tab/.test(await p.innerText('#org-ins-menu')) && /2 pages/.test(await p.innerText('#org-ins-menu')), T('two ways'), (await p.innerText('#org-ins-menu')).replace(/\s+/g, ' ')); await shot('menu');
    await p.click('#org-ins-menu [data-k=xtab]'); await p.waitForFunction(() => QuickPDF.S.pages.length === 2 && QuickPDF.S.pages[1]?.base && !document.querySelector('#busy.on')); await soon();
    const s = await p.evaluate(async () => { const { S } = QuickPDF; return [S.fileName, S.dirty, S.items.map((i) => i.kind + i.page).join(), document.body.classList.contains('organizing'), (await Promise.all(S.pages.map(async (g) => (await g.proxy.getTextContent()).items.map((t) => t.str).join('')))).join().replace(/[^\d,]/g, '')].join(' | '); });
    check(/^five \(pages 3,5\)\.pdf \| true \| rect0 \| false \|.*3.*,.*5/.test(s) && await list() === 'five.pdf|five (pages 3,5).pdf', T('a new tab with pages 3 and 5, markups still editable, not saved yet'), s); await shot('tab');
    await p.click('#tabs .tab[data-i="0"]'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0]?.base); await soon(); check(await p.evaluate(() => QuickPDF.S.items.length === 1 && QuickPDF.S.items[0].page === 2) && (await p.locator('#tabs .dot').count()) === 2, T('the file itself is as it was'));
    // pages turned here and not Done yet: they stay, the tab waits
    await p.click('#b-pages'); await p.waitForTimeout(500); await ck(1).click(); await p.click('#org-rr'); await p.click('#org-extract'); await p.click('#org-ins-menu [data-k=xtab]'); await p.waitForFunction(() => QuickPDF.S.list.length === 3 && !document.querySelector('#busy.on')); await soon();
    check(await p.evaluate(() => document.body.classList.contains('organizing') && QuickPDF.ORG.list[1].rot === 1 && QuickPDF.S.pages.length === 5), T('pages turned and not Done: Pages stays open, the tab waits')); await p.click('#org-done'); await p.waitForFunction(() => !QuickPDF.ORG.on); await soon();
    await p.click('#tabs .tab[data-i="2"]'); await p.waitForFunction(() => QuickPDF.S.pages.length === 1 && QuickPDF.S.pages[0]?.base); await soon(); check(await p.evaluate(() => QuickPDF.S.dirty && QuickPDF.S.pages[0].proxy.rotate === 90), T('and is there with its turn, not saved yet'));
    await c.close();
  }));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message.slice(0, 600)); process.exit(1); });

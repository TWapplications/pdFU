// "Find the fields for me": This page or All pages, in Make form and in the Form fields panel. Only shown when there are several pages.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', SH = process.env.QP_SHOTS;
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { chromium } = require('playwright'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  const src = [...require('fs').readFileSync(SP + 'ad_boxes.pdf')];
  const long = Buffer.from(await p.evaluate(async (a) => { const s = await PDFLib.PDFDocument.load(new Uint8Array(a)), d = await PDFLib.PDFDocument.create(); for (let i = 0; i < 3; i++) d.addPage((await d.copyPages(s, [0]))[0]); d.addPage(); return [...await d.save()]; }, src));
  const open = async (name) => { await p.setInputFiles('#file-input', { name, mimeType: 'application/pdf', buffer: long }); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.base, name); await p.waitForTimeout(500); };
  const idle = async () => { await p.waitForFunction(() => FORM.on && !document.querySelector('#busy').classList.contains('on')); await p.waitForTimeout(300); };
  const on = () => p.evaluate(() => [...new Set(S.items.filter(isField).map((i) => i.page + 1))].join()), n = () => p.evaluate(() => S.items.filter(isField).length);
  const shot = async (k) => { if (SH) for (const t of ['light', 'dark']) { await p.evaluate((t) => document.documentElement.classList.remove('light', 'dark') || document.documentElement.classList.add(t), t); await p.screenshot({ path: `${SH}/findscope_${k}_${t}.png` }); } };
  await open('long.pdf'); await p.click('#b-form'); await idle(); const sw = '#form-panel .fp-scope';
  check(await p.isChecked(sw + ' [value=all]') && /on every page/.test(await p.textContent('#form-panel')), 'starts on All pages');
  await p.evaluate(() => goToPage(1)); await p.waitForTimeout(300); await p.click(sw + ' label:has([value=one])'); check(/page you're looking at/.test(await p.textContent('#form-panel .fp-where')), 'the words under it follow'); await shot('form');
  await p.click('#fp-auto'); await idle(); const one = await n(); check(await on() === '2' && one >= 5 && /on page 2\./.test(await p.textContent('body')), 'This page: only page 2', one + ' on ' + await on());
  await p.click('#fp-auto'); await p.waitForTimeout(500); check(await n() === one, 'again: nothing twice'); check(/Nothing new was found on page 2/.test(await p.textContent('body')), 'and it says so'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(() => goToPage(2)); await p.waitForTimeout(300); check(await p.isChecked(sw + ' [value=one]'), 'the choice stays while you go through the file'); await p.click('#fp-auto'); await idle(); check(await on() === '2,3', 'next page added', await on());
  await p.click(sw + ' label:has([value=all])'); await p.click('#fp-auto'); await idle(); check(await on() === '2,3,1' || await on() === '1,2,3' , 'All pages: the rest too', await on()); check(await n() === one * 3, 'none twice', await n() + '');
  await p.click(sw + ' label:has([value=one])'); await p.evaluate(() => { cancelFormMode(); S.dirty = false; });
  await open('other.pdf'); await p.click('#side-tabs [data-side=fields]'); await p.waitForTimeout(300); check(await p.isChecked('#ff-scope [value=all]'), 'another file starts on All pages, in the side panel too');
  await p.evaluate(() => goToPage(1)); await p.click('#ff-scope label:has([value=one])'); await shot('panel'); await p.click('#ff-find'); await idle(); check(await on() === '2' && await p.isChecked(sw + ' [value=one]'), 'side panel: only page 2, and Make form shows the same choice', await on());
  await p.evaluate(() => { cancelFormMode(); S.dirty = false; }); await p.setInputFiles('#file-input', SP + 'ad_boxes.pdf'); await p.waitForFunction(() => S.fileName === 'ad_boxes.pdf' && S.pages[0]?.base); await p.waitForTimeout(500);
  check(await p.locator('#ff-scope .seg').count() === 0, 'one page: no choice to make (panel)'); await p.click('#ff-find'); await idle(); check(await p.locator(sw).count() === 0 && await n() === one, 'one page: no choice in Make form, all found');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

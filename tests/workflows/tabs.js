// Several documents at once: each tab keeps its unsaved work (markups, undo, a password) when you switch away,
// opening more files while something is unsaved adds tabs instead of asking to throw work away, and every tab
// with unsaved work has its own recovery copy. Uses five.pdf, extra.pdf and chain_src.pdf (password chain1).
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/';
fs.mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const newPage = async () => {
    const p = await ctx.newPage(); p.errs = []; p.dialogs = [];
    p.on('pageerror', (e) => p.errs.push(e.message));
    p.on('dialog', (d) => { p.dialogs.push(d.message().slice(0, 80)); d.accept(); });
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); return p;
  };
  let p = await newPage();
  const settle = () => p.waitForTimeout(1500);
  const texts = () => p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'text').map((i) => i.text));
  const addText = async (t, dy = 0) => { await p.evaluate(() => QuickPDF.setTool('text')); const r = await p.locator('.page').first().boundingBox(); await p.mouse.click(r.x + 120, r.y + 90 + dy); await p.keyboard.type(t); await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
  const tabs = () => p.evaluate(() => [...document.querySelectorAll('#tablist .tab')].map((t) => (t.classList.contains('cur') ? '*' : '') + t.querySelector('.nm').textContent + (t.querySelector('.dot') ? '●' : '')));
  const go = async (i) => { await p.click(`#tablist .tab[data-i="${i}"] .nm`); await settle(); };

  console.log('== opening another file never closes the ones you have');
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await settle();
  let pick = p.waitForEvent('filechooser'); await p.click('#b-open'); await (await pick).setFiles(SP + 'extra.pdf'); await settle();
  check(JSON.stringify(await tabs()) === JSON.stringify(['five', '*extra']), 'Open: a new tab beside it', (await tabs()).join(' '));
  await p.evaluate(async () => { const b = await QuickPDF.S.pdf.getData(), dt = new DataTransfer(); dt.items.add(new File([b], 'dropped.pdf', { type: 'application/pdf' })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }); await settle();
  check(JSON.stringify(await tabs()) === JSON.stringify(['five', 'extra', '*dropped']), 'dragged in: the same', (await tabs()).join(' '));
  await p.close(); p = await newPage();

  console.log('== two files, both edited');
  await p.setInputFiles('#file-input', [SP + 'five.pdf', SP + 'extra.pdf']); await p.waitForFunction(() => QuickPDF.S.pages.length); await settle();
  await addText('ALPHA'); await addText('ALPHA2', 150);
  await go(1);
  check(p.dialogs.length === 0, 'switching away from unsaved work asks nothing', p.dialogs.join(' | '));
  check(JSON.stringify(await texts()) === '[]', 'the other tab opens clean');
  await addText('BETA');
  check(JSON.stringify(await tabs()) === JSON.stringify(['five●', '*extra●']), 'both tabs show the unsaved dot', (await tabs()).join(' '));
  await go(0);
  check(JSON.stringify(await texts()) === '["ALPHA","ALPHA2"]', 'back on the first tab: its markups are there', (await texts()).join(','));
  await p.evaluate(() => QuickPDF.setTool('select')); await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  check(JSON.stringify(await texts()) === '["ALPHA"]', 'and its undo history still works');
  await go(1);
  check(JSON.stringify(await texts()) === '["BETA"]', 'the second tab kept its own work');

  console.log('== opening a password-protected file while work is unsaved');
  await p.setInputFiles('#file-input', SP + 'chain_src.pdf'); await p.waitForSelector('#dlg-pass[open]', { timeout: 15000 });
  await p.fill('#pass-input', 'chain1'); await p.click('#pass-ok'); await p.waitForFunction(() => QuickPDF.S.lock, null, { timeout: 20000 }); await settle();
  check((await tabs()).length === 3 && p.dialogs.length === 0, 'it opens as a third tab, nothing lost or asked', (await tabs()).join(' '));
  await addText('GAMMA');
  await go(0); await go(2);
  check(!!(await p.evaluate(() => QuickPDF.S.lock)) && JSON.stringify(await texts()) === '["GAMMA"]', 'back on it: still protected, its markup there');
  const dl = p.waitForEvent('download', { timeout: 60000 }); await p.click('#b-file'); await p.click('#b-saveas'); const d = await dl; const f = OUT + 'tabs_locked.pdf'; await d.saveAs(f); await settle();
  const enc = execFileSync('python3', ['-c', 'import sys,pypdf;print(pypdf.PdfReader(sys.argv[1]).is_encrypted)', f]).toString().trim();
  check(enc === 'True', 'saved from its tab, it is still password-protected');

  console.log('== a crash: every tab with unsaved work comes back');
  await go(1); await p.waitForTimeout(1800);           // its recovery copy is written a moment after the last change
  const n = (await tabs()).filter((t) => t.includes('●')).length;
  await p.close();
  p = await newPage(); await p.waitForTimeout(2500);
  const rec = await p.evaluate(() => [...document.querySelectorAll('#rec-list .rec-item b')].map((b) => b.textContent));
  check(rec.length === n && rec.includes('five.pdf') && rec.includes('extra.pdf'), `the recovery list offers each unsaved tab (${n})`, rec.join(', '));
  await p.click('#rec-list [data-rec]'); await settle();
  const first = await texts();
  check(first.length > 0, 'recovering one brings its markups back', first.join(','));
  if (await p.evaluate(() => document.querySelector('#dlg-recover').open)) { await p.click('#rec-list [data-rec]'); await settle(); }
  check((await tabs()).length === 2 && p.dialogs.length === 0, 'recovering the next one adds a tab and keeps the first', (await tabs()).join(' '));

  console.log('== closing a tab with unsaved work asks');
  const before = p.dialogs.length;
  await p.click('#tablist .tab:not(.cur) .x'); await p.waitForTimeout(500);
  check(p.dialogs.length === before + 1 && /Unsaved changes[^]*not saved/.test(p.dialogs.at(-1) || ''), 'closing a background tab with changes asks first', p.dialogs.at(-1));

  console.log('== another tab while the previews of the last one are still being drawn');
  const q = await ctx.newPage(); await q.goto(BASE); await q.waitForFunction(() => window.QuickPDF && window.PDFLib); await q.evaluate(() => document.querySelector('#dlg-recover')?.close());
  await q.setInputFiles('#file-input', [SP + 'extra.pdf', SP + 'five.pdf']); await q.waitForFunction(() => S.pages.length && S.list.length === 2 && !isBusy()); await q.waitForTimeout(1500);
  const drawn = await q.evaluate(async () => {
    await openEntry(S.list.findIndex((e) => e.name === 'extra.pdf')); await sleep(800);
    const pg = S.pages[0]; pg.thumb.canvas = null; pg.proxy.render = () => ({ promise: sleep(2000), cancel() {} }); setThumbsShown(true); thumbQueue.add(pg); pumpThumbs();
    await openEntry(S.list.findIndex((e) => e.name === 'five.pdf')); const early = thumbBusy; await sleep(3500); return [early, S.fileName, thumbsEl.querySelectorAll('canvas').length];
  });
  check(drawn[0] && drawn[1] === 'five.pdf' && drawn[2] >= 4, 'its own previews are drawn all the same', drawn.join()); await q.close();

  check(!p.errs.length, 'no page errors ' + p.errs.join(' | '));
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

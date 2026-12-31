// After a crash, the recovered work keeps its Undo and Redo history: Undo steps back through the edits made
// before the crash, Redo steps forward again; it goes back through the last change to the file itself (pages, OCR), not further.
const { chromium } = require('playwright');
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const box = (id, page) => ({ id, page, kind: 'rect', x: 60 + id, y: 80, w: 60, h: 30, color: '#e53935', width: 2 });
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 850 } });
  let p = await ctx.newPage(), errs = [];
  const hook = (pg) => { pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => d.accept().catch(() => {})); };
  hook(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0]?.base);
  // three boxes, one at a time, then undo the third (so there is something to redo)
  for (const id of [701, 702, 703]) { await p.evaluate((it) => { QuickPDF.S.undo.push(JSON.stringify(QuickPDF.S.items)); QuickPDF.S.redo = []; QuickPDF.S.items.push(it); QuickPDF.changed(); }, box(id, 0)); }
  await p.click('#b-undo'); await p.waitForTimeout(2500);         // the recovery copy gets written
  const before = await p.evaluate(() => [QuickPDF.S.items.map((i) => i.id).join(','), QuickPDF.S.undo.length, QuickPDF.S.redo.length]);
  await p.close({ runBeforeUnload: false });                     // like a force quit
  p = await ctx.newPage(); hook(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(2000);
  check(await p.evaluate(() => document.querySelector('#dlg-recover')?.open), 'next start offers the work back');
  await p.click('#dlg-recover [data-rec]'); await p.waitForTimeout(2500);
  const st = () => p.evaluate(() => [QuickPDF.S.items.map((i) => i.id).join(','), QuickPDF.S.undo.length, QuickPDF.S.redo.length, document.querySelector('#b-undo').disabled, document.querySelector('#b-redo').disabled]);
  const after = await st();
  check(after[0] === '701,702' && after[1] === before[1] && after[2] === 1 && !after[3] && !after[4], 'recovered with its Undo and Redo history (both buttons on)', JSON.stringify([before, after]));
  await p.click('#b-redo'); await p.waitForTimeout(200);
  check((await st())[0] === '701,702,703', 'Redo brings back the step undone before the crash', (await st())[0]);
  await p.click('#b-undo'); await p.click('#b-undo'); await p.click('#b-undo'); await p.waitForTimeout(200);
  check((await st())[0] === '', 'Undo steps back through the edits made before the crash', JSON.stringify(await st()));
  // a page change: the history kept stops there
  await p.evaluate((it) => { QuickPDF.S.undo.push(JSON.stringify(QuickPDF.S.items)); QuickPDF.S.items.push(it); QuickPDF.changed(); }, box(704, 0));
  await p.click('#b-pages'); await p.waitForTimeout(600);
  await p.click('#org-grid [data-ins="5"]'); await p.click('#org-ins-menu [data-k="blank"]'); await p.click('#org-done'); await p.waitForTimeout(1500);
  await p.evaluate((it) => { QuickPDF.S.undo.push(JSON.stringify(QuickPDF.S.items)); QuickPDF.S.redo = []; QuickPDF.S.items.push(it); QuickPDF.changed(); }, box(705, 1));
  await p.waitForTimeout(2500);
  await p.close({ runBeforeUnload: false });
  p = await ctx.newPage(); hook(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(2000);
  await p.click('#dlg-recover [data-rec]'); await p.waitForTimeout(2500);
  const s2 = await st();
  check(s2[0] === '704,705' && s2[1] === 3 && (await p.evaluate(() => QuickPDF.S.pages.length)) === 6, 'after a page change: pages kept, and the history goes through it', JSON.stringify(s2));
  await p.click('#b-undo'); await p.click('#b-undo'); await p.waitForTimeout(1200); check((await st())[0] === '704' && (await p.evaluate(() => QuickPDF.S.pages.length)) === 5, 'Undo takes the page change back', JSON.stringify(await st()));
  await p.click('#b-redo'); await p.waitForTimeout(1200); check((await p.evaluate(() => QuickPDF.S.pages.length)) === 6, 'and Redo does it again');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

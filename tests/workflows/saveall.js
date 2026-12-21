// Save all: with unsaved changes in more than one tab, a "Save all (n)" button appears in the tab bar; it saves
// each in turn (Ctrl+Alt+S too) and comes back to the tab you were on.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 820 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  for (const n of ['A.pdf', 'B.pdf', 'C.pdf']) await p.evaluate(async ([n, data]) => { const h = await (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }), w = await h.createWritable(); await w.write(new Uint8Array(data)); await w.close(); }, [n, [...fs.readFileSync(SP + 'five.pdf')]]);
  await p.evaluate(async () => { const d = await navigator.storage.getDirectory(); await QuickPDF.openFiles(await Promise.all(['A.pdf', 'B.pdf', 'C.pdf'].map(async (n) => ({ handle: await d.getFileHandle(n), name: n })))); });
  await p.waitForTimeout(800);
  const mark = (id) => p.evaluate((id) => { QuickPDF.S.items.push({ id, page: 0, kind: 'rect', x: 100, y: 100, w: 50, h: 30, color: '#e53935', width: 2 }); QuickPDF.changed(); }, id);
  await mark(801);                                             // A changed
  check(!(await p.$('#tab-saveall')), 'no Save all with only one file changed');
  await p.evaluate(() => QuickPDF.nextFile(1)); await p.waitForTimeout(800); await p.evaluate(() => QuickPDF.nextFile(1)); await p.waitForTimeout(800);
  await mark(803);                                             // C changed; B untouched; now on C
  await p.evaluate(() => QuickPDF.nextFile(-1)); await p.waitForTimeout(800);   // on B
  const btn = await p.textContent('#tab-saveall').catch(() => '');
  check(btn === 'Save all (2)', 'Save all (2) appears', btn);
  await p.keyboard.press('Control+Alt+s'); await p.waitForTimeout(4000);
  const st = await p.evaluate(() => ({ on: QuickPDF.S.fileName, dirty: QuickPDF.S.dirty, stash: QuickPDF.S.list.map((e) => !!e.stash), btn: !!document.querySelector('#tab-saveall') }));
  check(!st.dirty && st.stash.every((x) => !x) && !st.btn, 'both saved; the button goes', JSON.stringify(st));
  check(st.on === 'B.pdf', 'back on the tab you were on', st.on);
  const saved = await p.evaluate(async () => { const out = {}; const d = await navigator.storage.getDirectory();
    for (const n of ['A.pdf', 'B.pdf', 'C.pdf']) { const s = new TextDecoder('latin1').decode(new Uint8Array(await (await (await d.getFileHandle(n)).getFile()).arrayBuffer())); out[n] = /QuickPDF/.test(s); } return out; });
  check(saved['A.pdf'] && saved['C.pdf'] && !saved['B.pdf'], 'A and C written, B left alone', JSON.stringify(saved));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

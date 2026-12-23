// Closing a file with unsaved changes: a heading, the file's name, and three clear ways on (save, don't save, cancel);
// also for a tab in the background.
const { chromium } = require('playwright'); const path = require('path');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage(), errs = [], fx = (n) => path.join(__dirname, 'fixtures', n);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { window.saved = []; window.refuse = false;       // a Save window that says yes, or Cancel
    window.showSaveFilePicker = async (o) => { if (window.refuse) throw new DOMException('x', 'AbortError'); saved.push(o.suggestedName); const n = o.suggestedName, parts = [];
      return { kind: 'file', name: n, isSameEntry: async () => false, queryPermission: async () => 'granted', requestPermission: async () => 'granted', getFile: async () => new File(parts, n), createWritable: async () => { parts.length = 0; return { write: async (x) => { parts.push(x); }, close: async () => {}, abort: async () => {} }; } }; }; });
  await p.goto(URL); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', [fx('five.pdf'), fx('v1.pdf')]); await p.waitForFunction(() => document.querySelectorAll('.tab').length === 2 && QuickPDF.S.pages.length); await p.waitForTimeout(500);
  const draw = async () => { await p.evaluate(() => QuickPDF.setTool('rect')); const r = await p.locator('.page').first().boundingBox(); await p.mouse.move(r.x + 60, r.y + 160); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + 260, { steps: 3 }); await p.mouse.up(); await p.waitForFunction(() => QuickPDF.S.dirty); };
  const x = async (i) => { await p.evaluate((k) => document.querySelectorAll('.tab')[k].querySelector('.x').click(), i); await p.waitForSelector('#dlg-msg[open]'); };
  const st = () => p.evaluate(() => ({ tabs: document.querySelectorAll('.tab').length, name: QuickPDF.S.fileName, dirty: QuickPDF.S.dirty, saved: saved.join(), open: document.querySelector('#dlg-msg').open }));
  await draw(); await x(0);
  const m = await p.evaluate(() => [...document.querySelectorAll('#dlg-msg h2, #dlg-msg .m-text, #dlg-msg .m-text b, #dlg-msg .row button')].map((e) => e.innerText.trim()).join(' | '));
  check(m === 'Unsaved changes | five.pdf has changes that are not saved. | five.pdf | Close without saving | Cancel | Save and close', 'a heading, the file, three choices', m);
  await p.click('#msg-cancel'); await p.waitForTimeout(200); let s = await st(); check(s.tabs === 2 && s.dirty && !s.saved, 'Cancel: nothing changes', JSON.stringify(s));
  await p.evaluate(() => { refuse = true; }); await x(0); await p.click('#msg-ok'); await p.waitForTimeout(700); s = await st(); check(s.tabs === 2 && s.dirty, 'Save, then Cancel in the Save window: it stays open', JSON.stringify(s));
  await p.evaluate(() => { refuse = false; document.querySelectorAll('.tab')[1].click(); }); await p.waitForFunction(() => QuickPDF.S.fileName === 'v1.pdf'); await p.waitForTimeout(300);
  await x(0); await p.click('#msg-ok'); await p.waitForFunction(() => document.querySelectorAll('.tab').length === 1, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300);
  s = await st(); check(s.tabs === 1 && s.name === 'v1.pdf' && s.saved === 'five.pdf' && !s.dirty, 'a tab in the background: saved, closed, and back to where you were', JSON.stringify(s));
  await draw(); await x(0); await p.click('#msg-other'); await p.waitForTimeout(600); s = await st(); check(s.tabs === 0 && s.saved === 'five.pdf', 'Close without saving: closed, not saved', JSON.stringify(s));
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

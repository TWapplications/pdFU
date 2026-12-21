// Words still being typed are unsaved work: opening another file (Open, Edge's file picker) or switching tabs
// while a text box or an Edit text line is open keeps them, in their own tab, without asking to save.
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const bytes = [...fs.readFileSync(SP + 'extra.pdf')];
  const page = async () => {
    const c = await b.newContext({ viewport: { width: 1366, height: 800 } });
    await c.addInitScript((bytes) => { window.showOpenFilePicker = async () => { const f = new File([new Uint8Array(bytes)], 'extra.pdf', { type: 'application/pdf' });
      return [{ kind: 'file', name: 'extra.pdf', getFile: async () => f, isSameEntry: async () => false, queryPermission: async () => 'prompt', requestPermission: async () => 'granted' }]; }; }, bytes);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.msgs = [];
    await require('./qpmsg')(p); p.on('dialog', (d) => { p.msgs.push(d.message()); d.dismiss(); });
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
    p.box = await p.locator('.page').first().boundingBox(); p.ctx = c; return p;
  };
  const tabs = (p) => p.evaluate(() => [...document.querySelectorAll('#tabs .tab')].map((t) => t.textContent.trim()).join(' | '));
  const typeBox = async (p) => { await p.evaluate(() => QuickPDF.setTool('text')); await p.mouse.click(p.box.x + 200, p.box.y + 60); await p.keyboard.type('still typing'); };

  console.log('== Open (file picker) while a text box is open');
  let p = await page(); await typeBox(p);
  await p.click('#b-open'); await p.waitForTimeout(2000);
  check(/^●five/.test(await tabs(p)) && /extra/.test(await tabs(p)), 'the edited file keeps its own tab with the dot', await tabs(p));
  check(!p.msgs.length, 'no save-or-lose question', p.msgs.join(' / '));
  await p.evaluate(() => QuickPDF.nextFile(-1)); await p.waitForTimeout(1500);
  check(await p.evaluate(() => QuickPDF.S.items.some((it) => it.text === 'still typing')), 'the typed words are there when going back');
  await p.ctx.close();

  console.log('== clicking another tab while a text box is open');
  p = await page(); await p.click('#tab-add'); await p.waitForTimeout(2000);   // the + tab adds a file and keeps this one
  await p.evaluate(() => QuickPDF.nextFile(-1)); await p.waitForTimeout(1500);
  p.box = await p.locator('.page').first().boundingBox(); await typeBox(p);
  await p.locator('#tabs .tab').nth(1).click(); await p.waitForTimeout(1500);
  check(await p.evaluate(() => QuickPDF.S.fileName) === 'extra.pdf', 'clicking the other tab moved there');
  check(/^●five/.test(await tabs(p)), 'the first tab shows unsaved changes', await tabs(p));
  await p.keyboard.press('Control+PageUp'); await p.waitForTimeout(1500);
  check(await p.evaluate(() => QuickPDF.S.items.some((it) => it.text === 'still typing')), 'the typed words came back with the tab');
  await p.ctx.close();

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

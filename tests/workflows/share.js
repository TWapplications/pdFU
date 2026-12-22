// More ▾ → Share: the file with its changes goes to the browser's Share window (Windows: Outlook, Mail, Teams,
// Nearby sharing). The test browser has no Share window, so navigator.share is a stand-in that keeps the file.
// Hidden where files can't be shared; unapplied Redact boxes ask first; a slow build gets a one-click "Share".
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const open = async (p, f) => { await p.setInputFiles('#file-input', SP + f); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500); };
const share = async (p) => { await p.click('#b-more'); await p.click('#mm-share'); };
(async () => {
  const b = await chromium.launch(), errs = [];
  // 1. a browser that can't share files: no Share item
  let p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true }); });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  check(await p.locator('#mm-share').evaluate((e) => e.hidden), 'no Share item where the browser cannot share files');
  await p.close();

  p = await b.newPage({ viewport: { width: 1280, height: 860 } });
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.addInitScript(() => {
    window.__shares = []; window.__shareMode = 'ok';
    Object.defineProperty(Navigator.prototype, 'canShare', { value: (d) => !!d?.files?.length, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (d) => {
      const m = window.__shareMode; window.__shareMode = 'ok';
      if (m === 'deny') throw new DOMException('needs a click', 'NotAllowedError');
      if (m === 'abort') throw new DOMException('closed', 'AbortError');
      const f = d.files[0]; window.__shares.push({ name: f.name, type: f.type, title: d.title, text: new TextDecoder('latin1').decode(await f.arrayBuffer()) });
    } });
  });
  const dialogs = []; p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  check(!(await p.locator('#mm-share').evaluate((e) => e.hidden)), 'the Share item is in More ▾ where files can be shared');
  await open(p, 'v1.pdf');

  // 2. with a change: the shared file has it, and the user is told the file itself isn't saved
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 'sh1', kind: 'text', page: 0, x: 80, y: 80, w: 200, h: 20, text: 'SHARED NOTE', size: 14, color: '#000' }); QuickPDF.changed(); });
  await share(p); await p.waitForFunction(() => window.__shares.length === 1);
  let s = await p.evaluate(() => window.__shares[0]);
  check(s.name === 'v1.pdf' && s.type === 'application/pdf' && s.title === 'v1.pdf', 'shares one PDF named like the file', `${s.name} ${s.type}`);
  const items = await p.evaluate(async (t) => { const b = Uint8Array.from(t, (c) => c.charCodeAt(0)); const d = await PDFLib.PDFDocument.load(b, { updateMetadata: false });
    const info = d.context.lookup(d.context.trailerInfo.Info); const v = [...info.dict].find(([k]) => /QuickPDF/.test(k.toString()))?.[1];
    return v ? JSON.parse(v.decodeText()).items.map((i) => i.text || i.kind) : []; }, s.text);
  check(s.text.startsWith('%PDF') && items.includes('SHARED NOTE'), 'the shared file is a PDF with the change in it', items.join(','));
  check(/not saved yet/.test(await p.locator('#status').textContent()), 'says the file on the computer is not saved yet');
  check(await p.evaluate(() => QuickPDF.S.dirty), 'sharing does not mark the file saved');

  // 3. closing the Share window: nothing else happens
  const before = dialogs.length;
  await p.evaluate(() => { window.__shareMode = 'abort'; }); await share(p); await p.waitForTimeout(600);
  check(dialogs.length === before && (await p.evaluate(() => window.__shares.length)) === 1, 'closing the Share window shows no error');

  // 4. the browser wants a fresh click: one "Ready to share" card, then it shares
  await p.evaluate(() => { window.__shareMode = 'deny'; }); await share(p);
  await p.waitForFunction(() => window.__shares.length === 2, null, { timeout: 15000 });
  check(dialogs.slice(before).some((m) => /Ready to share/.test(m)), 'a slow build gets a one-click Share card', dialogs.slice(before).join(' | '));

  // 5. unapplied Redact boxes ask first; Cancel shares nothing
  await p.evaluate(() => { QuickPDF.S.items.push({ id: 'rx1', kind: 'redact', page: 0, x: 100, y: 200, w: 120, h: 14, color: '#000' }); QuickPDF.changed(); });
  await share(p); await p.waitForSelector('#dlg-redact[open]');
  check(true, 'Redact boxes ask before sharing');
  await p.click('#redact-cancel'); await p.waitForTimeout(500);
  check((await p.evaluate(() => window.__shares.length)) === 2, 'Cancel shares nothing');

  // 6. Help lists it
  await p.keyboard.press('Escape'); await p.click('#b-help'); await p.fill('#help-q', 'share');
  check(await p.locator('#help .h-feat:not(.h-hide) summary', { hasText: 'Share' }).isVisible(), 'Help finds Share');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

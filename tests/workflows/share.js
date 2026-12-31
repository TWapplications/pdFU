// File ▾ → Share: the file with its changes goes to the browser's Share window (Windows: Outlook, Mail, Teams,
// Nearby sharing). The test browser has no Share window, so navigator.share is a stand-in that keeps the file.
// Hidden where files can't be shared; words still under a Redact or Whiteout box are asked about every time; a slow build gets a one-click "Share".
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const open = async (p, f) => { await p.setInputFiles('#file-input', SP + f); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500); };
const share = async (p) => { await p.click('#b-file'); await p.click('#mm-share'); };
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
      const f = d.files[0], u = new Uint8Array(await f.arrayBuffer()); let text = ''; for (let i = 0; i < u.length; i += 8192) text += String.fromCharCode(...u.subarray(i, i + 8192));   // byte for byte ('latin1' decoding is not)
      window.__shares.push({ name: f.name, type: f.type, title: d.title, text });
    } });
  });
  const dialogs = []; p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  check(!(await p.locator('#mm-share').evaluate((e) => e.hidden)), 'the Share item is in File ▾ where files can be shared');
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

  // 5. something still there under a Redact or Whiteout box: asked every time, and the redacted copy is really clean
  const words = (k) => p.evaluate(async (k) => { const b = Uint8Array.from(window.__shares[k].text, (c) => c.charCodeAt(0)), d = await QuickPDF.S.pdfjs.getDocument(QuickPDF.docParams(b)).promise; return (await (await d.getPage(1)).getTextContent()).items.map((i) => i.str).join(' '); }, k);
  const count = () => p.evaluate(() => window.__shares.length);
  const box = (kind, r) => p.evaluate(([kind, r]) => { QuickPDF.S.items = QuickPDF.S.items.filter((i) => i.id !== 'cov'); QuickPDF.S.items.push({ id: 'cov', kind, page: 0, ...r, color: kind === 'redact' ? '#000000' : '#ffffff' }); QuickPDF.changed(); }, [kind, r]);
  const first = await p.evaluate(async () => { const S = QuickPDF.S, t = (await S.pages[0].proxy.getTextContent()).items.find((i) => i.str.trim().length > 4), h = Math.hypot(t.transform[2], t.transform[3]); return { str: t.str, r: { x: t.transform[4] - 2, y: S.pages[0].h - t.transform[5] - h, w: t.width + 4, h: h * 1.4 } }; });
  for (const kind of ['redact', 'whiteout']) {
    await box(kind, first.r);
    let n = await count();
    await share(p); await p.waitForSelector('#dlg-sharecov[open]', { timeout: 5000 });
    check((await p.locator('#sharecov-what').textContent()).toLowerCase().startsWith(kind), `${kind} over words: asks before sharing`);
    await p.click('#sharecov-cancel'); await p.waitForTimeout(300);
    check((await count()) === n, `${kind}: Cancel shares nothing`);
    await p.evaluate(() => { QuickPDF.S.redactOk = new Set(['cov']); });              // already chosen when saving: "Save with the words still in"
    await share(p); await p.waitForSelector('#dlg-sharecov[open]', { timeout: 5000 }); await p.click('#sharecov-plain'); await p.waitForFunction((n) => window.__shares.length === n + 1, n);
    check((await words(n)).includes(first.str), `${kind}: "with it still in" shares the file as it is`);
    await share(p); await p.waitForSelector('#dlg-sharecov[open]', { timeout: 5000 });
    check(true, `${kind}: asks again the next time, also after saving with the words in`);
    await p.click('#sharecov-red'); await p.waitForFunction((n) => window.__shares.length === n + 2, n, { timeout: 60000 });
    const w = await words(n + 1), sh = await p.evaluate((k) => window.__shares[k], n + 1);
    check(/carrier/.test(w) && !w.includes(first.str) && !w.includes(first.str.trim().split(' ')[0]) && !sh.text.includes(first.str) && sh.name === 'v1 (redacted).pdf', `${kind}: the redacted copy still has the other words, not the covered ones`, `${sh.name}: ${w.slice(0, 60)}`);
  }
  // a whiteout over empty paper hides nothing: no question
  await box('whiteout', { x: 5, y: 5, w: 30, h: 20 });
  { const n = await count(); await share(p); await p.waitForFunction((n) => window.__shares.length === n + 1, n, { timeout: 8000 }).catch(() => {}); check((await count()) === n + 1, 'Whiteout over empty paper shares without a question'); }

  // 5b. signed: asks whether the signature should be fixed in place
  { const q = await b.newPage({ viewport: { width: 1280, height: 860 } }); q.on('pageerror', (e) => errs.push(e.message));
    await q.addInitScript(() => { window.sent = []; Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (d) => { sent.push([d.files[0].name, [...new Uint8Array(await d.files[0].arrayBuffer())]]); } }); });
    await q.goto(BASE + '/'); await q.waitForFunction(() => window.QuickPDF && window.PDFLib); await open(q, 'v1.pdf');
    await q.evaluate(() => { S.items.push({ id: S.nextId++, kind: 'signature', page: 0, x: 100, y: 500, w: 150, h: 50, strokes: [[[0, .5], [.5, .1], [1, .6]]], color: '#1a237e', width: 2 }, { id: S.nextId++, kind: 'note', page: 0, x: 20, y: 20, w: 20, h: 20, text: 'hello', author: 'A', time: Date.now() }); changed(); });
    const kinds = (k) => q.evaluate(async (k) => { const m = await readMarks(await S.pdfjs.getDocument(docParams(new Uint8Array(sent[k][1]))).promise, new Uint8Array(sent[k][1])); return m.items.map((i) => i.kind).sort().join(); }, k), go = async (btn, tick) => { await share(q); await q.waitForSelector('#dlg-msg[open]'); if (tick) await q.check('#msg-check'); const n = await q.evaluate(() => sent.length); await q.click(btn); if (btn !== '#msg-cancel') await q.waitForFunction((n) => sent.length === n + 1, n); };
    await share(q); await q.waitForSelector('#dlg-msg[open]'); check(await q.textContent('#msg-title') === 'This file is signed', 'signed: asks before sharing'); if (process.env.QP_SHOTS) for (const t of ['dark', 'light']) { await q.evaluate((t) => document.documentElement.classList.toggle('light', t === 'light'), t); await q.waitForTimeout(200); await q.screenshot({ path: `${process.env.QP_SHOTS}/sharesigned_${t}.png` }); }
    await q.click('#msg-cancel'); await q.waitForTimeout(300); check(await q.evaluate(() => sent.length) === 0, 'Cancel shares nothing');
    await go('#msg-ok'); check(await kinds(0) === '' && await q.evaluate(() => sent[0][0]) === 'v1 (non-editable).pdf', 'the non-editable copy: nothing in it can be picked up', await kinds(0));
    await go('#msg-ok', true); { const has = (k) => q.evaluate(async (k) => (await (await (await S.pdfjs.getDocument(docParams(new Uint8Array(sent[k][1]))).promise).getPage(1)).getAnnotations()).filter((x) => x.subtype === 'Text').length, k), h = [await has(0), await has(1)].join(); check(h === '0,1' && !/sig/.test(await kinds(1)), 'comments: left out, or kept when ticked', h); } await go('#msg-other'); check(await kinds(2) === 'note,signature' && await q.evaluate(() => sent[2][0]) === 'v1.pdf', 'or as it is', await kinds(2));
    check(await q.evaluate(() => S.items.length) === 2, 'the open file keeps its signature'); await q.close(); }

  // 6. Help lists it
  await p.keyboard.press('Escape'); await p.click('#b-help'); await p.fill('#help-q', 'share');
  check(await p.locator('#help .h-feat:not(.h-hide) summary', { hasText: 'Share' }).isVisible(), 'Help finds Share');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

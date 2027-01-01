// Changes to the file itself (OCR, pages) are in the Edits list until saved, also after a recovery, and Undo still takes them back there
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1300, height: 850 }, colorScheme: 'light', acceptDownloads: true, deviceScaleFactor: process.env.QP_SHOTS ? 2 : 1 });
  const start = async () => { const p = await cx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept().catch(() => {})); await require('./qpmsg')(p); await p.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); return p; };
  const shot = async (p, n) => { if (process.env.QP_SHOTS) for (const t of ['light', 'dark']) { await p.evaluate((t) => { document.documentElement.classList.toggle('dark', t === 'dark'); document.documentElement.classList.toggle('light', t === 'light'); }, t); await p.waitForTimeout(150); await p.screenshot({ path: `${process.env.QP_SHOTS}/${n}_${t}.png` }); } };
  const list = (p) => p.evaluate(() => { if (!editsOpen()) document.querySelector('#b-edits').onclick(); renderEdits(); return document.querySelector('#ed-list').innerText.replace(/\s+/g, ' ').trim(); });
  const pill = (p) => p.evaluate(() => document.querySelector('#b-edits').innerText.replace(/\s+/g, ' ').trim()), letters = (p, i = 0) => p.evaluate(async (i) => (await S.pages[i].proxy.getTextContent()).items.map((t) => t.str).join('').length, i);
  const st = (p) => p.evaluate(() => ({ dirty: S.dirty, undo: S.undo.length, redo: S.redo.length, n: S.pages.length })), recover = async () => { const p = await start(); await p.waitForSelector('#dlg-recover[open]', { timeout: 8000 }); return p; };
  let p = await start(); await p.setInputFiles('#file-input', SP + 'scan.pdf'); await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(500); check(!(await letters(p)), 'a scan, no words yet');
  await p.click('#b-ocr'); await p.waitForSelector('#dlg-ocr[open]'); await p.waitForTimeout(500); await p.click('#dlg-ocr input[value=this]'); await p.click('#ocr-ok'); await p.waitForFunction(() => S.undo.length === 1 && !document.querySelector('#dlg-ocr[open]'), null, { timeout: 90000 }); await p.waitForTimeout(500);
  let l = await list(p); check(/In the PDF itself 1 Text read by OCR Page 1 · \d+ words?/i.test(l) && (await pill(p)) === '1 edit', 'OCR is in the Edits list, and counted', l + ' / ' + (await pill(p))); await shot(p, 'made');
  await p.waitForTimeout(3000); await p.close({ runBeforeUnload: false });

  // the restart
  p = await recover(); check(/text read by OCR/.test(await p.innerText('#rec-list')), 'the recovery card says what it was', (await p.innerText('#rec-list')).replace(/\s+/g, ' ')); await p.click('#dlg-recover [data-rec]'); await p.waitForTimeout(2500);
  l = await list(p); let s = await st(p); check(/Text read by OCR/.test(l) && (await pill(p)) === '1 edit' && s.dirty && (await letters(p)) > 20, 'recovered: still in the list', l); check(s.undo === 1 && !(await p.isDisabled('#b-undo')), 'and Undo is there', JSON.stringify(s));
  await p.click('#b-undo'); await p.waitForTimeout(1500); s = await st(p); check(!(await letters(p)) && !s.dirty && s.redo === 1, 'Undo takes the words out, and nothing is unsaved any more', JSON.stringify(s)); check(!/OCR/.test(await list(p)), 'nor listed');
  await p.click('#b-redo'); await p.waitForTimeout(1500); check((await letters(p)) > 20 && /Text read by OCR/.test(await list(p)), 'Redo puts them back');
  // a second time, with something on top
  await p.evaluate(() => { S.undo.push(JSON.stringify(S.items)); S.redo = []; S.items.push({ id: S.nextId++, page: 0, kind: 'rect', x: 60, y: 80, w: 60, h: 30, color: '#e53935', width: 2 }); changed(); }); await p.waitForTimeout(3000); await p.close({ runBeforeUnload: false });
  p = await recover(); await p.click('#dlg-recover [data-rec]'); await p.waitForTimeout(2500); check((await pill(p)) === '2 edits', 'recovered twice: OCR and the box', await list(p)); await p.click('#b-undo'); await p.waitForTimeout(400); await p.click('#b-undo'); await p.waitForTimeout(1500); check(!(await st(p)).dirty && !(await letters(p)), 'both undone');
  await p.click('#b-redo'); await p.waitForTimeout(1500);

  // another tab and back; then saved: it's part of the PDF
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => S.fileName === 'five.pdf' && S.pages[0]?.base); await p.waitForTimeout(600); check(!/OCR/.test(await list(p)), 'another tab has its own list'); await p.evaluate(() => openEntry(0)); await p.waitForTimeout(1500); check(/Text read by OCR/.test(await list(p)), 'back in its tab: still there');
  { const d = p.waitForEvent('download'); await p.keyboard.press('Control+s'); await d; await p.waitForTimeout(800); } s = await st(p); check(!s.dirty && !/OCR/.test(await list(p)), 'saved: off the list', await list(p));

  // page changes, by what was done; the OCR line follows its page
  await p.evaluate(() => openEntry(1)); await p.waitForTimeout(1200); await p.evaluate(() => { S.dirty = true; madeAdd({}, madeRow('ocr', 'Text read by OCR', '9 words', [2, 3, 4])); return turnPage(1, 1); }); await p.waitForTimeout(500);
  await p.evaluate(() => { const l = S.pages.map((pg) => ({ src: 'doc', i: pg.index, w: pg.w, h: pg.h, rot: 0 })); l.splice(0, 1); return rebuildPages(l, 0); }); await p.waitForTimeout(500); l = await list(p); check(/Pages 2–4 · 9 words/.test(l) && /Pages changed 1 turned/.test(l) && /Pages changed 1 removed/.test(l), 'pages: turned, removed, and OCR on the pages where it is now', l); await shot(p, 'pages');
  await p.click('#ed-list [data-made="1"]'); await p.waitForTimeout(400); check((await p.evaluate(() => currentPage())) === 1, 'a click goes to the page');
  await p.click('#b-undo'); await p.waitForTimeout(1200); l = await list(p); check(/Pages 3–5/.test(l) && !/removed/.test(l), 'undone: as before', l);
  // a picture moved twice is one line; attaching a file is one too
  await p.setInputFiles('#file-input', { name: 'pic.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(), g = d.addPage([400, 400]), c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40); const i = await d.embedPng(c.toDataURL()); g.drawImage(i, { x: 50, y: 250, width: 100, height: 100 }); return [...await d.save()]; })) }); await p.waitForFunction(() => S.fileName === 'pic.pdf' && S.pages[0]?.base); await p.waitForTimeout(500);
  const step = () => p.evaluate(async () => { S.dirty = true; madeAdd({}, madeRow('pic', 'Picture changed', '', [0])); madeAdd({}, madeRow('pic', 'Picture changed', '', [0])); await editBase('x', (d) => d.setTitle('T')); }); await step(); l = await list(p); check((l.match(/Picture changed/g) || []).length === 1 && /Details changed/.test(l), 'the same change twice: one line', l);
  // nothing to list, but unsaved: says so
  await p.evaluate(() => { S.made = []; S.dirty = true; updateTitle(); }); l = await list(p); check(/Not saved yet: something you changed or took out/.test(l), 'unsaved with nothing to list: it says so', l);
  check(!errs.length, 'no errors on the page', errs.join('; ')); await b.close(); console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

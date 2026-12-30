// Everything undone (or deleted again): nothing is left to save, so no "Unsaved changes" and no dots. Anything still different, or not certain, stays unsaved.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { chromium } = require('playwright'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  const open = async (f) => { await p.setInputFiles('#file-input', SP + f); await p.waitForFunction((f) => S.fileName === f && S.pages[0]?.base, f); await p.waitForTimeout(700); };
  const idle = async () => { await p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on') && !scriptsBusy()); await p.waitForTimeout(300); };
  const dirty = () => p.evaluate(() => { const d = [!!S.dirty, document.querySelector('#unsaved').classList.contains('on'), document.querySelector('#b-save').classList.contains('dirty'), document.title.startsWith('•')]; return d.every((x) => x === d[0]) ? d[0] : 'mixed ' + d; });
  const is = async (want, what) => { const d = await dirty(); check(d === want, what, String(d)); };
  const undo = async () => { await p.click('#b-undo'); await idle(); }, redo = async () => { await p.click('#b-redo'); await idle(); };
  const all = async () => { for (let i = 0; i < 20 && await p.isEnabled('#b-undo'); i++) await undo(); };
  const add = (x) => p.evaluate((x) => { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x, y: 100, w: 80, h: 50, color: '#e53935', width: 2 }); changed(); }, x);
  await open('five.pdf'); await is(false, 'just opened');
  await add(50); await add(200); await is(true, 'two shapes'); await undo(); await is(true, 'one undone, one left'); await undo(); await is(false, 'both undone');
  await redo(); await is(true, 'redo: unsaved again'); await undo(); await is(false, 'and back');
  await p.waitForTimeout(1500); check(await p.evaluate(() => !DRAFT.written), 'no recovery copy left behind');
  await add(50); await p.evaluate(() => { S.selected = new Set(S.items.map((i) => i.id)); return deleteSelected(); }); await idle(); await is(false, 'added, then deleted by hand');
  await undo(); await is(true, 'undo of the delete: it is back'); await all(); await is(false, 'all undone');
  await p.evaluate(() => { S.undo.push({ wm: JSON.stringify(S.wm || null) }); S.redo = []; S.wm = { on: true, text: 'DRAFT' }; changed(); S.wm.text = 'DRAFT'; }); await is(true, 'a watermark'); await undo(); await is(false, 'watermark undone');
  await p.evaluate(() => turnCurrentPage(1)); await idle(); await is(true, 'a page turned'); await undo(); await is(false, 'turned back with undo');
  await add(50); await p.evaluate(() => turnCurrentPage(1)); await idle(); await undo(); await is(true, 'page undone, shape left'); await undo(); await is(false, 'shape undone too');
  // the starting point is the last save, not only the opening
  await add(50); await p.evaluate(() => writeOut(async () => true)); await is(false, 'saved'); await undo(); await is(true, 'undone past a save: differs from the saved file'); await redo(); await is(false, 'redone: as saved');
  // aside in another tab, and back
  await undo(); await add(300); await p.setInputFiles('#file-input', SP + 'inv.pdf'); await p.waitForFunction(() => S.fileName === 'inv.pdf' && S.pages[0]?.base); await p.waitForTimeout(500);
  const i = await p.evaluate(() => S.list.findIndex((e) => e.name === 'five.pdf')); await p.evaluate((i) => openEntry(i), i); await idle(); await is(true, 'back on the tab: still unsaved'); 
  await p.evaluate(() => { S.items = JSON.parse(S.clean.rest)[0]; cleanAgain(); }); await is(false, 'and the way it was saved is still known there');
  // not certain: stays unsaved
  await add(400); await p.evaluate(() => { S.clean = null; }); await all(); await is(true, 'recovered work (no known start) stays unsaved');
  // answers in a form
  await p.evaluate(() => { S.dirty = false; }); {
    const f = await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(), g = d.addPage([400, 300]), m = d.getForm(); m.createTextField('Name').addToPage(g, { x: 40, y: 200, width: 200, height: 24 }); m.createCheckBox('Ok').addToPage(g, { x: 40, y: 140, width: 20, height: 20 }); return [...await d.save()]; });
    await p.setInputFiles('#file-input', { name: 'form.pdf', mimeType: 'application/pdf', buffer: Buffer.from(f) }); await p.waitForFunction(() => S.fileName === 'form.pdf' && S.fieldById.size === 2 && document.querySelector('.qp-field')); await p.waitForTimeout(500);
  } await is(false, 'a form, just opened');
  const id = await p.evaluate(() => [...S.fieldById.values()].find((w) => w.type === 'text')?.id);
  await p.locator(`.qp-field[data-fid="${id}"]`).first().click({ timeout: 5000 }); await p.keyboard.type('12'); await p.keyboard.press('Tab'); await idle(); await is(true, 'an answer typed'); await p.evaluate(() => document.activeElement.blur()); await all(); await is(false, 'answer undone');
  const cb = await p.evaluate(() => [...S.fieldById.values()].find((w) => w.type === 'checkbox').id); await p.locator(`.qp-field[data-fid="${cb}"]`).first().click({ timeout: 5000 }); await idle(); await is(true, 'a box ticked'); await all(); await is(false, 'tick undone');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

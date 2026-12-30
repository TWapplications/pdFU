// The "does it really do what it says" checklist: Redact boxes and a normal save, Whiteout's warning,
// re-applying a watermark, a digitally signed file, and the U / Q keys with the magnifier's bar.
// Reads saved files with python3 + pypdf. signed.pdf is five.pdf signed with a throwaway self-signed test certificate.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/';
fs.mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const textOf = (f) => execFileSync('python3', ['-c', 'import sys,pypdf;r=pypdf.PdfReader(sys.argv[1]);print("\\n=====\\n".join(p.extract_text() or "" for p in r.pages))', f]).toString();
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const open = async (f) => { await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length > 0 && QuickPDF.S.pages[0].base); await p.waitForTimeout(900); };
  const pt = (i, x, y) => p.evaluate(([i, x, y]) => { const pg = QuickPDF.S.pages[i], r = pg.el.getBoundingClientRect(), s = r.width / pg.w; return [r.left + x * s, r.top + y * s]; }, [i, x, y]);
  const drag = async (i, x1, y1, x2, y2) => { const a = await pt(i, x1, y1), z = await pt(i, x2, y2); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move((a[0] + z[0]) / 2, (a[1] + z[1]) / 2); await p.mouse.move(...z); await p.mouse.up(); await p.waitForTimeout(200); };
  const dlgOpen = (id) => p.evaluate((id) => document.getElementById(id).open, id);
  // where does page 1's big "PAGE 1" sit?
  const word = async () => p.evaluate(async () => { const pg = QuickPDF.S.pages[0]; const tc = await pg.proxy.getTextContent(); const it = tc.items.find((t) => /PAGE 1/.test(t.str)); const fs = Math.hypot(it.transform[2], it.transform[3]); return { x: it.transform[4], y: pg.h - it.transform[5] - fs, w: it.width, h: fs * 1.25 }; });
  // a save "over the file": a pretend file handle, so the normal Save / Ctrl+S path runs
  const fakeHandle = () => p.evaluate(() => { window.__wrote = 0; QuickPDF.S.fileHandle = { name: QuickPDF.S.fileName || 'x.pdf', kind: 'file', queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    createWritable: async () => ({ write: async () => { window.__wrote++; }, close: async () => {}, abort: async () => {} }) }; });
  const wrote = () => p.evaluate(() => window.__wrote);

  console.log('== Redact boxes and a normal save');
  await open(SP + 'five.pdf');
  let w = await word();
  await p.evaluate(() => QuickPDF.setTool('redact')); await drag(0, w.x - 4, w.y - 4, w.x + w.w + 4, w.y + w.h + 4);
  check(await p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'redact').length) === 1, 'a Redact box is drawn');
  check(/Redact only covers/.test(await p.textContent('#toast')), 'picking Redact reminds you to use Save redacted copy');
  await fakeHandle();
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+s'); await p.waitForTimeout(500);
  check(await dlgOpen('dlg-redact'), 'Ctrl+S with a Redact box asks first');
  await p.click('#redact-cancel'); await p.waitForTimeout(500);
  check(!(await dlgOpen('dlg-redact')) && (await wrote()) === 0, 'Cancel saves nothing');
  await p.keyboard.press('Control+s'); await p.waitForTimeout(500);
  await p.click('#redact-keep'); await p.waitForTimeout(1500);
  check((await wrote()) > 0, '"Save with the words still in" saves over the file');
  await p.evaluate(() => { window.__wrote = 0; QuickPDF.changed?.(); }); await p.keyboard.press('Control+s'); await p.waitForTimeout(1200);
  check(!(await dlgOpen('dlg-redact')) && (await wrote()) > 0, 'it asks once per file: the next Ctrl+S just saves');
  await p.evaluate(() => QuickPDF.setTool('redact')); await drag(0, w.x, w.y + w.h + 30, w.x + 60, w.y + w.h + 50);
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+s'); await p.waitForTimeout(500);
  check(await dlgOpen('dlg-redact'), 'a new Redact box makes it ask again');
  let dl = p.waitForEvent('download', { timeout: 60000 });
  await p.click('#redact-copy');
  let d = await dl; const red = OUT + 'checklist_redacted.pdf'; await d.saveAs(red); await p.waitForTimeout(800);
  check(/\(redacted\)\.pdf$/.test(d.suggestedFilename()), '"Save redacted copy…" from the warning makes the redacted copy', d.suggestedFilename());
  const t1 = textOf(red).split('=====');
  check(!/PAGE 1/.test(t1[0]) && /PAGE 2/.test(t1[1]), 'the redacted copy has no "PAGE 1" left to find; untouched pages keep their text');
  // the memory is of the exact boxes: delete one you said yes to, draw another, and it asks again
  await p.keyboard.press('Control+s'); await p.waitForTimeout(400); if (await dlgOpen('dlg-redact')) { await p.click('#redact-keep'); await p.waitForTimeout(1200); }
  await p.evaluate(() => { const S = QuickPDF.S; const r = S.items.filter((i) => i.kind === 'redact'); S.items = S.items.filter((i) => i !== r[0]); });
  await p.evaluate(() => QuickPDF.setTool('redact')); await drag(0, w.x + 80, w.y + w.h + 60, w.x + 140, w.y + w.h + 80);
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+s'); await p.waitForTimeout(500);
  check(await dlgOpen('dlg-redact'), 'delete a Redact box, draw another (same count): it still asks');
  await p.click('#redact-cancel'); await p.waitForTimeout(300);
  // a file opened again starts fresh
  await open(SP + 'five.pdf'); w = await word();
  await p.evaluate(() => QuickPDF.setTool('redact')); await drag(0, w.x - 4, w.y - 4, w.x + w.w + 4, w.y + w.h + 4);
  // Save as (not over the file) asks too
  await p.keyboard.press('Escape');
  await p.click('#b-file'); await p.click('#b-saveas'); await p.waitForTimeout(500);
  check(await dlgOpen('dlg-redact'), 'Save as… with Redact boxes asks too');
  dl = p.waitForEvent('download', { timeout: 60000 });
  await p.click('#redact-keep'); d = await dl; const kept = OUT + 'checklist_kept.pdf'; await d.saveAs(kept);
  check(/PAGE 1/.test(textOf(kept)), 'the normal save really keeps the words (as the warning says)');

  console.log('== Whiteout');
  await open(SP + 'five.pdf'); w = await word();
  await p.evaluate(() => QuickPDF.setTool('whiteout')); await p.waitForTimeout(300);
  const tw = await p.evaluate(() => [document.querySelector('#toast').className, document.querySelector('#toast').textContent]);
  check(/warn/.test(tw[0]) && /does not remove/.test(tw[1]), 'picking Whiteout warns that it does not remove the words', tw[1].slice(0, 60));
  check(/can still be searched/.test(await p.textContent('#status')), 'the Whiteout hint says the words can still be searched');
  await drag(0, w.x - 4, w.y - 4, w.x + w.w + 4, w.y + w.h + 4); await fakeHandle(); await p.keyboard.press('Escape');
  await p.keyboard.press('Control+s'); await p.waitForTimeout(1200);
  check(!(await dlgOpen('dlg-redact')) && (await wrote()) > 0, 'Whiteout alone does not stop the save');
  dl = p.waitForEvent('download', { timeout: 60000 }); await p.click('#b-hide'); await p.click('[data-act="redacted"]'); d = await dl;
  const wred = OUT + 'checklist_whiteout_redacted.pdf'; await d.saveAs(wred); await p.waitForTimeout(500);
  check(!/PAGE 1/.test(textOf(wred).split('=====')[0]), 'Save redacted copy removes the words under Whiteout too');

  console.log('== Watermark, applied twice');
  await open(SP + 'five.pdf');
  const wm = async (text) => { await p.click('#b-more'); await p.click('#more-menu [data-act="wm"]'); await p.waitForSelector('#dlg-wm[open]'); await p.fill('#wm-text', text); await p.waitForTimeout(200); await p.click('#wm-ok'); await p.waitForTimeout(800); };
  await wm('DRAFT');
  dl = p.waitForEvent('download', { timeout: 60000 }); await p.click('#b-file'); await p.click('#b-saveas'); d = await dl; const wm1 = OUT + 'checklist_wm1.pdf'; await d.saveAs(wm1);
  await open(wm1);
  check(await p.evaluate(() => QuickPDF.S.wm?.text) === 'DRAFT', 'reopened: the watermark is still editable', await p.evaluate(() => QuickPDF.S.wm?.text));
  await wm('COPY');
  dl = p.waitForEvent('download', { timeout: 60000 }); await p.click('#b-file'); await p.click('#b-saveas'); d = await dl; const wm2 = OUT + 'checklist_wm2.pdf'; await d.saveAs(wm2);
  const t2 = textOf(wm2);
  const nCopy = (t2.match(/COPY/g) || []).length, nDraft = (t2.match(/DRAFT/g) || []).length;
  check(nCopy === 5 && nDraft === 0, 'changing it replaces it: one COPY per page, no DRAFT left', `COPY ×${nCopy}, DRAFT ×${nDraft}`);

  console.log('== A digitally signed PDF');
  await open(SP + 'signed.pdf');
  await p.waitForFunction(() => QuickPDF.S.signed, null, { timeout: 8000 }).catch(() => {});
  check(!!(await p.evaluate(() => QuickPDF.S.signed)), 'pdFU sees the digital signature');
  await p.evaluate(() => QuickPDF.setTool('text')); { const a = await pt(0, 100, 100); await p.mouse.click(...a); } await p.keyboard.type('Checked'); await p.keyboard.press('Escape');
  await fakeHandle(); await p.keyboard.press('Control+s'); await p.waitForTimeout(600);
  check(await dlgOpen('dlg-signed') && (await wrote()) === 0, 'Ctrl+S over a signed file asks before breaking the signature');
  dl = p.waitForEvent('download', { timeout: 60000 }); await p.click('#signed-copy'); d = await dl; const sc = OUT + 'checklist_signed_copy.pdf'; await d.saveAs(sc);
  check((await wrote()) === 0 && /Checked/.test(textOf(sc)), '"Save as a copy" leaves the signed file alone and the copy has the change');
  await open(sc);
  check(await p.evaluate(() => QuickPDF.S.pages.length) === 5, 'the copy reopens');
  await open(SP + 'signed.pdf'); await p.waitForFunction(() => QuickPDF.S.signed && !QuickPDF.S.signedOk);
  await p.evaluate(async () => { const r = await navigator.storage.getDirectory(), h = await r.getFileHandle('orig.pdf', { create: true }), w = await h.createWritable(); await w.write('signed original'); await w.close(); QuickPDF.S.fileHandle = h; window.showSaveFilePicker = async (o) => { window.asked = o.suggestedName; return r.getFileHandle('orig.pdf'); }; });
  await p.click('#b-file'); await p.click('#b-saveas'); await p.waitForTimeout(600); const left = await p.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('orig.pdf')).getFile()).size);
  check(await dlgOpen('dlg-signed') && left === 15 && await p.evaluate(() => asked) === 'signed (changed).pdf', 'Save as onto the signed file itself asks too, and suggests another name', `${left} ${await p.evaluate(() => asked)}`);
  await p.click('#signed-cancel'); await p.evaluate(() => { delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; QuickPDF.S.fileHandle = null; });

  console.log('== U, Q and the magnifier');
  await p.keyboard.press('u');
  check(await p.evaluate(() => QuickPDF.S.tool) === 'whiteoutsel', 'U picks Whiteout – Select text');
  await p.keyboard.press('Escape'); await p.evaluate(() => QuickPDF.setTool('select'));
  await p.mouse.move(683, 450); await p.keyboard.press('q'); await p.mouse.move(690, 455); await p.waitForTimeout(400);
  check(await p.evaluate(() => document.body.classList.contains('loupe-on')) && await p.isVisible('#loupebar'), 'Q turns the magnifier on, with its bar at the top right');
  check(!(await p.$('#loupe .tip')), 'no hint under the lens any more');
  await p.keyboard.press('q');
  check(!(await p.evaluate(() => document.body.classList.contains('loupe-on'))), 'Q turns it off');

  check(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

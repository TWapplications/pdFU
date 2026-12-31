// Pages → + Add pages ▾: pages from another open tab, with the work not saved yet. A tab with one of everything on it (answers
// in a form, a turned page, a signature, a comment, header and watermark…) is added to another file, then what it looks like
// there is compared with the tab itself, dot by dot. The tab stays as it was, and what came along can still be edited.
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async () => { const c = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }); await c.addInitScript(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); return p; };
  const tab = async (p, i, n) => { await p.click(`#tablist .tab[data-i="${i}"]`); await p.waitForFunction(([i, n]) => QuickPDF.S.listIdx === i && QuickPDF.S.pages.length === n && !document.querySelector('#busy.on'), [i, n]); await p.waitForTimeout(400); };
  const done = async (p) => { await p.click('#org-done'); await p.waitForFunction(() => !QuickPDF.ORG.on && !document.querySelector('#busy.on')); await p.waitForTimeout(500); };
  const mark = (p) => p.evaluate(async () => {
    const { S } = QuickPDF, k = document.createElement('canvas'); k.width = 200; k.height = 60; const g = k.getContext('2d'); g.strokeStyle = '#113399'; g.lineWidth = 6; g.beginPath(); g.moveTo(10, 40); g.bezierCurveTo(60, -20, 90, 90, 190, 20); g.stroke(); S.images.tstsig = k.toDataURL();
    const add = (o) => S.items.push({ id: S.nextId++, page: 0, color: '#d32f2f', width: 3, ...o });
    add({ kind: 'rect', x: 60, y: 60, w: 120, h: 80 }); add({ kind: 'highlight', x: 80, y: 180, w: 200, h: 16, color: '#ffeb3b' }); add({ kind: 'text', x: 220, y: 70, text: 'Typed on it', size: 18 }); add({ kind: 'redact', x: 60, y: 240, w: 160, h: 18, color: '#000000' });
    add({ kind: 'stamp', x: 300, y: 260, w: 140, h: 40, label: 'PAID', text: 'PAID', group: 'st1' }); add({ kind: 'signature', img: 'tstsig', x: 80, y: 300, w: 160, h: 48 }); add({ kind: 'note', x: 400, y: 60, w: 20, h: 20, text: 'Ask about this', author: 'Sam' });
    S.hf = { ...(S.hf || {}), font: 'sans', size: 9, color: '#333333', bold: false, margin: 24, range: '', texts: { tl: '', tc: '', tr: '', bl: '', bc: 'Sheet {page} of {pages}', br: '' }, start: 1, skipFirst: false }; QuickPDF.changed();
  });
  // two sets of pages drawn as they would print; how many dots differ, in %
  const same = (p, a, z) => p.evaluate(async ([a, z]) => {
    const pic = async ([bytes, i]) => { const pdf = await QuickPDF.S.pdfjs.getDocument(QuickPDF.docParams(new Uint8Array(bytes))).promise, g = await pdf.getPage(i + 1), vp = g.getViewport({ scale: 1.2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await g.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; return c; };
    const [x, y] = await Promise.all([pic(a), pic(z)]); if (Math.abs(x.width - y.width) > 1 || Math.abs(x.height - y.height) > 1) return `size ${x.width}x${x.height} ${y.width}x${y.height}`;
    const d = (c) => c.getContext('2d').getImageData(0, 0, x.width, x.height).data, m = d(x), n = d(y); let bad = 0, ink = 0; for (let k = 0; k < m.length; k += 4) { if (Math.abs(m[k] - n[k]) + Math.abs(m[k + 1] - n[k + 1]) + Math.abs(m[k + 2] - n[k + 2]) > 90) bad++; if (m[k] < 200) ink++; } return ink < 500 ? 'blank' : +(bad / x.width / x.height * 100).toFixed(3); }, [a, z]);
  const built = (p) => p.evaluate(async () => Array.from(await QuickPDF.buildPdf()));

  let p = await open(); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5);
  fs.writeFileSync(OUT + 'opentabs_form.pdf', Buffer.from(await p.evaluate(async (src) => { const P = PDFLib, d = await P.PDFDocument.load(new Uint8Array(src)), g = d.getPage(0), font = await d.embedFont('Helvetica'), form = d.getForm(); const t = form.createTextField('who'); t.addToPage(g, { x: 60, y: 300, width: 200, height: 24, font }); t.setFontSize(14); const k = form.createCheckBox('ok'); k.addToPage(g, { x: 300, y: 300, width: 20, height: 20 }); return Array.from(await d.save()); }, [...fs.readFileSync(SP + 'forms_src.pdf')])));
  await p.close(); p = await open(); await p.setInputFiles('#file-input', [SP + 'five.pdf', OUT + 'opentabs_form.pdf', SP + 'v1.pdf']); await p.waitForFunction(() => QuickPDF.S.list.length === 3 && QuickPDF.S.pages.length === 5); await p.waitForTimeout(500);
  await p.click('#b-pages'); await p.click('#org-insert'); check((await p.$$eval('#org-ins-menu [data-k]', (l) => l.map((x) => x.dataset.k).join())) === 'pdf,blank,tab,tab' && !(await p.$('#org-ins-menu .ed')), 'the menu: a file, a blank page, the two other tabs', await p.textContent('#org-ins-menu')); await p.keyboard.press('Escape'); check(await p.evaluate(() => QuickPDF.ORG.on && !document.querySelector('#org-ins-menu.open')), 'Esc closes only the menu'); await p.click('#org-cancel');
  const nB = await p.evaluate(async () => { const f = QuickPDF.S.list[1], pdf = await QuickPDF.S.pdfjs.getDocument(QuickPDF.docParams(new Uint8Array(await f.file.arrayBuffer()))).promise; return pdf.numPages; });
  await tab(p, 1, nB); await p.click('#nav-rr'); await p.waitForTimeout(1200); await mark(p);
  const typed = await p.evaluate(() => { const l = [...QuickPDF.S.fieldById.values()]; return l.length; }); check(typed === 2, 'the tab is a form', typed);
  const f1 = p.locator('.page input:not([type=checkbox])').first(); await f1.scrollIntoViewIfNeeded(); await f1.fill('Ana Bell'); await f1.press('Tab'); { const c = await p.evaluate(() => { const S = QuickPDF.S, w = [...S.fieldById.values()].find((f) => f.type === 'checkbox'), g = S.pages[w.page], v = g.proxy.getViewport({ scale: 1 }), [x, y] = v.convertToViewportPoint((w.rect[0] + w.rect[2]) / 2, (w.rect[1] + w.rect[3]) / 2), r = g.el.getBoundingClientRect(); return [r.left + x * r.width / g.w, r.top + y * r.height / g.h]; }); await p.mouse.click(...c); } check(await p.evaluate(() => Object.keys(QuickPDF.S.formVals).length === 2), 'both answered'); await p.waitForTimeout(400);
  const B = await built(p), before = await p.evaluate(() => JSON.stringify([QuickPDF.S.items, QuickPDF.S.formVals]));
  await tab(p, 0, 5); await p.click('#b-pages'); await p.waitForTimeout(300); await p.click('#org-grid .org-card >> nth=1'); await p.click('#org-insert'); check((await p.$$eval('#org-ins-menu [data-k=tab]', (l) => l.map((x) => !!x.querySelector('.ed')).join())) === 'true,false', 'the tab with unsaved work says so');
  await p.screenshot({ path: process.env.QP_SHOT || OUT + 'opentabs.png' }); await p.click('#org-ins-menu [data-k=tab][data-i="1"]'); await p.waitForFunction((n) => QuickPDF.ORG.list.length === 5 + n && !document.querySelector('#busy.on'), nB); await p.waitForTimeout(900);
  check(await p.evaluate(() => QuickPDF.ORG.list[2].src === 'ext' && !!document.querySelectorAll('.org-card')[2].querySelector('svg rect')), 'its pages come after the selected one, markups on the picture'); await p.screenshot({ path: OUT + 'opentabs2.png' });
  // saved on their own from here: with the markups
  const dl = p.waitForEvent('download'); await p.click('#org-extract'); await p.click('#org-ins-menu [data-k=xsave]'); await p.click('#sharecov-plain'); const f = OUT + 'opentabs.pdf'; await (await dl).saveAs(f); const alone = [...fs.readFileSync(f)];
  for (let i = 0; i < nB; i++) { const d = await same(p, [B, i], [alone, i]); check(d < 0.05, `Save as new PDF: page ${i + 1} as in the tab`, d + ' % differ'); }
  await done(p); const A = await built(p); fs.writeFileSync(OUT + 'opentabs_all.pdf', Buffer.from(A));
  for (let i = 0; i < nB; i++) { const d = await same(p, [B, i], [A, i + 2]); check(d < 0.05, `added: page ${i + 1} as in the tab`, d + ' % differ'); }
  const st = await p.evaluate(() => { const { S } = QuickPDF, l = S.items.filter((i) => i.page === 2); return { kinds: l.map((i) => i.kind).sort().join(), ids: new Set(S.items.map((i) => i.id)).size === S.items.length, vals: [...S.fieldById.values()].map((w) => w.fieldValue ?? w.value).filter(Boolean).join() }; });
  check(st.kinds === 'highlight,note,rect,redact,signature,stamp,text' && st.ids, 'still editable, comment and redact box too', st.kinds); if (typed) check(/Ana Bell/.test(st.vals), 'the answer came along', st.vals);
  check(await p.evaluate(() => QuickPDF.S.list[0].name === 'five.pdf' && !!QuickPDF.S.list[1].stash && QuickPDF.S.pages.length > 5), 'the tab still has its unsaved work');
  await p.keyboard.press('Control+z'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); check(await p.evaluate(() => !QuickPDF.S.items.length), 'Ctrl+Z takes the pages out again'); await p.keyboard.press('Control+y'); await p.waitForFunction((n) => QuickPDF.S.pages.length === 5 + n, nB); await p.waitForTimeout(600);
  await tab(p, 1, nB); await p.waitForTimeout(600); check((await p.evaluate(() => JSON.stringify([QuickPDF.S.items, QuickPDF.S.formVals]))) === before, 'and opens just as it was left');
  // a saved tab whose file pdFU marked up before: the marks are editable, turned with the page
  await p.close(); const q = await open(); fs.writeFileSync(OUT + 'opentabs_b.pdf', Buffer.from(B)); await q.setInputFiles('#file-input', [SP + 'five.pdf', OUT + 'opentabs_b.pdf']); await q.waitForFunction(() => QuickPDF.S.list.length === 2 && QuickPDF.S.pages.length === 5); await q.waitForTimeout(500);
  await q.click('#b-pages'); await q.waitForTimeout(300); await q.hover('#org-grid .org-card >> nth=0'); await q.click('#org-grid [data-ins="0"]'); await q.click('#org-ins-menu [data-k=tab]'); await q.waitForFunction((n) => QuickPDF.ORG.list.length === 5 + n && !document.querySelector('#busy.on'), nB); await q.click('#org-rr'); await done(q);
  check(await q.evaluate(() => QuickPDF.S.items.filter((i) => i.page === 0).length === 7), 'a saved tab: its marks come along editable');
  await q.evaluate(() => QuickPDF.goToPage(0)); await q.click('#nav-rl'); await q.waitForTimeout(1500); const d = await same(q, [B, 0], [await built(q), 0]); check(d < 0.4, 'turned and turned back: the same page', d + ' % differ');
  // one PDF open: no tabs in the menu
  await q.close(); const r = await open(); await r.setInputFiles('#file-input', SP + 'five.pdf'); await r.waitForFunction(() => QuickPDF.S.pages.length === 5); await r.click('#b-pages'); await r.click('#org-insert'); check((await r.$$eval('#org-ins-menu button', (l) => l.length)) === 2, 'one PDF open: just the file and the blank page');
  await r.click('#org-ins-menu [data-k=blank]'); check(await r.evaluate(() => QuickPDF.ORG.list.length === 6), 'a blank page');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

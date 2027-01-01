// The Edits list (bottom bar "N edits"): everything added, marked on the pages, click to go to it; the marks are never saved.
// The ⋯ button: beside the item under the mouse or the selected one, and beside a text box while typing in it.
const path = require('path'), { chromium } = require('playwright');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1300, height: 800 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/el_${theme}_${n}.png` }); };
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'edittest.pdf')); await p.waitForSelector('.textLayer span'); await p.waitForTimeout(700);
    check(await p.isHidden('#b-edits'), `${theme}: no edits, no button`);
    const g = await p.locator('.page').first().boundingBox(), pages = await p.evaluate(() => QuickPDF.S.pages.length);
    const dots = p.locator('.item-dots'), menu = p.locator('#ctx-menu.open');
    // edit the PDF's own text: the ⋯ button by the grip as soon as there is something to act on
    await p.keyboard.press('d'); const sp = await p.locator('.textLayer span').first().boundingBox();
    await p.mouse.click(sp.x + sp.width / 2, sp.y + sp.height / 2); await p.waitForSelector('.editor'); await p.waitForTimeout(150);
    const none = await dots.count(); await p.keyboard.type(' changed'); await p.waitForTimeout(100); await shot('typing');
    check(!none && await dots.count() === 1, `${theme}: typing: the ⋯ button comes with the first change`);
    await dots.click(); await p.waitForTimeout(100);
    check(await menu.count() === 1 && !(await p.locator('.editor').count()) && /Edit text[\s\S]*Put the original text back/.test(await menu.innerText()), `${theme}: it opens the menu, and the words are kept`);
    check(await p.evaluate(() => QuickPDF.S.items.length === 1 && / changed$/.test(QuickPDF.S.items[0].text)), `${theme}: the edit is there`);
    await dots.click(); check(!(await menu.count()), `${theme}: a second click closes the menu`);
    // a box: hollow, but its middle counts once selected
    await p.evaluate((last) => { const S = QuickPDF.S, add = (o) => S.items.push({ id: S.nextId++, page: 0, color: '#d00000', width: 2, ...o });
      add({ kind: 'rect', x: 200, y: 300, w: 160, h: 90 }); add({ kind: 'whiteout', color: '#ffffff', x: 60, y: 420, w: 90, h: 30 }); add({ kind: 'text', x: 300, y: 500, text: 'Approved by GP', size: 14 });
      add({ kind: 'note', x: 420, y: 200, w: 20, h: 20, color: '#ffd200', text: 'Check this', nm: 'qp-test' }); add({ kind: 'arrow', x1: 80, y1: 520, x2: 180, y2: 580 }); add({ kind: 'highlight', page: last, x: 80, y: 600, w: 140, h: 20, color: '#ffe14d' }); S.selected.clear(); changed(); }, pages - 1);
    await p.keyboard.press('v'); const z = await p.evaluate(() => QuickPDF.S.zoom), at = (x, y) => [g.x + x * z, g.y + y * z];
    await p.mouse.move(...at(280, 345)); await p.waitForTimeout(900); check(!(await dots.count()), `${theme}: nothing under the mouse: no button`);
    await p.mouse.move(...at(200, 340)); await p.waitForTimeout(150); let d = await dots.boundingBox();
    check(d && Math.abs(d.x - g.x - 360 * z - 10) < 3 && Math.abs(d.y - g.y - 300 * z) < 5, `${theme}: pointing at a box: the button beside it`, JSON.stringify(d));
    await p.mouse.move(d.x - 6, d.y + 10, { steps: 6 }); await p.mouse.move(d.x + 10, d.y + 10); await p.waitForTimeout(800); check(await dots.count() === 1, `${theme}: it waits while the mouse goes to it`);
    await dots.click(); await p.waitForSelector('#ctx-menu.open'); await shot('dots'); await p.click('#ctx-menu [data-a=dup]');
    check(await p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'rect').length) === 2, `${theme}: Duplicate from it`); await p.keyboard.press('Control+z');
    await p.mouse.click(...at(200, 340)); await p.mouse.click(...at(280, 345), { button: 'right' }); await p.waitForTimeout(100); check(await menu.count() === 1, `${theme}: right-click in the empty middle of a selected box`); await p.keyboard.press('Escape');
    // the list
    check((await p.locator('#b-edits').innerText()).trim().replace(/\s+/g, ' ') === '7 edits', `${theme}: the bottom bar counts them`, await p.locator('#b-edits').innerText());
    await p.evaluate(() => { QuickPDF.S.selected.clear(); renderAllAnnots(); }); await p.click('#b-edits'); await p.waitForSelector('#ed-list .ed-item'); await p.waitForTimeout(400); await shot('list');
    const names = await p.locator('#ed-list [data-id] b').allInnerTexts(), marks = () => p.locator('.edit-mark').count();
    check(names.join() === 'Edited text,Comment,Box,Whiteout,Text,Arrow,Highlight' && await marks() === 7, `${theme}: all listed in page order, all marked`, names.join() + ' ' + await marks());
    check(/was: /.test(await p.locator('#ed-list').innerText()), `${theme}: an edited line shows what it was`);
    await p.locator('#ed-list [data-id]').last().click(); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const S = QuickPDF.S, it = S.items.at(-1), a = S.pages[it.page].el.getBoundingClientRect(), v = document.querySelector('#viewer').getBoundingClientRect(), y = a.top + it.y * S.zoom; return { sel: [...S.selected].join() === String(it.id), y: y > v.top && y < v.bottom }; });
    check(r.sel && r.y && await p.locator('#ed-list .on').count() === 1, `${theme}: a click goes to it and selects it`, JSON.stringify(r));
    await p.keyboard.press('Delete'); await p.waitForTimeout(100); check(await p.locator('#ed-list [data-id]').count() === 6, `${theme}: Del removes it, from the list too`); await p.keyboard.press('Control+z'); await p.waitForTimeout(100);
    { // the × on a row: only that one goes, what is selected stays, a double click does nothing more, Ctrl+Z brings it back
      const ids = () => p.evaluate(() => S.items.map((i) => i.id).join()), was = await ids(), rw = (n) => p.locator('#ed-list [data-id]').nth(n); await rw(2).click(); const kept = await p.evaluate(() => [...S.selected].join());
      check(await rw(4).locator('.bl-x').evaluate((e) => getComputedStyle(e).opacity) === '0', `${theme}: no × until the mouse is on the row`); await rw(4).hover(); await p.waitForTimeout(120); await shot('rowx'); const gid = await rw(4).getAttribute('data-id');
      const spot = await rw(4).evaluate((e) => { const x = e.querySelector('.bl-x'), a = x.getBoundingClientRect(), d = e.querySelector('.ed-new'), b = d.getBoundingClientRect(), r = e.getBoundingClientRect(); return { op: getComputedStyle(x).opacity, dot: getComputedStyle(d).visibility, off: Math.abs(a.x + a.width / 2 - b.x - b.width / 2) + Math.abs(a.y + a.height / 2 - b.y - b.height / 2), mid: Math.abs(a.y + a.height / 2 - r.y - r.height / 2), in: a.right <= r.right }; });
      check(spot.op === '1' && spot.dot === 'hidden' && spot.off < 1 && spot.mid < 1.5 && spot.in, `${theme}: × in the place of the dot`, JSON.stringify(spot));
      await rw(4).locator('.bl-x').click(); await p.waitForTimeout(150); check(await ids() === was.split(',').filter((i) => i !== gid).join() && await p.evaluate(() => [...S.selected].join()) === kept && !(await p.locator('.editor').count()), `${theme}: × deletes that one, the selected one stays selected`); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); check(await ids() === was, `${theme}: Ctrl+Z brings it back`);
      check(await rw(0).locator('.bl-x').getAttribute('title') === 'Put the original text back', `${theme}: changed text: × puts the original back`); await rw(0).hover(); await rw(0).locator('.bl-x').click(); await p.waitForTimeout(400); check((await ids()).split(',').length === 6, `${theme}: and it does`); await p.keyboard.press('Control+z'); await p.waitForTimeout(200); check(await ids() === was, `${theme}: Ctrl+Z: changed again`); }
    const pick = (v) => p.click(`#ed-bar label:has([value=${v}])`), row = (n) => p.locator('#ed-list [data-id]').nth(n);
    check(await p.isChecked('#ed-bar [value=all]') && await marks() === 7, `${theme}: Highlight starts on All`);
    await pick('sel'); await row(2).click(); check(await marks() === 1, `${theme}: Selected: only the one clicked in the list`, '' + await marks()); await row(3).click({ modifiers: ['Control'] }); check(await marks() === 2, `${theme}: Ctrl+click: both`, '' + await marks()); await shot('selected');
    await p.evaluate(() => QuickPDF.goToPage(0)); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(100); check(await marks() === 0, `${theme}: nothing selected: none`, '' + await marks());
    { const q = await p.evaluate(() => { const r = QuickPDF.S.pages[0].el.getBoundingClientRect(); return [r.left, r.top]; }); await p.mouse.click(q[0] + 200 * z, q[1] + 340 * z); await p.waitForTimeout(100); check(await marks() === 1, `${theme}: and the one clicked on the page`, '' + await marks()); }
{ const q = await c.newPage(); await q.goto(URL); await q.waitForFunction(() => window.QuickPDF); await q.evaluate(() => { setThumbsShown(true); setSideTab('edits'); }); check(await q.isChecked('#ed-bar [value=sel]'), `${theme}: remembered next time`); await q.close(); }
    await pick('off'); check(await marks() === 0, `${theme}: Off: none`); await pick('all'); check(await marks() === 7, `${theme}: All again`);
    const same = await p.evaluate(async () => { const S = QuickPDF.S, pix = async () => new TextDecoder('latin1').decode(await buildPdf({})).replace(/D:\d{14}[^)]*|\/ID\s*\[[^\]]*\]/g, '');
      const on = await pix(); document.querySelector('#b-edits').click(); const off = await pix(); const i = [...on].findIndex((ch, k) => ch !== off[k]); return on === off ? '' : `${on.length} ${off.length} ${on.slice(i - 80, i + 60)} | ${off.slice(i - 20, i + 60)}`; });
    check(!same && await marks() === 0 && await p.evaluate(() => sideTab() === 'pages'), `${theme}: the saved PDF has no marks; the button puts it all back`, same);
    await p.click('#side-tabs [data-side=edits]'); check(await marks() === 7, `${theme}: also from the side panel`);
    // a dot on what isn't saved yet: all of it now, none once saved, then only what changes; Undo takes it away, another tab and back keeps it
    const news = () => p.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok([...document.querySelectorAll('#ed-list .ed-item')].map((r) => (r.querySelector('.ed-new') ? 1 : 0)).join(''))))));
    const n0 = await news(); await shot('dots'); await p.evaluate(() => { S.dirty = false; updateTitle(); renderAllAnnots(); }); const n1 = await news(); await p.evaluate(() => { snapshot(); S.items.find((i) => i.kind === 'rect').x += 5; changed(); }); const n2 = await news();
    check(/^1+$/.test(n0) && /^0+$/.test(n1) && n2.replace(/0/g, '') === '1', `${theme}: a dot on every edit that isn't saved yet`, [n0, n1, n2].join(' / '));
    await p.evaluate(() => setSideTab('pages')); await p.click('#unsaved'); check(await p.evaluate(() => editsOpen() && !!document.querySelector('#ed-list .ed-new')), `${theme}: "unsaved changes" in the bottom bar opens the list`); await p.click('#unsaved'); check(await p.evaluate(() => editsOpen()), `${theme}: and leaves it open`); await shot('bar');
    await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForFunction(() => QuickPDF.S.fileName === 'five.pdf' && QuickPDF.S.pages.length === 5); await p.evaluate(() => openEntry(0)); await p.waitForFunction(() => QuickPDF.S.fileName === 'edittest.pdf' && S.dirty); await p.waitForTimeout(300); const n3 = await news(); await p.evaluate(() => { undo(); }); const n4 = await news(); check(n3 === n2 && n4 === n1, `${theme}: kept in another tab and back; Undo takes it away`, n3 + ' / ' + n4);
    for (const w of [1000, 640]) { await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(150); check(await p.evaluate(() => { const s = document.querySelector('#statusbar'); return s.scrollWidth <= s.clientWidth + 1; }), `${theme}: the bottom bar fits at ${w}`); }
    await shot('narrow'); await c.close();
  }
  // grouped by page or by type, each group folds away
  { const c = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF && window.PDFLib); await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForFunction(() => S.pages.length === 5);
    await p.evaluate(() => { const t = (page, y) => ({ kind: 'text', page, x: 60, y, text: 'Hi', w: 60, size: 14, color: '#000000', font: 'Helvetica', bold: false, italic: false }), r = (page, y, kind) => ({ kind, page, x: 60, y, w: 80, h: 30, color: '#e53935', width: 2 }); for (const i of [t(0, 60), r(0, 120, 'rect'), t(2, 60), r(2, 120, 'highlight')]) S.items.push({ id: S.nextId++, h: 20, ...i }); changed(); setThumbsShown(true); setSideTab('edits'); });
    const heads = () => p.$$eval('#ed-list .gr-h', (l) => l.map((h) => h.textContent).join('|')), rows = () => p.$$eval('#ed-list .ed-item', (l) => l.length), click = (n) => p.locator('#ed-list .gr-h').nth(n).click();
    check(await heads() === 'Page 12|Page 32' && await rows() === 4, 'by page to begin with, each heading says how many', await heads());
    await click(0); check(await rows() === 2 && await p.getAttribute('#ed-list .gr-h', 'aria-expanded') === 'false', 'a click on a heading folds its rows away'); await p.evaluate(() => { snapshot(); S.items[0].x += 5; changed(); }); await p.waitForTimeout(150); check(await rows() === 2, 'and it stays folded after a change'); await click(0); check(await rows() === 4, 'another opens it');
    await p.click('#ed-by [data-v=type]'); check(await heads() === 'Text2|Highlights1|Shapes1' && (await p.$$eval('#ed-list .ms-p', (l) => l.map((x) => x.textContent).join())) === 'p. 1,p. 3,p. 3,p. 1', 'by type, with the page on each row', await heads());
    await click(1); check(await rows() === 3, 'a type folds too'); await p.reload(); await p.waitForFunction(() => window.QuickPDF && window.PDFLib); check(await p.evaluate(() => EDITS.by) === 'type', 'the choice is kept'); await c.close(); }
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

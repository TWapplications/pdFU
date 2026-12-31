// The dashed line a quarter inch from the edge of the sheet: only while something is moved, resized or placed past it,
// only on the sides it crosses, never saved. And the short stamp menu: ready-made and shared stamps are in the stamp maker.
const { chromium } = require('playwright'); const path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/';
const fails = []; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails.push(n); };
(async () => {
  const b = await chromium.launch(), errs = [], p = await (await b.newContext({ viewport: { width: 1200, height: 1000 }, locale: 'en-US' })).newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
  const load = async (name, w, h) => { const f = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]>>endobj\ntrailer<</Root 1 0 R/Size 4>>\n%%EOF`; await p.setInputFiles('#file-input', { name, mimeType: 'application/pdf', buffer: Buffer.from(f) }); await p.waitForFunction((n) => QuickPDF.S.fileName === n && document.querySelector('.page canvas'), name); await p.evaluate(() => setZoom(1)); await p.waitForTimeout(300); };
  await load('sheet.pdf', 612, 792);
  const at = async (x, y) => { const r = await p.locator('.page').first().boundingBox(), k = r.width / await p.evaluate(() => QuickPDF.S.pages[0].w); return [r.x + x * k, r.y + y * k]; };
  const go = async (x, y, o) => p.mouse.move(...await at(x, y), o), line = () => p.evaluate(() => document.querySelector('.page .print-guide')?.getAttribute('d') || '');
  const put = (o) => p.evaluate((o) => { const S = QuickPDF.S; S.items = [{ id: S.nextId++, page: 0, color: '#d32f2f', width: 2, ...o }]; setTool('select'); S.selected = new Set([S.items[0].id]); renderAllAnnots(); }, o);
  await put({ kind: 'signature', strokes: [[[0, 0], [1, 1]]], x: 200, y: 200, w: 100, h: 40 });
  await go(250, 220); await p.mouse.down(); const seen = [];
  for (const [x, y] of [[250, 300], [550, 300], [550, 760], [60, 25], [250, 300]]) { await go(x, y, { steps: 3 }); seen.push(await line()); }
  check(seen.join(' | ') === ' | M594 0V792 | M594 0V792M0 774H612 | M18 0V792M0 18H612 | ', 'moved: the line shows on the sides it crosses, and goes again', seen.join(' | '));
  await go(550, 300, { steps: 3 }); const held = await line(); await p.mouse.up(); await p.waitForTimeout(80); check(held && !await line() && await p.evaluate(() => QuickPDF.S.items[0].x > 480), 'let go: the line is gone, the item stays where it was put');
  // turned: its corners count
  await put({ kind: 'signature', strokes: [[[0, 0], [1, 1]]], x: 250, y: 300, w: 200, h: 40, rot: 90 }); await go(350, 320); await p.mouse.down(); await go(570, 320, { steps: 3 }); const t1 = await line(); await go(580, 320, { steps: 3 }); const t2 = await line(); await p.mouse.up(); check(!t1 && t2 === 'M594 0V792', 'a turned item is measured by where its corners are', t1 + ' ' + t2);
  // a highlight or whiteout doesn't show it
  await put({ kind: 'whiteout', x: 200, y: 200, w: 100, h: 40, color: '#ffffff' }); await go(250, 220); await p.mouse.down(); await go(570, 220, { steps: 3 }); check(!await line(), 'not for whiteout'); await p.mouse.up();
  // a stamp about to be placed
  await p.evaluate(() => setTool('stamp')); await go(300, 300); const g1 = await line(); await go(300, 780); const g2 = await line(); await go(300, 400); const g3 = await line(); await go(300, 780); await p.evaluate(() => setTool('select')); check(!g1 && g2 === 'M0 774H612' && !g3 && !await line(), 'a stamp on the mouse: near the edge only', [g1, g2, g3].join(' | '));
  await load('label.pdf', 288, 432); await p.evaluate(() => setTool('stamp')); await go(140, 425); check(!await line(), 'a small label is no sheet of paper'); await p.evaluate(() => setTool('select'));
  // the margin's size, and the lines on the pages all the time
  await load('sheet2.pdf', 612, 792); const box = () => p.evaluate(() => { const r = document.querySelector('.page .print-edge'); return r ? ['x', 'y', 'width', 'height'].map((k) => r.getAttribute(k)).join() : ''; }), view = async () => { await p.click('#b-view'); await p.click('#view-menu [data-view=m]'); };
  const size = async (v) => { await p.evaluate(() => openSettings()); await p.fill('#set-edge', v); await p.press('#set-edge', 'Enter'); const o = [await p.inputValue('#set-edge'), await p.isVisible('#set-edge-bad')].join(); await p.click('#dlg-settings .dlg-x'); return o; };
  check(!await box(), 'margins: not shown to begin with'); await view(); check(await box() === '18,18,576,756', 'View → Print margins: a line a quarter inch in, all round', await box()); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/margins.png' });
  check(await size('1/2') === '1/2",false' && await box() === '36,36,540,720', 'another size in Settings: the lines follow', await box()); check(await size('about') === 'about,true' && await box() === '36,36,540,720', 'not a size: says so, nothing changes'); check((await size('10 mm')).startsWith('0.394"') && Math.abs(parseFloat(await box()) - 28.35) < 0.01, 'millimetres can be typed', await box());
  await put({ kind: 'signature', strokes: [[[0, 0], [1, 1]]], x: 200, y: 200, w: 100, h: 40 }); await go(250, 220); await p.mouse.down(); await go(535, 220, { steps: 3 }); const g4 = await line(); await p.mouse.up(); check(/^M583\.6/.test(g4), 'the warning line uses it, too', g4);
  check(await p.evaluate(async () => !(await buildPdf({})).length === false && !/print-edge/.test(itemSvg(S.items[0]))), 'nothing of it in the file'); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await load('sheet3.pdf', 612, 792); await p.evaluate(() => document.querySelector('#dlg-recover')?.close()); await p.waitForSelector('#dlg-recover[open]', { timeout: 3000 }).then(() => p.click('#rec-later')).catch(() => {}); check(parseFloat(await box()) > 28, 'both remembered'); await view(); check(!await box(), 'View → Print margins again: gone'); await size('');
  await p.evaluate(() => setMsUnit('mm')); await p.evaluate(() => openSettings()); check(await p.inputValue('#set-edge') === '6.35 mm', 'in millimetres when measurements are', await p.inputValue('#set-edge')); await p.click('#dlg-settings .dlg-x'); await p.evaluate(() => setMsUnit('in'));
  // the menu and the stamp maker
  await p.click('#b-stamp'); check(await p.evaluate(() => [...document.querySelectorAll('#stamp-menu .wide')].map((x) => x.textContent).join()) === '+ New stamp…,Choose a ready-made stamp…', 'the stamp menu: make one, or choose a ready-made one');
  await p.click('#stamp-menu [data-act=new]'); check(await p.isVisible('#sn-lib') && await p.isVisible('#sn-shared'), 'the stamp maker offers ready-made and shared ones');
  const n = await p.evaluate(() => QuickPDF.S.stamps.length), ch = p.waitForEvent('filechooser'); await p.click('#sn-shared');
  await (await ch).setFiles({ name: 'x.pdfu-stamp', mimeType: '', buffer: Buffer.from(JSON.stringify({ pdfuStamp: 1, stamp: { color: '#1e40af', rows: [{ p: ['FROM SAM'], f: 1 }] } })) }); await p.waitForTimeout(300);
  check(await p.evaluate((n) => QuickPDF.S.stamps.length === n + 1 && curStamp().main === 'FROM SAM' && QuickPDF.S.tool === 'stamp' && !document.querySelector('dialog[open]'), n), 'a shared stamp: added, the maker closes, ready to stamp');
  await p.click('#b-stamp'); await p.locator('#stamp-menu [data-edit]').first().click(); check(!await p.isVisible('#sn-shared'), 'not offered when changing a stamp'); await p.click('#sn-cancel');
  for (const w of [1200, 740, 420]) { await p.setViewportSize({ width: w, height: 800 }); await p.evaluate(() => openStampCreator(null)); const o = await p.evaluate(() => { const d = document.querySelector('#dlg-stampnew'), r = d.getBoundingClientRect(), k = [...d.querySelectorAll('.sn-head > *')].map((e) => e.getBoundingClientRect()); return d.scrollWidth <= d.clientWidth + 1 && k.every((a, i) => a.left >= r.left && a.right <= r.right && k.every((c, j) => i >= j || a.right <= c.left + 1 || c.right <= a.left + 1 || a.bottom <= c.top + 1 || c.bottom <= a.top + 1)); }); check(o, `${w} wide: the top of the stamp maker fits`); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/pe${w}.png` }); await p.click('#sn-cancel'); }
  check(!errs.length, 'no page errors', errs.join(' | '));
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

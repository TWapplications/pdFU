// Measure: distances, paths and areas on a drawing by its scale; put away with Done, remembered, or kept on the page. fixtures/ms_*.pdf come from measure_fixture.py
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1300, height: 850 }, deviceScaleFactor: process.env.QP_SHOTS ? 2 : 1, colorScheme: 'light', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await cx.newPage(); p.on('pageerror', (e) => { errs.push(e.message); console.log('  page error: ' + e.stack.slice(0, 400)); }); await p.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
  p.on('dialog', (d) => d.accept()); await require('./qpmsg')(p);
  const shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/${n}.png` }); };
  const start = async () => { await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); };
  const open = async (f, name = f) => { await p.evaluate(() => { S.dirty = false; S.clean = null; }); await p.setInputFiles('#file-input', f.includes('/') ? f : SP + f); await p.waitForFunction((f) => S.fileName === f && S.pages.length && S.pages[0].base, name); await p.waitForTimeout(250); };
  const at = (x, y, pi = 0) => p.evaluate(([x, y, pi]) => { const v = viewer.getBoundingClientRect(); let r = S.pages[pi].el.getBoundingClientRect(); viewer.scrollLeft += Math.max(0, r.left + x * S.zoom - v.right + 60); viewer.scrollTop += Math.max(0, r.top + y * S.zoom - v.bottom + 60) + Math.min(0, r.top + y * S.zoom - v.top - 110); r = S.pages[pi].el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [x, y, pi]);
  const click = async (x, y, pi = 0, how = {}) => { const q = await at(x, y, pi); await p.mouse.move(...q); await p.waitForTimeout(40); await p.mouse.click(...q, how); await p.waitForTimeout(60); };
  const all = () => p.evaluate(() => S.items.filter((i) => i.kind === 'measure').map((i) => [i.m, msText(i), i.page, i.name]));
  const vals = async () => (await all()).map((i) => i[1]).join(' | ');
  const measure = async () => { await p.click('#b-more'); await p.click('#more-menu [data-act=measure]'); await p.waitForFunction(() => MS.on && MS.ready); await p.evaluate(() => msGeo(S.pages[currentPage()]).job); };
  const done = async () => { await p.click('#ms-done'); await p.waitForFunction(() => !MS.on); await p.waitForTimeout(150); };
  const tot = async () => (await p.innerText('#ms-sum')).replace(/\s+/g, ' ').trim();
  const kind = (m) => p.click(`#ms-kind [data-m=${m}]`);
  await start();

  // numbers
  const nums = await p.evaluate(() => ({ len: [["7'-11\"", ''], ['95 1/2"', ''], ['2413 mm', ''], ['2.4 m', ''], ["7' 11 1/2\"", ''], ['95', 'in'], ['95', ''], ['1,250 mm', ''], ['abc', 'in'], ["12'", '']].map((q) => +msParse(...q).toFixed(3)),
    scale: ["1\" = 1'-0\"", '1:50', "1/4\" = 1'-0\"", "1\" = 20'", '1:1', 'x', '1:0', "3/32\" = 1'"].map((q) => +(msParseScale(q) * 72).toFixed(3)), out: [msLen(95, 'in'), msLen(55.69, 'in'), msLen(95, 'ftin'), msLen(95.99, 'ftin'), msLen(95, 'mm'), msLen(1, 'mm'), msLen(343.11, 'mm'), msLen(95, 'm'), msArea(864, 'ftin'), msArea(864, 'm'), msArea(12.5, 'in')] }));
  check(JSON.stringify(nums.len) === JSON.stringify([95, 95.5, 95, 94.488, 95.5, 95, null, 49.213, null, 144]), 'reads lengths as people type them', JSON.stringify(nums.len));
  check(JSON.stringify(nums.scale) === JSON.stringify([12, 50, 48, 240, 1, null, 0, 128]), 'reads scales', JSON.stringify(nums.scale));
  check(nums.out.join('|') === `95"|55 11/16"|7'-11"|8'-0"|2,413 mm|25.4 mm|8,715 mm|2.413 m|6.00 sq ft|0.56 m²|12.50 sq in`, 'writes them', nums.out.join('|'));

  // the scale: offered from the title block, then the first distance, on the drawing's own ends
  await open('ms_draw.pdf'); check(await p.isHidden('#side-tabs [data-side=ms]'), 'no Measure tab in the side panel until it is used'); const clean = await p.evaluate(() => S.dirty); await measure();
  check(await p.isVisible('#ms-panel') && await p.inputValue('#ms-unit') === 'in' && (await p.innerText('#ms-scale')).includes('Not set'), 'opens its panel, in inches, with no scale yet');
  await click(100, 400); await p.waitForSelector('#dlg-ms[open]'); await p.waitForSelector('#ms-found:not([hidden])'); check((await p.innerText('#ms-found b')).endsWith(`1" = 1'-0"`), 'asks for the scale first; finds the printed one', await p.innerText('#ms-found b')); await shot('scale');
  await p.click('#ms-found'); await click(103, 402); await click(667, 398); check(await vals() === '95"', 'a distance holds on to the ends of the line', await vals()); await shot('dist');
  await p.selectOption('#ms-unit', 'ftin'); check(await vals() === `7'-11"`, 'another unit changes what is there', await vals()); check(await p.evaluate(() => msUnit()) === 'ftin', 'and stays the unit from now on');
  await kind('area'); for (const q of [[152, 251], [365, 252], [364, 392], [151, 393]]) await click(...q); await click(151, 251); check((await vals()).endsWith('6.00 sq ft'), 'an area, closed on its first corner', await vals());
  await kind('path'); await click(150, 250); await click(366, 250); await click(366, 394); await p.keyboard.press('Enter'); check((await vals()).endsWith(`5'-0"`), 'a path, ended with Enter', await vals());
  await kind('dist'); await click(551, 201); await click(521, 301); const cr = await p.evaluate(() => S.items.at(-1).points.flat().map((v) => +v.toFixed(1)).join()); check(cr === '550,200,520,300', 'holds on to the middle of a circle and to a crossing', cr); await shot('all');
  await click(200, 480, 0); await click(400, 483, 0); check(await p.evaluate(() => { const q = S.items.at(-1).points; return Math.abs(q[0][1] - q[1][1]) < 0.01; }), 'nearly level comes out level');
  await p.keyboard.press('Control+z'); check((await all()).length === 4, 'Ctrl+Z takes one back'); await click(200, 480); await p.keyboard.press('Escape'); check(await p.evaluate(() => MS.on && !MS.pts.length) && (await all()).length === 4, 'Esc drops only the one being drawn');

  // the list
  check(await p.$$eval('.ms-row', (l) => l.length) === 4 && await tot() === `Total 14'-4 3/8" 6.00 sq ft`, 'the list, with the total of the lengths and of the areas', await tot());
  await p.click('.ms-row >> nth=0 >> input[type=checkbox]'); await p.click('.ms-row >> nth=1 >> input[type=checkbox]'); check(await tot() === `Total of 2 ticked 6'-5 3/8"`, 'only the ticked ones are added up', await tot()); await shot('ticks');
  await p.click('#ms-sum input'); check((await tot()).startsWith('Total 14'), 'one click ticks them all again'); await p.click('#ms-sum input'); check((await tot()).startsWith('Total of 0'), 'or none', await tot()); await p.click('#ms-sum input');
  const row = async (i) => { const b = await p.locator('.ms-row').nth(i).boundingBox(); return [b.x + 12, b.y + b.height / 2]; }, names = async () => (await all()).map((i) => i[3]).join();
  const g = await row(2), h = await row(0); await p.mouse.move(...g); await p.mouse.down(); await p.mouse.move(g[0], g[1] - 8); await p.mouse.move(h[0], h[1] + 4, { steps: 6 }); await p.mouse.move(h[0], h[1] - 8, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(150);
  check(await names() === 'Path 1,Length 1,Area 1,Length 2', 'dragged to the top of the list', await names()); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); check(await names() === 'Length 1,Area 1,Path 1,Length 2', 'Ctrl+Z puts the order back', await names());
  await p.fill('.ms-row >> nth=0 >> input[type=text]', 'Run A'); await p.keyboard.press('Enter'); check((await all())[0][3] === 'Run A', 'a name of your own'); await p.click('#ms-copy'); await p.waitForTimeout(150);
  const clip = (await p.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/); check(clip.length === 5 && clip[1] === `Run A\t7'-11"\t7.917\tft\t1` && clip[2].includes('\t6\tsq ft\t1'), 'copies rows for Excel', clip.slice(0, 3).join(' / '));
  await p.click('.ms-row >> nth=3 >> button:not(.ms-dot)'); check((await all()).length === 3, 'one deleted from the list');
  await p.click('.ms-row >> nth=0 >> b'); let q = await at(670, 400); await p.mouse.move(...q); await p.mouse.down(); const to = await at(368, 300); await p.mouse.move(q[0] - 30, q[1] - 10); await p.mouse.move(...to, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(100);
  check((await vals()).split(' | ')[0] !== `7'-11"` && (await all()).length === 3, 'an end dragged elsewhere measures again', await vals()); await p.keyboard.press('Control+z'); check((await vals()).startsWith(`7'-11"`), 'and Ctrl+Z puts it back');

  // put away: nothing left in the file; there again the next time, also after closing the file
  const away = async () => p.evaluate(async () => { const t = new TextDecoder('latin1').decode(await buildPdf()); return { n: S.items.length, dirty: S.dirty, undo: S.undo.length, in: /QuickPDFData|QuickPDF/.test(t) && t.length, hid: S.ms.list.length }; });
  check(await p.evaluate(() => !S.dirty), 'measuring does not count as a change'); await done(); let a = await away(); check(!a.n && !a.dirty && !a.undo && a.hid === 3 && !clean, 'Done: off the page, nothing to save or undo', JSON.stringify(a)); check(await p.isVisible('#side-tabs [data-side=ms]'), 'its icon stays: something is measured'); await p.click('#side-tabs [data-side=ms]'); await p.waitForFunction(() => MS.ready); check(await p.isVisible('#ms-panel') && await p.evaluate(() => S.items.some((i) => i.kind === 'measure')), 'and brings the measurements back'); await done(); await away();
  await measure(); check((await all()).length === 3 && (await p.innerText('#ms-scale b')) === `1" = 1'-0"`, 'there again, with the scale', await vals()); await done(); await p.waitForTimeout(700);
  await start(); await open('ms_draw.pdf'); check(!(await all()).length, 'opened again: not on the page'); await measure(); check(await vals() === `7'-11" | 6.00 sq ft | 5'-0"` && (await all())[0][3] === 'Run A', 'remembered on this computer', await vals());
  check(await p.evaluate(() => !/SPOOL|TITLE/i.test(localStorage.getItem(MS_KEY))), 'without the words of the page'); await done();
  await open('ms_plain.pdf'); await measure(); check(!(await all()).length && (await p.innerText('#ms-scale b')) === 'Not set', 'another drawing starts empty');

  await p.hover('#ms-kind [data-m=path]'); await p.waitForTimeout(600); check(/Double-click to end it/.test(await p.innerText('#ttip')), 'Path: its card says how to end it', await p.innerText('#ttip')); await shot('path');
  // no scale printed: a known length
  await click(300, 480); await p.waitForSelector('#dlg-ms[open]'); await p.waitForTimeout(200); check(await p.isHidden('#ms-found'), 'nothing printed, nothing offered'); await p.click('#ms-know'); await click(150, 250); await click(366, 250); await p.waitForSelector('#dlg-ms[open]');
  await p.fill('#ms-val', 'about 3'); await p.click('#ms-ok'); check(await p.evaluate(() => $('#dlg-ms').open && $('#ms-say').classList.contains('bad')), 'says when it cannot read the length'); await shot('type'); await p.fill('#ms-val', `3'-0"`); await p.click('#ms-ok');
  // a hair off level: straightened, unless Alt is held; the line follows the key at once
  await click(200, 420); const spot = await p.evaluate(() => { const pg = S.pages[0], r = pg.el.getBoundingClientRect(); return [r.left + 400 * S.zoom, r.top + 423 * S.zoom]; }); await p.mouse.move(...spot); const lev = () => p.evaluate(() => Math.abs(MS.cur.p[1] - MS.pts[0][1]) < 0.01);
  const l0 = await lev(); check(/Hold Alt/.test(await p.innerText('#ms-hint')), 'the hint names Alt', await p.innerText('#ms-hint')); await p.keyboard.down('Alt'); const l1 = await lev(); await p.keyboard.up('Alt'); const l2 = await lev(); check(l0 && !l1 && l2, 'nearly level comes out level; with Alt held it stays as pointed', [l0, l1, l2].join()); await shot('alt'); await p.keyboard.press('Escape');
  await click(100, 400); await click(670, 400); check(await vals() === `7'-11"`, 'scale from a known length', await vals());
  await p.click('#ms-scale'); await p.click('#ms-type'); // two boxes, a switch for the kind; read back in words
  const say = () => p.innerText('#ms-say').then((t) => t.replace(/\s+/g, ' ').trim()), boxes = () => p.evaluate(() => [MS.sys, $('#ms-a').value, $('#ms-au').value, $('#ms-b').value, $('#ms-bu').value].join('|'));
  check(await p.getAttribute('#ms-a', 'placeholder') === 'e.g. 1/4' && await boxes() === 'imp||in||ft', 'Type the scale: imperial, with an example in each box', await boxes()); await shot('scale0'); await p.click('#ms-ok'); check(await p.evaluate(() => $('#dlg-ms').open && $('#ms-say').classList.contains('bad')), 'empty boxes are not taken');
  await p.fill('#ms-a', '1/4'); await p.fill('#ms-b', '1'); check(await say() === '1/4 inch on paper is 1 foot in real life The same as 1:48', 'reads it back in words', await say()); await shot('scale1');
  await p.fill('#ms-b', `1'-6"`); check(/1:72$/.test(await say()), 'feet and inches typed in the box', await say()); await p.selectOption('#ms-bu', 'yd'); await p.fill('#ms-b', '2'); check(/2 yards in real life The same as 1:288$/.test(await say()), 'other units', await say());
  await p.fill('#ms-a', `3/32" = 1'-0"`); check(await boxes() === 'imp|3/32|in|1|ft', 'a whole scale pasted into one box fills both', await boxes()); await p.fill('#ms-b', '1:20'); check(await boxes() === 'rat|1||20|', 'a ratio, too', await boxes());
  await p.click('#ms-sys [data-v=met]'); await p.fill('#ms-a', '1'); await p.fill('#ms-b', '5'); check(await say() === '1 cm on paper is 5 m in real life The same as 1:500', 'metric', await say()); await shot('scale2'); await p.click('#ms-ok'); check(await p.innerText('#ms-scale b') === '1 cm = 5 m', 'set', await p.innerText('#ms-scale b')); await p.click('#ms-scale'); await p.click('#ms-type'); check(await boxes() === 'met|1|cm|5|m', 'opened again as it was', await boxes());
  await p.click('#ms-sys [data-v=rat]'); await p.fill('#ms-b', '1'); await p.click('#ms-ok'); check(await vals() === `7 15/16"`, 'a corrected scale changes what was measured', await vals()); await done();

  // kept on the page: saved, printed, an ordinary markup
  await open('ms_draw.pdf'); await measure(); await p.check('#ms-keep'); check(await p.evaluate(() => S.dirty), 'kept: counts as a change'); await done(); check((await all()).length === 3, 'stays on the page'); await shot('kept');
  const bytes = Buffer.from(await p.evaluate(async () => { const u = await buildPdf(); let s = ''; for (let i = 0; i < u.length; i += 30000) s += String.fromCharCode(...u.subarray(i, i + 30000)); return btoa(s); }), 'base64'); fs.writeFileSync(OUT + 'ms_kept.pdf', bytes);
  const text = await p.evaluate(async (b64) => { const d = await S.pdfjs.getDocument(docParams(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).promise; return (await (await d.getPage(1)).getTextContent()).items.map((i) => i.str).join('|'); }, bytes.toString('base64')); check(text.includes('6.00 sq ft') && text.includes(`5'-0"`), 'drawn in the saved PDF for every reader');
  await open(OUT + 'ms_kept.pdf', 'ms_kept.pdf'); check((await all()).length === 3 && await p.evaluate(() => !S.dirty), 'opened again: still editable'); await measure(); check((await all()).length === 3 && await p.isChecked('#ms-keep'), 'measuring again: the same ones, not twice');
  await p.uncheck('#ms-keep'); await done(); check(!(await all()).length && await p.evaluate(() => S.dirty), 'unticked: taken out, a change to save'); 

  // the other work around it
  await open('ms_draw.pdf'); await p.keyboard.press('Escape'); await p.keyboard.press('t'); await click(300, 500); await p.keyboard.type('hello'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); const n0 = await p.evaluate(() => [S.items.length, S.undo.length]);
  await measure(); await kind('dist'); await click(150, 394); await click(366, 394); await done(); const n1 = await p.evaluate(() => [S.items.length, S.undo.length]); check(n0.join() === n1.join() && n0[0] === 1, 'your own markups and their undo stay as they were', n0 + ' / ' + n1); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); check(await p.evaluate(() => !S.items.length && !S.dirty), 'Ctrl+Z after Done goes on with them');
  await measure(); await p.keyboard.press('Control+z'); await p.waitForTimeout(80); check((await all()).length === 4, 'undo stops at where measuring started', String((await all()).length));
  await p.evaluate(() => goToPage(2)); await p.waitForTimeout(300); await p.evaluate(() => msGeo(S.pages[2]).job); const turned = await p.evaluate(() => { const pg = S.pages[2], U = pg.transform, f = (x, y) => [U[0] * x + U[2] * y + U[4], U[1] * x + U[3] * y + U[5]]; return [f(100, 612 - 400), f(670, 612 - 400)]; });
  await click(...turned[0], 2); await p.waitForSelector('#dlg-ms[open]'); await p.waitForSelector('#ms-found:not([hidden])'); await p.click('#ms-found'); await click(...turned[0], 2); await click(...turned[1], 2); check((await vals()).endsWith(`7'-11"`), 'a turned page measures the same', await vals()); await shot('turned');
  await p.keyboard.press('Escape'); check(await p.evaluate(() => !MS.on && S.tool === 'select'), 'Esc with nothing started puts it away'); await p.keyboard.press('3'); await p.waitForTimeout(200); check(await p.evaluate(() => MS.on), 'its key is 3'); await p.click('#side-close'); check(await p.evaluate(() => !MS.on), 'closing the panel puts it away, too');

  // page by page, or the whole PDF in one list
  await measure(); const list = () => p.$$eval('#ms-list > *', (l) => l.map((r) => (r.matches('.gr-h') ? `[${r.querySelector('span').textContent} ${r.querySelector('em').textContent}${r.getAttribute('aria-expanded') === 'true' ? '' : ' shut'}]` : r.querySelector('input[type=text]').value)).join(' '));
  const g0 = await list(); check(/^\[Page 1 4\] .+ \[Page 3 1\] \S+ \d+$/.test(g0) && !(await p.$('#ms-list .ms-p')), 'measured on two pages: a heading for each, no page on the rows', g0); await shot('bypage');
  const t0 = await tot(); await p.click('#ms-list .gr-h >> nth=0'); check(/^\[Page 1 4 shut\] \[Page 3 1\] \S+ \d+$/.test(await list()) && await tot() === t0, 'folded away; the total stays', await list()); await p.click('#ms-list .gr-h >> nth=0');
  const ids = () => p.evaluate(() => S.items.filter((i) => i.kind === 'measure').map((i) => i.page + ':' + i.id).join()), i0 = await ids(); await p.focus('.ms-row >> nth=1 >> input[type=text]'); await p.keyboard.press('Alt+ArrowUp'); await p.waitForTimeout(120); const i1 = await ids(), w = (t) => t.split(','); check(w(i1)[0] === w(i0)[1] && w(i1)[1] === w(i0)[0] && w(i1).slice(2).join() === w(i0).slice(2).join(), 'moved within its page', i0 + ' / ' + i1);
  await p.focus('.ms-row >> nth=3 >> input[type=text]'); await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(120); check(await ids() === i1, 'not into another page');
  await p.click('#ms-by [data-v=all]'); check(!(await p.$('#ms-list .gr-h')) && await p.$$eval('#ms-list .ms-p', (l) => l.map((x) => x.textContent).join()) === 'p. 1,p. 1,p. 1,p. 1,p. 3', 'Whole PDF: one list, with the page on each row'); await p.hover('.ms-row >> nth=1'); await shot('whole');
  check(await p.evaluate(() => { const r = document.querySelectorAll('#ms-list .ms-row')[1]; return getComputedStyle(r.querySelector('.ms-p')).visibility === 'hidden' && getComputedStyle(r.querySelector('.bl-x')).opacity === '1' && getComputedStyle(document.querySelector('#ms-list .ms-row .bl-x')).opacity === '0'; }), 'the page turns into the × under the mouse');
  await p.focus('.ms-row >> nth=3 >> input[type=text]'); await p.keyboard.press('Alt+ArrowDown'); await p.waitForTimeout(120); check(w(await ids())[4] === w(i1)[3], 'any order here'); await p.click('#ms-by [data-v=page]'); check((await list()).startsWith('[Page 1 4]') && (await list()).includes('[Page 3 1]'), 'back to pages: still together', await list());
  // one short line over the list, as tall while measuring as between: the list stays put
  const top = () => p.evaluate(() => [Math.round(document.querySelector('#ms-list').getBoundingClientRect().top), document.querySelector('#ms-hint').offsetHeight].join()), h0 = await top(), hs = []; for (const k of ['dist', 'path', 'area']) { await kind(k); hs.push(await top()); await click(200, 480); hs.push(await top()); await click(300, 480, 0); hs.push(await top()); await p.keyboard.press(k === 'dist' ? 'Control+z' : 'Escape'); hs.push(await top()); } await kind('dist');
  check(hs.every((x) => x === h0) && +h0.split(',')[1] < 24, 'the tip: one line, and the list never jumps', [h0, ...new Set(hs)].join(' '));
  // a short window (a small laptop): two whole rows, nothing cut off
  { const vp = p.viewportSize(); await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(250); const o = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), pn = r('#ms-panel'); return { out: ['#ms-kind', '#ms-scale', '#ms-unit', '#ms-col', '#ms-by', '#ms-sum', '#ms-copy', '#ms-done'].filter((q) => { const b = r(q); return !b.width || b.left < pn.left || b.right > pn.right + 1 || b.bottom > innerHeight; }), list: r('#ms-list').height }; }); check(!o.out.length && o.list >= 150, 'a short window: two rows and every button', JSON.stringify(o)); await shot('shortwin'); await p.setViewportSize(vp); await p.waitForTimeout(150); }
  await done();

  // General settings
  await p.evaluate(() => openSettings()); await p.waitForTimeout(200); await p.click('#set-unit label:last-child'); await p.keyboard.press('Escape'); await measure(); check(await p.inputValue('#ms-unit') === 'ftin', 'the print margin has its own unit'); await p.selectOption('#ms-unit', 'mm'); check((await vals()).includes('2,413 mm'), 'millimetres', await vals());
  check(!errs.length, 'no errors', errs.join(' | ')); console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL crashed ' + e.stack); process.exit(1); });

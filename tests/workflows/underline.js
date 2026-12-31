// Underline text and Cross out text (Highlight ▾, keys 1 and 2, right-click on selected words): lines on the words, saved in the PDF, still editable after.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', SH = process.env.QP_SHOTS;
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { chromium } = require('playwright'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  const pdf = Buffer.from(await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(), g = d.addPage([500, 400]), f = await d.embedFont('Helvetica'); g.drawText('Replace the old gasket today', { x: 50, y: 320, size: 20, font: f }); g.drawText('Second line of small words here', { x: 50, y: 290, size: 10, font: f }); return [...await d.save()]; }));
  const open = async (name, buffer) => { await p.setInputFiles('#file-input', { name, mimeType: 'application/pdf', buffer }); await p.waitForFunction((n) => S.fileName === n && S.pages[0]?.text?.querySelector('span'), name); await p.waitForTimeout(500); };
  const items = () => p.evaluate(() => S.items.map((i) => ({ kind: i.kind, x1: i.x1, x2: i.x2, y1: i.y1, y2: i.y2, width: i.width, color: i.color })));
  const span = (t) => p.locator('.textLayer span', { hasText: t }).last();
  const drag = async (t, a, z) => { const r = await span(t).boundingBox(); await p.mouse.move(r.x + r.width * a, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width * z, r.y + r.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(350); };
  await open('words.pdf', pdf);
  await p.keyboard.press('1'); check(await p.evaluate(() => S.tool) === 'underlinesel', 'key 1: Underline text'); await drag('Replace', 0.02, 0.98);
  let l = await items(); check(l.length === 1 && l[0].kind === 'underline' && l[0].y1 === l[0].y2 && l[0].y1 > 80 && l[0].y1 < 86 && l[0].x1 < 54 && l[0].x2 > 290, 'a line just under the words', JSON.stringify(l));
  await p.click('#b-hl'); if (!(await p.isVisible('#hl-menu'))) await p.click('#b-hl'); if (SH) await p.screenshot({ path: SH + '/underline_menu.png' }); await p.click('#hl-menu [data-t=strikesel]'); await drag('Second', 0.02, 0.98);
  l = await items(); check(l.length === 2 && l[1].kind === 'strike' && l[1].y1 > 104 && l[1].y1 < 110 && l[1].width < l[0].width, 'crossed out through the middle, thinner on small words', JSON.stringify(l[1]));
  check(/Underline/.test(await p.evaluate(() => editName(S.items[0]))) && /Cross out/.test(await p.evaluate(() => editName(S.items[1]))), 'named in the Edits list');
  await p.keyboard.press('Control+z'); check((await items()).length === 1, 'undo takes one away'); await p.keyboard.press('Control+y');
  await p.keyboard.press('v'); await span('Replace').dblclick({ position: { x: 20, y: 10 } }); await span('Replace').click({ button: 'right', position: { x: 20, y: 10 } }); await p.waitForTimeout(150); check(await p.isVisible('#ctx-menu [data-a=ul]'), 'right-click on selected words offers both'); await p.click('#ctx-menu [data-a=xo]'); await p.waitForTimeout(350);
  l = await items(); check(l.length === 3 && l[2].kind === 'strike' && l[2].x2 - l[2].x1 < 90, 'only the selected word', JSON.stringify(l[2])); if (SH) await p.screenshot({ path: SH + '/underline_page.png' });
  const out = await p.evaluate(async () => [...await buildPdf()]); await p.evaluate(() => { S.dirty = false; }); await open('again.pdf', Buffer.from(out)); check(JSON.stringify(await items()) === JSON.stringify(l), 'saved, opened again: the same, and still editable');
  // someone who already uses 1 for something keeps it
  await p.evaluate(() => { S.dirty = false; localStorage.setItem('quickpdf.keys.v1', JSON.stringify({ on: true, off: [], keys: { pen: '1' } })); }); await p.reload(); await p.waitForFunction(() => window.QuickPDF); const k = await p.evaluate(() => [soloKey('pen'), soloKey('underlinesel'), soloKey('strikesel')].join()); check(k === '1,4,2', 'own keys stay; the new tool takes a free one', k);
  check(await p.evaluate(() => /Line/.test(drawName('strikesel'))), 'on a scan it points to Line');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

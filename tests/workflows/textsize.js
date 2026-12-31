// The size of a text box: its corners, with Select and Edit, and the corner while typing. Moving never changes it
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'textsize.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open(); p=d.new_page(); p.insert_text((150,150),'Ship to the yard',fontsize=14)
p.insert_textbox((150,300,400,420),'A paragraph that goes on for a few lines, so that the words wrap and stay where they were when it gets bigger.',fontsize=12); d.save(r'${f}')`]);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); const shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/size_${n}.png` }); };
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.[0]?.base && document.querySelector('.textLayer span')); await p.waitForTimeout(400);
  const at = (x, y) => p.evaluate(([x, y]) => { const r = S.pages[0].el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [x, y]), it = () => p.evaluate(() => { const i = S.items[0], b = bbox(i); return { size: i.size, x: b.x, y: b.y, r: b.x + b.w, b: b.y + b.h, undo: S.undo.length, br: i.para?.br?.join(), w: i.para?.w }; });
  const pull = async (k, dx, dy) => { const h = await p.evaluate((k) => handlesOf(S.items[0])[k], k), a = await at(h[0], h[1]), e = await at(h[0] + dx, h[1] + dy); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move((a[0] + e[0]) / 2, (a[1] + e[1]) / 2); await p.mouse.move(...e); await p.mouse.up(); await p.waitForTimeout(120); };
  for (const tool of ['select', 'edittext']) {
    await p.evaluate(async (tool) => { S.items = []; S.undo = []; const pg = S.pages[0], i = await lineItem(pg, (await pageRuns(pg))[0]); S.items.push(i); setTool(tool); S.selected = new Set([i.id]); changed(); }, tool);
    const a = await it(); await p.mouse.move(...await at(400, 600)); await shot(tool); await pull(2, a.r - a.x, a.b - a.y); let c = await it(); check(Math.abs(c.size - 28) < 0.8 && Math.abs(c.x - a.x) < 0.1 && Math.abs(c.y - a.y) < 0.1 && c.undo === 1, `${tool}: bottom right, twice as big, top left stays, one step of undo`, JSON.stringify([a, c]));
    await pull(0, (c.r - c.x) / 2, (c.b - c.y) / 2); const d = await it(); check(Math.abs(d.size - 14) < 0.8 && Math.abs(d.r - c.r) < 0.3 && Math.abs(d.b - c.b) < 0.3, `${tool}: top left, half, bottom right stays`, JSON.stringify(d));
    const m = await at(d.x + 30, (d.y + d.b) / 2), n = await at(d.x + 60, (d.y + d.b) / 2 + 200); await p.mouse.move(...m); await p.mouse.down(); await p.mouse.move((m[0] + n[0]) / 2, (m[1] + n[1]) / 2); await p.mouse.move(...n); await p.mouse.up(); await p.waitForTimeout(100); const q = await it(); check(q.size === d.size && Math.abs(q.r - q.x - d.r + d.x) < 0.01 && Math.abs(q.b - q.y - d.b + d.y) < 0.01 && q.y > d.y + 150, `${tool}: moved, the size stays`, JSON.stringify(q));
  }
  // while typing: the corner of the box, a paragraph keeps its lines
  await p.evaluate(() => { S.items = []; S.undo = []; setTool('edittext'); changed(); }); await p.click('#p-para'); await p.mouse.click(...await at(200, 322)); await p.waitForSelector('.editor-size'); await shot('typing');
  const w = await p.evaluate(() => ({ size: S.editor.item.size, br: S.editor.item.para.br.join(), w: S.editor.item.para.w })), c = await p.locator('.editor-size').boundingBox(), e = await p.locator('.editor:not(.flow)').boundingBox(); await p.mouse.move(c.x + 5, c.y + 5); await p.mouse.down(); await p.mouse.move(c.x + 5 + e.width * 0.2, c.y + 5 + e.height * 0.2); await p.mouse.move(c.x + 5 + e.width * 0.4, c.y + 5 + e.height * 0.4); await p.mouse.up();
  check(await p.evaluate(() => !!S.editor && document.activeElement === S.editor.ta), 'still typing after pulling the corner'); await shot('typing2'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); const g = await it(); check(Math.abs(g.size - w.size * 1.4) < 0.4 && g.br === w.br && Math.abs(g.w / w.w - g.size / w.size) < 0.01, 'paragraph 1.4 times as big, its lines break where they did', JSON.stringify([w, g]));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(100); check(await p.evaluate(() => !S.items.length), 'undone'); check(await p.evaluate(() => !document.querySelector('.editor-size')), 'no corner left behind');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

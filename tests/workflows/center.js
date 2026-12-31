// Center on page, in the menu of the ⋯ button: one thing, several as one, a changed line of the PDF, a turned stamp
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'center.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open(); p=d.new_page(); p.insert_text((72,100),'Table of Contents',fontsize=22); d.save(r'${f}')`]);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.[0]?.base && document.querySelector('.textLayer span')); await p.waitForTimeout(400);
  const menu = async (id) => { await p.evaluate((id) => { const it = S.items.find((i) => i.id === id); itemMenu(it, 500, 300); }, id); return p.$$eval('#ctx-menu button', (l) => l.map((x) => x.firstChild.data)); };
  const mid = (ids) => p.evaluate((ids) => { const l = S.items.filter((i) => ids.includes(i.id)).map((i) => outerBox(i)), x = Math.min(...l.map((b) => b.x)), y = Math.min(...l.map((b) => b.y)), pg = S.pages[0]; return [(x + Math.max(...l.map((b) => b.x + b.w))) / 2 - pg.w / 2, (y + Math.max(...l.map((b) => b.y + b.h))) / 2 - pg.h / 2].map((v) => +v.toFixed(2)); }, ids);
  // a line of the PDF's own, moved a little
  const id = await p.evaluate(async () => { const pg = S.pages[0], it = await lineItem(pg, (await pageRuns(pg))[0]); it.y += 6; S.items.push(it); setTool('select'); changed(); return it.id; });
  const l = await menu(id); check(l.join('|').includes('Center on page|Center top to bottom|Copy|Duplicate'), 'both in the menu, above Duplicate', l.join('|')); if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/center_menu.png' });
  const y = await p.evaluate((id) => S.items.find((i) => i.id === id).y, id), undo = await p.evaluate(() => S.undo.length); await p.click('#ctx-menu [data-a=cx]'); await p.waitForTimeout(100); let m = await mid([id]);
  check(Math.abs(m[0]) < 0.1 && await p.evaluate(([id, y]) => S.items.find((i) => i.id === id).y === y, [id, y]), 'the words in the middle, the height kept', m.join()); check(await p.evaluate((n) => S.undo.length === n + 1, undo), 'one step of undo');
  const fr = await p.evaluate((id) => { const it = S.items.find((i) => i.id === id), t = textSize(it), r = [...document.querySelectorAll('.page svg rect[stroke-dasharray="4 3"]')].map((q) => +q.getAttribute('width')); return [t.w, r]; }, id); check(fr[1].some((w) => Math.abs(w - fr[0]) < 12), 'its outline goes round the words only', JSON.stringify(fr)); if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/center_done.png' });
  await menu(id); await p.click('#ctx-menu [data-a=cx]'); check(await p.evaluate((n) => S.undo.length === n + 1, undo), 'already there: nothing to undo'); await menu(id); await p.click('#ctx-menu [data-a=cy]'); m = await mid([id]); check(Math.abs(m[0]) < 0.1 && Math.abs(m[1]) < 0.1, 'top to bottom too', m.join());
  // dragged far down with Select: the outline keeps its size, and what lies between can be clicked
  const far = await p.evaluate((id) => { const it = S.items.find((i) => i.id === id), pg = S.pages[0], r = pg.el.getBoundingClientRect(), z = S.zoom; const v = { y: it.y, box: outerBox(it), from: [r.left + (it.x + 20) * z, r.top + (it.y + 10) * z] }; return v; }, id);
  await p.mouse.move(...far.from); await p.mouse.down(); await p.mouse.move(far.from[0], far.from[1] - 100, { steps: 4 }); await p.mouse.move(far.from[0] - 30, far.from[1] + 250, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
  const now = await p.evaluate((id) => { const it = S.items.find((i) => i.id === id), o = outerBox(it), c = it.cover; return { y: it.y, box: o, between: hitItem(0, c.x + 20, (c.y + c.h + it.y) / 2)?.id ?? null, old: hitItem(0, c.x + 20, c.y + 8)?.id ?? null, on: hitItem(0, it.x + 20, it.y + 10)?.id === id, size: it.size }; }, id);
  check(now.y > far.y + 100 && Math.abs(now.box.h - far.box.h) < 0.01 && Math.abs(now.box.w - far.box.w) < 0.01, 'dragged far down: it keeps its size', JSON.stringify([far.box, now.box])); check(now.on && now.between === null && now.old === null, 'only a click on the words is a click on it', JSON.stringify(now)); if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/center_far.png' });
  // two boxes as one, and a turned one
  const two = await p.evaluate(() => { const mk = (o) => { const it = { id: S.nextId++, page: 0, kind: 'rect', color: '#e53935', width: 2, ...o }; S.items.push(it); return it.id; }; const a = [mk({ x: 40, y: 200, w: 80, h: 30 }), mk({ x: 160, y: 260, w: 40, h: 30 })]; S.selected = new Set(a); changed(); return a; });
  await menu(two[0]); await p.click('#ctx-menu [data-a=cx]'); m = await mid(two); const gap = await p.evaluate((ids) => { const [a, b] = ids.map((id) => S.items.find((i) => i.id === id)); return b.x - a.x; }, two); check(Math.abs(m[0]) < 0.1 && Math.abs(gap - 120) < 0.01, 'two picked: centered as one, still as far apart', `${m} / ${gap}`);
  const mk = await p.evaluate(() => { const it = { id: S.nextId++, page: 0, kind: 'highlight', color: '#ffeb3b', x: 40, y: 400, w: 80, h: 20 }; S.items.push(it); S.selected = new Set([it.id]); changed(); return it.id; }); check(!(await menu(mk)).some((t) => /Center/.test(t)), 'not for a highlight'); await p.keyboard.press('Escape');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

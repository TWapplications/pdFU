// Edit: Ctrl+click several lines of the PDF and move them together, by dragging or with the arrow keys
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'lines.pdf'), g = path.join(OUT, 'lines-out.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open(); p=d.new_page()
for i,t in enumerate(['Order number','Ship to the yard','Deliver by Friday','Call on arrival','Handle with care','Thank you']): p.insert_text((72,100+20*i),t,fontsize=12)
p.insert_textbox((72,300,320,420),'A paragraph that goes on for a few lines, so that it can be picked as one piece of text and moved along with others.',fontsize=12)
d.new_page().insert_text((72,100),'Second page',fontsize=12); d.save(r'${f}')`]);
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const T = (s) => `${theme}: ${s}`, shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/lines_${theme}_${n}.png` }); };
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.length === 2 && S.pages[0].base && document.querySelector('.textLayer span')); await p.waitForTimeout(400);
    const at = (x, y) => p.evaluate(([x, y]) => { const r = S.pages[0].el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [x, y]);
    const ctrl = async (x, y) => { await p.keyboard.down('Control'); await p.mouse.click(...await at(x, y)); await p.keyboard.up('Control'); await p.waitForTimeout(250); };
    const drag = async (x, y, dx, dy) => { const a = await at(x, y), e = await at(x + dx, y + dy); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move((a[0] + e[0]) / 2, (a[1] + e[1]) / 2); await p.mouse.move(...e); await p.mouse.up(); await p.waitForTimeout(200); };
    const st = () => p.evaluate(() => ({ n: PICK.l.length, items: S.items.map((i) => [i.text, +i.x.toFixed(1), +i.y.toFixed(1)]), dirty: S.dirty, undo: S.undo.length }));
    await p.evaluate(() => setTool('edittext')); await ctrl(90, 116); await ctrl(90, 136); await ctrl(90, 156); let s = await st();
    check(s.n === 3 && !s.items.length && !s.dirty && !s.undo, T('three lines picked: nothing in the PDF has changed'), JSON.stringify(s)); check(await p.evaluate(() => document.querySelectorAll('.pick-line').length === 3 && document.querySelectorAll('.pick-grip').length === 3 && document.querySelector('.pick-join').getAttribute('points').split(' ').length === 3 && !document.querySelector('.editor')), T('each with a blue handle, joined by a line')); await p.mouse.move(...await at(400, 500)); await shot('picked');
    await ctrl(90, 156); check((await st()).n === 2, T('Ctrl+click takes one out again')); await ctrl(90, 156);
    const y0 = await p.evaluate(() => PICK.l.map((o) => [o.it.x, o.it.y])); await drag(90, 136, 60, 20); s = await st();
    check(s.items.length === 3 && s.items.every((i, k) => Math.abs(i[1] - y0[k][0] - 60) < 0.6 && Math.abs(i[2] - y0[k][1] - 20) < 0.6) && s.undo === 1, T('dragged: all three by the same distance, one step of undo'), JSON.stringify(s.items)); await p.mouse.move(...await at(400, 500)); await shot('moved');
    check(await p.evaluate(() => PICK.l.every((o) => Math.abs(pickBox(o).x + 3 - o.it.x) < 1 && pickBox(o).h < 24)), T('the marks went along: only round the words'));
    // moved down by a line, each stands where the next one was: nothing may cover it
    const seen = await p.evaluate(() => { const l = [...document.querySelectorAll('.page')][0].querySelectorAll('svg text'); return [...l].map((t) => { const r = t.getBoundingClientRect(), svg = t.ownerSVGElement, all = [...svg.querySelectorAll('rect, text')], k = all.indexOf(t); return !all.slice(k + 1).some((q) => q.tagName === 'rect' && !q.classList.length && (() => { const o = q.getBoundingClientRect(); return o.left < r.right && o.right > r.left && o.top < r.bottom - 3 && o.bottom > r.top + 3; })()); }); }); check(seen.length === 3 && seen.every(Boolean), T('no cover lies over a moved line'), seen.join());
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('Shift+ArrowUp'); const s2 = await st(); check(s2.n === 3 && s2.items.every((i, k) => Math.abs(i[1] - s.items[k][1] - 1) < 0.11 && Math.abs(i[2] - s.items[k][2] + 10) < 0.11), T('arrow keys: 1, with Shift 10'), JSON.stringify(s2.items)); await p.keyboard.press('Shift+ArrowDown');
    await p.evaluate(async () => { const b = await buildPdf({}); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }).then((s) => fs.writeFileSync(g, Buffer.from(s, 'base64')));
    const o = JSON.parse(execFileSync('python3', ['-c', `
import pymupdf,json
a=pymupdf.open(r'${f}')[0]; b=pymupdf.open(r'${g}')[0]
def L(p): return {''.join(s['text'] for s in l['spans']).strip():[round(v,1) for v in l['spans'][0]['origin']] for k in p.get_text('dict')['blocks'] for l in k.get('lines',[])}
A,B=L(a),L(b); ink=lambda p,y: sum(1 for v in p.get_pixmap(clip=(130,y-10,330,y+3),colorspace=pymupdf.csGRAY).samples if v<128)
print(json.dumps({'d':[[round(B[t][0]-A[t][0]),round(B[t][1]-A[t][1])] if t in B else None for t in A][:6],'ink':[ink(b,y) for y in (140,160,180)]}))`]).toString());
    check(JSON.stringify(o.d) === '[[0,0],[61,20],[61,20],[61,20],[0,0],[0,0]]'.replace('[0,0],[61,20],[61,20],[61,20],[0,0],[0,0]', '[0,0],[61,20],[61,20],[61,20],[0,0],[0,0]') && o.ink.every((v) => v > 60), T('saved: moved there, the others where they were, all of it showing'), JSON.stringify(o));
    for (let i = 0; i < 4; i++) await p.keyboard.press('Control+z'); await p.waitForTimeout(150); s = await st(); check(!s.items.length && !s.n && !s.dirty, T('undone: as it was, nothing picked'), JSON.stringify(s));
    // by the handle; lines apart: what lies between is not part of it
    await ctrl(90, 96); await ctrl(90, 156); let gp = await p.evaluate(() => pickGrip(PICK.l[0])); await p.mouse.click(...await at(...gp)); check((await st()).n === 2 && !(await st()).items.length, T('a click on a handle does nothing')); await drag(...gp, 200, 40); s = await st(); check(s.items.length === 2 && s.items.map((i) => i[0]).join() === 'Order number,Call on arrival', T('dragged by a handle: only the two picked'), JSON.stringify(s.items)); await p.mouse.move(...await at(400, 600)); await shot('apart');
    await p.mouse.click(...await at(90, 116)); await p.waitForTimeout(400); check((await st()).n === 0 && /Ship/.test(await p.evaluate(() => document.querySelector('.editor')?.textContent || '')), T('a click on a line between them lets go, and opens that line')); await p.keyboard.press('Escape'); await p.waitForTimeout(100); await p.evaluate(() => { S.selected.clear(); undo(); }); await p.waitForTimeout(100);
    // Esc, a click elsewhere, a click on one
    await ctrl(90, 116); await ctrl(90, 136); await p.keyboard.press('Escape'); check((await st()).n === 0 && await p.evaluate(() => S.tool === 'edittext'), T('Esc lets go, Edit stays on')); await ctrl(90, 116); await ctrl(90, 136); await p.mouse.click(...await at(90, 116)); await p.waitForTimeout(400); check((await st()).n === 0 && /Ship to/.test(await p.evaluate(() => document.querySelector('.editor')?.textContent || '')), T('a plain click on one opens it')); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    // the handle of an open line says so, and Ctrl+click on another takes the open one along
    await p.evaluate(() => { S.items = []; S.undo = []; S.selected.clear(); changed(); setTool('select'); setTool('edittext'); }); await p.mouse.click(...await at(90, 96)); await p.waitForSelector('.editor-grip'); await p.hover('.editor-grip'); await p.waitForTimeout(700);
    const tip = await p.evaluate(() => document.querySelector('#ttip.on')?.innerText || ''); check(/Move this text/.test(tip) && /Drag to move\nCtrl\+click multiple lines to move them together/.test(tip), T('the handle says how to move multiple lines'), JSON.stringify(tip)); await shot('tip');
    { const h = await p.locator('.editor-grip').boundingBox(), m = [h.x + h.width / 2, h.y + h.height / 2], on = () => p.evaluate(() => !!document.querySelector('#ttip.on')), l = [await on()]; await p.mouse.down(); await p.mouse.move(m[0] + 30, m[1] + 12, { steps: 6 }); await p.waitForTimeout(500); l.push(await on()); await p.mouse.move(...m, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500); await p.mouse.move(m[0] + 2, m[1]); await p.waitForTimeout(450); l.push(await on());
      await p.mouse.move(m[0] + 400, m[1] + 300, { steps: 3 }); await p.mouse.move(...m, { steps: 3 }); await p.waitForTimeout(600); l.push(await on()); check(l.join() === 'true,false,false,true', T('the card goes while dragging, and comes back only after the mouse has left'), l.join()); await p.keyboard.press('Escape'); await p.evaluate(() => { S.items = []; S.undo = []; S.selected.clear(); changed(); }); await p.mouse.click(...await at(90, 96)); await p.waitForSelector('.editor-grip'); }
    await ctrl(90, 136); await p.waitForTimeout(150); s = await st(); check(s.n === 2 && !s.items.length && await p.evaluate(() => !S.editor && PICK.l.map((o) => o.it.text).join() === 'Order number,Deliver by Friday'), T('Ctrl+click with a line open: both picked'), JSON.stringify(s)); await shot('both'); await p.keyboard.press('Escape');
    // a line and a paragraph
    await p.evaluate(() => setTool('edittext')); await p.click('#p-para'); await ctrl(90, 96); await ctrl(120, 330); s = await st(); check(s.n === 2 && !s.items.length, T('Paragraph: whole blocks'), await p.evaluate(() => PICK.l.map((o) => o.it.text.slice(0, 24)).join(' | '))); await drag(120, 330, 40, 30); s = await st(); check(s.items.length === 2 && s.undo === 1, T('moved together'), JSON.stringify(s.items.map((i) => i.slice(1)))); await p.mouse.move(...await at(450, 500)); await shot('para'); await p.click('#p-line');
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

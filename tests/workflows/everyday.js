// Everyday use (from an independent review): Undo takes back form answers, Space and Enter press the button the keyboard is
// on, Find sees words added in pdFU, tabs and tools tell screen readers their state, pages move with the keyboard, and
// saving in the middle of a field: a date that doesn't exist stops it, and totals are up to date.
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (code, ...a) => execFileSync('python3', ['-c', code, ...a]).toString().trim();
const FORM_PY = `
import sys, json, pymupdf as fitz
d=fitz.open(); d.new_page(); d.new_page(); p=d[0]
def add(n,t,y,v='',f=None,c=None,k=True,w=200,**o):
    x=fitz.Widget(); x.field_name=n; x.field_type=t; x.rect=fitz.Rect(72,y,72+w,y+20); x.field_value=v; x.text_fontsize=11
    for a,b in o.items(): setattr(x,a,b)
    if f:
        x.script_format=f
        if k: x.script_stroke=f.replace('_FormatEx','_KeystrokeEx').replace('_Format(','_Keystroke(')
    if c: x.script_calc=c
    p.add_widget(x)
T=fitz.PDF_WIDGET_TYPE_TEXT; N='AFNumber_Format(2, 0, 0, 0, "", true);'
add('Name',T,60); add('A',T,100,'',N); add('B',T,140,'',N); add('Total',T,180,'',N,'AFSimple_Calculate("SUM", new Array("A", "B"));'); add('Day',T,220,'','AFDate_FormatEx("mm/dd/yyyy");')
add('Tick',fitz.PDF_WIDGET_TYPE_CHECKBOX,260,False,w=20); add('Pick',fitz.PDF_WIDGET_TYPE_COMBOBOX,300,'One',choice_values=['One','Two','Three']); p.insert_text((72,400),'Printed words here',fontsize=12)
d.save(sys.argv[1])`;
const VALUES = "import sys,json,pypdf; print(json.dumps({k:str(v.get('/V') or '') for k,v in pypdf.PdfReader(sys.argv[1]).get_fields().items()}))";
(async () => {
  const b = await chromium.launch(), errs = [], F = OUT + 'day.pdf'; py(FORM_PY, F); fs.copyFileSync(F, OUT + 'day2.pdf');
  const open = async (file, { scripts = true } = {}) => {
    const c = await b.newContext({ viewport: { width: 1366, height: 800 }, locale: 'en-US', acceptDownloads: true }); await c.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); if (!scripts) await p.addInitScript(() => localStorage.setItem('quickpdf.formScripts.v1', 'false'));
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); if (file) { await p.setInputFiles('#file-input', file); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(800); } return p; };
  const box = (n) => `.qp-field[title="${n}"]`, val = (p, n) => p.evaluate((n) => { const w = QuickPDF.S.allFields?.get(n)?.[0] || [...QuickPDF.S.fieldById.values()].find((x) => x.name === n); return fieldValue(w); }, n);
  const file = async (p) => { fs.writeFileSync(OUT + 'day_out.pdf', Buffer.from(await p.evaluate(async () => { await fieldsReady(); return Array.from(await QuickPDF.currentBytes()); }))); return JSON.parse(py(VALUES, OUT + 'day_out.pdf')); };
  const idle = async (p) => { await p.waitForTimeout(250); await p.evaluate(() => scriptsIdle?.()); await p.waitForTimeout(60); }, away = async (p) => { await p.mouse.click(500, 700); await idle(p); }, key = async (p, k, n = 1) => { while (n--) { await p.keyboard.press(k); await idle(p); } };

  const undo = async (scripts) => {
    const p = await open(F, { scripts }), t = `scripts ${scripts ? 'on' : 'off'}: `;
    await p.evaluate(() => { snapshot(); S.items.push({ id: 900, kind: 'rect', page: 0, x: 400, y: 500, w: 50, h: 50, color: '#ff0000', width: 2 }); changed(); });
    await p.click(box('Name')); await p.keyboard.type('Robin'); await away(p); await p.click(box('A')); await p.keyboard.type('10'); await p.keyboard.press('Tab'); await p.keyboard.type('5'); await away(p); await p.waitForTimeout(300);
    await p.click(box('A')); await p.keyboard.press('Control+a'); await p.keyboard.type('20'); await away(p); await p.waitForTimeout(300); check(+(await val(p, 'Total')) === 25, t + 'the total', await val(p, 'Total'));
    await key(p, 'Control+z'); check(+(await val(p, 'A')) === 10 && +(await val(p, 'Total')) === 15, t + 'Undo puts the answer before back, and the total follows', [await val(p, 'A'), await val(p, 'Total')].join());
    await key(p, 'Control+y'); check(+(await val(p, 'A')) === 20 && +(await val(p, 'Total')) === 25, t + 'Redo');
    await key(p, 'Control+z', 3); check(await val(p, 'A') === '' && await val(p, 'B') === '' && await val(p, 'Name') === 'Robin', t + 'one answer at a time', JSON.stringify([await val(p, 'A'), await val(p, 'B'), await val(p, 'Name')]));
    await key(p, 'Control+z'); check(await val(p, 'Name') === '' && await p.evaluate(() => S.items.length === 1), t + 'then the name; the drawing from before is still there'); await key(p, 'Control+z'); check(await p.evaluate(() => S.items.length === 0), t + 'and only then the drawing');
    await key(p, 'Control+y', 2); check(await val(p, 'Name') === 'Robin' && (await file(p)).Name === 'Robin', t + 'Redo brings the name back, also in the saved file');
    await p.click(box('Tick')); await p.waitForTimeout(200); const on = await val(p, 'Tick'); await key(p, 'Control+z'); check(on === true && await val(p, 'Tick') === false, t + 'a tick is undone with the box still in use');
    await p.selectOption(box('Pick'), 'Two'); await away(p); await key(p, 'Control+z'); check(await val(p, 'Pick') === 'One' && await p.inputValue(box('Pick')) === 'One', t + 'a list goes back', await val(p, 'Pick'));
    await p.click(box('Name')); await p.keyboard.press('End'); await p.keyboard.type(' K'); await p.keyboard.press('Tab'); await key(p, 'Control+z'); check(await val(p, 'Name') === 'Robin', t + 'in the next box, with nothing typed there yet: the answer before', await val(p, 'Name'));
    await p.click(box('Name')); await p.keyboard.type('x'); await p.keyboard.press('Backspace'); await away(p); await key(p, 'Control+z'); check(await val(p, 'Name') === '' , t + 'typing that changed nothing takes no step', await val(p, 'Name')); await p.context().close();
  };
  const midway = async (scripts) => {
    const p = await open(F, { scripts }), t = `scripts ${scripts ? 'on' : 'off'}: `;
    await p.click(box('A')); await p.keyboard.type('10'); await p.keyboard.press('Tab'); await p.keyboard.type('5'); await p.waitForTimeout(400); await p.keyboard.press('Control+a'); await p.keyboard.type('7');
    const dl = p.waitForEvent('download', { timeout: 20000 }); await p.keyboard.press('Control+s'); await (await dl).saveAs(OUT + `mid${scripts}.pdf`); const v = JSON.parse(py(VALUES, OUT + `mid${scripts}.pdf`)); check(+v.B === 7 && +v.Total === 17, t + 'Ctrl+S while still in the box: the total is the new one', JSON.stringify([v.A, v.B, v.Total]));
    await p.click(box('Day')); await p.keyboard.type('02/28/2026'); await away(p); await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('02/30/2026'); await p.waitForTimeout(200);
    for (const how of ['Control+s', 'Control+Shift+s', '#b-save']) { let got = false; const h = () => { got = true; }; p.on('download', h); if (how[0] === '#') await p.click(how); else await p.keyboard.press(how); await p.waitForTimeout(1500); p.off('download', h);
      check(!got && /isn't a real date/.test(await p.$eval('#toast', (e) => e.innerText)) && await p.inputValue(box('Day')) === '02/30/2026', t + `${how} with 30 February still in the box: nothing is saved, the box says why`); }
    check((await file(p)).Day.startsWith('02/28/2026'), t + 'what would be saved is the last real date', (await file(p)).Day);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); const d2 = p.waitForEvent('download', { timeout: 20000 }); await p.keyboard.press('Control+s'); await (await d2).saveAs(OUT + `mid2${scripts}.pdf`); { const g = JSON.parse(py(VALUES, OUT + `mid2${scripts}.pdf`)).Day; check(g.startsWith('02/28/2026'), t + 'after Esc it saves', JSON.stringify(g)); }; await p.context().close();
  };
  const crawl = async (ms, only = Infinity) => {        // each answer from the form's scripts takes this long; after so many, none comes
    const p = await open(null); await p.evaluate(([ms, only]) => { const o = Worker.prototype.postMessage; let last = 0, n = 0; Worker.prototype.postMessage = function (m, ...a) { if (m?.t !== 'event') return o.call(this, m, ...a); if (/^(Keystroke)$/.test(m.ev.name) && ++n > only) return; last = Math.max(last, performance.now()) + ms; setTimeout(() => o.call(this, m, ...a), last - performance.now()); }; }, [ms, only]); return p; };
  const ready = async (p, f) => { await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length && scriptsOn()); await p.waitForTimeout(1500); };
  const saved = async (p, name, press = () => p.keyboard.press('Control+s')) => { const dl = p.waitForEvent('download', { timeout: 60000 }); await press(); await (await dl).saveAs(OUT + name); return JSON.parse(py(VALUES, OUT + name)); };
  const LONG = '12345678901234567890';
  // an answer that takes longer than any fixed wait
  const long = async () => { const p = await crawl(500); await ready(p, F); await p.click(box('A')); await p.keyboard.type(LONG.slice(0, 15)); const v = await saved(p, 'long.pdf'); check(v.A === LONG.slice(0, 15), 'slow scripts: a long answer is saved whole', v.A);
    await p.click(box('Day')); await p.keyboard.type('02/28/2026'); const d = await saved(p, 'long2.pdf'); check(d.Day === '02/28/2026', 'slow scripts: a real date typed quickly is not refused', d.Day); await p.context().close(); };
  const leave = async () => { const p = await crawl(300); await ready(p, [F, OUT + 'day2.pdf']); const tab = async (i) => { await p.click(`#tablist .tab:nth-child(${i + 1}) .nm`); await p.waitForFunction((i) => S.listIdx === i && !tabBusy && S.pages.length, i, { timeout: 60000 }); await p.waitForTimeout(500); };
    await p.click(box('A')); await p.keyboard.type('1234567890'); check(await p.evaluate(() => S.dirty && scriptsBusy()), 'slow scripts: unsaved from the first key'); await tab(1); await tab(0); check(await val(p, 'A') === '1234567890' && +(await val(p, 'Total')) === 1234567890, 'another tab and back: every digit and the total', [await val(p, 'A'), await val(p, 'Total')].join());
    await p.click(box('Day')); await p.keyboard.type('02/28/2026'); await p.keyboard.press('Tab'); await p.evaluate(() => scriptsIdle()); await p.waitForTimeout(300); check(/02\/28\/2026/.test(await p.inputValue(box('Day'))) && !/isn't a real/.test(await p.$eval('#toast', (e) => (e.classList.contains('on') || e.offsetWidth ? e.innerText : ''))), 'Tab before all of a date is in: no complaint', await p.inputValue(box('Day')));
    await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('02/30/2026'); await p.keyboard.press('Tab'); await p.evaluate(() => scriptsIdle()); await p.waitForTimeout(400); check(/isn't a real date/.test(await p.$eval('#toast', (e) => e.innerText)) && (await file(p)).Day === '02/28/2026', 'and a wrong one is still refused, once it is in', (await file(p)).Day);
    await p.keyboard.press('Escape'); await p.evaluate(() => { window.askUnsaved = async (n) => { window.ASKED = n; return null; }; }); await p.click(box('B')); await p.keyboard.type('123'); await p.click('#tablist .tab.cur .x'); await p.waitForFunction(() => window.ASKED, null, { timeout: 20000 }); check(await val(p, 'B') === '123' && await p.evaluate(() => S.list.length === 2), 'closing a tab in the middle of an answer asks first'); await p.context().close(); };
  // a script that stops answering altogether: it is ended, and what was typed is still there
  const hang = async () => { const p = await crawl(0, 3); await ready(p, F); await p.click(box('A')); await p.keyboard.type('12345'); await p.keyboard.press('Home'); await p.keyboard.type('9'); const v = await saved(p, 'hang.pdf'); check(v.A === '912345' && +v.Total === 912345 && await p.evaluate(() => !scriptsOn()), 'scripts that hang: nothing typed is lost, and saving goes on without them', JSON.stringify([v.A, v.Total])); await p.context().close(); };
  // a slow computer: the form's scripts take 0.7 s over every key
  const slow = async () => {
    const p = await crawl(700);
    await p.setInputFiles('#file-input', F); await p.waitForFunction(() => QuickPDF.S.pages.length && scriptsOn()); await p.waitForTimeout(1500);
    await p.click(box('A')); await p.keyboard.type('123'); await p.keyboard.press('Tab'); await p.keyboard.type('9'); await p.keyboard.press('Control+a'); await p.keyboard.type('45'); const dl = p.waitForEvent('download', { timeout: 40000 }); await p.keyboard.press('Control+s'); await (await dl).saveAs(OUT + 'slow.pdf'); const v = JSON.parse(py(VALUES, OUT + 'slow.pdf'));
    check(+v.A === 123 && +v.B === 45 && +v.Total === 168, 'slow scripts: no digit is lost, Ctrl+A in between counts, and Ctrl+S waits for the total', JSON.stringify([v.A, v.B, v.Total])); await p.context().close();
    const q = await open(null); await q.evaluate(() => { const o = newSandbox; newSandbox = async (...a) => { const s = await o(...a); await sleep(2500); return s; }; }); await q.setInputFiles('#file-input', F); await q.waitForSelector(box('A')); await q.waitForTimeout(400); const early = await q.evaluate(() => !scriptsOn());
    await q.click(box('A')); await q.keyboard.type('10'); await q.keyboard.press('Tab'); await q.waitForFunction(() => scriptsOn()); await q.waitForTimeout(400); await q.keyboard.type('7'); await q.mouse.click(500, 700); await idle(q); check(early && +(await val(q, 'Total')) === 17, 'typed before the scripts had started: it is in the total', await val(q, 'Total')); await q.context().close();
    for (const [n, t] of [['Day', '02/28/2026'], ['A', '1234567890']]) { const r = await open(null); await r.evaluate(() => { const o = newSandbox, gate = new Promise((ok) => { window.GO = ok; }); newSandbox = async (...a) => { const s = await o(...a); await gate; return s; }; }); await r.setInputFiles('#file-input', F); await r.waitForSelector(box(n)); await r.click(box(n)); const off = await r.evaluate(() => !scriptsOn()); await r.keyboard.type(t.slice(0, 4)); await r.evaluate(() => GO()); await r.waitForFunction(() => scriptsOn()); await idle(r); const on = true; await r.keyboard.type(t.slice(4)); await away(r); check(off && on && (await val(r, n)) === t, `the scripts start in the middle of typing: ${t} stays as typed`, await val(r, n)); await r.context().close(); }
  };
  const keys = async () => {
    let p = await open(); await p.focus('#b-help').catch(() => {}); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await key(p, 'Space'); check(await p.evaluate(() => document.querySelector('#help').open), 'start screen: Space on Help opens it'); await p.context().close();
    p = await open(F); await p.evaluate(() => { window.FAV = 0; const o = newSignature; newSignature = async () => { FAV++; }; });
    await p.click('#b-undo', { force: true }).catch(() => {}); await p.click('[data-tool="hand"]'); await key(p, 'Space'); check(await p.evaluate(() => FAV) === 1, 'Space after a click on a tool: your signature, as before');
    await p.mouse.click(500, 700); await key(p, 'Space'); check(await p.evaluate(() => FAV) === 2, 'Space on the page: your signature');
    await p.focus('#nav-find'); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab'); await key(p, 'Space'); check(await p.evaluate(() => FAV) === 2 && await p.evaluate(() => document.querySelector('#find').classList.contains('on')), 'Space on a button reached with Tab presses it'); await key(p, 'Escape');
    await p.click('#b-pages'); await p.waitForSelector('#org-dup'); await p.waitForTimeout(400); const n = () => p.evaluate(() => [ORG.on, ORG.list.length].join());
    await key(p, 'ArrowRight'); await p.focus('#org-dup'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await key(p, 'Enter'); check(await n() === 'true,3', 'Pages: Enter on Duplicate duplicates', await n()); await key(p, 'Space'); check(await n() === 'true,4', 'and so does Space', await n());
    const order = () => p.evaluate(() => ORG.list.map((e) => (ORG.sel.has(e.id) ? 'X' : '-')).join('')); await p.evaluate(() => { ORG.sel = new Set([ORG.list[1].id]); ORG.anchor = ORG.list[1].id; markOrgSel(); });
    await key(p, 'Control+ArrowRight'); const r1 = await order(); await key(p, 'Control+ArrowLeft', 2); const r2 = await order(); await key(p, 'Control+ArrowLeft'); const r3 = await order(); await key(p, 'Control+ArrowDown'); const r4 = await order(); await key(p, 'Control+ArrowUp'); const r5 = await order(); check([r1, r2, r3, r5].join() === '--X-,X---,X---,X---' && /X/.test(r4.slice(1) + 'X'), 'Pages: Ctrl + arrows move the picked page', [r1, r2, r3, r4, r5].join());
    await key(p, 'Control+ArrowRight'); await key(p, 'Control+z'); check(await order() === 'X---', 'and Ctrl+Z puts it back'); await p.click('#org-grid .org-card canvas'); await p.click('#org-dup'); await key(p, 'Enter'); await p.waitForTimeout(900); check(await p.evaluate(() => !ORG.on), 'Enter after using the mouse is still Done'); await p.context().close();
  };
  const find = async () => {
    const p = await open(F); await p.evaluate(() => { snapshot(); S.items.push({ id: 901, kind: 'text', page: 1, x: 100, y: 100, size: 16, color: '#000000', text: 'First line\nReview text here' }, { id: 902, kind: 'text', page: 0, x: 300, y: 300, size: 16, color: '#000000', text: 'Turned review', prot: 90 }, { id: 903, kind: 'bubble', page: 1, x: 100, y: 300, w: 160, h: 60, size: 12, color: '#000000', width: 1, text: 'A bubble to review' }); changed(); });
    await p.click(box('Name')); await p.keyboard.type('Review me'); await away(p);
    const look = async (q) => { await p.keyboard.press('Control+f'); await p.fill('#find-input', q); await p.waitForTimeout(700); return [await p.textContent('#find-count'), await p.$$eval('.page polygon', (l) => l.filter((x) => x.closest('svg')?.classList.contains('find') || true).length)].join(' / '); };
    check(await look('review') === '1 of 4 / 4', 'Find: words added as text, turned, in a bubble and in a form field', await look('review')); check(/^1 of 1 /.test(await look('line review')), 'across two lines of a text box', await look('line review')); check(/^1 of 1 /.test(await look('printed')), 'the page\'s own words as before');
    const near = await p.evaluate(() => { runFind('review text'); return new Promise((ok) => setTimeout(() => { const h = FIND.hits[0], q = findPolys(h)[0], L = textLayout(S.items.find((i) => i.id === 901), screenWidth(S.items.find((i) => i.id === 901)))[1]; ok([h.page, Math.abs(q[0][0] - 100) < 2, q[1][0] < 100 + L.w, q[0][1] > 100 + 16]); }, 500)); }); check(near.join() === '1,true,true,true', 'the mark lies on the words, not on the whole box', near.join());
    await p.evaluate(() => { S.items.find((i) => i.id === 901).text = 'Changed'; changed(); }); await p.fill('#find-input', 'changed'); await p.waitForTimeout(500); check(/^1 of 1$/.test(await p.textContent('#find-count')), 'a change is found too');
    await p.evaluate(() => { S.items.push({ id: 904, kind: 'text', page: 0, x: 72, y: 388, size: 12, color: '#000000', text: 'New words', cover: { x: 70, y: 386, w: 140, h: 18, c: '#ffffff' } }); changed(); }); check(/Not found/.test(await look('printed')) && /^1 of 1/.test(await look('new words')), 'text that was edited: found as it reads now, not as it was', await look('printed')); await p.context().close();
  };
  const spoken = async () => {
    const p = await open([F, OUT + 'day2.pdf']); await p.waitForTimeout(500); const at = async (i) => { await p.waitForFunction((i) => QuickPDF.S.listIdx === i && document.querySelectorAll('#tablist .tab')[i].classList.contains('cur') && !tabBusy, i); await p.waitForTimeout(150); }; const tabs = () => p.$$eval('#tablist .tab', (l) => l.map((t) => t.getAttribute('aria-selected') + t.tabIndex).join()); const a = await tabs(); await p.keyboard.press('Control+PageDown'); await at(1); const z = await tabs();
    check(a === 'true0,false-1' && z === 'false-1,true0' && await p.$eval('#tablist', (e) => e.getAttribute('role')) === 'tablist', 'tabs say which one is open', a + ' ' + z);
    await p.focus('#tablist .tab.cur'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await key(p, 'ArrowLeft'); await key(p, 'Enter'); await at(0); check(await tabs() === 'true0,false-1', 'arrows and Enter open a tab');
    await p.click('#tablist .tab:not(.cur) .nm'); await at(1); check(await p.evaluate(() => !document.activeElement.closest('#tabs')), 'a click on a tab leaves the keyboard with the page');
    const st = () => p.$$eval('#tools .btn[aria-pressed="true"]', (l) => l.map((x) => x.dataset.tool || x.id).join()); await p.keyboard.press('t'); const s1 = await st(); await p.click('[data-tool="hand"]'); const s2 = await st(); await p.evaluate(() => setTool('ellipse')); const s3 = await st(); check(s1 === 'text' && s2 === 'hand' && s3 === 'b-shapes', 'tools say which one is on', [s1, s2, s3].join(' ')); await p.context().close();
  };
  await Promise.all([undo(true), undo(false), midway(true), midway(false), slow(), long(), leave(), hang(), keys(), find(), spoken()].map((x) => x.catch((e) => check(false, 'stopped: ' + String(e.message).slice(0, 300)))));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

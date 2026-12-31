// Forms with scripts, when the scripts start late or answer slowly: what is typed always goes in whole and in order.
// First what an independent review found, then random visits to a form, each done twice: slowly, waiting for every
// answer, and as fast as it goes with slow scripts. Both must end with the same file. QP_SEEDS=from-to runs others.
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (code, ...a) => execFileSync('python3', ['-c', code, ...a]).toString().trim();
const FORM_PY = `
import sys, pymupdf as fitz
d=fitz.open(); d.new_page(); p=d[0]
def add(n,t,y,v='',f=None,c=None,w=300,**o):
    x=fitz.Widget(); x.field_name=n; x.field_type=t; x.rect=fitz.Rect(72,y,72+w,y+20); x.field_value=v; x.text_fontsize=11
    for a,b in o.items(): setattr(x,a,b)
    if f: x.script_format=f; x.script_stroke=f.replace('_FormatEx','_KeystrokeEx').replace('_Format(','_Keystroke(').replace('yyyy");','yyyy"); // every key')
    if c: x.script_calc=c
    p.add_widget(x)
# (a date with nothing but Adobe's own two scripts gets no key by key check from pdf.js: the comment keeps it)
T=fitz.PDF_WIDGET_TYPE_TEXT; N='AFNumber_Format(2, 0, 0, 0, "", true);'
add('Plain',T,60); add('A',T,100,'0',N); add('B',T,140,'',N); add('Day',T,180,sys.argv[2],'AFDate_FormatEx("mm/dd/yyyy");')
add('Pick',fitz.PDF_WIDGET_TYPE_COMBOBOX,220,'1',choice_values=['1','5','10']); add('Tick',fitz.PDF_WIDGET_TYPE_CHECKBOX,260,False,w=20)
add('Total',T,300,'',N,'AFSimple_Calculate("SUM", new Array("A", "B", "Pick"));'); add('Twice',T,340,'0',None,'event.value = getField("Plain").value.length + 2 * getField("A").value + (getField("Tick").value == "Off" ? 0 : 1000);')
d.save(sys.argv[1])`;
const VALUES = "import sys,json,pypdf; print(json.dumps({k:str(v.get('/V') or '') for k,v in pypdf.PdfReader(sys.argv[1]).get_fields().items()}))";
(async () => {
  const b = await chromium.launch(), errs = [], F = OUT + 'order.pdf', E = OUT + 'order_empty.pdf', G = OUT + 'order2.pdf'; py(FORM_PY, F, '02/28/2026'); py(FORM_PY, E, ''); fs.copyFileSync(E, G);
  // ms: each answer takes this long; start: the scripts wait for GO(); only: after so many keys no answer comes
  const open = async (files, { ms = 0, start = false, only = 1e9 } = {}) => {
    const c = await b.newContext({ viewport: { width: 1200, height: 800 }, locale: 'en-US', acceptDownloads: true }); await c.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.evaluate(([ms, start, only]) => { window.SLOW = ms; const o = Worker.prototype.postMessage; let last = 0, n = 0; Worker.prototype.postMessage = function (m, ...a) { if (m?.t !== 'event') return o.call(this, m, ...a); if (m.ev.name === 'Keystroke' && ++n > only) return; last = Math.max(last, performance.now()) + SLOW; if (last <= performance.now()) o.call(this, m, ...a); else setTimeout(() => o.call(this, m, ...a), last - performance.now()); };
      if (start) { const s = newSandbox, gate = new Promise((ok) => { window.GO = ok; }); newSandbox = async (...a) => { const x = await s(...a); await gate; return x; }; } }, [ms, start, only]);
    await p.setInputFiles('#file-input', files); await p.waitForSelector(box('Plain')); if (!start) await p.waitForFunction(() => scriptsOn() && !scriptsBusy()); return p; };
  const box = (n) => `.qp-field[title="${n}"]`, val = (p, n) => p.evaluate((n) => String(fieldValue([...S.fieldById.values()].find((x) => x.name === n))), n), all = async (p) => { const o = {}; for (const n of ['Plain', 'A', 'B', 'Day', 'Pick', 'Tick', 'Total', 'Twice']) o[n] = await val(p, n); return o; };
  const idle = async (p) => { await p.evaluate(() => scriptsIdle()); await p.waitForTimeout(50); }, away = (p) => p.mouse.click(600, 700);
  const save = async (p, name) => { const dl = p.waitForEvent('download'); await p.keyboard.press('Control+s'); await (await dl).saveAs(OUT + name); return JSON.parse(py(VALUES, OUT + name)); };
  const tab = async (p, i) => { await p.click(`#tablist .tab:nth-child(${i + 1}) .nm`); await p.waitForFunction((i) => S.listIdx === i && !tabBusy && S.pages.length && S.fieldById.size && S.pages[0].forms, i); };

  const found = [
    async () => { const p = await open([F, G]); await p.selectOption(box('Pick'), '5'); await p.click(box('Tick')); await idle(p); await tab(p, 1); await tab(p, 0); await p.click(box('A')); await p.keyboard.press('Control+a'); await p.keyboard.type('7'); await away(p); await idle(p); const v = await save(p, 'o1.pdf'); check(+v.Total === 12 && +v.Twice === 1014, 'another tab and back: totals still count the list and the tick', JSON.stringify([v.Total, v.Twice])); return p; },
    async () => { const p = await open(F, { start: true }); await p.selectOption(box('Pick'), '10'); await p.click(box('Tick')); await p.evaluate(() => GO()); await idle(p); await p.click(box('A')); await p.keyboard.press('Control+a'); await p.keyboard.type('7'); await away(p); await idle(p); const v = await save(p, 'o1b.pdf'); check(+v.Total === 17 && +v.Twice === 1014 && v.Pick === '10', 'a list and a tick changed before the scripts start count', JSON.stringify([v.Pick, v.Total, v.Twice])); return p; },
    async () => { const p = await open(F, { start: true }); await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('12/25/2026'); await p.evaluate(() => GO()); await idle(p); const s = await p.inputValue(box('Day')), v = await save(p, 'o2.pdf'); check(s === '12/25/2026' && v.Day === s, 'a date typed over another while the scripts start', s + ' ' + v.Day); return p; },
    async () => { const p = await open(F, { start: true }); await p.click(box('A')); await p.keyboard.press('Control+a'); await p.keyboard.type('7'); setTimeout(() => p.evaluate(() => GO()), 1500); const v = await save(p, 'o3.pdf'); check(+v.Twice === 14 && +v.A === 7, 'saving before the scripts have started waits for the totals', JSON.stringify([v.A, v.Twice])); return p; },
    async () => { const p = await open(F, { ms: 600 }); await p.click(box('Plain')); await p.keyboard.type('ABC'); await p.keyboard.press('Tab'); await p.click(box('Plain')); await p.keyboard.press('End'); await p.keyboard.type('D'); await idle(p); const v = await save(p, 'o4.pdf'); check(v.Plain === 'ABCD', 'back in a box before its last answer has come: nothing is lost', v.Plain); return p; },
    async () => { const p = await open(F, { ms: 300 }); await p.click(box('B')); await p.keyboard.type('123'); await p.waitForTimeout(400); await p.click(box('Plain')); await p.click(box('B')); await p.keyboard.type('4'); await idle(p); const a = await val(p, 'B'); await p.keyboard.press('Control+z'); await idle(p); const u = await val(p, 'B'); await p.keyboard.press('Control+z'); await idle(p); check(+a === 1234 && +u === 123 && await val(p, 'B') === '', 'Undo goes back to the whole answer of the visit before', [a, u, await val(p, 'B')].join()); return p; },
    async () => { const p = await open(F, { only: 4 }); await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('02/30/2026'); let got = false; p.on('download', () => { got = true; }); await p.keyboard.press('Control+s'); await p.waitForFunction(() => !scriptsOn(), null, { timeout: 20000 }); await p.waitForTimeout(1200); const s = await p.inputValue(box('Day')); await p.click(box('Day')); await p.keyboard.press('Escape'); await p.waitForTimeout(200); const v = await save(p, 'o6.pdf'); check(!got || v.Day === '02/28/2026', 'the last real date is known after a script hangs', [got, s, v.Day].join()); return p; },
    async () => { const p = await open(F, { ms: 150 }); await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('02/30/2026'); await p.keyboard.press('Escape'); await away(p); await idle(p); const s = await p.inputValue(box('Day')); check(s === '02/28/2026' && await val(p, 'Day') === s && !(await p.evaluate(() => /isn't a real/.test(document.querySelector('#toast').innerText))), 'Esc right after a wrong date takes it back', s); return p; },
    async () => { const p = await open(F, { ms: 150 }); await p.click(box('Day')); await p.keyboard.press('Control+a'); await p.keyboard.type('02/30/2026'); await p.click(box('Plain')); await p.keyboard.type('Robin', { delay: 80 }); await idle(p); await p.keyboard.type('!'); check(await val(p, 'Plain') === 'Robin!' && await val(p, 'Day') === '02/28/2026', 'a wrong date found late does not pull the typing out of another box', await val(p, 'Plain')); return p; },
  ];

  // random visits
  const plan = (seed) => { let x = seed * 2654435761 % 4294967296; const r = (n) => { x = (x * 1664525 + 1013904223) % 4294967296; return Math.floor(x / 4294967296 * n); }, L = [], num = () => String(r(9000) + 1), n = 8 + r(8);
    for (let i = 0; i < n; i++) { const k = r(20), f = ['Plain', 'A', 'B'][r(3)];
      if (k < 9) { L.push(['click', f]); if (r(3) === 0) L.push(['key', 'Control+a']); L.push(['type', f === 'Plain' ? ['ab', 'Hello', 'x y', 'Q'][r(4)] : num()]); for (let j = r(3); j > 0; j--) L.push(['key', ['Backspace', 'ArrowLeft', 'Home', 'End', 'Delete'][r(5)]]); if (r(2)) L.push(['type', f === 'Plain' ? 'z' : String(r(10))]); }
      else if (k < 11) { L.push(['click', 'Day'], ['key', 'Control+a'], ['type', ['02/28/2026', '12/31/2027', '1/5/2026'][r(3)]]); if (r(3) === 0) L.push(['key', 'Escape']); }
      else if (k < 13) L.push(['click', 'A'], ['key', 'Control+a'], ['type', num()], ['key', 'Tab'], ['type', num()], ['key', 'Shift+Tab'], ['type', num()]);
      else if (k < 15) L.push(['pick', ['1', '5', '10'][r(3)]]); else if (k < 17) L.push(['click', 'Tick']); else if (k < 18) L.push(['tabs']); else L.push(['away'], ['undo']); }
    return { L, ms: [20, 60, 150][r(3)], start: r(2) === 0, go: r(L.length) }; };
  const run = async (seed, fast) => { const { L, ms, start, go } = plan(seed), late = fast && start, p = await open([E, G], { ms: fast ? ms : 0, start: late }); let i = 0, went = !late;
    for (const [what, x] of L) { if (!went && (i++ >= go || what === 'tabs' || what === 'undo')) { went = true; await p.evaluate(() => GO()); }
      if (what === 'click') await p.click(box(x)); else if (what === 'type') await p.keyboard.type(x); else if (what === 'key') await p.keyboard.press(x); else if (what === 'pick') await p.selectOption(box('Pick'), x); else if (what === 'away') await away(p); else if (what === 'tabs') { await tab(p, 1); await tab(p, 0); } else { await p.keyboard.press('Control+z'); await idle(p); }
      if (!fast) await idle(p); }
    if (!went) await p.evaluate(() => GO()); if (fast) await p.evaluate(() => { SLOW = 5; }); await idle(p); await away(p); await idle(p); const v = await save(p, `r${seed}${fast ? 'f' : 's'}.pdf`), o = await all(p); await p.context().close(); return [v, o]; };
  const norm = (v) => JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /^-?[\d.]+$/.test(x) ? +x : x])));
  const [from, to] = (process.env.QP_SEEDS || '1-24').split('-').map(Number), jobs = [...found.map((f) => async () => { const p = await f(); await p.context().close(); })]; let same = 0; const all2 = to - from + 1;
  for (let s = from; s <= to; s++) jobs.push(async () => { const [a, z] = await Promise.all([run(s, false), run(s, true)]); if (norm(a[0]) === norm(z[0]) && norm(a[1]) === norm(z[1])) same++; else check(false, `random visit ${s}: fast is the same as slow`, `slow ${norm(a[0])} fast ${norm(z[0])} | ${JSON.stringify(plan(s))}`); });
  await Promise.all([...Array(+process.env.QP_AT_ONCE || 5)].map(async () => { while (jobs.length) { const j = jobs.shift(); await j().catch((e) => check(false, 'stopped: ' + String(e.message).slice(0, 300), String(j).slice(0, 200))); } }));
  check(same === all2, 'random visits: as fast as it goes ends the same as slowly', `${same} of ${all2}`); check(!errs.length, 'no page errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

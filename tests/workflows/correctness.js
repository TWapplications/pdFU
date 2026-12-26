// Things that must come out right in the saved file (from an independent review): sums with comma decimals, dates that
// don't exist or aren't finished, links into a page that was scaled, and form fields that start with letters Helvetica lacks.
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (code, ...a) => execFileSync('python3', ['-c', code, ...a]).toString().trim();
const FORM_PY = `
import sys, json, pymupdf as fitz
d=fitz.open(); p=d.new_page()
for i,t in enumerate(json.loads(sys.argv[2])):
    n,v,f,c=(t+[None])[:4]
    w=fitz.Widget(); w.field_name=n; w.field_type=fitz.PDF_WIDGET_TYPE_TEXT; w.rect=fitz.Rect(72,60+40*i,300,84+40*i); w.field_value=v; w.text_fontsize=11
    if f: w.script_format=f; w.script_stroke=f.replace('_FormatEx','_KeystrokeEx').replace('_Format(','_Keystroke(') if len(sys.argv)<4 else None
    if c: w.script_calc=c
    p.add_widget(w)
d.save(sys.argv[1])`;
const LINK_PY = `
import sys, pymupdf as fitz
d=fitz.open()
for i in range(3): p=d.new_page(width=612,height=792); p.insert_text((80,172),'Heading %d'%(i+1),fontsize=18)
r=[d[i].xref for i in range(3)]; a=[]
for k,s in enumerate(['/Dest[%d 0 R/XYZ 80 620 0]'%r[1],'/A<</S/GoTo/D[%d 0 R/FitH 620]>>'%r[1],'/A<</S/GoTo/D[%d 0 R/FitR 80 600 200 640]>>'%r[1],'/A<</S/GoTo/D(spot)>>','/Dest[%d 0 R/XYZ 80 620 0]'%r[2],'/Dest[%d 0 R/XYZ null null null]'%r[1],'/A<</S/GoTo/D(spot2)>>']):
    x=d.get_new_xref(); d.update_object(x,'<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[72 %d 200 %d]%s>>'%(700-30*k,720-30*k,s)); a.append('%d 0 R'%x)
d.xref_set_key(r[0],'Annots','['+' '.join(a)+']')
n=d.get_new_xref(); d.update_object(n,'<</Names[(spot)[%d 0 R/XYZ 80 620 0](spot2)<</D[%d 0 R/FitV 80]>>]>>'%(r[1],r[1])); c=d.pdf_catalog()
d.xref_set_key(c,'Names','<</Dests %d 0 R>>'%n); d.xref_set_key(c,'OpenAction','[%d 0 R/XYZ 80 620 0]'%r[1])
d.save(sys.argv[1])`;
const READ_LINKS = `
import sys, json, pypdf
from pypdf.generic import *
r=pypdf.PdfReader(sys.argv[1]); pages=[p.indirect_reference.idnum for p in r.pages]; cat=r.trailer['/Root']; names={}
def walk(n):
    n=n.get_object(); l=n.get('/Names',[])
    for i in range(0,len(l),2): v=l[i+1].get_object(); names[str(l[i])]=v['/D'] if isinstance(v,dict) else v
    for k in n.get('/Kids',[]): walk(k)
if '/Names' in cat and '/Dests' in cat['/Names']: walk(cat['/Names']['/Dests'])
def show(v):
    v=v.get_object(); v=names.get(str(v),v) if isinstance(v,str) else v
    return ' '.join([str(pages.index(v.raw_get(0).idnum)+1) if hasattr(v,'raw_get') else str(pages.index(list.__getitem__(v,0).idnum)+1)]+[str(x) if isinstance(x,(NameObject,NullObject)) else '%g'%float(x) for x in list(v)[1:]])
o=[]
for a in r.pages[0]['/Annots']: a=a.get_object(); o.append(show(a['/Dest'] if '/Dest' in a else a['/A']['/D']))
o.append(show(cat['/OpenAction'])); print(json.dumps(o))`;
const VALUES = "import sys,json,pypdf; print(json.dumps({k:str(v.get('/V') or '') for k,v in pypdf.PdfReader(sys.argv[1]).get_fields().items()}))";
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (file, { scripts = true, tz } = {}) => {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 800 }, locale: 'en-US', timezoneId: tz })).newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p);
    await p.addInitScript(() => { window.SAID = []; const o = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { if (this.id === 'dlg-msg') setTimeout(() => SAID.push(this.innerText.replace(/\s+/g, ' ')), 0); return o.call(this); }; });
    if (!scripts) await p.addInitScript(() => localStorage.setItem('quickpdf.formScripts.v1', 'false'));
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', file); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(700); return p; };
  const box = (n) => `.qp-field[title="${n}"]`;
  const type = async (p, n, t, key = 'Tab') => { await p.click(box(n)); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace'); if (t) await p.keyboard.type(t); await p.keyboard.press(key); await p.waitForTimeout(350); };
  const save = async (p, name) => { fs.writeFileSync(OUT + name, Buffer.from(await p.evaluate(async () => { await fieldsReady(); return Array.from(await QuickPDF.currentBytes()); }))); return OUT + name; };
  const vals = (f) => JSON.parse(py(VALUES, f));

  const sums = async () => {
    const F = (s, d = 2) => `AFNumber_Format(${d}, ${s}, 0, 0, "", true);`, dbl = '/** BVCALC Subtotal * 2 EVCALC **/\nvar v = AFMakeNumber(getField("Subtotal").value) * 2; event.value = v;';
    for (const [sep, name, a, c, sub, tot] of [[2, '1.234,56', '1,50', '2,00', '3,50', '7,00'], [3, '1234,56', '1,50', '2,00', '3,50', '7,00'], [2, '1.234,56 big', '1.234,56', '2.000,00', '3.234,56', '6.469,12'], [0, '1,234.56', '1,234.56', '2,000.00', '3,234.56', '6,469.12'], [1, '1234.56', '1.50', '2.00', '3.50', '7.00']]) {
      const f = OUT + 'sum' + sep + a.length + '.pdf'; py(FORM_PY, f, JSON.stringify([['A', '', F(sep)], ['B', '', F(sep)], ['Subtotal', '', F(sep), 'AFSimple_Calculate("SUM", new Array("A", "B"));'], ['Total', '', F(sep), dbl]]));
      await Promise.all([false, true].map(async (scripts) => {
        const p = await open(f, { scripts }), tag = `${name}, scripts ${scripts ? 'on' : 'off'}`, end = [sub, tot].join(' ');
        const words = (g) => py("import sys,pymupdf as f; print(' '.join(f.open(sys.argv[1])[0].get_text().split()))", g);
        await type(p, 'A', a); await type(p, 'B', c); await p.waitForTimeout(300);
        const g = await save(p, `sum_out${sep}${a.length}${scripts}.pdf`), w = words(g); await p.context().close();
        check(w.endsWith(end), `${tag}: ${a} + ${c}, then doubled`, w + ' ; stored ' + Object.values(vals(g)).join(' | '));
        const q = await open(g, { scripts }); await type(q, 'B', c + '1'); await type(q, 'B', c); const said = await q.evaluate(() => SAID.join()), w2 = words(await save(q, `sum_again${sep}${a.length}${scripts}.pdf`)); await q.context().close();
        check(w2.endsWith(end), `${tag}: opened again, changed and changed back`, w2); check(!said, `${tag}: no complaint about its own results`, said);
      }));
    }
    for (const [sep, a, c, end] of [[2, '1.234,56', '0,44', '1.235,00'], [0, '1,234.56', '0.44', '1,235.00']]) {      // numbers that were in the file already, with their thousands
      const f = OUT + 'pre' + sep + '.pdf'; py(FORM_PY, f, JSON.stringify([['A', a, F(sep)], ['B', '', F(sep)], ['Subtotal', '', F(sep), 'AFSimple_Calculate("SUM", new Array("A", "B"));']]));
      for (const scripts of [true, false]) { const p = await open(f, { scripts }); await type(p, 'B', c); const w = py("import sys,pymupdf as f; print(' '.join(f.open(sys.argv[1])[0].get_text().split()))", await save(p, `pre_out${sep}${scripts}.pdf`)); check(w.endsWith(end), `${a} already in the file + ${c}, scripts ${scripts ? 'on' : 'off'}`, w); await p.context().close(); }
    }
    const p = await open(OUT + 'sum24.pdf'), r = await p.evaluate(() => [['3.5', 2], ['1.234', 2], ['1.234.567', 2], ['1234.567', 2], ['-3.25', 3], ['1.234,5', 2], ['(1,5)', 2], ['1,234', 0], ['0.00', 2]].map(([t, sep]) => parseNum(t, { sep })));
    check(r.join() === '3.5,1234,1234567,1234.567,-3.25,1234.5,-1.5,1234,0', 'numbers read in the field\'s own style, also 3.5 left by another program', r.join()); await p.context().close();
  };

  const dates = async () => {
    const f = OUT + 'when.pdf', D = (x) => `AFDate_FormatEx("${x}");`; py(FORM_PY, f, JSON.stringify([['When', '', D('mm/dd/yyyy hh:MM tt')], ['Day', '', D('mm/dd/yyyy')], ['Month', '', D('mm/yyyy')], ['Old', 'ASAP', D('mm/dd/yyyy')]]));
    const p = await open(f, { scripts: false }); const v = async () => vals(await save(p, 'when_out.pdf'));
    for (const [n, good, bad] of [['When', '02/28/2026 09:00 AM', ['02/30/2026 09:00 AM', '13/01/2026 09:00 AM', '02/28/2026 13:00 PM', '02/28/2026 09:00 XX']], ['Day', '02/28/2026', ['02/2026', '02', '02/30/2026', '02/28/2026/4', 'soon']], ['Month', '02/2026', ['13/2026', '2026']]]) {
      await type(p, n, good); check((await v())[n] === good, `${n}: ${good} is kept`);
      for (const t of bad) { await type(p, n, t); const at = await p.evaluate((s) => document.activeElement === document.querySelector(s), box(n)), s = (await v())[n]; check(at && s === good, `${n}: ${t} is refused, the last real date is saved`, s); await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
    }
    await type(p, 'When', '02/28/2026'); check((await v()).When === '02/28/2026', 'a whole date without its time is still taken');
    await p.click(box('Old')); await p.keyboard.press('Tab'); await p.waitForTimeout(300); check((await v()).Old === 'ASAP' && await p.inputValue(box('Old')) === 'ASAP', 'words that were in a date box already stay when someone only tabs through');
    await type(p, 'Old', '02/31/2026'); await p.keyboard.press('Escape'); await p.waitForTimeout(200); check((await v()).Old === 'ASAP', 'and Esc puts them back');
    await p.context().close();
  };

  // with the form's scripts on, pdf.js works with a date as milliseconds: the file must hold the date as it reads
  const stamps = async () => {
    const f = OUT + 'ms.pdf', D = (x) => `AFDate_FormatEx("${x}");`, all = [['US', 'mm/dd/yyyy', '02/28/2026'], ['Words', 'mmm d, yyyy', 'Feb 8, 2026'], ['ISO', 'yyyy-mm-dd', '1965-07-04'], ['Time', 'mm/dd/yyyy HH:MM', '12/31/2026 23:45']];
    py(FORM_PY, f, JSON.stringify(all.map(([n, x]) => [n, '', D(x)]))); const g = OUT + 'ms_old.pdf';
    for (const tz of ['UTC', 'America/Vancouver', 'Asia/Tokyo']) {
      const p = await open(f, { tz }); let seen = []; await p.evaluate(() => { window.MS = {}; window.addEventListener('updatefromsandbox', (e) => { if (typeof e.detail.value === 'number') MS[e.detail.id] = e.detail.value; }); });
      for (const [n, , t] of all) await type(p, n, t); await p.waitForTimeout(300); const h = await save(p, `ms_out${tz.slice(0, 3)}.pdf`), v = vals(h), txt = py("import sys,pymupdf as f; print(f.open(sys.argv[1])[0].get_text())", h);
      check(all.every(([n, , t]) => v[n].toLowerCase() === t.toLowerCase() && txt.toLowerCase().includes(t.toLowerCase())), `${tz}: dates are saved as dates`, JSON.stringify(v));
      const ms = await p.evaluate(() => Object.fromEntries([...S.fieldById.values()].map((w) => [w.name, String(MS[w.id] ?? '')]))); await p.context().close();
      py(FORM_PY, g.replace('old', tz.slice(0, 3)), JSON.stringify(all.map(([n, x]) => [n, ms[n], D(x)]))); const q = await open(g.replace('old', tz.slice(0, 3)), { tz }); await q.waitForTimeout(400); const w = vals(await save(q, `ms_back${tz.slice(0, 3)}.pdf`));
      check(all.every(([n, , t]) => w[n].toLowerCase() === t.toLowerCase()), `${tz}: a file that holds the milliseconds gets its dates back`, JSON.stringify([ms, w])); await q.context().close();
    }
  };
  const links = async () => {
    const f = OUT + 'jump.pdf'; py(LINK_PY, f); console.log('       before: ' + JSON.parse(py(READ_LINKS, f)).join('; '));
    const p = await open(f); await p.evaluate(async () => { const Q = QuickPDF, l = Q.S.pages.map((g, i) => ({ id: 900 + i, src: 'doc', i, w: g.w, h: g.h })); l[1] = Q.sizedEntry(l[1], 306, 396); await Q.rebuildPages(l, 0); });
    const got = JSON.parse(py(READ_LINKS, await save(p, 'jump_out.pdf'))), want = ['2 /XYZ 40 310 0', '2 /FitH 310', '2 /FitR 40 300 100 320', '2 /XYZ 40 310 0', '3 /XYZ 80 620 0', '2 /XYZ NullObject NullObject NullObject', '2 /FitV 40', '2 /XYZ 40 310 0'];
    want.forEach((w, i) => check(got[i] === w, `a link into the scaled page: ${w}`, got[i])); await p.context().close();
    { const p = await open(f); await p.evaluate(async () => { const Q = QuickPDF, l = Q.S.pages.map((g, i) => ({ id: 900 + i, src: 'doc', i, w: g.w, h: g.h })); await Q.rebuildPages([l[1], l[0], l[2]].map((e, i) => (i ? e : Q.sizedEntry(e, 306, 396))), 0); await Q.rebuildPages(Q.S.pages.map((g, i) => ({ id: 950 + i, src: 'doc', i, w: g.w, h: g.h })).map((e, i) => (i ? e : Q.sizedEntry(e, 612, 792))), 0); });
      const g = await save(p, 'jump2.pdf'); const s = py("import sys,pymupdf as f; d=f.open(sys.argv[1]); print([(l['page'],round(l['to'].x),round(l['to'].y)) for l in d[1].get_links()][0])", g); check(s === '(0, 80, 172)', 'moved to the front, made smaller, then full size again: the link is back where it was', s); await p.context().close(); }
  };

  const letters = async () => {
    const f = OUT + 'plain.pdf'; py("import sys,pymupdf as f; d=f.open(); d.new_page(); d.new_page().set_rotation(90); d.save(sys.argv[1])", f);
    const p = await open(f); const T = ['José', 'Łukasz', 'Ελλάδα', 'Привет', '日本', 'Łukasz 日本 ✓'];
    await p.click('#b-form'); await p.waitForTimeout(500);
    const r = await p.evaluate(async (T) => {
      const base = { kind: 'field', page: 0, w: 180, h: 24, font: 'Helv', fontSize: 12, color: '#000000', border: true, align: 0 }, L = []; let n = 0, y = 40;
      const put = (o) => { L.push({ ...base, id: 5000 + n, name: 'f' + n++, x: 60 + (n % 2) * 200, y: y += 24, ...o }); };
      for (const t of T) { put({ ftype: 'text', value: t }); put({ ftype: 'multiline', h: 44, value: t + '\n' + t }); y += 24; put({ ftype: 'dropdown', options: ['One', t], value: t }); put({ ftype: 'text', value: t, fit: true, fontSize: 30, w: 60 }); }
      put({ ftype: 'radio', name: 'Płeć', opt: 'Łódź', value: true, w: 16, h: 16 }); put({ ftype: 'text', name: 'Imię', value: 'Żółć', page: 1, x: 100, y: 100, align: 2 }); put({ ftype: 'text', name: 'Comb', value: 'ŁÓDŹ', maxLen: 6, comb: true, page: 1, x: 100, y: 160 }); put({ ftype: 'dropdown', name: 'Bare', options: ['日本', 'A'], value: '', page: 1, x: 100, y: 220 });
      try { return { b: Array.from(await writeFormFields(FORM.bytes, L)), L: L.map((f) => [f.name, f.value === true ? 'Łódź' : f.value]) }; } catch (e) { return { e: e.message }; }
    }, T);
    check(!r.e, 'a form with Polish, Greek, Russian and Japanese starting text is written', r.e || '');
    if (!r.e) { const g = OUT + 'letters_out.pdf'; fs.writeFileSync(g, Buffer.from(r.b));
      const v = vals(g), bad = r.L.filter(([n, t]) => t && t !== 'Łódź' && v[n].replace(/\r\n?/g, '\n') !== t); check(!bad.length, 'every field holds its text exactly', JSON.stringify(bad.map(([n, t]) => [t, v[n]])));
      const q = await open(g); const seen = await q.evaluate(() => [...QuickPDF.S.fieldById.values()].map((w) => fieldValue(w))); check(T.every((t) => seen.filter((s) => s === t).length === 3) && seen.includes('Żółć'), 'pdFU reads them back');
      for (const mode of [1, 3]) { const ink = await q.evaluate(async (mode) => { const o = []; for (const g of QuickPDF.S.pages) { const vp = g.proxy.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d', { willReadFrequently: true }); await g.proxy.render({ canvasContext: x, viewport: vp, annotationMode: mode, annotationStorage: mode === 3 ? QuickPDF.S.pdf.annotationStorage : undefined }).promise;
        for (const w of QuickPDF.S.fields.get(g.index) || []) { if (w.type !== 'text' && w.type !== 'combobox') continue; const v = [...vp.convertToViewportPoint(w.rect[0], w.rect[1]), ...vp.convertToViewportPoint(w.rect[2], w.rect[3])], l = Math.min(v[0], v[2]) + 5, t = Math.min(v[1], v[3]) + 5, W = Math.abs(v[2] - v[0]) - 10, H = Math.abs(v[3] - v[1]) - 10, d = x.getImageData(l, t, W, H).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 380) n++; o.push([w.name, fieldValue(w), n]); } } return o; }, mode);
      const faint = ink.filter(([, v, n]) => (v ? n < 25 : n > 0)); check(!faint.length, (mode === 3 ? 'and in pdFU\'s own page' : 'and the text is drawn from the file'), JSON.stringify(faint)); } await q.screenshot({ path: OUT + 'letters.png' }); await q.context().close();
      const bare = py(`
import sys,re,pypdf
o=[]; R=pypdf.PdfReader(sys.argv[1]); need=R.trailer['/Root']['/AcroForm'].get('/NeedAppearances')
for p in R.pages:
    for a in p['/Annots']:
        a=a.get_object(); P=a.get('/Parent') or a; P=P.get_object(); v=a.get('/V') or P.get('/V'); t=a.get('/FT') or P.get('/FT')
        if not v or t not in ('/Tx','/Ch'): continue
        if '/AP' not in a:
            if not need or '日本' not in v: o.append('none: '+str(v))
            continue
        d=a['/AP']['/N'].get_object()
        if not re.search(rb'([^(<]\\)|[0-9A-Fa-f]>)\\s*Tj|\\sDo\\b', d.get_data()): o.append(str(v))
print(o)`, g); check(bare === '[]', 'each field has its drawing in the file; Japanese is left to the reader (it is told to), never an empty drawing', bare);
      const text = py("import sys,pymupdf as f; print(' '.join(p.get_text() for p in f.open(sys.argv[1])))", g); check(['Łukasz', 'Ελλάδα', 'Привет', 'Żółć'].every((t) => text.includes(t)), 'another program reads the letters'); py("import sys,pymupdf as f; d=f.open(sys.argv[1]); [p.get_pixmap(dpi=110).save(sys.argv[1][:-4]+str(p.number)+'.png') for p in d]", g); }
    await p.context().close();
  };
  const turned = async () => {
    const f = OUT + 'turned.pdf'; py("import sys,pymupdf as f\nd=f.open()\nfor q in (0,90,180,270,-90):\n p=d.new_page(width=500,height=700); p.set_cropbox(f.Rect(20,30,480,690)); p.set_rotation(q%360)\n if q<0: d.xref_set_key(p.xref,'Rotate',str(q))\nd.save(sys.argv[1])", f);
    const p = await open(f); await p.click('#b-form'); await p.waitForTimeout(500);
    const r = await p.evaluate(async () => { const L = []; let n = 0; for (let page = 0; page < 5; page++) for (const border of [true, false]) for (const ftype of ['text', 'dropdown', 'check', 'radio', 'signature']) { const sq = ftype === 'check' || ftype === 'radio', y = 40 + (n % 10) * 34; L.push({ kind: 'field', id: 7000 + n, name: 'q' + n++, page, ftype, x: 70, y, w: sq ? 18 : 150, h: sq ? 18 : 24, font: 'Helv', fontSize: 12, color: '#000000', border, bw: 2, align: 0, options: ['Mm'], opt: 'x', value: sq ? true : ftype === 'signature' ? '' : 'Mm' }); }
      return { b: Array.from(await writeFormFields(FORM.bytes, L)), L }; });
    const g = OUT + 'turned_out.pdf'; fs.writeFileSync(g, Buffer.from(r.b)); const q = await open(g);
    const got = await q.evaluate(async () => { const o = {}; for (const g of QuickPDF.S.pages) { const vp = g.proxy.getViewport({ scale: 1 }), c = document.createElement('canvas'); c.width = vp.width * 2; c.height = vp.height * 2; const x = c.getContext('2d', { willReadFrequently: true }); await g.proxy.render({ canvasContext: x, viewport: g.proxy.getViewport({ scale: 2 }), annotationMode: 1 }).promise;
      for (const a of await g.proxy.getAnnotations()) { const [A, B] = [vp.convertToViewportPoint(a.rect[0], a.rect[1]), vp.convertToViewportPoint(a.rect[2], a.rect[3])], l = Math.min(A[0], B[0]), t = Math.min(A[1], B[1]), w = Math.abs(A[0] - B[0]), h = Math.abs(A[1] - B[1]);
        const d = x.getImageData(l * 2 + 8, t * 2 + 8, w * 2 - 16, h * 2 - 16), n = d.width; let r = -1, b = -1, L = 1e9, T = 1e9; for (let i = 0; i < d.data.length; i += 4) if (d.data[i] < 110 && d.data[i + 3] > 200) { const X = (i / 4) % n, Y = Math.floor(i / 4 / n); r = Math.max(r, X); L = Math.min(L, X); b = Math.max(b, Y); T = Math.min(T, Y); } o[a.fieldName] = { box: [l, t, w, h].map(Math.round), wide: r - L > b - T, ink: r >= 0 }; } } return o; });
    const off = r.L.filter((f) => { const o = got[f.name]; return !o || [f.x, f.y, f.w, f.h].some((v, i) => Math.abs(v - o.box[i]) > 2) || ((f.ftype === 'text' || f.ftype === 'dropdown') && !(o.ink && o.wide)); });
    check(!off.length, 'new fields on pages turned 0, 90, 180 and 270 sit where they were drawn, their text upright', off.map((f) => `${f.name} p${f.page} ${f.ftype} ${JSON.stringify(got[f.name])}`).slice(0, 4).join('; ')); await p.context().close(); await q.context().close();
  };
  await Promise.all([sums(), dates(), stamps(), links(), letters(), turned()].map((x) => x.catch((e) => check(false, 'stopped: ' + String(e.message).slice(0, 300)))));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

/* ---------- the real form: pdFU's own copy, made ready, filled in and drawn ---------- */
// Ready: words that are too long get smaller (never cut), the PDF's own scripts are off, and every place on the page that
// had no field gets one, so all of them are filled in the same way
async function readyPdf(bytes, spots, st = {}) {
  const P = PDFLib, N = P.PDFName.of, doc = await P.PDFDocument.load(bytes, { updateMetadata: false }), ctx = doc.context, form = doc.getForm(), acro = form.acroForm.dict;
  for (const k of ['XFA', 'CO', 'NeedAppearances']) acro.delete(N(k)); doc.catalog.delete(N('OpenAction')); doc.catalog.delete(N('AA'));
  const names = doc.catalog.lookup(N('Names')); if (names instanceof P.PDFDict) names.delete(N('JavaScript'));
  const val = (d, k) => { for (let i = 0; d instanceof P.PDFDict && i < 9; i++) { const v = d.lookup(N(k)); if (v !== undefined) return [v, d]; d = d.lookup(N('Parent')); } return []; };
  doc.getPages().forEach((pg) => {
    const l = pg.node.Annots(); if (!l) return;
    for (let i = l.size() - 1; i >= 0; i--) {
      const w = l.lookup(i); if (!(w instanceof P.PDFDict) || w.get(N('Subtype')) !== N('Widget')) continue;
      if (val(w, 'FT')[0] === N('Btn') && ((val(w, 'Ff')[0]?.asNumber?.() || 0) & (1 << 16)) && (val(w, 'A')[0] || val(w, 'AA')[0])) { l.remove(i); continue; }      // a Print or Reset button has no place on paper
      w.delete(N('AA')); w.delete(N('A')); const up = w.lookup(N('Parent')); if (up instanceof P.PDFDict) up.delete(N('AA'));
      const [ff, at] = val(w, 'Ff'), n = ff?.asNumber?.() || 0; if (n & 1) at.set(N('Ff'), P.PDFNumber.of(n & ~1));
      if (val(w, 'FT')[0] !== N('Tx')) continue;
      w.set(N('QPFit'), P.PDFBool.True); w.set(N('QPWrap'), P.PDFBool.True); const [max, on] = val(w, 'MaxLen'); if (max && !(n & (1 << 24))) { on.delete(N('MaxLen')); w.set(N('EFMax'), max); }
    }
  });
  const styled = Object.keys(st).length;
  if (spots.length || styled) {
    let dr = acro.lookup(N('DR')); if (!(dr instanceof P.PDFDict)) acro.set(N('DR'), (dr = ctx.obj({}))); let fonts = dr.lookup(N('Font')); if (!(fonts instanceof P.PDFDict)) dr.set(N('Font'), (fonts = ctx.obj({})));
    for (const [k, b] of [['EfR', 'Helvetica'], ['EfB', 'Helvetica-Bold']]) fonts.set(N(k), ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: b, Encoding: 'WinAnsiEncoding' })));
    if (styled) {
      for (const [q, l] of Object.entries(EF_FONTS)) l.forEach((b, i) => fonts.set(N('Ef' + q + 'RBIX'[i]), ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: b, Encoding: 'WinAnsiEncoding' }))));
      for (const fl of form.getFields()) { const s = st[fl.getName()]; if (!s) continue; for (const { dict: w } of fl.acroField.getWidgets()) { const ft = val(w, 'FT')[0]; if (ft !== N('Tx') && ft !== N('Ch')) continue; w.set(N('DA'), P.PDFString.of(styleDa(val(w, 'DA')[0]?.decodeText?.() || acro.lookup(N('DA'))?.decodeText?.() || '', s))); if (s.one) w.set(N('QPWrap'), P.PDFBool.False); if (s.al !== undefined) w.set(N('Q'), P.PDFNumber.of(s.al)); if (s.v !== undefined) w.set(N('QPV'), P.PDFNumber.of(s.v)); } }
    }
    for (const p of spots) {
      const pg = doc.getPages()[p.p]; if (!pg) continue; const [x0, y0, x1, y1] = p.r, w = x1 - x0, h = y1 - y0, turn = ((pg.getRotation().angle % 360) + 360) % 360, tick = p.kind === 'tick' || p.v !== undefined;
      const d = { Type: 'Annot', Subtype: 'Widget', FT: tick ? 'Btn' : 'Tx', T: P.PDFString.of(spotName(p)), Rect: [x0, y0, x1, y1], P: pg.ref, F: 4, ...(turn ? { MK: { R: turn } } : {}) };
      if (p.kind === 'sign') d.FT = 'Sig'; else if (tick) {
        const m = Math.min(w, h) * 0.18, cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - m, n = (v) => v.toFixed(2);
        const ap = (c) => ctx.register(ctx.stream(c, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, w, h] }));
        Object.assign(d, { AS: 'Off', V: 'Off', AP: { N: { Yes: ap(`q ${n(Math.max(0.9, r * 0.26))} w 1 J ${n(cx - r)} ${n(cy - r)} m ${n(cx + r)} ${n(cy + r)} l ${n(cx - r)} ${n(cy + r)} m ${n(cx + r)} ${n(cy - r)} l S Q`), Off: ap('') } } });
      } else Object.assign(d, { DA: P.PDFString.of(styleDa(`/${p.bold ? 'EfB' : 'EfR'} ${p.size || 0} Tf 0 g`, st[spotName(p)] || {})), Q: st[spotName(p)]?.al ?? p.align ?? 0, Ff: p.area ? 1 << 12 : 0, QPFit: true, QPWrap: !st[spotName(p)]?.one, ...(st[spotName(p)]?.v !== undefined ? { QPV: st[spotName(p)].v } : {}) });
      const ref = ctx.register(ctx.obj(d)); pg.node.addAnnot(ref); form.acroForm.addField(ref);
    }
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}
const ownSpots = (f) => [...fieldsOf(f).flatMap((x) => (x.at || []).map((p) => (x.type === 'tick' || x.type === 'sign' ? { ...p, kind: x.type } : p))), ...bodies(f).flatMap((s) => (s.body.kind === 'table' ? s.body.cols.flatMap((c) => (c.at || []).filter(Boolean).map((p) => ({ ...p, ...(c.align !== undefined && p.align === undefined ? { align: c.align } : {}), ...(c.type === 'tick' ? { kind: 'tick' } : {}) }))) : s.body.at ? [{ ...s.body.at, area: true }] : []))].filter((p) => p?.r);
const ENGINES = [];
async function engineOf(f) {                      // the form open and ready; the last few stay open, so going back to one is at once
  const own = ownSpots(f), st = stylesOf(f), key = f.hash + JSON.stringify(Object.keys(st).length ? [own, st] : own); let E = ENGINES.find((e) => e.key === key);
  if (!E) {
    const bytes = await get('pdfs', f.hash); if (!bytes) throw new Error("this form's PDF isn't on this computer any more");
    E = await openEngine(await readyPdf(bytes, own, st), st); E.key = key; ENGINES.unshift(E); while (ENGINES.length > 3) closeDoc(ENGINES.pop().pdf);
  }
  return E;
}
const mapAt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const mapBack = (m, x, y) => { const d = m[0] * m[3] - m[1] * m[2], a = x - m[4], b = y - m[5]; return [(m[3] * a - m[2] * b) / d, (m[0] * b - m[1] * a) / d]; };
async function openEngine(bytes, st = {}) {
  const E = { bytes, pdf: await S.pdfjs.getDocument(docParams(bytes.slice())).promise, pages: [], ann: new Map(), touched: new Set() };
  for (let i = 0; i < E.pdf.numPages; i++) {
    const proxy = await E.pdf.getPage(i + 1), vp = proxy.getViewport({ scale: 1 }); E.pages.push({ index: i, proxy, w: vp.width, h: vp.height, vp, transform: vp.transform.slice() });
    for (const a of await proxy.getAnnotations()) {
      if (a.subtype !== 'Widget' || !a.fieldName || a.pushButton || (a.fieldType === 'Sig' && a.fieldValue) || !a.rect) continue; if (!E.ann.has(a.fieldName)) E.ann.set(a.fieldName, []);
      const [x0, y0] = mapAt(vp.transform, a.rect[0], a.rect[1]), [x1, y1] = mapAt(vp.transform, a.rect[2], a.rect[3]), da = a.defaultAppearanceData || {};
      E.ann.get(a.fieldName).push({ id: a.id, page: i, x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), kind: a.fieldType === 'Sig' ? 'sig' : a.checkBox ? 'tick' : a.radioButton ? 'radio' : a.fieldType === 'Ch' ? 'choice' : 'text', on: a.exportValue ?? a.buttonValue, val: a.fieldValue, size: da.fontSize || 0, bold: boldOf(da.fontName || ''), italic: slantOf(da.fontName || ''), face: faceOf(da.fontName || ''), align: a.textAlignment || 0, ink: da.fontColor ? '#' + [...da.fontColor].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') : '', area: !!a.multiLine, one: !!st[a.fieldName]?.one, max: a.maxLen || 0, comb: !!a.comb, opts: a.options, raw: a });
    }
  }
  E.box = (name) => E.ann.get(name)?.[0];
  return E;
}
function setValues(E, m) {
  const st = E.pdf.annotationStorage;
  for (const name of new Set([...m.keys(), ...E.touched])) {
    const has = m.has(name), v = m.get(name);
    for (const a of E.ann.get(name) || []) {
      if (a.kind === 'tick' || a.kind === 'radio') st.setValue(a.id, { value: has ? (v === true ? a === E.ann.get(name)[0] : !!v && String(v) === String(a.on)) : a.val === a.on });
      else st.setValue(a.id, { value: has ? String(v ?? '') : String((Array.isArray(a.val) ? a.val[0] : a.val) ?? '') });
    }
    if (has) E.touched.add(name);
  }
}
async function drawPage(E, i, scale) {
  const { proxy } = E.pages[i], vp = proxy.getViewport({ scale }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await proxy.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: S.pdfjs.AnnotationMode.ENABLE_STORAGE }).promise; return c;
}
// the answers become part of the page. words: only the words, for paper that has the form printed on it already
function flatten(doc, { words = false, dx = 0, dy = 0 } = {}) {
  const P = PDFLib, N = P.PDFName.of;
  doc.getPages().forEach((pg) => {
    const l = pg.node.Annots(), ops = [], stay = []; if (words) pg.node.set(N('Contents'), doc.context.register(doc.context.stream('')));
    for (let i = 0; l && i < l.size(); i++) {
      const w = l.lookup(i); if (!(w instanceof P.PDFDict)) continue; if (w.get(N('Subtype')) !== N('Widget')) { if (!words) stay.push(l.get(i)); continue; }
      const F = w.lookup(N('F'))?.asNumber?.() || 0; if (w.lookup(N('FT')) === N('Sig') && !w.has(N('V'))) continue; if (F & 2 || F & 32 || (words && w.get(N('AS')) === N('Off'))) continue;
     
      const ap = w.lookup(N('AP')); let n = ap instanceof P.PDFDict && ap.get(N('N')), o = n && doc.context.lookup(n); if (o instanceof P.PDFDict && !(o instanceof P.PDFStream)) { const as = w.get(N('AS')); n = as && o.get(as); o = n && doc.context.lookup(n); }
      if (!(o instanceof P.PDFStream)) continue; if (!(n instanceof P.PDFRef)) n = doc.context.register(o);
      const nums = (v, d) => (v instanceof P.PDFArray ? v.asArray().map((q) => doc.context.lookup(q)?.asNumber?.() ?? 0) : d), R = nums(w.lookup(N('Rect')), [0, 0, 0, 0]), B = nums(o.dict.lookup(N('BBox')), [0, 0, 1, 1]), M = nums(o.dict.lookup(N('Matrix')), [1, 0, 0, 1, 0, 0]);
      const pts = [[B[0], B[1]], [B[2], B[1]], [B[0], B[3]], [B[2], B[3]]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]), X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), x0 = Math.min(...X), y0 = Math.min(...Y), bw = Math.max(...X) - x0, bh = Math.max(...Y) - y0;
      if (!bw || !bh) continue; const sx = Math.abs(R[2] - R[0]) / bw, sy = Math.abs(R[3] - R[1]) / bh, name = pg.node.newXObject('EF', n);
      o.dict.set(N('Type'), N('XObject')); o.dict.set(N('Subtype'), N('Form'));
      ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(sx, 0, 0, sy, Math.min(R[0], R[2]) - x0 * sx + dx, Math.min(R[1], R[3]) - y0 * sy + dy), P.drawObject(name), P.popGraphicsState());
    }
    if (ops.length) pg.pushOperators(...ops); pg.node.set(N('Annots'), doc.context.obj(stay));
  });
  doc.catalog.delete(N('AcroForm'));
}
const hides = (f, copy) => [...fieldsOf(f), ...bodies(f).flatMap((s) => s.body.cols || [])].filter((x) => x.off?.includes(copy)).map((x) => x.k).join();
const makePdf = async (f, job, o = {}) => withFiles(await makeOne(f, job, o), job);
async function makeOne(f, job, { flat = f.flat !== false, words = false, copies = [], title = '', only = '' } = {}) {
  const P = PDFLib, E = await engineOf(f), { sheets } = printed(f, job, E, only), parts = [];
  // set at once and saved right after: a page that is drawn meanwhile sets its own answers
  for (const m of sheets) { while (E.drawing) await E.drawing; setValues(E, m); parts.push(new Uint8Array(await E.pdf.saveDocument())); }
  const any = sheets.some((m) => m.signs.length); if (!flat && !words && parts.length === 1 && !copies.length) { if (!any) return parts[0]; const d = await P.PDFDocument.load(parts[0], { updateMetadata: false }); await signPdf(d, E, sheets[0]); return d.save({ useObjectStreams: false, updateFieldAppearances: false }); }
  const mm = 72 / 25.4, move = words ? { dx: (f.nudge?.[0] || 0) * mm, dy: -(f.nudge?.[1] || 0) * mm } : {};
  const open = async (b) => { const d = await P.PDFDocument.load(b, { updateMetadata: false }); flatten(d, { words, ...move }); if (any) await signPdf(d, E, sheets[parts.indexOf(b)], move); return d; };
  let doc = await open(parts[0]); for (const b of parts.slice(1)) { const d = await open(b); (await doc.copyPages(d, d.getPageIndices())).forEach((p) => doc.addPage(p)); }
  if (copies.length) {
    const had = new Map([['', await doc.save({ useObjectStreams: false })]]); for (const c of copies) { const h = hides(f, c); if (!had.has(h)) had.set(h, await makeOne(f, job, { flat: true, words, only: c })); } const ones = new Map(); for (const [h, b] of had) ones.set(h, await P.PDFDocument.load(b, { updateMetadata: false })); doc = await P.PDFDocument.create(); const font = await doc.embedFont(P.StandardFonts.HelveticaBold);
    for (const c of copies) for (const one = ones.get(hides(f, c)), l = await doc.copyPages(one, one.getPageIndices()); l.length;) { const p = l.shift(); doc.addPage(p); if (!c) continue; const t = winText(c.toUpperCase()), { width } = p.getSize(); p.drawText(t, { x: (width - font.widthOfTextAtSize(t, 8)) / 2, y: 12, size: 8, font }); }
  }
  if (title) doc.setTitle(title); doc.setProducer('pdFU'); return doc.save({ useObjectStreams: false });
}
const winText = (t) => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa0-\xff–—•]/g, '?');
async function joinPdfs(list) { const P = PDFLib, doc = await P.PDFDocument.create(); for (const b of list) { const d = await P.PDFDocument.load(b, { updateMetadata: false }); (await doc.copyPages(d, d.getPageIndices())).forEach((p) => doc.addPage(p)); } return doc.save({ useObjectStreams: false }); }

/* ---------- a new form: what is on it, and a clean page for it ---------- */
// every field with the words printed for it. A PDF without fields gets them from pdFU's own field finder
async function readForm(bytes) {
  const E = await openEngine(await readyPdf(bytes, [])), out = [], names = new Set(E.ann.keys()); let found = 0, title = '';
  try {
    for (const pg of E.pages) {
      const runs = await pageRuns(pg).catch(() => []); let list = [...E.ann.entries()].flatMap(([name, l]) => l.filter((a) => a.page === pg.index).map((a) => ({ ...a, name, n: l.indexOf(a) })));
      if (!names.size) {
        const c = await detectPageFields(pg).catch((e) => { console.warn(e); return []; }); const inv = (x, y) => mapBack(pg.transform, x, y);
        list = (c.busy ? [] : c).map((q) => { const [ax, ay] = inv(q.x, q.y), [bx, by] = inv(q.x + q.w, q.y + q.h), tick = q.type === 'check' || q.type === 'radio'; found++; return { name: '', page: pg.index, x: q.x, y: q.y, w: q.w, h: q.h, kind: tick ? 'tick' : q.type === 'signature' ? 'sig' : 'text', date: q.type === 'date', area: q.type === 'multiline' || q.h > 34, said: q.label || '', r: [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)].map((v) => Math.round(v * 10) / 10) }; });
      }
      const mid = median(runs.map((r) => r.size)) || 9;
      if (!pg.index) { const big = runs.filter((r) => r.size > mid * 1.3 && r.bottom < pg.h * 0.45 && /\p{L}{4}/u.test(r.text) && r.text.trim().length < 60).sort((a, b) => b.size - a.size), k = big.find((r) => /bill|form|sheet|order|report|request|slip|list|inspection|invoice|permit|log|check|receipt|application|certificate/i.test(r.text)) || big[0]; if (k) { const t = k.text.trim().replace(/\s+/g, ' '); title = t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t; } }
      if (!names.size) { const t = tablesIn(list); list = list.filter((a) => !t.some((c) => a.page === c[0][0].page && !c.some((q) => q.includes(a)) && a.x > c[0][0].x - 4 && a.x + a.w < c.at(-1)[0].x + c.at(-1)[0].w + 4 && a.y < c[0][0].y && a.y + a.h > c[0][0].y - 4 && a.h < c[0][0].h * 1.4)); }   // room beside a column's heading is not a box
      for (const a of list) { const near = wordsFor(a, runs, list, mid); out.push({ ...a, ...near, label: labelOf(a, near), head: near.head }); }
    }
    return { fields: out, found, title, sizes: E.pages.map((p) => [p.w, p.h]) };
  } finally { closeDoc(E.pdf); }
}
const letters = (t) => /\p{L}/u.test(t);
function wordsFor(b, runs, boxes, mid) {
  const cy = b.y + b.h / 2, others = boxes.filter((o) => o !== b), cut = (t, last) => { const l = t.replace(/_{2,}|\.{3,}|…+/g, '\t').split(/\t|\s{3,}|:\s*/).map((x) => x.trim()).filter(letters); return (last ? l.at(-1) : l[0]) || ''; }, W = runs.filter((r) => letters(r.text));
  const right = b.kind === 'tick' || b.kind === 'radio' ? W.filter((r) => r.top - 2 <= cy && r.bottom + 2 >= cy && r.x >= b.x + b.w - 2 && r.x - b.x - b.w < 30).sort((p, q) => p.x - q.x)[0] : null;
  const inside = W.filter((r) => r.x >= b.x - 4 && r.x < b.x + b.w * 0.75 && r.bottom > b.y - 12 && r.top >= b.y - 13 && r.bottom <= cy + 2 && !others.some((o) => o.y + o.h > r.bottom - 1 && o.y + o.h <= b.y + 2 && o.y < r.top + 1 && o.x < r.x + r.w && o.x + o.w > r.x + 2)).sort((p, q) => Math.abs(p.bottom - b.y) - Math.abs(q.bottom - b.y) || p.x - q.x)[0];
  const left = W.filter((r) => r.top - 3 <= cy && r.bottom + 3 >= cy && r.x + r.w <= b.x + 4 && b.x - r.x - r.w < (b.kind === 'radio' ? 210 : 130) && !others.some((o) => o.y < cy && o.y + o.h > cy && o.x + o.w > r.x + r.w - 2 && o.x < b.x)).sort((p, q) => q.x + q.w - p.x - p.w)[0];
  const above = W.filter((r) => r.bottom <= b.y + 3 && b.y - r.bottom < 16 && r.x < b.x + b.w && r.x + r.w > b.x && !others.some((o) => o.y + o.h > r.bottom && o.y + o.h <= b.y + 2 && o.x < b.x + b.w && o.x + o.w > b.x)).sort((p, q) => q.bottom - p.bottom || p.x - q.x)[0];
  const isHead = (r) => r.bottom < b.y && r !== above && r !== inside && r.text.trim().split(/\s+/).length <= 6 && (r.size > mid * 1.12 || (r.text === r.text.toUpperCase() && /\p{L}{4}/u.test(r.text) && r.size >= mid * 0.98)), left0 = W.filter((r) => isHead(r) && r.x < b.x + 4).sort((p, q) => q.bottom - p.bottom)[0];
  const heads = W.filter((r) => r.bottom < b.y && r !== above && r !== inside && r.text.trim().split(/\s+/).length <= 6 && (r.size > mid * 1.12 || r.text === r.text.toUpperCase() && /\p{L}{4}/u.test(r.text) && r.size >= mid * 0.98) && r.x < b.x + b.w && r.x + Math.max(r.w, 150) > b.x - 4).sort((p, q) => q.bottom - p.bottom);
  // a column's heading: straight up through boxes just like it
  let top = b; for (;;) { const up = others.find((o) => Math.abs(o.x - top.x) < 5 && Math.abs(o.w - top.w) < 8 && top.y - o.y > 4 && top.y - o.y - o.h < 8); if (!up) break; top = up; }
  const col = top === b ? null : W.filter((r) => r.bottom <= top.y + 3 && top.y - r.bottom < 26 && r.x < top.x + top.w && r.x + r.w > top.x).sort((p, q) => q.bottom - p.bottom)[0];
  return { over: cut(above?.text || '', false), left: cut(left?.text || '', true), said: b.said || cut(right?.text || inside?.text || (left ? '' : above?.text) || '', false) || cut(left?.text || '', true) || cut(above?.text || '', false), right: cut(right?.text || '', false), inside: cut(inside?.text || '', false), col: cut(col?.text || '', false), head: (left0 && heads[0] && left0.bottom - heads[0].bottom > 60 ? left0 : heads[0] || null)?.text.trim() || '' };
}
const nice = (n) => n.split('.').pop().replace(/\[\d+\]/g, '').replace(/^(frm|txt|fld|field|tb|cb|chk|rb|opt|lbl|from(?=[A-Z]\w+Tel))(?=[A-Z_])/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const codeName = (n) => !n || !/[a-z]{3}/i.test(nice(n)) || /^(text|check ?box|field|radio|button|group|untitled|undefined|combo|list ?box|date|f|c|fill|topmost|number|dropdown|signature|image|paragraph|multiline)\s*(field|box|button)?\s*[\d.]*[a-z]?$/i.test(nice(n));
const sentence = (t) => { t = t.replace(/\s+/g, ' ').replace(/[:*]+$/, '').trim(); const up = t === t.toUpperCase() && /[A-Z]{3}/.test(t); t = up ? t.toLowerCase().replace(/\b(po|bol|ref|dg|pin|lbs?|kgs?|gst|pst|hst|id|cod|pro|no|ab|un|scac|nmfc)\b/g, (m) => (/^(lbs?|kgs?|no|ab)$/.test(m) ? m : m.toUpperCase())) : t.replace(/\b(po|bol|scac|nmfc|gst|hst|pst|vin|sku)\b/gi, (m) => m.toUpperCase()); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
function labelOf(a, near) {
  const tip = a.raw?.alternativeText && a.raw.alternativeText !== a.name ? a.raw.alternativeText.replace(/^(please )?(enter|type|fill in)( the| your)? /i, '').replace(/ here$/i, '') : '';
  if (tip && tip.length < 60) return sentence(tip); const own = codeName(a.name) ? '' : nice(a.name);
  if (own && ((/ /.test(a.name) && !/_/.test(a.name)) || (kindOf(near.said) && kindOf(near.said) !== 'whose' && !kindOf(own)))) return sentence(own); return sentence((near.said && near.said.length <= 42 ? near.said : '') || own || near.said.slice(0, 42)) || 'Box';
}
const PARTIES = [['from', 'Ship from', /\b(shipper|consignor|ship(ping|ped)? from|from|sender|exporter|pick ?up (at|from)|origin|seller|our (company|information))\b/i], ['to', 'Ship to', /\b(consignee|ship(ping|ped)? to|deliver(y|ed)? to|receiver|recipient|to|destination|importer|customer|client)\b/i], ['bill', 'Bill to', /\b(sold to|bill(ed|ing)?( to)?|charge to|invoice to|third party|3rd party|payer)\b/i], ['carrier', 'Carrier', /\b(carrier|trucking|courier|transport(er)?|haul(er|age))\b/i], ['vendor', 'Supplier', /\b(vendor|supplier)\b/i]];
const SIGNED = /\b(sign(ature|ed)?|print(ed)? name|per name|driver|witness|(received|checked|approved|inspected|prepared|completed|issued|tested|authori[sz]ed) by|supervisor|shipper name|receiver name|carrier name printed|print per)\b/i;
// "Bill to" and "Sold to" aren't the ones it goes to
const partyOf = (t) => (/\b(vendor|supplier)\b/i.test(t || '') ? 'vendor' : /\b(bill(ed)?|sold|invoice) to\b/i.test(t || '') && !/\b(ship|deliver|consign)/i.test(t) ? 'bill' : PARTIES.find(([, , re]) => re.test(t || ''))?.[0] || '');
// a plain From or To only means a company on a form with addresses: on a leave request they are days
const onlyWord = (t) => /\b(from|to)\b/i.test(t || '') && !partyOf(String(t).replace(/\b(from|to)\b/gi, ' '));
const sideName = (p, t) => (p === 'to' && /\b(customer|client)\b/i.test(t) && !/\b(ship|deliver|consign)/i.test(t) ? (/client/i.test(t) ? 'Client' : 'Customer') : p === 'bill' && /\bsold to\b/i.test(t) ? 'Sold to' : p === 'vendor' && /vendor/i.test(t) ? 'Vendor' : p === 'from' && /\bour (company|information)\b/i.test(t) ? 'Our company' : PARTIES.find((q) => q[0] === p)[1]);
function kindOf(t) {                              // company, address, city… from a label, without the words that say whose
  const n = dtNorm(t || '').replace(/\b(consignee|consignor|shipper|shipping|ship|shipped|receiver|recipient|deliver|delivery|bill|billing|charge|carrier|customer|sold|from|to|s)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(tel|phone|telephone|tel(ephone)?|ph|phone)( ?\d| no| number)?$/.test(n)) return 'phone'; if (/^(name)$/.test(n)) return 'company'; if (/^(company|company name|firm|business)( name)?$/.test(n)) return 'company'; if (!n) return dtNorm(t || '').trim() ? 'whose' : ''; if (/^(fax)/.test(n)) return 'fax';
  if (/\bcity\b.*\b(postal|zip|prov|state|st)\b/.test(n)) return 'cityline'; if (/^(contact|attention|attn|att)( name| person)?$/.test(n)) return 'contact'; if (/^address( line)? ?2$|^(suite|unit)$/.test(n)) return 'address2';
  return DT_WORDS.find(([, re]) => re.test(n))?.[0] || '';
}
const DETAIL = { company: 'Company', address: 'Address', address2: 'Address 2', city: 'City', prov: 'Province', postal: 'Postal code', phone: 'Phone', fax: 'Fax', contact: 'Contact', name: 'Contact', email: 'Email', country: 'Country' };
// the same thing goes by many names on forms: QTY, Pieces and No. of packages are all 'qty'
const CANON = [['qty', /^(qty|quantity|pieces|pcs|units|count|cartons|no( of)? ?(pieces|pcs|packages|pkgs|units|shipping units|cartons|skids|pallets)?|number( of (pieces|packages|units|cartons|skids|pallets))?|how many|total pieces|nt packages|packages)$/], ['package', /^(pkg|package|pkg type|package type|packaging|type of package|type( of)? pack(age|aging)|container|package and size|(no|number)( of)? and (type|kind)( of)?( packages?| pkgs?)?|kind of package)$/], ['size', /^(size|dimensions?|dims?|l x w x h|measurements?)$/], ['desc', /^(desc|description( of (goods|articles|items|product)( and marks)?| and marks)?|articles?|goods|items?|commodity|product|particulars( of goods)?.*|pgme|contents|details|material|part( description)?|description.*)$/], ['po', /^(po|p o|purchase order)( ?(no|number|num))?$/], ['ref', /^(ref|reference|refs)( ?(no|number|num))?$/], ['weight', /^(weight|wt|gross weight|net weight|weight lbs?|weight kgs?|lbs?|kgs?|total weight|weight( in)?( lbs?| kgs?| lb kg)?.*)$/], ['price', /^(price|unit price|rate|cost|each|unit cost)$/], ['amount', /^(amount|total|line total|extended|ext price|charges?|value)$/], ['part', /^(part|item|sku|product)( ?(no|number|num|code))$/], ['dg', /^(hm|dg|d goods|dangerous goods|hazmat)$/]];
const canon = (t) => { const n = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/#/g, ' no ').replace(/&/g, ' and ').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/ no$/, (m, i, s) => (/^(po|ref|p o|part|item)/.test(s) ? m : '')).replace(/\s+/g, ' ').trim(); return CANON.find(([, re]) => re.test(n))?.[0] || n; };
const acroDate = (a) => /AFDate_(?:Format|Keystroke)Ex\(\s*["']([^"']+)/.exec(JSON.stringify(a.raw?.actions || {}).replace(/\\"/g, '"'))?.[1] || '';
const acroSum = (a) => { const js = JSON.stringify(a.raw?.actions?.Calculate || '').replace(/\\"/g, '"'), m = /AFSimple_Calculate\(\s*["'](\w+)["']\s*,\s*(?:new Array\s*\(|\[)([^)\]]*)/.exec(js); return m ? [m[1].toUpperCase(), [...m[2].matchAll(/["']([^"']+)["']/g)].map((q) => q[1])] : js.length > 4 ? ['?', []] : null; };
function tablesIn(list) {                         // boxes that stand in rows and columns, like the goods on a bill of lading
  const T = list.filter((a) => (a.kind === 'text' && (!a.area || a.h < 45)) || a.kind === 'tick'), seen = new Set(), cols = [];
  for (const a of [...T].sort((p, q) => p.page - q.page || p.y - q.y)) {
    if (seen.has(a)) continue; const c = [a]; let pitch = 0;
    for (;;) {
      const l = c.at(-1), nx = T.filter((o) => !seen.has(o) && !c.includes(o) && o.page === a.page && o.kind === a.kind && Math.abs(o.x - a.x) < 4 && Math.abs(o.w - a.w) < 7 && o.y > l.y + 5 && o.y - l.y < Math.max(44, l.h * 2.2)).sort((p, q) => p.y - q.y)[0];
      if (!nx || (pitch && Math.abs(nx.y - l.y - pitch) > pitch * 0.28)) break; pitch ||= nx.y - l.y; c.push(nx);
    }
    if (c.length >= 3) { c.forEach((o) => seen.add(o)); cols.push(c); }
  }
  const out = [];
  for (const c of cols) {
    const same = out.find((t) => t[0][0].page === c[0].page && Math.abs(t[0][0].y - c[0].y) < 7 && (Math.abs(t[0].length - c.length) < 3 && Math.abs(t[0][1].y - c[1].y) < 9)); if (same) same.push(c); else out.push([c]);
  }
  const numbered = (c) => c.every((a) => /\d/.test(a.name)) && new Set(c.map((a) => a.name.replace(/\d+/g, '#'))).size <= 2, ownWords = (c) => c.slice(1).filter((a) => a.inside).length > c.length / 2, other = (c) => !numbered(c) && c.every((a) => !codeName(a.name)) && new Set(c.map((a) => kindOf(nice(a.name)) || a.name)).size > 1;
  return out.filter((t) => t.length >= 2 && !t.every(ownWords) && !t.some(other)).map((t) => t.sort((p, q) => p[0].x - q[0].x));
}
// the first clean page: sections in the order they are on the paper, each box saying what it is, and everything that can fill itself set to do so
function firstPage(read, name) {
  const all = read.fields.filter((a) => a.w > 3 && a.h > 3), spot = (a, more = {}) => ({ ...(a.r ? { id: uid(), p: a.page, r: a.r } : { f: a.name }), ...more }), f = { id: uid(), name, co: '', secs: [], made: Date.now(), used: 0 };
  const used = new Set(), tables = tablesIn(all), sec = (t, more = {}) => { const s = { id: uid(), t, f: [], y: 1e9, ...more }; f.secs.push(s); return s; };
  const at = (a) => a.page * 5000 + a.y, twin = new Map(); for (const a of all) if (a.name) twin.set(a.name, [...(twin.get(a.name) || []), a]);
  for (const t of tables) {
    const rows = Math.min(...t.map((c) => c.length)), s = sec('', { body: { kind: 'table', cols: [], rows, gap: false } }); s.raws = t; s.y = at(t[0][0]);
    for (const c of t) { c.slice(0, rows).forEach((a) => used.add(a)); const a = c[0], own = codeName(a.name) ? '' : nice(a.name.replace(/[\s_.]*\d+$/, '')), label = sentence(a.col || c[1]?.col || '') || sentence(own) || a.label; const words = (own && / /.test(a.name) && own) || (label.length > 30 && own) || label;
      let l = sentence(words), n = 2; while (s.body.cols.some((q) => low(q.label) === low(l))) l = `${sentence(words)} ${n++}`; const k = canon(l); s.body.cols.push({ k: uid(), label: l, type: a.kind === 'tick' ? 'tick' : ['qty', 'weight', 'price', 'amount', 'hours', 'overtime', 'km', 'miles'].includes(k) || /\b(hrs?|hours|total|subtotal|cost|rate|price|amount)\b/i.test(l) ? 'number' : 'text', w: Math.round(a.w), ...(a.area ? { area: true } : {}), at: c.slice(0, rows).map((q) => spot(q, a.kind === 'tick' && q.on !== undefined ? { x: q.on } : {})) }); }
    const ks = s.body.cols.map((c) => canon(c.label)); s.t = ks.some((k) => ['weight', 'package', 'desc', 'qty'].includes(k)) ? (ks.includes('weight') ? 'Goods' : 'Items') : 'Lines';
  }
  const rest = all.filter((a) => !used.has(a)).sort((a, b) => at(a) - at(b) || a.x - b.x), done = new Set(), parties = {}, byHead = new Map();
  const first = sec('Details'), signs = sec('Signatures', { shut: true }), notes = sec('Notes');
  const into = (s, x, a) => { s.f.push({ k: uid(), w: 3, type: 'text', ...x, y: at(a), x: a.x }); s.y = Math.min(s.y, at(a)); };
  const party = (p, t = '') => (parties[p] ||= sec(sideName(p, t), { party: p })), places = rest.some((a) => ['address', 'city', 'cityline', 'postal'].includes(kindOf(codeName(a.name) ? a.label : nice(a.name)))), sideOf = (t) => (!places && onlyWord(t) ? '' : partyOf(t));
  const checks = []; let ours = null;
  for (const a of [...rest.filter((q) => q.kind === 'radio'), ...rest.filter((q) => q.kind !== 'radio')]) {
    if (done.has(a)) continue; done.add(a); const tw = a.name ? twin.get(a.name) : [a]; tw.forEach((o) => done.add(o)); const own = codeName(a.name) ? '' : nice(a.name), says = `${own} ${a.label}`;
    if (a.kind === 'sig') { if (!notOurs(`${own} ${a.label} ${a.head}`)) into(signs, { label: sentence(own) || (/sign/i.test(a.label) ? a.label : 'Signature'), type: 'sign', at: [spot(a)] }, a); delete signs.shut; continue; }
    if (a.kind === 'radio' || (a.kind === 'tick' && (tw.length > 1 || a.name && false))) {      // a choice: one button for each
      const o = tw.sort((p, q) => p.y - q.y || p.x - q.x).map((q) => { const e = String(q.on ?? ''); return [sentence(q.right && q.right.length < 24 ? q.right : /^\d*$|^(yes|on|choice\d*)$/i.test(e) ? q.left || e || 'Choice' : e), q]; });
      if (new Set(o.map((q) => q[0])).size < o.length) o.forEach((q, n) => { q[0] = q[1].left && new Set(o.map((z) => z[1].left)).size === o.length ? sentence(q[1].left) : new Set(o.map((z) => z[1].over)).size === o.length ? sentence(q[1].over) : `${q[0]} ${n + 1}`; });
      const lead = o[0][1].left || '', pre = o.find(([, q]) => q.val !== undefined && q.val !== null && q.val !== 'Off' && String(q.val) === String(q.on)), label = own && low(own).replace(/\W/g, '') === low(o.map((q) => q[0]).join('')).replace(/\W/g, '') ? o.map((q) => q[0]).join(' or ') : sentence(own || lead || a.inside || a.head || 'Choice'), check = !own && lead && o.length > 1; if (check) checks.push([tw[0], label]);
      into(check ? (byHead.get('Checks') || byHead.set('Checks', sec('Checks')).get('Checks')) : SIGNED.test(says) ? signs : first, { label, type: 'choice', opts: o.map((q) => q[0]), look: o.length < 6 ? 'buttons' : 'drop', w: o.length > 3 ? 6 : 3, at: o.map(([t, q]) => ({ f: q.name, v: t, x: q.on })), ...(check && o.length < 4 ? { w: 4, side: true } : {}), auto: pre ? 'text' : /charge|freight|terms|pay/i.test(says) ? 'last' : '', ...(pre ? { def: pre[0] } : {}) }, a); continue;
    }
    if (a.kind === 'choice') { into(first, { label: a.label, type: 'choice', opts: (a.opts || []).map((o) => o.displayValue ?? o.exportValue), look: 'drop', at: [spot(a)] }, a); continue; }
    if (a.kind === 'tick') { into(byHeadSec(a), { label: a.right ? sentence(a.right) : a.label, type: 'tick', ...(a.on !== undefined && a.val !== 'Off' && a.val === a.on ? { auto: 'text', def: true } : {}), at: [spot(a, a.on !== undefined ? { x: a.on } : {})] }, a); continue; }
    const sum = acroSum(a), tcol = (k) => f.secs.filter((s) => s.body?.kind === 'table').flatMap((s) => s.body.cols).find((c) => k(c));
    const under = (b) => { const t = tables.find((l) => l[0][0].page === b.page && l.some((c) => c.includes(b))), i = t?.findIndex((c) => c.includes(b)); return t ? f.secs.find((q) => q.raws === t)?.body.cols[i] : null; };
    if (sum || under(a) || /\b(sub ?)?totals?\b/i.test(says)) {
      const col = tcol((c) => c.at.some((p) => p.f && sum?.[1].includes(p.f))) || under(a) || tcol((c) => canon(c.label) === canon(says.replace(/\btotals?\b/gi, ' ').replace(/\b(cubic feet)\b/i, 'volume'))) || (/piece|package|qty|quantity|units|pcs/i.test(says) && (tcol((c) => canon(c.label) === 'qty') || tcol((c) => canon(c.label) === 'package'))) || (/weight|lbs|kg/i.test(says) && tcol((c) => canon(c.label) === 'weight')) || (/\b(hours|hrs)\b/i.test(says) && (tcol((c) => /^total/i.test(c.label)) || tcol((c) => /\b(hours|hrs)\b/i.test(c.label)))) || (/amount|charge|total$/i.test(says) && tcol((c) => ['amount'].includes(canon(c.label))));
      if (col) { const s = f.secs.find((q) => q.body?.cols.includes(col)), fn = { AVG: 'avg', MIN: 'min', MAX: 'max' }[sum?.[0]] || 'sum'; into(s, { label: under(a) ? `Total ${col.label.toLowerCase()}` : a.label, type: 'calc', sum: `${fn}({${col.label}})`, at: [spot(a)], w: 2 }, a); continue; }
    }
    const fmt = acroDate(a), date = a.date || fmt || /\b(date|week ending|period ending)\b/i.test(says), dx = { type: 'date', ...(fmt ? { df: fmt.replace(/\s*(HH|h{1,2}):MM.*$/i, '') } : {}) };
    if (/^(exceptions?|noted exceptions|damaged?( or short)?)$/i.test(a.label) && a.y > read.sizes[a.page][1] * 0.5) { into(signs, { label: sentence(own) || a.label, w: 6, at: [spot(a)] }, a); continue; }
    if (/\b(signature|signed by|sign here)\b/i.test(says) && !date && !a.area && a.kind === 'text' && !/\bname\b/i.test(says) && !notOurs(says) && !/\b(supervisor|manager|approv)/i.test(says)) { into(signs, { label: sentence(own) || a.label, type: 'sign', at: [spot(a)] }, a); delete signs.shut; continue; }
    if (SIGNED.test(says) || (date && rest.some((o) => o !== a && o.page === a.page && o.y - a.y < 8 && a.y - o.y < 46 && a.y > read.sizes[a.page][1] * 0.4 && Math.abs(o.x - a.x) < 320 && SIGNED.test(`${codeName(o.name) ? '' : nice(o.name)} ${o.label}`)))) { into(signs, { label: sentence(own) || a.label, ...(date ? dx : {}), auto: /ship|\b(per|employee|technician|operator|welder|(inspected|prepared|completed|issued|tested) by)\b/i.test(says) && !/receiv|carrier|driver|customer|client|supervisor|manager/i.test(says) && !(/signature/i.test(says) && !date) ? (date ? 'today' : 'last') : '', at: [spot(a)] }, a); continue; }
    const whose = sideOf(own) || sideOf(a.label) || sideOf(a.head), has = (q) => parties[whose]?.f.some((x) => x.kind === q); let k = own ? kindOf(own) : kindOf(a.label); if (k === 'city' && kindOf(a.said) === 'cityline') k = 'cityline'; if (k === 'name') k = has('company') ? 'contact' : 'company';
    if (k === 'whose') k = a.w > 90 && !has('company') && !/\b(po|no|number|#)\b/i.test(says) ? 'company' : ''; if (k && has(k) && !(k === 'phone' && a.w < 90 && parties[whose].f.filter((x) => x.kind === k).length < 2)) k = '';
    if (whose && k && (DETAIL[k] || k === 'cityline') && !(a.area && k !== 'address')) { into(party(whose, `${own} ${a.label} ${a.head}`), { label: k === 'cityline' ? 'City, province, postal code' : whose === 'carrier' && k === 'company' ? 'Carrier' : DETAIL[k], kind: k, at: [spot(a)] , raw: a }, a); continue; }
    const line = checks.find(([c]) => c.page === a.page && Math.abs(c.y + c.h / 2 - a.y - a.h / 2) < 7 && a.x > c.x); if (line && codeName(a.name)) { into(byHead.get('Checks'), { label: `${line[1]} notes`, type: 'text', w: 2, side: true, hint: 'Notes', at: [spot(a)] }, a); continue; }
    if (a.area || /instruction|remark|comment|notes?\b|notation|special/i.test(says)) { into(notes, { label: a.label, type: a.area ? 'area' : 'text', w: 6, at: [spot(a)] }, a); continue; }
    if (date) { into(first, { label: a.label, ...dx, auto: /due|expir|birth|deliver/i.test(says) ? '' : 'today', at: [spot(a)] }, a); continue; }
    if (/\b(bol|b\/l|bill of lading|lading|invoice|slip|ticket|form|packing|order|bill|shipper|report|work order)\s*(#|no\.?|num(ber)?)(?!\w)|^(no\.?|number|#)$/i.test(a.label.replace(/#/g, ' # ').replace(/\s+/g, ' ').trim()) && !/\b(po|purchase|phone|quot|account|customer)/i.test(says)) { into(first, { label: a.label, type: 'next', at: [spot(a)] }, a); continue; }
    if (/^(your|our) (company|address|phone|city|name|logo)/i.test(a.label)) { into(ours ||= sec('Your company', { shut: true }), { label: a.label, type: 'text', w: 6, auto: 'last', def: typeof a.val === 'string' ? a.val : '', at: [spot(a)] }, a); continue; }
    if (/^(our )?(gst|hst|pst|qst|vat|tax|business)( ?\/ ?hst)?( (reg(istration)?|id))?\.? ?(#|no\.?|number)$/i.test(a.label.trim()) && !sideOf(own)) { into(ours ||= sec('Your company', { shut: true }), { label: a.label, type: 'text', w: 3, auto: 'last', def: typeof a.val === 'string' ? a.val : '', at: [spot(a)] }, a); continue; }
    const mine = sideOf(own) || sideOf(a.label) || (parties[sideOf(a.head)] && sideOf(a.head));
    into(mine && (parties[mine] || mine === 'carrier') ? party(mine, `${own} ${a.label} ${a.head}`) : byHeadSec(a), { label: a.label, type: 'text', ...(a.val && typeof a.val === 'string' && a.val.length < 200 ? { auto: 'last', def: a.val } : {}), w: a.w > 220 ? 6 : a.w > 110 ? 3 : 2, at: [spot(a)] }, a);
  }
  function byHeadSec(a) { const h = a.head && a.head.length < 40 ? sentence(a.head) : ''; if (!h || sideOf(h) || /\b(form|request|checklist|check list|sheet|report|order|invoice|application|certificate|slip|bill of lading|log|quote|receipt)$/i.test(h)) return first; if (!byHead.has(h)) byHead.set(h, sec(h)); return byHead.get(h); }
  // a line works itself out: quantity times price, regular plus overtime hours
  for (const s of bodies(f)) { const l = s.body.cols || [], by = (t) => l.filter((c) => t.test(c.label.trim()) && c.type === 'number'), one = (t) => (by(t).length === 1 ? by(t)[0] : null), out = (c, sum) => { c.sum = sum; c.soft = true; };
    const q = one(/^(qty|quantity|hours|hrs)\b[^a-z]*$/i), p = one(/^((unit|hourly) ?)?(price|rate|cost)\b[^a-z]*$/i), a = one(/^(line |ext(ended|\.)? ?)?(amount|total|price)\b[^a-z]*$/i) || one(/^(amount|(line )?total)\b[^a-z]*$/i), reg = one(/^(reg(ular)?|st(raight)?( time)?)\.?( (hours|hrs))?$/i), ot = one(/^(ot|o\/t|over ?time)\.?( (hours|hrs))?$/i), th = one(/^total( (hours|hrs))?$/i);
    if (q && p && a && a !== p) { out(a, `{${q.label}} * {${p.label}}`); a.dec = '2'; } else if (reg && ot && th) out(th, `{${reg.label}} + {${ot.label}}`); }
  // an invoice: the lines make the subtotal, and the tax and the rest make the total
  const everyX = f.secs.flatMap((s) => s.f), subT = everyX.find((x) => /^sub ?-?total\b/i.test(x.label) && x.type === 'calc'), allT = subT && everyX.find((x) => x !== subT && x.type === 'calc' && x.sum === subT.sum && /^(grand |invoice )?total\b/i.test(x.label));
  if (allT) { subT.dec ??= '2'; allT.dec ??= '2'; const add = everyX.filter((x) => x.type === 'text' && (/^(gst|hst|pst|qst|rst|tvq|tps|vat|tax(es)?|sales tax|shipping|freight|delivery|handling|discount|deposit|other|(gst|pst|tax)[ /&+]*(and )?(gst|pst|hst|qst|fees?))\b[^a-z]*$/i.test(x.label) || /\b(tax|fees?|surcharge|levy|charges?)\b[^a-z]*$/i.test(x.label)) && !/#|\bno\.?$/i.test(x.label)), home = f.secs.find((s) => s.f.includes(subT)); for (const x of add) { x.type = 'number'; x.of = subT.k; const off = add.filter((d) => /^discount/i.test(d.label)).map((d) => d.k); if (TAXY.test(x.label) && off.length) x.with = off; x.w = 2; x.hint = /tax|gst|pst|hst|qst|rst|vat|tvq|tps/i.test(x.label) ? '5% or an amount' : 'Amount or %'; if (/tax|gst|pst|hst|qst|rst|vat|tvq|tps/i.test(x.label)) { x.auto = 'last'; delete x.def; } const s = f.secs.find((q) => q.f.includes(x)); if (s !== home) { s.f = s.f.filter((q) => q !== x); home.f.push(x); x.y = Math.max(x.y, subT.y); } } allT.sum = [`{${subT.label}}`, ...add.map((x) => `${/^(discount|deposit)/i.test(x.label) ? '-' : '+'} {${x.label}}`)].join(' '); }
  // boxes that only matter for a third party: with a customer list, and out of sight until that is the choice
  const pay = first.f.find((x) => x.type === 'choice' && x.opts.some((o) => /\b(3rd|third)\b/i.test(o)));
  if (pay) { const mine = f.secs.flatMap((s) => s.f.filter((x) => x.type === 'text' && /^(charge to|(3rd|third) party|bill to|billing)\b/i.test(x.label) && !/number$/i.test(x.label)).map((x) => [s, x])); if (mine.length && mine.length < 7) { const t = sec('3rd party', { third: pay.k }); t.show = { k: pay.k, op: 'is', is: pay.opts.filter((o) => /\b(3rd|third)\b/i.test(o)) }; for (const [s, x] of mine) { s.f = s.f.filter((q) => q !== x); t.y = Math.min(t.y, x.y); x.w = 6; t.f.push(x); if (/\b(po|purchase order)\b/i.test(x.label)) { x.multi = true; if (/^charge to po$/i.test(x.label)) x.label = '3rd party PO'; } } } }
  const labels = new Set(all.flatMap((a) => [low(a.label), low(a.said), low(sentence(a.col || '')), low(a.right)]));      // a 'heading' that is really a box's own name, or has next to nothing under it
  for (const [h, s] of byHead) if (h !== 'Checks' && (s.f.length < 3 || labels.has(low(h)))) { first.f.push(...s.f); first.y = Math.min(first.y, s.y); s.f = []; }
  // a phone number in two boxes is one number; a party's details come from a list
  for (const [p, s] of Object.entries(parties)) {
    const ph = s.f.filter((x) => x.kind === 'phone'); if (ph.length === 2 && ph[0].raw.w < 50) { ph[0].at = [{ ...ph[0].at[0], part: 'area' }, { ...ph[1].at[0], part: 'rest' }]; s.f.splice(s.f.indexOf(ph[1]), 1); }
    for (const x of s.f) { x.w = { address: s.f.some((q) => q.kind === 'city') ? 6 : 3, company: 6, city: 2, prov: 2, postal: 2 }[x.kind] || 3; if (x.kind === 'postal') x.as = 'postal'; if (x.kind === 'phone') x.as = 'phone'; }
    s.raw = s.f.filter((x) => x.kind); if (!s.f.some((x) => x.kind === 'company')) s.f.forEach((x) => { delete x.kind; });
  }
  if (!f.secs.some((s) => s.party === 'to') && first.f.length > 1) { /* the form isn't about a customer: nothing to add */ }
  f.secs = f.secs.filter((s) => s.f.length || s.body); for (const s of f.secs) { s.f.sort((a, b) => (Math.abs(a.y - b.y) < 6 ? a.x - b.x : a.y - b.y)); for (const x of s.f) { delete x.y; delete x.x; delete x.raw; } delete s.raw; }
  f.secs.sort((a, b) => (a === signs) - (b === signs) || a.y - b.y); f.secs.forEach((s) => { delete s.y; delete s.raws; });
  for (const s of f.secs) neat(s.f.filter((x) => x.type !== 'calc'));
  for (const s of f.secs) { const names = {}; for (const x of s.f) { const k = low(x.label); if (names[k]) x.label = `${x.label} ${++names[k]}`; else names[k] = 1; } }
  return f;
}
// rows that are full from left to right
function neat(l) {
  const wide = { 2: 4, 3: 6, 4: 8, 6: 12 }; let row = [], sum = 0;
  const end = () => { if (sum < 12 && row.length === 2) row.forEach((x) => { x.w = 3; }); else if (sum < 12 && row.length === 1 && row[0].type === 'text' && row[0].w === 2) row[0].w = 3; row = []; sum = 0; };
  for (const x of l) { const w = wide[x.w || 3]; if (sum + w > 12) end(); row.push(x); sum += w; if (sum === 12) { row = []; sum = 0; } } end();
}
// its people and companies come from lists (made the first time a form asks for them), and goods get a few ready lines
function joinLists(f) {
  const have = (name, cols) => { let l = EF.lists.find((q) => low(q.name) === low(name)); if (!l) { l = { id: uid(), name, cols: [], rows: [], at: Date.now() + EF.lists.length }; EF.lists.push(l); } for (const c of cols) if (!colBy(l, c)) l.cols.push([uid(), c]); keep('lists', l); return l; };
  for (const s of f.secs) {
    const ks = (s.f || []).filter((x) => x.kind).map((x) => x.kind); if (s.party && ks.includes('company')) {
      const car = s.party === 'carrier', head = car ? 'Carrier' : 'Company', extra = ks.flatMap((k) => (k === 'cityline' ? ['City', 'Province', 'Postal code'] : k === 'company' ? [] : [DETAIL[k]]));
      const l = have(car ? 'Carriers' : 'Companies', car ? [head, 'Phone', ...extra] : [head, 'Address', 'City', 'Province', 'Postal code', 'Phone', 'Contact', ...extra]); s.list = l.id;
      for (const x of s.f) if (x.kind) x.tpl = x.kind === 'cityline' ? '{City}, {Province}  {Postal code}' : `{${x.kind === 'company' ? l.cols[0][1] : DETAIL[x.kind]}}`;
      if (s.party === 'from') { s.start = 'last'; s.shut = true; } if (s.party === 'carrier') s.f.forEach((x) => { if (x.kind === 'company') x.own = true; });
    }
    s.f?.forEach((x) => { delete x.kind; });
  }
  const main = mainSec(f), note = fieldsOf(f).find((x) => x.type === 'area' && /instruction|note|remark|comment/i.test(x.label));
  for (const s of f.secs) if (s.third) {
    const x = s.f.find((q) => !q.multi && !/\bpo\b/i.test(q.label)), l = f.secs.find((q) => q.party === 'to' && q.list)?.list; delete s.third; if (x && l) { s.list = l; x.tpl = listBy(l).cols.some((c) => c[1] === 'City') ? '{Company}, {City}' : `{${listBy(l).cols[0][1]}}`; x.own = true; }
    if (note) for (const q of s.f) if (q.multi) q.over = { to: note.k, say: 'See instructions' };
  }
  if (main) { for (const x of fieldsOf(f)) if (x.type === 'choice' && /charge|freight|terms/i.test(x.label)) { x.own = true; if (x.auto === 'last') delete x.auto; } if (note) note.own = true; }
  for (const s of bodies(f).filter((q) => kindOfBody(q) === 'row').slice(0, 1)) if (s.body.cols.some((c) => canon(c.label) === 'package' || canon(c.label) === 'desc') && s.body.cols.some((c) => canon(c.label) === 'weight'))
    for (const [n, name] of ['Pallet', 'Crate', 'Box'].entries()) { const t = fitSet({ kind: 'row', name, rows: [{ qty: '1', package: n ? name : 'Pallet 4x4x1' }], at: Date.now() + n }, f).set; EF.sets.push(t); keep('sets', t); }
  f.main = mainSec(f)?.id; return f;
}

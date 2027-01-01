/* ---------- a signature on the form: one of those saved in pdFU, on its line ---------- */
// A form keeps only the name of its signature; the drawing itself is kept once, as it was then, so a past form always
// prints as it was signed, also when that signature was changed or deleted since
const sigKept = () => (EF.kv.sigs ||= {}), sigHash = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
const mySigs = () => S.sigs.items, mySig = () => sigById(sigLast) || sigById(S.sigs.fav) || mySigs()[0] || null, sigOf = (v) => (v?.sig && sigKept()[v.sig]) || null;
function signWith(s) {                            // → what the form keeps
  if (!s) return ''; const o = s.img ? { img: s.img } : { strokes: s.strokes }, d = { ...o, name: s.name, aspect: s.aspect, w: s.w, line: s.line, color: S.colors.signature }, key = `${s.id}.${sigHash(JSON.stringify(d))}`;
  if (!sigKept()[key]) { sigKept()[key] = clone(d); setKv('sigs', sigKept()); } return { sig: key, name: s.name };
}
function tidySigs() {                             // those no form has any more go
  const on = new Set([...EF.past, ...EF.drafts, EF.job].flatMap((j) => Object.values(j?.vals || {}).map((v) => v?.sig).filter(Boolean))), all = Object.keys(sigKept()), stay = all.filter((k) => on.has(k));
  if (stay.length < all.length) setKv('sigs', Object.fromEntries(stay.map((k) => [k, sigKept()[k]])));
}
// where it goes: on the bottom line of its box, as big as it was made in pdFU unless the box is smaller
function signPlace(s, b) {
  const line = s.line ?? 0.87, a = s.aspect || 3; let w = s.w || Math.min(170, 36 * a), h = w / a; const k = Math.min(1, (b.w - 6) / w, (b.h * 1.08) / (h * Math.max(line, 0.3)), h * (1 - line) > 1 ? 11 / (h * (1 - line)) : 1); w *= k; h *= k;
  return { x: b.x + 4, y: b.y + b.h - 0.5 - h * line, w, h, lw: clamp(w / 110, 0.8, 1.6) };
}
const SIG_PICS = new Map();
const sigPic = (s) => { let p = SIG_PICS.get(s.img); if (!p) SIG_PICS.set(s.img, (p = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s.img; }))); return p; };
const signsOn = (E, m, i) => (m.signs || []).flatMap(([p, key]) => (E.ann.get(spotName(p)) || []).filter((b) => b.page === i).map((b) => [b, sigKept()[key]])).filter((q) => q[1]);
async function signCanvas(c, E, m, i, scale) {
  const g = c.getContext('2d');
  for (const [b, s] of signsOn(E, m, i)) {
    const { x, y, w, h, lw } = signPlace(s, b); g.save(); g.setTransform(scale, 0, 0, scale, 0, 0); if (s.img) { const pic = await sigPic(s); if (pic) g.drawImage(pic, x, y, w, h); g.restore(); continue; }
    g.strokeStyle = s.color || '#0d2a8a'; g.lineWidth = lw; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (const t of s.strokes) t.concat(t.length === 1 ? [[t[0][0] + 0.001, t[0][1]]] : []).forEach(([px, py], n) => (n ? g.lineTo(x + px * w, y + py * h) : g.moveTo(x + px * w, y + py * h))); g.stroke(); g.restore();
  }
}
async function signPdf(doc, E, m, { dx = 0, dy = 0 } = {}) {
  const P = PDFLib, N = P.PDFName.of, pics = new Map();
  for (const [i, pg] of doc.getPages().entries()) {
    const l = signsOn(E, m, i); if (!l.length) continue; const ops = [], T = E.pages[i].transform, [a, b, c, d] = T, e = T[4], f = T[5], det = a * d - b * c;
    // the page as it is seen, its top left corner first, whichever way it is turned
    ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(1, 0, 0, 1, dx, dy), P.concatTransformationMatrix(d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det));
    for (const [box, s] of l) {
      const { x, y, w, h, lw } = signPlace(s, box); ops.push(P.pushGraphicsState());
      if (s.img) { if (!pics.has(s.img)) { const q = dataUrlBytes(s.img); pics.set(s.img, await (isJpeg(s.img) ? doc.embedJpg(q) : doc.embedPng(q))); } ops.push(P.concatTransformationMatrix(w, 0, 0, -h, x, y + h), P.drawObject(pg.node.newXObject('EFs', pics.get(s.img).ref))); } else {
        const n = [1, 3, 5].map((q) => parseInt((s.color || '#0d2a8a').slice(q, q + 2), 16) / 255); ops.push(P.setStrokingRgbColor(...n), P.setLineWidth(lw), P.setLineCap(1), P.setLineJoin(1));
        for (const t of s.strokes) t.concat(t.length === 1 ? [[t[0][0] + 0.001, t[0][1]]] : []).forEach(([px, py], n2) => ops.push((n2 ? P.lineTo : P.moveTo)(x + px * w, y + py * h))); ops.push(P.stroke());
      }
      ops.push(P.popGraphicsState());
    }
    ops.push(P.popGraphicsState()); pg.pushOperators(...ops);
    // a form that stays open to changes: its place for a signature is taken now
    const names = new Set((m.signs || []).map(([p]) => spotName(p))), an = pg.node.Annots(); for (let n = (an?.size() || 0) - 1; n >= 0; n--) { const w = an.lookup(n); if (w instanceof P.PDFDict && w.lookup(N('FT')) === N('Sig') && names.has(w.lookup(N('T'))?.decodeText?.())) an.remove(n); }
  }
}
function signHtml(f, job, x, need) {
  const s = sigOf(job.vals[x.k]), many = mySigs().length > 1;
  return `<div class="f w${x.w || 3} sg ${need ? 'need' : ''} ${x.req ? 'must' : ''}" data-x="${x.k}"><div class="lb"><span title="${html(x.label)}">${html(x.label)}</span></div><div class="in"><button type="button" class="sgb${s ? ' on' : ''}" data-a="sign" data-k="${x.k}" title="${s ? `Signed with ${html(s.name || 'your signature')}. Click to choose another` : many ? 'Put your signature on the form' : ''}">${s ? '<canvas width="520" height="96"></canvas>' : `${I.sign}<span>${mySigs().length ? 'Sign' : 'Make your signature'}</span>`}</button>${s ? `<button type="button" class="i x" data-a="unsign" data-k="${x.k}" title="Take the signature off" aria-label="Take the signature off">${I.x}</button>` : mySigs().length ? `<button type="button" class="i dn" data-a="signpick" data-k="${x.k}" title="Choose which signature" aria-label="Choose which signature">${I.down}</button>` : ''}</div></div>`;
}
function signShow() { $$e('.sgb.on canvas').forEach((c) => { const s = sigOf(EF.job.vals[c.parentNode.dataset.k]); if (s) drawSigPreview(c, s, s.color); }); }
function putSign(k, s) { if (!s) return; mark('sign' + k); EF.job.vals[k] = signWith(s); sigUsed(s.id); changedJob(); drawFill(); lightUp(k); $$e('.ef-right i.lit').forEach((n) => n.classList.remove('lit')); $e(`.sgb[data-k="${k}"]`)?.focus({ preventScroll: true }); }
const newSign = async (k) => { const s = await newSignature(); if (s && EF.on && EF.view === 'fill') putSign(k, s); };
A.sign = (b) => (sigOf(EF.job.vals[b.dataset.k]) ? A.signpick(b) : mySigs().length ? putSign(b.dataset.k, mySig()) : newSign(b.dataset.k));
A.signpick = (b) => { const k = b.dataset.k, on = EF.job.vals[k]?.sig; menu(b, [...mySigs().map((s) => ({ t: s.name + (s.id === S.sigs.fav ? ' ★' : ''), ico: `<canvas class="sgp${on?.startsWith(s.id + '.') ? ' on' : ''}" width="150" height="48"></canvas>`, go: () => putSign(k, s) })), '-', { t: 'New signature…', ico: I.plus, go: () => newSign(k) }]); $$e('#ef-pop canvas.sgp').forEach((c, i) => drawSigPreview(c, mySigs()[i], S.colors.signature)); };
A.unsign = (b) => { mark('unsign'); EF.job.vals[b.dataset.k] = ''; changedJob(); drawFill(); };
// "Sign it" on a form that has no place for a signature yet: it is drawn once, and is there from then on
const signFields = (f) => fieldsOf(f).filter((x) => x.type === 'sign');
function signIt() {
  const f = EF.form, job = EF.job, x = signFields(f).find((q) => showing(f, EF.job, q) && !filled(f, EF.job, q)) || signFields(f)[0]; if (x) { const s = secOf(f, x.k); EF.fold[s.id] = false; drawFill(); const b = $e(`.sgb[data-k="${x.k}"]`); b?.scrollIntoView({ block: 'center' }); if (b) A.sign(b); return; }
  const s = [...f.secs].reverse().find((q) => /sign/i.test(q.t)), k = uid(); arrange(f); EF.signFor = { f, job, k }; arr('', (g) => { let t = s && secBy(g, s.id); if (!t) g.secs.push((t = { id: uid(), t: 'Signatures', f: [] })); delete t.shut; (t.f ||= []).push({ k, label: 'Signature', type: 'sign', w: 3, at: [] }); EF.open.f = k; EF.open.tab = 'box'; }); EF.linkTo = k; EF.drawing = true; drawArr(); drawSpots(); $e(`[data-af="${k}"]`)?.scrollIntoView({ block: 'center' });
}
function signBack(drawn) {                        // back to the form that was being filled in: signed, or as it was
  const o = EF.signFor; EF.signFor = null; if (!o) return false; if (!drawn) undoArr(); openJob(o.f, o.job).then(() => { if (drawn && mySigs().length && !o.job.vals[o.k]) putSign(o.k, mySig()); else if (drawn) newSign(o.k); }); return true;
}
const notOurs = (t) => /\b(receiv\w*|carrier|driver|customer|consignee|client|inspector|witness)\b/i.test(t);

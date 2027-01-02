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
// how it was moved, sized and turned on the form: x and y in points from where it goes by itself, s times as big, r degrees.
// The form remembers that for each signature, so the next one is right straight away
// the signature a place asks for: the one chosen for it, or the one with the star
const sigFor = (x) => sigById(x?.sig) || sigById(S.sigs.fav) || mySig(), arranging = () => EF.view === 'arrange';
// while a form is set up: each place shows its signature as a new form would have it
const sampleSigns = (f) => signFields(f).flatMap((x) => { const s = sigFor(x), v = s && signWith(s); return v ? (x.at || []).filter(Boolean).map((p) => [p, v.sig, x.fits?.[s.id] || null, x.k]) : []; });
// where that place is kept: with the answers of a form, or while it is set up with the form itself
const fitOf = (k) => { if (!arranging()) return EF.job?.vals[k]?.fit; const x = fieldBy(EF.form, k); return x?.fits?.[sigFor(x)?.id]; };
function putFit(k, fit) {
  if (!arranging()) { const v = EF.job.vals[k]; if (v?.sig) { if (fit) v.fit = fit; else delete v.fit; } return; } const x = fieldBy(EF.form, k), id = sigFor(x)?.id; if (!x || !id) return; if (fit) (x.fits ||= {})[id] = fit; else if (x.fits) delete x.fits[id]; EF.form.fitAt = Date.now();
}
const sigIdOf = (key) => key.slice(0, key.lastIndexOf('.'));
function signFor(x, s, now = null) { const v = signWith(s), fit = v && (x?.fits?.[s.id] || now); if (fit) v.fit = clone(fit); return v; }
function keepFits(f, job) { let any = false; for (const x of fieldsOf(f)) { const v = x.type === 'sign' && job.vals[x.k]; if (!v?.sig) continue; const id = sigIdOf(v.sig); if (JSON.stringify(x.fits?.[id]) === JSON.stringify(v.fit)) continue; any = true; if (v.fit) (x.fits ||= {})[id] = clone(v.fit); else delete x.fits[id]; } return any; }
// where it goes: on the bottom line of its box, as big as it was made in pdFU unless the box is smaller
function signPlace(s, b, fit = null) {
  const line = s.line ?? 0.87, a = s.aspect || 3; let w = s.w || Math.min(170, 36 * a), h = w / a; const k = Math.min(1, (b.w - 6) / w, (b.h * 1.08) / (h * Math.max(line, 0.3)), h * (1 - line) > 1 ? 11 / (h * (1 - line)) : 1); w *= k; h *= k;
  const t = { x: 0, y: 0, s: 1, r: 0, ...fit }, cx = b.x + 4 + w / 2 + t.x, cy = b.y + b.h - 0.5 - h * line + h / 2 + t.y; w *= t.s; h *= t.s;
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, r: (t.r * Math.PI) / 180, lw: clamp(w / 110, 0.8, 1.6) };
}
const SIG_PICS = new Map();
const sigPic = (s) => { let p = SIG_PICS.get(s.img); if (!p) SIG_PICS.set(s.img, (p = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s.img; }))); return p; };
const signsOn = (E, m, i) => (m.signs || []).flatMap(([p, key, fit, k]) => (E.ann.get(spotName(p)) || []).filter((b) => b.page === i).map((b) => [b, sigKept()[key], fit, k])).filter((q) => q[1]);
async function signCanvas(c, E, m, i, scale) {
  const g = c.getContext('2d');
  for (const [b, s, fit] of signsOn(E, m, i)) {
    const { x, y, w, h, lw, cx, cy, r } = signPlace(s, b, fit); g.save(); g.setTransform(scale, 0, 0, scale, 0, 0); if (r) { g.translate(cx, cy); g.rotate(r); g.translate(-cx, -cy); } if (s.img) { const pic = await sigPic(s); if (pic) g.drawImage(pic, x, y, w, h); g.restore(); continue;  }
    g.strokeStyle = s.color || '#0d2a8a'; g.lineWidth = lw; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (const t of s.strokes) t.concat(t.length === 1 ? [[t[0][0] + 0.001, t[0][1]]] : []).forEach(([px, py], n) => (n ? g.lineTo(x + px * w, y + py * h) : g.moveTo(x + px * w, y + py * h))); g.stroke(); g.restore();
  }
}
async function signPdf(doc, E, m, { dx = 0, dy = 0 } = {}) {
  const P = PDFLib, N = P.PDFName.of, pics = new Map();
  for (const [i, pg] of doc.getPages().entries()) {
    const l = signsOn(E, m, i); if (!l.length) continue; const ops = [], T = E.pages[i].transform, [a, b, c, d] = T, e = T[4], f = T[5], det = a * d - b * c;
    // the page as it is seen, its top left corner first, whichever way it is turned
    ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(1, 0, 0, 1, dx, dy), P.concatTransformationMatrix(d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det));
    for (const [box, s, fit] of l) {
      const { x, y, w, h, lw, cx, cy, r } = signPlace(s, box, fit); ops.push(P.pushGraphicsState()); if (r) { const co = Math.cos(r), si = Math.sin(r); ops.push(P.concatTransformationMatrix(co, si, -si, co, cx - co * cx + si * cy, cy - si * cx - co * cy)); }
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
  return `<div class="f ${wCls(x)} sg ${need ? 'need' : ''} ${x.req ? 'must' : ''}" data-x="${x.k}"${wSty(x)}><div class="lb"><span title="${html(x.label)}">${html(x.label)}</span></div><div class="in"><button type="button" class="sgb${s ? ' on' : ''}" data-a="sign" data-k="${x.k}" title="${s ? `Signed with ${html(s.name || 'your signature')}. Click to choose another` : many ? 'Put your signature on the form' : ''}">${s ? '<canvas width="520" height="96"></canvas>' : `${I.sign}<span>${mySigs().length ? 'Sign' : 'Make your signature'}</span>`}</button>${s ? `<button type="button" class="i x" data-a="unsign" data-k="${x.k}" title="Take the signature off" aria-label="Take the signature off">${I.x}</button>` : mySigs().length ? `<button type="button" class="i dn" data-a="signpick" data-k="${x.k}" title="Choose which signature" aria-label="Choose which signature">${I.down}</button>` : ''}</div>${s ? `<span class="hint">Drag it on the form to move, size or turn it <button type="button" class="lk" data-a="fitback" data-k="${x.k}" ${job.vals[x.k].fit ? '' : 'hidden'}>Put it back</button></span>` : ''}</div>`;
}
function signShow() { $$e('.sgb.on canvas').forEach((c) => { const s = sigOf(EF.job.vals[c.parentNode.dataset.k]); if (s) drawSigPreview(c, s, s.color); }); }
function putSign(k, s) { if (!s) return; mark('sign' + k); EF.job.vals[k] = signFor(fieldBy(EF.form, k), s, EF.job.vals[k]?.fit); EF.fitK = k; sigUsed(s.id); changedJob(); drawFill(); lightUp(k); $$e('.ef-right i.lit').forEach((n) => n.classList.remove('lit')); $e(`.sgb[data-k="${k}"]`)?.focus({ preventScroll: true }); }
const newSign = async (k) => { const s = await newSignature(); if (s && EF.on && EF.view === 'fill') putSign(k, s); };
A.sign = (b) => { const k = b.dataset.k, x = fieldBy(EF.form, k); return sigOf(EF.job.vals[k]) ? A.signpick(b) : mySigs().length ? putSign(k, sigById(x?.sig) || mySig()) : newSign(k); };
/* the same while the form is set up: which signature, and how it stands */
function signSetHtml(x, first) {
  const s = sigFor(x), at = (x.at || []).some(Boolean);
  return `<div class="two tp">${first}<div class="f sg"><span class="lb"><span>Signature</span><small class="dim">${!s ? '' : sigById(x.sig) ? html(s.name || '') : 'the one with the \u2605'}</small></span><div class="in"><button type="button" class="sgb${s ? ' on' : ''}" data-a="sigset" data-k="${x.k}" title="${s ? 'Click to choose another' : ''}">${s ? '<canvas width="520" height="96"></canvas>' : `${I.sign}<span>Make your signature</span>`}</button></div></div></div>${s && at ? `<p class="dim sgh">Drag it on the form to move, size or turn it. New forms start that way. <button type="button" class="lk" data-a="fitback" data-k="${x.k}" ${x.fits?.[s.id] ? '' : 'hidden'}>Put it back</button></p>` : ''}`;
}
const sigSetShow = () => $$e('.ef-af .sgb.on canvas').forEach((c) => { const s = sigFor(fieldBy(EF.form, c.parentNode.dataset.k)); if (s) drawSigPreview(c, s, S.colors.signature); });
const sigSet = (k, id) => { arr('', () => { const x = fieldBy(EF.form, k); if (id) x.sig = id; else delete x.sig; }); drawPaper(); };
const newSigSet = async (k) => { const s = await newSignature(); if (s && EF.on && arranging() && fieldBy(EF.form, k)) sigSet(k, mySigs().length > 1 ? s.id : ''); };
A.sigset = (b) => {
  const k = b.dataset.k, x = fieldBy(EF.form, k); if (!mySigs().length) return newSigSet(k); const star = sigById(S.sigs.fav);
  menu(b, [star && { t: 'Always the one with the \u2605', ico: I.star, go: () => sigSet(k, '') }, star && '-', ...mySigs().map((s) => ({ t: s.name, ico: `<canvas class="sgp${sigFor(x) === s ? ' on' : ''}" width="150" height="48"></canvas>`, go: () => sigSet(k, s.id) })), '-', { t: 'New signature\u2026', ico: I.plus, go: () => newSigSet(k) }]); $$e('#ef-pop canvas.sgp').forEach((c, i) => drawSigPreview(c, mySigs()[i], S.colors.signature));
};
A.signpick = (b) => { const k = b.dataset.k, on = EF.job.vals[k]?.sig; menu(b, [...mySigs().map((s) => ({ t: s.name + (s.id === S.sigs.fav ? ' ★' : ''), ico: `<canvas class="sgp${on?.startsWith(s.id + '.') ? ' on' : ''}" width="150" height="48"></canvas>`, go: () => putSign(k, s) })), '-', { t: 'New signature…', ico: I.plus, go: () => newSign(k) }]); $$e('#ef-pop canvas.sgp').forEach((c, i) => drawSigPreview(c, mySigs()[i], S.colors.signature)); };
A.unsign = (b) => { mark('unsign'); EF.job.vals[b.dataset.k] = ''; changedJob(); drawFill(); };
A.fitback = (b) => { const k = b.dataset.k; if (!fitOf(k)) return; fitMark('fit'); putFit(k, null); EF.fitK = k; fitDone(); };
const fitMark = (t) => (arranging() ? markArr(t) : mark(t)), fitDone = () => { if (!arranging()) return changedJob(); savedArr(); drawPaper(); };
/* the signature on the form itself: dragged, sized by a corner and turned by the round handle, as in pdFU */
function signFrames(E, p) {
  for (const d of $$e('.ef-right .ef-sheet')) {
    const pg = E.pages[+d.dataset.p], l = ['fill', 'arrange'].includes(EF.view) ? signsOn(E, p.sheets[+d.dataset.s] || {}, +d.dataset.p) : [], had = [...d.querySelectorAll('.ef-sg')];
    l.forEach(([b, s, fit, k], i) => {
      const n = had[i] || Object.assign(document.createElement('div'), { className: 'ef-sg', tabIndex: -1 }), t = signPlace(s, b, fit); if (!had[i]) { n.innerHTML = '<u data-h="0"></u><u data-h="1"></u><u data-h="2"></u><u data-h="3"></u><u data-h="r" title="Drag to turn (Shift: 15° steps)"></u>'; n.setAttribute('aria-label', 'The signature: the arrow keys move it'); d.append(n); }
      n.dataset.k = k; n.place = [b, s]; n.style.cssText = `${pct(t, pg)};transform:rotate(${(t.r * 180) / Math.PI}deg)`; n.classList.toggle('on', EF.fitK === k); n.title = EF.fitK === k ? '' : 'Drag to move, size or turn it';
    }); had.slice(l.length).forEach((n) => n.remove());
  }
  $$e('[data-a=fitback]').forEach((n) => { n.hidden = !fitOf(n.dataset.k); });
}
function pickSigned(k) { if ((EF.fitK || '') === k) return; EF.fitK = k; $$e('.ef-sg').forEach((n) => { n.classList.toggle('on', n.dataset.k === k); }); }
const fitNow = (k) => ({ x: 0, y: 0, s: 1, r: 0, ...fitOf(k) }), r2 = (v) => Math.round(v * 100) / 100;
function setFit(n, t) {                            // it stays on the page, and big enough to get hold of
  const k = n.dataset.k, [b, s] = n.place, pg = EF.engine.pages[+n.parentNode.dataset.p], o = signPlace(s, b), cx = o.cx + t.x, cy = o.cy + t.y; t.x += clamp(cx, 0, pg.w) - cx; t.y += clamp(cy, 0, pg.h) - cy;
  const fit = { x: r2(t.x), y: r2(t.y), s: r2(t.s), r: r2(((t.r + 540) % 360) - 180) }; putFit(k, !fit.x && !fit.y && fit.s === 1 && !fit.r ? null : fit);
}
function signDown(e) {
  const n = e.target.closest?.('.ef-sg'); if (!n) { if (!arranging() && EF.fitK && !e.target.closest?.('.sg, #ef-pop')) pickSigned(''); return false; } if (e.button) return true; e.preventDefault(); pop.close(); const k = n.dataset.k; if (arranging() && EF.open.f !== k) openSpot(k); pickSigned(k); n.focus({ preventScroll: true });
  const h = e.target.dataset.h, d = n.parentNode, pg = EF.engine.pages[+d.dataset.p], r = d.getBoundingClientRect(), at = (ev) => [((ev.clientX - r.left) / r.width) * pg.w, ((ev.clientY - r.top) / r.height) * pg.h], [x0, y0] = at(e), f0 = fitNow(k), [b, s] = n.place, o = signPlace(s, b, f0), far = [[1, 1], [-1, 1], [-1, -1], [1, -1]][+h] || [0, 0]; let began = false;
  const c = Math.cos(o.r), q = Math.sin(o.r), vx = (far[0] * o.w * c - far[1] * o.h * q) / 2, vy = (far[0] * o.w * q + far[1] * o.h * c) / 2, fx = o.cx + vx, fy = o.cy + vy;      // the corner across stays where it is
  const move = (ev) => {
    const [x, y] = at(ev); if (!began && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return; if (!began) { began = true; fitMark('fit' + Date.now()); } const t = { ...f0 };
    if (h === 'r') { let a = (Math.atan2(y - o.cy, x - o.cx) * 180) / Math.PI + 90; a = ((a + 540) % 360) - 180; t.r = ev.shiftKey ? Math.round(a / 15) * 15 : Math.abs(a) < 2.5 ? 0 : a; }
    else if (h !== undefined) { const len = 4 * (vx * vx + vy * vy), z = clamp(((fx - x - (o.cx - vx - x0)) * 2 * vx + (fy - y - (o.cy - vy - y0)) * 2 * vy) / len, 12 / o.w, (pg.w * 1.2) / o.w); t.s = f0.s * z; t.x = f0.x + vx * (1 - z); t.y = f0.y + vy * (1 - z); }
    else { t.x += x - x0; t.y += y - y0; }
    setFit(n, t); drawPaper();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (began) fitDone(); }; addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); return true;
}
function signKey(e, k, ctrl) {                     // with the frame on: the arrows move it, Delete takes it off
  const n = e.target.closest?.('.ef-sg'); if (!n || ctrl) return false; const by = e.shiftKey ? 5 : 0.5, go = { arrowleft: [-by, 0], arrowright: [by, 0], arrowup: [0, -by], arrowdown: [0, by] }[k], key = n.dataset.k;
  if (go) { fitMark('fit' + key); const t = fitNow(key); t.x += go[0]; t.y += go[1]; setFit(n, t); fitDone(); } else if (arranging()) return false; else if (k === 'delete' || k === 'backspace') A.unsign({ dataset: { k: key } }); else if (k === 'escape') { e.stopPropagation(); pickSigned(''); n.blur(); } else return false; e.preventDefault(); return true;
}
// "Sign it" on a form that has no place for a signature yet: it is drawn once, and is there from then on
const signFields = (f) => fieldsOf(f).filter((x) => x.type === 'sign');
function signIt() {
  const f = EF.form, job = EF.job, x = signFields(f).find((q) => showing(f, EF.job, q) && !filled(f, EF.job, q)) || signFields(f)[0]; if (x) { const s = secOf(f, x.k); if (tucked(f, job, s).includes(x)) widen(s.id); openSec(s.id); drawFill(); const b = $e(`.sgb[data-k="${x.k}"]`); b?.scrollIntoView({ block: 'center' }); if (b) A.sign(b); return; }
  const s = [...f.secs].reverse().find((q) => /sign/i.test(q.t)), k = uid(); arrange(f); EF.signFor = { f, job, k }; arr('', (g) => { let t = s && secBy(g, s.id); if (!t) g.secs.push((t = { id: uid(), t: 'Signatures', f: [] })); delete t.shut; (t.f ||= []).push({ k, label: 'Signature', type: 'sign', w: 3, at: [] }); EF.open.f = k; EF.open.tab = 'box'; }); EF.linkTo = k; EF.drawing = true; drawArr(); drawSpots(); $e(`[data-af="${k}"]`)?.scrollIntoView({ block: 'center' });
}
function signBack(drawn) {                        // back to the form that was being filled in: signed, or as it was
  const o = EF.signFor; EF.signFor = null; if (!o) return false; if (!drawn) undoArr(); openJob(o.f, o.job).then(() => { if (drawn && mySigs().length && !o.job.vals[o.k]) putSign(o.k, mySig()); else if (drawn) newSign(o.k); }); return true;
}
const notOurs = (t) => /\b(receiv\w*|carrier|driver|customer|consignee|client|inspector|witness)\b/i.test(t);

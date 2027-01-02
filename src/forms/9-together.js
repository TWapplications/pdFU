/* ---------- a tile that opens several forms together, such as a shipment: bill of lading, invoice, packing slip ---------- */
const startForms = (s) => [s.form, ...(s.also || [])].map(formBy).filter(Boolean), formNames = (l) => l.map((f) => f.name).join(', ');
async function startSet(s, f, job) {               // the first one is filled in, the others are there beside it
  const nos = holdNos(f, job, new Set()); job.set = uid(); job.setAt = Date.now(); job.blank = true; const jobs = startForms(s).slice(1).map((g, i) => {
    const n = carry(f, job, g), took = CARRIED.get(n).took, base = snapOf(n), j = s.parts?.[g.id] ? startJob(g, s.parts[g.id]) : n; if (j === n && !s.parts) for (const [k, v] of Object.entries(s.vals || {})) { const x = fieldBy(g, k); if (x && !fieldBy(f, k) && !took.has(k) && !x.tpl) j.vals[k] = clone(v); }   /* one from build 436 has them all in one place */
    giveNos(g, j, nos); return Object.assign(j, { base, set: job.set, setAt: job.setAt + i + 1, changed: Date.now(), blank: true }); });
  if (jobs.length) job.base = snapOf(carry(formBy(jobs[0].form), jobs[0], f)); job.changed = Date.now(); EF.drafts = [job, ...jobs, ...EF.drafts]; for (const j of [job, ...jobs]) await keep('drafts', j);
}
// a set that was opened and never touched is not kept under Not finished
function dropBlank() {
  const all = new Map(); for (const d of EF.drafts) if (d.set) all.set(d.set, [...(all.get(d.set) || []), d]);
  for (const [set, l] of all) if (l.every((d) => d.blank) && !EF.past.some((p) => p.set === set)) { EF.drafts = EF.drafts.filter((d) => !l.includes(d)); for (const d of l) { clearTimeout(soon.get('drafts' + d.id)?.t); soon.delete('drafts' + d.id); drop('drafts', d.id); } }
}
async function setWin(s, first) {
  const on = s ? startForms(s) : first ? [first] : [], l = [...on, ...sorted().filter((f) => !on.includes(f))];
  const v = await win(s ? 'The forms in this set' : 'A set of forms', `<p class="dim">One tile that opens them together, such as everything for a shipment. What you fill in on one goes to the others, and one click prints them all.</p>${s ? '' : '<label class="f"><span class="lb">Name</span><input name="name" placeholder="New shipment" autofocus></label>'}<div class="ef-picks">${l.map((f) => `<label><input type="checkbox" name="f[]" value="${f.id}" ${on.includes(f) ? 'checked' : ''}>${html(f.name)}<small>${html(f.co || '')}</small></label>`).join('')}</div><p class="ef-guess" data-two hidden>Tick two forms or more</p>`, { ok: s ? 'Done' : 'Make it', check: (q, d) => { const ok = (q.f || []).length > 1; d.querySelector('[data-two]').hidden = ok; return ok; } }); if (!v) return;
  const ids = l.map((f) => f.id).filter((id) => v.f.includes(id)); if (s) { if (ids[0] !== s.form) { const was = s.form, { vals, picks, place, items } = s, q = s.parts?.[ids[0]] || { vals: {}, picks: {}, place: {}, items: {} }; Object.assign(s, { vals: q.vals, picks: q.picks, place: q.place, items: q.items }); s.parts = { ...(s.parts || {}), [was]: { vals, picks, place, items } }; delete s.parts[ids[0]]; } s.form = ids[0]; s.also = ids.slice(1); await keep('starts', s); } else { const o = { id: uid(), name: v.name.trim() || formNames(ids.map(formBy)), form: ids[0], also: ids.slice(1), at: Date.now(), vals: {}, picks: {}, items: {} }; EF.starts.push(o); await keep('starts', o); note(`${o.name} is on the first page now`); }
  if (EF.view === 'home') drawHome(true);
}
A.newset = () => setWin(null);
// what should be the same on all of them, and isn't: the pieces, the address, the PO number
function setDiffers(l) {
  const out = [], told = new Set(), one = (key, o) => { if (!told.has(key)) { told.add(key); out.push(o); } }, line1 = (t) => t.split('\n')[0].slice(0, 40), seenIn = (f, j) => bodies(f).filter((s) => s.body.kind === 'table' && ruleOk(f, j, s.show));
  const qty = (f, j) => { for (const s of seenIn(f, j)) { const c = s.body.cols.find((q) => canon(q.label) === 'qty' && q.share !== '-'), r = filledRows(s, j); if (c && r.length) return { s, n: r.reduce((n, it) => n + (numOf(boxText(s, it, c)) || 0), 0) }; } return null; };
  // their PO numbers, from a box or from the lines
  const pos = (f, j) => { const m = new Map(), add = (t, k, s) => String(t || '').split(/[,;\n]+/).forEach((q) => { const n = low(q).replace(/^(p\.?\s*o\.?|purchase order)(?=[\s#:.\d])/, '').replace(/[\s#:-]+/g, ''); if (n && !m.has(n)) m.set(n, { t: q.trim(), k, s }); }); for (const x of fieldsOf(f)) if (canon(x.label) === 'po' && x.share !== '-' && says(f, j, x)) add(textOf(f, j, x), x.k); for (const s of seenIn(f, j)) for (const c of s.body.cols) if (canon(c.label) === 'po' && c.share !== '-') for (const it of filledRows(s, j)) add(boxText(s, it, c), undefined, s.id); return m; };
  const nos = (f, j) => fieldsOf(f).filter((x) => x.type === 'next' && says(f, j, x)).map((x) => [`${serie(f, x)}|${j.vals[x.k]}`, x]);
  l.forEach(([g, j], i) => l.slice(0, i).forEach(([f, a]) => {
    const q0 = qty(f, a), q = qty(g, j); if (q0 && q && Math.abs(q.n - q0.n) > 1e-6) one(`${i}qty`, { t: `has ${numText(q.n)} pieces, and ${f.name} has ${numText(q0.n)}`, s: q.s.id, f: g, j });
    const p0 = pos(f, a), p = pos(g, j), miss = [...p].filter(([n]) => !p0.has(n)); if (p0.size && p.size && miss.length && [...p0.keys()].some((n) => !p.has(n))) { const [, at] = miss[0], other = [...p0].find(([n]) => !p.has(n))[1]; one(`${i}po`, { t: `PO number is ${line1(at.t)}, and ${line1(other.t)} on ${f.name}`, ...(at.k ? { k: at.k } : { s: at.s }), f: g, j }); }
    const n0 = new Set(nos(f, a).map(([t]) => t)); for (const [t, x] of nos(g, j)) if (n0.has(t)) one(`${i}no`, { t: `${x.label} is ${j.vals[x.k]}, the same number as on ${f.name}`, k: x.k, f: g, j });
    const n = carry(f, a, g); for (const k of CARRIED.get(n).took) { const x = fieldBy(g, k); if (!['company', 'address', 'cityline', 'city', 'postal'].includes(kindOf(x.label)) || !says(g, j, x)) continue; const mine = textOf(g, j, x), there = textOf(g, n, x); if (low(mine) !== low(there)) one(i + k, { t: `${x.label} is ${line1(mine)}, and ${line1(there)} on ${f.name}`, k, f: g, j }); }
  }));
  return out;
}

/* ---------- which box shares its answer with which box of another form. By itself: the ones that mean the same ---------- */
const shareable = (x) => !['fixed', 'page', 'sign'].includes(x.type), linkedTo = (f, x, g, y) => x.share !== '-' && y.share !== '-' && ((x.share?.k === y.k && x.share.f === g.id) || (y.share?.k === x.k && y.share.f === f.id));
function shareHtml(f, x, at, col) {
  const others = EF.forms.filter((g) => g !== f && g.id !== f.id); if (!others.length || !shareable(x) || EF.tryit) return ''; const now = x.share === '-' ? '-' : x.share ? `${x.share.f}:${x.share.k}` : '';
  const l = others.map((g) => [g, col ? bodies(g).flatMap((s) => (s.body.kind === 'table' ? s.body.cols : []).map((y) => [y, s])) : fieldsOf(g).filter(shareable).map((y) => [y, secOf(g, y.k)])]).filter(([, q]) => q.length), opt = (v, t) => `<option value="${html(v)}"${v === now ? ' selected' : ''}>${html(t)}</option>`, from = others.flatMap((g) => (col ? bodies(g).flatMap((s) => s.body.cols || []) : fieldsOf(g)).filter((y) => y.share?.k === x.k && y.share.f === f.id).map((y) => `${y.label} on ${g.name}`));
  return `<label class="f"><span class="lb">On other forms, its answer goes to</span><select data-o="${at}.share">${opt('', `The ${col ? 'column' : 'box'} that means the same`)}${opt('-', 'Nowhere: it stays on this form')}${l.map(([g, q]) => `<optgroup label="${html(g.name)}">${q.map(([y, s]) => opt(`${g.id}:${y.k}`, s?.t ? `${y.label}  (${s.t})` : y.label)).join('')}</optgroup>`).join('')}</select></label>${from.length ? `<p class="dim">Linked from ${html(from.join(', '))}.</p>` : ''}`;
}

/* ---------- use it again: what comes along is chosen once for each form ---------- */
async function againWin(p) {
  const f = formBy(p.fid); if (!f) return openPast(p); const off = new Set(EF.kv['again:' + f.id] || []), row = (s, l) => `<div class="ef-agr"><label class="ck"><input type="checkbox" data-all ${l.some((x) => !off.has(x.k)) ? 'checked' : ''}><b>${html(s.t || 'Other boxes')}</b></label><div class="ef-chips">${l.map((x) => `<label class="ef-tog"><input type="checkbox" name="k[]" value="${x.k}" ${off.has(x.k) ? '' : 'checked'}>${html(x.label)}</label>`).join('')}</div></div>`, all = [];
  const body = f.secs.flatMap((s) => { const a = (s.f || []).filter((x) => againCan(x)), b = s.body?.kind === 'table' ? s.body.cols.filter((c) => !c.sum || c.soft) : s.body ? [{ k: 's:' + s.id, label: 'The lines' }] : []; all.push(...a, ...b); return a.length + b.length ? [row(s, [...a, ...b])] : []; }).join('');
  const v = await win('Use it again', `<p class="dim">What comes along from ${html(p.name || p.title)}. It is remembered for ${html(f.name)}. The number and the date are always new.</p>${body}${p.files?.length ? `<label class="ck"><input type="checkbox" name="files" ${EF.kv['againfiles:' + f.id] ? 'checked' : ''}>The attached files too</label>` : ''}`, { ok: 'Start it', w: 560, on: (w, b, d) => { if (w !== 'open') return; d.addEventListener('change', (e) => { const r = e.target.closest('.ef-agr'); if (!r) return; const l = [...r.querySelectorAll('.ef-tog input')]; if (e.target.matches('[data-all]')) l.forEach((i) => { i.checked = e.target.checked; }); else r.querySelector('[data-all]').checked = l.some((i) => i.checked); }, true); } }); if (!v) return;
  await setKv('again:' + f.id, all.map((x) => x.k).filter((k) => !(v.k || []).includes(k))); if (v.files !== undefined) await setKv('againfiles:' + f.id, v.files); await useAgain(p);
}
const againCan = (x) => !['next', 'date', 'time', 'sign', 'calc', 'made', 'fixed', 'page'].includes(x.type);

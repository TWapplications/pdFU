/* ---------- a tile that opens several forms together, such as a shipment: bill of lading, invoice, packing slip ---------- */
const startForms = (s) => [s.form, ...(s.also || [])].map(formBy).filter(Boolean), formNames = (l) => l.map((f) => f.name).join(', ');
async function startSet(s, f, job) {               // the first one is filled in, the others are there beside it
  const nos = new Set(); job.set = uid(); job.setAt = Date.now(); job.blank = true; const jobs = startForms(s).slice(1).map((g, i) => {
    const j = carry(f, job, g), took = CARRIED.get(j).took, base = snapOf(j); for (const [k, v] of Object.entries(s.vals || {})) { const x = fieldBy(g, k); if (x && !took.has(k) && !x.tpl) j.vals[k] = clone(v); }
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
  const ids = l.map((f) => f.id).filter((id) => v.f.includes(id)); if (s) { s.form = ids[0]; s.also = ids.slice(1); await keep('starts', s); } else { const o = { id: uid(), name: v.name.trim() || formNames(ids.map(formBy)), form: ids[0], also: ids.slice(1), at: Date.now(), vals: {}, picks: {}, items: {} }; EF.starts.push(o); await keep('starts', o); note(`${o.name} is on the first page now`); }
  if (EF.view === 'home') drawHome(true);
}
A.newset = () => setWin(null);
// what should be the same on all of them, and isn't: the pieces, the address, the PO number
function setDiffers(l) {
  const [f, a] = l[0], out = [], qty = (g, j) => { const s = bodies(g).find((q) => q.body.kind === 'table'), c = s?.body.cols.find((q) => canon(q.label) === 'qty' && q.share !== '-'); if (!c || !filledRows(s, j).length) return null; return { s, c, n: filledRows(s, j).reduce((n, it) => n + (numOf(boxText(s, it, c)) || 0), 0) }; }, q0 = qty(f, a);
  for (const [g, j] of l.slice(1)) {
    const q = qty(g, j); if (q0 && q && Math.abs(q.n - q0.n) > 1e-6) out.push({ t: `has ${numText(q.n)} pieces, and ${f.name} has ${numText(q0.n)}`, s: q.s.id, f: g, j });
    const n = carry(f, a, g), c = CARRIED.get(n); for (const k of c.took) { const x = fieldBy(g, k); if (!['company', 'address', 'cityline', 'city', 'postal'].includes(kindOf(x.label)) && canon(x.label) !== 'po') continue; const mine = textOf(g, j, x), there = textOf(g, n, x); if (mine && there && low(mine) !== low(there)) out.push({ t: `${x.label} is ${mine.split('\n')[0].slice(0, 40)}, and ${there.split('\n')[0].slice(0, 40)} on ${f.name}`, k, f: g, j }); }
  }
  return out;
}

/* ---------- which box shares its answer with which box of another form. By itself: the ones that mean the same ---------- */
const shareable = (x) => !['fixed', 'page', 'sign'].includes(x.type), linkedTo = (f, x, g, y) => (x.share?.k === y.k && x.share.f === g.id) || (y.share?.k === x.k && y.share.f === f.id);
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

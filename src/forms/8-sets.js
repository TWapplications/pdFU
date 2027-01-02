/* ---------- files that go along: certificates, test reports, pictures. Their pages come after the form's own ---------- */
// a PDF, or a picture on a page of its own, as the bytes of a PDF
async function asPdf(file) {
  const b = new Uint8Array(await file.arrayBuffer()), P = PDFLib; if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') { const c = await cleanPdf(b, file.name); if (c) await P.PDFDocument.load(c, { updateMetadata: false }); return c; }
  if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name)) throw new Error(`${file.name}: only PDFs and pictures can be used here`);
  const bmp = await createImageBitmap(file), k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const j = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer()), d = await P.PDFDocument.create(), im = await d.embedJpg(j), wide = c.width > c.height, [W, H] = wide ? [792, 612] : [612, 792], s = Math.min((W - 48) / c.width, (H - 48) / c.height); d.addPage([W, H]).drawImage(im, { x: (W - c.width * s) / 2, y: (H - c.height * s) / 2, width: c.width * s, height: c.height * s }); return d.save();
}
async function attach(files) {
  const job = EF.job, add = await working('Adding it…', async () => { const out = []; for (const f of files) { const b = await asPdf(f); if (!b) continue; const h = await hashOf(b); if (!(await keep('pdfs', b, h))) continue; out.push({ id: uid(), name: f.name, hash: h, n: (await PDFLib.PDFDocument.load(b, { updateMetadata: false })).getPageCount() }); } return out; });
  if (!add?.length || EF.job !== job) return; mark('attach' + Date.now()); job.files = [...(job.files || []), ...add]; changedJob(); drawFill(); note(add.length === 1 ? `${add[0].name} goes along, after the form` : `${add.length} files go along, after the form`, false, () => undoFill());
}
A.attach = () => pickFile('.pdf,image/*', attach, true);
A.unattach = (b) => { mark('unattach' + Date.now()); const j = EF.job, x = j.files.find((q) => q.id === b.dataset.id); j.files = j.files.filter((q) => q !== x); if (!j.files.length) delete j.files; changedJob(); drawFill(); note(`${x.name} taken off`, false, () => undoFill()); };
const filesHtml = (job) => `<div class="ef-att"><button type="button" class="lk" data-a="attach" title="Certificates, test reports, pictures: they print and save with the form">${I.clip}${job.files?.length ? 'Attach more' : 'Attach a PDF or picture'}</button>${(job.files || []).map((x) => `<span class="ef-chip"><span class="nm">${html(x.name)}</span><small>${plural(x.n, 'page')}</small><button type="button" class="i x" data-a="unattach" data-id="${x.id}" title="Take it off" aria-label="Take off ${html(x.name)}">${I.bin}</button></span>`).join('')}</div>`;
async function withFiles(bytes, job) {
  if (!job.files?.length) return bytes; const P = PDFLib, doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  for (const x of job.files) { const b = await get('pdfs', x.hash); if (!b) throw new Error(`${x.name} isn't on this computer any more. Take it off, or attach it again.`); const d = await P.PDFDocument.load(new Uint8Array(b), { updateMetadata: false }); try { d.getForm().flatten(); } catch (e) { /* its boxes stay boxes */ } (await doc.copyPages(d, d.getPageIndices())).forEach((p) => doc.addPage(p)); }
  return doc.save({ useObjectStreams: false });
}
// a file dropped on the page being filled in
async function dropOn(files) {
  const name = files.length === 1 ? files[0].name : plural(files.length, 'file'), one = files.length === 1, v = await win('What should it do?', `<p class="dim">${html(name)}</p><div class="ef-picks">${one ? '<label><input type="radio" name="how" value="read" checked>Fill in this form from it<small>A purchase order, an order, another form</small></label>' : ''}<label><input type="radio" name="how" value="att" ${one ? '' : 'checked'}>Attach it<small>Its pages go after the form</small></label>${locked() || files.some((f) => !/\.pdf$/i.test(f.name)) ? '' : '<label><input type="radio" name="how" value="form">Add it as a new form</label>'}</div>`, { ok: 'Go on' });
  if (v?.how === 'read') await readInto(files[0]); else if (v?.how === 'att') await attach(files); else if (v?.how === 'form') { await keepNow(); await addFiles(files); }
}

/* ---------- forms that belong together: an invoice with its packing slip. What is changed on one goes to the others, unless it was changed there ---------- */
const CARRIED = new WeakMap(), sameAs = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? ''), nothing = (v) => v === undefined || v === '' || v === false || (Array.isArray(v) && !v.some(Boolean)), sameCell = (a, b) => (nothing(a) && nothing(b)) || sameAs(a, b);
// a line keeps one key on all the forms it is on. Which column goes to which: the same name first, then one that means the same and isn't taken
const lineKey = (it) => it.lk || it.id, lineBare = (l) => (l || []).filter((it) => it.set || Object.values(it.v || {}).some((v) => !nothing(v))).map((it) => ({ lk: lineKey(it), v: clone(it.v || {}) }));
function colPairs(s, t, f, g) { const out = new Map(), used = new Set(), by = (fits) => { for (const c of t.body.cols) if (!out.has(c.k)) { if (c.share === '-') continue; const q = s.body.cols.find((z) => z.share !== '-' && !used.has(z.k) && fits(z, c)); if (q) { out.set(c.k, q.k); used.add(q.k); } } }; if (g) by((z, c) => linkedTo(f, z, g, c)); by((z, c) => low(z.label) === low(c.label)); by((z, c) => canon(z.label) === canon(c.label)); return out; }
const snapOf = (o) => { const c = CARRIED.get(o); return { vals: Object.fromEntries([...c.took].map((k) => [k, clone(o.vals[k])])), items: Object.fromEntries([...c.lines].map((k) => [k, lineBare(o.items[k])])), picks: clone(o.picks), place: clone(o.place || {}) }; };
// what was agreed on before; sets from before build 435 had it as one piece of text, without keys: those go line by line
function oldLines(b, k, other, mine) { const v = b.items[k]; if (typeof v !== 'string') return v || []; let l = []; try { l = JSON.parse(v); } catch (e) { /* nothing agreed yet */ } if (mine && mine.length === other.length) mine.forEach((it, i) => { it.lk = lineKey(other[i]); }); return l.map((it, i) => ({ lk: other[i] ? lineKey(other[i]) : uid(), v: it.v || {} })).filter((it) => Object.values(it.v).some((q) => !nothing(q))); }
// line by line and box by box: what changed there comes along, what was typed here stays
function syncLines(mine, theirs, was) {
  let J = mine.slice(); const B = new Map(was.map((q) => [q.lk, q])), N = theirs.filter((it) => it.set || B.has(lineKey(it)) || Object.values(it.v || {}).some((v) => !nothing(v))), NK = new Set(N.map(lineKey)), full = (it) => it.set || Object.values(it.v || {}).some((v) => !nothing(v));
  J = J.filter((it) => { const b = B.get(lineKey(it)); return !b || NK.has(lineKey(it)) || !Object.entries(b.v).every(([k, v]) => sameCell(it.v?.[k], v)); });
  const order = (l, on) => l.map(lineKey).filter((k) => on.has(k)); let after = -1;
  for (const n of N) {
    const k = lineKey(n), at = J.findIndex((it) => lineKey(it) === k), b = B.get(k); if (at >= 0) { const it = J[at], v = { ...it.v }; for (const c of new Set([...Object.keys(n.v || {}), ...Object.keys(b?.v || {})])) { const old = b?.v[c]; if (!sameCell(n.v?.[c], old) && (sameCell(it.v?.[c], old) || nothing(it.v?.[c]))) { if (n.v?.[c] === undefined) v[c] = typeof v[c] === 'boolean' ? false : ''; else v[c] = clone(n.v[c]); } } J[at] = { ...it, v }; after = at; continue; }
    if (b || !full(n)) continue; J.splice(after + 1, 0, { ...clone(n), id: uid() }); after++; const e = J.findLastIndex((it, i) => i > after && !full(it)); if (e >= 0) J.splice(e, 1);
  }
  // put in another order there, and not here
  const both = new Set(J.map(lineKey).filter((k) => NK.has(k) && B.has(k))), o1 = order(N, both), o0 = was.map((q) => q.lk).filter((k) => both.has(k)); if (o1.join() !== o0.join() && order(J, both).join() === o0.join()) { const by = new Map(J.map((it) => [lineKey(it), it])); let i = 0; J = J.map((it) => (both.has(lineKey(it)) ? by.get(o1[i++]) : it)); }
  return J;
}
function syncTo(f, job, g, j) {
  const n = carry(f, job, g), c = CARRIED.get(n), b = (j.base ||= { vals: {}, items: {}, picks: {}, place: {} });
  for (const k of c.match) { if (!sameAs(j.vals[k], b.vals[k]) && !nothing(j.vals[k])) continue; if (c.took.has(k)) { j.vals[k] = clone(n.vals[k]); b.vals[k] = clone(n.vals[k]); } else if (b.vals[k] !== undefined && showing(g, j, fieldBy(g, k))) { const x = fieldBy(g, k); j.vals[k] = x.type === 'tick' ? false : x.multi ? [''] : ''; delete b.vals[k]; } }
  for (const s of g.secs) if (s.list && n.picks[s.id] !== undefined && (!j.picks[s.id] || (sameAs(j.picks[s.id], b.picks[s.id]) && sameAs(j.place?.[s.id], b.place?.[s.id]))) && c.secs.has(s.id)) { j.picks[s.id] = b.picks[s.id] = n.picks[s.id]; (j.place ||= {})[s.id] = (b.place ||= {})[s.id] = n.place?.[s.id] || ''; }
  for (const k of c.lines) { if (!ruleOk(g, j, secBy(g, k).show)) continue; const mine = j.items[k] || [], was = oldLines(b, k, n.items[k], mine); j.items[k] = syncLines(mine, n.items[k], was); b.items[k] = lineBare(n.items[k]); }
  return j;
}
// what both say now is what they agreed on: a change on either side goes to the other from here
function agree(f, job, g, j) {
  const n = carry(g, j, f), c = CARRIED.get(n), b = (job.base ||= { vals: {}, items: {}, picks: {}, place: {} }); for (const k of c.took) if (sameAs(job.vals[k], n.vals[k])) b.vals[k] = clone(n.vals[k]); for (const k of c.secs) if (sameAs(job.picks[k], n.picks[k])) { b.picks[k] = job.picks[k]; (b.place ||= {})[k] = job.place?.[k] || ''; }
  for (const k of c.lines) { const mine = new Map((job.items[k] || []).map((it) => [lineKey(it), it])), theirs = new Map(lineBare(n.items[k]).map((q) => [q.lk, q])), was = oldLines(b, k, n.items[k], null), old = new Map(was.map((q) => [q.lk, q])); b.items[k] = [...new Set([...theirs.keys(), ...old.keys()])].filter((q) => theirs.has(q) || mine.has(q)).map((q) => { const t = theirs.get(q), m = mine.get(q), v = { ...(old.get(q)?.v || {}) }; if (t && m) for (const x of Object.keys(t.v)) if (sameCell(m.v?.[x], t.v[x])) v[x] = clone(t.v[x]); return { lk: q, v }; }).filter((q) => old.has(q.lk) || mine.has(q.lk)); }
}
// a form that went out and has a revision since: the revision stands in the set
const outdated = (p) => EF.past.some((q) => q.set === p.set && q !== p && (q.root || q.id) === (p.root || p.id) && (q.rev || 0) > (p.rev || 0));
const setMates = (job) => (job.set ? EF.drafts.filter((d) => d.set === job.set && d.id !== job.id && formBy(d.form)) : []), setSent = (job) => (job.set ? EF.past.filter((p) => p.set === job.set && p.id !== job.id && !outdated(p) && (p.root || p.id) !== (job.root || job.id) && !EF.drafts.some((d) => d.id === p.id)) : []);
const setAll = (job) => [...setMates(job).map((d) => ({ id: d.id, f: formBy(d.form), at: d.setAt })), ...setSent(job).map((p) => ({ id: p.id, p, at: p.setAt })), { id: job.id, f: EF.form, at: job.setAt, p: job.done && !job.touched, on: true }].sort((a, b) => (a.at || 0) - (b.at || 0));
function setHtml(job) { const l = job.set && !EF.tryit ? setAll(job) : []; if (l.length < 2) return ''; const open = l.filter((q) => !q.p).length; return `<div class="ef-set"><div class="seg" role="group" aria-label="Forms that belong together">${l.map((q) => `<button type="button" data-a="setgo" data-id="${q.id}" class="${q.on ? 'on' : ''}" aria-pressed="${!!q.on}">${q.p ? I.tick || '✓ ' : ''}${html(q.f?.name || q.p.title)}</button>`).join('')}</div><span class="sp"></span>${open > 1 ? `<button type="button" class="b s" data-a="setsave">Save all ${open}</button><button type="button" class="b s" data-a="setprint">Print all ${open}</button>` : ''}</div>`; }
async function shareSet() { const f = EF.form, job = EF.job; for (const d of setMates(job)) { const g = formBy(d.form); syncTo(f, job, g, d); agree(f, job, g, d); await keep('drafts', d); } if (!job.done || job.touched) await keep('drafts', job); }
A.setgo = async (b) => { const id = b.dataset.id; if (id === EF.job.id) return; await shareSet(); await keepNow(); const d = EF.drafts.find((q) => q.id === id), p = EF.past.find((q) => q.id === id); if (d) await openJob(formBy(d.form), clone(d)); else if (p) await openPast(p); };
A.setprint = () => setOut('print'); A.setsave = () => setOut('save');
async function setOut(how) {
  await shareSet(); await keepNow(); const now = EF.job, l = setAll(now).filter((q) => !q.p).map((q) => [q.f, q.on ? now : EF.drafts.find((d) => d.id === q.id)]), word = how === 'print' ? 'Print' : 'Save', keepView = [EF.form, EF.job, EF.engine], bad = [];
  await working('Looking them over…', async () => { try { for (const [f, j] of l) { EF.form = f; EF.job = j; EF.engine = await engineOf(f); issues(f, j).forEach((o) => bad.push({ ...o, f, j })); } } finally { [EF.form, EF.job, EF.engine] = keepView; } return true; }); if (l.length > 1) bad.push(...setDiffers(l));
  if (bad.length) { let to = null; const r = await win(`Before you ${word.toLowerCase()} them`, `<div class="ef-todo">${bad.map((o, i) => `<div><span><b>${html(o.f.name)}</b> ${html(o.t)}</span><button type="button" class="b s" data-w="go${i}">Go to it</button></div>`).join('')}</div>`, { ok: `${word} anyway`, on: (w, b, d, end) => { if (/^go\d/.test(w)) { to = bad[+w.slice(2)]; end(null); } } }); if (to) { if (to.j !== EF.job) await openJob(to.f, clone(to.j)); setTimeout(() => goTo(to), 60); } if (!r) return; }
  for (const q of l) { if (!q[1].done) continue; const o = await revOf(...q); if (!o) return; if (o !== q[1]) { if (q[1] === now) { EF.job = o; drawFill(); } q[1] = o; } }
  await sendJobs(l, how, `${cleanName([jobName(...l[0]).replace(' · ', ' - ') || l[0][0].name, l.map(([f]) => f.name).join(', ')].join(' - ')).slice(0, 110)}`);
}
// several at once, in one go: nothing is kept and no number is used until they are really out
async function sendJobs(list, how, name) {
  const keepView = [EF.view, EF.form, EF.job], all = await working('Making them…', async () => { const out = [], was = EF.engine; try { for (const [i, [f, j]] of list.entries()) { busy(true, `Making ${i + 1} of ${list.length}…`); EF.engine = await engineOf(f); out.push(await makePdf(f, j, { flat: true, copies: copiesOf(f), words: !!f.words && how === 'print' })); } } finally { EF.engine = was; } return joinPdfs(out); }); if (!all) return false;
  if (how === 'print') await sendToPrinter(all, name); else if (await saveBlob(new Blob([all], { type: 'application/pdf' }), name + '.pdf', 'PDF file', 'application/pdf', '.pdf') === false) { note('Nothing was saved, and no numbers were used'); return false; }
  await working('Keeping them…', async () => { const was = EF.engine; try { for (const [f, j] of list) { EF.view = 'batch'; EF.form = f; EF.job = j; EF.engine = await engineOf(f); await finish(how === 'print' ? 'Printed.' : 'Saved.'); } } finally { [EF.view, EF.form, EF.job] = keepView; EF.engine = was; } return true; });
  goHome('forms'); note(`${plural(list.length, 'form')} made and kept in Past forms`); return true;
}
const setOfPast = (p) => (p.set ? EF.past.filter((q) => q.set === p.set && !outdated(q)).sort((a, b) => (a.setAt || 0) - (b.setAt || 0)) : []);
async function printSet(p) { const l = setOfPast(p), b = await working('Preparing for print…', async () => { const out = []; for (const q of l) { const f = await pastDef(q); out.push(await pastPdf(q, { flat: true, copies: f ? copiesOf(f) : [], words: !!f?.words })); } return joinPdfs(out); }); if (b) await sendToPrinter(b, p.name || p.title); }

/* ---------- what was deleted waits here for 30 days ---------- */
const BIN_DAYS = 30, binned = () => (EF.kv.bin || []).filter((b) => Date.now() - b.at < BIN_DAYS * 864e5 && (b.store === 'row' ? listBy(b.list) && !rowBy(listBy(b.list), b.o.id) : !EF[b.store].some((q) => q.id === b.o.id)));
const toBin = (store, o, label, kind, more = {}) => setKv('bin', [{ id: uid(), at: Date.now(), store, label, kind, o: clone(o), ...more }, ...binned()].slice(0, 60));
async function binWin() {
  const l = binned(); let go = null; if (!l.length) return say('Nothing was deleted lately\n\nForms, past forms, lists and entries you delete wait here for 30 days.');
  await win('Recently deleted', `<p class="dim">Kept for ${BIN_DAYS} days.</p><div class="ef-todo">${l.map((b, i) => `<div><span><b>${html(b.label)}</b> <small class="dim">${html(b.kind)}, ${ago(b.at)}</small></span><button type="button" class="b s" data-w="put${i}">Put back</button></div>`).join('')}</div>`, { ok: 'Done', cancel: '', w: 520, on: (w, b, d, end) => { if (/^put\d/.test(w)) { go = l[+w.slice(3)]; end(null); } } });
  if (!go) return; if (go.store === 'row') { const q = listBy(go.list); q.rows.push(go.o); await keep('lists', q); } else { EF[go.store].push(go.o); await keep(go.store, go.o); if (go.store === 'past') EF.past.sort((a, b) => b.when.localeCompare(a.when)); } for (const [store, o] of go.also || []) { const had = EF[store].find((q) => q.id === o.id); if (had) Object.assign(had, o); else EF[store].push(o); await keep(store, had || o); }
  await setKv('bin', (EF.kv.bin || []).filter((b) => b.id !== go.id)); drawHome(true); note(`${go.label} is back`); return binned().length ? binWin() : undefined;
}

/* ---------- how a form was set up before: kept each time its editing is done ---------- */
const setupOf = (f) => { const { thumb, used, last, ...o } = f; return o; };
const histStart = (f) => { EF.setupWas = { id: f.id, t: JSON.stringify(setupOf(f)) }; };
async function histNow(f) { const w = EF.setupWas; if (!f || w?.id !== f.id) return; const now = JSON.stringify(setupOf(f)), l = EF.kv['hist:' + f.id] || []; if (now !== w.t && l[0]?.t !== w.t) await setKv('hist:' + f.id, [{ at: Date.now(), t: w.t }, ...l].slice(0, 12)); w.t = now; }
A.setups = async () => {
  const f = EF.form, l = EF.kv['hist:' + f.id] || [], v = await win('Earlier setups', `<p class="dim">How ${html(f.name)} was set up before each time you edited it. The one you have now is kept here too, so you can come back to it.</p><div class="ef-picks">${l.map((h, i) => { const o = JSON.parse(h.t), d = new Date(h.at); return `<label><input type="radio" name="n" value="${i}" ${i ? '' : 'checked'}>Before ${html(dateIn('mmm d', isoOf(d)))}, ${pad(d.getHours())}:${pad(d.getMinutes())}<small>${plural(o.secs.length, 'section')}, ${plural(o.secs.flatMap((s) => s.f || []).length, 'box', 'boxes')}</small></label>`; }).join('')}</div>`, { ok: 'Go back to it' }); if (!v) return;
  const o = JSON.parse(l[+v.n].t), { thumb, used, last } = f; await histNow(f); for (const k of Object.keys(f)) delete f[k]; Object.assign(f, o, { thumb, used, last }); await keep('forms', f); EF.open = { f: '', s: '', tab: 'box' }; await arrange(f); note('The form is as it was then');
};

/* ---------- the same section once more, here or on another form ---------- */
function copySec(s, same) { const o = clone(s), ks = new Map(); o.id = uid(); for (const x of [...(o.f || []), ...(o.body?.cols || [])]) { const k = uid(); ks.set(x.k, k); x.k = k; x.at = []; delete x.fits; } for (const c of o.body?.cols || []) for (const k of ['of', 'lo', 'hi']) if (ks.has(c[k])) c[k] = ks.get(c[k]); for (const x of o.f || []) { if (x.src === s.id) delete x.src; if (x.of) x.of = ks.get(x.of) || (same ? x.of : ''); if (!x.of) delete x.of; if (x.with) x.with = x.with.map((k) => ks.get(k) || (same ? k : '')).filter(Boolean); if (x.show?.k) { const k = ks.get(x.show.k) || (same ? x.show.k : ''); if (k) x.show.k = k; else delete x.show; } if (!same) { delete x.over; delete x.off; } } if (!same && o.show?.k) delete o.show; if (o.first) o.first = o.first.map((k) => ks.get(k)).filter(Boolean); return o; }
A.copysec = (b) => { const s = secBy(EF.form, b.dataset.id), others = EF.forms.filter((g) => g !== EF.form); menu(b, [{ t: 'On this form, under this one', ico: I.copy, go: () => { arr('', (f) => { const o = copySec(s, true); o.t = `${s.t || 'Section'} 2`; f.secs.splice(f.secs.indexOf(secBy(f, s.id)) + 1, 0, o); EF.open.s = ''; }); note('Copied. Link its boxes to their places on the form', false, () => undoArr()); } }, others.length && { h: 'On another form' }, ...others.slice(0, 12).map((g) => ({ t: g.name, ico: I.form, go: async () => { const o = copySec(s, false); g.secs.push(o); await keep('forms', g); note(`${s.t || 'The section'} is on ${g.name} too. Link its boxes there`, false, async () => { g.secs = g.secs.filter((q) => q !== o); await keep('forms', g); }); } }))].filter(Boolean)); };

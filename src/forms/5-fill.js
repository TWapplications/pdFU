/* ---------- filling in a form ---------- */
const lastOf = (f) => (EF.kv['last:' + f.id] ||= {}), nums = () => (EF.kv.nums ||= {}), serie = (f, x) => x.series || `${f.id}:${x.k}`;
const nextText = (f, x) => {                       // an unfinished form holds on to its number
  const key = serie(f, x), n = nums()[key]; if (!n) return ''; const say = (i) => `${n.pre || ''}${String(i).padStart(n.digits || 0, '0')}${n.post || ''}`, held = new Set(EF.drafts.filter((d) => d !== EF.job && d.id !== EF.job?.id).flatMap((d) => { const g = formBy(d.form); return g ? fieldsOf(g).filter((q) => q.type === 'next' && serie(g, q) === key).map((q) => d.vals[q.k]) : []; }));
  let i = n.next; while (held.has(say(i))) i++; return say(i);
};
// the last value entered: from the newest one of this form that was printed or saved, whatever kind the box was then
function lastVal(f, x) {
  const v = EF.past.find((q) => q.fid === f.id && q.id !== EF.job?.id)?.vals?.[x.k] ?? lastOf(f)[x.k]; if (v === undefined || v === null || (typeof v === 'object' && !Array.isArray(v))) return x.def;
  return x.type === 'tick' ? !!v : typeof v === 'boolean' ? x.def : x.multi ? [].concat(v) : Array.isArray(v) ? v.filter(Boolean).join(', ') : v;
}
function startValue(f, x) {
  const v = x.auto === 'today' ? isoDay() : x.auto === 'plus' ? isoDay(+x.plus || 0, !!x.work) : x.auto === 'now' ? nowTime() : x.auto === 'text' ? x.def : x.auto === 'last' ? lastVal(f, x) : undefined;
  return x.type === 'next' ? nextText(f, x) : x.type === 'sign' ? (x.auto === 'sign' ? signFor(x, sigById(S.sigs.fav) || mySig()) : '') : v === undefined ? (x.type === 'tick' ? false : x.multi ? [''] : '') : clone(v);
}
function newJob(f, { row = '', vals = null } = {}) {
  const job = { id: uid(), form: f.id, vals: {}, picks: {}, items: {}, to: {}, began: Date.now(), changed: 0 };
  for (const x of fieldsOf(f)) if (!['calc', 'made', 'fixed', 'page'].includes(x.type)) job.vals[x.k] = startValue(f, x);
  for (const s of f.secs) if (s.list) { const l = listBy(s.list), r = s === mainSec(f) && row ? rowBy(l, row) : s.start === 'last' ? rowBy(l, lastOf(f)['#' + s.id]) : rowBy(l, s.start); if (r) fillFrom(f, job, s, r); }
  for (const s of bodies(f)) { const sets = [].concat(s.body.begin || []).map(setBy).filter(Boolean); job.items[s.id] = []; sets.forEach((t) => addSet(job, s, t)); if (!job.items[s.id].length && s.body.kind === 'table') job.items[s.id].push({ id: uid(), v: {} }); }
  return Object.assign(job, vals || {});
}
function fillFrom(f, job, s, row) {               // a customer picked: everything that comes from it
  const l = listBy(s.list), apart = apartOf(f, s); job.picks[s.id] = row?.id || '';
  for (const x of fieldsOf(f)) if (x.tpl && (x.src || secOf(f, x.k).id) === s.id && (tags(x.tpl).length || row)) { const v = row ? made(l, row, x.tpl, apart) : ''; if (x.type === 'tick') job.vals[x.k] = /^(y|yes|x|true|1)$/i.test(v); else job.vals[x.k] = x.multi ? v.split(/\s*;\s*|\n/).filter(Boolean).concat('').slice(0, 20) : x.type === 'date' ? isoFrom(v) || v : v; }
  if (s === mainSec(f) && row) for (const x of fieldsOf(f)) if (x.own) { const o = row.own?.[f.id]?.[x.k] ?? row.own?.[`:${low(x.label)}`]; if (o !== undefined && o !== '') { job.vals[x.k] = clone(o); const q = secOf(f, x.k), nm = q !== s && nameField(q); if (nm === x) { const r = rowSaid(q, o); if (r) fillFrom(f, job, q, r); } } }
}
const rowVals = (s, r) => { const o = {}; for (const k of Object.keys(r).sort((a, b) => (canon(b) === 'package') - (canon(a) === 'package'))) { const c = colFor(s, k)?.k; if (c && r[k] !== '') o[c] = o[c] ? `${o[c]}, ${r[k]}` : r[k]; } return o; };
function addSet(job, s, t, at = -1) {
  const l = jobItems(job, s), add = s.body.kind === 'table' ? (t.rows || [{}]).map((r) => ({ id: uid(), v: rowVals(s, r) })) : [{ id: uid(), set: t.id, v: clone(t.start || {}) }];
  if (s.body.kind === 'table' && l.length === 1 && !Object.values(l[0].v).some((v) => String(v ?? '').trim())) l.length = 0; l.splice(at < 0 ? l.length : at, 0, ...add); return add[0];
}
async function startForm(f, o = {}) { if (!f) return; await openJob(f, newJob(f, o)); }
async function startAs(s) { if (!s) return; const f = formBy(s.form); s.used = (s.used || 0) + 1; keep('starts', s); const j = newJob(f); for (const [k, v] of Object.entries(s.vals)) if (fieldBy(f, k)) j.vals[k] = clone(v); Object.assign(j.picks, s.picks); for (const b of bodies(f)) if (s.items?.[b.id]?.length) j.items[b.id] = clone(s.items[b.id]).map((i) => ({ ...i, id: uid() })); for (const q of f.secs) if (q.list && j.picks[q.id]) { const r = rowBy(listBy(q.list), j.picks[q.id]); if (r) fillFrom(f, j, q, r); } for (const [k, v] of Object.entries(s.vals)) if (fieldBy(f, k) && !fieldBy(f, k).tpl) j.vals[k] = clone(v); await openJob(f, j, { name: s.name }); }
async function openJob(f, job, o = {}) {
  if (!f) return; await keepNow(); EF.form = f; EF.job = job; EF.view = 'fill'; EF.undo = []; EF.redo = []; EF.fold = {}; EF.held = new Set(); EF.tidied = new Set(); EF.soft = {}; EF.fitK = ''; EF.from = o.from || null; EF.sheets = null; EF.el.classList.remove('see'); EF.engine = null; noNote();
  f.secs.forEach((s) => { EF.fold[s.id] = !!s.shut && !job.done && !(s.start === 'last' && listBy(s.list) && nameField(s) && !filled(f, job, nameField(s))); }); if (rowBy(listBy(mainSec(f)?.list), job.picks[mainSec(f)?.id])) foldDone(f, job); drawFill(); focusFirst();
  try { const E = await engineOf(f); if (EF.form !== f) return; EF.engine = E; if (tallCols(f, E)) { keep('forms', f); if (!pop.on) drawFill(); } drawPaper(); refresh(); } catch (e) { console.error(e); $e('.ef-right').innerHTML = `<p class="ef-warn">${html(e.message || 'The PDF could not be shown')}</p>`; }
}
// the columns whose boxes on the form hold several lines
const tallCols = (f, E) => { let n = 0; for (const s of bodies(f)) if (s.body.kind === 'table') for (const c of s.body.cols) { const v = !!(c.at?.[0] && E.box(spotName(c.at[0]))?.area); if (v !== !!c.area) { c.area = v; n++; } } return n; };
// where the typing goes on once the customer is there: what has to be filled in, then the lines
const nextGap = (f, job) => fieldsOf(f).filter((q) => q.req && showing(f, job, q) && !filled(f, job, q)).map((q) => $e(`.ef-left [data-f="${q.k}"]:not([type=checkbox])`)).find(Boolean) || bodies(f).filter((b) => !EF.fold[b.id]).map((b) => $$e(`.ef-left [data-sec="${b.id}"] [data-it]:not([type=checkbox])`).find((i) => !i.value)).find(Boolean);
function focusFirst() { const f = EF.form, job = EF.job, m = mainSec(f), x = m && nameField(m); { if (EF.view !== 'fill' || innerWidth < 700) return; const t = (x && (!textOf(f, job, x) ? $e(`[data-f="${x.k}"]`) : nextGap(f, job))) || $$e('.ef-left input:not([type=checkbox], [type=date], [type=time]), .ef-left textarea').find((i) => !i.value && i.offsetParent) || $e('.ef-left input'); t?.focus({ preventScroll: true }); if (t && x && textOf(f, job, x)) t.scrollIntoView({ block: 'center' }); } }      // at once: typing may start the moment the form is there
async function leaveJob() { /* an unfinished one is kept by itself */ }
const partyName = (f, job) => { const m = mainSec(f), x = m && nameField(m); return x ? textOf(f, job, x) : ''; };
const fillName = (f, job) => cleanName(f.file ? tidy(f.file.replace(/\{([^{}]+)\}/g, (m, n) => (low(n) === 'form' ? f.name : low(n) === 'today' ? isoDay() : low(n) === 'customer' ? partyName(f, job) : low(n) === 'number' && !labelled(f, 'number') ? numberOf(f, job) : labelled(f, n.trim()) ? textOf(f, job, labelled(f, n.trim())) : ''))) || f.name : `${f.name} ${jobName(f, job).replace(' · ', ' - ')}`);

/* the page */
function drawFill() {
  const f = EF.form, job = EF.job, act = document.activeElement, was = act?.closest?.('.ef-left') && { q: where(act), a: act.selectionStart, b: act.selectionEnd };
  softFold(f, job); top(head(EF.tryit ? `Trying out: ${f.name}` : f.name, `<span data-who>${html(whoLine(f, job))}</span>`, `<span class="seg" id="ef-nar">${[['', 'Clean page'], ['1', 'Real form']].map(([k, t]) => `<button type="button" data-a="see" data-k="${k}" class="${EF.el.classList.contains('see') === !!k ? 'on' : ''}">${t}</button>`).join('')}</span>
    ${EF.tryit ? '<button type="button" class="b go" data-a="arrback">Back to editing</button>' : `<button type="button" class="i" data-a="undo" title="Undo (Ctrl+Z)" aria-label="Undo" ${EF.undo.length ? '' : 'disabled'}>${I.undo}</button>${locked() ? '' : `<button type="button" class="b" data-a="editform" title="Move, rename, add or take away the boxes of this form">${I.pen}<span class="wd">Edit form</span></button>`}<button type="button" class="b" data-a="copy" title="${canCopyFile() ? 'Copy the PDF, to paste into an email or a folder' : 'Copy a picture of the form'}">${I.copy}<span class="wd">Copy</span></button><button type="button" class="b" data-a="saveas" title="Save as a PDF (Ctrl+S)">${I.save}<span class="wd">Save as</span></button><button type="button" class="b go" data-a="print" title="Print (Ctrl+P)">${I.print}Print</button><button type="button" class="i" data-a="fillmenu" title="More" aria-label="More">${I.more}</button>`}`));
  const left = f.secs.filter((s) => !homeOf(f, job, s)).map((s) => secHtml(f, job, s)).join(''), L0 = $e('.ef-left'), bar = job.done ? `<div class="ef-done"><span><b>${html(job.done.how)}</b> Kept in Past forms.</span><span class="bs"><button type="button" class="b s" data-a="undone" title="It goes back to Not finished, and the number is free again">Not finished after all</button><button type="button" class="b s go" data-a="next">Start the next one</button></span></div>` : '';
  if (L0) L0.innerHTML = bar + left; else { main(`<div class="ef-work"><div class="ef-left">${bar}${left}</div><div class="ef-right"><p class="dim">Opening the form…</p></div></div>`); }
  signShow(); if (was) { const t = was.q && $e(was.q); if (t) { t.focus({ preventScroll: true }); try { t.setSelectionRange(was.a, was.b); } catch (e) { /* not a text box */ } } }
  EF.shown = shownKey(f, job);
}
const where = (t) => (t.dataset.f ? `[data-f="${t.dataset.f}"]${t.dataset.i ? `[data-i="${t.dataset.i}"]` : ''}${t.type === 'checkbox' ? '[type=checkbox]' : ':not([type=checkbox])'}` : t.dataset.it ? `[data-it="${t.dataset.it}"][data-c="${t.dataset.c}"]` : '');
const whoLine = (f, job) => jobName(f, job) || (f.co || 'Saves itself as you go'), shownKey = (f, job) => f.secs.map((s) => +ruleSays(f, job, s.show)).join('') + fieldsOf(f).map((x) => +ruleOk(f, job, x.show)).join('');
A.see = (b) => { EF.el.classList.toggle('see', !!b.dataset.k); $$e('#ef-nar button').forEach((x) => x.classList.toggle('on', x === b)); drawSoon(0); };
const missing = (f, job, s) => (s.f || []).filter((x) => x.req && showing(f, job, x) && !filled(f, job, x));
const filled = (f, job, x) => (x.type === 'tick' ? job.vals[x.k] === true : !!textOf(f, job, x));
const sumUp = (f, job, s) => { const t = s.body ? [bodyCount(s, job)] : [], n = nameField(s); return [...t, ...(n ? [n, ...s.f.filter((x) => x !== n && /\{city\}/i.test(x.tpl || ''))] : s.f.slice(0, 5)).map((x) => textOf(f, job, x).split('\n')[0])].filter(Boolean).join(', '); };
const bodyCount = (s, job) => { const n = s.body.kind === 'table' ? filledRows(s, job).length : jobItems(job, s).length; return n ? plural(n, 'line') : ''; };
function secHtml(f, job, s) {
  if (!ruleOk(f, job, s.show)) return ''; const shut = EF.fold[s.id], l = listBy(s.list), mis = [s, ...inside(f, job, s)].reduce((n, q) => n + missing(f, job, q).length, 0), same = !shut && sameChoices(s), pick = l && !nameField(s);
  return `<section class="ef-sec ${shut ? 'shut' : ''}" data-sec="${s.id}"><div class="ef-sh"><button type="button" class="fold" data-a="fold" data-id="${s.id}" aria-expanded="${!shut}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg><h2>${html(s.t || 'Details')}</h2><span data-sum="${s.id}">${shut ? html(sumUp(f, job, s)) : ''}</span>${shut && mis ? `<span class="mis">${mis} to fill in</span>` : ''}${shut && !mis && EF.tidied?.has(s.id) && blanks(f, job, s).length ? `<span class="gap">No ${html(blanks(f, job, s).map((x) => x.label.toLowerCase()).join(', '))}</span>` : ''}</button>${same ? `<button type="button" class="b s" data-a="allsame" data-id="${s.id}">All ${html(same)}</button>` : ''}${pick ? `<button type="button" class="b s" data-a="pickrow" data-id="${s.id}">${html(rowName(l, rowBy(l, job.picks[s.id])) || `Choose from ${l.name}`)}${I.down}</button>` : ''}</div>
    ${shut ? '' : `${s.body ? bodyHtml(f, job, s) : ''}${s.f?.some((x) => !(s.body && x.type === 'calc')) ? `<div class="ef-flds"${s.body ? ' style="margin-top:12px"' : ''}>${s.f.filter((x) => !(s.body && x.type === 'calc')).map((x) => (ruleOk(f, job, x.show) ? fieldHtml(f, job, s, x) + inside(f, job, s).filter((q) => homeOf(f, job, q) === x).map((q) => secHtml(f, job, q)).join('') : '')).join('')}</div>` : ''}<div class="ef-say" data-say="${s.id}">${sayHtml(f, job, s)}</div>`}</section>`;
}
const sameChoices = (s) => { const c = (s.f || []).filter((x) => x.type === 'choice' && !x.list && x.opts?.length > 1), o = c[0]?.opts[0]; return c.length >= 3 && c.every((x) => x.opts[0] === o) ? o : ''; };
A.allsame = (b) => { const s = secBy(EF.form, b.dataset.id), o = sameChoices(s); mark('all'); s.f.forEach((x) => { if (x.type === 'choice' && x.opts?.[0] === o && !textOf(EF.form, EF.job, x)) EF.job.vals[x.k] = o; }); changedJob(); drawFill(); };
const arrowDn = `<button type="button" class="i dn" data-a="drop" tabindex="-1" aria-label="Show the list" title="Show the list">${I.down}</button>`, picker = (h, on) => (on ? `<span class="pk">${h}${arrowDn}</span>` : h);
function fieldHtml(f, job, s, x) {
  const v = job.vals[x.k], id = `data-f="${x.k}"`, l = listBy(s.list), own = nameField(s) === x, src = x.src || s.id, r = x.tpl && rowBy(listBy(secBy(f, src)?.list), job.picks[src]), blank = r && !own && !job.done && !filled(f, job, x) && !['tick', 'calc', 'sign'].includes(x.type);
  const need = blank || (x.req && !filled(f, job, x)), ph = blank ? 'Not in the list yet' : x.hint || (x.side ? x.label : x.type === 'choice' ? 'Choose' : x.combo && !own ? 'Choose or type' : ''), can = x.type === 'choice' || x.combo || own || choices(x).length; let body = '', extra = '', cls = '';
  const dn = can ? arrowDn : '';
  if (x.type === 'sign') return signHtml(f, job, x, need);
  if (x.type === 'calc' || x.type === 'made') body = `<div class="out" data-out="${x.k}">${html(textOf(f, job, x)) || '&nbsp;'}</div>`; else if (x.type === 'fixed') body = `<div class="out">${html(x.text)}</div>`; else if (x.type === 'page') body = '<div class="out">Page number</div>';
  else if (x.type === 'tick') return `<div class="f tick w${x.w || 3} ${need ? 'need' : ''} ${x.req ? 'must' : ''}" data-x="${x.k}"><label class="ck tk"><input type="checkbox" ${id} ${v ? 'checked' : ''}><span>${html(x.label)}</span></label></div>`;
  else if (x.type === 'date') { extra = `<label class="ck" title="Today's date. In the box: T for today, + and − for a day later or earlier"><input type="checkbox" data-today="${x.k}" ${v === isoDay() ? 'checked' : ''}>Today</label>`; body = `<input type="date" ${id} value="${html(v)}">`; if (v && !/^\d{4}-/.test(v)) body = `<input type="text" ${id} value="${html(v)}">`; }
  else if (x.type === 'time') { extra = `<label class="ck"><input type="checkbox" data-now="${x.k}">Now</label>`; body = `<input type="time" ${id} value="${html(v)}">`; }
  else if (x.type === 'choice' && x.look !== 'drop' && !x.list) { const o = choices(x); body = `<span class="seg fill wrap" role="group" aria-label="${html(x.label)}">${o.map((t) => `<button type="button" data-a="choose" data-k="${x.k}" data-v="${html(t)}" class="${low(v) === low(t) ? 'on' : ''}" aria-pressed="${low(v) === low(t)}">${html(t)}</button>`).join('')}</span>`; }
  else if (x.type === 'area') body = `<textarea ${id} rows="${x.rows || 2}" placeholder="${html(ph)}">${html(v)}</textarea>`;
  else if (x.multi) { const list = Array.isArray(v) && v.length ? v : [v || '']; cls = 'stack'; body = list.map((t, i) => `<div>${picker(`<input type="text" ${id} data-i="${i}" value="${html(t)}" placeholder="${html(i ? '' : ph)}" autocomplete="off">`, can)}${i === list.length - 1 ? `<button type="button" class="b s" style="height:36px" data-a="onemore" data-k="${x.k}" title="Add another (Enter)">${I.plus}</button>` : `<button type="button" class="i x" style="height:36px" data-a="oneless" data-k="${x.k}" data-i="${i}" aria-label="Remove">${I.x}</button>`}</div>`).join(''); }
  else body = `<input type="text" ${id} value="${html(v)}" placeholder="${html(own && !v ? `Choose or type ${/^[aeiou]/i.test(l.cols[0][1]) ? 'an' : 'a'} ${l.cols[0][1].toLowerCase()}` : ph)}" autocomplete="off" spellcheck="${x.type === 'text' && !own}" ${x.type === 'number' ? 'inputmode="decimal"' : ''} ${can ? 'role="combobox" aria-expanded="false"' : ''}>${dn}`;
  const over = x.over?.to && fieldBy(f, x.over.to), hints = `${x.type === 'next' && !nums()[serie(f, x)] && !v ? '<span class="hint">Type the first number; pdFU counts on from there</span>' : ''}${over ? `<label class="ck hint"><input type="checkbox" data-over="${x.k}" ${job.to?.[x.k] ? 'checked' : ''}>Put in ${html(over.label.toLowerCase())}</label>` : ''}<span class="hint w" data-hint="${x.k}"></span>`;
  return `<div class="f w${x.w || 3} ${x.side ? 'side' : ''} ${own ? 'name' : ''} ${need ? 'need' : ''} ${x.req ? 'must' : ''}" data-x="${x.k}"><div class="lb"><span title="${html(x.label)}">${html(x.label)}</span>${extra}</div><div class="in ${cls}">${body}</div>${hints}</div>`;
}
function sayHtml(f, job, s) {                     // one line, only when there is something to do: save a new company, or take a change along
  const l = listBy(s.list), n = l && nameField(s), r = l && rowBy(l, job.picks[s.id]), name = n ? textOf(f, job, n) : ''; const out = [];
  if (n && name && !r) { if (!job.done) out.push(job.notnew?.[s.id] ? `<span>Only on this form, not added to ${html(l.name)}.</span><button type="button" class="lk" data-a="notnew" data-id="${s.id}">Add it after all</button>` : `<span>New: added to ${html(l.name)} when you print or save.</span><button type="button" class="lk" data-a="notnew" data-id="${s.id}">Don't add</button>`); }
  else if (r) { const c = diffs(f, job, s, r); if (c.length) out.push(`<span>${html(c.map((d) => d.c).join(', '))} changed on this form only.</span><button type="button" class="lk" data-a="savediff" data-id="${s.id}">Update ${html(rowName(l, r))} too</button>${c.some((d) => d.was) ? `<button type="button" class="lk" data-a="undiff" data-id="${s.id}">Put back</button>` : ''}`); }
  const m = mainSec(f), mr = m && rowBy(listBy(m.list), job.picks[m.id]); if (mr) for (const x of s.f || []) if (x.own && filled(f, job, x)) { const o = mr.own?.[f.id]?.[x.k]; if (o === undefined && x.type === 'area') out.push(`<button type="button" class="lk" data-a="ownnow" data-k="${x.k}">Always start with this for ${html(rowName(listBy(m.list), mr))}</button>`); else if (o !== undefined && JSON.stringify(o) !== JSON.stringify(job.vals[x.k])) out.push(`<span>${html(rowName(listBy(m.list), mr))} usually has ${html(x.label.toLowerCase())}: ${html(Array.isArray(o) ? o.filter(Boolean).join(', ') : o === true ? 'yes' : o || 'nothing')}.</span><button type="button" class="lk" data-a="ownnow" data-k="${x.k}">Use this from now on</button>`); }
  return out.join('');
}
function diffs(f, job, s, r) { const l = listBy(s.list), out = [], apart = apartOf(f, s), one = oneLine(l, r, apart), keepsOne = one && (!AD_PARTS.every((k) => kindCol(l, k)) || (abroad(one) && !kindCol(l, 'country'))); for (const x of fieldsOf(f)) if (x.tpl && tags(x.tpl).length && (x.src || secOf(f, x.k).id) === s.id && nameField(s) !== x && ['text', 'area', 'choice', 'number', undefined].includes(x.type) && !x.multi) { const now = String(job.vals[x.k] ?? '').trim(), was = made(l, r, x.tpl, apart); if (now && cased(x, now) !== cased(x, was)) for (const [c, v] of Object.entries(unmade(x.tpl, now))) { const col = colBy(l, c), k = kindOf(c), old = one && (k === 'address' || AD_PARTS.includes(k)) ? one[k] : r[col?.[0]] || ''; if (col && old !== v && !(keepsOne && one[k] !== undefined)) out.push({ c, v, col, was: old, x }); } } return out; }
A.savediff = async (b) => { const s = secBy(EF.form, b.dataset.id), l = listBy(s.list), r = rowBy(l, EF.job.picks[s.id]), d = diffs(EF.form, EF.job, s, r), old = clone(r), one = oneLine(l, r, apartOf(EF.form, s)); if (one) for (const k in one) if (kindCol(l, k)) r[kindCol(l, k)[0]] = one[k]; d.forEach((q) => { r[q.col[0]] = q.v; }); await keep('lists', l); note(`${rowName(l, r)} updated`, false, async () => { Object.assign(r, Object.fromEntries(l.cols.map(([k]) => [k, old[k] ?? '']))); await keep('lists', l); drawFill(); }); drawFill(); };
A.undiff = (b) => { const s = secBy(EF.form, b.dataset.id); mark('undiff'); fillFromKeep(s); changedJob(); drawFill(); };
function fillFromKeep(s) { const f = EF.form, r = rowBy(listBy(s.list), EF.job.picks[s.id]); diffs(f, EF.job, s, r).forEach((d) => { EF.job.vals[d.x.k] = made(listBy(s.list), r, d.x.tpl, apartOf(f, s)); }); }
A.ownnow = async (b) => { const f = EF.form, m = mainSec(f), l = listBy(m.list), r = rowBy(l, EF.job.picks[m.id]); ((r.own ||= {})[f.id] ||= {})[b.dataset.k] = clone(EF.job.vals[b.dataset.k]); await keep('lists', l); drawFill(); note(`Remembered for ${rowName(l, r)}`); };
A.fold = (b) => { const id = b.dataset.id; if (EF.fold[id]) openSec(id); else { EF.fold[id] = true; EF.tidied.delete(id); } drawFill(); };
A.pickrow = (b) => { const s = secBy(EF.form, b.dataset.id), l = listBy(s.list); menu(b, rowChoices(s).concat(usable(s, l).length ? [] : [{ t: `${l.name} is empty: add to it under Lists`, go: () => goHome('lists') }])); };
function pickRow(s, r) {
  mark('pick'); const f = EF.form, job = EF.job; fillFrom(f, job, s, r); EF.held.delete(s.id); foldDone(f, job); changedJob(); drawFill();
  setTimeout(() => { const go = s === mainSec(f) && nextGap(f, job); if (go) { go.focus({ preventScroll: true }); go.closest('.ef-sec').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } else afterSec(s, !EF.fold[s.id]); }, 0);
}

/* goods, hours, parts: lines */
function bodyHtml(f, job, s) {
  const l = jobItems(job, s), room = bodyRoom(s, EF.engine), T = s.body.kind === 'table', used = T ? filledRows(s, job).length : bodyLines(s, job).length, sets = setsFor(s), last = lastLines(f, job, s); let h = '';
  if (T) {
    const cs = s.body.cols, wide = cs.map((c) => (c.type === 'tick' ? '44px' : `minmax(${c.type === 'number' || c.w < 60 ? 58 : 78}px, ${Math.max(40, Math.min(c.w || 90, 320))}fr)`)).join(' ');
    h = `<div class="ef-hscroll"><div class="ef-rows" style="grid-template-columns:36px ${wide} 58px"><span></span>${cs.map((c) => `<span class="h" title="${html(c.label)}">${html(c.label)}</span>`).join('')}<span></span>${l.map((it, n) => `<span class="n" data-grip="${it.id}" title="Drag to move it">${I.grip}${n + 1}</span>${cs.map((c) => cellHtml(s, it, c)).join('')}<span class="t"><button type="button" class="i sm" data-a="duprow" data-id="${s.id}" data-row="${it.id}" title="Another like this (Ctrl+Enter)" aria-label="Another like this" tabindex="-1">${I.copy}</button><button type="button" class="i sm x" data-a="delrow" data-id="${s.id}" data-row="${it.id}" title="Remove the line" aria-label="Remove the line" tabindex="-1">${I.x}</button></span>`).join('')}</div></div>`;
  } else h = l.map((it, n) => { const t = setBy(it.set); return `<div class="ef-it"><div class="ih"><span class="n" data-grip="${it.id}" title="Drag to move it">${I.grip}${n + 1}</span><b>${html(t?.name || 'Line')}</b><button type="button" class="i sm" data-a="duprow" data-id="${s.id}" data-row="${it.id}" title="Another like this (Ctrl+Enter)" aria-label="Another like this" tabindex="-1">${I.copy}</button><button type="button" class="i sm x" data-a="delrow" data-id="${s.id}" data-row="${it.id}" title="Remove" aria-label="Remove" tabindex="-1">${I.x}</button></div><div class="ib">${[...new Set(tags(t?.text || '{Text}'))].map((w) => `<label class="f"><span class="lb"><span>${html(w)}</span></span><input type="text" data-sec="${s.id}" data-it="${it.id}" data-c="${html(w)}" value="${html(it.v[w])}" autocomplete="off"></label>`).join('')}</div></div>`; }).join('') || '<p class="dim">Nothing here yet. Add a line below.</p>';
  const calcs = (s.f || []).filter((x) => x.type === 'calc' && ruleOk(f, job, x.show));
  return `${h}<div class="ef-add">${T || !sets.length ? `<button type="button" class="b s" data-a="addrow" data-id="${s.id}" ${fullNow(s, job) ? 'disabled' : ''} title="One more line (Enter in the last box)">${I.plus}Line</button>` : ''}${sets.slice(0, 7).map((t) => `<button type="button" class="b s" data-a="addset" data-id="${s.id}" data-set="${t.id}" ${fullNow(s, job, t) ? 'disabled' : ''}>${I.plus}${html(t.name)}</button>`).join('')}${last ? `<button type="button" class="lk" data-a="lastlines" data-id="${s.id}" title="The lines of ${html(dateIn('mmm d', last.when.slice(0, 10)))}">Same as last time${last.who ? ` for ${html(last.who)}` : ''}</button>` : ''}</div>
    ${used > room ? `<p class="ef-warn">${used} lines, and the form has room for ${room}: it goes on onto ${Math.ceil(used / room) === 2 ? 'a second sheet' : `${Math.ceil(used / room)} sheets`}${calcs.length ? ', with the totals on the last one' : ''}.</p>` : ''}${calcs.length || (T && used > room - 3) || s.body.full === 'stop' ? `<div class="ef-foot">${calcs.map((x) => `<span class="tot" data-x="${x.k}">${html(x.label)} <b data-out="${x.k}">${html(textOf(f, job, x)) || '0'}</b></span>`).join('')}${used && used <= room ? `<span class="dim">${used} of ${room} lines</span>` : ''}</div>` : ''}`;
}
function cellHtml(s, it, c) {
  const at = `data-sec="${s.id}" data-it="${it.id}" data-c="${c.k}" aria-label="${html(c.label)}"`; if (c.sum) return `<span class="out" data-cell="${it.id}:${c.k}">${html(boxText(s, it, c))}</span>`;
  return c.type === 'tick' ? `<span class="tickc"><input type="checkbox" ${at} ${it.v[c.k] ? 'checked' : ''}></span>` : picker(c.area && c.type !== 'number' && c.type !== 'choice' ? `<textarea rows="1" ${at}>${html(it.v[c.k])}</textarea>` : `<input type="text" ${at} value="${html(it.v[c.k])}" autocomplete="off" ${c.type === 'number' ? 'inputmode="decimal" style="text-align:right"' : ''}>`, c.type === 'choice' || c.combo || c.list || c.opts?.length);
}
function lastLines(f, job, s) {                   // what went to this customer last time
  if (s.body.kind === 'table' ? filledRows(s, job).length : jobItems(job, s).length) return null; const m = mainSec(f), r = m && job.picks[m.id], p = EF.past.find((q) => q.fid === f.id && q.id !== job.id && (q.items?.[s.id] || []).some((i) => Object.values(i.v || {}).some((v) => v !== '' && v !== false)) && (!r || q.picks?.[m.id] === r));
  return p && { ...p, who: r ? rowName(listBy(m.list), rowBy(listBy(m.list), r)) : '' };
}
A.lastlines = (b) => { const s = secBy(EF.form, b.dataset.id), p = lastLines(EF.form, EF.job, s); mark('last'); EF.job.items[s.id] = clone(p.items[s.id]).map((i) => ({ ...i, id: uid() })); changedJob(); drawFill(); };
const focusRow = (it, empty = true) => { const all = $$e(`[data-it="${it?.id}"]:not([type=checkbox])`); (all.find((i) => empty && !i.value) || all[0])?.focus(); };
A.addrow = (b) => { const s = secBy(EF.form, b.dataset.id); if (fullNow(s, EF.job)) return sayFull(s); mark('row'); const it = { id: uid(), v: {} }; jobItems(EF.job, s).push(it); changedJob(); drawFill(); focusRow(it); };
A.addset = (b) => { const s = secBy(EF.form, b.dataset.id); if (fullNow(s, EF.job, setBy(b.dataset.set))) return sayFull(s); mark('row'); const it = addSet(EF.job, s, setBy(b.dataset.set)); changedJob(); drawFill(); focusRow(it); };
A.duprow = (b) => dupRow(secBy(EF.form, b.dataset.id), b.dataset.row);
function dupRow(s, id) { const l = jobItems(EF.job, s), i = l.findIndex((q) => q.id === id); if (i < 0) return; if (fullNow(s, EF.job)) return sayFull(s); mark('row'); const it = { ...clone(l[i]), id: uid() }; l.splice(i + 1, 0, it); changedJob(); drawFill(); focusRow(it); }
A.delrow = (b) => { const s = secBy(EF.form, b.dataset.id), l = jobItems(EF.job, s), i = l.findIndex((q) => q.id === b.dataset.row), blank = !Object.values(l[i].v).some((v) => String(v ?? '').trim()); mark('row'); l.splice(i, 1); if (!l.length && s.body.kind === 'table') l.push({ id: uid(), v: {} }); changedJob(); drawFill(); if (!blank) note('Line removed', false, () => undoFill()); };

/* typing */
const fieldOf = (t) => t.dataset.f && fieldBy(EF.form, t.dataset.f);
function mark(what) { const now = Date.now(), m = EF.mark; if (m && m.what === what && now - m.at < 1500 && EF.undo.length) { m.at = now; return; } EF.mark = { what, at: now }; EF.undo.push(JSON.stringify(EF.job)); if (EF.undo.length > 120) EF.undo.shift(); EF.redo = []; }
function undoFill(redo = false) { const a = redo ? EF.redo : EF.undo, b = redo ? EF.undo : EF.redo; if (!a.length) return; b.push(JSON.stringify(EF.job)); EF.job = JSON.parse(a.pop()); EF.mark = null; unfoldOpen(EF.form, EF.job); changedJob(true); drawFill(); }
A.undo = () => undoFill();
function changedJob(quiet = false) {
  const job = EF.job; job.changed = Date.now(); if (EF.tryit) return refresh(); if (job.done && !quiet) job.touched = true; EF.drafts = [job, ...EF.drafts.filter((d) => d.id !== job.id)]; if (!job.done || job.touched) keepSoon('drafts', job); refresh();
}
function refresh() {                              // everything that follows from what was typed, without drawing the page again
  const f = EF.form, job = EF.job; if (EF.view !== 'fill') return; if (EF.shown !== undefined && EF.shown !== shownKey(f, job) && $e('.ef-left')) { const had = new Set($$e('.ef-left [data-x]').map((n) => n.dataset.x)); drawFill(); $$e('.ef-left [data-x]').forEach((n) => { if (!had.has(n.dataset.x)) n.classList.add('new'); }); }
  $$e('[data-out]').forEach((n) => { const x = fieldBy(f, n.dataset.out), t = x ? textOf(f, job, x) : ''; if (n.textContent !== t) n.textContent = t || (n.tagName === 'B' ? '0' : '\u00a0'); });
  $$e('[data-cell]').forEach((n) => { const [id, k] = n.dataset.cell.split(':'); for (const s of bodies(f)) { const it = jobItems(job, s).find((q) => q.id === id); if (it) n.textContent = boxText(s, it, s.body.cols.find((c) => c.k === k)); } });
  $$e('.ef-left [data-x]').forEach((n) => { const x = fieldBy(f, n.dataset.x), i = n.querySelector('input, textarea'); if (!x || n.classList.contains('tot')) return; n.classList.toggle('need', !filled(f, job, x) && (!!x.req || i?.placeholder === 'Not in the list yet')); });
  $$e('[data-say]').forEach((n) => { const h = sayHtml(f, job, secBy(f, n.dataset.say)); if (n.dataset.h !== h) { n.dataset.h = h; n.innerHTML = h; } });
  const w = $e('[data-who]'); if (w) w.textContent = whoLine(f, job); const u = $e('[data-a=undo]'); if (u) u.disabled = !EF.undo.length; drawSoon();
}
function fillInput(t) {
  const f = EF.form, job = EF.job;
  if (t.dataset.it) { const s = secBy(f, t.dataset.sec), it = jobItems(job, s).find((q) => q.id === t.dataset.it); mark(t.dataset.it + t.dataset.c); it.v[t.dataset.c] = t.type === 'checkbox' ? t.checked : t.value; changedJob(); if (t.type !== 'checkbox') suggest(t); return; }
  const x = fieldOf(t); if (!x) return; mark(x.k); if (t.type === 'checkbox') job.vals[x.k] = t.checked; else if (x.multi) { if (!Array.isArray(job.vals[x.k])) job.vals[x.k] = [job.vals[x.k] || '']; job.vals[x.k][+t.dataset.i] = t.value; } else job.vals[x.k] = t.value;
  const s = secOf(f, x.k); if (nameField(s) === x) { const r = rowSaid(s, t.value); job.picks[s.id] = r?.id || ''; if (!r && s.f.some((q) => q !== x && q.tpl && job.vals[q.k] && EF.auto?.[s.id])) { /* what came with the last one goes with it */ for (const q of fieldsOf(f)) if (q !== x && q.tpl && (q.src || secOf(f, q.k).id) === s.id && EF.auto[s.id][q.k] === job.vals[q.k]) { job.vals[q.k] = q.type === 'tick' ? false : q.multi ? [''] : ''; $$e(`[data-f="${q.k}"]`).forEach((i) => { if (i.type !== 'checkbox') { i.value = ''; i.placeholder = ''; } else i.checked = false; }); } EF.auto[s.id] = null; } }
  if (x.type === 'date') { const d = $e(`[data-today="${x.k}"]`); if (d) d.checked = t.value === isoDay(); } changedJob(); if (t.matches(TYPED)) suggest(t);
}
function onlyOptions(t) {                          // a drop-down list takes its own options only: what was typed becomes the one it is, or goes
  const f = EF.form, it = t.dataset.it && jobItems(EF.job, secBy(f, t.dataset.sec)).find((q) => q.id === t.dataset.it), x = it ? secBy(f, t.dataset.sec).body.cols?.find((c) => c.k === t.dataset.c) : fieldOf(t); if (x?.type !== 'choice' || !t.matches('input[type=text]')) return;
  const l = choices(x), v = t.value.trim(); if (!v || !l.length || l.includes(t.value)) return; const near = l.filter((o) => low(o).startsWith(low(v))), to = l.find((o) => low(o) === low(v)) || (near.length === 1 ? near[0] : '');
  t.value = to; if (it) it.v[x.k] = to; else EF.job.vals[x.k] = to; changedJob(); if (!to) note(`“${v}” isn't one of the options of ${x.label}`, true);
}
function fillChange(t) {
  const f = EF.form, job = EF.job; if (t.dataset.it || t.dataset.f) onlyOptions(t); if (t.dataset.today) { mark('today'); job.vals[t.dataset.today] = t.checked ? isoDay() : ''; changedJob(); drawFill(); } else if (t.dataset.now) { mark('now'); job.vals[t.dataset.now] = nowTime(); changedJob(); drawFill(); } else if (t.dataset.over) { mark('over'); (job.to ||= {})[t.dataset.over] = t.checked; changedJob(); }
  else if (t.matches('input[type=text][data-f]')) { const x = fieldOf(t), c = x && !x.multi && cased(x, t.value.trim()); if (x && !x.multi && c !== t.value && t.value.trim()) { job.vals[x.k] = c; t.value = c; changedJob(); } }
}
A.choose = (b) => { const k = b.dataset.k, x = fieldBy(EF.form, k); mark(k); EF.job.vals[k] = low(EF.job.vals[k]) === low(b.dataset.v) && !x.req ? '' : b.dataset.v; b.parentNode.querySelectorAll('button').forEach((o) => { const on = low(EF.job.vals[k]) === low(o.dataset.v); o.classList.toggle('on', on); o.setAttribute('aria-pressed', on); }); const had = new Set($$e('.ef-left .ef-sec:not(.shut)').map((n) => n.dataset.sec)); changedJob();
  // what opened because of it: the typing goes on there
  const s = EF.form.secs.find((q) => q.show?.k === k && !had.has(q.id) && $e(`.ef-left .ef-sec:not(.shut)[data-sec="${q.id}"]`)); if (s) { const w = $e(`.ef-sec[data-sec="${s.id}"]`); w.classList.add('new'); [...w.querySelectorAll('input:not([type=checkbox]), textarea')].find((i) => !i.value)?.focus({ preventScroll: true }); w.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
};
A.onemore = (b) => { mark('multi'); const k = b.dataset.k; if (!Array.isArray(EF.job.vals[k])) EF.job.vals[k] = [EF.job.vals[k] || '']; EF.job.vals[k].push(''); changedJob(); drawFill(); $$e(`[data-f="${k}"]`).at(-1)?.focus(); };
A.oneless = (b) => { mark('multi'); EF.job.vals[b.dataset.k].splice(+b.dataset.i, 1); changedJob(); drawFill(); };
// the list under a box: its choices, the companies, or words used before
const wordsOf = (label) => (EF.kv.words?.[low(label)] || []);
const NONE = 'No matches found. Try rewording your search.', withWords = (o, label) => { const l = (o || []).filter(Boolean), has = new Set(l.map(low)); return [...l, ...wordsOf(label).filter((w) => !has.has(low(w)))]; };
function optionsFor(t, all = false) {
  const f = EF.form, job = EF.job, q = all ? '' : t.value;
  if (t.dataset.it) {
    const s = secBy(f, t.dataset.sec), c = s.body.kind === 'table' ? s.body.cols.find((k) => k.k === t.dataset.c) : { k: t.dataset.c, label: t.dataset.c }, it = jobItems(job, s).find((i) => i.id === t.dataset.it), l = listBy(c?.list);
    if (l) return { o: matches(l.rows.filter((r) => rowName(l, r)), q, (r) => l.cols.map((k) => r[k[0]]).join(' ')).map((r) => ({ t: rowName(l, r), sub: l.cols.slice(1, 3).map((k) => r[k[0]]).filter(Boolean).join(', '), go: () => { mark('cell'); it.v[c.k] = rowName(l, r); for (const o of s.body.cols) if (o !== c && colBy(l, o.label) && r[colBy(l, o.label)[0]]) it.v[o.k] = r[colBy(l, o.label)[0]]; changedJob(); drawFill(); focusRow(it); } })), pick: !c.combo, none: c.combo ? '' : NONE };
    const only = c?.type === 'choice'; return { pick: only, none: only ? NONE : '', o: matches(only ? c.opts || [] : withWords(c?.opts, c?.label), q, undefined, all ? 60 : 8).filter((w) => all || w !== t.value).map((w) => ({ t: w, go: () => { t.value = w; fillInput(t); pop.close(); stepOn(t); } })) };
  }
  const x = fieldOf(t); if (!x) return { o: [] }; const s = secOf(f, x.k);
  if (nameField(s) === x) { const l = listBy(s.list); return { o: rowChoices(s, q.trim()), pick: true, none: all || q ? `No matches found. Try rewording your search${q ? ', or keep what you typed' : ''}.` : '' }; }
  const own = choices(x), list = x.combo ? withWords(own, x.forget ? '' : x.label) : own.length ? own : x.type === 'text' || x.type === 'number' ? wordsOf(x.label) : [];
  return { o: matches(list, q, undefined, own.length ? 60 : 7).filter((w) => all || w !== t.value).map((w) => ({ t: w, go: () => { mark(x.k); if (x.multi) { EF.job.vals[x.k][+t.dataset.i] = w; } else EF.job.vals[x.k] = w; t.value = w; changedJob(); stepOn(t); } })), pick: own.length > 0 && !x.combo, none: own.length && !x.combo ? NONE : '' };
}
function suggest(t, all = false) { const r = optionsFor(t, all); if (!all && !t.value) return pop.close(); pop.show(t, r.o, null, { at: r.pick && r.o.length && t.value && !all ? 0 : -1, none: all ? r.none || 'The list is empty' : r.pick ? r.none : '' }); if (!r.pick && !all && !r.o.length) pop.close(); }
A.drop = (b) => { const t = b.parentNode.querySelector('input, textarea'); if (pop.on && pop.for === t) return pop.close(); t.focus(); suggest(t, true); };
const TYPED = 'input[type=text], textarea[data-it]';
const boxes = () => $$e('.ef-left :is(input, textarea)').filter((i) => i.offsetParent && !i.closest('.hint') && i.type !== 'checkbox');
function stepOn(t, back = false) { const l = boxes(), i = l.indexOf(t), n = l[i + (back ? -1 : 1)]; n?.focus(); n?.select?.(); return !!n; }
function fillFocus(t) { if (t.matches?.('input[type=text], textarea') && t.closest('.ef-left')) { const x = fieldOf(t); lightUp(t.dataset.it ? `${t.dataset.it}:${t.dataset.c}` : t.dataset.f); if (x && nameField(secOf(EF.form, x.k)) === x) { (EF.auto ||= {})[secOf(EF.form, x.k).id] = { ...EF.job.vals }; } } else if (t.dataset?.f) lightUp(t.dataset.f); }
// a whole address typed or pasted in the street's box, with the city's and the others empty: each part goes to its own box
function splitTyped(x) {
  const f = EF.form, job = EF.job, s = secOf(f, x.k); if (!s?.f || kindOf(x.label) !== 'address') return false; const at = {}; for (const q of s.f) { const k = kindOf(q.label); if (k === 'cityline' || k === 'country' || AD_PARTS.includes(k)) at[k] ||= q; } const to = Object.values(at); if (!to.length || to.some((q) => String(job.vals[q.k] || '').trim())) return false;
  const p = addressParts(job.vals[x.k]); if (!p || !(p.postal || p.prov || p.country)) return false; mark('split'); job.vals[x.k] = p.address; if (at.cityline) job.vals[at.cityline.k] = cityLine(p); else for (const k of [...AD_PARTS, 'country']) if (at[k]) job.vals[at[k].k] = spread(p, k, new Set(Object.keys(at)));
  changedJob(); later(() => { if (EF.view === 'fill') drawFill(); }); note('The address is split over its boxes', false, () => undoFill()); return true;
}
function fillBlur(t) { if (t.dataset?.f && t.type !== 'checkbox') { const x = fieldOf(t); if (x && !x.multi && splitTyped(x)) return; } if (t.dataset?.it && t.type !== 'checkbox') { const s = secBy(EF.form, t.dataset.sec), n = s?.body.kind === 'table' ? filledRows(s, EF.job).length : 0; if (n !== EF.rowsSeen) { EF.rowsSeen = n; later(() => { if (EF.view === 'fill' && !pop.on) redrawBody(s); }); } } }
function redrawBody(s) { const w = $e(`.ef-sec[data-sec="${s.id}"]`), now = bodyCount(s, EF.job) + (filledRows(s, EF.job).length > bodyRoom(s, EF.engine)); if (!w || w.dataset.n === now) return; w.dataset.n = now; drawFill(); }
function fillKey(e, k, ctrl) {
  if (signKey(e, k, ctrl)) return;
  const t = e.target, x = t.dataset && fieldOf(t); if (e.altKey && k === 'n') { e.preventDefault(); e.stopPropagation(); A.next(); return; }
  if (k === 'escape') { e.stopPropagation(); if (t.matches?.('input, textarea')) t.blur(); return; }
  if (k === 'arrowdown' && t.matches?.(TYPED)) { const r = optionsFor(t, !t.value); if (r.o.length) { e.preventDefault(); suggest(t, !t.value); pop.step(1); return; } }
  if (t.dataset?.it && t.matches('input, textarea') && !ctrl) { const s = secBy(EF.form, t.dataset.sec), l = jobItems(EF.job, s), i = l.findIndex((q) => q.id === t.dataset.it); if ((k === 'arrowdown' || k === 'arrowup') && !e.altKey) { const to = l[i + (k === 'arrowdown' ? 1 : -1)]; if (to) { e.preventDefault(); $e(`[data-it="${to.id}"][data-c="${CSS.escape(t.dataset.c)}"]`)?.focus(); } return; } if (e.altKey && /^arrow(up|down)$/.test(k)) { e.preventDefault(); const to = i + (k === 'arrowdown' ? 1 : -1); if (l[to]) { mark('move'); l.splice(to, 0, l.splice(i, 1)[0]); changedJob(); drawFill(); } return; } }
  if (x?.type === 'date' && !ctrl && ['t', '+', '=', '-'].includes(k)) { e.preventDefault(); const d = /^\d{4}-/.test(EF.job.vals[x.k]) ? new Date(EF.job.vals[x.k] + 'T12:00') : new Date(); if (k === 't') EF.job.vals[x.k] = isoDay(); else { d.setDate(d.getDate() + (k === '-' ? -1 : 1)); EF.job.vals[x.k] = isoOf(d); } mark(x.k); changedJob(); drawFill(); return; }
  if (k !== 'enter' || t.matches?.('button')) return; if (t.matches('textarea:not([data-it])') && !ctrl) return; if (e.shiftKey) { e.preventDefault(); stepOn(t, true); return; }
  if (t.dataset?.it) { const s = secBy(EF.form, t.dataset.sec), l = jobItems(EF.job, s); e.preventDefault(); if (ctrl) return dupRow(s, t.dataset.it); const row = $$e(`[data-it="${t.dataset.it}"]:not([type=checkbox])`), end = row.at(-1) === t; if (end && l.at(-1).id === t.dataset.it) { if (row.some((i) => i.value)) { const set = setBy(l.at(-1).set); if (fullNow(s, EF.job, set)) return sayFull(s); mark('row'); const it = set ? addSet(EF.job, s, set) : { id: uid(), v: {} }; if (!set) l.push(it); changedJob(); drawFill(); focusRow(it); } else { const all = boxes(), n = all[all.indexOf(t) + 1]; n?.focus(); } return; } stepOn(t); return; }
  if (x?.multi && t.value.trim() && !ctrl) { e.preventDefault(); const l = EF.job.vals[x.k]; if (+t.dataset.i === l.length - 1) A.onemore({ dataset: { k: x.k } }); else stepOn(t); return; } if (x?.multi && !t.value.trim() && +t.dataset.i > 0) { e.preventDefault(); const i = boxes().indexOf(t); EF.job.vals[x.k].splice(+t.dataset.i, 1); changedJob(); drawFill(); boxes()[i]?.focus(); return; }
  if (t.matches('input, textarea')) { e.preventDefault(); stepOn(t); }
}
function fillPaste(e) {                            // rows copied in Excel land in the lines
  const t = e.target, txt = e.clipboardData?.getData('text/plain') || ''; if (t.dataset?.f && pasteParty(e, t, txt)) return; if (!t.dataset?.it || !/[\t\n]/.test(txt.trim())) return; const s = secBy(EF.form, t.dataset.sec); if (s.body.kind !== 'table') return; e.preventDefault(); mark('paste');
  const rows = txt.replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => l.split('\t').map((c) => c.trim())), cs = s.body.cols.filter((c) => !c.sum), names = rows[0].map((h) => cs.find((c) => canon(c.label) === canon(h))), headed = names.filter(Boolean).length >= Math.min(2, rows[0].length), from = cs.findIndex((c) => c.k === t.dataset.c), l = jobItems(EF.job, s); let at = l.findIndex((i) => i.id === t.dataset.it);
  for (const r of headed ? rows.slice(1) : rows) { if (!l[at]) l[at] = { id: uid(), v: {} }; r.forEach((v, i) => { const c = headed ? names[i] : cs[from + i]; if (c) l[at].v[c.k] = c.type === 'tick' ? /^(y|yes|x|true|1)$/i.test(v) : v; }); at++; } changedJob(); drawFill(); note(`${plural(rows.length - headed, 'line')} pasted`);
}
function fillDown(e) {                             // dragging a line by its number, or the signature on the form
  if (signDown(e)) return; const g = e.target.closest('[data-grip]'); if (!g || e.button) return; e.preventDefault(); const sec = g.closest('[data-sec]').dataset.sec, s = secBy(EF.form, sec), l = jobItems(EF.job, s), id = g.dataset.grip; let moved = false; mark('drag' + Date.now());
  const move = (ev) => { const all = $$e(`[data-sec="${sec}"] [data-grip]`), over = all.find((n) => { const r = n.getBoundingClientRect(); return ev.clientY < r.bottom + 4; }) || all.at(-1); if (over && over.dataset.grip !== id) { const a = l.findIndex((q) => q.id === id), b = l.findIndex((q) => q.id === over.dataset.grip); l.splice(b, 0, l.splice(a, 1)[0]); moved = true; drawFill(); refresh(); } };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) changedJob(); else { EF.undo.pop(); EF.mark = null; } }; addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/* ---------- the real form beside it ---------- */
let paperT = 0;
const drawSoon = (ms = 60) => { clearTimeout(paperT); paperT = setTimeout(drawPaper, ms); };
const copyOf = (c) => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; n.getContext('2d').drawImage(c, 0, 0); return n; }, signReady = (E, m, i) => Promise.all(signsOn(E, m, i).filter((q) => q[1].img).map((q) => sigPic(q[1])));
async function drawPaper() {
  const E = EF.engine, f = EF.form, w = $e('.ef-right'); if (!E || !w || !EF.on || !w.offsetWidth || !['fill', 'arrange'].includes(EF.view)) return; if (E.drawing) { E.again = true; return; }
  let done; E.drawing = new Promise((ok) => { done = ok; });
  try {
    const arr = EF.view === 'arrange', p = arr ? { sheets: [sampleOn(f)], small: [], moved: [] } : printed(f, EF.job, E), n = E.pages.length, need = p.sheets.length * n; EF.sheets = p;
    if (w.dataset.n !== `${E.key}|${need}|${arr}`) { w.dataset.n = `${E.key}|${need}|${arr}`; w.innerHTML = (arr ? '<div class="ef-tip"></div>' : '') + p.sheets.map((m, s) => E.pages.map((pg, i) => `${need > 1 ? `<p class="ef-shno">${p.sheets.length > 1 ? `Sheet ${s + 1} of ${p.sheets.length}${n > 1 ? `, page ${i + 1}` : ''}` : `Page ${i + 1} of ${n}`}</p>` : ''}<div class="ef-sheet" data-s="${s}" data-p="${i}" style="aspect-ratio:${pg.w}/${pg.h}"></div>`).join('')).join(''); if (arr) { EF.tipNow = null; spotsTip(); } }
    if (arr) drawSpots(); else if (w.dataset.k !== w.dataset.n) { w.dataset.k = w.dataset.n; fillSpots(w, E, f); }
    for (const [s, m] of p.sheets.entries()) { let set = false; for (const [i, pg] of E.pages.entries()) { const d = w.querySelector(`.ef-sheet[data-s="${s}"][data-p="${i}"]`); if (!d) continue; const wide = d.clientWidth, sc = Math.min((wide * Math.min(devicePixelRatio || 1, 2.5)) / pg.w, Math.sqrt(9e6 / (pg.w * pg.h))), sig = JSON.stringify([...m]) + sc.toFixed(3), sg = JSON.stringify(m.signs); if (!wide || (d.sig === sig && d.sg === sg)) continue;
      if (d.sig === sig) { /* only the signature moved: the page under it is there already */ const c = d.querySelector('canvas'); d.base ||= copyOf(c); const g = c.getContext('2d'); await signReady(E, m, i); g.clearRect(0, 0, c.width, c.height); g.drawImage(d.base, 0, 0); await signCanvas(c, E, m, i, sc); d.sg = sg; continue; }
      if (!set) { setValues(E, m); set = true; } const c = await drawPage(E, i, sc); d.base = signsOn(E, m, i).length ? copyOf(c) : null; await signCanvas(c, E, m, i, sc); if (EF.engine !== E) return; d.sig = sig; d.sg = sg; d.querySelector('canvas')?.remove(); d.prepend(c); } }
    if (!arr) signFrames(E, p);
    if (!arr && EF.view === 'fill') hintsNow(p);
  } catch (e) { console.error(e); } finally { E.drawing = null; done(); if (E.again) { E.again = false; drawSoon(0); } }
}
function hintsNow(p) { $$e('[data-hint]').forEach((n) => { const k = n.dataset.hint, x = fieldBy(EF.form, k), t = p.small.some((q) => q.k === k) ? 'Long for its box: it prints very small' : p.moved.includes(k) && !EF.job.to?.[k] ? `Too long for its box: it prints in ${fieldBy(EF.form, x.over.to).label.toLowerCase()}` : ''; if (n.textContent !== t) n.textContent = t; }); }
const pct = (b, pg) => `left:${(b.x / pg.w * 100).toFixed(2)}%;top:${(b.y / pg.h * 100).toFixed(2)}%;width:${(b.w / pg.w * 100).toFixed(2)}%;height:${(b.h / pg.h * 100).toFixed(2)}%`;
const spotAt = (E, p) => { const l = E.ann.get(spotName(p)) || []; return p.v !== undefined && p.x !== undefined ? l.filter((a) => String(a.on) === String(p.x)) : l; };
function fillSpots(w, E, f) {
  const out = new Map(), add = (p, k, v) => spotAt(E, p).forEach((b) => { (out.get(b.page) || out.set(b.page, []).get(b.page)).push(`<i data-a="tospot" data-k="${html(k)}" ${v === undefined ? '' : `data-v="${html(v)}"`} style="${pct(b, E.pages[b.page])}"></i>`); });
  for (const x of fieldsOf(f)) (x.at || []).forEach((p) => add(p, x.k, p.v)); for (const s of bodies(f)) { if (s.body.kind === 'table') s.body.cols.forEach((c) => (c.at || []).forEach((p, r) => p && add(p, `${s.id}:${c.k}:${r}`))); else if (s.body.at) add(s.body.at, `${s.id}::0`); }
  w.querySelectorAll('.ef-sheet').forEach((d) => { d.insertAdjacentHTML('beforeend', (out.get(+d.dataset.p) || []).join('')); });
}
A.tospot = (b) => {                               // a click on the real form goes to that box on the clean page
  const f = EF.form, job = EF.job, [sid, c, r] = b.dataset.k.split(':'); if (innerWidth <= 900) { EF.el.classList.remove('see'); $$e('#ef-nar button').forEach((x) => x.classList.toggle('on', !x.dataset.k)); }
  if (c !== undefined) { const s = secBy(f, sid), l = jobItems(job, s), n = +r + +b.parentNode.dataset.s * bodyRoom(s, EF.engine); if (EF.fold[sid]) openSec(sid); if (s.body.kind === 'table' && !l[n]) { mark('row'); while (l.length <= Math.min(n, l.length)) l.push({ id: uid(), v: {} }); changedJob(); } drawFill(); const it = l[Math.min(n, l.length - 1)]; $e(`[data-it="${it?.id}"][data-c="${CSS.escape(c)}"]`)?.focus(); return; }
  const x = fieldBy(f, sid), s = secOf(f, sid); if (EF.fold[s.id]) { openSec(s.id); drawFill(); } const w = $e(`.ef-left [data-x="${sid}"]`); w?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); if (b.dataset.v !== undefined) { const t = w?.querySelector(`[data-v="${CSS.escape(b.dataset.v)}"]`); if (t) { t.click(); return; } } if (x.type === 'tick') { w.querySelector('input').click(); return; } if (x.type === 'sign') { const s = w?.querySelector('.sgb'); if (s && !s.matches('.on')) s.click(); else s?.focus(); return; } w?.querySelector('input, textarea, button')?.focus();
};
function lightUp(k, go = true) {
  const w = $e('.ef-right'), f = EF.form, job = EF.job; if (!w || !k) return; let key = k, sheet = 0; const [id, c] = k.split(':'); if (c !== undefined) { for (const s of bodies(f)) { const n = (s.body.kind === 'table' ? [...filledRows(s, job)] : jobItems(job, s)).findIndex((q) => q.id === id), i = n < 0 ? (s.body.kind === 'table' && jobItems(job, s).some((q) => q.id === id) ? filledRows(s, job).length : -1) : n; if (i >= 0) { const N = bodyRoom(s, EF.engine); sheet = s.body.kind === 'table' ? Math.floor(i / N) : 0; key = s.body.kind === 'table' ? `${s.id}:${c}:${i % N}` : `${s.id}::0`; } } }
  w.querySelectorAll('i.lit').forEach((n) => n.classList.remove('lit')); const l = [...w.querySelectorAll(`.ef-sheet[data-s="${sheet}"] i[data-k="${CSS.escape(key)}"]`)]; l.forEach((n) => n.classList.add('lit')); const n = l[0]; if (!n || !go || innerWidth <= 900) return; const r = n.getBoundingClientRect(), v = w.getBoundingClientRect(); if (r.top < v.top + 30 || r.bottom > v.bottom - 30) w.scrollBy({ top: r.top - v.top - v.height / 2.6, behavior: 'smooth' });
}

/* ---------- printing, saving, copying ---------- */
function issues(f, job) {                          // looked over before it goes on paper. It never stops anyone from printing
  const E = EF.engine, out = [], p = printed(f, job, E), twin = EF.past.find((q) => q.id !== job.id && q.fid === f.id && q.no && q.no === numberOf(f, job));
  for (const s of f.secs) { if (!ruleOk(f, job, s.show)) continue; missing(f, job, s).forEach((x) => out.push({ t: `${x.label} is empty`, k: x.k })); if (s.body?.req && !(s.body.kind === 'table' ? filledRows(s, job) : jobItems(job, s)).length) out.push({ t: `${s.t || 'Lines'} has no lines`, s: s.id }); }
  p.small.forEach((x) => out.push({ t: `${x.label} is long for its box and prints very small`, k: x.k })); if (twin) out.push({ t: `${numberOf(f, job)} was used already, on ${dateIn('mmm d', twin.when.slice(0, 10))}${twin.name ? ` (${twin.name})` : ''}`, k: fieldsOf(f).find((x) => x.type === 'next').k });
  for (const x of fieldsOf(f)) if (x.type === 'number' && showing(f, job, x) && job.vals[x.k] && !/\d/.test(job.vals[x.k])) out.push({ t: `${x.label} isn't a number`, k: x.k }); return out;
}
const numberOf = (f, job) => { const x = fieldsOf(f).find((q) => q.type === 'next'); return x ? textOf(f, job, x).trim() : ''; };
function goTo(o) { const s = o.s ? secBy(EF.form, o.s) : secOf(EF.form, o.k); if (EF.fold[s.id]) { openSec(s.id); drawFill(); } const w = $e(o.s ? `.ef-sec[data-sec="${o.s}"]` : `.ef-left [data-x="${o.k}"]`) || $e(`.ef-sec[data-sec="${s.id}"]`); w?.scrollIntoView({ block: 'center', behavior: 'smooth' }); w?.querySelector('input, textarea, .seg button, .sgb')?.focus({ preventScroll: true }); }
async function lookOver(word) {
  const l = issues(EF.form, EF.job); if (!l.length) return true; let to = null;
  const r = await win(`Before you ${word.toLowerCase()}`, `<div class="ef-todo">${l.map((o, i) => `<div><span>${html(o.t)}</span><button type="button" class="b s" data-w="go${i}">Go to it</button></div>`).join('')}</div>`, { ok: `${word} anyway`, on: (w, b, d, end) => { if (/^go\d/.test(w)) { to = l[+w.slice(2)]; end(null); } } }); if (to) setTimeout(() => goTo(to), 30); return !!r;
}
const copiesOf = (f) => (f.copies?.length ? f.copies : []);
async function bytesOf(o = {}) { await keepNow(); const f = EF.form; return makePdf(f, EF.job, { title: fillName(f, EF.job), ...o }); }
A.print = async () => { if (!(await lookOver('Print'))) return; await doPrint(); };
async function doPrint(quick = false) {
  const f = EF.form, job = EF.job, name = fillName(f, job); document.activeElement?.blur?.();
  const b = await working('Preparing for print…', () => bytesOf({ flat: true, copies: copiesOf(f), words: !!f.words })); if (!b) return; if (await sendToPrinter(b, name, quick) === false) return; await finish('Printed.');
}
async function sendToPrinter(b, name, quick = false) {
  if (quick) { const pdf = await S.pdfjs.getDocument(docParams(b.slice())).promise; try { await working(`Printing to ${qpTo()}…`, () => printPages(pdf, qpTo(), name)); } finally { closeDoc(pdf); } return true; }
  busy(true, 'Opening the print window…'); try { await printWithViewer(b); } catch (e) { console.warn(e); busy(false); await printAsPictures(b); } finally { busy(false); } return true;
}
A.saveas = async () => { if (!(await lookOver('Save'))) return; const f = EF.form, b = await working('Saving…', () => bytesOf()); if (!b) return; const h = await saveBlob(new Blob([b], { type: 'application/pdf' }), fillName(f, EF.job) + '.pdf', 'PDF file', 'application/pdf', '.pdf'); if (h === false) return; await finish('Saved.'); };
A.copy = async () => {
  if (!(await lookOver('Copy'))) return; const f = EF.form, b = await working('Copying…', () => bytesOf({ flat: true })); if (!b) return;
  if (canCopyFile()) { if (await copyFile(b, fillName(f, EF.job) + '.pdf')) { await finish('Copied: Ctrl+V puts the PDF in an email, a chat or a folder.'); } return; }
  try { const pdf = await S.pdfjs.getDocument(docParams(b.slice())).promise; const pic = (async () => { const pg = await pdf.getPage(1), vp = pg.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; closeDoc(pdf); return new Promise((ok) => c.toBlob(ok, 'image/png')); })(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': pic })]); await finish('Copied as a picture: Ctrl+V puts it in an email.'); } catch (e) { console.error(e); note('Could not copy it. Save as makes a file to attach', true); }
};
async function finish(how) {                       // kept as it was made; the number goes up; what the customer usually has is remembered
  const f = EF.form, job = EF.job; if (EF.tryit) return note('This was only a try-out: nothing is kept'); const first = !job.done; await keepNow(); clearTimeout(soon.get('drafts' + job.id)?.t); soon.delete('drafts' + job.id);
  const def = { ...clone(f), thumb: undefined }, dk = await hashOf(new TextEncoder().encode(JSON.stringify(def))); await keep('defs', def, dk); job.done = { how, when: job.done?.when || `${isoDay()}T${nowTime()}` }; job.touched = false; const m = mainSec(f); if (formBy(f.id) === f && keepFits(f, job)) await keep('forms', f); const fresh = formBy(f.id) === f ? await keepNew(f, job) : null;
  const p = { id: job.id, fid: f.id, title: f.name, hash: f.hash, def: dk, when: job.done.when, name: jobName(f, job), no: numberOf(f, job), vals: clone(job.vals), picks: clone(job.picks), items: clone(job.items), to: clone(job.to || {}), text: [...printed(f, job).text.values(), ...bodies(f).flatMap((s) => jobItems(job, s).flatMap((i) => Object.values(i.v)))].filter((t) => typeof t === 'string' && t).join(' ').slice(0, 4000) };
  EF.past = [p, ...EF.past.filter((q) => q.id !== p.id)].sort((a, b) => b.when.localeCompare(a.when)); await keep('past', p); EF.drafts = EF.drafts.filter((d) => d.id !== job.id); await drop('drafts', job.id);
  if (first) {
    f.used = (f.used || 0) + 1; f.last = Date.now(); await keep('forms', f); const was = {};
    for (const x of fieldsOf(f)) if (x.type === 'next') { const t = String(job.vals[x.k] || '').trim(), q = /^(.*?)(\d+)(\D*)$/.exec(t), key = serie(f, x), n = nums()[key]; if (q && (!n || (q[1] === (n.pre || '') && +q[2] >= n.next) || (q[1] !== (n.pre || '') && !n.keep))) { was[key] = n ? { ...n } : null; nums()[key] = { ...(n || {}), pre: q[1], post: q[3], next: +q[2] + 1, digits: q[2].startsWith('0') ? q[2].length : 0 }; } } job.counted = was; await setKv('nums', nums());
    const last = { ...lastOf(f) }; for (const x of fieldsOf(f)) if (x.auto === 'last') last[x.k] = clone(job.vals[x.k]); for (const s of f.secs) if (s.start === 'last' && job.picks[s.id]) last['#' + s.id] = job.picks[s.id]; await setKv('last:' + f.id, last);
    const r = m && rowBy(listBy(m.list), job.picks[m.id]); if (r && rememberOwn(f, job, r)) await keep('lists', listBy(m.list)); await learnWords(f, job);
  }
  let kept = ''; if (f.auto) kept = await autoSave(f, job); if (EF.view === 'fill') drawFill(); backupDue(); if (f.then === 'next' && how === 'Printed.') await A.next(); if (fresh) note(`${fresh.text}${kept ? `. ${kept}` : ''}`, false, fresh.undo); else if (kept) note(kept);
}
function rememberOwn(f, job, r) { let any = false; for (const x of fieldsOf(f)) if (x.own && x.type !== 'area' && filled(f, job, x)) { const o = (r.own ||= {}); if (o[f.id]?.[x.k] === undefined) { (o[f.id] ||= {})[x.k] = clone(job.vals[x.k]); any = true; } } return any; }
async function learnWords(f, job) {
  const W = (EF.kv.words ||= {}), add = (label, v) => { v = String(v ?? '').trim(); if (v.length < 2 || v.length > 90 || /^[\d.,\s]+$/.test(v)) return; const k = low(label); W[k] = [v, ...(W[k] || []).filter((t) => low(t) !== low(v))].slice(0, 150); };
  for (const x of fieldsOf(f)) if (['text', undefined].includes(x.type) && !x.tpl && !x.forget) [].concat(job.vals[x.k]).forEach((v) => add(x.label, v)); for (const s of bodies(f)) for (const it of jobItems(job, s)) for (const c of boxesOf(s)) if (c.type !== 'number' && c.type !== 'tick' && !c.list && !/^(po|ref)$/.test(canon(c.label))) add(c.label, it.v[c.k]); await setKv('words', W);
}
async function autoSave(f, job) {
  try { const dir = EF.kv.dir; if (!dir) return ''; if ((await dir.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return ''; const name = fillName(f, job), b = await makePdf(f, job, { title: name }); let n = name + '.pdf'; for (let i = 2; i < 200 && job.file !== n; i++) { try { await dir.getFileHandle(n); n = `${name} (${i}).pdf`; } catch (e) { break; } } const h = await dir.getFileHandle(n, { create: true }); await writeFile(h, b); job.file = n; return `Also saved in ${dir.name} as ${n}`; } catch (e) { console.error(e); note('It could not be saved in your folder. It is in Past forms', true); return ''; }
}
A.undone = async () => { const job = EF.job, f = EF.form; EF.past = EF.past.filter((p) => p.id !== job.id); await drop('past', job.id); if (job.counted) for (const [k, n] of Object.entries(job.counted)) { if (n) nums()[k] = n; else delete nums()[k]; } await setKv('nums', nums()); f.used = Math.max(0, (f.used || 1) - 1); await keep('forms', f); delete job.done; delete job.counted; changedJob(); drawFill(); };
A.next = async () => { await keepNow(); if (EF.job.changed && !EF.job.done && !EF.tryit) note(`${jobName(EF.form, EF.job) || 'The last one'} is kept under Not finished`); const f = EF.form; EF.fold = {}; await startForm(f); };
A.fillmenu = (b) => {
  const f = EF.form, job = EF.job, last = EF.past.find((p) => p.fid === f.id && p.id !== job.id), others = EF.forms.filter((g) => g !== f);
  menu(b, [{ t: 'Start a new one', ico: I.plus, key: 'Alt+N', go: () => A.next() }, last && { t: 'Same as last time', ico: I.again, go: () => useAgain(last) }, { t: 'Put it aside for later', ico: I.back, go: () => A.home() }, '-', QP.can && qpTo() && { t: `Quick print to ${qpTo()}`, ico: I.print, go: async () => { if (await lookOver('Print')) await doPrint(true); } }, (signFields(f).length || !locked()) && { t: 'Sign it', ico: I.sign, go: () => signIt() }, { t: 'Open it in pdFU, to mark it up', ico: I.open, go: async () => { const b2 = await working('Opening…', () => bytesOf()); if (b2) { await finish('Opened in pdFU.'); toPdfu(b2, fillName(f, job) + '.pdf'); } } }, others.length && { t: 'Use these answers on another form…', ico: I.form, go: () => toOther() }, { t: 'Make one for each…', ico: I.batch, go: () => batch(f, job) }, { t: 'Save as a ready start…', ico: I.star, go: () => saveStart() }, '-', { t: 'Open all sections', ico: I.down, go: () => A.foldall(false) }, { t: 'Collapse all sections', ico: I.up, go: () => A.foldall(true) }, '-', { t: 'Empty the page', ico: I.x, red: true, go: async () => { mark('empty'); const keepId = job.id; EF.job = { ...newJob(f), id: keepId }; unfoldOpen(f, EF.job); changedJob(); drawFill(); note('Emptied', false, () => undoFill()); } }]);
};
async function saveStart() {
  const f = EF.form, job = EF.job, v = await win('Save as a ready start', `<p class="dim">A tile on the first page that opens this form with these answers in it. The date and the number are always new.</p><label class="f"><span class="lb">Name</span><input name="name" value="${html([mainSec(f) && nameField(mainSec(f)) && textOf(f, job, nameField(mainSec(f))), ...fieldsOf(f).filter((x) => x.own).map((x) => textOf(f, job, x))].filter(Boolean).slice(0, 2).join(', ') || f.name)}" required></label><label class="ck"><input type="checkbox" name="lines" checked>Take the lines along</label>`, { ok: 'Save' }); if (!v || !v.name.trim()) return;
  const s = { id: uid(), name: v.name.trim(), form: f.id, at: Date.now(), vals: Object.fromEntries(fieldsOf(f).filter((x) => !['next', 'calc', 'made', 'date', 'time', 'fixed', 'page', 'sign'].includes(x.type) && filled(f, job, x)).map((x) => [x.k, clone(job.vals[x.k])])), picks: clone(job.picks), items: v.lines ? clone(job.items) : {} }; EF.starts.push(s); await keep('starts', s); note(`${s.name} is on the first page now`);
}
// the same answers on another form: the same lists, boxes of the same name in sections of the same list, lines by their headings
function carry(f, job, g) {
  const o = newJob(g), take = (s, t) => { const lx = s.f || []; for (const y of t.f || []) { const x = lx.find((q) => canon(q.label) === canon(y.label)) || (y.tpl && lx.find((q) => q.tpl === y.tpl)); if (x && !['next', 'calc', 'made', 'fixed', 'page', 'sign'].includes(y.type) && filled(f, job, x)) o.vals[y.k] = y.type === x.type ? clone(job.vals[x.k]) : y.type === 'date' ? isoFrom(textOf(f, job, x)) : y.multi ? [textOf(f, job, x), ''] : textOf(f, job, x); } }, used = new Set();
  for (const t of g.secs) { const s = f.secs.find((q) => !used.has(q) && low(q.t) === low(t.t) && (q.list || '') === (t.list || '')) || f.secs.find((q) => !used.has(q) && t.list && q.list === t.list && (q === mainSec(f)) === (t === mainSec(g))); if (s) { used.add(s); if (t.list && job.picks[s.id]) { const r = rowBy(listBy(t.list), job.picks[s.id]); if (r) fillFrom(g, o, t, r); } take(s, t); } else take({ f: f.secs.filter((q) => !q.list).flatMap((q) => q.f || []) }, { f: t.list ? [] : t.f }); }
  for (const t of bodies(g)) { const s = bodies(f).find((q) => q.body.kind === t.body.kind); if (!s) continue; o.items[t.id] = jobItems(job, s).map((it) => (t.body.kind === 'table' ? { id: uid(), v: Object.fromEntries(t.body.cols.map((c) => [c.k, it.v[s.body.cols.find((q) => canon(q.label) === canon(c.label))?.k]]).filter(([, v]) => v !== undefined)) } : { ...clone(it), id: uid() })); }
  return o;
}
async function toOther() {
  const f = EF.form, job = EF.job, l = EF.forms.filter((g) => g !== f), v = await win('Use these answers on', `<div class="ef-picks">${l.map((g, i) => `<label><input type="checkbox" name="to[]" value="${g.id}" ${l.length === 1 || i === 0 ? 'checked' : ''}>${html(g.name)}<small>${html(g.co)}</small></label>`).join('')}</div><p class="dim">What these forms have in common is filled in. Only the gaps are left.</p>`, { ok: 'Open it' }); if (!v?.to?.length) return;
  const jobs = v.to.map((id) => { const g = formBy(id), j = carry(f, job, g); j.changed = Date.now(); return [g, j]; }); for (const [, j] of jobs.slice(1)) { EF.drafts.unshift(j); await keep('drafts', j); } await openJob(...jobs[0]); changedJob(); if (jobs.length > 1) note(`${plural(jobs.length - 1, 'more form')} waiting under Not finished`);
}

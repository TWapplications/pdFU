/* ---------- customers while filling in: new ones keep themselves, the recent ones first, a whole address pasted, finished sections folded ---------- */
// what was typed for a section, as an entry of its list
function typedRow(f, job, s) {
  const l = listBy(s.list), n = nameField(s), name = n ? textOf(f, job, n).trim() : '', more = job.more?.[s.id], r = { id: uid(), ...(more && low(more.name) === low(name) ? more.row : {}) }, left = {};
  for (const x of fieldsOf(f)) if (x.tpl && (x.src || secOf(f, x.k).id) === s.id && !x.multi) for (const [c, v] of Object.entries(unmade(x.tpl, String(job.vals[x.k] ?? '').trim()))) { const col = colBy(l, c); if (col && v) r[col[0]] = v; else if (v && AD_PARTS.includes(kindOf(c))) left[kindOf(c)] = v; }
  const ac = kindCol(l, 'address'); if (ac && Object.keys(left).length) r[ac[0]] = tidy(`${r[ac[0]] || ''}, ${left.city || ''}, ${left.prov || ''}  ${left.postal || ''}`); return r;
}
const newName = (f, job, s) => { const l = listBy(s.list), x = l && nameField(s); return x && ruleOk(f, job, s.show) && !rowBy(l, job.picks[s.id]) ? textOf(f, job, x).trim() : ''; };
// printed, saved or copied: who isn't in the list yet goes in. Gives back what to say, and how to take it back
async function keepNew(f, job) {
  const made = []; for (const s of f.secs) {
    const name = newName(f, job, s); if (name.length < 2 || !/\p{L}/u.test(name) || job.notnew?.[s.id]) continue; const l = listBy(s.list), had = rowSaid(s, name); if (had) { job.picks[s.id] = had.id; continue; }
    const r = typedRow(f, job, s); if (!rowName(l, r)) continue; l.rows.push(r); if (s.only) s.only.push(r.id); job.picks[s.id] = r.id; await keep('lists', l); made.push([s, l, r]);
  }
  if (!made.length) return null; if (made.some(([s]) => s.only)) await keep('forms', f);
  return { text: made.length === 1 ? `${rowName(made[0][1], made[0][2])} added to ${made[0][1].name}` : `${made.map(([, l, r]) => rowName(l, r)).join(', ').replace(/, ([^,]*)$/, ' and $1')} added to your lists`, undo: async () => {
    for (const [s, l, r] of made) { l.rows = l.rows.filter((q) => q !== r); if (s.only) s.only = s.only.filter((id) => id !== r.id); await keep('lists', l); for (const j of new Set([job, EF.job, ...EF.past.filter((p) => p.id === job.id)])) if (j) for (const k in j.picks || {}) if (j.picks[k] === r.id) j.picks[k] = ''; (job.notnew ||= {})[s.id] = true; }
    if (formBy(f.id) === f) await keep('forms', f); const p = EF.past.find((q) => q.id === job.id); if (p) await keep('past', p); if (EF.view === 'fill') drawFill();
  } };
}
A.notnew = (b) => { const o = (EF.job.notnew ||= {}), id = b.dataset.id; mark('notnew'); if (o[id]) delete o[id]; else o[id] = true; changedJob(); };

/* the ones used last, first */
function recentRows(s, n = 5) {
  const f = EF.form, all = usable(s), ids = []; for (const p of EF.past) if (p.fid === f.id && p.picks?.[s.id]) ids.push(p.picks[s.id]); if (!ids.length) for (const p of EF.past) ids.push(...Object.values(p.picks || {}));
  return [...new Set(ids)].map((id) => all.find((r) => r.id === id)).filter(Boolean).slice(0, n);
}
function rowChoices(s, q = '') {                   // nothing typed: the recent ones, then the others, each under its heading
  const l = listBy(s.list), near = recentRows(s), rest = usable(s).filter((r) => !near.includes(r)), item = (r) => [{ t: rowName(l, r), sub: [r.more?.length ? r.moreT || 'Main' : '', l.cols.slice(1, 4).map((c) => r[c[0]]).filter(Boolean).join(', ')].filter(Boolean).join(': '), go: () => pickRow(s, r, r.more?.length ? '' : undefined) }, ...(r.more || []).map((m) => ({ t: rowName(l, r), sub: `${m.t || 'Another address'}: ${placeSays(l, m)}`, go: () => pickRow(s, r, m.id) }))];
  if (q) return matches([...near, ...rest], q, (r) => [...l.cols.map((c) => r[c[0]]), ...(r.more || []).map((m) => `${m.t} ${placeSays(l, m)}`)].join(' ')).flatMap(item);
  return near.length && rest.length ? [{ h: 'Recent' }, ...near.flatMap(item), { h: `All others in ${l.name}` }, ...rest.slice(0, 60).flatMap(item)] : [...near, ...rest].slice(0, 60).flatMap(item);
}
function fillClick(t) { if (pop.on || !t.matches?.('input[type=text][data-f]') || t.value) return; const x = fieldOf(t), s = x && secOf(EF.form, x.k); if (s && nameField(s) === x && usable(s).length) suggest(t, true); }

/* finished sections fold to one line once the customer is there */
const ADDRESS = ['address', 'city', 'postal', 'cityline'];
const blanks = (f, job, s) => (s.f || []).filter((x) => !['calc', 'made', 'fixed', 'page', 'tick'].includes(x.type) && showing(f, job, x) && !filled(f, job, x));
function finished(f, job, s) {
  if (s.body || !ruleOk(f, job, s.show) || missing(f, job, s).length || !s.f?.some((x) => !['calc', 'made', 'fixed', 'page', 'tick', 'sign'].includes(x.type))) return false; const l = listBy(s.list), r = l && rowBy(l, job.picks[s.id]), n = l && nameField(s); if (n && !r) return false;
  if (r?.more?.length && job.place?.[s.id] === undefined) return false;   /* which address is still to be chosen */
  return blanks(f, job, s).every((x) => r && x !== n && x.tpl && (x.src || s.id) === s.id && !ADDRESS.includes(kindOf(x.label))) && !(r && diffs(f, job, s, r).length) && inside(f, job, s).every((q) => EF.fold[q.id] || finished(f, job, q));
}
// a section that waits for a choice opens right under it, unless it is told to keep its own place
function homeOf(f, job, s) { if (s.body || !s.show?.k || s.show.own) return null; const x = fieldBy(f, s.show.k), at = x && secOf(f, x.k); if (!at || at === s || x.type === 'calc' || !showing(f, job, x)) return null; for (let q = at, n = 0; q && n < 9; n++) { if (q === s) return null; const y = q.show?.k && !q.show.own && !q.body && fieldBy(f, q.show.k); q = y && secOf(f, y.k); } return x; }
const inside = (f, job, s) => f.secs.filter((q) => q !== s && ruleOk(f, job, q.show) && s.f?.includes(homeOf(f, job, q)));
// the ones that collapse by a choice: only when the choice changes, so a click on one stays as it is
function softFold(f, job) { for (const s of f.secs) if (s.show?.soft && s.show.k) { const on = ruleSays(f, job, s.show); if (EF.soft[s.id] !== on) { EF.soft[s.id] = on; EF.fold[s.id] = !on; } } }
A.foldall = (shut) => { const f = EF.form; EF.wide = shut ? {} : Object.fromEntries(f.secs.map((s) => [s.id, true])); EF.held = new Set(); EF.tidied = new Set(); for (const s of f.secs) { EF.fold[s.id] = shut; if (!shut) EF.held.add(s.id); } drawFill(); };
function foldDone(f, job) { if (job.done) return; for (const s of [...f.secs.filter((q) => homeOf(f, job, q)), ...f.secs.filter((q) => !homeOf(f, job, q))]) if (!EF.fold[s.id] && !s.stay && !few(s) && !EF.held?.has(s.id) && finished(f, job, s)) { EF.fold[s.id] = true; (EF.tidied ||= new Set()).add(s.id); } }
function unfoldOpen(f, job) { for (const id of EF.tidied || []) { const s = secBy(f, id); if (s && EF.fold[id] && !finished(f, job, s)) { EF.fold[id] = false; EF.tidied.delete(id); } } }
function openSec(id) { const f = EF.form, x = homeOf(f, EF.job, secBy(f, id)); if (x && EF.fold[secOf(f, x.k).id]) openSec(secOf(f, x.k).id); EF.fold[id] = false; EF.tidied?.delete(id); (EF.held ||= new Set()).add(id); }

/* a section with only some of its boxes: the others are behind Show more, and open by themselves for a company that isn't in the list yet */
const firstOf = (s) => { const l = s.f.filter((x) => s.first?.includes(x.k)); return l.length ? l : [nameField(s) || s.f[0]].filter(Boolean); };
const few = (s) => !!s.first && !s.body && s.f?.length > firstOf(s).length;
const tucked = (f, job, s) => { if (!few(s) || EF.wide?.[s.id]) return []; const on = firstOf(s), home = new Set(f.secs.filter((q) => q !== s && ruleOk(f, job, q.show)).map((q) => homeOf(f, job, q))); return s.f.filter((x) => !on.includes(x) && !home.has(x) && ruleOk(f, job, x.show)); };
const bare = (f, job, s) => tucked(f, job, s).filter((x) => !['calc', 'made', 'fixed', 'page', 'tick'].includes(x.type) && !filled(f, job, x));
const wantsMore = (f, job, s) => !job.done && !!(newName(f, job, s) ? bare(f, job, s).length : nameField(s) && filled(f, job, nameField(s)) && bare(f, job, s).some((x) => x.req));
const widen = (id, on = true) => { (EF.wide ||= {})[id] = on; };
A.wide = (b) => { const s = secBy(EF.form, b.dataset.id), on = !EF.wide?.[s.id], to = on && tucked(EF.form, EF.job, s)[0]; widen(s.id, on); drawFill(); if (to && b.matches(':focus-visible, :focus')) $e(`.ef-left [data-x="${to.k}"] :is(input:not([type=checkbox]), textarea)`)?.focus({ preventScroll: true }); };
const moreHtml = (f, job, s) => {
  if (!few(s)) return ''; const l = tucked(f, job, s), n = nameField(s), mis = !n || filled(f, job, n) ? l.filter((x) => x.req && !filled(f, job, x)).length : 0; if (!l.length && !EF.wide?.[s.id]) return '';
  return `<div class="ef-more"><button type="button" class="b s mo${l.length ? '' : ' on'}" data-a="wide" data-id="${s.id}" aria-expanded="${!l.length}">${l.length ? 'Show more' : 'Show less'}${I.down}</button>${mis ? `<span class="mis">${mis} to fill in</span>` : ''}<span class="dim" data-tuck="${s.id}">${html(tuckSum(f, job, s))}</span></div>`;
};
const tuckSum = (f, job, s) => tucked(f, job, s).filter((x) => !['tick', 'sign'].includes(x.type)).map((x) => textOf(f, job, x).replace(/\n/g, ', ')).filter(Boolean).join(', ');

/* a name and address copied from an email, pasted in one go */
const PT_PHONE = /(?:\+\d{1,3}[\s().-]{0,2})?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,4}(?:\s*(?:x|ext\.?|extension)\s*\d+)?|(?<!\d)\d{10}(?!\d)/gi, PT_MAIL = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
const PT_LABEL = /^(?:(?:ship|deliver|sold|bill|send)(?:ping|y|ed)?(?: to| from| address)?|consignee|shipper|customer|company(?: name)?|name|(?:street |mailing |delivery |shipping )?address|location|city|town|province|prov|state|(?:postal|zip)(?: code)?|postcode|country)\s*(?::|[-–]\s)\s*/i, PT_WHO = /^(?:attn\.?|attention|att|contact(?: person| name)?|c\/o)\s*[:.\-–]?\s+/i, PT_TEL = /(?:^|[\s,;|(])(?:tele?(?:phone)?|ph(?:one)?|cell|mobile|office|main|direct|fax|e-?mail|[tpfmeco])\.?\s*(?:no\.?|number|#)?\s*[:.\-–]?\s*$/i;
const PT_FIRM = /\b(?:inc|ltd|limited|llc|l\.l\.c|corp(?:oration)?|co|company|lp|llp|ulc|gmbh|plc|group|industries|enterprises|services|supply|steel|metals?|manufacturing|mfg|fabricat\w+|logistics|freight|transport|trucking|construction|energy|pipe(?:line)?s?|pumps?|cranes?|valves?|tools?|tooling|machin(?:e|es|ery|ing)|equipment|drilling|welding|oilfield|rentals?|contract(?:ing|ors?)|systems|solutions|products|foundry|brothers|bros|international|hydraulics?|electric(?:al)?|mechanical|petroleum|university|technolog(?:y|ies))\b\.?/i, PT_DEPT = /^(?:shipping|receiving|shipping (?:and|&|\/) receiving|receiver|warehouse|stores|purchasing|accounts payable|(?:main )?office|head office|loading dock)$/i, PT_PERSON = /^(?:(?:mr|mrs|ms|dr)\.? )?\p{Lu}[\p{L}'’-]+(?: \p{Lu}\.?)?(?: \p{Lu}[\p{L}'’-]+){1,2}$/u;
const streetIn = (t) => roadIn(t) || AD_UNIT.test(t) || /^#?\d+[\w-]*,?\s+\p{L}/u.test(t) || /\p{L}\.?\s\d{1,4}\s?[a-z]?$/iu.test(t);
function readParty(text) {
  const flat = !/[\r\n\t]/.test(text.trim()), out = { name: '', phone: '', fax: '', email: '', contact: '', rest: [] }; let L = text.replace(/\u00a0/g, ' ').split(flat ? /,\s*/ : /[\r\n\t]+/).map((t) => t.replace(/^[\s>•*·|,;-]+|[\s|,;<-]+$/g, '').replace(/\s+/g, ' ')).filter(Boolean); const people = [];
  L = L.flatMap((t, i) => {
    let fax = false, cut = false; t = t.replace(PT_LABEL, ''); const trim = (q) => q.replace(PT_TEL, '').replace(/[\s,;:|<>()–-]+$/, ''), who = PT_WHO.exec(t); if (who) t = t.slice(who[0].length);
    t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, () => { cut = true; return '\n'; }).replace(PT_MAIL, (m) => { out.email ||= m; cut = true; return '\n'; }); t = t.replace(PT_PHONE, (m, at, all) => { const before = (typeof at === 'number' ? all : '').slice(0, at); fax = /\bf(?:ax)?\b\.?\s*(?:no\.?|number|#)?\s*[:.\-–]?\s*$/i.test(before); if (m.replace(/\D/g, '').length < 9) return m; if (fax) out.fax ||= m.trim(); else out.phone ||= m.trim(); cut = true; return '\n'; });
    if (cut) t = t.split('\n').map((q) => trim(q.replace(/^[\s,;:|<>()–-]+/, ''))).filter((q) => q && !/^(?:x|ext)/i.test(q)).join(' '); if (!t) return []; if (who) { people.unshift(t); return []; } if (cut && i && PT_PERSON.test(t) && !PT_FIRM.test(t)) { people.push(t); return []; } return [t];
  });
  // where the street starts, and the shortest stretch from there with a postal code (then any that can be read)
  let best = null; const starts = [1, 2, 3, 0, 4].filter((k) => k < L.length && streetIn(L[k])); for (const want of [true, false]) { for (const k of starts) { for (let e = k + 1; e <= L.length && !best; e++) { const p = addressParts(L.slice(k, e).join(', ')); if (p && (want ? p.postal && (p.city || p.line) : p.prov || p.country)) best = { k, e, p }; } if (best) break; } if (best) break; }
  if (best && L[best.e] && new RegExp(`^(?:${AD_LAND})\\.?$`, 'i').test(L[best.e])) { const p = addressParts(L.slice(best.k, best.e + 1).join(', ')); if (p) best = { ...best, e: best.e + 1, p }; }
  // nothing with a postal code or a province that is known: the line that looks like "City, something" is the city, and the one above it the street
  if (!best && !flat && L.length > 2) { const e = L.findIndex((t, i) => i > 1 && /^[^,\d]{2,40},\s*\S/.test(t) && !PT_FIRM.test(t)); if (e > 1) { best = { k: e - 1, e: e + 1, p: { address: L[e - 1], city: L[e], prov: '', postal: '', country: '' } }; out.unsure = true; } }
  const top = best ? L.slice(0, best.k) : L.slice(0, 1), firm = top.find((t) => PT_FIRM.test(t)) || (PT_DEPT.test(top[0] || '') && !/\d/.test(top[1] || '1') ? top[1] : ''); if (!flat && firm && top.indexOf(firm) === 1 && (PT_PERSON.test(top[0]) || PT_DEPT.test(top[0]) || /^\W*(contact )?name\W*$/i.test(top[0]))) people.unshift(top.shift());   /* who stands above the company is the contact */ out.name = flat ? top.join(', ') : firm || top[0] || ''; if (!flat) for (const t of top) if (t !== out.name) { if (PT_PERSON.test(t) && !PT_FIRM.test(t)) people.push(t); else if (best && /\d/.test(t) && top.indexOf(t) > top.indexOf(out.name)) best.p.address = `${t}, ${best.p.address}`; else out.rest.push(t); }
  out.contact = people.shift() || ''; out.rest.push(...people); if (best) { out.at = best.p; out.rest.push(...L.slice(best.e)); } else out.loose = L.slice(1).join(', '); return out;
}
function pasteParty(e, t, txt) {
  const f = EF.form, job = EF.job, x = fieldOf(t), s = x && secOf(f, x.k); if (!s?.f || s.body) return false; const l = listBy(s.list), n = (l && nameField(s)) || s.f.find((q) => kindOf(q.label) === 'company'), street = kindOf(x.label) === 'address'; if (x !== n && !street) return false;
  const lines = txt.trim().split(/[\r\n\t]+/).filter((q) => q.trim()).length, p = readParty(txt); if (lines < 2 && !(x === n && p.at?.postal && p.name)) return false; if (!p.at && x !== n) return false; e.preventDefault(); mark('party' + Date.now()); pop.close();
  const keepName = x !== n && n && String(job.vals[n.k] || '').trim(), name = keepName || p.name, has = l && name ? rowSaid(s, name) : null, row = l ? { ...(has || {}), id: '' } : null, got = { phone: p.phone, fax: p.fax, email: p.email, contact: p.contact }, placed = new Set();
  if (row) {
    if (name) row[l.cols[0][0]] = name; for (const k in got) { const c = kindCol(l, k); if (c && got[k]) { row[c[0]] = got[k]; placed.add(k); } }
    if (p.at) { const own = AD_PARTS.some((k) => kindCol(l, k)), ac = kindCol(l, 'address'); for (const k of [...AD_PARTS, 'country', 'address2']) { const c = kindCol(l, k); if (c) row[c[0]] = p.at[k] || ''; } if (ac) row[ac[0]] = own ? p.at.address : tidy(`${p.at.address}, ${cityLine(p.at)}`); }
    const made1 = { vals: {}, picks: {} }; fillFrom(f, made1, s, row); for (const [k, v] of Object.entries(made1.vals)) { const q = fieldBy(f, k); if (q === n ? name : (Array.isArray(v) ? v.some(Boolean) : v)) job.vals[k] = v; else if (p.at && tags(q.tpl || '').some((w) => [...ADDRESS, ...AD_PARTS, 'address2', 'country'].includes(kindOf(w)))) job.vals[k] = v; }
    if (p.at) for (const q of s.f) { const w = tags(q.tpl || ''); if (w.length > 1 && w.every((k) => AD_PARTS.includes(kindOf(k)))) job.vals[q.k] = cityLine(p.at); }
    job.picks[s.id] = has?.id || ''; if (!has) (job.more ||= {})[s.id] = { name, row: { ...row, id: uid() } };
  } else if (n && name) job.vals[n.k] = name;
  // the boxes that no list fills: by their names
  const at = {}; for (const q of s.f) { const k = kindOf(q.label); if (k && !(q.tpl && row) && q !== n && ['text', 'area', undefined].includes(q.type) && !q.multi) at[k] ||= q; } for (const k in got) if (got[k] && at[k]) { job.vals[at[k].k] = got[k]; placed.add(k); }
  if (p.at && at.address) { const apart = new Set(Object.keys(at)), any = at.cityline || AD_PARTS.some((k) => at[k]); job.vals[at.address.k] = any ? p.at.address : tidy(`${p.at.address}, ${cityLine(p.at)}`); if (at.cityline) job.vals[at.cityline.k] = cityLine(p.at); else for (const k of [...AD_PARTS, 'country']) if (at[k]) job.vals[at[k].k] = spread(p.at, k, apart); }
  const box = s.f.find((q) => q !== n && kindOf(q.label) === 'address'); if (!p.at && p.loose && box && !String(job.vals[box.k] || '').trim()) { job.vals[box.k] = p.loose; p.loose = ''; }
  const out = [...p.rest, ...Object.keys(got).filter((k) => got[k] && !placed.has(k)).map((k) => got[k]), ...(!p.at && p.loose ? [p.loose] : [])]; if (keepName && p.name && low(p.name) !== low(keepName)) out.unshift(p.name); pasteParty.out = out;
  changedJob(); drawFill(); afterSec(s); note(out.length ? `Filled in. Left out: ${out.join('; ').slice(0, 120)}` : p.at && !p.unsure ? 'Each part went to its own box' : p.at ? 'Check the address: it could not be read for certain' : 'Check the address: it could not be split', false, () => undoFill()); return true;
}
// on to the next empty box: in this section, then below it, then anywhere
function afterSec(s, inside = true) {
  const all = boxes(), sec = $e(`.ef-sec[data-sec="${s.id}"]`), gap = (i) => !i.value && !i.closest('[data-x]')?.querySelector('.hint [type=checkbox]:checked'), below = all.filter((i) => sec && sec.compareDocumentPosition(i) & 4 && !sec.contains(i));
  const t = (inside && all.find((i) => sec?.contains(i) && gap(i))) || below.find(gap) || below[0] || all.find(gap); if (!t) return; t.focus({ preventScroll: true }); t.closest('.ef-sec').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

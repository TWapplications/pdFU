/* Easy forms: forms you keep in pdFU and fill in on a clean page. This part of pdFU stays packed away until its
   button is clicked (see loadForms in app.js), so opening a PDF is as fast as without it.

   A form (EF.forms) is a PDF pdFU keeps a copy of, plus the clean page for it:
     { id, name, co, hash, secs: [section], main, file, copies, … }
     section  { id, t, list, start, shut, show, f: [field] } or, for lines, { id, t, body: { kind, cols, sets, … } }
     field    { k, label, w, type, tpl, src, auto, own, req, show, at: [spot], … }
     spot     { f: name of a field in the PDF, part, v, x } or { id, p, r: [x0, y0, x1, y1], … } for a place we add a field to
   A page being filled in is a job: { id, form, vals, picks, items, to }. What gets printed is worked out by printed(). */
const EF = { el: null, on: false, view: 'home', tab: 'forms', q: '', forms: [], lists: [], sets: [], starts: [], drafts: [], past: [], kv: {}, form: null, job: null, sel: '', undo: [], redo: [], open: { f: '', s: '', tab: 'basic' }, rev: 0 };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o)));
const html = (t) => esc(t ?? '').replace(/'/g, '&#39;');
const low = (t) => String(t ?? '').trim().toLowerCase();
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`;
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoDay = (plus = 0, work = false) => { const d = new Date(); if (!work) d.setDate(d.getDate() + plus); else for (let n = Math.abs(plus), by = plus < 0 ? -1 : 1; n;) { d.setDate(d.getDate() + by); if (d.getDay() % 6) n--; } return isoOf(d); };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function dateIn(fmt, iso) {                       // 2027-01-04 in a form's own way of writing dates
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ''); if (!m) return iso || '';
  const d = new Date(+m[1], m[2] - 1, +m[3]), t = { yyyy: m[1], yy: m[1].slice(2), mmmm: MONTHS[d.getMonth()], mmm: MONTHS[d.getMonth()].slice(0, 3), mm: m[2], m: +m[2], dddd: DAYS[d.getDay()], ddd: DAYS[d.getDay()].slice(0, 3), dd: m[3], d: +m[3] };
  return (fmt || 'mmm d, yyyy').replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d/gi, (k) => t[k.toLowerCase()]);
}
function isoFrom(t) {                             // a date someone typed or pasted, as 2027-01-04 ('' when it isn't one that reads one way)
  t = String(t || '').trim(); let m; if (/^\d{4}-\d\d-\d\d$/.test(t)) return t;
  if ((m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(t))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/i.exec(t)) || (m = /^(\d{1,2})[ -]([a-z]{3,9})\.?(?:[ ,-]+(\d{4}))?$/i.exec(t))) { const a = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]], k = MONTHS.findIndex((n) => n.slice(0, 3).toLowerCase() === a[0].slice(0, 3).toLowerCase()); return k < 0 ? '' : `${m[3] || new Date().getFullYear()}-${pad(k + 1)}-${pad(a[1])}`; }
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)) && (+m[1] > 12 || +m[2] > 12 || m[1] === m[2])) return +m[1] > 12 ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  return '';
}
const numOf = (t) => { const s = String(t ?? '').replace(/[,\s$€£]|lbs?\.?$|kgs?\.?$/gi, ''), n = parseFloat(s); return Number.isFinite(n) ? n : 0; };
const numText = (n, dec = null) => { if (!Number.isFinite(n)) return ''; const r = dec === null || dec === '' ? Math.round(n * 100) / 100 : n; return r.toLocaleString('en-CA', dec === null || dec === '' ? { maximumFractionDigits: 2 } : { minimumFractionDigits: +dec, maximumFractionDigits: +dec }); };

/* ---------- kept on this computer: a database of its own ---------- */
const KEPT = ['forms', 'lists', 'sets', 'starts', 'drafts', 'past'], LOOSE = ['pdfs', 'defs', 'kv'];
let dbOpen = null, chan = null;
function db() {
  return (dbOpen ||= new Promise((ok, fail) => {
    const r = indexedDB.open('pdfu-forms', 1);
    r.onupgradeneeded = () => { KEPT.forEach((s) => r.result.createObjectStore(s, { keyPath: 'id' })); LOOSE.forEach((s) => r.result.createObjectStore(s)); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbOpen = null; }; r.result.onclose = () => { dbOpen = null; }; ok(r.result); };
    r.onerror = () => { dbOpen = null; fail(r.error); };
  }));
}
async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((ok, fail) => { const t = d.transaction(stores, mode), out = {}; fn(t, out); t.oncomplete = () => ok(out); t.onerror = t.onabort = () => fail(t.error || new Error('not saved')); });
}
const wrote = () => { chan?.postMessage('changed'); };
async function keep(store, v, key) {              // to the disk; when that fails it is said, and what is on the screen stays
  try { await tx([store], 'readwrite', (t) => { key === undefined ? t.objectStore(store).put(clone(v)) : t.objectStore(store).put(v, key); }); wrote(); return true; }
  catch (e) { console.error(e); note(e.name === 'QuotaExceededError' ? 'Not saved: the disk is full' : 'Could not save that on this computer', true); return false; }
}
const drop = (store, id) => tx([store], 'readwrite', (t) => { t.objectStore(store).delete(id); }).then(wrote).catch((e) => console.error(e));
const get = async (store, key) => (await tx([store], 'readonly', (t, o) => { const r = t.objectStore(store).get(key); r.onsuccess = () => { o.v = r.result; }; })).v;
const soon = new Map();
function keepSoon(store, v) { const k = store + v.id; clearTimeout(soon.get(k)?.t); soon.set(k, { t: setTimeout(() => { soon.delete(k); keep(store, v); }, 400), go: () => keep(store, v) }); }
const keepNow = async () => { const l = [...soon.values()]; soon.clear(); l.forEach((s) => clearTimeout(s.t)); await Promise.all(l.map((s) => s.go())); };
const setKv = (k, v) => { EF.kv[k] = v; return keep('kv', v, k); };
async function loadAll() {
  const o = await tx([...KEPT, 'kv'], 'readonly', (t, out) => {
    for (const s of KEPT) { const r = t.objectStore(s).getAll(); r.onsuccess = () => { out[s] = r.result; }; }
    const a = t.objectStore('kv').getAllKeys(), b = t.objectStore('kv').getAll(); a.onsuccess = () => { out.keys = a.result; }; b.onsuccess = () => { out.vals = b.result; };
  });
  for (const s of KEPT) EF[s] = o[s];
  EF.kv = Object.fromEntries(o.keys.map((k, i) => [k, o.vals[i]]));
  EF.lists.sort((a, b) => (a.at || 0) - (b.at || 0)); EF.sets.sort((a, b) => (a.at || 0) - (b.at || 0)); EF.past.sort((a, b) => (b.when || '').localeCompare(a.when || '')); EF.drafts.sort((a, b) => (b.changed || 0) - (a.changed || 0));
}
const cfg = () => (EF.kv.cfg ||= {});
const saveCfg = (o) => setKv('cfg', Object.assign(cfg(), o));
async function hashOf(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join(''); }

/* ---------- lists: customers, carriers, parts… ---------- */
const listBy = (id) => EF.lists.find((l) => l.id === id), nameCol = (l) => l.cols[0][0], colBy = (l, label) => l?.cols.find((c) => low(c[1]) === low(label));
const rowName = (l, r) => r?.[nameCol(l)] || '';
const rowBy = (l, id) => l?.rows.find((r) => r.id === id), rowNamed = (l, name) => (low(name) ? l?.rows.find((r) => low(rowName(l, r)) === low(name)) : undefined);
const tags = (t) => [...String(t || '').matchAll(/\{([^{}]+)\}/g)].map((m) => m[1].trim());
const tidy = (t) => t.replace(/[ \t]*,(?=\s*(,|$))/gm, '').replace(/^[\s,–-]+|[\s,–-]+$/g, '').replace(/,\s*,/g, ',').replace(/ {3,}/g, '  ');
const made = (l, row, t, apart = null) => (tags(t).length ? tidy(t.replace(/\{([^{}]+)\}/g, (m, n) => detailOf(l, row, n.trim(), apart))) : t);
// an address kept on one line, for a form that asks for the street, the city, the province and the postal code apart
const AD_PARTS = ['city', 'prov', 'postal'], kindCol = (l, k) => l?.cols.find((c) => kindOf(c[1]) === k);
const AD_PROV = 'AB|BC|MB|NB|NL|NF|NS|NT|NU|ON|PE|PEI|QC|PQ|SK|YT|Alberta|Alta|British Columbia|Manitoba|Man|New Brunswick|Newfoundland and Labrador|Newfoundland|Nova Scotia|Northwest Territories|Nunavut|Ontario|Ont|Prince Edward Island|Quebec|Québec|Que|Saskatchewan|Sask|Yukon', AD_STATE = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
const AD_ROAD = /(?:\b(?:street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|way|crescent|cres|lane|ln|court|crt|ct|place|pl|trail|tr|close|gate|parkway|pkwy|circle|cir|row|square|sq|bay|loop|terrace|terr|heights|hts|green|grove|landing|link|mews|park|point|pt|rise|view|freeway|plaza|centre|center)\b\.?|\b(?:highway|hwy|range road|rge rd|rr|township road|twp rd|p\.? ?o\.? box|box|route|rte)\s*#?\d+\w?\b)(?:\s+(?:n\.?[ew]\.?|s\.?[ew]\.?|north|south|east|west|[nsew])(?=[\s,]|$))?/gi;
function addressParts(t) {                        // "1800 Railway Ave, Regina, SK S4P 0C3" in its parts; null when it isn't clear
  let s = String(t || '').replace(/\s*[\r\n;]+\s*/g, ', ').replace(/[ \t]+/g, ' ').replace(/(,\s*)+/g, ', ').replace(/^[,\s]+|[,\s]+$/g, ''), postal = '', prov = ''; if (!s) return null;
  const cut = (q) => q.replace(/[\s,–-]+$/, ''); s = cut(s.replace(/[\s,]+(canada|u\.?s\.?a\.?|united states( of america)?)\.?$/i, ''));
  const ca = /[\s,(]+([A-Z]\d[A-Z])[\s-]?(\d[A-Z]\d)\)?(?=[\s,]|$)/i.exec(s); if (ca) { postal = `${ca[1]} ${ca[2]}`.toUpperCase(); s = cut(s.slice(0, ca.index) + s.slice(ca.index + ca[0].length)); }
  else { const us = new RegExp(`\\b(${AD_STATE})\\.?[\\s,]+(\\d{5}(?:-\\d{4})?)$`, 'i').exec(s); if (us) { postal = us[2]; s = cut(s.slice(0, us.index + us[1].length)); } }
  s = cut(s.replace(/[\s,]+(canada)\.?$/i, '')); const p = new RegExp(`[\\s,(]+(${AD_PROV}${postal && !ca ? `|${AD_STATE}` : ''}|B\\.C|N\\.B|N\\.S|P\\.E\\.I|N\\.W\\.T)\\.?\\)?$`, 'i').exec(s);
  if (p) { prov = p[1].replace(/\./g, ''); if (prov.length < 4 && !/^(man|ont|que)$/i.test(prov)) prov = prov.toUpperCase(); s = cut(s.slice(0, p.index)); }
  let street = '', city = ''; const at = s.lastIndexOf(','), last = s.slice(at + 1).trim();
  if (at > 0 && !/\d/.test(last) && !/^(unit|suite|ste|floor|bay|building|bldg)\b/i.test(last)) { street = cut(s.slice(0, at)); city = last; }
  else { const all = [...s.matchAll(AD_ROAD)].filter((m) => m.index > 0 || /\d/.test(m[0])), ok = all.filter((m, i) => { const r = s.slice(m.index + m[0].length); return /^\s*\S/.test(r) && !/\d/.test(r) && !(i && /^st\b/i.test(m[0])); }), m = ok.at(-1); if (m) { street = cut(s.slice(0, m.index + m[0].length)); city = s.slice(m.index + m[0].length).replace(/^[\s,]+/, ''); } }
  if (!street || !city || !(postal || prov || /\d/.test(street))) return null; return { address: street, city, prov, postal };
}
// apart: which of the city, the province and the postal code the form has places for
const apartOf = (f, s) => { const has = new Set(); for (const x of fieldsOf(f)) if (x.tpl && (x.src || secOf(f, x.k).id) === s.id) for (const t of tags(x.tpl)) if (AD_PARTS.includes(kindOf(t))) has.add(kindOf(t)); return has.size ? has : null; };
const oneLine = (l, row, apart) => { const c = apart && row && kindCol(l, 'address'); return c && row[c[0]] && !AD_PARTS.some((k) => row[kindCol(l, k)?.[0]]) ? addressParts(row[c[0]]) : null; };
function spread(p, k, apart) { return k !== 'city' ? p[k] : tidy([p.city, apart.has('prov') ? '' : p.prov].filter(Boolean).join(', ') + (apart.has('postal') || !p.postal ? '' : `  ${p.postal}`)); }     // what has no box of its own goes along with the city
function detailOf(l, row, n, apart) { const v = row?.[colBy(l, n)?.[0]] ?? '', k = apart && kindOf(n); if (k !== 'address' && !AD_PARTS.includes(k)) return v; const p = oneLine(l, row, apart); return p && (k !== 'address' || v) ? spread(p, k, apart) : v; }
function unmade(t, v) {                           // the other way: "Regina, SK  S4P 0C3" back into its details
  const names = tags(t); if (!names.length) return {}; if (names.length === 1 && t.trim() === `{${names[0]}}`) return { [names[0]]: v };
  const re = new RegExp('^\\s*' + t.split(/\{[^{}]+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('(.*?)') + '\\s*$'), m = re.exec(v) || (/^\s*(.*?)\s*,\s*([A-Za-z]{2})\.?\s+([A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d|\d{5}(?:-\d{4})?)\s*$/.exec(v));
  return m && m.length === names.length + 1 ? Object.fromEntries(names.map((n, i) => [n, m[i + 1].trim()])) : {};
}
const usable = (s, l = listBy(s.list)) => (l ? l.rows.filter((r) => rowName(l, r) && (!s.only || s.only.includes(r.id))) : []);

/* ---------- a form's parts ---------- */
const fieldsOf = (f) => f.secs.flatMap((s) => s.f || []), fieldBy = (f, k) => fieldsOf(f).find((x) => x.k === k), secOf = (f, k) => f.secs.find((s) => s.f?.some((x) => x.k === k)), secBy = (f, id) => f.secs.find((s) => s.id === id);
const labelled = (f, name) => fieldsOf(f).find((x) => low(x.label) === low(name)) || (/\./.test(name) ? (() => { const [a, ...b] = name.split('.'), s = f.secs.find((q) => low(q.t) === low(a)); return s?.f?.find((x) => low(x.label) === low(b.join('.'))); })() : undefined);
const nameField = (s) => { const l = listBy(s?.list); return l && s.f.find((x) => (!x.src || x.src === s.id) && low(x.tpl || '').startsWith(`{${low(l.cols[0][1])}}`)); };
// the entry that was typed in a section's name box: by its name, or as the whole box says it
const rowSaid = (s, v) => { const l = listBy(s.list), x = nameField(s); return rowNamed(l, v) || (x && low(v) ? l.rows.find((r) => low(made(l, r, x.tpl)) === low(v)) : undefined); };
const mainSec = (f) => secBy(f, f.main) || f.secs.find((s) => s.list && s.start !== 'last' && !rowBy(listBy(s.list), s.start) && nameField(s)) || f.secs.find((s) => s.list && nameField(s));
const choices = (x) => (x.list ? (listBy(x.list)?.rows || []).map((r) => rowName(listBy(x.list), r)).filter(Boolean) : (x.opts || []).filter(Boolean));
const bodies = (f) => f.secs.filter((s) => s.body);
const jobItems = (job, s) => (job.items[s.id] ||= []);

/* ---------- sums, with the boxes' names in {brackets} ---------- */
// {Qty} * {Price}   sum({Weight})   round(sum({Total}) * 1.05, 2)   Nothing is ever run as code: the words are read one by one.
function sumOf(text, one, many) {
  const T = [...String(text || '').matchAll(/\s*(?:(\d+(?:\.\d+)?|\.\d+)|\{([^{}]+)\}|([a-z]+)|([-+*/(),%]))/giy)], used = T.reduce((n, m) => n + m[0].length, 0);
  if (!T.length || used !== String(text).trimEnd().length) return null; let i = 0;
  const is = (c) => T[i]?.[4] === c, eat = (c) => (is(c) ? (i++, true) : false), bad = () => { throw new Error('sum'); };
  const atom = () => {
    const t = T[i++] || bad();
    if (t[1]) { const n = +t[1]; return eat('%') ? n / 100 : n; } if (t[2]) return one(t[2].trim());
    if (t[4] === '-') return -atom(); if (t[4] === '(') { const v = add(); eat(')') || bad(); return v; }
    if (t[3]) {
      const fn = t[3].toLowerCase(); eat('(') || bad();
      if (['sum', 'count', 'avg', 'min', 'max'].includes(fn) && T[i]?.[2] && T[i + 1]?.[4] === ')') { const l = many(T[i][2].trim()); i += 2; if (l) { const n = l.map(numOf); return fn === 'count' ? l.filter((v) => String(v ?? '').trim()).length : fn === 'sum' ? n.reduce((a, b) => a + b, 0) : !n.length ? 0 : fn === 'avg' ? n.reduce((a, b) => a + b, 0) / n.length : Math[fn](...n); } i -= 2; }
      const a = [add()]; while (eat(',')) a.push(add()); eat(')') || bad();
      return fn === 'sum' ? a.reduce((x, y) => x + y, 0) : fn === 'min' || fn === 'max' ? Math[fn](...a) : fn === 'round' ? Math.round(a[0] * 10 ** (a[1] || 0)) / 10 ** (a[1] || 0) : fn === 'up' ? Math.ceil(a[0]) : fn === 'down' ? Math.floor(a[0]) : bad();
    }
    return bad();
  };
  const mul = () => { let v = atom(); for (;;) { if (eat('*')) v *= atom(); else if (eat('/')) { const d = atom(); v = d ? v / d : 0; } else return v; } };
  const add = () => { let v = mul(); for (;;) { if (eat('+')) v += mul(); else if (eat('-')) v -= mul(); else return v; } };
  try { const v = add(); return i === T.length && Number.isFinite(v) ? v : null; } catch (e) { return null; }
}
const colNamed = (f, name) => { for (const s of bodies(f)) for (const c of boxesOf(s)) if (low(c.label) === low(name)) return [s, c]; return null; };
// what can be typed on one line of a lines section: the columns of a table, or the {words} of the line sets on free lines
function boxesOf(s) { return s.body.kind === 'table' ? s.body.cols : [...new Set(setsFor(s).flatMap((t) => tags(t.text)))].map((w) => ({ k: w, label: w })); }
const setsFor = (s) => EF.sets.filter((t) => (t.kind === 'row') === (s.body.kind === 'table') && (s.body.sets ? s.body.sets.includes(t.id) : t.kind !== 'row' || setFits(s, t)));
const setFits = (s, t) => { const k = (t.rows || []).flatMap((r) => Object.keys(r).filter((c) => r[c])); return !k.length || k.filter((q) => colFor(s, q)).length > k.length / 2; };
// the column for a ready line's detail; a form with only a description takes the package there, and the other way round
function colFor(s, k) { const l = s.body.cols || [], by = (q) => l.find((c) => canon(c.label) === q), n = canon(k); return l.find((c) => low(c.label) === low(k)) || by(k) || by(n) || (n === 'package' ? by('desc') : n === 'desc' ? by('package') : undefined); }
const setBy = (id) => EF.sets.find((t) => t.id === id);

/* ---------- what each box says ---------- */
function ruleOk(f, job, r, deep = 0) {
  if (!r?.k || deep > 8) return true; const x = fieldBy(f, r.k); if (!x) return true;
  const v = showing(f, job, x, deep + 1) ? x.type === 'tick' ? (job.vals[x.k] === true ? 'yes' : 'no') : low(textOf(f, job, x, deep + 1)) : '', hit = r.op === 'any' ? !!v && v !== 'no' : (r.is || []).some((t) => low(t) === v);
  return r.op === 'isnt' ? !hit : hit;
}
const showing = (f, job, x, deep = 0) => ruleOk(f, job, x.show, deep) && ruleOk(f, job, secOf(f, x.k)?.show, deep);
function cased(x, t) {
  if (x.type === 'text' || x.type === 'area' || !x.type || x.type === 'next') {
    if (x.as === 'upper') return t.toUpperCase(); if (x.as === 'title') return t.replace(/(^|[\s/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
    if (x.as === 'postal') { const p = t.toUpperCase().replace(/\s+/g, ''); return /^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(p) ? p.slice(0, 3) + ' ' + p.slice(3) : t; }
    if (x.as === 'phone') { const d = t.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : t; }
  }
  return t;
}
function calcOf(f, job, x, deep = 0) {
  if (deep > 8) return null;
  return sumOf(x.sum, (n) => { const y = labelled(f, n); return y && y !== x ? (y.type === 'calc' ? calcOf(f, job, y, deep + 1) ?? 0 : numOf(textOf(f, job, y, deep + 1))) : 0; },
    (n) => { const c = colNamed(f, n); return c ? jobItems(job, c[0]).map((it) => boxText(c[0], it, c[1])) : null; });
}
function textOf(f, job, x, deep = 0) {            // as it is printed
  const v = job.vals[x.k];
  if (x.type === 'calc') { const n = calcOf(f, job, x, deep); return n === null || (!n && !x.zero) ? '' : (x.pre || '') + numText(n, x.dec) + (x.post || ''); }
  if (x.type === 'made') return deep > 8 ? '' : tidy(String(x.text || '').replace(/\{([^{}]+)\}/g, (m, n) => { const y = labelled(f, n.trim()); return y && y !== x ? textOf(f, job, y, deep + 1) : low(n) === 'form' ? f.name : low(n) === 'today' ? dateIn('', isoDay()) : ''; }));
  if (x.type === 'fixed') return x.text || ''; if (x.type === 'page') return '';
  if (x.type === 'date') return dateIn(x.df, v); if (x.type === 'tick') return v ? 'Yes' : '';
  if (x.type === 'time' && v && x.h12) { const [h, m] = v.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; }
  if (Array.isArray(v)) return v.map((t) => cased(x, String(t).trim())).filter(Boolean).join(x.sep || ', ');
  if (x.type === 'number' && v) return String(v).trim() && /^[\d,.\s$-]+$/.test(v) ? (x.pre || '') + (x.plain ? String(v).trim() : numText(numOf(v), x.dec)) + (x.post || '') : String(v);
  return cased(x, String(v ?? ''));
}
function boxText(s, it, c) {                      // one box of a line; a sum of the line itself when the column has one
  if (c.sum) { const n = sumOf(c.sum, (w) => { const o = s.body.cols.find((q) => low(q.label) === low(w)); return o && o !== c ? numOf(boxText(s, it, o)) : 0; }, () => null); return n ? numText(n, c.dec) : ''; }
  const v = it.v[c.k]; return v === true ? 'Yes' : String(v ?? '');
}
function partOf(t, part) {
  if (!part) return t; const d = t.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''), iso = isoFrom(t); let m;
  if (part === 'area') return d.length >= 10 ? d.slice(0, 3) : ''; if (part === 'rest') return d.length === 10 ? `${d.slice(3, 6)}-${d.slice(6)}` : t;
  if (part === 'year') return iso.slice(0, 4); if (part === 'year2') return iso.slice(2, 4); if (part === 'month') return iso.slice(5, 7); if (part === 'day') return iso.slice(8, 10);
  if (part === 'before') return t.split(',')[0].trim(); if (part === 'after') return t.split(',').slice(1).join(',').trim();
  if (part === 'first') return t.trim().split(/\s+/)[0] || ''; if (part === 'last') return t.trim().split(/\s+/).slice(1).join(' ');
  if (part === 'digits') return t.replace(/\D/g, ''); if ((m = /^(\d+)-(\d+)$/.exec(part))) return t.slice(m[1] - 1, +m[2]);
  return t;
}
const textWide = (t, size, bold) => { measureCtx.font = `${bold ? 'bold ' : ''}100px Arial, "Liberation Sans", Helvetica, sans-serif`; return measureCtx.measureText(t).width * size / 100; };
const spotName = (p) => p.f || 'ef_' + p.id;
// the size a text ends up at in a one-line box, which pdFU makes smaller rather than cut it off
function sizeIn(box, t) { const s = box.size || Math.min(12, (box.h || 14) * 0.72), w = textWide(t, 1, box.bold); return w ? Math.min(s, Math.max(1, (box.w || 100) - 4) / w) : s; }
const MIN_SIZE = 5.6;
function setLines(s, it) { const t = setBy(it.set); return (t?.text || '{Text}').split('\n').map((l) => tidy(l.replace(/\{([^{}]+)\}/g, (m, k) => it.v[k.trim()] ?? ''))).filter((l, i, a) => l || a.length === 1); }
function bodyLines(s, job) { const o = []; jobItems(job, s).forEach((it, n) => { if (n && s.body.gap) o.push(['', n]); setLines(s, it).forEach((t) => o.push([t, n])); }); return o; }
const filledRows = (s, job) => jobItems(job, s).filter((it) => s.body.cols.some((c) => c.k && !c.sum && String(it.v[c.k] ?? '').trim()));
const bodyRoom = (s, E) => (s.body.kind === 'table' ? Math.max(1, s.body.rows || 1) : s.body.lines || (() => { const b = E && s.body.at && E.box(spotName(s.body.at)); return b ? Math.max(1, Math.floor((b.h - 4) / ((b.size || 10) * 1.16))) : 20; })());
// every sheet of paper, as what each field of the PDF says. With more lines than fit, the form goes on onto another sheet.
function printed(f, job, E = null) {
  const sheets = [], small = [], moved = [], text = new Map(), notes = new Map(), box = (p) => E?.box(spotName(p));
  const need = Math.max(1, ...bodies(f).map((s) => { const n = s.body.kind === 'table' ? filledRows(s, job).length : bodyLines(s, job).length; return Math.ceil(n / bodyRoom(s, E)); }));
  for (const x of fieldsOf(f)) text.set(x.k, showing(f, job, x) ? textOf(f, job, x) : '');
  for (const x of fieldsOf(f)) if (x.over?.to && text.get(x.k) && fieldBy(f, x.over.to)) {
    const t = text.get(x.k), b = x.at?.[0] && box(x.at[0]); if (!job.to?.[x.k] && (!b || b.area || sizeIn(b, t) >= 7)) continue;
    notes.set(x.over.to, [...(notes.get(x.over.to) || []), `${x.label}: ${t}`]); text.set(x.k, x.over.say || 'See instructions'); moved.push(x.k);
  }
  for (const [k, l] of notes) text.set(k, [text.get(k), ...l].filter(Boolean).join('\n'));
  for (let n = 0; n < need; n++) {
    const m = new Map(), put = (p, t, x) => {
      const name = spotName(p); if (p.v !== undefined) { const on = low(p.v) === low(t); if (on) m.set(name, p.x ?? true); else if (!m.has(name)) m.set(name, p.f && p.x !== undefined ? '' : false); return; }
      t = partOf(t, p.part); const b = box(p); if (b?.max && t.length > b.max) { const tight = t.replace(/[\s-]/g, ''); if (b.comb || tight.length <= b.max) t = tight; }
      if (b && !b.area && t && sizeIn(b, t) < MIN_SIZE && !small.includes(x)) small.push(x); m.set(name, t);
    };
    for (const x of fieldsOf(f)) for (const p of x.at || []) {
      let t = text.get(x.k); const last = x.sheet === 'last' || (x.type === 'calc' && x.sheet !== 'all' && /\b(sum|count|avg|min|max)\s*\(/i.test(x.sum || ''));
      if (x.type === 'page') t = need > 1 || x.zero ? `${n + 1} of ${need}` : ''; else if (need > 1 && last && n < need - 1 && t) t = `See page ${need}`; else if (x.sheet === 'first' && n) t = '';
      if (x.type === 'tick' && p.v === undefined) { const on = showing(f, job, x) && job.vals[x.k] === true; const b = box(p); m.set(spotName(p), b && b.kind === 'text' ? (on ? 'X' : '') : on ? p.x ?? true : false); } else put(p, t || '', x);
    }
    for (const s of bodies(f)) {
      const on = ruleOk(f, job, s.show), N = bodyRoom(s, E);
      if (s.body.kind === 'table') { const l = on ? filledRows(s, job).slice(n * N, (n + 1) * N) : []; for (const c of s.body.cols) (c.at || []).forEach((p, r) => { if (!p) return; const it = l[r], t = it ? boxText(s, it, c) : ''; if (c.type === 'tick') m.set(spotName(p), t ? p.x ?? true : false); else put(p, c.as ? cased({ as: c.as, type: 'text' }, t) : c.type === 'number' && /^[1-9]\d{3,8}(\.\d+)?$/.test(t) && !box(p)?.max ? t.replace(/^\d+/, (n) => n.replace(/\B(?=(\d{3})+$)/g, ',')) : t, { label: c.label, k: s.id }); }); }
      else if (s.body.at) m.set(spotName(s.body.at), on ? bodyLines(s, job).slice(n * N, (n + 1) * N).map(([t]) => t).join('\n') : '');
    }
    sheets.push(m);
  }
  return { sheets, small, moved, text };
}

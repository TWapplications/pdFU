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
// 1 1/2 and 3/4 are what they say; anything else that isn't a plain number (12abc, 2x40) is pointed out before printing
const fracOf = (t) => { const m = String(t ?? '').trim().match(/^(-?)(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)(?!\s*[\d/])/); return m && +m[4] ? (m[1] ? -1 : 1) * (+(m[2] || 0) + m[3] / m[4]) : null; };
const UNITS = /^(%|["'°]|lbs?|kgs?|g|t|tons?|tonnes?|h|hrs?|hours?|min|ft|in|mm|cm|m|km|mi|miles?|pcs?|pieces?|ea|each|x|cad|usd|l|gal|m2|m3|sq ?ft|cu ?ft)?\.?$/i;
const oddNum = (t, x = {}) => { let s = String(t ?? '').trim(); if (!/\d/.test(s)) return false; for (const u of [x.pre, x.post]) if (u) s = s.replace(u.trim(), '').trim(); s = s.replace(/^(cad|usd|c)?\s*[$€£]\s*/i, '').replace(/^-\s*[$€£]/, '-'); const m = fracOf(s) !== null ? s.match(/^-?(?:\d+[\s-]+)?\d+\s*\/\s*\d+(.*)$/) : s.match(/^-?(?:\d{1,3}(?:[,\s]\d{3})+|\d+)?(?:\.\d*)?(.*)$/); return !m || !UNITS.test(m[1].trim().replace(/^-/, '')); };
const numOf = (t) => { const q = fracOf(t); if (q !== null) return q; const s = String(t ?? '').replace(/[,\s$€£]|lbs?\.?$|kgs?\.?$/gi, ''), n = parseFloat(s); return Number.isFinite(n) ? n : 0; };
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
// which PDFs the forms are made from, for the PDF side of pdFU: when one of them is changed and saved there, it offers to update its forms
const tellPdfs = () => { try { localStorage.setItem('quickpdf.easyPdfs.v1', JSON.stringify(EF.kv.cfg?.lock ? [] : EF.forms.map((f) => [f.hash, f.name]))); } catch (e) { /* only an offer less */ } };
async function keep(store, v, key) {              // to the disk; when that fails it is said, and what is on the screen stays
  try { await tx([store], 'readwrite', (t) => { key === undefined ? t.objectStore(store).put(clone(v)) : t.objectStore(store).put(v, key); }); wrote(); if (store === 'forms' || store === 'kv') setTimeout(tellPdfs); return true; }
  catch (e) { console.error(e); note(e.name === 'QuotaExceededError' ? 'Not saved: the disk is full' : 'Could not save that on this computer', true); return false; }
}
const drop = (store, id) => tx([store], 'readwrite', (t) => { t.objectStore(store).delete(id); }).then(() => { wrote(); if (store === 'forms') setTimeout(tellPdfs); }).catch((e) => console.error(e));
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
  EF.lists.sort((a, b) => (a.at || 0) - (b.at || 0)); EF.sets.sort((a, b) => (a.at || 0) - (b.at || 0)); EF.past.sort((a, b) => (b.when || '').localeCompare(a.when || '')); EF.drafts.sort((a, b) => (b.changed || 0) - (a.changed || 0)); await ownSets(); tidySigs(); tellPdfs();
}
const cfg = () => (EF.kv.cfg ||= {});
const saveCfg = (o) => setKv('cfg', Object.assign(cfg(), o));
async function hashOf(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join(''); }

/* ---------- lists: customers, carriers, parts… ---------- */
const listBy = (id) => EF.lists.find((l) => l.id === id), nameCol = (l) => l.cols[0][0], colBy = (l, label) => l?.cols.find((c) => low(c[1]) === low(label));
const rowName = (l, r) => r?.[nameCol(l)] || '';
const rowBy = (l, id) => l?.rows.find((r) => r.id === id), rowNamed = (l, name) => (low(name) ? l?.rows.find((r) => low(rowName(l, r)) === low(name)) : undefined);
const tags = (t) => [...String(t || '').matchAll(/\{([^{}]+)\}/g)].map((m) => m[1].trim());
const tidy = (t) => t.replace(/, {3,}(?=\S)/g, '  ').replace(/[ \t]*,(?=\s*(,|$))/gm, '').replace(/^[\s,–-]+|[\s,–-]+$/g, '').replace(/,\s*,/g, ',').replace(/ {3,}/g, '  ');
const made = (l, row, t, apart = null) => (apart?.has('line') && tags(t).length > 1 && tags(t).every((n) => AD_PARTS.includes(kindOf(n))) && oneLine(l, row, apart) ? cityLine(oneLine(l, row, apart)) : tags(t).length ? tidy(t.replace(/\{([^{}]+)\}/g, (m, n) => detailOf(l, row, n.trim(), apart))) : t);
// an address kept on one line, for a form that asks for the street, the city, the province and the postal code apart
const AD_PARTS = ['city', 'prov', 'postal'], kindCol = (l, k) => l?.cols.find((c) => kindOf(c[1]) === k);
const AD_PROV = 'AB|BC|MB|NB|NL|NF|NS|NT|NU|ON|PE|PEI|QC|PQ|SK|YT|Alberta|Alta|British Columbia|Manitoba|Man|New Brunswick|Newfoundland and Labrador|Newfoundland|Nova Scotia|Northwest Territories|Nunavut|Ontario|Ont|Prince Edward Island|Quebec|Québec|Que|Saskatchewan|Sask|Yukon|B\\.C|N\\.B|N\\.S|P\\.E\\.I|N\\.W\\.T';
const AD_STATE = 'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|PR|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|West Virginia|Virginia|Washington|Wisconsin|Wyoming';
const AD_SHIRE = 'England|Scotland|Wales|Northern Ireland|Bedfordshire|Berkshire|Buckinghamshire|Cambridgeshire|Cheshire|Cornwall|Cumbria|Derbyshire|Devon|Dorset|County Durham|East Sussex|West Sussex|Essex|Gloucestershire|Greater Manchester|Hampshire|Herefordshire|Hertfordshire|Kent|Lancashire|Leicestershire|Lincolnshire|Merseyside|Middlesex|Norfolk|Northamptonshire|Northumberland|Nottinghamshire|Oxfordshire|Shropshire|Somerset|Staffordshire|Suffolk|Surrey|Tyne and Wear|Warwickshire|West Midlands|Wiltshire|Worcestershire|(?:North|South|East|West) Yorkshire|Aberdeenshire|Fife|Co\\.? \\w+|County \\w+';
const AD_LAND = 'Canada|U\\.?S\\.?A\\.?|U\\.S\\.?|United States(?: of America)?|U\\.?K\\.?|United Kingdom|Great Britain|Ireland|Australia|New Zealand|Mexico|México|Germany|Deutschland|France|Spain|España|Italy|Italia|Portugal|Netherlands|The Netherlands|Holland|Nederland|Belgium|Luxembourg|Switzerland|Austria|Österreich|Denmark|Sweden|Norway|Finland|Iceland|Poland|Polska|Czech Republic|Czechia|Slovakia|Slovenia|Hungary|Romania|Bulgaria|Greece|Croatia|Serbia|Turkey|Türkiye|Ukraine|Estonia|Latvia|Lithuania|Israel|U\\.?A\\.?E\\.?|United Arab Emirates|Saudi Arabia|Qatar|Kuwait|Egypt|South Africa|Nigeria|Kenya|India|Pakistan|China|P\\.?R\\.? China|Hong Kong|Taiwan|Japan|South Korea|Korea|Republic of Korea|Singapore|Malaysia|Thailand|Vietnam|Indonesia|Philippines|Brazil|Brasil|Argentina|Chile|Colombia|Peru|Ecuador';
const AD_TURN = '(?:\\s+(?:n\\.?[ew]\\.?|s\\.?[ew]\\.?|[nsew])(?=[\\s,]|$))?', AD_ROAD = new RegExp(`(?:\\b(?:street|st|avenue|ave|road|rd|drive|dr|boulevard|blvd|way|crescent|cres|lane|ln|court|crt|ct|place|pl|trail|tr|parkway|pkwy|terrace|freeway|quay|esplanade)\\b\\.?|\\b(?:highway|hwy|range road|rge rd|rr|township road|twp rd|p\\.? ?o\\.? box|box|route|rte)\\s*#?\\d+\\w?\\b)${AD_TURN}`, 'gi');
const AD_ROAD2 = new RegExp(`\\b(?:close|gate|circle|cir|row|square|sq|bay|loop|terr|heights|hts|green|grove|landing|link|mews|park|point|pt|rise|view|plaza|centre|center|broadway|walk|wharf)\\b\\.?${AD_TURN}`, 'gi'), AD_UNIT = /^(unit|suite|ste|apt|floor|bay|building|bldg|warehouse|dock|door|lot|site|room|po box|p\.o\. box|box)\b/i, roadIn = (t) => t.search(AD_ROAD) >= 0;
function addressParts(t) {                        // "1800 Railway Ave, Regina, SK S4P 0C3" or "Hafenstraße 12, 20457 Hamburg" in its parts; null when it isn't clear
  let s = String(t || '').replace(/\s*[\r\n;]+\s*/g, ', ').replace(/[ \t\u00a0]+/g, ' ').replace(/(,\s*)+/g, ', ').replace(/^[,\s]+|[,\s]+$/g, ''), street = '', city = '', prov = '', postal = '', country = '', line = ''; if (!s) return null; let m;
  const cut = (q) => q.replace(/[\s,–-]+$/, ''), end = (re) => { const q = new RegExp(re, 'i').exec(s); if (q) s = cut(s.slice(0, q.index)); return q; }, land = () => { const q = end(`[\\s,]+\\(?(${AD_LAND})\\)?\\.?$`); if (q) country = q[1]; return q; };
  land(); const home = !country || /^canada$/i.test(country), states = /^u\.?\s?s|^united states/i.test(country);
  // what the country says by the look of its code, the clear ones first
  if (home && (m = /[\s,(]+([A-Z]\d[A-Z])[\s-]?(\d[A-Z]\d)\)?(?=[\s,]|$)/i.exec(s))) { postal = `${m[1]} ${m[2]}`.toUpperCase(); s = cut(s.slice(0, m.index) + s.slice(m.index + m[0].length)); if (!country) land(); }
  else if ((!country || states) && (m = end(`[\\s,]+(${AD_STATE})\\.?[\\s,]+(\\d{5}(?:-\\d{4})?)$`))) { prov = m[1]; postal = m[2]; }
  else if (m = end('[\\s,]+(NSW|VIC|QLD|SA|WA|TAS|NT|ACT|New South Wales|Victoria|Queensland|South Australia|Western Australia|Tasmania)[\\s,]+(\\d{4})$')) { prov = m[1]; postal = m[2]; }
  else if (m = end('[\\s,]+([A-Z]{1,2}\\d[A-Z\\d]?) ?(\\d[A-Z]{2})$')) { postal = `${m[1]} ${m[2]}`.toUpperCase(); m = end(`[\\s,]+(${AD_SHIRE})\\.?$`); if (m) prov = m[1]; }
  else if (m = end('[\\s,]+([A-Z]\\d[\\dW]) ?([A-Z\\d]{4})$')) { postal = `${m[1]} ${m[2]}`.toUpperCase(); m = end(`[\\s,]+(Co\\.? \\w+|County \\w+)$`); if (m) prov = m[1]; }
  else {
    // the code before the city, as in most of Europe and in Mexico
    const l = s.split(', '), code = /^(?:[A-Z]{1,2}-)?(\d{4} ?[A-Z]{2}(?= [A-ZÀ-Ý'’])|\d{4}-\d{3}|\d{2}-\d{3}|\d{3} \d{2}|\d{4,6})\s+(\D+(?: cedex(?: \d+)?| \d{1,2})?)$/i, at = [l.length - 1, l.length - 2].find((i) => i > 0 && code.test(l[i]) && !roadIn(l[i]) && !(i === 1 && AD_UNIT.test(l[0])) && (i === l.length - 1 || !/\d/.test(l[i + 1])));
    const one = at === undefined && /^(.*\D\d+ ?[a-z]?) (\d{5}|\d{4} ?[A-Z]{2}) ([^\d,]+)$/.exec(s);
    if (at !== undefined || (one && !roadIn(one[3]))) {
      if (one) { street = one[1]; postal = one[2]; city = one[3]; } else { const q = code.exec(l[at]); street = l.slice(0, at).join(', '); postal = q[1]; city = q[2].trim(); prov = l[at + 1] || ''; }
      line = `${postal} ${city}${prov ? `, ${prov}` : ''}`; if (m = /\s+(?:\(([A-Z]{2})\)|([A-Z]{2}))$/.exec(city)) if (m[1] || /^ital/i.test(country)) { prov = m[1] || m[2]; city = city.slice(0, m.index); }
      return /\d/.test(street) || AD_UNIT.test(street) || street.includes(' ') ? { address: street, city, prov, postal, country, line } : null;
    }
    if (!roadIn(l.at(-1)) && !AD_UNIT.test(l.at(-1)) && l.length > 1 && (m = end('[\\s,]+(\\d{3}-\\d{4}|\\d{5}-\\d{3}|\\d{3} \\d{2,3}|\\d{4,6})$'))) {      // the code after the city, as in Asia, New Zealand and Brazil
      postal = m[1]; const q = s.split(', '), big = /^(shanghai|beijing|tianjin|chongqing|new delhi|delhi|mumbai|singapore|hong kong|tokyo|osaka|kyoto|seoul|bangkok|auckland|wellington|cape town|johannesburg|durban)$/i;
      if (m = /\s*[-–/]\s*([A-Z]{2})$/.exec(s)) { prov = m[1]; s = s.slice(0, m.index); } else if (postal.replace(/\D/g, '').length === 6 && q.length > 2 && !big.test(q.at(-1)) && !/\d/.test(q.at(-1) + q.at(-2))) { prov = q.at(-1); s = q.slice(0, -1).join(', '); }
    }
  }
  if (!prov && (home || states) && (m = end(`[\\s,(]+(${AD_PROV}${states ? `|${AD_STATE}` : ''})\\.?\\)?$`))) prov = m[1];
  prov = prov.replace(/\./g, (c) => (/^Co\./.test(prov) ? c : '')); if (prov.length < 4 && !/^(man|ont|que)$/i.test(prov)) prov = prov.toUpperCase();
  const at = s.lastIndexOf(','), last = s.slice(at + 1).trim();
  if (at > 0 && !/\d/.test(last.replace(/^(dublin|paris|lyon|marseille|praha|prague|budapest) \d{1,2}w?$/i, '')) && !AD_UNIT.test(last)) { street = cut(s.slice(0, at)); city = last; }
  else {                                          // no comma before the city: it starts after the kind of street
    const after = (q) => s.slice(q.index + q[0].length), fits = (re) => [...s.matchAll(re)].filter((q) => q.index > 0 || /\d/.test(q[0])).filter((q, i) => /^[\s,]*\S/.test(after(q)) && !/\d/.test(after(q)) && !(i && /^st\b/i.test(q[0]))).at(-1), q = fits(AD_ROAD) || fits(AD_ROAD2); if (q) { street = cut(s.slice(0, q.index + q[0].length)); city = after(q).replace(/^[\s,]+/, ''); }
  }
  if (!street || !city || !(postal || prov || country || /\d/.test(street))) return null; return { address: street, city, prov, postal, country, line };
}
// apart: which of the city, the province and the postal code the form has places for
const apartOf = (f, s) => { const has = new Set(); for (const x of fieldsOf(f)) if (x.tpl && (x.src || secOf(f, x.k).id) === s.id) { const ks = tags(x.tpl).map(kindOf); for (const k of ks) if (k === 'country' || AD_PARTS.includes(k)) has.add(k); if (ks.includes('city') && ks.includes('postal')) has.add('line'); } return AD_PARTS.some((k) => has.has(k)) ? has : null; };
const oneLine = (l, row, apart) => { const c = apart && row && kindCol(l, 'address'); return c && row[c[0]] && !AD_PARTS.some((k) => row[kindCol(l, k)?.[0]]) ? addressParts(row[c[0]]) : null; };
const abroad = (p) => (p.country && !/^(canada|u\.?\s?s|united states)/i.test(p.country) ? p.country : ''), cityLine = (p) => tidy(p.line || `${p.city}, ${p.prov}  ${p.postal}`) + (abroad(p) ? `, ${p.country}` : '');
// what has no box of its own goes along with the city (Canada and the United States needn't be said: the code does)
function spread(p, k, apart) { return k !== 'city' ? p[k] : tidy([p.city, apart.has('prov') ? '' : p.prov].filter(Boolean).join(', ') + (apart.has('postal') || !p.postal ? '' : `  ${p.postal}`)) + (abroad(p) && !apart.has('country') ? `, ${p.country}` : ''); }
function detailOf(l, row, n, apart) { const v = row?.[colBy(l, n)?.[0]] ?? '', k = apart && kindOf(n); if (k !== 'address' && k !== 'country' && !AD_PARTS.includes(k)) return v; if (k === 'country' && v) return v; const p = oneLine(l, row, apart); return p && (k !== 'address' || v) ? spread(p, k, apart) : v; }
function unmade(t, v) {                           // the other way: "Regina, SK  S4P 0C3" back into its details
  const names = tags(t); if (!names.length) return {}; if (names.length === 1 && t.trim() === `{${names[0]}}`) return { [names[0]]: v };
  const re = new RegExp('^\\s*' + t.split(/\{[^{}]+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('(.*?)') + '\\s*$'), m = re.exec(v) || (/^\s*(.*?)\s*,\s*([A-Za-z]{2})\.?\s+([A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d|\d{5}(?:-\d{4})?)\s*$/.exec(v));
  return m && m.length === names.length + 1 ? Object.fromEntries(names.map((n, i) => [n, m[i + 1].trim()])) : {};
}
const usable = (s, l = listBy(s.list)) => (l ? l.rows.filter((r) => rowName(l, r) && (!s.only || s.only.includes(r.id))) : []);

/* ---------- a form's parts ---------- */
const fieldsOf = (f) => f.secs.flatMap((s) => s.f || []), fieldBy = (f, k) => fieldsOf(f).find((x) => x.k === k), secOf = (f, k) => f.secs.find((s) => s.f?.some((x) => x.k === k)), secBy = (f, id) => f.secs.find((s) => s.id === id);
// by its name: the one in the same section first, so that a copied section counts its own boxes
const labelled = (f, name, near) => near?.f?.find((x) => low(x.label) === low(name)) || fieldsOf(f).find((x) => low(x.label) === low(name)) || (/\./.test(name) ? (() => { const [a, ...b] = name.split('.'), s = f.secs.find((q) => low(q.t) === low(a)); return s?.f?.find((x) => low(x.label) === low(b.join('.'))); })() : undefined);
const nameField = (s) => { const l = listBy(s?.list); return l && s.f.find((x) => (!x.src || x.src === s.id) && low(x.tpl || '').startsWith(`{${low(l.cols[0][1])}}`)); };
// the entry that was typed in a section's name box: by its name, or as the whole box says it
const rowSaid = (s, v) => { const l = listBy(s.list), x = nameField(s); return rowNamed(l, v) || (x && low(v) ? l.rows.find((r) => low(made(l, r, x.tpl)) === low(v)) : undefined); };
const mainSec = (f) => secBy(f, f.main) || f.secs.find((s) => s.list && s.start !== 'last' && !rowBy(listBy(s.list), s.start) && nameField(s)) || f.secs.find((s) => s.list && nameField(s));
const choices = (x) => (x.list ? (listBy(x.list)?.rows || []).map((r) => rowName(listBy(x.list), r)).filter(Boolean) : (x.opts || []).filter(Boolean));
const bodies = (f) => f.secs.filter((s) => s.body);
const jobItems = (job, s) => (job.items[s.id] ||= []);

/* ---------- sums, with the boxes' names in {brackets} ---------- */
// {Qty} * {Price}   sum({Weight})   round(sum({Total}) * 1.05, 2)   Nothing is ever run as code: the words are read one by one.
const minutesOf = (t) => { const m = /^\s*(\d{1,2})(?:[:.h](\d\d))?\s*([ap])?\.?m?\.?\s*$/i.exec(String(t ?? '')) || /^\s*(\d{1,2})(\d\d)\s*([ap])?\.?m?\.?\s*$/i.exec(String(t ?? '')); if (!m || +m[1] > 24 || +(m[2] || 0) > 59) return null; return ((+m[1] % (m[3] ? 12 : 25)) + (/p/i.test(m[3] || '') ? 12 : 0)) * 60 + +(m[2] || 0); };
function between(fn, p, q) { if (fn === 'days') { const a = isoFrom(p), b = isoFrom(q); return a && b ? Math.round((Date.UTC(...b.split('-').map((v, i) => v - (i === 1))) - Date.UTC(...a.split('-').map((v, i) => v - (i === 1)))) / 864e5) : 0; } const a = minutesOf(p), b = minutesOf(q); return a === null || b === null ? 0 : Math.round((b - a + (b < a ? 1440 : 0)) / 60 * 1e4) / 1e4; }
function sumOf(text, one, many, say = () => '') {
  const T = [...String(text || '').matchAll(/\s*(?:(\d+(?:\.\d+)?|\.\d+)|\{([^{}]+)\}|([a-z]+)|(>=|<=|<>|[-+*/(),%<>=]))/giy)], used = T.reduce((n, m) => n + m[0].length, 0);
  if (!T.length || used !== String(text).trimEnd().length) return null; let i = 0;
  const is = (c) => T[i]?.[4] === c, eat = (c) => (is(c) ? (i++, true) : false), bad = () => { throw new Error('sum'); };
  const atom = () => {
    const t = T[i++] || bad();
    if (t[1]) { const n = +t[1]; return eat('%') ? n / 100 : n; } if (t[2]) return one(t[2].trim());
    if (t[4] === '-') return -atom(); if (t[4] === '(') { const v = add(); eat(')') || bad(); return v; }
    if (t[3]) {
      const fn = t[3].toLowerCase(); eat('(') || bad();
      if (['sum', 'count', 'avg', 'min', 'max'].includes(fn) && T[i]?.[2] && T[i + 1]?.[4] === ')') { const l = many(T[i][2].trim()); i += 2; if (l) { const n = l.map(numOf); return fn === 'count' ? l.filter((v) => String(v ?? '').trim()).length : fn === 'sum' ? n.reduce((a, b) => a + b, 0) : !n.length ? 0 : fn === 'avg' ? n.reduce((a, b) => a + b, 0) / n.length : Math[fn](...n); } i -= 2; }
      // how long between two boxes: whole days, or hours as a number (past midnight counts on)
      if ((fn === 'days' || fn === 'hours') && T[i]?.[2] && T[i + 1]?.[4] === ',' && T[i + 2]?.[2]) { const p = say(T[i][2].trim()), q = say(T[i + 2][2].trim()); i += 3; eat(')') || bad(); return between(fn, p, q); }
      const a = [cond()]; while (eat(',')) a.push(cond()); eat(')') || bad(); if (fn === 'if') return a.length > 1 ? (a[0] ? a[1] : a[2] || 0) : bad();
      return fn === 'sum' ? a.reduce((x, y) => x + y, 0) : fn === 'min' || fn === 'max' ? Math[fn](...a) : fn === 'round' ? Math.round(a[0] * 10 ** (a[1] || 0)) / 10 ** (a[1] || 0) : fn === 'up' ? Math.ceil(a[0]) : fn === 'down' ? Math.floor(a[0]) : bad();
    }
    return bad();
  };
  const mul = () => { let v = atom(); for (;;) { if (eat('*')) v *= atom(); else if (eat('/')) { const d = atom(); v = d ? v / d : NaN; } else return v; } };
  const add = () => { let v = mul(); for (;;) { if (eat('+')) v += mul(); else if (eat('-')) v -= mul(); else return v; } };
  const cond = () => { const v = add(), op = ['>', '<', '=', '>=', '<=', '<>'].find((o) => is(o)); if (!op) return v; i++; const w = add(), d = Math.round((v - w) * 1e6); return +(op === '>' ? d > 0 : op === '<' ? d < 0 : op === '=' ? !d : op === '>=' ? d >= 0 : op === '<=' ? d <= 0 : !!d); };
  try { const v = add(); return i === T.length && (Number.isFinite(v) || v !== v) ? v : null; } catch (e) { return null; }
}
const colNamed = (f, name, near) => { for (const s of near?.body ? [near, ...bodies(f)] : bodies(f)) for (const c of boxesOf(s)) if (low(c.label) === low(name)) return [s, c]; return null; };
// what can be typed on one line of a lines section: the columns of a table, or the {words} of the line sets on free lines
function boxesOf(s) { return s.body.kind === 'table' ? s.body.cols : [...new Set(setsFor(s).flatMap((t) => tags(t.text)))].map((w) => ({ k: w, label: w })); }
const setFits = (s, t) => { const k = (t.rows || []).flatMap((r) => Object.keys(r).filter((c) => r[c])); return !k.length || k.filter((q) => colFor(s, q)).length > k.length / 2; };
// the column for a ready line's detail; a form with only a description takes the package there, and the other way round
function colFor(s, k) { const l = s.body.cols || [], by = (q) => l.find((c) => canon(c.label) === q), n = canon(k); return l.find((c) => low(c.label) === low(k)) || by(k) || by(n) || (n === 'package' ? by('desc') : n === 'desc' ? by('package') : undefined); }
const setBy = (id) => EF.sets.find((t) => t.id === id);

/* ---------- what each box says ---------- */
// soft: a section that is there all the time, and only collapsed while its rule isn't met
const ruleOk = (f, job, r, deep = 0) => !!r?.soft || ruleSays(f, job, r, deep);
function ruleSays(f, job, r, deep = 0) {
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
  if (deep > 8) return null; const own = secOf(f, x.k);
  return sumOf(x.sum, (n) => { const y = labelled(f, n, own); return y && y !== x && (y.type === 'calc' || showing(f, job, y, deep + 1)) ? (y.type === 'calc' ? calcOf(f, job, y, deep + 1) ?? 0 : numOf(y.type === 'number' ? shareOf(f, job, y, deep + 1) ?? job.vals[y.k] : textOf(f, job, y, deep + 1))) : 0; },
    (n) => { const c = colNamed(f, n, own); return !c ? null : !ruleOk(f, job, c[0].show, deep + 1) ? [] : jobItems(job, c[0]).map((it) => boxText(c[0], it, c[1])); }, (n) => { const y = labelled(f, n, own); return y && showing(f, job, y, deep + 1) ? (['date', 'time'].includes(y.type) ? job.vals[y.k] : textOf(f, job, y, deep + 1)) : ''; });
}
// a prefix and a suffix (548 > 548 lbs). One that starts with a letter gets its space by itself, and what was typed along isn't said twice
function affix(x, t) {
  if (!t || (!x.pre && !x.post) || ((x.type === 'number' || x.type === 'calc' || x.sum) && !/^[\d,.\s$-]+$/.test(t))) return t; const pre = x.pre || '', post = (/^\p{L}/u.test(x.post || '') ? ' ' : '') + (x.post || ''), a = low(pre), b = low(post);
  return (a && low(t).startsWith(a) ? '' : pre) + t + (b && low(t).endsWith(b) ? '' : post);
}
// what else stands in the total this one is added in, apart from taxes and money already paid: {Subtotal} + {GST} + {Shipping} - {Discount}
const TAXY = /tax|gst|pst|hst|qst|rst|vat|tvq|tps/i;
const leansOn = (f, x, y, seen = new Set()) => (x.with || []).some((k) => { if (k === y.k) return true; if (seen.has(k)) return false; seen.add(k); const o = fieldBy(f, k); return !!o && leansOn(f, o, y, seen); });   // two that count each other: neither does
const beside = (f, x) => { const out = new Map(); for (const c of fieldsOf(f)) if (c.type === 'calc' && tags(c.sum || '').some((n) => low(n) === low(x.label))) for (const m of c.sum.matchAll(/(^|[-+])\s*\{([^{}]+)\}/g)) { const d = labelled(f, m[2].trim(), secOf(f, c.k)); if (d && d !== x && d.k !== x.of && d.type === 'number' && !TAXY.test(d.label) && !/deposit|paid|payment|credit/i.test(d.label)) out.set(d.k, { x: d, sign: m[1] === '-' ? -1 : 1 }); } return [...out.values()]; };
// 5% typed in a tax or a fee is that much of the subtotal; 5% + 7% and 5% + 20 work too
function shareOf(f, job, x, deep = 0) {
  const t = String(job.vals[x.k] ?? '').replace(/[$\s]/g, ''), y = x.of && /^\+?[\d.,]+%?(\+[\d.,]+%?)*$/.test(t) && t.includes('%') && fieldBy(f, x.of); if (!y || y === x || deep > 8) return null; const base = y.type === 'calc' ? calcOf(f, job, y, deep + 1) ?? 0 : showing(f, job, y, deep + 1) ? numOf(job.vals[y.k]) : 0;
  const net = x.with?.length ? beside(f, x).filter((o) => x.with.includes(o.x.k) && !leansOn(f, o.x, x)).reduce((n, o) => n + o.sign * (showing(f, job, o.x, deep + 1) ? shareOf(f, job, o.x, deep + 1) ?? (numOf(job.vals[o.x.k]) || 0) : 0), base) : base;
  return Math.round(t.split('+').filter(Boolean).reduce((n, p) => n + (p.endsWith('%') ? net * numOf(p.slice(0, -1)) / 100 : numOf(p)), 0) * 100 + 1e-7) / 100;
}
function textOf(f, job, x, deep = 0) {            // as it is printed
  const v = job.vals[x.k]; if (v?.sig || x.type === 'sign') return v?.sig && x.type === 'sign' ? 'Signed' : '';
  if (x.type === 'calc') { const n = calcOf(f, job, x, deep); return n === null || (!n && !x.zero) ? '' : affix(x, numText(n, x.dec)); }
  if (x.type === 'made') return deep > 8 ? '' : tidy(String(x.text || '').replace(/\{([^{}]+)\}/g, (m, n) => { const y = labelled(f, n.trim(), secOf(f, x.k)); return y && y !== x ? (showing(f, job, y, deep + 1) ? textOf(f, job, y, deep + 1) : '') : low(n) === 'form' ? f.name : low(n) === 'today' ? dateIn('', isoDay()) : ''; }));
  if (x.type === 'fixed') return x.text || ''; if (x.type === 'page') return '';
  if (x.type === 'date') return dateIn(x.df, v); if (x.type === 'tick') return v ? 'Yes' : '';
  if (x.type === 'time' && v && x.h12) { const [h, m] = v.split(':'); return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; }
  if (Array.isArray(v)) return v.map((t) => cased(x, String(t).trim())).filter(Boolean).join(x.sep || ', ');
  if (x.type === 'number' && v) { const n = shareOf(f, job, x, deep); if (n !== null) return n ? affix(x, numText(n, x.dec ?? 2)) : ''; }
  if (x.type === 'number' && v) return String(v).trim() && /^[\d,.\s$-]+$/.test(v) ? affix(x, x.plain ? String(v).trim() : numText(numOf(v), x.dec)) : String(v);
  return cased(x, String(v ?? ''));
}
function boxText(s, it, c) {                      // one box of a line; a sum of the line itself when the column has one
  if (c.type === 'pass') { const g = (k) => { const o = s.body.cols.find((q) => q.k === k), t = o && o !== c ? boxText(s, it, o) : ''; return /\d/.test(t) ? numOf(t) : null; }, v = g(c.of), lo = g(c.lo), hi = g(c.hi); return v === null || (lo === null && hi === null) ? '' : (lo !== null && v < lo) || (hi !== null && v > hi) ? 'FAIL' : 'PASS'; }
  if (c.sum && !(c.soft && String(it.v[c.k] ?? '').trim())) { const n = sumOf(c.sum, (w) => { const o = s.body.cols.find((q) => low(q.label) === low(w)); return o && o !== c ? numOf(boxText(s, it, o)) : 0; }, () => null, (w) => { const o = s.body.cols.find((q) => low(q.label) === low(w)); return o && o !== c ? boxText(s, it, o) : ''; }); return n ? numText(n, c.dec) : ''; }
  const v = it.v[c.k]; return v === true ? 'Yes' : v === false ? '' : String(v ?? '');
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
const textWide = (t, size, bold, face) => { measureCtx.font = `${bold ? 'bold ' : ''}100px ${face === 'M' ? '"Courier New", "Liberation Mono", Courier, monospace' : face === 'T' ? '"Times New Roman", "Liberation Serif", Times, serif' : 'Arial, "Liberation Sans", Helvetica, sans-serif'}`; return measureCtx.measureText(t).width * size / 100; };
const spotName = (p) => p.f || 'ef_' + p.id;
// the size a text ends up at in a one-line box, which pdFU makes smaller rather than cut it off
function sizeIn(box, t) { const s = box.size || Math.min(12, (box.h || 14) * 0.72), w = textWide(t, 1, box.bold, box.face); return w ? Math.min(s, Math.max(1, (box.w || 100) - 4) / w) : s; }
// and on two lines or more, where the box is high enough for that to print bigger
function bestSize(box, t) {
  const one = sizeIn(box, t), base = box.size || Math.min(12, (box.h || 14) * 0.72); if (box.one || box.comb || one >= base - 0.01 || !/\S\s+\S/.test(t)) return one; const words = t.trim().split(/\s+/), w = (box.w || 100) - 4, W = (q) => textWide(q, 1, box.bold, box.face), most = Math.max(...words.map(W));
  for (let z = base; z >= 5 && z > 1.08 * one; z -= 0.25) { if (most * z > w) continue; let n = 1, l = ''; for (const q of words) { const next = l ? l + ' ' + q : q; if (l && W(next) * z > w) { n++; l = q; } else l = next; } if (n * 1.12 * z <= (box.h || 14) - 1) return z; } return one;
}
const MIN_SIZE = 5.6;
function setLines(s, it) { const t = setBy(it.set); return (t?.text || '{Text}').split('\n').map((l) => tidy(l.replace(/\{([^{}]+)\}/g, (m, k) => it.v[k.trim()] ?? ''))).filter((l, i, a) => l || a.length === 1); }
function bodyLines(s, job) { const o = []; jobItems(job, s).forEach((it, n) => { if (n && s.body.gap) o.push(['', n]); setLines(s, it).forEach((t) => o.push([t, n])); }); return o; }
const filledRows = (s, job) => jobItems(job, s).filter((it) => s.body.cols.some((c) => c.k && (!c.sum || c.soft) && c.type !== 'pass' && it.v[c.k] !== false && String(it.v[c.k] ?? '').trim()));
const bodyRoom = (s, E) => (s.body.kind === 'table' ? rowRoom(s) : s.body.lines || (() => { const b = E && s.body.at && E.box(spotName(s.body.at)); return b ? Math.max(1, Math.floor((b.h - 4) / ((b.size || 10) * 1.16))) : 20; })());
// the lines as they stand on the paper: line 3 goes on line 3, also with nothing on the ones above it. Only when that would take one more sheet, empty ones are left out, the lowest first
const AFFIXED = ['text', 'choice'], saysOn = (job, x, t) => (!t || !(x.pre || x.post) || !AFFIXED.includes(x.type || 'text') ? t : Array.isArray(job.vals[x.k]) ? job.vals[x.k].map((v) => affix(x, cased(x, String(v).trim()))).filter(Boolean).join(x.sep || ', ') : affix(x, t));
function placedRows(s, job, id) {
  const l = jobItems(job, s), on = new Set(filledRows(s, job)), one = id && l.find((q) => q.id === id); if (one) on.add(one); const N = rowRoom(s) || 1, out = l.slice(0, l.findLastIndex((q) => on.has(q)) + 1).map((q) => (on.has(q) ? q : null)), most = Math.ceil(on.size / N) * N;
  while (out.length > most) out.splice(out.lastIndexOf(null), 1); return out;
}
const unit = (c, b, t) => { const w = affix(c, t); return b?.max && w.length > b.max ? t : w; };
// every sheet of paper, as what each field of the PDF says. With more lines than fit, the form goes on onto another sheet.
function printed(f, job, E = null, copy = '') {
  const left = (x) => !!copy && !!x.off?.includes(copy);
  const sheets = [], small = [], moved = [], text = new Map(), notes = new Map(), box = (p) => E?.box(spotName(p));
  const need = Math.max(1, ...bodies(f).map((s) => { const n = s.body.kind === 'table' ? placedRows(s, job).length : bodyLines(s, job).length; return Math.ceil(n / bodyRoom(s, E)); }));
  for (const x of fieldsOf(f)) text.set(x.k, showing(f, job, x) && !left(x) ? saysOn(job, x, textOf(f, job, x)) : '');
  for (const x of fieldsOf(f)) if (x.over?.to && text.get(x.k) && fieldBy(f, x.over.to)) {
    const t = text.get(x.k), b = x.at?.[0] && box(x.at[0]); if (!job.to?.[x.k] && (!b || b.area || bestSize(b, t) >= 7)) continue;
    notes.set(x.over.to, [...(notes.get(x.over.to) || []), `${x.label}: ${t}`]); text.set(x.k, x.over.say || 'See instructions'); moved.push(x.k);
  }
  for (const [k, l] of notes) text.set(k, [text.get(k), ...l].filter(Boolean).join('\n'));
  for (let n = 0; n < need; n++) {
    const m = new Map(); m.signs = []; const put = (p, t, x) => {
      const name = spotName(p); if (p.v !== undefined) { const on = low(p.v) === low(t); if (on) m.set(name, p.x ?? true); else if (!m.has(name)) m.set(name, p.f && p.x !== undefined ? '' : false); return; }
      t = partOf(t, p.part); const b = box(p); if (b?.max && t.length > b.max) { const tight = t.replace(/[\s-]/g, ''); if (b.comb || tight.length <= b.max) t = tight; }
      if (b && !b.area && t && bestSize(b, t) < MIN_SIZE && !small.includes(x)) small.push(x); m.set(name, t);
    };
    for (const x of fieldsOf(f)) for (const p of x.at || []) {
      if (x.type === 'sign') { const v = job.vals[x.k]; if (v?.sig && p && showing(f, job, x) && !left(x) && !(x.sheet === 'first' && n) && !(x.sheet === 'last' && n < need - 1)) m.signs.push([p, v.sig, v.fit || null, x.k]); continue; }
      let t = text.get(x.k); const last = x.sheet === 'last' || (x.type === 'calc' && x.sheet !== 'all' && /\b(sum|count|avg|min|max)\s*\(/i.test(x.sum || ''));
      if (x.type === 'page') t = need > 1 || x.zero ? `${n + 1} of ${need}` : ''; else if (need > 1 && last && n < need - 1 && t) t = `See page ${need}`; else if (x.sheet === 'first' && n) t = '';
      if (x.type === 'tick' && p.v === undefined) { const on = showing(f, job, x) && !left(x) && job.vals[x.k] === true; const b = box(p); m.set(spotName(p), b && b.kind === 'text' ? (on ? 'X' : '') : on ? p.x ?? true : false); } else put(p, t || '', x);
    }
    for (const s of bodies(f)) {
      const on = ruleOk(f, job, s.show), N = bodyRoom(s, E);
      if (s.body.kind === 'table') { const l = on ? placedRows(s, job).slice(n * N, (n + 1) * N) : []; for (const c of s.body.cols) (c.at || []).forEach((p, r) => { if (!p) return; const it = left(c) ? null : l[r], t = it ? boxText(s, it, c) : ''; if (c.type === 'tick') m.set(spotName(p), t ? p.x ?? true : false); else put(p, unit(c, box(p), c.as ? cased({ as: c.as, type: 'text' }, t) : c.type === 'number' && /^[1-9]\d{3,8}(\.\d+)?$/.test(t) && !box(p)?.max ? t.replace(/^\d+/, (n) => n.replace(/\B(?=(\d{3})+$)/g, ',')) : t), { label: c.label, k: s.id }); }); }
      else if (s.body.at) m.set(spotName(s.body.at), on ? bodyLines(s, job).slice(n * N, (n + 1) * N).map(([t]) => t).join('\n') : '');
    }
    sheets.push(m);
  }
  return { sheets, small, moved, text };
}

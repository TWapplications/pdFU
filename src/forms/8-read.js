/* ---------- a form filled in from someone else's PDF: a customer's purchase order, an order, a slip ----------
   Nothing is guessed in silence: what was found is shown first, and what is chosen there is remembered by its words for the next one. */
async function wordsOn(bytes) {                   // the words of every page, as pieces with a place. A scan is read with OCR
  const pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise, pages = [];
  try {
    for (let i = 0; i < Math.min(pdf.numPages, 12); i++) {
      const proxy = await pdf.getPage(i + 1), vp = proxy.getViewport({ scale: 1 }), pg = { index: i, proxy, w: vp.width, h: vp.height, transform: vp.transform.slice() }; let l = (await pageRuns(pg)).flatMap((r) => { const out = []; for (const q of r.parts || []) { const e = out.at(-1), t = q.str; if (e && q.x - e.r < q.size * 0.62) { e.t += (q.x - e.r > q.size * 0.12 && !/\s$/.test(e.t) ? ' ' : '') + t; e.r = q.x + q.w; } else out.push({ t, x: q.x, r: q.x + q.w, y: q.base, s: q.size }); } return out; }).map((r) => ({ ...r, t: r.t.replace(/\s+/g, ' ').trim() }));   /* a number close to the next column stays a piece of its own */
      for (const a of await proxy.getAnnotations()) if (a.subtype === 'Widget' && typeof a.fieldValue === 'string' && a.fieldValue.trim() && a.fieldType === 'Tx') { const [x0, y0] = mapAt(vp.transform, a.rect[0], a.rect[1]), [x1, y1] = mapAt(vp.transform, a.rect[2], a.rect[3]), L = a.fieldValue.split(/[\r\n]+/), top = Math.min(y0, y1), one = L.length === 1, st = one ? 9 : Math.min(12, Math.abs(y1 - y0) / L.length); L.forEach((t, n) => t.trim() && l.push({ t: t.trim(), x: Math.min(x0, x1), r: Math.max(x0, x1), y: one ? (y0 + y1) / 2 + 3 : top + st * (n + 0.8), s: 9, v: true })); }
      if (l.reduce((n, r) => n + r.t.length, 0) < 15) {
        busy(true, `Reading the scan, page ${i + 1}…`); await ocrWorker(); OCR.cancel = false; const o = await ocrPage(proxy); if (o) { const k = 1 / o.vp.scale; l = []; const mid = (a) => a.sort((m, n) => m - n)[a.length >> 1]; for (const q of o.lines) { let run = null; const tall = mid(q.words.map((w) => w.h)), foot = mid(q.words.map((w) => w.y + w.h));   /* the words' own height: that of the line can take in a rule or a stain */ for (const w of q.words) { if (run && w.x * k - run.r < run.s * 0.85) { run.t += ' ' + w.t; run.r = (w.x + w.w) * k; } else l.push(run = { t: w.t, x: w.x * k, r: (w.x + w.w) * k, y: foot * k, s: Math.max(6, tall * k * 1.25) }); } } }
      }
      pages.push(l.filter((r) => r.t).sort((a, b) => a.y - b.y || a.x - b.x));
    }
  } finally { closeDoc(pdf); } return pages;
}
const lineUp = (a, b) => Math.abs(a.y - b.y) < Math.max(3, Math.min(a.s, b.s) * 0.5), labelish = (t) => t.length < 42 && /\p{L}{2}/u.test(t) && !/^\S+@/.test(t) && t.split(' ').length < 7;
const HEAD_END = /[:#]\s*$|:\s*#?\s*$/;
// what stands behind, beside or under every label
function pairsIn(pages) {
  const out = [], add = (l, v, how) => { l = l.replace(/[:\s]+$/, '').trim(); v = v.replace(/^[:\s]+/, '').trim(); if (l && v && labelish(l)) out.push({ l, v, how }); };
  for (const P of pages) for (const r of P) {
    if (r.v) continue; const m = /^([^:]{2,40}?)\s*(?::|(?<=#))\s*(\S.*)$/.exec(r.t); if (m && !/^\d+$/.test(m[1]) && !/^\/\//.test(m[2])) { add(m[1], m[2], 0); continue; } if (!labelish(r.t)) continue; const colon = HEAD_END.test(r.t);
    const beside = P.filter((q) => q !== r && lineUp(q, r) && q.x >= r.r - 2 && q.x - r.r < (colon ? 220 : 120)).sort((a, b) => a.x - b.x)[0]; if (beside && !HEAD_END.test(beside.t) && !/^[^:]{2,30}:\s/.test(beside.t)) add(r.t, beside.t, colon ? 0 : 2);
    const under = P.filter((q) => q !== r && q.y > r.y + 2 && q.y - r.y < Math.max(r.s, q.s) * 2.7 && q.x < r.r + 4 && q.r > r.x - 4 && Math.min(Math.abs(q.x - r.x), Math.abs(q.r - r.r), Math.abs((q.x + q.r - r.x - r.r) / 2)) < 14).sort((a, b) => a.y - b.y)[0]; if (under && !HEAD_END.test(under.t)) add(r.t, under.t, colon && beside ? 3 : 1);
  }
  return out.filter((p) => !(p.how > 0 && out.some((q) => q !== p && q.how < 2 && low(q.l) === low(p.v.replace(/[:\s]+$/, '')))));   /* what is a label itself says nothing */
}
// how well a label of theirs says the name of a box of ours
const ALSO = [['carrier', /^(ship(ped|ping)? via|via|carrier( name)?|ship(ping)? method|freight carrier|transport(er)?)$/], ['po', /^((customer|your|client|cust) )?(po|p o|purchase order|order)( no| number| num)?$/]], meant = (t) => { const c = canon(t); return ALSO.find(([, re]) => re.test(c))?.[0] || c; };
function likeness(box, l) { const a = canon(box), b = canon(l); if (!a || !b) return 0; if (a === b) return 4; if (meant(box) === meant(l)) return 3; const words = (t) => t.replace(/\b(no|number|num|customer|client|your|our|the|of)\b/g, ' ').split(' ').filter(Boolean), x = words(a), y = words(b); if (x.length && x.join(' ') === y.join(' ')) return 3; const k = kindOf(box); if (k && k !== 'whose' && k === kindOf(l)) return 2; const w = String(l).trim().split(/\s+/); if (w.length > 1 && w.length < 4 && (canon(w.slice(1).join(' ')) === a || canon(w.slice(0, -1).join(' ')) === a)) return 2; return x.length && y.length && (x.every((w) => y.includes(w)) || y.every((w) => x.includes(w))) && Math.min(x.length, y.length) * 2 >= Math.max(x.length, y.length) ? 1 : 0; }
// the lines of a name and address, under or beside a heading such as Ship to
function partyIn(pages, side) {
  for (const P of pages) for (const r of P) {
    if (r.v) continue; const m = /^([^:]{3,30}?)\s*(?::\s*(.*))?$/.exec(r.t); if (!m || m[1].split(' ').length > 4 || partyOf(m[1]) !== side || /\b(no|number|date|via|method|phone|fax|#)\b/i.test(m[1])) continue;
    const take = (x, y, first) => { const got = first ? [first] : []; let at = y; for (const q of P.filter((o) => o !== r && o.y > y + 1 && Math.abs(o.x - x) < 16).sort((a, b) => a.y - b.y)) { if (q.y - at > q.s * 2.6 || got.length > 7) break; if (got.length && partyOf(q.t.replace(/:.*/, '')) && q.t.length < 30) break; let t = q.t, r0 = q.r; for (const z of P.filter((o) => o !== q && lineUp(o, q) && o.x > q.r - 2).sort((a, b) => a.x - b.x)) { if (z.x - r0 > q.s * 1.6) break; t += ' ' + z.t; r0 = z.r; } got.push(t); at = q.y; } return got; };
    let l = take(r.x, r.y, m[2]); if (l.length < 2) { const b = P.filter((q) => q !== r && lineUp(q, r) && q.x > r.r - 2 && q.x - r.r < 90).sort((a, c) => a.x - c.x)[0]; if (b) l = take(b.x, b.y, b.t); } if (l.length >= 2) { const p = readParty(l.join('\n')); if (p.at || l.length > 2) return l.join('\n'); }
  }
  return '';
}
// each piece of a row under its heading, from left to right: a narrow number beside its heading still finds it, because the next piece needs the next one
function toHeads(g, heads) {
  const R = [...g].sort((a, b) => a.x - b.x), H = [...heads].sort((a, b) => a.x - b.x), far = (r, h) => Math.min(Math.abs(r.x - h.x), Math.abs(r.r - h.r), Math.abs((r.x + r.r - h.x - h.r) / 2), r.x < h.r && r.r > h.x ? 9 : 1e9); let row = H.map((h) => ({ n: far(R[0], h), by: [h] }));
  for (const r of R.slice(1)) row = H.map((h, i) => { let best = { n: 1e12, by: [] }; for (let k = 0; k <= i; k++) { const n = row[k].n + far(r, h) + (k === i ? 30 : 0); if (n < best.n) best = { n, by: [...row[k].by, h] }; } return best; });
  const b = row.reduce((a, q) => (q.n < a.n ? q : a)); return R.map((r, i) => [r, b.by[i]]).filter(([r, h]) => h && far(r, h) <= 60);
}
// their table, by its headings: each heading goes to the column of ours that means the same
function rowsIn(pages, s) {
  const cols = s.body.cols.filter((c) => !['tick', 'pass'].includes(c.type) && (!c.sum || c.soft)), out = []; let heads = null; const STOP = /^(sub ?-?total|total|tax|gst|pst|hst|vat|notes?|terms|comments?|special instructions|authorized|freight)\b/i;
  for (const P of pages) {
    const rows = []; for (const r of P) { const g = rows.find((q) => lineUp(q[0], r)); g ? g.push(r) : rows.push([r]); } let on = -1, best = null;
    rows.forEach((g, i) => { const hs = g.map((r) => ({ ...r, c: null })); for (const c of cols) { const h = hs.filter((q) => !q.c).map((q) => [q, likeness(c.label, q.t)]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1])[0]; if (h) h[0].c = c; } const n = hs.filter((q) => q.c).length; if (n >= 2 && n > (best?.n || 1)) best = { n, hs, i }; }); if (best) { heads = best.hs; on = best.i; } else if (!heads) continue;
    let last = null, at = on < 0 ? 0 : rows[on][0].y; for (const g of rows.slice(on + 1)) {
      const first = g.reduce((a, b) => (a.x < b.x ? a : b)); if (g.some((r) => STOP.test(r.t))) { if (out.length) break; continue; } if (last && g[0].y - at > g[0].s * 5) break; const v = {}, all = {};
      for (const [r, h] of toHeads(g, heads)) { all[h.t] = true; if (h.c) v[h.c.k] = v[h.c.k] ? `${v[h.c.k]} ${r.t}` : r.t; }
      const ks = Object.keys(v); if (!ks.length) continue; const nums = cols.filter((c) => c.type === 'number' && /\d/.test(v[c.k] || '')), text = ks.filter((k) => !cols.find((c) => c.k === k && c.type === 'number')); at = g[0].y;
      if (nums.length || (Object.keys(all).length > 1 && /\d/.test(first.t))) { for (const c of cols) if (c.type === 'number' && v[c.k]) v[c.k] = v[c.k].replace(/^\$\s*/, ''); out.push(last = v); } else if (last && text.length === 1) last[text[0]] = last[text[0]] ? `${last[text[0]]} ${v[text[0]]}` : v[text[0]];   /* a description that goes on */
    }
  }
  // what is worked out from the others stays worked out
  return out.slice(0, 200).map((v) => { for (const c of cols) if (c.sum) delete v[c.k]; return v; }).filter((v) => Object.keys(v).length);
}
// a photo taken a little askew, set straight: the turn at which its dark rows and gaps stand apart the most
async function level(file) {
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') return file; let bmp; try { bmp = await createImageBitmap(file); } catch (e) { return file; }   /* what it is, is said further on */
  const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, grey = (i) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11, dots = [];
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const i = y * w + x, v = grey(i); if (v < 190 && Math.max(grey(i - 4 * w), grey(i + 4 * w)) - v > 38) dots.push(x - w / 2, y - h / 2); }   /* darker than what is just above or below it: ink, and not a shadow */
  if (dots.length < 400) { bmp.close(); return file; } const R = Math.ceil(Math.hypot(w, h)), step = Math.max(1, Math.floor(dots.length / 2 / 40000)) * 2;
  const sharp = (deg) => { const s = Math.sin(deg * Math.PI / 180), q = Math.cos(deg * Math.PI / 180), n = new Float64Array(R + 2); for (let i = 0; i < dots.length; i += step) n[Math.round(dots[i + 1] * q - dots[i] * s + R / 2)]++; let t = 0; for (let i = 1; i < n.length; i++) t += (n[i] - n[i - 1]) ** 2; return t; };
  let best = 0, top = sharp(0) * 1.03; const look = (a, b, by) => { for (let t = a; t <= b + 1e-9; t += by) { const v = sharp(t); if (v > top) { top = v; best = t; } } }; look(-10, 10, 0.5); if (best) { const at = best; look(at - 0.4, at + 0.4, 0.1); }
  if (Math.abs(best) < 0.3) { bmp.close(); return file; } const big = Math.min(1, 3200 / Math.max(bmp.width, bmp.height)), o = document.createElement('canvas'), a = Math.abs(best) * Math.PI / 180, W = bmp.width * big, H = bmp.height * big; o.width = Math.round(W * Math.cos(a) + H * Math.sin(a)); o.height = Math.round(H * Math.cos(a) + W * Math.sin(a)); const z = o.getContext('2d'); z.fillStyle = '#fff'; z.fillRect(0, 0, o.width, o.height); z.translate(o.width / 2, o.height / 2); z.rotate(-best * Math.PI / 180); z.drawImage(bmp, -W / 2, -H / 2, W, H); bmp.close();
  return new File([await new Promise((ok) => o.toBlob(ok, 'image/jpeg', 0.92))], file.name, { type: 'image/jpeg' });
}
const learnt = (f) => EF.kv['read:' + f.id] || {};
async function readInto(file) {
  const f = EF.form, job = EF.job; if (!file) return; const pages = await working('Reading it…', async () => { const b = await asPdf(await level(file)); return b ? wordsOn(b) : null; }); if (!pages || EF.job !== job) return; if (!pages.some((p) => p.length)) return say('No words were found in it');
  const pairs = pairsIn(pages), known = learnt(f), parties = [], singles = [], tables = [];
  const best = (x) => pairs.map((p) => ({ ...p, n: known[x.k] && canon(known[x.k]) === canon(p.l) ? 9 : known[x.k] === '' ? 0 : likeness(x.label, p.l) })).filter((p) => p.n && fitsIt(x, p.v) !== '' && (!/^(po|ref)$/.test(canon(x.label.replace(/,.*/, ''))) || /\d/.test(p.v))).sort((a, b) => b.n - a.n || a.how - b.how)[0];
  for (const s of f.secs) {
    if (!ruleOk(f, job, s.show)) continue; if (s.body?.kind === 'table') { const r = rowsIn(pages, s); if (r.length) { tables.push([s, r]); /* their PO number, for a form that asks for it on every line */ for (const c of s.body.cols) if (c.type === 'text' && !c.sum && ['po', 'ref'].includes(canon(c.label)) && !r.some((q) => q[c.k])) singles.push([s, { ...c, line: true, label: `${c.label}, on every line` }, best(c)]); } }
    const side = partyOf(s.t || ''), own = side === 'from', text = side && !own && s.f?.some((x) => kindOf(x.label) === 'address') ? partyIn(pages, side) || (s === mainSec(f) ? partyIn(pages, side === 'to' ? 'bill' : 'to') : '') : ''; if (text) parties.push([s, text]);
    if (s.start && own) continue;
    for (const x of s.f || []) { if (!['text', 'area', 'number', 'date', 'choice', undefined].includes(x.type) || !showing(f, job, x) || (nameField(s) === x ? text || ['to', 'bill', 'from', 'vendor'].includes(side) : x.tpl) || (text && kindOf(x.label)) || ['today', 'now'].includes(x.auto)) continue;
      singles.push([s, x, best(x)]); }
  }
  const uniq = [...new Map(pairs.map((p) => [`${low(p.l)}|${p.v}`, p])).values()].slice(0, 120), cellOf = (s, k) => s.body.cols.find((c) => c.k === k), pick = ([s, x, c], i) => `<label class="ef-rd"><span>${html(x.label)}<small>${html(s.t || '')}</small></span>${sel('v' + i, [['', 'Nothing'], ...uniq.map((p, n) => [String(n), `${p.l}: ${p.v}`.slice(0, 90)])], c ? String(uniq.findIndex((p) => p.l === c.l && p.v === c.v)) : '')}</label>`, hit = singles.map((q, i) => [q, i]).filter(([q]) => q[2]), miss = singles.map((q, i) => [q, i]).filter(([q]) => !q[2]);
  if (!parties.length && !tables.length && !uniq.length) return say('Nothing in it looks like a box of this form\n\nYou can still attach it, so it goes along with the form.');
  const v = await win(`Fill in ${f.name}`, `<p class="dim">Found in ${html(file.name)}. Check it: what is ticked goes on the form.</p>${parties.map(([s, t], i) => `<div class="ef-rs"><label class="ck"><input type="checkbox" name="p${i}" checked><b>${html(s.t)}</b></label><textarea name="t${i}" rows="${Math.min(6, t.split('\n').length)}" aria-label="${html(s.t)}">${html(t)}</textarea></div>`).join('')}${hit.length ? `<div class="ef-rs"><b>Boxes</b>${hit.map(([q, i]) => pick(q, i)).join('')}</div>` : ''}${miss.length && uniq.length ? `<details class="ef-rs"><summary>${plural(miss.length, 'box', 'boxes')} nothing was found for${I.down}</summary>${miss.map(([q, i]) => pick(q, i)).join('')}</details>` : ''}${tables.map(([s, r], i) => { const ks = s.body.cols.filter((c) => r.some((q) => q[c.k])); return `<div class="ef-rs"><label class="ck"><input type="checkbox" name="b${i}" checked><b>${html(s.t || 'Lines')}: ${plural(r.length, 'line')}</b></label><div class="ef-rt"><table><thead><tr>${ks.map((c) => `<th>${html(c.label)}</th>`).join('')}</tr></thead><tbody>${r.slice(0, 40).map((q) => `<tr>${ks.map((c) => `<td${c.type === 'number' && !q[c.k] ? ' class="gap" title="Nothing was found here"' : ''}>${html(q[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`; }).join('')}<label class="ck" style="margin-top:16px"><input type="checkbox" name="att">Attach it too: its pages go after the form</label>`, { ok: 'Fill in', w: 640 });
  if (!v) return; mark('read' + Date.now()); const undos = EF.undo.length, learn = { ...known }, each = []; let n = 0;
  parties.forEach(([s], i) => { if (!v['p' + i] || !v['t' + i].trim()) return; const x = nameField(s) || s.f.find((q) => kindOf(q.label) === 'company') || s.f.find((q) => kindOf(q.label) === 'address'); if (x && pasteParty({ preventDefault() {} }, { dataset: { f: x.k } }, v['t' + i].replace(/\r/g, '') + (v['t' + i].trim().includes('\n') ? '' : '\n.'))) { n++; const j = EF.job; if (nameField(s) === x) { const r = rowSaid(s, String(j.vals[x.k] || '')); if (r) j.picks[s.id] = r.id; } } });
  singles.forEach(([, x, c], i) => { const p = uniq[v['v' + i]]; if (v['v' + i] === undefined) return; if (p && p.l !== c?.l) learn[x.k] = p.l; else if (!p && c) learn[x.k] = ''; if (!p) return; const t = fitsIt(x, p.v) || p.v; n++; if (x.line) { each.push([singles[i][0].id, x.k, t]); return; } const s0 = singles[i][0], r0 = nameField(s0) === x && rowSaid(s0, t); if (r0) return fillFrom(f, EF.job, s0, r0); EF.job.vals[x.k] = x.multi ? [t, ''] : t; });
  tables.forEach(([s, r], i) => { if (!v['b' + i]) return; const had = jobItems(EF.job, s).filter((it) => Object.values(it.v || {}).some(hasVal)), add = r.map((q) => { const o = { id: uid(), v: {} }; for (const [k, t] of Object.entries(q)) { const c = cellOf(s, k), ch = c.type === 'choice' ? choices(c).find((w) => low(w) === low(t)) : t; if (ch) o.v[k] = ch; } for (const [id, k, t] of each) if (id === s.id) o.v[k] = t; return o; }); EF.job.items[s.id] = [...had, ...add]; n += add.length; });
  if (JSON.stringify(learn) !== JSON.stringify(known)) await setKv('read:' + f.id, learn); EF.undo.length = Math.min(EF.undo.length, undos); EF.mark = null; changedJob(); drawFill(); if (v.att) await attach([file]); note(n ? 'Filled in. Have a look before you print it' : 'Nothing was filled in', !n, n ? () => undoFill() : null);
}
// a value in the way the box takes it; '' when it can't be one
function fitsIt(x, v) { if (x.type === 'number') return /\d/.test(v) && !/[a-z]{4}/i.test(v) ? v.replace(/^\$\s*/, '') : ''; if (x.type === 'date') return isoFrom(v); if (x.type === 'choice') return choices(x).find((o) => low(o) === low(v)) || choices(x).find((o) => low(v).startsWith(low(o))) || (x.combo ? v : ''); return v.length < 300 ? v : ''; }
A.readin = () => pickFile('.pdf,image/*', ([f]) => readInto(f));

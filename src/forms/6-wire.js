/* ---------- arranging: the line from the box that is open to its place on the form ---------- */
// Only while a form is being set up. It starts at the dot on the open box; pulling that dot onto a field links the two
let wireT = 0; const wireSoon = () => { if (!wireT) wireT = requestAnimationFrame(() => { wireT = 0; drawWire(); }); };
function drawWire() {
  let g = $e('#ef-wire'); const k = EF.on && EF.view === 'arrange' && innerWidth > 900 && (EF.linkTo || EF.open.f || EF.open.c), card = k && $e(`[data-af="${k}"], [data-col="${k}"]`), R = $e('.ef-right'); if (!card || !R) { g?.remove(); return; }
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.id = 'ef-wire'; g.setAttribute('aria-hidden', 'true'); EF.el.append(g); }
  const c = card.getBoundingClientRect(), v = R.getBoundingClientRect(), m = $e('.ef-main').getBoundingClientRect(), x0 = c.right, y0 = clamp(c.top + Math.min(24, c.height / 2), m.top + 10, m.bottom - 10), gone = c.bottom < m.top + 14 || c.top > m.bottom - 14, pull = EF.pull, out = [];
  const to = (x, y, on) => { const d = Math.max(36, (x - x0) * 0.5); out.push(`<path d="M${x0} ${y0}C${x0 + d} ${y0} ${x - d} ${y} ${x} ${y}"${on ? '' : ' class="try"'}/><circle cx="${x}" cy="${y}" r="3.5"/>`); };
  const seen = (r) => r.bottom > v.top + 4 && r.top < v.bottom - 4; if (pull) to(pull.x, pull.y, !!pull.on); else if (!gone) { let l = $$e(`.ef-right i[data-k="${k}"]`).map((n) => n.getBoundingClientRect()).filter(seen); if (card.dataset.col) l = l.slice(0, 1); l.slice(0, 8).forEach((r) => to(r.left, r.top + r.height / 2, true)); }
  g.innerHTML = out.join('') + (gone && !pull ? '' : `<circle class="st" cx="${x0}" cy="${y0}" r="5"/>`);
  const dot = card.querySelector('.ef-dot'); if (dot) dot.style.top = y0 - c.top - 11 + 'px';
}
const dotHtml = '<button type="button" class="ef-dot" data-a="dot" tabindex="-1" title="Pull this onto a field on the form to link it" aria-label="Link to a field on the form"></button>';
A.dot = () => { if (!EF.skip) { EF.linkTo = EF.open.f || EF.open.c; EF.drawing = false; drawArr(); drawSpots(); } };
function pullWire(e) {                            // from the dot to a field
  e.preventDefault(); const k = EF.open.f || EF.open.c, x0 = e.clientX, y0 = e.clientY; let over = null;
  const move = (ev) => { if (!EF.pull && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return; const n = document.elementsFromPoint(ev.clientX, ev.clientY).find((q) => q.matches('.ef-right .ef-sheet i[data-a]')) || null; if (n !== over) { over?.classList.remove('aim'); n?.classList.add('aim'); over = n; } const r = n?.getBoundingClientRect(); EF.pull = r ? { x: r.left, y: r.top + r.height / 2, on: true } : { x: ev.clientX, y: ev.clientY }; const R = $e('.ef-right'), v = R.getBoundingClientRect(); if (ev.clientX > v.left) { if (ev.clientY > v.bottom - 34) R.scrollBy(0, 14); else if (ev.clientY < v.top + 34) R.scrollBy(0, -14); } wireSoon(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); const was = EF.pull; EF.pull = null; over?.classList.remove('aim'); if (was) { EF.skip = true; setTimeout(() => { EF.skip = false; }, 0); } if (was && over && over.dataset.k !== k) { const a = EF.engine.ann.get(over.dataset.n)[+over.dataset.i], x = fieldBy(EF.form, k) || { k, label: '' }, l = joinItems(x, over.dataset.n, a); if (l.length > 1) setTimeout(() => menu(over, l), 0); else l[0].go(); } wireSoon(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
// a box that has a place already: it moves, or it is printed in both
function joinItems(x, name, a) {
  const q = x.label.length > 34 ? x.label.slice(0, 33) + '…' : x.label, go = () => linkSpot(x.k, name, a), has = fieldBy(EF.form, x.k) && x.type !== 'choice' && (x.at || []).filter(Boolean).length; if (!has) return [{ t: `Connect to ${q}`, ico: I.link, go }];
  return [{ t: `Move ${q} here`, ico: I.link, go: () => { const own = x.at.some((p) => p?.r); arr('', () => { x.at = []; }, { spots: own }); linkSpot(x.k, name, a); EF.undo.pop(); } }, { t: `Print ${q} here too`, ico: I.copy, go }];
}
// a field that is clicked: with the box that is open, or a new one in the section that is being worked on. Never somewhere else by itself
function spotMenu(b, name, a, k) {
  const f = EF.form, open = EF.open.f || EF.open.c, x = open && (fieldBy(f, open) || bodies(f).flatMap((s) => s.body.cols || []).find((c) => c.k === open)), own = k && (fieldBy(f, k) || bodies(f).flatMap((s) => s.body.cols || []).find((c) => c.k === k)), s = secBy(f, EF.at) || secBy(f, EF.open.s) || (EF.open.f && secOf(f, EF.open.f)) || nearSec(f, a) || f.secs.at(-1), q = (t) => (t.length > 34 ? t.slice(0, 33) + '…' : t);
  const link = (y) => joinItems(y, name, a), loose = fieldsOf(f).filter((y) => y !== x && !(y.at || []).some(Boolean) && !y.over);
  if (k && k === open) return menu(b, [{ t: `Disconnect from ${q(x.label)}`, ico: I.x, go: () => unlinkSpot(open, name, a) }]);
  menu(b, [...(x ? link(x).map((o) => (k ? { ...o, t: o.t.replace(/^(Connect) (to .*)$/, '$1 it $2 instead') } : o)) : []), k && own && { t: `Go to ${q(own.label)}`, ico: I.go, go: () => openSpot(k) }, !k && { t: `New box in ${q(s?.t || 'Details')}`, ico: I.plus, go: () => newSpot(name, a, s) }, !k && loose.length && '-', ...(k ? [] : loose.slice(0, 6).flatMap(link))]);
}
function openSpot(k) { const f = EF.form, c = bodies(f).flatMap((s) => s.body.cols || []).some((q) => q.k === k); EF.open.f = c ? '' : k; EF.open.c = c ? k : ''; if (!fieldBy(f, k) && !c) EF.open = { f: '', c: '', s: k, tab: 'box' }; else EF.open.tab = 'box'; drawArr(); lit(k); ($e(`[data-af="${k}"]`) || $e(`[data-col="${k}"]`) || $e(`.ef-sec[data-sec="${k}"]`))?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
function newSpot(name, a, s) { const f = EF.form, x = newField(f, name); arr('', () => { if (!s) f.secs.push({ id: uid(), t: 'Details', f: [x] }); else (s.f ||= []).push(x); EF.open.f = x.k; EF.open.c = ''; EF.open.tab = 'box'; }); drawSpots(); $e(`[data-af="${x.k}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
function unlinkSpot(k, name, a) { const x = fieldBy(EF.form, k); if (x) A.unlink(x, name, a); else arr('', () => takeSpot(EF.form, name, a)); drawSpots(); }

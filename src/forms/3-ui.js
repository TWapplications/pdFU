/* ---------- the window of easy forms, and the small things every page of it uses ---------- */
const L = (d) => `<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = { clip: L('M16 7.500l-6.700 6.700a1.800 1.800 0 0 0 2.600 2.600l7-7a3.700 3.700 0 0 0-5.300-5.300l-7.100 7.100a5.600 5.600 0 0 0 7.900 7.900l5.600-5.600'), page: L('M13.500 3.500H6v17h12V8zM13.500 3.500V8H18M12 11v6M9.500 14.500L12 17l2.500-2.500'), sign: L('M3 18.5h18M4.500 14.500c3.500 0 7-10 9.500-10 2 0 0 5-2.500 8-1 1.300-.5 2 .5 1.400l2.500-2c1-.7 1.500 0 1.300 1-.2 1 .5 1.300 1.700.6l1.500-1'), plus: L('M12 5v14M5 12h14'), pen: L('M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM14 6.500l3.500 3.500'), back: L('M15 5l-7 7 7 7'), more: '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" style="stroke-width:3.2"/></svg>', find: L('M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.500L20 20'), up: L('M6 15l6-6 6 6'), down: L('M6 9l6 6 6-6'), bin: L('M4.500 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.200 10.500v5.500M13.800 10.500v5.500'), copy: L('M9 9h10v11H9zM15 9V4H5v11h4'), grip: '<svg class="l" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" style="stroke-width:2.8"/></svg>', star: L('M12 4l2.400 5 5.600.700-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.700 9.600 9z'), print: L('M7 9V4h10v5M7 17H4v-8h16v8h-3M7 14h10v6H7z'), save: L('M12 4v11m-4-4l4 4 4-4M5 20h14'), gear: L('M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'), undo: L('M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4'), redo: L('M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h4'), x: ROW_X, arrange: L('M4 5h7v6H4zM4 15h7v4H4zM15 5h5v4h-5zM15 13h5v6h-5z'), form: L('M6 3h9l4 4v14H6zM9 11h7M9 15h7M9 7h3'), tiles: L('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'), rows: L('M4 6h16M4 12h16M4 18h16'), link: L('M10 14l4-4M9 8l2-2a4 4 0 0 1 6 6l-2 2M15 16l-2 2a4 4 0 0 1-6-6l2-2'), draw: L('M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4'), open: L('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'), again: L('M4 12a8 8 0 1 0 3-6.200M4 4v4.500h4.500'), list: L('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01'), people: L('M12 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5 20a7 7 0 0 1 14 0'), batch: L('M8 8h11v12H8zM5 16V4h11') };
const $e = (q, w = EF.el) => w.querySelector(q), $$e = (q, w = EF.el) => [...w.querySelectorAll(q)];
let noteT = 0;
function note(text, bad = false, act = null, label = 'Undo') {
  const n = EF.el && $e('#ef-note'); if (!n) return; clearTimeout(noteT); n.textContent = text; n.classList.toggle('bad', bad);
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { n.classList.remove('on'); act(); }; n.append(b); } n.classList.add('on'); noteT = setTimeout(() => n.classList.remove('on'), act ? 8000 : bad ? 6000 : 3000);
}
function shell() {
  const d = EF.el = document.createElement('dialog'); d.id = 'ef'; d.setAttribute('aria-label', 'Easy forms');
  d.innerHTML = '<div class="ef-top"></div><div class="ef-main" tabindex="-1"></div><div id="ef-pop" role="listbox"></div><div id="ef-note" role="status"></div><input type="file" id="ef-file" hidden multiple>';
  document.body.append(d); d.addEventListener('click', onClick); d.addEventListener('input', onInput); d.addEventListener('change', onChange); d.addEventListener('keydown', onKey); d.addEventListener('focusin', onFocus); d.addEventListener('focusout', onBlur); d.addEventListener('pointerdown', onDown); d.addEventListener('paste', onPaste);
  // after a button that is drawn again, nothing has the keyboard: the shortcuts go on working
  for (const [k, fn] of [['keydown', onKey], ['paste', onPaste]]) document.addEventListener(k, (e) => { if (EF.on && e.target === document.body && !document.querySelector('dialog:modal')) fn(e); });
  d.addEventListener('mouseover', (e) => { const b = e.target.closest?.('[data-spots]'); if (b && EF.view === 'fill') lightUp(b.dataset.spots, false); if (EF.view === 'arrange') { const n = e.target.closest?.('[data-left]')?.dataset.left || ''; if (n !== (EF.peek || '')) { EF.peek = n; peek(n); } } });
  d.addEventListener('cancel', (e) => { if (e.target === d) e.preventDefault(); });
  const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  d.addEventListener('dragover', (e) => { if (files(e)) { e.preventDefault(); e.stopPropagation(); d.classList.add('drag'); } }); d.addEventListener('dragleave', (e) => { if (!d.contains(e.relatedTarget)) d.classList.remove('drag'); });
  d.addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); e.stopPropagation(); d.classList.remove('drag'); takeFiles([...e.dataTransfer.files]); });
  d.addEventListener('scroll', wireSoon, true); addEventListener('resize', wireSoon);
  $e('.ef-main').addEventListener('scroll', () => { if (!pop.on) return; const r = pop.for.getBoundingClientRect(), v = $e('.ef-main').getBoundingClientRect(); if (pop.for.isConnected && r.bottom > v.top && r.top < v.bottom) pop.place(pop.for); else pop.close(); }, { passive: true }); new ResizeObserver(() => { const m = $e('.ef-main'); d.style.setProperty('--efh', m.clientHeight + 'px'); drawSoon(120); }).observe($e('.ef-main'));
  $e('#ef-file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) (EF.onfile || takeFiles)(f); EF.onfile = null; };
}
const pickFile = (accept, fn, many = false) => { const i = $e('#ef-file'); i.accept = accept; i.multiple = many; EF.onfile = fn; i.click(); };
const noNote = () => { clearTimeout(noteT); $e('#ef-note')?.classList.remove('on'); };
// the rest of pdFU waits behind it; the tabs stay, and clicking one goes back to that PDF
const behind = () => [...document.body.children].filter((n) => n !== EF.el && !['titlebar', 'busy', 'toast', 'ttip'].includes(n.id) && !/^(SCRIPT|STYLE|IFRAME)$/.test(n.tagName) && n.tagName !== 'DIALOG');
function showForms() {
  if (EF.on) return; EF.on = true; const t = $('#titlebar'), b = t?.offsetHeight ? t.getBoundingClientRect().bottom : 0; EF.el.style.top = b + 'px'; document.activeElement?.blur?.();
  behind().forEach((n) => { if (!n.inert) { n.inert = true; n.dataset.efInert = '1'; } }); document.body.classList.add('ef-on'); EF.el.show(); window.dispatchEvent(new Event('pdfu-forms')); drawSoon(0);
}
function hideForms() {
  if (!EF.on) return; EF.on = false; pop.close(); keepNow(); EF.el.close(); document.body.classList.remove('ef-on'); document.querySelectorAll('[data-ef-inert]').forEach((n) => { n.inert = false; delete n.dataset.efInert; }); window.dispatchEvent(new Event('pdfu-forms'));
}
async function working(text, fn) { busy(true, text); await sleep(30); try { return await fn(); } catch (e) { console.error(e); await say(`That didn't work\n\n${e.message || e}`); return null; } finally { busy(false); } }

/* a window of its own: ef.win('Title', html, { ok, … }) → the form's values, or null */
function win(title, body, { ok = 'OK', cancel = 'Cancel', w = 480, left = '', red = false, on = null, check = null, big = '' } = {}) {
  return new Promise((done) => {
    const d = document.createElement('dialog'); d.className = 'ef-dlg'; d.style.setProperty('--w', w + 'px'); d.setAttribute('aria-label', title);
    d.innerHTML = `<form method="dialog"><div class="hd"><h2>${html(title)}</h2>${big}<button type="button" class="i x" data-w="no" aria-label="Close">${I.x}</button></div><div class="bd">${body}</div><div class="end">${left ? `<span class="left">${left}</span>` : ''}${cancel ? `<button type="button" class="b" data-w="no">${html(cancel)}</button>` : ''}${ok ? `<button class="b ${red ? 'red' : 'go'}" data-w="ok">${html(ok)}</button>` : ''}</div></form>`;
    const end = (v) => { if (d.open) d.close(); d.remove(); done(v); }, f = d.querySelector('form');
    f.onsubmit = async (e) => { e.preventDefault(); const v = Object.fromEntries([...f.querySelectorAll('[name]')].filter((i) => i.type !== 'checkbox' && (i.type !== 'radio' || i.checked)).map((i) => [i.name, i.value])); for (const c of f.querySelectorAll('input[type=checkbox][name]')) { if (c.name.endsWith('[]')) { (v[c.name.slice(0, -2)] ||= []); if (c.checked) v[c.name.slice(0, -2)].push(c.value); } else v[c.name] = c.checked; } if (check && !(await check(v, d))) return; end(v); };
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (b?.dataset.w === 'no') end(null); else if (b && b.dataset.w !== 'ok') { e.preventDefault(); on?.(b.dataset.w, b, d, end); } });
    d.addEventListener('cancel', (e) => { e.preventDefault(); end(null); }); for (const k of ['input', 'change', 'keydown', 'focusin', 'focusout', 'pointerdown', 'paste', 'click']) d.addEventListener(k, (e) => e.stopPropagation());
    EF.el.append(d); d.showModal(); (d.querySelector('[autofocus]') || d.querySelector('.bd input:not([type=checkbox], [type=radio]), .bd select') || d.querySelector('.end .b:last-child'))?.focus(); on?.('open', null, d, end);
  });
}
const sel = (name, l, v, more = '') => `<select ${name ? `name="${name}"` : ''} ${more}>${l.map(([k, t]) => `<option value="${html(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${html(t)}</option>`).join('')}</select>`;
const segs = (act, l, v, more = '') => `<span class="seg ${more}" role="group">${l.map(([k, t]) => `<button type="button" data-a="${act}" data-k="${html(k)}" class="${String(k) === String(v ?? '') ? 'on' : ''}" aria-pressed="${String(k) === String(v ?? '')}">${t}</button>`).join('')}</span>`;

/* ---------- the list under a box, and the small menus ---------- */
const pop = {
  for: null, items: [], at: -1, run: null, menu: false,
  place(to) {
    const p = $e('#ef-pop'), base = EF.el.getBoundingClientRect(), r = to.getBoundingClientRect(); p.style.minWidth = ''; p.classList.add('on'); p.style.width = pop.menu ? 'auto' : Math.max(r.width, 210) + 'px'; const most = pop.menu ? 560 : 320; p.style.maxHeight = most + 'px';
    const w = p.offsetWidth, h = p.offsetHeight, below = innerHeight - r.bottom - 10, up = h > below && r.top - base.top > below; if (!up) p.style.maxHeight = Math.min(most, Math.max(120, below)) + 'px';
    p.style.left = clamp(pop.menu && r.left + w > innerWidth - 8 ? r.right - w : r.left, 6, innerWidth - w - 6) + 'px'; p.style.top = (up ? Math.max(base.top + 6, r.top - Math.min(h, most) - 4) : r.bottom + 4) + 'px';
  },
  show(to, items, run, { menu = false, at = -1, none = '' } = {}) {
    if (!items.length && !none) return pop.close(); const p = $e('#ef-pop'); pop.for = to; pop.items = items; pop.run = run; pop.menu = menu; pop.at = at; p.className = menu ? 'menu' : ''; p.setAttribute('role', menu ? 'menu' : 'listbox');
    p.innerHTML = items.map((o, i) => (o === '-' ? '<hr>' : o.h ? `<div class="ph">${html(o.h)}</div>` : `<button type="button" tabindex="-1" role="${menu ? 'menuitem' : 'option'}" data-pop="${i}" class="${o.red ? 'red' : ''}">${menu && o.ico ? o.ico : ''}${menu ? `<span>${html(o.t)}</span>${o.key ? `<kbd>${o.key}</kbd>` : ''}` : html(o.t) + (o.sub ? `<small>${html(o.sub)}</small>` : '')}</button>`)).join('') || `<div class="no">${none}</div>`; p.scrollTop = 0; pop.place(to); pop.mark(at);
  },
  mark(i) { pop.at = i; $$e('#ef-pop [data-pop]').forEach((b) => b.classList.toggle('on', +b.dataset.pop === i)); $e('#ef-pop .on')?.scrollIntoView({ block: 'nearest' }); },
  step(by) { let i = pop.at; for (let n = 0; n < pop.items.length; n++) { i = (i + by + pop.items.length) % pop.items.length; if (i < 0) i = pop.items.length - 1; if (pop.items[i] !== '-' && !pop.items[i].h) break; } pop.mark(i); },
  take(i = pop.at) { const o = pop.items[i], run = pop.run; if (!o || o === '-' || o.h) return false; pop.close(); (o.go || run)?.(o); return true; },
  close() { if (!pop.for) return; pop.for = null; $e('#ef-pop').classList.remove('on'); }, get on() { return !!pop.for; },
};
const menu = (to, items) => (pop.on && pop.for === to ? pop.close() : pop.show(to, items.filter(Boolean), null, { menu: true }));
// what matches, the best first: starts with it, a word starts with it, anywhere; all the words have to be there
function matches(list, q, text = (x) => x, n = 60) {
  const w = low(q).split(/\s+/).filter(Boolean); if (!w.length) return list.slice(0, n);
  return list.map((x, i) => { const t = low(text(x)); let s = 0; for (const k of w) { const at = t.indexOf(k); if (at < 0) return null; s += at === 0 ? 0 : /[\s\-/(.,]/.test(t[at - 1]) ? 1 : 3; } return [s, i, x]; }).filter(Boolean).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map((x) => x[2]);
}

/* ---------- events ---------- */
// drawing a page again while the mouse button is down would take the button away from under it: it waits until the click is done
let mouseDown = false; const waiting = []; const later = (fn) => { if (mouseDown) waiting.push(fn); else setTimeout(fn, 0); };
addEventListener('pointerdown', () => { mouseDown = true; }, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { mouseDown = false; setTimeout(() => waiting.splice(0).forEach((fn) => fn()), 0); }, true);
// how wide a box is: w sixths of the row (1.5 is a quarter). col: where in the row it stands (of 12 columns); without it, the next free spot
const SPOTS = { 1.5: [[1, '1st'], [4, '2nd'], [7, '3rd'], [10, '4th']], 2: [[1, 'Left'], [5, 'Middle'], [9, 'Right']], 3: [[1, 'Left'], [4, 'Middle'], [7, 'Right']], 4: [[1, 'Left'], [3, 'Middle'], [5, 'Right']], 4.5: [[1, 'Left'], [4, 'Right']] }, rowSpots = (x) => SPOTS[x.w || 3] || [];
const wideOf = (x) => Math.round((x.w || 3) * 2), colOk = (x) => x.col >= 1 && x.col - 1 + wideOf(x) <= 12;
// col: the column a box starts at, of 12. br: it starts a row of its own, also where the row above has room
const wCls = (x) => `w${String(x.w || 3).replace('.', '-')}${x.br || ROW1.has(x.k) ? ' br' : ''}${colOk(x) ? ' gc' : ''}`, wSty = (x) => { const n = wideOf(x), c = colOk(x) ? x.col : 1; return colOk(x) || x.br || ROW1.has(x.k) ? ` style="--c:${c};--n:${n};--m:${c - 1}"` : ''; };
// where each box is: its row, column and width, as the page lays them out
function layOf(l) { let r = 0, at = 1; return l.map((x) => { const n = wideOf(x), c = colOk(x) ? x.col : 0; if (x.br && at > 1) { r++; at = 1; } if (c ? c < at : at - 1 + n > 12) { r++; at = 1; } const o = { x, r, c: c || at, n }; at = o.c + n; return o; }); }
const rowsOf = (l) => layOf(l).reduce((o, q) => ((o[q.r] ||= []).push(q), o), []).filter(Boolean);
// the rows written back into the section: every box now has its own place, and stays there
const stayRows = (s, rows) => { s.f = rows.filter((w) => w.length).flatMap((w) => w.map((q, i) => { q.x.col = q.c; if (i) delete q.x.br; else q.x.br = true; return q.x; })); };
// a box put in a row at a column: the ones after it make room, and what no longer fits gets a row of its own right below
function intoRow(rows, i, q, pos = rows[i].filter((o) => o.c < q.c).length) {
  const all = rows[i].toSpliced(pos, 0, q), line = [], over = []; let at = 1, end = 13;
  if (all.reduce((t, o) => t + o.n, 0) <= 12) { for (const o of all) { o.c = Math.max(at, o.c); at = o.c + o.n; } for (const o of all.toReversed()) { o.c = Math.min(o.c, end - o.n); end = o.c; } rows[i] = all; return; }
  for (const o of all) { const c = Math.max(at, o.c); if (over.length || c - 1 + o.n > 12) { over.push(o); continue; } o.c = c; at = c + o.n; line.push(o); }
  const next = [[]]; at = 1; for (const o of over) { if (at - 1 + o.n > 12) { next.push([]); at = 1; } o.c = at; at += o.n; next.at(-1).push(o); } rows.splice(i, 1, line, ...next);
}
// taken out of its row, which keeps its number for now
const pullOut = (rows, x) => { for (const [i, w] of rows.entries()) { const j = w.findIndex((q) => q.x === x); if (j >= 0) return [i, w.splice(j, 1)[0], j]; } return []; };
const placed = (s) => s.f.some((x) => x.br || x.col);
const flowed = (l) => l.map(({ k, w }) => ({ k, w })), gapsIn = (s) => { const t = (l) => layOf(l).map((q) => q.r + '.' + q.c).join(); return s.f?.length > 1 && t(s.f) !== t(flowed(s.f)); };
// where the first box of a row is hidden just now, the next one starts the row in its place
const ROW1 = new Set();
function rowFirsts(s, on) { const rows = new Map(layOf(s.f).map((q) => [q.x, q.r])), br = new Set(s.f.filter((x) => x.br).map((x) => rows.get(x))); on.forEach((x, i) => { const r = rows.get(x); if (br.has(r) && (!i || rows.get(on[i - 1]) !== r)) ROW1.add(x.k); else ROW1.delete(x.k); }); return rows; }
const A = {};                                     // what a click on data-a="…" does
function onClick(e) {
  const p = e.target.closest('[data-pop]'); if (p) { e.preventDefault(); pop.take(+p.dataset.pop); return; }
  const b = e.target.closest('[data-a]'); if (pop.on && !e.target.closest('#ef-pop') && !(b && b === pop.for) && !e.target.closest('input')) pop.close(); if (!b && EF.view === 'fill') fillClick(e.target); if (!b || b.disabled || !EF.el.contains(b)) return; A[b.dataset.a]?.(b, e);
}
function onInput(e) { const t = e.target; if (EF.view === 'home') homeInput(t, e); else if (EF.view === 'fill') fillInput(t, e); else arrangeInput(t, e); }
function onChange(e) { const t = e.target; if (EF.view === 'home') homeChange(t, e); else if (EF.view === 'fill') fillChange(t, e); else arrangeChange(t, e); }
function onFocus(e) { if (EF.view === 'fill') fillFocus(e.target); else if (EF.view === 'arrange') arrangeFocus(e.target); }
function onBlur(e) { if (pop.on && pop.for === e.target && !e.relatedTarget?.closest?.('#ef-pop')) setTimeout(() => { if (pop.for === e.target && document.activeElement !== e.target) pop.close(); }, 120); if (EF.view === 'fill') fillBlur(e.target); }
function onDown(e) { if (e.target.closest('[data-pop]')) { e.preventDefault(); return; } if (EF.view === 'arrange') arrangeDown(e); else if (EF.view === 'fill') fillDown(e); else homeDown(e); }
function onPaste(e) { if (EF.view === 'fill') fillPaste(e); else if (EF.view === 'home') homePaste(e); }
function onKey(e) {
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (pop.on) { if (k === 'arrowdown' || k === 'arrowup') { e.preventDefault(); pop.step(k === 'arrowdown' ? 1 : -1); return; } if (k === 'escape') { e.preventDefault(); e.stopPropagation(); pop.close(); return; } if ((k === 'enter' || (k === 'tab' && !pop.menu)) && pop.at >= 0 && !ctrl) { if (k === 'enter') e.preventDefault(); pop.take(); if (k === 'enter') return; } }
  if (ctrl && k === 'o' || ctrl && k === 't' || ctrl && k === 'n') return; if (ctrl && k === 'p') { e.preventDefault(); e.stopPropagation(); if (EF.view === 'fill') A.print(); return; }
  if (ctrl && k === 's') { e.preventDefault(); e.stopPropagation(); if (EF.view === 'fill') A.saveas(); else if (EF.view === 'arrange') A.arrdone(); return; }
  if (ctrl && (k === 'z' || k === 'y') && EF.view !== 'home') { e.preventDefault(); e.stopPropagation(); EF.view === 'fill' ? undoFill(k === 'y' || e.shiftKey) : undoArr(k === 'y' || e.shiftKey); return; }
  if (EF.view === 'fill') fillKey(e, k, ctrl); else if (EF.view === 'home') homeKey(e, k, ctrl); else if (EF.view === 'arrange') arrangeKey(e, k, ctrl);
}
A.close = () => hideForms();
A.home = async () => { await keepNow(); if (EF.view === 'arrange') await histNow(EF.form); if (EF.view === 'fill') await leaveJob(); goHome(); };
const top = (h) => { $e('.ef-top').innerHTML = h; wireSoon(); }, main = (h, keepAt = false) => { const m = $e('.ef-main'), y = m.scrollTop; m.innerHTML = h; m.scrollTop = keepAt ? y : 0; };
const helpBtn = `<button type="button" class="i" data-a="help" title="How to use Easy forms, step by step" aria-label="How to use Easy forms">${L('M9.2 8.55a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.6-2.8 4.2M12 17.1v.01M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0z')}</button>`; A.help = () => openHelp('easy');
const head = (title, sub, more, back = true) => `${back ? `<button type="button" class="i" data-a="home" title="All forms" aria-label="All forms">${I.back}</button>` : ''}<div class="ttl"><h1>${html(title)}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${more}${helpBtn}<button type="button" class="i x" data-a="close" title="Close: back to your PDFs" aria-label="Close easy forms">${I.x}</button>`;

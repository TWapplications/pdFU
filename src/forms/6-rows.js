/* ---------- rows: how many lines the form has room for, and columns drawn on a form that has no boxes ---------- */
// The room is what was typed in, and never more than the places a column has, or the last lines would print nowhere
const placesOf = (s) => Math.max(0, ...(s.body.cols || []).map((c) => (c.at || []).filter(Boolean).length)), rowRoom = (s) => { const n = placesOf(s), r = Math.max(1, s.body.rows || 1); return n ? Math.min(r, n) : r; };
const rowsHtml = (s) => { const n = placesOf(s), r = s.body.rows || 1; return `<label class="ef-room">Up to <input type="number" min="1" max="200" data-o="${s.id}.rows" value="${r}" aria-label="Lines there is room for"> lines</label>${sel('', [['', 'then a second sheet'], ['stop', 'then no more']], s.body.full || '', `data-o="${s.id}.full" class="ef-full" aria-label="When all lines are used"`)}${n && n < r ? `<span class="dim">The form has boxes for ${n}</span>` : ''}`; };
const fullNow = (s, job, set) => s.body.full === 'stop' && (s.body.kind !== 'table' ? bodyLines(s, job).length + (set?.text || '').split('\n').length : set ? filledRows(s, job).length + (set.rows?.length || 1) : jobItems(job, s).length + 1) > bodyRoom(s, EF.engine);
const sayFull = (s) => note(`All ${bodyRoom(s, EF.engine)} lines are used`);
const ownCol = (c) => !!c.at?.length && c.at.every((p) => p?.id && p.r), colByKey = (f, k) => bodies(f).flatMap((s) => (s.body.cols || []).map((c) => [s, c])).find(([, c]) => c.k === k) || [];
const seenRect = (pg, r) => { const a = mapAt(pg.transform, r[0], r[1]), b = mapAt(pg.transform, r[2], r[3]); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; };
const pageRect = (pg, { x, y, w, h }) => { const a = mapBack(pg.transform, x, y), b = mapBack(pg.transform, x + w, y + h); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map((v) => Math.round(v * 100) / 100); };
// one area as n rows of the same height, from the top down as the page is seen
function splitCol(c, n, page, b) { const pg = EF.engine.pages[page], ids = (c.at || []).map((p) => p?.id).filter(Boolean), h = b.h / n; c.at = Array.from({ length: n }, (_, i) => ({ id: ids[i] || uid(), p: page, r: pageRect(pg, { x: b.x, y: b.y + i * h, w: b.w, h }), ...(h > 30 && c.type !== 'tick' ? { area: true } : {}) })); c.w = Math.round(b.w); }
function areaOf(c) { const pg = EF.engine.pages[c.at[0].p], l = c.at.map((p) => seenRect(pg, p.r)), x = Math.min(...l.map((q) => q.x)), y = Math.min(...l.map((q) => q.y)); return { x, y, w: Math.max(...l.map((q) => q.x + q.w)) - x, h: Math.max(...l.map((q) => q.y + q.h)) - y }; }
function setRows(s, n) { n = clamp(Math.round(+n) || 1, 1, 200); let own = false; for (const c of s.body.cols) if (ownCol(c)) { own = true; splitCol(c, n, c.at[0].p, areaOf(c)); } s.body.rows = n; s.body.set = true; return own; }
A.drawcol = (b) => { const k = b.dataset.k, on = EF.drawing && EF.linkTo === k; EF.linkTo = on ? '' : k; EF.drawing = !on; drawArr(); drawSpots(); if (!on && innerWidth <= 900) { EF.el.classList.add('see'); drawSoon(0); } };
// drawn over a whole column: pdFU makes the rows
function drawnCol(k, page, b) {
  const [s, c] = colByKey(EF.form, k); if (!c) return; if (b.w < 8 || b.h < 8) return note('Drag over the whole column, from its first line to its last', true);
  arr('', () => { const n = s.body.rows || 1, near = s.body.cols.find((q) => q !== c && ownCol(q) && q.at[0].p === page); if (near) { const a = areaOf(near); if (Math.abs(a.y - b.y) < 14 && Math.abs(a.h - b.h) < 28) b = { ...b, y: a.y, h: a.h }; } c.at = []; splitCol(c, n, page, b); }, { spots: true, draw: false });
  const next = s.body.cols[s.body.cols.indexOf(c) + 1]; EF.drawing = false; EF.linkTo = ''; if (next && !next.at?.length && !next.sum) { EF.open.c = next.k; EF.linkTo = next.k; EF.drawing = true; } drawArr(); drawSpots();
}

'use strict';
/* pdFU (browser edition) - a fast, offline PDF annotator in one HTML file.
 *
 * Rendering: pdf.js draws each page onto a canvas. Zooming first just stretches what is already drawn
 * (instant), then the visible pages are re-drawn sharply a moment later. Annotations are SVG on top of
 * the page, in PDF points, so they are always crisp.
 *
 * Saving: pdf-lib appends the annotations to each page as ordinary page content (so every viewer and
 * printer shows them). The list of streams we added, plus the annotation data, is stored in the PDF's
 * info dictionary, so pdFU can lift them off again and keep them editable when the file is reopened.
 */

/* ============================== constants ============================== */
const TOOLS = [            // the toolbar; 'shapes' is the drop-down of SHAPES below
  ['select', 'Select', 'V'], ['hand', 'Hand', 'H'], ['text', 'Add text', 'T'], ['edittext', 'Edit text', 'D'], ['highlight', 'Highlight', ''],
  ['pen', 'Pen', 'P'], ['shapes', 'Shapes', ''], ['signature', 'Sign', 'S'], ['stamp', 'Stamp', 'C'], ['note', 'Comment', 'O'], ['hide', 'Hide', ''],
];
const HIDES = [                       // the Hide ▾ drop-down: draw a box, or select the words to cover
  ['whiteout', 'Whiteout – Draw', 'W'], ['whiteoutsel', 'Whiteout – Select text', 'U'],
  ['redact', 'Redact – Draw', 'X'], ['redactsel', 'Redact – Select text', 'Z'],
];
const HLS = [['highlight', 'Highlight – Box', 'G'], ['highlightsel', 'Highlight – Select text', 'F'], ['hlpen', 'Highlight – Draw', 'I']];   // the Highlight ▾ drop-down
// select-text tools -> the kind of box they make
const HIDE_SEL = { whiteoutsel: 'whiteout', redactsel: 'redact', highlightsel: 'highlight' };
const SHAPES = [                    // the Shapes ▾ drop-down, in two columns (null = gap at the end of the first)
  ['rect', 'Box', 'R'], ['ellipse', 'Circle', 'E'], ['line', 'Line', 'L'], ['arrow', 'Arrow', 'A'],
  ['check', 'Check mark', 'Y'], ['cross', 'Cross', 'N'], ['bubble', 'Speech bubble', 'B'], ['cloud', 'Revision cloud', 'K'], ['marker', 'Numbered marker', 'M'],
];
const SHAPE_COL1 = 4, SHAPE_ROWS = 5;            // first column: the outlines; second: the click-to-place marks

/* ---------- the shortcuts that are one key ---------- */
// The one list of them: what it does (as Help says it) and its key to begin with. Help → Shortcuts → Customize changes keys
// and turns them on or off; everything that shows a key asks soloKey, or is filled in by paintKeys (see there).
const SOLO = [
  ['select', 'Select'], ['hand', 'Hand', 'or drag with the middle mouse button'], ['text', 'Add text'], ['edittext', 'Edit the PDF\'s own text'], ['pen', 'Pen'],
  ['highlight', 'Highlight: box'], ['highlightsel', 'Highlight: words'], ['hlpen', 'Highlight: freehand'],
  ['rect', 'Box'], ['ellipse', 'Circle'], ['line', 'Line'], ['arrow', 'Arrow'], ['bubble', 'Speech bubble'], ['check', 'Check mark'], ['cross', 'Cross'], ['cloud', 'Revision cloud'], ['marker', 'Numbered marker'],
  ['stamp', 'Stamp'], ['note', 'Comment'], ['fav', 'Your ★ favourite signature'], ['signature', 'Last used signature'],
  ['whiteout', 'Whiteout: box'], ['redact', 'Redact: box'], ['whiteoutsel', 'Whiteout: words'], ['redactsel', 'Redact: words'], ['loupe', 'Magnifier', '+ / − stronger, weaker'],
].map(([id, name, more]) => ({ id, name, more, def: { fav: 'Space', loupe: 'Q' }[id] || [...TOOLS, ...SHAPES, ...HIDES, ...HLS].find((t) => t[0] === id && t[2])[2] }));
const SOLO_KEY = 'quickpdf.keys.v1', soloOk = (k) => typeof k === 'string' && /^[A-Z0-9]$/.test(k);        // a letter or a number; the rest have jobs of their own
const SOLOS = { on: true, off: new Set(), keys: {} };          // all of them; the ones turned off; every one's key
function loadSolos() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(SOLO_KEY)); } catch (e) { /* as they were */ }
  d = d && typeof d === 'object' ? d : {};
  SOLOS.on = d.on !== false; SOLOS.off = new Set(Array.isArray(d.off) ? d.off.filter((id) => SOLO.some((o) => o.id === id)) : []);
  const keys = Object.fromEntries(SOLO.map((o) => [o.id, o.id !== 'fav' && soloOk(d.keys?.[o.id]) ? d.keys[o.id] : o.def]));
  SOLOS.keys = new Set(Object.values(keys)).size === SOLO.length ? keys : Object.fromEntries(SOLO.map((o) => [o.id, o.def]));      // never two on one key
}
loadSolos();
const soloKey = (id) => (SOLOS.on && !SOLOS.off.has(id) ? SOLOS.keys[id] : '');          // '' when it is off
const soloPar = (id) => (soloKey(id) ? ` (${soloKey(id)})` : '');
// where there are no words to select (a scan): the tool to use there
const drawName = (sel) => { const t = [...HIDES, ...HLS].find((x) => x[0] === HIDE_SEL[sel]); return t[1] + soloPar(t[0]); };
const TOOL_TIPS = {
  field: 'Add a form field: click on the page, or drag a box. Click a field to pick it. Esc stops',
  select: 'Select: click an item, drag to move, drag a corner to resize, Del to delete, double-click text to edit',
  hand: 'Hand: drag to scroll the page (middle mouse button works in any tool)',
  text: 'Add text: click where you want to type. Esc or click elsewhere to finish',
  edittext: "Edit text: click a line of the PDF's own text to change it (same font and size when possible). Drag an edited line to move it",
  highlight: 'Highlight – Box: drag a see-through box over anything',
  highlightsel: 'Highlight – Select text: drag across words (double-click a word, triple-click a line) and they are highlighted line by line',
  rect: 'Box: drag an outline (hold Shift for a square). Corner radius in the style bar rounds them', ellipse: 'Circle: drag an outline (hold Shift for a circle)',
  line: 'Line: drag (hold Shift to snap to 45°)', underline: 'Underline: drag along the text',
  strike: 'Strikethrough: drag along the middle of the text',
  arrow: 'Arrow: drag from tail to point (hold Shift to snap to 45°)',
  bubble: 'Speech bubble: drag a box (or click), then type. Drag the round handle at the tail tip to point it',
  pen: 'Pen: draw freehand with the mouse',
  hlpen: 'Highlight – Draw: draw a wide see-through stroke freehand, to mark or circle anything',
  cloud: 'Revision cloud: drag a cloud outline around a change (hold Shift for a square)',
  check: 'Check mark: click to place one, or drag to set the size', cross: 'Cross: click to place one, or drag to set the size',
  marker: 'Numbered marker: click to place 1, 2, 3… Double-click a marker to change its number',
  stamp: 'Stamp: click to place, or drag to size it. Stamp ▾ picks a stamp, makes your own (date, signature line) and sets the size. Double-click a stamp to change it',
  signature: 'Signature: click to place, or drag to set the size. Esc to cancel',
  note: 'Comment: click to add a sticky note and type. Click a note to open it. Saved as real PDF comments: Adobe, Bluebeam and Edge show them too',
  whiteout: 'Whiteout: drag a white box to cover something (you can type on top of it). It only hides it from view: the words underneath can still be searched and copied. Hide ▾ → "Save redacted copy…" removes them',
  redact: 'Redact: drag a black box. This covers content; use "Save redacted…" to permanently remove it',
  whiteoutsel: 'Whiteout – Select text: drag across words (double-click a word, triple-click a line) and they are covered in the page colour. They can still be searched and copied: Hide ▾ → "Save redacted copy…" removes them',
  redactsel: 'Redact – Select text: drag across words (double-click a word, triple-click a line) and they get a black box. Use "Save redacted copy…" to permanently remove them',
};
const DEFAULT_COLORS = {
  text: '#000000', highlight: '#ffeb3b', rect: '#e53935', rrect: '#e53935', cloud: '#e53935', hlpen: '#ffeb3b', ellipse: '#e53935', line: '#e53935', arrow: '#e53935',
  underline: '#e53935', strike: '#e53935', bubble: '#000000', pen: '#1e88e5', check: '#43a047', cross: '#e53935', marker: '#e53935', stamp: '#d32f2f',
  signature: '#0d2a8a', whiteout: '#ffffff', redact: '#000000', note: '#ffd200',
};
const SWATCHES = ['#000000', '#e53935', '#1e88e5', '#43a047', '#ffeb3b', '#ff9800', '#ec407a', '#8e24aa', '#ffffff'];
const BOX_KINDS = new Set(['rect', 'rrect', 'cloud', 'ellipse', 'highlight', 'whiteout', 'redact']);
const LINE_KINDS = new Set(['line', 'arrow', 'underline', 'strike']);
const STAMP_KINDS = new Set(['check', 'cross', 'marker', 'stamp']);     // click to place, keep proportions
const SQUARE_KINDS = new Set(['signature', ...STAMP_KINDS]);            // resize keeps proportions
const ROT_KINDS = SQUARE_KINDS;                                          // these can be turned (it.rot, degrees clockwise)
// turn a point around an item's centre (sign -1 undoes the item's turn)
function rotPt(it, x, y, sign = 1) {
  const a = (sign * (it.rot || 0) * Math.PI) / 180, cx = it.x + it.w / 2, cy = it.y + it.h / 2, c = Math.cos(a), s = Math.sin(a);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}
// corner radius of a rounded box: a fifth of the short side, at least 6pt, never more than half of it
// corner radius of a box (0 = square). 'rrect' is the old Rounded box shape, still shown for files that have one
const rrectRadius = (it) => { const m = Math.min(Math.abs(it.w), Math.abs(it.h)); return Math.min(m / 2, it.radius ?? (it.kind === 'rrect' ? Math.max(6, m * 0.2) : 0)); };
// Revision cloud: bumps (arcs bulging outwards) around the box, as cubic Béziers shared by the screen and the PDF.
const cloudBump = (it) => Math.max(6, Math.min(18, Math.min(Math.abs(it.w), Math.abs(it.h)) / 2));
function cloudSegs(it) {
  const { x, y, w, h } = it, d = cloudBump(it), pts = [];
  const side = (ax, ay, bx, by) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / d)); for (let i = 0; i < n; i++) pts.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n]); };
  side(x, y, x + w, y); side(x + w, y, x + w, y + h); side(x + w, y + h, x, y + h); side(x, y + h, x, y);   // clockwise on screen
  const segs = [];
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i], B = pts[(i + 1) % pts.length], c = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (c < 1e-6) continue;
    const r = c * 0.6, ux = (B[0] - A[0]) / c, uy = (B[1] - A[1]) / c, hh = Math.sqrt(r * r - c * c / 4);
    const cx = (A[0] + B[0]) / 2 - uy * hh, cy = (A[1] + B[1]) / 2 + ux * hh;         // centre on the inside
    const a0 = Math.atan2(A[1] - cy, A[0] - cx), span = 2 * Math.asin(c / (2 * r)), parts = 2, da = span / parts, k = (4 / 3) * Math.tan(da / 4) * r;
    for (let j = 0; j < parts; j++) {
      const t0 = a0 + j * da, t1 = t0 + da;
      const p0 = [cx + r * Math.cos(t0), cy + r * Math.sin(t0)], p3 = [cx + r * Math.cos(t1), cy + r * Math.sin(t1)];
      segs.push([p0, [p0[0] - k * Math.sin(t0), p0[1] + k * Math.cos(t0)], [p3[0] + k * Math.sin(t1), p3[1] - k * Math.cos(t1)], p3]);
    }
  }
  return segs;
}
// remembered Style settings: corner radius for new rounded boxes, size of new ticks / crosses / markers
const RADIUS_KEY = 'quickpdf.boxRadius.v1', MARK_SIZE_KEY = 'quickpdf.markSize.v1', MARK_KINDS = new Set(['check', 'cross', 'marker']);
// the browser pdFU runs in, by name in messages: BR starts a sentence ("Your browser"), br is mid-sentence ("your browser")
const BR = window.pdfuShell ? 'pdFU' : /\bEdg\//.test(navigator.userAgent) ? 'Edge' : /\b(Chrome|Chromium)\//.test(navigator.userAgent) ? 'Chrome' : 'Your browser';
const br = BR === 'Your browser' ? 'your browser' : BR;
document.querySelectorAll('.bname').forEach((e) => (e.textContent = e.classList.contains('cap') ? BR : br));
function loadJson(key, dflt) { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? dflt; } catch (e) { return dflt; } }
function saveJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* ignore */ } }
// Settings → Privacy → Clear my data: which of the stored names belong to what; every other one is a setting
const CLEAR_KEYS = { sigs: ['quickpdf.signatures.v1', 'quickpdf.lastSig.v1'], folders: ['quickpdf-folders-never', 'quickpdf.splashFolders.v1'],
  stamps: ['stamps.v1', 'stampCur.v1', 'stampWord.v1', 'stampHere.v1', 'stampState.v1', 'stampScope.v1', 'stampSize.v1', 'hf.v1', 'hfPresets.v1', 'wm.v1'].map((k) => 'quickpdf.' + k) };
function clearKeys(what) {
  const of = (k) => (k.startsWith('quickpdf.left.') ? 'drafts' : Object.keys(CLEAR_KEYS).find((g) => CLEAR_KEYS[g].includes(k)) || 'settings');
  for (const k of Object.keys(localStorage)) if (/^quickpdf[.-]/.test(k) && what.includes(of(k))) localStorage.removeItem(k);
}
// (once more at the start, before anything is read: the window noted things while it closed)
let justCleared = null;
try { justCleared = JSON.parse(sessionStorage.getItem('quickpdf.cleared')); sessionStorage.removeItem('quickpdf.cleared'); if (justCleared) clearKeys(justCleared); } catch (e) { /* no storage */ }
// Text and speech bubbles turned with their page (Pages view → Rotate): it.prot, a quarter turn
// (90 / 180 / 270, clockwise) around the centre of the item as it would be unturned.
const PROT_KINDS = new Set(['text', 'bubble']);
function protCentre(it) { if (it.pc) return it.pc; const b = bbox({ ...it, prot: 0 }); return [b.x + b.w / 2, b.y + b.h / 2]; }
// Turn an item with its page by q quarter turns clockwise; W × H is the page (as shown) before turning.
function turnPagePt(x, y, q, W, H) { for (let k = 0; k < q; k++) { [x, y] = [H - y, x]; [W, H] = [H, W]; } return [x, y]; }
function turnItemWithPage(it, q, W, H) {
  q = ((q % 4) + 4) % 4;
  if (!q) return;
  const T = (x, y) => turnPagePt(x, y, q, W, H);
  if (LINE_KINDS.has(it.kind)) { [it.x1, it.y1] = T(it.x1, it.y1); [it.x2, it.y2] = T(it.x2, it.y2); }
  else if (it.kind === 'pen') it.points = it.points.map(([x, y]) => T(x, y));
  else if (ROT_KINDS.has(it.kind)) {                  // keeps its size, turns with the page
    const [cx, cy] = T(it.x + it.w / 2, it.y + it.h / 2);
    it.x = cx - it.w / 2; it.y = cy - it.h / 2;
    it.rot = (((it.rot || 0) + 90 * q + 540) % 360) - 180;
  } else if (PROT_KINDS.has(it.kind)) {               // text and bubbles: the whole thing turns about its pivot
    const P = protCentre(it), P2 = T(...P), dx = P2[0] - P[0], dy = P2[1] - P[1];
    it.x += dx; it.y += dy;
    if (it.tx !== undefined) { it.tx += dx; it.ty += dy; }
    if (it.cover) it.cover = { ...it.cover, x: it.cover.x + dx, y: it.cover.y + dy };
    it.pc = P2; it.prot = ((it.prot || 0) + 90 * q) % 360;
    if (!it.prot) { delete it.prot; delete it.pc; }
  } else if (it.x !== undefined) {                    // boxes
    const [ax, ay] = T(it.x, it.y), [bx, by] = T(it.x + it.w, it.y + it.h);
    it.x = Math.min(ax, bx); it.y = Math.min(ay, by); it.w = Math.abs(bx - ax); it.h = Math.abs(by - ay);
  }
}
function protPt(it, x, y, sign = 1) {
  const [cx, cy] = protCentre(it), a = (sign * it.prot * Math.PI) / 180, c = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
  return [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c];
}
const DRAW_TOOLS = new Set([...BOX_KINDS, ...LINE_KINDS, 'bubble', 'pen', 'hlpen']);
const STAMP_SIZE = { check: 16, cross: 16, marker: 18, stamp: 26 };     // height in points
const BASE_MAX_PIXELS = 8e6;     // full-page canvas cap; above this, a sharp "detail" canvas covers the visible part
const MAX_SCALE = 16;
const FONT_CSS = 'Helvetica, Arial, sans-serif';
const BASELINE = 0.95, LINE_H = 1.2;   // text layout (same on screen and in the saved PDF)
const SIG_KEY = 'quickpdf.signatures.v1';
const META_KEY = 'QuickPDF';             // kept from the app's first name: older saved files use it

/* ============================== state ============================== */
const S = {
  pdfjs: null, pdf: null, pages: [], zoom: 1, tool: 'select',
  items: [], selected: new Set(), undo: [], redo: [], dirty: false, bm: [], bmTouched: false,
  fileName: null, fileHandle: null, baseBytes: null,
  colors: { ...DEFAULT_COLORS }, width: 2, fontSize: 12,
  sigs: { fav: null, items: [] }, activeSig: null,
  stamps: [{ id: 'copy', main: 'COPY' }],   // stamp designs (filled from storage at start)
  images: {},            // picture signatures in use: key -> PNG data URL (items refer to them by key)
  drag: null, editor: null, mouse: null, nextId: 1, docToken: 0,
};
const $ = (s) => document.querySelector(s);
const viewer = $('#viewer'), pagesEl = $('#pages');
// pdFU's own Windows app (windows/ in the repository) shows this same page; there Windows does files, email and the window
const SHELL = window.pdfuShell || null;
if (SHELL) document.body.classList.add('shell');
document.querySelectorAll(SHELL ? '.in-browser' : '.in-app').forEach((e) => e.remove());      // text that is only true in the other one

/* ============================== embedded resources ============================== */
const resCache = new Map();
// The libraries sit below the app in the page. Several files opened from Windows at once can make the browser stop
// reading the page part way (it then says "complete", with no DOMContentLoaded): the rest is fetched again
const pageRead = (async () => {
  while (document.readyState === 'loading') await new Promise((ok) => { document.addEventListener('readystatechange', ok, { once: true }); setTimeout(ok, 250); });
  if (document.getElementById('page-end')) return;
  let text = '';
  for (let i = 0; !/<\/html>\s*$/.test(text); i++) {          // the next file to arrive can cut this short as well
    try { text = await (await fetch('./')).text(); }
    catch (e) { if (i > 20) throw e; await new Promise((ok) => setTimeout(ok, 200)); }
    if (i > 20) break;
  }
  const at = text.lastIndexOf('<!--page-rest-->');
  if (at < 0) throw new Error('the page was not read to the end');
  document.querySelectorAll('script[data-res], #credits-data').forEach((e) => e.remove());   // the last one may be cut short
  document.body.insertAdjacentHTML('beforeend', text.slice(at, text.lastIndexOf('</body>')));
})();
pageRead.catch(() => {});
async function resource(name) {
  if (resCache.has(name)) return resCache.get(name);
  await pageRead;
  const el = document.querySelector(`script[data-res="${name}"]`);
  if (!el) throw new Error('Missing embedded resource ' + name);
  const bin = atob(el.textContent.trim());
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  const out = new Uint8Array(await new Response(stream).arrayBuffer());
  resCache.set(name, out);
  return out;
}
function closeDoc(pdf) {
  try { (pdf.destroy ? pdf.destroy() : pdf.loadingTask?.destroy())?.catch?.(() => {}); } catch (e) { /* ignore */ }
}
const blobUrl = async (name, type) => URL.createObjectURL(new Blob([await resource(name)], { type }));

class EmbeddedData {                       // pdf.js asks this for fonts, character maps and decoders
  constructor() {}
  async fetch({ kind, filename }) {
    const folder = { cMapUrl: 'cmaps/', standardFontDataUrl: 'fonts/', wasmUrl: 'wasm/' }[kind];
    return (await resource(folder + filename)).slice();
  }
}

async function loadLibraries() {
  const [pdfUrl, workerUrl, libUrl] = await Promise.all([
    blobUrl('pdf.mjs', 'text/javascript'), blobUrl('pdf.worker.js', 'text/javascript'), blobUrl('pdf-lib.js', 'text/javascript')]);
  S.pdfjs = await import(pdfUrl);
  // classic worker: Chromium does not allow module workers on pages opened from a local file
  // One long-lived worker passed to every document, so closing a document never shuts it down.
  S.pdfWorker = S.pdfjs.PDFWorker.create({ port: new Worker(workerUrl) });
  await new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = libUrl; s.onload = ok; s.onerror = () => fail(new Error('pdf-lib failed to load'));
    document.head.appendChild(s);
  });
}
// The narrow stamp font (Oswald Bold, SIL Open Font License): on screen as a web font, stored in saved PDFs
async function loadStampFonts() {
  try { const f = new FontFace('QP Oswald', await resource('stampfont/oswald-700.woff'), { weight: '700' }); await f.load(); document.fonts.add(f); }
  catch (e) { console.warn('narrow stamp font', e); }     // stamps fall back to Arial Narrow
}
function docParams(bytes) {
  return { data: bytes, worker: S.pdfWorker, BinaryDataFactory: EmbeddedData, useWorkerFetch: false, cMapUrl: 'x/', cMapPacked: true,
           standardFontDataUrl: 'x/', useSystemFonts: false, fontExtraProperties: true, wasmUrl: 'x/', isEvalSupported: false, enableScripting: false };
}

/* ============================== small helpers ============================== */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function dataUrlBytes(url) {
  const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const imgUrls = new Map();             // short blob: URLs for the screen, so redrawing stays fast
function imgHref(key) {
  if (!imgUrls.has(key)) {
    if (!S.images[key]) return '';
    imgUrls.set(key, URL.createObjectURL(new Blob([dataUrlBytes(S.images[key])], { type: 'image/png' })));
  }
  return imgUrls.get(key);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* ---------- pdFU's own message card, in place of the browser's alert / confirm / prompt ---------- */
// say(text) tells, ask(text) asks yes or no (true/false), askText(text, start) asks for a word (null on Cancel).
// The text's first paragraph (or first line) is the heading; the rest is the body, where lines starting with
// "• " become a list and an error's own wording is shown small. One card at a time: the others wait their turn.
const MSG_ICONS = { info: 'i', ask: '?', ok: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>',
  warn: '!', error: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l8 8M14 6l-8 8"/></svg>', danger: '!' };
let msgChain = Promise.resolve(), msgCount = 0;
function msgKind(t) {
  if (/^(could not|couldn't|cannot|can't|not saved|failed|that file|this file can't|this browser cannot)/i.test(t)) return 'error';
  if (/^(saved|done|✓)/i.test(t)) return 'ok';
  return 'info';
}
const bold = (n) => `\u0002${n}\u0003`, boldNames = (h) => h.replace(/\u0002/g, '<b>').replace(/\u0003/g, '</b>');      // a file's name in a message
function msgParts(text) {
  text = String(text ?? '').trim();
  let paras = text.split(/\n\s*\n/), title = paras.shift(), rest = paras;
  if (!rest.length && title.includes('\n')) { const i = title.indexOf('\n'); rest = [title.slice(i + 1)]; title = title.slice(0, i); }
  const detail = /:$/.test(title);                       // "Could not open x:" + the browser's own error wording
  if (detail) title = title.slice(0, -1);
  const body = rest.map((p) => {
    const lines = p.split('\n'), bullets = lines.filter((l) => /^\s*[•-]\s/.test(l));
    if (bullets.length && bullets.length === lines.length) return '<ul>' + lines.map((l) => `<li>${boldNames(esc(l.replace(/^\s*[•-]\s*/, '')))}</li>`).join('') + '</ul>';
    return detail ? `<p class="m-detail">${esc(p)}</p>` : `<p>${boldNames(esc(p)).replace(/\n/g, '<br>')}</p>`;
  }).join('');
  return { title, body };
}
function msgBox({ text, kind, ok = 'OK', cancel = null, input = null, check = null, check2 = null, other = null }) {
  const run = () => new Promise((done) => {
    const d = $('#dlg-msg'), { title, body } = msgParts(text);
    kind ||= msgKind(title);
    d.className = 'k-' + kind + (cancel ? ' has-cancel' : '') + (input !== null ? ' has-input' : '') + (check ? ' has-check' : '') + (check2 ? ' has-check2' : '') + (other ? ' has-other' : '');
    d.querySelector('.m-ico').innerHTML = MSG_ICONS[kind] || 'i';
    $('#msg-title').textContent = title; $('#msg-text').innerHTML = body;
    $('#msg-ok').textContent = ok; $('#msg-cancel').textContent = cancel || 'Cancel'; $('#msg-other').textContent = other || '';
    const inp = $('#msg-input'); inp.value = input ?? '';
    $('#msg-check').checked = !!check?.on; $('#msg-check-text').innerHTML = check ? check.label : '';
    $('#msg-check2').checked = !!check2?.on; $('#msg-check2-text').innerHTML = check2 ? check2.label : '';
    const finish = (yes, second = false) => { d.onclose = null; d.oncancel = null; if (d.open) d.close(); done(yes ? { ok: true, value: inp.value, checked: $('#msg-check').checked, checked2: check2 ? $('#msg-check2').checked : null } : { ok: false, value: null, other: second }); };
    $('#msg-ok').onclick = () => finish(true);
    $('#msg-cancel').onclick = () => finish(false);
    $('#msg-other').onclick = () => { finish(false, true); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } };
    d.oncancel = (e) => { e.preventDefault(); finish(!cancel); };      // Esc: Cancel, or OK when there's only OK
    d.onclose = () => { if (!d.open) finish(false); };     // (open: a late signal from the box before this one)
    d.showModal();
    (input !== null ? inp : cancel && kind === 'danger' ? $('#msg-cancel') : $('#msg-ok')).focus();
    if (input !== null) inp.select();
  });
  msgCount++;
  const p = msgChain.then(run).finally(() => msgCount--);
  msgChain = p.catch(() => {});
  return p;
}
function say(text, kind) { if (msgCount < 4) msgBox({ text, kind }); }     // (a form's own scripts can't flood the screen)
async function ask(text, { ok = 'OK', cancel = 'Cancel', danger = /^(delete|throw away|close .* without|restart anyway|leave without)/i.test(String(text)) } = {}) {
  return (await msgBox({ text, kind: danger ? 'danger' : 'ask', ok, cancel })).ok;
}
// changes that would be lost: 'save', 'drop' or null (Cancel). what: the word for going on, as in "Close without saving"
async function askUnsaved(names, what = 'Close') {
  const one = names.length === 1, some = names.length > 6 ? [...names.slice(0, 5).map(bold), `and ${names.length - 5} more`] : names.map(bold);
  const r = await msgBox({ text: 'Unsaved changes\n\n' + (one ? `${bold(names[0])} has changes that are not saved.` : `These ${names.length} files have changes that are not saved:\n\n${some.map((n) => '• ' + n).join('\n')}`),
    kind: 'warn', ok: `${one ? 'Save' : 'Save all'} and ${what.toLowerCase()}`, cancel: 'Cancel', other: `${what} without saving` });
  return r.ok ? 'save' : r.other ? 'drop' : null;
}
async function askText(text, start = '', ok = 'OK') {
  const r = await msgBox({ text, kind: 'ask', ok, cancel: 'Cancel', input: String(start ?? '') });
  return r.ok ? r.value : null;
}
window.alert = (m) => say(m);
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
let statusTimer = null;
function status(msg, ms = 0) {
  $('#status').textContent = $('#status').title = msg;
  clearTimeout(statusTimer);
  if (ms) statusTimer = setTimeout(() => ($('#status').textContent = TOOL_TIPS[S.tool] || ''), ms);
}
let toastTimer = null;
// a small drawn icon from the sprite in template.html. A leading emoji in a message's title is swapped for its drawing
const eico = (n) => `<svg class="ei" aria-hidden="true"><use href="#eq-${n}"/></svg>`;
const TITLE_ICONS = { '🔒': 'lock', '🔓': 'unlock', '🔏': 'signed', '🔎': 'find', '📄': 'page', '📋': 'copy' };
const icoTitle = (t) => esc(t).replace(/^(🔒|🔓|🔏|🔎|📄|📋) /u, (m, e) => eico(TITLE_ICONS[e]));
function toast(msg, sub = '', ms = 2200, warn = false) {   // short banner that fades away by itself
  const el = $('#toast');
  if (!warn && $('#toast-rest') && el.classList.contains('on')) return;   // that one has a button to click: a passing hint doesn't replace it
  el.classList.toggle('warn', warn);
  el.innerHTML = icoTitle(msg) + (sub ? `<span class="sub">${esc(sub)}</span>` : '');
  const bar = $('#g-style').getBoundingClientRect();
  el.style.top = (bar.height && !STYBAR.at ? bar.bottom + 10 : $('#main').getBoundingClientRect().top + 14) + 'px';   // just under the toolbar, or the style bar
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), ms);
}
// stop: [words on a button, what it does], for the part of a job that can be left out
function busy(on, text = 'Working…', stop = null) { $('#busy').classList.toggle('on', on); $('#busy-text').textContent = text; const b = $('#busy-stop'); b.hidden = !stop; if (stop) { b.textContent = stop[0]; b.onclick = () => { b.hidden = true; stop[1](); }; } }
const skipReading = ['Skip reading', () => { OCR.cancel = true; ocrStop(); }];
// while it is on, the keyboard waits like the mouse does (Undo in the middle of a save would change what is being saved)
const isBusy = () => $('#busy').classList.contains('on') && !document.querySelector('dialog[open]');
for (const ev of ['keydown', 'keyup', 'paste']) window.addEventListener(ev, (e) => { if (isBusy()) { e.stopImmediatePropagation(); if (ev !== 'keyup' && !/^F\d+$/.test(e.key || '')) e.preventDefault(); } }, true);
const measureCtx = document.createElement('canvas').getContext('2d');
measureCtx.fontKerning = 'none';          // widths as the PDF will have them (PDF text isn't kerned)
// A text box's words as runs: { t, b, i, u, s } (bold, italic, underline, strikethrough). A box in one style has no
// it.runs: its style is the box's own (it.font, it.underline, it.strike). A box with mixed styles keeps it.runs,
// and it.text stays the plain words (search, export, copy).
function textRuns(it) { return it.runs?.length ? it.runs : [{ t: it.text, b: !!it.font?.bold, i: !!it.font?.italic, u: !!it.underline, s: !!it.strike }]; }
const runKey = (r) => (r.b ? 'b' : '') + (r.i ? 'i' : '');
function runLines(it) {                     // the runs cut into lines
  const lines = [[]];
  for (const r of textRuns(it)) r.t.split('\n').forEach((p, k) => { if (k) lines.push([]); if (p) lines[lines.length - 1].push({ ...r, t: p }); });
  return lines;
}
const runCss = (it, r) => `${r.i ? 'italic ' : ''}${r.b ? 'bold ' : ''}${it.size}px ${it.font ? it.font.css : FONT_CSS}`;
const screenWidth = (it) => (r) => { measureCtx.font = runCss(it, r); return measureCtx.measureText(r.t).width; };
// where each piece of each line goes: lines [{ y (baseline), w, segs: [{ ...run, x, w }] }]
function textLayout(it, widthOf) {
  return runLines(it).map((line, i) => {
    let x = it.x;
    const segs = line.map((r) => { const w = widthOf(r), sg = { ...r, x, w }; x += w; return sg; });
    return { y: it.y + it.size * BASELINE + i * it.size * LINE_H, w: x - it.x, segs };
  });
}
// tidy runs: join neighbours in the same style; none at all when the whole box is in the box's own style
function setRuns(it, runs) {
  const out = [];
  for (const r of runs) {
    if (!r.t) continue;
    const q = { t: r.t, b: !!r.b, i: !!r.i, u: !!r.u, s: !!r.s }, last = out[out.length - 1];
    if (last && ['b', 'i', 'u', 's'].every((k) => last[k] === q[k])) last.t += q.t; else out.push(q);
  }
  it.text = out.map((r) => r.t).join('');
  const base = { b: !!it.font?.bold, i: !!it.font?.italic, u: !!it.underline, s: !!it.strike };
  if (out.every((r) => ['b', 'i', 'u', 's'].every((k) => r[k] === base[k]))) delete it.runs; else it.runs = out;
}
function textSize(it) {
  const L = textLayout(it, screenWidth(it));
  return { w: Math.max(4, ...L.map((l) => l.w)), h: L.length * it.size * LINE_H, lines: it.text.split('\n') };
}
function bbox(it) {
  if (BOX_KINDS.has(it.kind) || SQUARE_KINDS.has(it.kind) || it.kind === 'note' || it.kind === 'field') return { x: it.x, y: it.y, w: it.w, h: it.h };
  if (it.kind === 'bubble') {
    if (it.tx === undefined) return { x: it.x, y: it.y, w: it.w, h: it.h };
    const x = Math.min(it.x, it.tx), y = Math.min(it.y, it.ty);
    return { x, y, w: Math.max(it.x + it.w, it.tx) - x, h: Math.max(it.y + it.h, it.ty) - y };
  }
  if (it.kind === 'pen') {
    const xs = it.points.map((p) => p[0]), ys = it.points.map((p) => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (LINE_KINDS.has(it.kind)) {
    const x = Math.min(it.x1, it.x2), y = Math.min(it.y1, it.y2);
    return { x, y, w: Math.abs(it.x2 - it.x1), h: Math.abs(it.y2 - it.y1) };
  }
  const t = textSize(it);
  if (it.cover) {                                  // an edit of the PDF's text: its cover counts too
    const c = it.cover, x = Math.min(it.x, c.x), y = Math.min(it.y, c.y);
    return { x, y, w: Math.max(it.x + t.w, c.x + c.w) - x, h: Math.max(it.y + t.h, c.y + c.h) - y };
  }
  return { x: it.x, y: it.y, w: t.w, h: t.h };
}
function arrowHead(it) {
  const L = Math.max(9, it.width * 4), a = Math.atan2(it.y2 - it.y1, it.x2 - it.x1), d = (150 * Math.PI) / 180;
  return [[it.x2 + L * Math.cos(a + d), it.y2 + L * Math.sin(a + d)], [it.x2 + L * Math.cos(a - d), it.y2 + L * Math.sin(a - d)]];
}
// Word-wrap for speech bubbles. Arial has the same letter widths as the Helvetica used in the saved PDF.
function wrapText(text, size, maxW) {
  measureCtx.font = `${size}px ${FONT_CSS}`;
  const fits = (s) => measureCtx.measureText(s).width <= maxW;
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (fits(line + word)) { line += word; continue; }
      if (line.trim()) out.push(line.trimEnd());
      line = /^\s+$/.test(word) ? '' : word;
      while (line && !fits(line)) {                    // a word longer than the bubble: break it
        let n = line.length - 1;
        while (n > 1 && !fits(line.slice(0, n))) n--;
        out.push(line.slice(0, n)); line = line.slice(n);
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}
const bubblePad = (it) => Math.max(4, it.size * 0.55);
function bubbleTextHeight(it) {
  return wrapText(it.text || ' ', it.size, Math.max(10, it.w - 2 * bubblePad(it))).length * it.size * LINE_H + 2 * bubblePad(it);
}
// Outline of a speech bubble: rounded box + tail. Returns the pieces both the screen and the PDF draw.
function bubbleGeom(it) {
  const { x, y, w, h } = it, r = Math.max(0, Math.min(8, w / 4, h / 4));
  const g = { r, tail: null };
  if (it.tx === undefined) return g;
  const tx = it.tx, ty = it.ty, inset = Math.max(1, it.width);
  let side = null;
  if (ty > y + h) side = 'b'; else if (ty < y) side = 't'; else if (tx < x) side = 'l'; else if (tx > x + w) side = 'r';
  if (!side) return g;
  const horiz = side === 'b' || side === 't', len = horiz ? w : h;
  const bw = Math.max(4, Math.min(22, Math.min(w, h) * 0.45, len - 2 * r - 2));
  if (horiz) {
    const cx = clamp(tx, x + r + bw / 2, x + w - r - bw / 2), ey = side === 'b' ? y + h : y, dir = side === 'b' ? -1 : 1;
    g.tail = { b1: [cx - bw / 2, ey], b2: [cx + bw / 2, ey], i1: [cx - bw / 2, ey + dir * inset], i2: [cx + bw / 2, ey + dir * inset], tip: [tx, ty] };
  } else {
    const cy = clamp(ty, y + r + bw / 2, y + h - r - bw / 2), ex = side === 'r' ? x + w : x, dir = side === 'r' ? -1 : 1;
    g.tail = { b1: [ex, cy - bw / 2], b2: [ex, cy + bw / 2], i1: [ex + dir * inset, cy - bw / 2], i2: [ex + dir * inset, cy + bw / 2], tip: [tx, ty] };
  }
  return g;
}
const CHECK_PTS = [[[0.12, 0.55], [0.4, 0.83], [0.9, 0.17]]];
const CROSS_PTS = [[[0.18, 0.18], [0.82, 0.82]], [[0.82, 0.18], [0.18, 0.82]]];
const stampWidth = (it) => Math.max(1, it.w * 0.13);
// The number's size by its digits, then shrunk (for this marker only) when it would not fit across the
// circle, measured in the bold font the saved PDF uses, so the screen and the file agree.
let markerBold = null;
function markerFont(it) {
  const label = String(it.n), base = it.h * (label.length >= 3 ? 0.4 : label.length === 2 ? 0.5 : 0.6);
  let w1;
  try { w1 = (markerBold ||= PDFLib.StandardFontEmbedder.for('Helvetica-Bold')).widthOfTextAtSize(label, 1); } catch (e) { w1 = label.length * 0.6; }
  return Math.min(base, (it.w * 0.8) / Math.max(w1, 0.01));
}
function contrastOn(hex) {
  const [r, g, b] = hexRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? '#000000' : '#ffffff';
}
// Stamps: bold wording in a rounded border, with optional smaller lines (a date, a note) and a signature line.
// Layout is in units where the main wording's font size is 1; a one-line stamp looks exactly as before.
const STAMP_SIZES = [['Small', 24], ['Medium', 36], ['Large', 52], ['Extra large', 72]];   // height of a one-line stamp, in points
const STAMP_SIZE_KEY = 'quickpdf.stampSize.v1';
const ST = { padY: 0.393, padX: 0.607, sub: 0.5, gap: 0.3, sigH: 1.25, sigMinW: 6 };
const STAMP_H1 = 2 * ST.padY + 1;                // height of a one-line stamp, in units
const stampPads = (it) => (it.dbl ? [ST.padX + 0.22, ST.padY + 0.12] : [ST.padX, ST.padY]);   // a double border needs more room
function stampDefaultH() { const v = +localStorage.getItem(STAMP_SIZE_KEY); return v >= 8 && v <= 200 ? v : 36; }
function setStampDefaultH(h) { try { localStorage.setItem(STAMP_SIZE_KEY, String(h)); } catch (e) { /* ignore */ } }
const stampLabel = (it) => stampLines(it)[0];
const stampLines = (it) => (it.lines?.length ? it.lines : [it.label || 'COPY']);
const STAMP_FONTS = { sans: ['Helvetica, Arial, sans-serif', 'Helvetica-Bold'], narrow: ["'QP Oswald', 'Arial Narrow', sans-serif", 'Oswald-Bold'], serif: ["'Times New Roman', Times, 'Liberation Serif', serif", 'Times-Bold'],
                      mono: ["'Courier New', Courier, 'Liberation Mono', monospace", 'Courier-Bold'] };
const STAMP_THIN = { 'Helvetica-Bold': 'Helvetica', 'Times-Bold': 'Times-Roman', 'Courier-Bold': 'Courier' };      // lines that are not bold (the narrow font only comes in bold)
const stampFontCss = (it) => (STAMP_FONTS[it?.font] || STAMP_FONTS.sans)[0];
// A line's width at size 1. A tick box in it (BOX) is drawn, not written
const BOX = '\uE000', BOX_W = 0.78, LOGO = '\uE001', DRAWN = /([\uE000\uE001])/;      // (LOGO: a picture as a line of its own or in one)
const drawnW = (c, it) => (c === BOX ? BOX_W : (it?.logoA || 1) * 1.06);
const stampShown = (t) => t.replaceAll(BOX, '☐').replaceAll(LOGO, '▣'), stampTyped = (t) => t.replaceAll('☐', BOX).replaceAll('▣', LOGO);
function stampUnits(label, it = null, ls = 0, thin = false) {
  measureCtx.font = `${thin ? 'normal' : 'bold'} 100px ${stampFontCss(it)}`;
  return label.split(DRAWN).reduce((w, t) => w + (!t ? 0 : t === BOX || t === LOGO ? drawnW(t, it) : measureCtx.measureText(t).width / 100), 0) + ls * Math.max(0, [...label].length - 1);
}
const stampDated = (it, i) => i > 0 && (i === it.dateLine || i === it.timeLine);
// How big each line is, next to the main one. Stamps made with lines of their own say so (rs: [{ f, c: colour, n: not bold }])
const stampLineF = (it, i) => (it.rs ? it.rs[i]?.f || 1 : i === 0 ? 1 : stampDated(it, i) && it.bigDate ? 0.75 : ST.sub);
const stampThin = (it, i) => !!it.rs?.[i]?.n && it.font !== 'narrow';
const stampLineW = (it, t, i) => stampUnits(t, it, i ? 0 : it.spacing || 0, stampThin(it, i)) * stampLineF(it, i);
const ROUNDISH = new Set(['round', 'seal']), POINTED = new Set(['arrow', 'flag']);
// A text's width in a PDF font at size 1, letter by letter: pdf-lib counts kerning in, but writes the letters without it
const plainWidth = (font, t) => [...t].reduce((w, c) => w + font.widthOfTextAtSize(c, 1), 0);
// Its size in units, and for an arrow or a round one the middle of the wording and the arrow's point:
// wide enough that every line stays inside the outline
function stampLayout(it) {
  if (it.pic) return { wu: STAMP_H1 * (it.picA || 1), hu: STAMP_H1 };
  if (it.shape) return stampShapeLayout(it);
  const lines = stampLines(it);
  const [px, py] = stampPads(it);
  let h = py, w = 0;
  lines.forEach((t, i) => { h += stampLineF(it, i) + (i ? ST.gap : 0); w = Math.max(w, stampLineW(it, t, i)); });
  if (it.sigLine) { w = Math.max(w, ST.sigMinW); h += ST.gap + sigRowH(it, w); }
  return { wu: w + 2 * px, hu: h + py };
}
// Height of the signature row (units). The box width follows the wording, so a bigger signature
// only gets taller while it still fits across the stamp; with no signature it is space to sign by hand.
function sigRowH(it, innerW) {
  const want = ST.sigH * (it.sigScale || 1);
  if (!(it.img || it.sigStrokes)) return want;
  const xMark = !it.lineStyle || it.lineStyle === 'x';
  const avail = (innerW - (xMark ? stampUnits('X', it) * ST.sub + 0.12 : 0)) * 0.94;
  return Math.max(ST.sigH, Math.min(want + 0.1, avail / (it.sigAspect || 3)) - 0.1);
}
// How many lines stand above the signature line: all of them, unless it was dragged up. -1: there is none
const stampSigAt = (it) => (it.sigLine ? Math.min(it.sigAt ?? 99, stampLines(it).length) : -1);
function stampShapeLayout(it) {
  const lines = stampLines(it), [px, py] = stampPads(it), rows = [], ws = lines.map((t, i) => stampLineW(it, t, i));       // rows: [half its width, top, bottom] in units
  const w = Math.max(...ws, it.sigLine ? ST.sigMinW : 0), at = stampSigAt(it);
  let y = 0;
  const sign = () => { const h = sigRowH(it, w); if (rows.length) y += ST.gap; rows.push([w / 2, y + h * 0.35, y + h]); y += h; };
  lines.forEach((t, i) => { if (i === at) sign(); const f = stampLineF(it, i); if (rows.length) y += ST.gap; rows.push([ws[i] / 2, y + 0.12 * f, y + 0.9 * f]); y += f; });
  if (at === lines.length) sign();
  const far = ([, a, b]) => Math.max(Math.abs(a - y / 2), Math.abs(b - y / 2));
  const pad = it.dbl ? 0.6 : 0.44, corner = Math.max(...rows.map((r) => Math.hypot(r[0], far(r))));
  if (ROUNDISH.has(it.shape)) {
    const arcs = it.arcT || it.arcB ? stampArcs(it, corner + 0.3) : null, wavy = it.shape === 'seal' ? 0.34 : 0;
    const R = (arcs ? arcs.out + (it.dbl ? 0.42 : 0.28) : corner + pad) + wavy;
    return { wu: 2 * R, hu: 2 * R, w, h: y, cx: R, arcs };
  }
  if (it.shape === 'oval') {                      // the smallest one round all lines, neither a sausage nor a ball
    const k = clamp(Math.max(...rows.map((r) => r[0])) / Math.max(...rows.map(far)), 1.3, 2.2), b = Math.max(...rows.map((r) => Math.hypot(r[0] / k, far(r))));
    return { wu: 2 * (b * k + pad), hu: 2 * (b + pad), w, h: y, cx: b * k + pad };
  }
  const hu = y + 2 * py;
  if (it.shape === 'octagon') {                   // like a stop sign, stretched to the words
    const c = hu * 0.29, half = Math.max(hu / 2, Math.max(...rows.map((r) => r[0] + Math.max(0, c - (hu / 2 - far(r))))) + pad);
    return { wu: 2 * half, hu, w, h: y, cx: half, cut: c };
  }
  if (it.shape === 'flag') { const n = Math.min(hu * 0.32, 0.9), wu = w + 2 * px + n; return { wu, hu, w, h: y, cx: it.dir === 'right' ? n + px + w / 2 : px + w / 2, tip: n }; }
  const tip = Math.min(hu * 0.5, 1.7), cx = Math.max(...rows.map((r) => r[0] + tip * far(r) * 2 / hu)) + (it.dbl ? 0.68 : 0.5), wu = cx + w / 2 + px;
  return { wu, hu, w, h: y, cx: it.dir === 'right' ? wu - cx : cx, tip };
}
// Words round the edge of a round stamp: the ring they stand in (from r0 to out) and every letter's middle, as an angle from
// the top (or, along the bottom, from the bottom). The ring grows until both fit with room between them
const ARC_F = 0.6;
function stampArcs(it, r0) {
  const f = ARC_F, wide = (t) => [...(t || '')].map((c) => (stampUnits(c, it) + 0.09) * f), top = wide(it.arcT), bot = wide(it.arcB), sum = (l) => l.reduce((a, b) => a + b, 0);
  const at = (r) => [r + 0.32 * f, r + 0.7 * f];      // the letters' feet along the top; the middle of the letters along the bottom
  while (sum(top) / at(r0)[0] + sum(bot) / at(r0)[1] > (top.length && bot.length ? 5.3 : 5.6)) r0 *= 1.03;
  const [rt, rm] = at(r0), spread = (ws, r) => { let a = -sum(ws) / r / 2; return ws.map((w) => { const m = a + w / r / 2; a += w / r; return m; }); };
  return { r0, out: r0 + 1.36 * f, f, rt, rb: r0 + 1.05 * f, top: spread(top, rt), bot: spread(bot, rm) };
}
// An outline as drawing steps, the same on the screen (svgSteps) and in the saved PDF: q.arrow { tip, right }, q.oval, or a box with round corners
function stampOutline(q) {
  const { x, y, w, h, r } = q, X = x + w, Y = y + h;
  if (q.oval) { const k = 0.5523, a = w / 2, b = h / 2, cx = x + a, cy = y + b; return [['M', X, cy], ['C', X, cy + b * k, cx + a * k, Y, cx, Y], ['C', cx - a * k, Y, x, cy + b * k, x, cy], ['C', x, cy - b * k, cx - a * k, y, cx, y], ['C', cx + a * k, y, X, cy - b * k, X, cy], ['Z']]; }
  if (q.cut) { const c = q.cut; return [['M', x + c, y], ['L', X - c, y], ['L', X, y + c], ['L', X, Y - c], ['L', X - c, Y], ['L', x + c, Y], ['L', x, Y - c], ['L', x, y + c], ['Z']]; }
  if (q.seal) {                                 // a wavy edge: n bumps between the inner radius and the outer one
    const { n, amp } = q.seal, cx = x + w / 2, cy = y + h / 2, R = w / 2, v = R - amp, step = Math.PI * 2 / n, c = 2 * R - v * Math.cos(step / 2), out = [['M', cx, cy - v]];
    for (let i = 1; i <= n; i++) { const m = (i - 0.5) * step, a = i * step; out.push(['Q', cx + c * Math.sin(m), cy - c * Math.cos(m), cx + v * Math.sin(a), cy - v * Math.cos(a)]); }
    return [...out, ['Z']];
  }
  if (q.flag) { const n = q.flag.tip, f = q.flag.left ? (v) => x + X - v : (v) => v; return [['M', f(x + r), y], ['L', f(X), y], ['L', f(X - n), y + h / 2], ['L', f(X), Y], ['L', f(x + r), Y], ['Q', f(x), Y, f(x), Y - r], ['L', f(x), y + r], ['Q', f(x), y, f(x + r), y], ['Z']]; }
  if (q.arrow) { const t = q.arrow.tip, f = q.arrow.right ? (v) => x + X - v : (v) => v; return [['M', f(x), y + h / 2], ['L', f(x + t), y], ['L', f(X - r), y], ['Q', f(X), y, f(X), y + r], ['L', f(X), Y - r], ['Q', f(X), Y, f(X - r), Y], ['L', f(x + t), Y], ['Z']]; }
  return [['M', x + r, y], ['L', X - r, y], ['Q', X, y, X, y + r], ['L', X, Y - r], ['Q', X, Y, X - r, Y], ['L', x + r, Y], ['Q', x, Y, x, Y - r], ['L', x, y + r], ['Q', x, y, x + r, y], ['Z']];
}
// Worn ink: small gaps in the stamp that the page shows through, more of them in some places than in others, like rubber on
// paper. Every stamp placed has its own (it.tex), and it stays the same on the screen, in print and in the saved PDF.
const WEAR = new Map();
function stampWear(it) {
  const L = stampLayout(it), much = (it.wear || 50) / 50, key = [it.tex, much, L.wu.toFixed(2), L.hu.toFixed(2)].join();
  let specks = WEAR.get(key);
  if (!specks) {
    let n = it.tex >>> 0; const rnd = () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const step = Math.max(0.11, Math.sqrt(L.wu * L.hu / 3200)), nx = Math.ceil(L.wu / step), ny = Math.ceil(L.hu / step), big = 1.1, gw = Math.ceil(L.wu / big) + 2, patch = Array.from({ length: gw * (Math.ceil(L.hu / big) + 2) }, rnd);
    const worn = (x, y) => { const i = Math.floor(x / big), j = Math.floor(y / big), s = (t) => t * t * (3 - 2 * t), a = s(x / big - i), b = s(y / big - j), v = (p, q) => patch[q * gw + p]; return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b; };
    specks = [];
    const near = Array.from({ length: nx * ny }, () => []);
    for (let tries = nx * ny; tries--;) {
      const cx = rnd() * L.wu, cy = rnd() * L.hu, w = worn(cx, cy), hit = rnd(), size = rnd(), turn = rnd() * 6.28, r = step * Math.min(0.55, (0.1 + 0.36 * size * size * (0.5 + w * 0.7)) * (0.7 + 0.3 * much));
      if (hit > (0.1 + 0.9 * Math.max(0, (w - 0.35) / 0.65)) * much) continue;
      const i = Math.floor(cx / step), j = Math.floor(cy / step); let free = true;                    // none overlap: two gaps on each other would be ink again
      for (let b = Math.max(0, j - 1); b <= Math.min(ny - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nx - 1, i + 1); a++) for (const [x, y, q] of near[b * nx + a]) if (Math.hypot(x - cx, y - cy) < q + r) free = false;
      if (!free) continue;
      near[j * nx + i].push([cx, cy, r]);
      specks.push(Array.from({ length: 5 }, (_, k) => { const q = turn + k * 1.2566, d = r * (0.55 + 0.45 * rnd()); return [(cx + Math.cos(q) * d) / L.wu, (cy + Math.sin(q) * d) / L.hu]; }));
    }
    if (WEAR.size > 200) WEAR.clear();
    WEAR.set(key, specks);
  }
  const m = it.h * 0.1, x = it.x - m, y = it.y - m, X = it.x + it.w + m, Y = it.y + it.h + m, f = (v) => +v.toFixed(2);
  return [['M', x, y], ['L', X, y], ['L', X, Y], ['L', x, Y], ['Z'], ...specks.flatMap((p) => [...p.map(([a, b], k) => [k ? 'L' : 'M', f(it.x + a * it.w), f(it.y + b * it.h)]), ['Z']])];
}
let wearId = 0;
const svgSteps = (l) => l.map(([k, ...v]) => k + v.join(' ')).join('');
const pdfSteps = (l) => l.map(([k, ...v]) => (k === 'M' ? PDFLib.moveTo(...v) : k === 'L' ? PDFLib.lineTo(...v) : k === 'Q' ? PDFLib.appendQuadraticCurve(...v) : k === 'C' ? PDFLib.appendBezierCurve(...v) : PDFLib.closePath()));
const stampAspect = (it) => { const l = stampLayout(it); return l.wu / l.hu; };
const stampHFor = (it, size) => size * stampLayout(it).hu / STAMP_H1;     // size = height a one-line stamp would have
const stampSizeOf = (it) => it.h * STAMP_H1 / stampLayout(it).hu;
// Where everything in a stamp goes, shared by the screen (SVG) and the saved PDF.
// Two colours that can't be read on each other (a blue date on a red stamp): the date is then in the wording's colour
function tooClose(a, b) { const L = (c) => { const [r, g, h] = hexRgb(c).map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * h + 0.05; }, p = L(a), q = L(b); return Math.max(p, q) / Math.min(p, q) < 3; }
function stampParts(it) {
  if (it.pic) return { borders: [], texts: [], rings: [], boxes: [], logos: [], rule: null, sig: null, fill: null };
  const L = stampLayout(it), u = it.h / L.hu, sx = it.w / (L.wu * u), lines = stampLines(it);
  const bw = STAMP_H1 * u * (it.border === 'thin' ? 0.035 : 0.08), rr = it.square ? 0 : STAMP_H1 * u * 0.14, borders = [];
  const at = (d) => {                            // the outline, d further in
    const q = { x: it.x + d, y: it.y + d, w: it.w - 2 * d, h: it.h - 2 * d, r: Math.max(0, rr - d) };
    if (it.shape === 'round' || it.shape === 'oval') q.oval = true;
    if (it.shape === 'octagon') q.cut = L.cut * u - d * 0.586;
    if (it.shape === 'seal') q.seal = { n: Math.round(Math.PI * L.wu / 0.62), amp: 0.17 * u };
    if (it.shape === 'flag') { const n = L.tip * u * sx, m = it.h / 2, k = d * (n + Math.hypot(n, m)) / m, left = it.dir === 'right'; q.w = it.w - d - k; q.x = it.x + (left ? k : d); q.flag = { tip: n * (m - d) / m, left }; }
    if (it.shape === 'arrow') { const tip = L.tip * u * sx, m = it.h / 2, k = d * Math.hypot(tip, m) / m, right = it.dir === 'right'; q.w = it.w - d - k; q.x = it.x + (right ? d : k); q.arrow = { tip: tip * (m - d) / m, right }; }
    return q;
  };
  let fill = null;
  const dash = it.border === 'dash' ? [2.6 * bw, 1.7 * bw] : it.border === 'dot' ? [0, 1.75 * bw] : null;
  if (it.shape || it.fill || it.tint || dash) {
    if (it.dbl) borders.push({ ...at(bw * 0.28), sw: bw * 0.55 });
    if (it.fill || it.tint) fill = at(it.dbl ? bw * (it.fill ? 1.35 : 1.5) : 0);
    if (it.fill) { /* solid: no border needed */ }
    else if (it.dbl) borders.push({ ...at(bw * 1.5), sw: bw * 0.55 });
    else if (it.border !== 'none') borders.push({ ...at(bw / 2), sw: dash && it.border === 'dash' ? bw * 0.8 : bw, dash: it.shape === 'seal' ? null : dash });
  } else if (it.dbl) {
    const t = bw * 0.55, g = bw * 1.5;
    borders.push({ x: it.x + t / 2, y: it.y + t / 2, w: it.w - t, h: it.h - t, r: rr, sw: t });
    borders.push({ x: it.x + g, y: it.y + g, w: it.w - 2 * g, h: it.h - 2 * g, r: Math.max(0, rr - g * 0.7), sw: t });
  } else if (it.border !== 'none') borders.push({ x: it.x + bw / 2, y: it.y + bw / 2, w: it.w - bw, h: it.h - bw, r: rr, sw: bw });
  const cx = it.shape ? it.x + L.cx * u * sx : it.x + it.w / 2, texts = [], on = it.fill ? contrastOn(it.color) : null;      // on: the wording's colour on a filled stamp
  const [px, py] = stampPads(it), boxes = [], rings = [], logos = [];
  if (ROUNDISH.has(it.shape)) {                 // the ring inside, and the words round the edge
    const my = it.y + it.h / 2, ring = (r, more) => rings.push({ x: cx - r, y: my - r, w: 2 * r, h: 2 * r, r: 0, oval: true, sw: STAMP_H1 * u * 0.03, ...more });
    if (L.arcs && it.border !== 'none') ring(L.arcs.r0 * u);
    if (it.shape === 'seal' && it.border !== 'none') ring(it.w / 2 - (it.dbl ? 0.42 : dash ? 0.36 : 0.31) * u, dash && { dash, sw: bw * 0.8 });      // dashed or dotted: this ring, the wavy edge stays whole
    if (L.arcs) {
      const { f, rt, rb, top, bot } = L.arcs, put = (t, a, up) => { const w = stampUnits(t, it) * f * u, r = (up ? rt : rb) * u, turn = up ? a : -a; if (t.trim()) texts.push({ t, f: f * u, a: turn, x: cx + r * Math.sin(a) - w / 2 * Math.cos(turn), y: my + (up ? -1 : 1) * r * Math.cos(a) - w / 2 * Math.sin(turn), w, ls: 0, color: on }); };
      [...(it.arcT || '')].forEach((t, i) => put(t, top[i], true)); [...(it.arcB || '')].forEach((t, i) => put(t, bot[i], false));
    }
  }
  let cur = it.shape ? it.y + (L.hu - L.h) / 2 * u : it.y + py * u;
  let rule = null, sig = null, first = true;
  const sigAt = stampSigAt(it), sign = () => {
    if (!first) cur += ST.gap * u;
    first = false;
    const rowH = sigRowH(it, it.shape ? L.w : L.wu - 2 * px), f = ST.sub * u, x0 = it.shape ? cx - L.w / 2 * u * sx : it.x + px * u * sx, x2 = it.shape ? cx + L.w / 2 * u * sx : it.x + it.w - px * u * sx, base = cur + rowH * u - 0.05 * u;
    const xMark = !it.lineStyle || it.lineStyle === 'x';
    if (xMark) texts.push({ t: 'X', f, x: x0, y: base, w: stampUnits('X', it) * f, color: on });
    const x1 = xMark ? x0 + stampUnits('X', it) * f + 0.12 * u : x0;
    rule = { x1, x2, y: base, sw: STAMP_H1 * u * 0.036, dash: it.lineStyle === 'dash' ? [0.32 * u, 0.2 * u] : null };
    if (it.img || it.sigStrokes) {                // the signature sits on the line, dipping just below it
      const hMax = (rowH + 0.1) * u, wMax = (x2 - x1) * 0.94, a = it.sigAspect || 3;
      let h = hMax, w = h * a;
      if (w > wMax) { w = wMax; h = w / a; }
      if (it.sigBase != null) {                   // it knows where the line crosses it: what hangs below must fit in the stamp, what stands above in its row
        const b = it.sigBase, below = sigAt < lines.length ? ST.gap * 0.8 * u : it.y + it.h - bw * 1.3 - base, k = Math.min(1, b < 1 ? below / (h * (1 - b)) : 1, b > 0 ? (rowH + ST.gap * 0.6) * u / (h * b) : 1);
        w *= k; h *= k;
      }
      sig = { x: x1 + (x2 - x1 - w) / 2, y: it.sigBase != null ? base - h * it.sigBase : base + 0.18 * u - h, w, h };
      if (it.sigDx || it.sigDy) {                 // moved by hand in the stamp maker; its middle stays inside the stamp
        const mx = clamp(sig.x + w / 2 + (it.sigDx || 0) * u * sx, it.x, it.x + it.w), my = clamp(sig.y + h / 2 + (it.sigDy || 0) * u, it.y, it.y + it.h);
        sig.x = mx - w / 2; sig.y = my - h / 2;
      }
    }
    cur = base + 0.05 * u;
  };
  lines.forEach((t, i) => {
    if (i === sigAt) sign();
    const f = stampLineF(it, i) * u;
    if (!first) cur += ST.gap * u;
    first = false;
    const ls = i === 0 ? it.spacing || 0 : 0, thin = stampThin(it, i), k = f * sx, w = Math.max(f * 0.2, stampLineW(it, t, i) * u * sx), own = it.rs ? it.rs[i]?.c : stampDated(it, i) ? it.dateColor : null;
    const color = (own && !(on && tooClose(own, it.color)) ? own : null) || on, line = { f, y: cur + 0.86 * f, ls, thin, color, outline: i === 0 && it.outline }, bits = t.split(DRAWN);
    let x = cx - w / 2;
    if (bits.length === 1) texts.push({ t, x, w, ...line });
    else for (const bit of bits) {               // words, tick boxes and pictures in turn; a space at an end only takes room
      if (!bit) continue;
      if (bit === BOX) { const s = 0.62 * f; boxes.push({ x: x + 0.08 * k, y: line.y - 0.68 * f, w: s * sx, h: s, r: 0, sw: 0.075 * f, color }); x += (BOX_W + ls) * k; continue; }
      if (bit === LOGO) { if (it.logo) logos.push({ x: x + (it.logoA || 1) * 0.03 * k, y: cur - 0.04 * f, w: (it.logoA || 1) * k, h: f }); x += drawnW(LOGO, it) * k + ls * k; continue; }
      const lead = stampUnits(bit.slice(0, bit.length - bit.trimStart().length), it, 0, thin) * k, words = bit.trim();
      if (words) texts.push({ t: words, x: x + lead, w: stampUnits(words, it, ls, thin) * k, ...line });
      x += stampUnits(bit, it, ls, thin) * k + (ls ? ls * k : 0);
    }
    cur += f;
  });
  if (sigAt === lines.length) sign();
  return { borders, texts, rings, boxes, logos, rule, sig, fill, on };
}
// ---- saved stamp designs (Stamp ▾ menu and the stamp creator) ----
const STAMPS_KEY = 'quickpdf.stamps.v1', STAMP_CUR_KEY = 'quickpdf.stampCur.v1', STAMP_WORD_KEY = 'quickpdf.stampWord.v1', STAMP_HERE_KEY = 'quickpdf.stampHere.v1';
const STAMP_COLORS = ['#d32f2f', '#1e40af', '#2e7d32', '#222222'];
// stamps offer each month-name format twice: DEC 19/26 and Dec 19/26
const stampDateFmts = () => [...DATE_FMTS, ...DAY_FMTS].flatMap((f) => (f.includes('MMM') ? [f, f.replace('MMM', 'Mmm').replace('WWW', 'Www')] : [f]));
const DATE_FMTS = ['MMM D/YY', 'MMM DD YYYY', 'MMM D, YYYY', 'D MMM YYYY', 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'], DAY_FMTS = ['WWW MMM D/YY', 'WWW, MMM D, YYYY'];      // (with the day of the week: stamps only)
const TIME_FMTS = ['h:mm A', 'HH:mm'];
const fmtTime = (fmt, d = new Date()) => { const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0'); return fmt === 'HH:mm' ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`; };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
// The date put on stamps: today, unless changed in the Stamp menu (for back- or post-dating; until pdFU closes)
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const stampDateNow = () => (S.stampDate && S.stampDate !== todayISO() ? new Date(S.stampDate + 'T12:00:00') : new Date());
function fmtDate(fmt, d = stampDateNow()) {
  const p2 = (n) => String(n).padStart(2, '0'), mon = MONTHS[d.getMonth()], day = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getDay()];
  const v = { WWW: day, Www: day[0] + day.slice(1).toLowerCase(), YYYY: d.getFullYear(), YY: p2(d.getFullYear() % 100), MMM: mon, Mmm: mon[0] + mon.slice(1).toLowerCase(), MM: p2(d.getMonth() + 1), DD: p2(d.getDate()), D: d.getDate() };
  return fmt.replace(/WWW|Www|YYYY|YY|MMM|Mmm|MM|DD|D/g, (k) => v[k]);
}
function loadStamps() {
  const here = { id: 'sign-here', main: 'SIGN HERE', shape: 'arrow', fill: true };
  const pics = (l) => { for (const d of l) { if (d.pic && d.img) S.images[d.pic] = d.img; if (d.logo?.img) S.images[d.logo.key] = d.logo.img; } return l; };
  try {
    const v = JSON.parse(localStorage.getItem(STAMPS_KEY));
    if (Array.isArray(v) && v.length) {          // stamps kept from before there were arrows: the ready-made one joins them, once
      if (!loadJson(STAMP_HERE_KEY, false)) { saveJson(STAMP_HERE_KEY, true); if (!v.some((d) => d.shape)) v.push(here); }
      return pics(v);
    }
  } catch (e) { /* ignore */ }
  saveJson(STAMP_HERE_KEY, true);
  const list = [{ id: 'copy', main: 'COPY' }, { id: 'received', main: 'RECEIVED' }, { id: 'paid', main: 'PAID' },
                { id: 'received-signed', main: 'RECEIVED', date: 'MMM D/YY', sigLine: true },
                { id: 'received-dater', main: 'RECEIVED', date: 'MMM DD YYYY', bigDate: true, color: '#1e40af', dateColor: '#d32f2f',
                  outline: true, square: true, border: 'thin', sigLine: true, lineStyle: 'dash' }, here];
  const old = localStorage.getItem(STAMP_WORD_KEY);     // wording picked before stamp designs existed
  if (old) {
    let s = list.find((x) => x.main === old && !x.date);
    if (!s) list.push(s = { id: 's' + Date.now(), main: old });
    try { localStorage.setItem(STAMP_CUR_KEY, s.id); } catch (e) { /* ignore */ }
  }
  return list;
}
function saveStamps() { try { localStorage.setItem(STAMPS_KEY, JSON.stringify(S.stamps)); return true; } catch (e) { return false; } }
const curStamp = () => S.stamps.find((s) => s.id === localStorage.getItem(STAMP_CUR_KEY)) || S.stamps[0];
function setCurStamp(id) { try { localStorage.setItem(STAMP_CUR_KEY, id); } catch (e) { /* ignore */ } updateStampButton(); }
// A design -> the fields of a stamp item. The date is today's, written in as plain text.
const stampWorn = (d) => (d.worn ? { tex: stampTex(), ...(d.worn !== true && d.worn !== 50 ? { wear: d.worn } : {}) } : {});
const stampTex = () => Math.floor((stampTilt + 1) * 5e5) + 1;       // another print each time, like the tilt
// ---- lines: rows [{ p: [words or a part that fills itself in], f: size, c: colour, n: not bold, lc: as typed }] ----
// Parts: { k: 'date' | 'time', f: format }, name, file, page, pages, line (a blank to write on), box (a tick box)
const PART_NAMES = { date: 'Date', time: 'Time', name: 'My name', file: 'File name', page: 'Page', pages: 'Total pages', line: 'Blank line', box: 'Tick box', ask: 'Question', count: 'Counting number', logo: 'Picture' };
const isLive = (p) => ['page', 'pages', 'ask', 'count'].includes(p.k);      // not the same on every page, or not known before stamping: kept with the stamp
// The next number of each counting stamp and the answers given last, apart from the designs: { design's id: { n, last: { question: answer } } }
const STAMP_STATE_KEY = 'quickpdf.stampState.v1';
const stampState = (id) => { const o = loadJson(STAMP_STATE_KEY, {})?.[id] || {}; return { n: Number.isInteger(o.n) && o.n >= 0 ? o.n : 1, last: o.last && typeof o.last === 'object' ? o.last : {} }; };
const setStampState = (id, v) => { const all = loadJson(STAMP_STATE_KEY, {}); saveJson(STAMP_STATE_KEY, { ...all, [id]: { ...stampState(id), ...v } }); };
// A number is used up once stamped. Undone (none of those stamps left in the PDF), it is given out again; redone, it is taken again
const numsUsed = [], numsFreed = [];
function takeNumbers(id, count, ids, from = null) {
  if (from === null) from = nextNumber(id);
  setStampState(id, { n: from + count }); numsUsed.push({ id, doc: S.pdf, n: from, next: from + count, ids });
  return from;
}
function nextNumber(id) {
  const { n: was } = stampState(id), here = (u) => S.items.some((i) => u.ids.includes(i.id)); let n = was;
  const last = (l, key) => { const k = l.findLastIndex((u) => u.id === id), u = l[k]; return u && u.doc === S.pdf && u[key] === n ? [k, u] : null; };
  for (let t; (t = last(numsFreed, 'n')) && here(t[1]);) { n = t[1].next; numsUsed.push(...numsFreed.splice(t[0], 1)); }
  for (let t; (t = last(numsUsed, 'next')) && !here(t[1]);) { n = t[1].n; numsFreed.push(...numsUsed.splice(t[0], 1)); }
  if (n !== was) setStampState(id, { n });
  return n;
}
function stampPart(p, page = 0, v = {}) {
  if (p.k === 't') return p.t;
  if (p.k === 'ask') return v.ans ? v.ans[p.q] ?? '' : p.q;
  if (p.k === 'count') return String(v.num ?? 1).padStart(v.pad || 1, '0');
  if (p.k === 'logo') return LOGO;
  if (p.k === 'date') return fmtDate(p.f || 'MMM D, YYYY');
  if (p.k === 'time') return fmtTime(p.f);
  if (p.k === 'name') return noteAuthor();
  if (p.k === 'file') return (S.fileName || 'File name').replace(/\.pdf$/i, '');
  if (p.k === 'page') return String(page + 1);
  if (p.k === 'pages') return String(S.pages.length || 1);
  return p.k === 'line' ? '_'.repeat(12) : p.k === 'box' ? BOX : '';
}
// (a question not answered yet: a blank after the line's own words, "PO ____"; alone on its line, what it asks)
const stampRowText = (row, lower, page, v) => row.p.map((p) => { const t = typeof p === 'string' ? p : p.k === 'ask' && !v?.ans && row.p.some((x) => /[\p{L}\p{N}]/u.test(typeof x === 'string' ? x : x.k === 't' ? x.t : '')) ? '____' : stampPart(p, page, v); return lower || row.lc || p.k === 'date' || p.as ? t : t.toUpperCase(); }).join('').replace(/\s+(\uE000)?/g, (m, box) => (box ? ' '.repeat(clamp(m.length - 1, 1, 3)) + box : ' ')).trim();      // (room typed before a tick box stays)
// A design's lines, also for the ones made before stamps had any number of them
function stampRows(d) {
  if (d.rows) return structuredClone(d.rows);
  const rows = [{ p: [d.main || ''], f: 1 }], when = { f: d.bigDate ? 0.75 : ST.sub, ...(d.dateColor ? { c: d.dateColor } : {}) };
  const date = d.date && { k: 'date', f: d.date }, time = d.time && { k: 'time', f: d.time };
  if (date && time && d.shape === 'round') rows.push({ p: [date], ...when }, { p: [time], ...when });
  else if (date || time) rows.push({ p: date && time ? [date, ' ', time] : [date || time], ...when });
  if (d.extra) rows.push({ p: [d.extra], f: ST.sub, ...(d.extraLower && !d.lower ? { lc: true } : {}) });
  return rows;
}
const stampHas = (d, k) => !!(k === 'date' ? d.date : k === 'time' ? d.time : '') || !!d.rows?.some((r) => r.p.some((p) => p.k === k));
// The same stamp on another page: its page number is that page's (lines changed by hand stay as they are)
function stampOnPage(it, page, num = it.num) {
  const g = { ...it, page, ...(num === undefined ? {} : { num }), lines: it.lines && [...it.lines] };
  if (!it.tpl) return g;
  it.tpl.forEach((row, i) => { if (row) g.lines[i] = stampRowText(row, it.lower, page, g); });
  g.label = g.lines[0]; const cx = it.x + it.w / 2; g.w = g.h * stampAspect(g); g.x = cx - g.w / 2;
  return g;
}
function stampFromDesign(d, withSigData = true, page = S.pages.length ? currentPage() : 0) {
  if (d.pic) {
    const out = { label: 'Picture', pic: true, img: d.pic, picA: d.picA || 1, design: d.id, ...stampWorn(d) }, turn = (d.rot || 0) + (d.tilt ? stampTilt * d.tilt : 0);
    if (d.ink && d.ink < 1) out.ink = d.ink;
    if (turn) out.rot = +turn.toFixed(1);
    return out;
  }
  // each line in capitals (the default) or as typed; the date's case comes with its format
  let lines, own = null;
  const time = d.time && TIME_FMTS.includes(d.time) ? fmtTime(d.time) : '', apart = d.shape === 'round' && d.date && time;      // round: the time on a line of its own
  if (d.rows) {
    const v = d.rows.some((r) => r.p.some((p) => p.k === 'count')) ? { num: d.next ?? nextNumber(d.id), pad: d.count?.pad || 1, ...(d.count?.each ? { each: true } : {}) } : {}, live = (row) => row.p.some(isLive);
    const l = d.rows.map((row) => ({ row, t: stampRowText(row, d.lower, page, v) })).filter((r) => r.t);
    if (!l.length) l.push({ row: { p: ['COPY'], f: 1 }, t: 'COPY' });
    lines = l.map((r) => r.t);
    const above = d.sigLine && d.sigAt !== undefined ? l.filter((r) => d.rows.indexOf(r.row) < d.sigAt).length : l.length;
    own = { rs: l.map(({ row }) => ({ f: row.f || 1, ...(row.c ? { c: row.c } : {}), ...(row.n ? { n: true } : {}) })) };
    if (above < l.length) own.sigAt = above;
    if (l.some((r) => live(r.row))) own.tpl = l.map(({ row }) => (live(row) ? { ...row, p: row.p.map((p) => (typeof p === 'string' || isLive(p) ? structuredClone(p) : { k: 't', t: stampPart(p), as: p.k === 'date' })) } : null));      // (the date and time are the ones it was stamped with)
    Object.assign(own, v); if (d.logo && lines.some((t) => t.includes(LOGO))) { own.logo = d.logo.key; own.logoA = d.logo.a || 1; if (d.logo.img) S.images[d.logo.key] = d.logo.img; }
  } else {
    lines = [d.lower ? d.main || 'COPY' : (d.main || 'COPY').toUpperCase()];
    if (d.date || time) lines.push(apart ? fmtDate(d.date) : [d.date && fmtDate(d.date), time].filter(Boolean).join(' '));
    if (apart) lines.push(time);
    if (d.extra) lines.push(d.extraLower ? d.extra : d.extra.toUpperCase());
  }
  const out = { label: lines[0], lines, sigLine: !!d.sigLine, dbl: d.border === 'double' || !!d.dbl, ...own };
  if (d.color) out.color = d.color;
  if (d.shape) { out.shape = d.shape; if (POINTED.has(d.shape) && d.dir === 'right') out.dir = 'right'; }
  if (ROUNDISH.has(d.shape)) for (const k of ['arcT', 'arcB']) if (d[k]) out[k] = d.lower ? d[k] : d[k].toUpperCase();
  if (d.fill) out.fill = true; else if (d.tint) out.tint = true;
  if (!own && (d.date || time)) { out.dateLine = 1; if (apart) out.timeLine = 2; if (d.bigDate) out.bigDate = true; if (d.dateColor) out.dateColor = d.dateColor; }
  if (['thin', 'none', 'dash', 'dot'].includes(d.border)) out.border = d.border;
  if (d.square) out.square = true;
  if (d.outline) out.outline = true;
  if (d.sigLine && d.lineStyle && d.lineStyle !== 'x') out.lineStyle = d.lineStyle;
  if (d.sigLine && d.sigScale && d.sigScale !== 1) out.sigScale = d.sigScale;
  if (d.id) out.design = d.id;
  if (d.lower) out.lower = true;
  if (d.font && d.font !== 'sans') out.font = d.font;
  if (d.spacing) out.spacing = d.spacing;
  if (d.ink && d.ink < 1) out.ink = d.ink;
  Object.assign(out, stampWorn(d));
  const rot = (d.rot || 0) + (d.tilt ? stampTilt * d.tilt : 0);      // a slightly different tilt each time, like a hand stamp
  if (rot) out.rot = +rot.toFixed(1);
  const sig = d.sigLine && d.withSig && withSigData ? (sigById(d.sigId) || sigById(S.sigs.fav) || S.sigs.items[0]) : null;
  if (sig) {
    out.sigAspect = sig.aspect; out.sigColor = S.colors.signature;
    if (sig.line != null) out.sigBase = sig.line;
    if (d.sigDx) out.sigDx = d.sigDx;
    if (d.sigDy) out.sigDy = d.sigDy;
    if (sig.img) { S.images[sig.imgKey] = sig.img; out.img = sig.imgKey; } else out.sigStrokes = sig.strokes;
  }
  return out;
}
let stampTilt = Math.random() * 2 - 1;                // -1..1, picked again after each stamp
const stampRowsName = (d) => [...d.rows.map((r) => r.p.map((p) => (typeof p === 'string' ? p : p.k === 'ask' ? p.q : PART_NAMES[p.k].toLowerCase())).join('').trim()), d.arcT, d.arcB, d.sigLine && (d.withSig ? 'signed' : 'signature line')].filter(Boolean).join(' + ');
const designName = (d) => d.pic ? 'Picture' : d.rows ? stampRowsName(d) : [d.main, d.date && 'date', d.time && 'time', d.extra && d.extra.toLowerCase(), d.sigLine && (d.withSig ? 'signed' : 'signature line')].filter(Boolean).join(' + ');
const designH = (d) => d.h || stampHFor(stampFromDesign(d, false), stampDefaultH());   // each stamp has its own height (points)
const stampSizeFor = (kind) => (kind === 'stamp' ? designH(curStamp()) : S.markSize?.[kind] || STAMP_SIZE[kind]);
const sizeText = (pt) => `${(pt / 72).toFixed(2)} in · ${Math.round(pt * 25.4 / 72)} mm`;
const stampKindAspect = (kind) => (kind === 'stamp' ? stampAspect(stampFromDesign(curStamp(), false)) : 1);
function roundRectPath(x, y, w, h, r) {        // [svg path, list of pdf-lib ops builder]
  return `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;
}
// ---- stamp box: wording, and which pages get a copy ----
const STAMP_SCOPE_KEY = 'quickpdf.stampScope.v1';
function parsePages(txt, n) {                 // "1-3, 5" -> Set of page indexes, or an error message
  const out = new Set();
  for (const part of txt.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return `"${part}" isn't a page number or range like 2-4`;
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    if (a < 1 || b > n) return `This file has pages 1 to ${n}`;
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return out.size ? out : 'Type the pages, e.g. 1-3, 5';
}
function stampGroup(it) { return it.group ? S.items.filter((i) => i.kind === 'stamp' && i.group === it.group) : [it]; }
// The questions a stamp asks: [{ q, l: answers to pick from }], each once
const stampAsks = (it) => { const m = new Map(); for (const r of it.tpl || []) for (const p of r?.p || []) if (p.k === 'ask' && !m.has(p.q)) m.set(p.q, p); return [...m.values()]; };
function stampAskFields(it, isNew) {
  const last = stampState(it.design).last;
  return stampAsks(it).map((p) => {
    const was = it.ans?.[p.q] ?? '', old = typeof last[p.q] === 'string' ? last[p.q] : '', id = esc(p.q);
    if (p.l?.length) { const v = isNew ? old : was, l = v && !p.l.includes(v) ? [...p.l, v] : p.l; return `<label class="st-q"><span>${id}</span><select data-q="${id}">${l.map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`; }
    return `<label class="st-q"><span>${id}</span><input data-q="${id}" maxlength="80" autocomplete="off" spellcheck="false" value="${esc(was)}"></label>${isNew && old ? `<button type="button" class="st-last" data-last="${esc(old)}" title="Use it again">Last time: ${esc(old)}</button>` : ''}`;
  }).join('');
}
$('#st-ask').onclick = (e) => { const b = e.target.closest('[data-last]'); if (b) { const i = b.previousElementSibling.querySelector('input'); i.value = b.dataset.last; i.focus(); } };
function stampDialog(it, isNew) {
  const dlg = $('#dlg-stamp'), n = S.pages.length, group = stampGroup(it);
  const onPages = [...new Set(group.map((i) => i.page))].sort((a, b) => a - b);
  let scope = 'this', list = '';
  if (isNew) {
    try { ({ scope = 'this', list = '' } = JSON.parse(localStorage.getItem(STAMP_SCOPE_KEY)) || {}); } catch (e) { /* ignore */ }
  } else if (onPages.length === n && n > 1) scope = 'all';
  else if (onPages.length > 1) { scope = 'some'; list = onPages.map((p) => p + 1).join(', '); }
  $('#st-label').value = stampShown(stampLabel(it));
  const asks = (i) => !!it.tpl?.[i]?.p.some((p) => p.k === 'ask');      // a line with a question in it is changed by its answer
  $('#st-ask').innerHTML = stampAskFields(it, isNew); dlg.classList.toggle('asks', stampAsks(it).length > 0); $('#st-label').parentElement.classList.toggle('gone', asks(0));
  dlg.classList.toggle('lower', !!it.lower);
  const gaps = !!it.tpl?.some((r, i) => asks(i));      // lines changed by an answer are not listed, so the others have no number: it would skip
  $('#st-more').innerHTML = [...(it.lines || []).slice(1).map((t, i) => [gaps ? (asks(0) ? 'Wording' : 'More wording') : `Line ${i + 2}`, t, 'line', i + 1]).filter((l) => !asks(l[3])), ...['arcT', 'arcB'].filter((k) => it[k]).map((k) => [k === 'arcT' ? 'Round the top' : 'Round the bottom', it[k], k, ''])]
    .map(([n, t, k, i]) => `<label class="st-lbl"><span>${n}</span><input data-k="${k}" data-i="${i}" maxlength="80" autocomplete="off" spellcheck="false" value="${esc(stampShown(t))}"></label>`).join('');
  dlg.classList.toggle('pic', !!it.pic);
  stampDialog.size = null;                          // a size button only changes the size when clicked
  markStampSize(isNew ? stampDefaultH() : stampSizeOf(it));
  $('#st-pages').style.display = n > 1 ? '' : 'none';
  $('#st-count').textContent = `(${n})`;
  $('#st-list').value = list;
  dlg.querySelector(`input[name="st-scope"][value="${scope}"]`).checked = true;
  $('#st-err').textContent = '';
  dlg.dataset.isNew = isNew ? '1' : '';
  stampDialog.it = it;
  dlg.showModal();
  const ask = $('#st-ask').querySelector('input, select');
  if (ask) ask.focus(); else if ((isNew || it.pic) && n > 1) dlg.querySelector('input[name="st-scope"]:checked').focus(); else if (!it.pic) $('#st-label').select();
}
function markStampSize(h) {
  $('#st-sizes').querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.h - h) < 0.5));
}
$('#st-sizes').innerHTML = STAMP_SIZES.map(([n, h]) => `<button type="button" data-h="${h}">${n}</button>`).join('');
$('#st-sizes').onclick = (e) => { const b = e.target.closest('[data-h]'); if (b) { stampDialog.size = +b.dataset.h; markStampSize(stampDialog.size); } };
$('#st-list').addEventListener('focus', () => { $('#dlg-stamp input[value="some"]').checked = true; });
$('#dlg-stamp .st-quick').onclick = (e) => { const b = e.target.closest('[data-w]'); if (b) { $('#st-label').value = b.dataset.w; $('#st-label').focus(); } };
$('#st-cancel').onclick = () => { stampNoAnswer(); $('#dlg-stamp').close(); };
$('#dlg-stamp').addEventListener('cancel', () => stampNoAnswer());
function stampNoAnswer() {                        // a stamp that asks, not answered: it isn't put on the page
  const it = stampDialog.it; if (!$('#dlg-stamp').dataset.isNew || !stampAsks(it).length) return;
  S.items = S.items.filter((i) => i !== it && i.id !== it.id); S.selected.delete(it.id); S.undo.pop(); changed(); refreshStampGhost();
}
$('#stamp-form').addEventListener('submit', (e) => {
  const it = stampDialog.it, dlg = $('#dlg-stamp'), n = S.pages.length;
  const cap = (t) => (it.lower ? t : t.toUpperCase());
  const said = $('#st-label').value.trim(), label = it.pic ? 'Picture' : said === stampShown(stampLabel(it)).trim() || it.tpl?.[0]?.p.some((p) => p.k === 'ask') ? stampLabel(it) : stampTyped(cap(said).slice(0, 80)) || 'COPY';
  const scope = dlg.querySelector('input[name="st-scope"]:checked')?.value || 'this';
  let pages = new Set([it.page]);
  if (n > 1 && scope === 'all') pages = new Set(S.pages.map((p) => p.index));
  if (n > 1 && scope === 'some') {
    const r = parsePages($('#st-list').value, n);
    if (typeof r === 'string') { e.preventDefault(); $('#st-err').textContent = r; $('#st-list').focus(); return; }
    pages = r;
  }
  const typed = [];                              // the other lines, where they were changed: [line or 'arcT' / 'arcB', words]
  for (const el of $('#st-more').querySelectorAll('input')) {
    const v = stampTyped(el.value.trim()), k = el.dataset.k, was = k === 'line' ? it.lines[+el.dataset.i] : it[k];
    if (v && v !== was) typed.push([k === 'line' ? +el.dataset.i : k, k === 'line' ? v : cap(v)]);
  }
  if (dlg.dataset.isNew) try { localStorage.setItem(STAMP_SCOPE_KEY, JSON.stringify({ scope, list: $('#st-list').value })); } catch (err) { /* ignore */ }
  const qs = [...$('#st-ask').querySelectorAll('[data-q]')], ans = qs.length ? Object.fromEntries(qs.map((el) => [el.dataset.q, el.value.trim()])) : null;
  if (ans) setStampState(it.design, { last: { ...stampState(it.design).last, ...Object.fromEntries(Object.entries(ans).filter(([, v]) => v)) } });
  applyStamp(it, label, pages, !dlg.dataset.isNew, stampDialog.size, typed, ans);
});
function applyStamp(it, label, pages, takeSnapshot, newH = null, typed = [], ans = null) {
  if (takeSnapshot) snapshot();               // a new stamp: undo already removes it and its copies in one go
  const group = stampGroup(it);
  it.group ||= 'st' + it.id;
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
  const size = newH || stampSizeOf(it);
  if (it.lines?.length) {
    const hand = new Set(typed.map(([k]) => k)); if (label !== it.lines[0]) hand.add(0);
    it.lines = [label, ...it.lines.slice(1)];
    for (const [k, v] of typed) if (typeof k === 'number') it.lines[k] = v; else it[k] = v;
    if (it.tpl) { it.tpl = it.tpl.map((r, i) => (hand.has(i) ? null : r)); if (!it.tpl.some(Boolean)) it.tpl = null; }
  }
  it.label = label;
  if (ans) { it.ans = ans; it.lines = stampOnPage(it, it.page).lines; it.label = it.lines[0]; }
  const had = new Map(group.map((g) => [g.page, g])), nums = new Map();      // counting on every page: in page order; ones already there keep theirs
  if (it.each && it.tpl) {
    const more = [...pages].filter((p) => !had.has(p)).sort((a, b) => a - b), all = [...pages].sort((a, b) => a - b), ids = more.map((_, i) => S.nextId + i);
    if (!takeSnapshot && more.length) { all.forEach((p, i) => nums.set(p, it.num + i)); takeNumbers(it.design, all.length, [it.id, ...ids], it.num); it.num = nums.get(it.page) ?? it.num; Object.assign(it, { lines: stampOnPage(it, it.page).lines }); it.label = it.lines[0]; }
    else if (more.length) { const from = takeNumbers(it.design, more.length, ids); more.forEach((p, i) => nums.set(p, from + i)); }
  }
  it.h = stampHFor(it, size); it.y = cy - it.h / 2;
  it.w = it.h * stampAspect(it); it.x = cx - it.w / 2;
  for (const g of group) if (g !== it) {         // copies on other pages: same look, each stays where it is
    const c = g.x + g.w / 2, cy2 = g.y + g.h / 2;
    Object.assign(g, stampOnPage(it, g.page, it.each ? g.num : it.num), { id: g.id }); g.x = c - g.w / 2; g.y = cy2 - g.h / 2;
  }
  const have = new Map(group.map((g) => [g.page, g]));
  for (const p of pages) {
    if (have.has(p)) continue;
    const pg = S.pages[p];
    const g = stampOnPage(it, p, nums.get(p) ?? it.num);
    g.x = clamp(g.x, 0, Math.max(0, pg.w - g.w)); g.y = clamp(g.y, 0, Math.max(0, pg.h - g.h));   // same spot, kept on the page
    S.items.push(Object.assign(g, { id: S.nextId++ }));
  }
  const drop = new Set(group.filter((g) => !pages.has(g.page)).map((g) => g.id));
  if (drop.size) { S.items = S.items.filter((i) => !drop.has(i.id)); drop.forEach((id) => S.selected.delete(id)); }
  const des = newH && S.stamps.find((d) => d.id === it.design);
  if (des) { des.h = +it.h.toFixed(1); saveStamps(); }          // next stamps of this kind come out at this size too
  changed();
  if (pages.size > 1) status(`${it.pic ? 'The picture' : `Stamp "${label}"`} is on ${pages.size} pages. Double-click any of them to change the ${it.pic ? 'size' : 'wording'} or pages.`, 6000);
}
const nextMarkerNumber = () => S.items.reduce((m, i) => (i.kind === 'marker' ? Math.max(m, i.n) : m), 0) + 1;
// Thin out freehand points (Douglas-Peucker), so drawings stay light.
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSeg(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]);
      if (d > best) { best = d; bi = i; }
    }
    if (best > eps) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
}
// Where the signature line crosses a signature, as a part of its height from the top (over 1: it floats above the line).
// Ones made before pdFU knew are placed by their middle, as they were
const SIG_LINE = 0.87, sigAt = (sig) => sig.line ?? 0.5;
function defaultSigSize(aspect, sig = null) {
  if (sig?.w) return [sig.w, sig.w / aspect];          // the size picked for this signature
  let h = 36, w = h * aspect;
  if (w > 170) { w = 170; h = 170 / aspect; }
  return [w, h];
}

/* ============================== opening documents ============================== */
async function openFile(file, handle = null) {
  if (FORM.on) { toast('Finish the form first', 'Done or Cancel at the top right', 4000); return false; }
  if (S.dirty && !(await ask(`Unsaved changes\n\n${bold(S.fileName || 'This file')} has changes that are not saved. Opening another file drops them.`, { ok: 'Open anyway', danger: true }))) return false;
  const token = ++S.docToken;
  busy(true, 'Opening…');
  try {
    await libsReady;                             // a file opened in the first moment waits for the PDF engine
    let bytes = new Uint8Array(await file.arrayBuffer()), lock = null;
    const disk = handle ? diskMark(file, bytes.slice()) : null;
    const unlock = async () => {                 // password or limits: work on a plain copy, protected again when saved
      const u = await unlockPdf(bytes, file.name);
      if (!u) return false;
      bytes = u.bytes; lock = u.lock;
      return true;
    };
    if (looksEncrypted(bytes) && !(await unlock())) return false;
    let pdf;
    try { pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise; }
    catch (e) {                                  // protected, though the quick look didn't see it
      if (e?.name !== 'PasswordException' || lock) throw e;
      if (!(await unlock())) return false;
      pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise;
    }
    let items, hf, wm, others;
    ({ pdf, bytes, items, hf, wm, others } = await readMarks(pdf, bytes));
    const bm = await readOutline(pdf);
    let outlineMode = false;
    try { outlineMode = (await pdf.getPageMode()) === 'UseOutlines'; } catch (e) { /* ignore */ }
    if (token !== S.docToken) { closeDoc(pdf); return false; }
    if (S.pdf) closeDoc(S.pdf);
    if (NOTE) closeNote(true);
    rememberRecent(handle);
    Object.assign(S, { pdf, baseBytes: bytes, fileName: file.name, fileHandle: handle, items, hf, wm, others, undo: [], redo: [],
                       dirty: false, selected: new Set(), lock: lock && { ...lock, plain: bytes }, bm, bmTouched: false, disk });
    bmSel = bmCur = null;
    if (bm.length && outlineMode && sideTab() !== 'bm') setSideTab('bm');      // the file asks to open with its bookmarks showing
    renderBookmarks();
    showLock();
    S.nextId = items.reduce((m, it) => Math.max(m, it.id || 0), 0) + 1;
    await buildPages();
    buildThumbs();                   // before zooming: the preview panel changes the width available
    $('#empty').style.display = 'none'; $('#empty').classList.remove('hi');
    openZoom();
    clearTimeout(renderTimer); renderLoop();       // draw it now: the short wait is for zooming, where more steps may follow
    viewer.scrollTop = 0;
    renderAllAnnots();
    updateTitle();
    status(`${pdf.numPages} page${pdf.numPages === 1 ? '' : 's'}` +
           ((n) => (n ? `, ${n} editable markup${n === 1 ? '' : 's'}` : ''))(items.filter((it) => it.kind !== 'note').length) +
           (noteCount() ? `, ${noteCount()} comment${noteCount() === 1 ? '' : 's'} (see the Comments tab at the right)` : '') +
           '', 5000);
    loadFormFields().then((n) => {
      if (n && token === S.docToken) toast('This PDF is a form you can fill in', 'Click a field and type · Tab goes to the next field', 5000);
    }).then(() => { if (token === S.docToken) checkSigned(); })
      .then(() => {
        if (token !== S.docToken || S.signed) return;
        if (!S.lock) { if (!S.fieldById.size) ocrHint(token); return; }
        if (S.lock.user) toast('🔒 Password-protected PDF', 'it stays protected with the same password when you save', 5000);
        else toast('🔒 The author has limited this PDF', permsText(S.lock.perms).filter(([, v]) => v !== 'allowed').map(([k, v]) => `${k}: ${v}`).join(' · '), 7000, true);
      });
    return true;
  } catch (e) {
    console.error(e);
    alert('Could not open this file:\n' + e.message);
  } finally { busy(false); }
}

// What pdFU put on a PDF earlier, and its comments, lifted off the pages so they are editable again
async function readMarks(pdf, bytes) {
  let items = [], hf = null, wm = null, others = [], custom = null;
  try {
    const c = (await pdf.getMetadata())?.info?.Custom;      // a Map in pdf.js 6, a plain object before
    custom = c instanceof Map ? c.get(META_KEY) : c?.[META_KEY];
  } catch (e) { /* ignore */ }
  if (custom) {
    try {
      const res = await liftLayer(bytes, JSON.parse(custom));
      if (res) {
        closeDoc(pdf);
        bytes = res.bytes; items = res.items; hf = res.hf || null; wm = res.wm || null; Object.assign(S.images, res.images);
        pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise;
      }
    } catch (e) { console.warn('Could not restore annotations as editable', e); }
  }
  // Sticky-note comments (from pdFU, Adobe, Bluebeam, Edge…) become notes you can open, edit and move
  try {
    const imp = await importComments(pdf, bytes);
    if (imp.bytes) { closeDoc(pdf); bytes = imp.bytes; pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise; }
    let id = items.reduce((m, it) => Math.max(m, it.id || 0), 0);
    for (const n of imp.notes) { n.id = ++id; if (!n.nm?.startsWith('qp-')) n.was = noteSig(n); }
    items = items.concat(imp.notes); others = imp.others;
  } catch (e) { console.warn('Could not read the comments', e); }
  return { pdf, bytes, items, hf, wm, others };
}
async function liftLayer(bytes, meta) {
  const P = PDFLib;
  if (!meta || !meta.layer || !Array.isArray(meta.items)) return null;
  const doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages();
  const plan = [];
  for (const [pi, keys] of Object.entries(meta.layer)) {
    const page = pages[+pi];
    if (!page) return null;
    const refs = contentRefs(page.node);
    const keep = refs.filter((r) => !keys.includes(refKey(r)));
    if (refs.length - keep.length !== keys.length) return null;      // file was changed elsewhere: leave as is
    plan.push([page, keep, refs.filter((r) => keys.includes(refKey(r))), meta.cut?.[pi]]);
  }
  for (const [page, keep, drop, cut] of plan) {
    if (cut) try { unstripText(doc, keep, cut); } catch (e) { console.warn('original text', e); }
    page.node.set(P.PDFName.of('Contents'), doc.context.obj(keep));
    drop.forEach((r) => doc.context.delete(r));
  }
  for (const [page] of plan) {           // our fonts, pictures and see-through settings, so a resave doesn't add more
    const res = page.node.Resources();
    if (!res) continue;
    for (const kind of ['XObject', 'Font', 'ExtGState']) {
      const d = res.lookup(P.PDFName.of(kind));
      if (!(d instanceof P.PDFDict)) continue;
      for (const [name] of d.entries()) if (name.asString().replace(/^\//, '').startsWith('QP')) d.delete(name);
    }
  }
  const info = doc.getInfoDict(), images = {};
  const imgRef = doc.catalog.get(P.PDFName.of(META_KEY + 'Images'));
  const imgDict = imgRef ? doc.context.lookup(imgRef) : null;
  if (imgDict instanceof P.PDFDict) {
    for (const [name, ref] of imgDict.entries()) {
      const s = doc.context.lookup(ref);
      if (s instanceof P.PDFRawStream) images[name.decodeText()] = 'data:image/png;base64,' + bytesToBase64(s.contents);
      if (ref instanceof P.PDFRef) doc.context.delete(ref);
    }
  }
  if (imgRef instanceof P.PDFRef) doc.context.delete(imgRef);
  doc.catalog.delete(P.PDFName.of(META_KEY + 'Images'));
  info.delete(P.PDFName.of(META_KEY));
  pruneUnreferenced(doc);
  return { bytes: await doc.save({ useObjectStreams: false }), items: meta.items, images, hf: meta.hf || null, wm: meta.wm || null };
}
// Drop every object nothing in the file refers to any more (what we took out on reopening), so saving
// again and again doesn't make the file grow.
function pruneUnreferenced(doc) {
  const P = PDFLib, ctx = doc.context, seen = new Set(), stack = [];
  const t = ctx.trailerInfo;
  for (const k of ['Root', 'Info', 'Encrypt']) if (t[k]) stack.push(t[k]);
  while (stack.length) {
    const o = stack.pop();
    if (o instanceof P.PDFRef) {
      if (seen.has(o.tag)) continue;
      seen.add(o.tag);
      const v = ctx.lookup(o);
      if (v) stack.push(v);
    } else if (o instanceof P.PDFDict) { for (const [, v] of o.entries()) stack.push(v); }
    else if (o instanceof P.PDFArray) { for (let i = 0; i < o.size(); i++) stack.push(o.get(i)); }
    else if (o instanceof P.PDFStream) stack.push(o.dict);
  }
  if (!seen.size) return;
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.tag)) ctx.delete(ref);
}
const refKey = (r) => `${r.objectNumber} ${r.generationNumber}`;
function contentRefs(node) {
  const c = node.get(PDFLib.PDFName.of('Contents'));
  if (!c) return [];
  if (c instanceof PDFLib.PDFArray) return c.asArray().filter((x) => x instanceof PDFLib.PDFRef);
  return c instanceof PDFLib.PDFRef ? [c] : [];
}

/* ============================== page layout & rendering ============================== */
async function buildPages() {
  textQueue.clear();
  pagesEl.innerHTML = '';
  S.pages = [];
  const proxies = [];
  for (let i = 0; i < S.pdf.numPages; i += 64) {      // fetch page sizes in parallel batches
    const batch = [];
    for (let j = i; j < Math.min(i + 64, S.pdf.numPages); j++) batch.push(S.pdf.getPage(j + 1));
    proxies.push(...(await Promise.all(batch)));
  }
  for (let i = 0; i < S.pdf.numPages; i++) {
    const p = proxies[i];
    const vp = p.getViewport({ scale: 1 });
    const el = document.createElement('div');
    el.className = 'page';
    el.dataset.index = i;
    el.innerHTML = `<svg class="hl" viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"></svg>` +
                   `<svg class="ann" viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"></svg>` +
                   `<span class="num-badge">${i + 1}</span>` +
                   `<svg class="find" viewBox="0 0 ${vp.width} ${vp.height}" preserveAspectRatio="none"></svg>`;
    pagesEl.appendChild(el);
    S.pages.push({ index: i, proxy: p, w: vp.width, h: vp.height, transform: vp.transform.slice(), el,
                   hl: el.children[0], ann: el.children[1], find: el.lastElementChild, base: null, baseScale: 0, detail: null, detailScale: 0,
                   detailRect: null });
  }
  layoutPages();
  FIND.token++; FIND.hits = []; FIND.cur = -1; FIND.q = '';
  if ($('#find').classList.contains('on') && $('#find-input').value) setTimeout(() => runFind($('#find-input').value), 0);
  else findCount();
}
// Each page box is a whole number of SCREEN pixels (not CSS pixels), so the page image can be drawn
// exactly 1:1 with the screen. Any stretching, even by one pixel, makes text look soft.
function layoutPages() {
  const dpr = window.devicePixelRatio || 1;
  pagesEl.style.setProperty('--total-scale-factor', S.zoom);         // the text layers follow the zoom by themselves
  for (const pg of S.pages) {
    pg.devW = Math.max(1, Math.round(pg.w * S.zoom * dpr));
    pg.devH = Math.max(1, Math.round(pg.h * S.zoom * dpr));
    pg.el.style.width = pg.devW / dpr + 'px';
    pg.el.style.height = pg.devH / dpr + 'px';
  }
}
let lastDpr = window.devicePixelRatio || 1;
window.addEventListener('resize', () => {        // moved to another screen, or browser zoom changed
  const d = window.devicePixelRatio || 1;
  if (d !== lastDpr) { lastDpr = d; layoutPages(); }
});
function setZoom(z, anchor = null) {
  if (!S.pages.length) return;
  z = clamp(z, 0.1, 12);
  rememberZoom(z);
  const vr = viewer.getBoundingClientRect();
  const ax = anchor ? anchor.x : vr.left + vr.width / 2, ay = anchor ? anchor.y : vr.top + vr.height / 2;
  // remember which page point is under the anchor
  let ref = null;
  for (const pg of S.pages) {
    const r = pg.el.getBoundingClientRect();
    if (ay >= r.top - 7 && ay <= r.bottom + 7) { ref = { pg, px: (ax - r.left) / S.zoom, py: (ay - r.top) / S.zoom }; break; }
  }
  if (S.editor) commitEditor();
  S.zoom = z;
  layoutPages();
  if (ref) {
    const r2 = ref.pg.el.getBoundingClientRect();
    viewer.scrollLeft += r2.left + ref.px * z - ax;
    viewer.scrollTop += r2.top + ref.py * z - ay;
  }
  $('#zoom-label').textContent = Math.round(z * 100) + '%';
  if (S.selected.size) renderAllAnnots();      // resize handles depend on zoom
  scheduleRender(120);
}
// + / − buttons and Ctrl +/− step through these; the zoom menu lists them (Ctrl + wheel stays smooth)
const ZOOM_STEPS = [25, 50, 75, 90, 100, 110, 120, 130, 140, 150, 175, 200, 250, 300, 400];
function zoomStep(dir) {
  const cur = Math.round(S.zoom * 100);
  const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur) : [...ZOOM_STEPS].reverse().find((z) => z < cur);
  if (next) setZoom(next / 100);
}
const FIT_ICONS = [`<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="1.5"/><polyline points="9,9.5 6.5,12 9,14.5"/><polyline points="15,9.5 17.5,12 15,14.5"/><line x1="7" y1="12" x2="17" y2="12"/></svg>`, `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M3 7V3h4M21 7V3h-4M3 17v4h4M21 17v4h-4"/></svg>`];      // fit width, fit page (in the zoom menu)
function buildZoomMenu() {
  const m = $('#zoom-menu');
  m.innerHTML = `<div class="fits"><button data-fit="w" title="Fit width (Ctrl+1)">${FIT_ICONS[0]}Width</button><button data-fit="p" title="Fit page (Ctrl+2)">${FIT_ICONS[1]}Page</button></div>` +
    `<div class="grid">${ZOOM_STEPS.map((z) => `<button data-z="${z}">${z}%</button>`).join('')}</div>` +
    `<label class="custom">Other size <input id="zoom-custom" type="text" inputmode="numeric" placeholder="e.g. 135"> %</label>`;
  m.onclick = (e) => {
    const f = e.target.closest('[data-fit]');
    if (f) { closeZoomMenu(); f.dataset.fit === 'w' ? fitWidth() : fitPage(); return; }
    const b = e.target.closest('[data-z]'); if (b) { setZoom(+b.dataset.z / 100); closeZoomMenu(); }
  };
  $('#zoom-custom').onkeydown = (e) => {
    if (e.key === 'Enter') {
      const v = parseFloat(e.target.value);
      if (v >= 10 && v <= 1200) { setZoom(v / 100); closeZoomMenu(); } else e.target.select();
    }
    if (e.key === 'Escape') closeZoomMenu();
    e.stopPropagation();                                  // typing a number must not trigger tool shortcuts
  };
  $('#zoom-label').onclick = () => (m.classList.contains('open') ? closeZoomMenu() : openZoomMenu());
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#zoom-menu, #zoom-label')) closeZoomMenu(); }, true);
}
function openZoomMenu() {
  const cur = Math.round(S.zoom * 100);
  document.querySelectorAll('#zoom-menu [data-z]').forEach((b) => b.classList.toggle('on', +b.dataset.z === cur));
  $('#zoom-custom').value = '';
  $('#zoom-menu').classList.add('open'); $('#zoom-label').classList.add('open');
}
function closeZoomMenu() {
  $('#zoom-menu').classList.remove('open'); $('#zoom-label').classList.remove('open');
  if (document.activeElement?.closest?.('#pagenav')) $('#viewer').focus({ preventScroll: true });   // keys go back to the page
}
// the widest page there is, leaving out ones far wider than the page showing (one big drawing would make the others tiny)
const usualWidth = (cur) => Math.max(...S.pages.map((p) => p.w).filter((w) => w <= S.pages[cur].w * 1.6));
function fitWidth(keep = true) {
  if (!S.pages.length) return;
  const cur = currentPage();
  setZoom((viewer.clientWidth - 64) / usualWidth(cur));
  rememberZoom('width');
  if (keep) goToPage(cur);
}
function fitPage() {
  if (!S.pages.length) return;
  const cur = currentPage(), pg = S.pages[cur];
  setZoom(Math.min((viewer.clientWidth - 64) / pg.w, (viewer.clientHeight - 40) / pg.h));
  rememberZoom('page');
  goToPage(cur);
}
// How new files open: the last zoom you chose (Fit width, Fit page or a size).
// Until you choose, pages fit the width but are never shown larger than 150%.
const ZOOM_KEY = 'quickpdf.zoom.v1';
let zoomRemembering = true;
function rememberZoom(v) {
  if (!zoomRemembering) return;
  try { localStorage.setItem(ZOOM_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
}
function openZoom() {
  let pref = null;
  try { pref = JSON.parse(localStorage.getItem(ZOOM_KEY)); } catch (e) { /* ignore */ }
  zoomRemembering = false;
  try {
    if (pref === 'width') fitWidth(false);
    else if (pref === 'page') { fitPage(); }
    else if (typeof pref === 'number' && pref > 0) setZoom(pref);
    else {
      setZoom(Math.min((viewer.clientWidth - 64) / usualWidth(0), 1.5));
    }
  } finally { zoomRemembering = true; }
  viewer.scrollTop = 0; viewer.scrollLeft = (viewer.scrollWidth - viewer.clientWidth) / 2;       // the pages sit in the middle, beside a wider one too
}
function currentPage() {
  const vr = viewer.getBoundingClientRect(), cy = vr.top + vr.height / 2;
  let best = 0, bd = 1e18;
  for (const pg of S.pages) {
    const r = pg.el.getBoundingClientRect();
    const d = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0;
    if (d < bd) { bd = d; best = pg.index; }
  }
  return best;
}
function goToPage(i) {
  if (!S.pages.length) return;
  i = clamp(i, 0, S.pages.length - 1);
  viewer.scrollTop += S.pages[i].el.getBoundingClientRect().top - viewer.getBoundingClientRect().top - 12;
}

let renderTimer = null, rendering = false, renderAgain = false;
function scheduleRender(delay = 0) { clearTimeout(renderTimer); renderTimer = setTimeout(renderLoop, delay); }
async function renderLoop() {
  if (rendering) { renderAgain = true; return; }
  rendering = true;
  const token = S.docToken;
  try {
    for (;;) {
      const job = nextRenderJob();
      if (!job || token !== S.docToken) break;
      try { await job(); } catch (e) { if (e?.name !== 'RenderingCancelledException') console.warn(e); }
    }
    evictFarPages();
    updatePageLabel();
  } finally {
    rendering = false;
    if (renderAgain) { renderAgain = false; scheduleRender(0); }
  }
}
function visibleRectFor(pg) {     // visible part of a page, in page points
  const r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect();
  const x0 = Math.max(r.left, v.left), y0 = Math.max(r.top, v.top), x1 = Math.min(r.right, v.right), y1 = Math.min(r.bottom, v.bottom);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: (x0 - r.left) / S.zoom, y: (y0 - r.top) / S.zoom, w: (x1 - x0) / S.zoom, h: (y1 - y0) / S.zoom };
}
function nextRenderJob() {
  if (!S.pages.length) return null;
  const v = viewer.getBoundingClientRect(), mid = v.top + v.height / 2;
  const target = Math.min(S.zoom * (window.devicePixelRatio || 1), MAX_SCALE);
  const near = S.pages.filter((pg) => {
    const r = pg.el.getBoundingClientRect();
    return r.bottom > v.top - v.height && r.top < v.bottom + v.height;
  }).sort((a, b) => {
    const ra = a.el.getBoundingClientRect(), rb = b.el.getBoundingClientRect();
    return Math.abs((ra.top + ra.bottom) / 2 - mid) - Math.abs((rb.top + rb.bottom) / 2 - mid);
  });
  for (const pg of near) {
    const cap = Math.sqrt(BASE_MAX_PIXELS / (pg.w * pg.h));
    const want = Math.min(target, cap);
    // redraw unless the image already matches the screen exactly (a bigger image shrunk down looks soft too)
    if (Math.abs(pg.baseScale - want) > want * 1e-3 || (target <= cap && pg.base && pg.base.width !== pg.devW)) return () => renderBase(pg, want, target <= cap);
    if (target <= cap && pg.detail) { pg.detail.remove(); pg.detail = null; pg.detailScale = 0; pg.detailRect = null; }
    if (target > cap) {
      const vis = visibleRectFor(pg);
      if (vis) {
        const d = pg.detailRect;
        const covered = d && vis.x >= d.x - 0.5 && vis.y >= d.y - 0.5 && vis.x + vis.w <= d.x + d.w + 0.5 && vis.y + vis.h <= d.y + d.h + 0.5;
        if (!covered || pg.detailScale < target * 0.97 || pg.detailScale > target * 1.5) return () => renderDetail(pg, target, vis);
      }
    }
  }
  return null;
}
async function renderBase(pg, scale, dropDetail) {
  const c = document.createElement('canvas'), gen = pg.gen || 0;     // gen: a form answer changed while drawing = draw again
  let vp, transform = null;
  if (dropDetail && pg.devW) {             // normal case: exactly the page box's screen pixels
    c.width = pg.devW; c.height = pg.devH;
    vp = pg.proxy.getViewport({ scale: pg.devW / pg.w });
    transform = [1, 0, 0, (pg.devH / pg.h) / (pg.devW / pg.w), 0, 0];
  } else {                                 // very high zoom: capped size, the detail canvas does the sharp part
    vp = pg.proxy.getViewport({ scale });
    c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
  }
  c.className = 'base';
  // opaque canvas: the page is white anyway, and this lets the browser use its sharpest text smoothing
  await pg.proxy.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, transform,
                          annotationMode: AM() }).promise;
  if (pg.base) pg.base.replaceWith(c); else pg.el.prepend(c);
  pg.base = c; pg.baseScale = (pg.gen || 0) === gen ? scale : 0;
  queueTextLayer(pg);
  if (dropDetail && pg.detail) { pg.detail.remove(); pg.detail = null; pg.detailScale = 0; pg.detailRect = null; }
}
async function renderDetail(pg, scale, vis) {
  const ex = vis.w * 0.15, ey = vis.h * 0.15;
  const r = { x: Math.max(0, vis.x - ex), y: Math.max(0, vis.y - ey) };
  r.w = Math.min(pg.w, vis.x + vis.w + ex) - r.x; r.h = Math.min(pg.h, vis.y + vis.h + ey) - r.y;
  const vp = pg.proxy.getViewport({ scale }), gen = pg.gen || 0;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(r.w * scale)); c.height = Math.max(1, Math.ceil(r.h * scale));
  c.className = 'detail';
  await pg.proxy.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, transform: [1, 0, 0, 1, -r.x * scale, -r.y * scale],
                          annotationMode: AM() }).promise;
  Object.assign(c.style, { left: (r.x / pg.w) * 100 + '%', top: (r.y / pg.h) * 100 + '%',
                           width: (c.width / scale / pg.w) * 100 + '%', height: (c.height / scale / pg.h) * 100 + '%' });
  if (pg.detail) pg.detail.replaceWith(c); else (pg.base ? pg.base.after(c) : pg.el.prepend(c));
  pg.detail = c; pg.detailScale = (pg.gen || 0) === gen ? scale : 0; pg.detailRect = r;
}
/* ============================== magnifier ============================== */
// A round lens that follows the mouse (Q or the lens button). It only looks: clicks go through to the page.
// Underneath, a quick enlarged copy of the page; on top, a sharp drawing of the area around the mouse,
// redrawn from the PDF as the mouse moves on; and the markups, drawn crisp at any power.
const LOUPE = { on: false, power: 3, D: 240, pg: null, x: 0, y: 0, cx: 0, cy: 0, k: 0, tile: null, busy: false, base: null, dirty: true, raf: 0 };
const loupeEl = document.createElement('div');
loupeEl.id = 'loupe';
loupeEl.innerHTML = '<div class="clip"><div class="stage"><canvas class="low"></canvas><canvas class="tile"></canvas><svg class="hl" preserveAspectRatio="none"></svg><svg class="ann" preserveAspectRatio="none"></svg></div></div><span class="pow"></span>';

document.body.appendChild(loupeEl);
function loupeBarShow() {                        // the pill at the top right: − 3× + and ×, while the lens is on
  $('#lb-pow').textContent = LOUPE.power + '×';
  $('#lb-out').disabled = LOUPE.power <= 2; $('#lb-in').disabled = LOUPE.power >= 6;
}
$('#lb-out').onclick = () => loupePower(-0.5);
$('#lb-in').onclick = () => loupePower(0.5);
$('#lb-close').onclick = () => setLoupe(false);
function setLoupe(on) {
  LOUPE.on = !!on && !!S.pdf;
  document.body.classList.toggle('loupe-on', LOUPE.on);
  $('#b-loupe')?.classList.toggle('on', LOUPE.on);
  if (!LOUPE.on) { loupeEl.style.display = 'none'; LOUPE.pg = null; LOUPE.tile = null; }
  else { loupeBarShow(); status('Magnifier: move over the page. + and − = stronger or weaker. Esc turns it off.', 5000); drawLoupe(); }
}
function loupeAt(e) {
  LOUPE.x = e.clientX; LOUPE.y = e.clientY;
  if (LOUPE.on && !LOUPE.raf) LOUPE.raf = requestAnimationFrame(() => { LOUPE.raf = 0; drawLoupe(); });
}
function drawLoupe() {
  if (!LOUPE.on) return;
  const el = document.elementsFromPoint(LOUPE.x, LOUPE.y).find((n) => n.classList?.contains('page'));
  const pg = el && S.pages.find((p) => p.el === el);
  if (!pg || !pg.base) { loupeEl.style.display = 'none'; return; }
  const r = el.getBoundingClientRect(), k = (r.width / pg.w) * LOUPE.power, D = LOUPE.D, st = loupeEl.querySelector('.stage');
  if (pg !== LOUPE.pg || Math.abs(k - LOUPE.k) > 1e-6) { LOUPE.tile = null; st.querySelector('.tile').style.display = 'none'; }
  if (pg !== LOUPE.pg || LOUPE.base !== pg.base) {            // the quick layer: the page as it is on screen, enlarged
    const low = st.querySelector('.low');
    low.width = pg.base.width; low.height = pg.base.height;
    low.getContext('2d').drawImage(pg.base, 0, 0);
    LOUPE.base = pg.base;
  }
  if (pg !== LOUPE.pg || LOUPE.dirty) {                        // the markups, as vectors
    for (const c of ['hl', 'ann']) {
      const sv = st.querySelector('svg.' + c);
      sv.setAttribute('viewBox', pg[c].getAttribute('viewBox')); sv.innerHTML = pg[c].innerHTML;
    }
    LOUPE.dirty = false;
  }
  LOUPE.pg = pg; LOUPE.k = k;
  LOUPE.cx = ((LOUPE.x - r.left) / r.width) * pg.w; LOUPE.cy = ((LOUPE.y - r.top) / r.height) * pg.h;   // page units under the mouse
  Object.assign(st.style, { width: pg.w * k + 'px', height: pg.h * k + 'px', transform: `translate(${D / 2 - LOUPE.cx * k}px, ${D / 2 - LOUPE.cy * k}px)` });
  Object.assign(loupeEl.style, { display: 'block', left: LOUPE.x - D / 2 + 'px', top: LOUPE.y - D / 2 + 'px' });
  loupeEl.querySelector('.pow').textContent = LOUPE.power + '×';
  const t = LOUPE.tile, m = D / 2 / k;                         // a fresh sharp area once the mouse nears the edge of the last one
  if (!t || LOUPE.cx - m < t.x || LOUPE.cx + m > t.x + t.w || LOUPE.cy - m < t.y || LOUPE.cy + m > t.y + t.h) loupeTile();
}
async function loupeTile() {
  if (LOUPE.busy) { LOUPE.again = true; return; }
  const pg = LOUPE.pg, k = LOUPE.k;
  if (!pg) return;
  LOUPE.busy = true; LOUPE.again = false;
  try {
    const dpr = window.devicePixelRatio || 1, half = (LOUPE.D * 1.5) / k;      // three lens-widths across
    const x = clamp(LOUPE.cx - half, 0, pg.w), y = clamp(LOUPE.cy - half, 0, pg.h);
    const w = Math.min(pg.w, LOUPE.cx + half) - x, h = Math.min(pg.h, LOUPE.cy + half) - y, sc = k * dpr;
    if (w <= 0 || h <= 0) return;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * sc)); c.height = Math.max(1, Math.ceil(h * sc));
    await pg.proxy.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: pg.proxy.getViewport({ scale: sc }),
                            transform: [1, 0, 0, 1, -x * sc, -y * sc], annotationMode: AM() }).promise;
    if (!LOUPE.on || LOUPE.pg !== pg || LOUPE.k !== k) return;  // moved to another page or power meanwhile
    c.className = 'tile';
    Object.assign(c.style, { left: x * k + 'px', top: y * k + 'px', width: c.width / dpr + 'px', height: c.height / dpr + 'px' });
    loupeEl.querySelector('.tile').replaceWith(c);
    LOUPE.tile = { x, y, w, h };
  } catch (err) { /* page closed while drawing */ }
  finally { LOUPE.busy = false; if (LOUPE.again && LOUPE.on) drawLoupe(); }
}
function loupeFieldsChanged() {                 // typed answers and ticks: the lens draws its area again a moment later
  if (!LOUPE.on) return;
  clearTimeout(LOUPE.ft);
  LOUPE.ft = setTimeout(() => { if (LOUPE.on && !LOUPE.busy) { LOUPE.tile = null; drawLoupe(); } else if (LOUPE.on) { LOUPE.tile = null; LOUPE.again = true; } }, 120);
}
for (const t of ['input', 'change']) pagesEl.addEventListener(t, (e) => { if (e.target.closest?.('.qp-field')) loupeFieldsChanged(); }, true);
window.addEventListener('updatefromsandbox', loupeFieldsChanged);
window.addEventListener('pointermove', loupeAt, { passive: true });
viewer.addEventListener('pointerleave', () => { if (LOUPE.on) loupeEl.style.display = 'none'; });
viewer.addEventListener('scroll', () => { if (LOUPE.on) drawLoupe(); }, { passive: true });
function loupePower(d) {                         // + and − set the power while the lens is on (the wheel scrolls the page as usual)
  LOUPE.power = clamp(LOUPE.power + d, 2, 6);
  loupeBarShow();
  drawLoupe();
}
function evictFarPages() {
  const v = viewer.getBoundingClientRect();
  for (const pg of S.pages) {
    const r = pg.el.getBoundingClientRect();
    if (r.bottom < v.top - 3 * v.height || r.top > v.bottom + 3 * v.height) {
      if (pg.base) { pg.base.remove(); pg.base = null; pg.baseScale = 0; }
      if (pg.detail) { pg.detail.remove(); pg.detail = null; pg.detailScale = 0; pg.detailRect = null; }
      if (pg.text && !pg.el.contains(window.getSelection()?.anchorNode)) { pg.text.remove(); pg.text = null; }
    }
  }
}
// Selectable text: an invisible layer of the page's words over the picture, built once per page (at zoom 1;
// CSS scales it), only for pages near the screen and only when the page drawing is idle.
const textQueue = new Set();
let textBusy = false;
function queueTextLayer(pg) { if (!pg.text) { textQueue.add(pg); pumpTextLayers(); } }
async function pumpTextLayers() {
  if (textBusy) return;
  textBusy = true;
  const token = S.docToken;
  try {
    while (textQueue.size && token === S.docToken) {
      if (rendering || S.drag) { await sleep(60); continue; }
      const pg = textQueue.values().next().value;
      textQueue.delete(pg);
      if (pg.text || !pg.base) continue;
      const div = document.createElement('div');
      div.className = 'textLayer';
      try {
        const tl = new S.pdfjs.TextLayer({ textContentSource: pg.proxy.streamTextContent(), container: div, viewport: pg.proxy.getViewport({ scale: 1 }) });
        await tl.render();
      } catch (e) { if (token === S.docToken) console.warn('text layer', e); continue; }
      if (token !== S.docToken || pg.text) continue;
      pg.text = div;
      pg.el.appendChild(div);
      await sleep(0);
    }
  } finally { textBusy = false; }
}
function updatePageLabel() {
  if (!S.pages.length) return;
  updateNav(currentPage());
  bmMarkCurrent();
}

/* ============================== page previews & page navigator ============================== */
// Previews are drawn only while the panel is open, only for previews near its visible part, and only
// when the main view has nothing left to draw, so they never slow down scrolling or zooming.
const THUMB_W = 124, THUMB_KEY = 'quickpdf.thumbs.v1', THUMB_KEEP = 150;
const thumbsEl = $('#thumbs');
let thumbObserver = null, thumbBusy = false, navCur = -1;
const thumbQueue = new Set();
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const thumbsWanted = () => { try { return JSON.parse(localStorage.getItem(THUMB_KEY)) ?? true; } catch (e) { return true; } };
const thumbsShown = () => document.body.classList.contains('thumbs-on');
function setThumbsShown(on) {
  document.body.classList.toggle('thumbs-on', on);
  $('#nav-thumbs').classList.toggle('on', on);
  if (sideTab() === 'edits') renderAllAnnots();
  if (on) { navCur = -1; updatePageLabel(); pumpThumbs(); }
  scheduleRender(30);
}
function buildThumbs() {
  thumbObserver?.disconnect();
  thumbQueue.clear();
  thumbsEl.innerHTML = '';
  navCur = -1;
  const frag = document.createDocumentFragment();
  for (const pg of S.pages) {
    const el = document.createElement('div');
    el.className = 'thumb';
    el.dataset.index = pg.index;
    const h = Math.round(THUMB_W * Math.min(pg.h / pg.w, 2));
    el.innerHTML = `<div class="pv" style="width:${THUMB_W}px;height:${h}px"></div><div class="n">${pg.index + 1}</div>`;
    pg.thumb = { el, pv: el.firstChild, canvas: null };
    frag.appendChild(el);
  }
  thumbsEl.appendChild(frag);
  thumbObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const pg = S.pages[+e.target.dataset.index];
      if (!pg || !pg.thumb || pg.thumb.el !== e.target) continue;
      if (e.isIntersecting) { if (!pg.thumb.canvas) thumbQueue.add(pg); }
      else {
        thumbQueue.delete(pg);
        if (pg.thumb.canvas && thumbsEl.querySelectorAll('canvas').length > THUMB_KEEP) { pg.thumb.canvas.remove(); pg.thumb.canvas = null; }
      }
    }
    pumpThumbs();
  }, { root: thumbsEl, rootMargin: '400px 0px' });
  for (const pg of S.pages) thumbObserver.observe(pg.thumb.el);
  const many = S.pages.length > 1;
  $('#pagenav').classList.add('on');
  $('#pagenav').classList.toggle('single', !many);
  $('#nav-total').textContent = S.pages.length;
  // A one-page file has nothing to preview, so the panel stays shut unless the Comments or Bookmarks
  // tab was in use (or the file asks to open with its bookmarks showing); its button stays either way.
  setThumbsShown(thumbsWanted() && (many || sideTab() !== 'pages'));
}
async function pumpThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  const token = S.docToken;
  try {
    while (thumbQueue.size && token === S.docToken && thumbsShown()) {
      if (rendering || S.drag) { await sleep(80); continue; }        // the main view always goes first
      // nearest to the current page first
      const cur = navCur < 0 ? 0 : navCur;
      let pg = null;
      for (const q of thumbQueue) if (!pg || Math.abs(q.index - cur) < Math.abs(pg.index - cur)) pg = q;
      thumbQueue.delete(pg);
      if (pg.thumb.canvas) continue;
      const dpr = window.devicePixelRatio || 1, vp = pg.proxy.getViewport({ scale: (THUMB_W * dpr) / pg.w });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
      try { await pg.proxy.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: AM() }).promise; }
      catch (e) { continue; }
      if (token !== S.docToken || !pg.thumb) break;
      pg.thumb.canvas = c;
      pg.thumb.pv.appendChild(c);
      await sleep(0);
    }
  } finally { thumbBusy = false; }
}
function updateNav(cur) {
  if (cur === navCur) return;
  navCur = cur;
  const input = $('#nav-input');
  if (document.activeElement !== input) input.value = cur + 1;
  $('#nav-prev').disabled = cur <= 0;
  $('#nav-next').disabled = cur >= S.pages.length - 1;
  thumbsEl.querySelector('.thumb.cur')?.classList.remove('cur');
  const th = S.pages[cur]?.thumb?.el;
  if (th) {
    th.classList.add('cur');
    if (thumbsShown()) {                       // keep the current page's preview in view
      const r = th.getBoundingClientRect(), v = thumbsEl.getBoundingClientRect();
      if (r.top < v.top || r.bottom > v.bottom) thumbsEl.scrollTop += r.top - v.top - (v.height - r.height) / 2;
    }
  }
}
thumbsEl.addEventListener('click', (e) => { const th = e.target.closest('.thumb'); if (th) goToPage(+th.dataset.index); });
function topPage() {                 // the page at the top of the window (prev/next count from here)
  const top = viewer.getBoundingClientRect().top + 20;
  const i = S.pages.findIndex((pg) => pg.el.getBoundingClientRect().bottom > top);
  return i < 0 ? S.pages.length - 1 : i;
}
$('#nav-prev').onclick = () => goToPage(topPage() - 1);
$('#nav-next').onclick = () => goToPage(topPage() + 1);
$('#nav-thumbs').onclick = () => {
  const on = !thumbsShown();
  try { localStorage.setItem(THUMB_KEY, JSON.stringify(on)); } catch (e) { /* ignore */ }
  setThumbsShown(on);
};
$('#nav-input').addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    const n = parseInt(e.target.value, 10);
    if (n >= 1 && n <= S.pages.length) goToPage(n - 1);
    navCur = -1; e.target.blur(); updatePageLabel();
  } else if (e.key === 'Escape') { navCur = -1; e.target.blur(); updatePageLabel(); }
});
$('#nav-input').addEventListener('focus', (e) => e.target.select());
$('#nav-input').addEventListener('blur', () => { navCur = -1; updatePageLabel(); });

/* ============================== drawing annotations (SVG) ============================== */
// underline / strikethrough bars for a text item: [x, y, w, h] per line
function textDecoBars(it, L) {
  const out = [], th = Math.max(0.5, it.size * 0.065);
  for (const line of L) for (const sg of line.segs) {
    if (!sg.w) continue;
    if (sg.u) out.push([sg.x, line.y + it.size * 0.1, sg.w, th]);
    if (sg.s) out.push([sg.x, line.y - it.size * 0.3, sg.w, th]);
  }
  return out;
}
function textDecoSvg(it, c, L) {
  return textDecoBars(it, L).map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`).join('');
}
function itemSvg(it, z, inline = false) {
  if (it.kind === 'field') return fieldSvg(it, z);
  if (it.prot && PROT_KINDS.has(it.kind)) {
    const [cx, cy] = protCentre(it);
    return `<g transform="rotate(${it.prot} ${cx} ${cy})">${itemSvg({ ...it, prot: 0 }, z, inline)}</g>`;
  }
  if (it.rot && ROT_KINDS.has(it.kind))
    return `<g transform="rotate(${it.rot} ${it.x + it.w / 2} ${it.y + it.h / 2})">${itemSvg({ ...it, rot: 0 }, z, inline)}</g>`;
  if (it.dash && LINE_STYLE_KINDS.has(it.kind)) {
    const w = it.width || 2, da = it.dash === 'dot' ? `0.01 ${w * 2}` : `${w * 3} ${w * 2.5}`;
    return `<g stroke-dasharray="${da}" stroke-linecap="round">${itemSvg({ ...it, dash: null }, z, inline)}</g>`;
  }
  const editing = S.editor && S.editor.item && S.editor.item.id === it.id;
  if (editing && it.cover) return `<rect x="${it.cover.x}" y="${it.cover.y}" width="${it.cover.w}" height="${it.cover.h}" fill="${it.cover.c}"/>`;
  if (editing && it.kind !== 'bubble') return '';
  const k = it.kind, c = esc(it.color);
  switch (k) {
    case 'highlight': return `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="${c}" fill-opacity="0.5"/>`;
    case 'whiteout': case 'redact': return `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="${c}"/>`;
    case 'cloud': {
      const sg = cloudSegs(it);
      return `<path d="M${sg[0][0].join(' ')}${sg.map((q) => `C${q[1].join(' ')} ${q[2].join(' ')} ${q[3].join(' ')}`).join('')}Z" fill="none" stroke="${c}" stroke-width="${it.width}" stroke-linejoin="round"/>`;
    }
    case 'rect': case 'rrect': { const rr = rrectRadius(it); return `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="${rr}" ry="${rr}" fill="none" stroke="${c}" stroke-width="${it.width}"/>`; }
    case 'ellipse': return `<ellipse cx="${it.x + it.w / 2}" cy="${it.y + it.h / 2}" rx="${it.w / 2}" ry="${it.h / 2}" fill="none" stroke="${c}" stroke-width="${it.width}"/>`;
    case 'line': case 'underline': case 'strike':
      return `<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" stroke="${c}" stroke-width="${it.width}" stroke-linecap="round"/>`;
    case 'arrow': {
      const [h1, h2] = arrowHead(it);
      return `<g stroke="${c}" stroke-width="${it.width}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
             `<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}"/><polyline points="${h1} ${it.x2},${it.y2} ${h2}"/></g>`;
    }
    case 'bubble': {
      const g = bubbleGeom(it), sw = it.width;
      let s = `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="${g.r}" fill="#fff" stroke="${c}" stroke-width="${sw}"/>`;
      if (g.tail) {
        const T = g.tail, P = (p) => `${p[0]},${p[1]}`;
        s += `<polygon points="${P(T.i1)} ${P(T.b1)} ${P(T.tip)} ${P(T.b2)} ${P(T.i2)}" fill="#fff"/>` +
             `<polyline points="${P(T.b1)} ${P(T.tip)} ${P(T.b2)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
      if (!editing && it.text) {
        const pad = bubblePad(it), lines = wrapText(it.text, it.size, Math.max(10, it.w - 2 * pad));
        s += `<text font-family="${FONT_CSS}" font-size="${it.size}" fill="#000" xml:space="preserve">` +
          lines.map((l, i) => `<tspan x="${it.x + pad}" y="${it.y + pad + it.size * BASELINE + i * it.size * LINE_H}">${esc(l) || ' '}</tspan>`).join('') + '</text>';
      }
      return s;
    }
    case 'pen': {
      const pts = it.points.length === 1 ? [it.points[0], it.points[0]] : it.points;
      return `<path d="M${pts.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${c}" stroke-width="${it.width}" stroke-linecap="round" stroke-linejoin="round"${it.hl ? ' stroke-opacity="0.5" style="mix-blend-mode:multiply"' : ''}/>`;
    }
    case 'note': return noteSvg(it);
    case 'check': case 'cross':
      return `<path d="${(k === 'check' ? CHECK_PTS : CROSS_PTS).map((s) => 'M' + s.map(([px, py]) => `${it.x + px * it.w} ${it.y + py * it.h}`).join('L')).join('')}" fill="none" stroke="${c}" stroke-width="${stampWidth(it)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'marker': {
      const fs = markerFont(it);
      return `<circle cx="${it.x + it.w / 2}" cy="${it.y + it.h / 2}" r="${it.w / 2}" fill="${c}"/>` +
             `<text x="${it.x + it.w / 2}" y="${it.y + it.h / 2 + fs * 0.36}" font-family="${FONT_CSS}" font-weight="bold" font-size="${fs}" text-anchor="middle" fill="${contrastOn(it.color)}">${esc(it.n)}</text>`;
    }
    case 'stamp': {
      const P_ = stampParts(it), ruleC = P_.on || c, inked = (o) => (it.ink ? `<g opacity="${it.ink}" style="mix-blend-mode:multiply">${o}</g>` : o);      // ink: see-through, darkens what's under it
      const wear = (o) => { if (!it.tex) return o; const id = 'wear' + ++wearId; return `<clipPath id="${id}"><path clip-rule="evenodd" d="${svgSteps(stampWear(it))}"/></clipPath><g clip-path="url(#${id})">${o}</g>`; };
      if (it.pic) { const p = `<image href="${inline ? S.images[it.img] : imgHref(it.img)}" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" preserveAspectRatio="none"/>`; return wear(inked(p)); }
      const stroke = (q, col) => `<path d="${svgSteps(stampOutline(q))}" fill="none" stroke="${col}" stroke-width="${q.sw}"${q.arrow || q.flag || q.cut || q.seal ? ' stroke-linejoin="round"' : ''}${q.dash ? ` stroke-dasharray="${q.dash.join(' ')}" stroke-linecap="${q.dash[0] ? 'butt' : 'round'}"` : ''}/>`;
      let out = (P_.fill ? `<path d="${svgSteps(stampOutline(P_.fill))}" fill="${c}"${it.fill ? '' : ' fill-opacity="0.13" style="mix-blend-mode:multiply"'}/>` : '') + P_.borders.map((r) => stroke(r, c)).join('');
      const base = P_.on ? inked(out) : '';            // filled in: the letters are not part of the see-through ink
      if (P_.on) out = '';
      out += P_.rings.map((q) => stroke(q, ruleC)).join('') + P_.boxes.map((q) => stroke(q, q.color || c)).join('') + P_.logos.map((q) => `<image href="${inline ? S.images[it.logo] : imgHref(it.logo)}" x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" preserveAspectRatio="none"/>`).join('');
      for (const t of P_.texts) out += `<text x="${t.x}" y="${t.y}" font-family="${esc(stampFontCss(it))}" font-weight="${t.thin ? 'normal' : 'bold'}" font-size="${t.f}" style="font-kerning:none" ${t.a ? `transform="rotate(${t.a * 180 / Math.PI} ${t.x} ${t.y})" ` : ''}` +
        `textLength="${t.w}" lengthAdjust="${t.ls ? 'spacing' : 'spacingAndGlyphs'}" ${t.outline ? `fill="none" stroke="${P_.on || c}" stroke-width="${t.f * 0.035}"` : `fill="${t.color || c}"`}>${esc(t.t)}</text>`;
      if (P_.rule) out += `<line x1="${P_.rule.x1}" y1="${P_.rule.y}" x2="${P_.rule.x2}" y2="${P_.rule.y}" stroke="${ruleC}" stroke-width="${P_.rule.sw}"${P_.rule.dash ? ` stroke-dasharray="${P_.rule.dash.join(' ')}"` : ''}/>`;
      const g = P_.sig;
      if (g && it.img) out += `<image class="st-sig" href="${inline ? S.images[it.img] : imgHref(it.img)}" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" preserveAspectRatio="none"/>`;
      else if (g) out += `<path class="st-sig" d="${sigPath(it.sigStrokes, g.x, g.y, g.w, g.h)}" fill="none" stroke="${P_.on || it.sigColor || '#0d2a8a'}" stroke-width="${Math.max(0.5, g.w / 110)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      return wear(P_.on ? base + out : inked(out));
    }
    case 'signature':
      if (it.img) return `<image href="${inline ? S.images[it.img] : imgHref(it.img)}" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" preserveAspectRatio="none"/>`;
      return `<path d="${sigPath(it.strokes, it.x, it.y, it.w, it.h)}" fill="none" stroke="${c}" stroke-width="${it.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'text': {
      const f = it.font;
      const cov = it.cover ? `<rect x="${it.cover.x}" y="${it.cover.y}" width="${it.cover.w}" height="${it.cover.h}" fill="${it.cover.c}"/>` : '';
      if (S.editor?.item === it) return cov;               // being edited: the text box shows the words
      const L = textLayout(it, screenWidth(it));
      return cov + textDecoSvg(it, c, L) + `<text font-family="${esc(f ? f.css : FONT_CSS)}" font-size="${it.size}" fill="${c}" xml:space="preserve">` +
        L.map((l) => `<tspan x="${it.x}" y="${l.y}">` + (l.segs.length ? l.segs.map((sg) => `<tspan${sg.b ? ' font-weight="bold"' : ''}${sg.i ? ' font-style="italic"' : ''}>${esc(sg.t)}</tspan>`).join('') : ' ') + '</tspan>').join('') + '</text>';
    }
  }
  return '';
}
function sigPath(strokes, x, y, w, h) {
  return strokes.map((s) => {
    const pts = s.length === 1 ? [s[0], s[0]] : s;
    return 'M' + pts.map(([px, py]) => `${(x + px * w).toFixed(2)} ${(y + py * h).toFixed(2)}`).join('L');
  }).join('');
}
function selectionSvg(it, z) {
  if (it.prot && PROT_KINDS.has(it.kind)) {           // turned with its page: the outline turns too (no handles)
    const [cx, cy] = protCentre(it), b = bbox({ ...it, prot: 0 }), pad = 3 / z;
    return `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}" fill="none" stroke="#1e88e5" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" transform="rotate(${it.prot} ${cx} ${cy})"/>`;
  }
  const b = bbox(it), pad = 3 / z;
  if (ROT_KINDS.has(it.kind)) {
    const r = it.rot || 0, cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    let out = `<g transform="rotate(${r} ${cx} ${cy})"><rect x="${it.x - pad}" y="${it.y - pad}" width="${it.w + 2 * pad}" height="${it.h + 2 * pad}" fill="none" stroke="#1e88e5" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
    if (S.selected.size === 1 && S.tool === 'select') out += `<line x1="${cx}" y1="${it.y - pad}" x2="${cx}" y2="${it.y - 22 / z}" stroke="#1e88e5" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    out += '</g>';
    if (S.selected.size === 1 && S.tool === 'select') {
      const s = 4.5 / z;
      for (const [hx, hy, k] of handlesOf(it)) {
        if (k === 'rot') out += `<circle cx="${hx}" cy="${hy}" r="${s * 1.25}" fill="#fff" stroke="#1e88e5" stroke-width="1.5" vector-effect="non-scaling-stroke"><title>Drag to turn (Shift: 15° steps)</title></circle>`;
        else out += `<rect x="${hx - s}" y="${hy - s}" width="${2 * s}" height="${2 * s}" fill="#fff" stroke="#1e88e5" stroke-width="1.5" vector-effect="non-scaling-stroke" transform="rotate(${r} ${hx} ${hy})"/>`;
      }
      if (r) out += `<text x="${cx}" y="${it.y + it.h / 2}" dy="${-(it.h / 2 + 34 / z)}" font-size="${11 / z}" text-anchor="middle" fill="#1e88e5" font-family="${FONT_CSS}" transform="rotate(${r} ${cx} ${cy})">${Math.round(r * 10) / 10}°</text>`;
    }
    return out;
  }
  let out = `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + 2 * pad}" height="${b.h + 2 * pad}" fill="none" stroke="#1e88e5" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
  if (S.selected.size === 1 && S.tool === 'select') {
    const s = 4.5 / z;
    for (const [hx, hy, round] of handlesOf(it)) {
      if (round) { out += `<circle cx="${hx}" cy="${hy}" r="${s * 1.1}" fill="#ffca28" stroke="#1e88e5" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`; continue; }
      out += `<rect x="${hx - s}" y="${hy - s}" width="${2 * s}" height="${2 * s}" fill="#fff" stroke="#1e88e5" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
    }
  }
  return out;
}
// Most office printers can't reach the outer quarter inch of the sheet: while something is being moved, resized or placed
// past that line, the line shows on the sides it crosses. Only a hint: it stops nothing, and is never saved or printed
const PRINT_EDGE = 18, GUIDE = { pg: null, svg: '' }, NOT_PRINTED = new Set(['note', 'highlight', 'whiteout', 'redact']);      // (points; marks that belong to the page's own words don't count)
function printGuide(pg, items) {
  const was = GUIDE.pg; GUIDE.pg = null;
  if (!pg || Math.min(pg.w, pg.h) < 360) return;       // (a label or a card isn't a sheet of office paper)
  let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
  for (const it of items) {
    if (NOT_PRINTED.has(it.kind) || it.hl || it.cover) continue;
    const o = bbox(it), P = [[o.x, o.y], [o.x + o.w, o.y], [o.x, o.y + o.h], [o.x + o.w, o.y + o.h]].map(([x, y]) => (it.rot && ROT_KINDS.has(it.kind) ? rotPt(it, x, y) : [x, y]));
    for (const [x, y] of P) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  }
  if (r < l) return;
  const e = PRINT_EDGE, w = pg.w, h = pg.h, d = (l < e ? `M${e} 0V${h}` : '') + (r > w - e ? `M${w - e} 0V${h}` : '') + (t < e ? `M0 ${e}H${w}` : '') + (b > h - e ? `M0 ${h - e}H${w}` : '');
  if (!d) return;
  GUIDE.pg = pg; GUIDE.svg = `<path class="print-guide" d="${d}" fill="none" stroke="#f08c00" stroke-width="1.5" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  if (was !== pg) status('Past the dashed line, many printers cut things off (the outer ¼ inch).', 5000);
}
function guideOff() { const pg = GUIDE.pg; GUIDE.pg = null; if (pg) renderAnnots(pg.index); }
function renderAnnots(pi) {
  const pg = S.pages[pi];
  if (!pg) return;
  let hl = '', ann = '', sel = '';
  if (FORM.on && FORM.tabView) FORM.tabNums = new Map(tabOrderOf(pi).map((f, i) => [f.id, i + 1]));
  if (FORM.on && FORM.pick) FORM.pickDeps = new Set(calcDeps(S.items.find((i) => isField(i) && i.name === FORM.pickFor)?.calc));
  for (const it of S.items) {
    if (it.page !== pi) continue;
    if (it.kind === 'highlight' || it.hl) hl += itemSvg(it, S.zoom); else ann += itemSvg(it, S.zoom);
    if (editMarked(it)) sel += editMark(it, S.zoom);
    if (S.selected.has(it.id)) sel += selectionSvg(it, S.zoom);
  }
  const ed = S.editor?.item;
  if (ed?.cover && ed.page === pi && !S.items.includes(ed)) ann = itemSvg(ed, S.zoom) + ann;   // a new edit: cover the original while typing
  pg.hl.innerHTML = wmSvg(S.wm, pi, S.pages.length, pg.w, pg.h) + hl;
  pg.ann.innerHTML = hfSvg(S.hf, pi, S.pages.length, pg.w, pg.h) + ann + sel + (pg.ghost || '') + (pg.preview || '') + (GUIDE.pg === pg ? GUIDE.svg : '');
  if (LOUPE.on && LOUPE.pg === pg) { LOUPE.dirty = true; drawLoupe(); }
  dotsSoon();
}
function renderAllAnnots() { S.pages.forEach((pg) => renderAnnots(pg.index)); updateButtons(); updateStyleBar(); notesChanged(); if (FORM.on) renderFormPanel(); }

/* ============================== undo / changes ============================== */
function snapshot() {
  S.undo.push(JSON.stringify(S.items));
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
}
function changed() { S.dirty = true; renderAllAnnots(); updateTitle(); }
let notesListTimer = 0;
function notesChanged() { cancelAnimationFrame(notesListTimer); notesListTimer = requestAnimationFrame(() => { renderNotesList(); renderEdits(); }); }
function undo() {
  if (S.editor) commitEditor();
  if (FORM.on && S.undo.length <= FORM.undoLen) { status('That is where the form changes started. Cancel (top right) throws them all away.', 5000); return; }
  if (!S.undo.length) return;
  if (S.undo.at(-1)?.wm !== undefined) { S.redo.push({ wm: JSON.stringify(S.wm || null) }); S.wm = JSON.parse(S.undo.pop().wm); changed(); return; }
  if (S.undo.at(-1)?.hf !== undefined) { S.redo.push({ hf: JSON.stringify(S.hf || null) }); S.hf = JSON.parse(S.undo.pop().hf); changed(); return; }
  if (S.undo.at(-1)?.bm !== undefined && !S.undo.at(-1).doc) { bmRestore(S.undo.pop(), S.redo); return; }
  if (typeof S.undo.at(-1) === 'object') { restoreDocState(S.undo.pop(), S.redo); return; }   // a page change (Pages view)
  if (FORM.tabView && FORM.tabNext) FORM.tabNext.n = Math.max(0, FORM.tabNext.n - 1);   // choosing the tab order: back one click
  S.redo.push(JSON.stringify(S.items));
  S.items = JSON.parse(S.undo.pop());
  S.selected = new Set([...S.selected].filter((id) => S.items.some((i) => i.id === id)));
  changed();
  if (FORM.on) renderFormPanel(true);
}
function redo() {
  if (!S.redo.length) return;
  if (S.redo.at(-1)?.wm !== undefined) { S.undo.push({ wm: JSON.stringify(S.wm || null) }); S.wm = JSON.parse(S.redo.pop().wm); changed(); return; }
  if (S.redo.at(-1)?.hf !== undefined) { S.undo.push({ hf: JSON.stringify(S.hf || null) }); S.hf = JSON.parse(S.redo.pop().hf); changed(); return; }
  if (S.redo.at(-1)?.bm !== undefined && !S.redo.at(-1).doc) { bmRestore(S.redo.pop(), S.undo); return; }
  if (typeof S.redo.at(-1) === 'object') { restoreDocState(S.redo.pop(), S.undo); return; }
  S.undo.push(JSON.stringify(S.items));
  S.items = JSON.parse(S.redo.pop());
  S.selected = new Set([...S.selected].filter((id) => S.items.some((i) => i.id === id)));
  changed();
  if (FORM.on) renderFormPanel(true);
}
// Save / Save as / Print while the Pages view is open: apply the page changes first
for (const id of ['#b-save', '#b-saveas', '#b-saveas2', '#b-print']) {
  document.querySelector(id)?.addEventListener('click', async (e) => {
    if (FORM.on) { e.stopImmediatePropagation(); if (await applyFormMode()) $(id).click(); return; }
    if (!ORG.on) return;
    e.stopImmediatePropagation();
    if (await applyOrganizer()) $(id).click();
  }, true);
}
function updateButtons() {
  $('#b-undo').disabled = !S.undo.length; $('#b-redo').disabled = !S.redo.length;
  const has = !!S.pdf;
  ['#b-save', '#b-saveas', '#b-saveas2', '#b-noedit', '#b-print', '#b-quickprint', '#b-redacted', '#b-pages', '#b-form', '#b-ocr', '#b-more', '#b-loupe', '#nav-find'].forEach((s) => ($(s).disabled = !has));
  document.body.classList.toggle('nofile', !has);     // the tools and style bar look switched off (still hover cards, and a click says to open a PDF)
}
function updateTitle() {
  document.title = (S.dirty ? '• ' : '') + (S.fileName || 'pdFU') + (S.fileName ? ' - pdFU' : '');
  $('#unsaved').classList.toggle('on', !!(S.dirty && S.fileName));
  $('#b-save').classList.toggle('dirty', !!S.dirty);
  if (S.list?.length) updateFileSwitcher();
  $('#b-save').title = S.dirty ? 'Save (Ctrl+S): this file has unsaved changes' : 'Save (Ctrl+S)';
  scheduleDraft();
}
const itemById = (id) => S.items.find((i) => i.id === id);

/* ============================== hit testing ============================== */
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
  const t = L ? clamp(((px - x1) * dx + (py - y1) * dy) / L, 0, 1) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function hitItem(pi, x, y) {
  const tol = 6 / S.zoom;
  for (let i = S.items.length - 1; i >= 0; i--) {
    const it = S.items[i];
    if (it.page !== pi) continue;
    if (FORM.on !== isField(it)) continue;             // preparing a form: only the fields; otherwise never them
    if (it.prot && PROT_KINDS.has(it.kind)) {         // test the point turned back
      const [qx, qy] = protPt(it, x, y, -1), b = bbox({ ...it, prot: 0 }), t = 3 / S.zoom;
      if (qx >= b.x - t && qx <= b.x + b.w + t && qy >= b.y - t && qy <= b.y + b.h + t) return it;
      continue;
    }
    if (it.rot && ROT_KINDS.has(it.kind)) {
      const [qx, qy] = rotPt(it, x, y, -1), t = 2 / S.zoom;
      if (qx >= it.x - t && qx <= it.x + it.w + t && qy >= it.y - t && qy <= it.y + it.h + t) return it;
      continue;
    }
    const b = bbox(it);
    if (LINE_KINDS.has(it.kind)) {
      if (distToSeg(x, y, it.x1, it.y1, it.x2, it.y2) <= tol + it.width / 2) return it;
    } else if (it.kind === 'pen') {
      const p = it.points;
      for (let j = 0; j < p.length; j++) {
        const q = p[Math.min(j + 1, p.length - 1)];
        if (distToSeg(x, y, p[j][0], p[j][1], q[0], q[1]) <= tol + it.width / 2) return it;
      }
    } else if (it.kind === 'bubble') {
      if (x >= it.x - tol && x <= it.x + it.w + tol && y >= it.y - tol && y <= it.y + it.h + tol) return it;
      const T = bubbleGeom(it).tail;
      if (T && (distToSeg(x, y, ...T.b1, ...T.tip) <= tol || distToSeg(x, y, ...T.b2, ...T.tip) <= tol)) return it;
    } else if (it.kind === 'rect' || it.kind === 'rrect' || it.kind === 'cloud') {
      const t2 = tol + (it.kind === 'cloud' ? cloudBump(it) * 0.4 : 0);     // a cloud's bumps stick out past the box
      const inOuter = x >= b.x - t2 && x <= b.x + b.w + t2 && y >= b.y - t2 && y <= b.y + b.h + t2;
      const inInner = x > b.x + t2 && x < b.x + b.w - t2 && y > b.y + t2 && y < b.y + b.h - t2;
      if (inOuter && !inInner) return it;
    } else if (it.kind === 'ellipse') {
      const a = b.w / 2, bb = b.h / 2, r = Math.hypot((x - b.x - a) / a, (y - b.y - bb) / bb);
      if (Math.abs(r - 1) * Math.min(a, bb) <= tol + it.width) return it;
    } else if (x >= b.x - 2 / S.zoom && x <= b.x + b.w + 2 / S.zoom && y >= b.y - 2 / S.zoom && y <= b.y + b.h + 2 / S.zoom) {
      return it;
    }
  }
  return null;
}
function handlesOf(it) {
  if (it.prot && PROT_KINDS.has(it.kind)) return [];
  if (ROT_KINDS.has(it.kind)) {               // 4 corners + the round turn handle above the top edge
    const up = 22 / S.zoom;
    return [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h], [it.x + it.w / 2, it.y - up, 'rot']]
      .map(([hx, hy, k]) => [...rotPt(it, hx, hy), k]);
  }
  if (BOX_KINDS.has(it.kind) || SQUARE_KINDS.has(it.kind) || it.kind === 'field')
    return [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
  if (it.kind === 'bubble') {
    const hs = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
    if (it.tx !== undefined) hs.push([it.tx, it.ty, true]);
    return hs;
  }
  if (it.kind === 'pen') { const b = bbox(it); return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]; }
  if (LINE_KINDS.has(it.kind)) return [[it.x1, it.y1], [it.x2, it.y2]];
  return [];
}
function hitHandle(pi, x, y) {
  if (S.selected.size !== 1 || S.tool !== 'select') return null;
  const it = itemById([...S.selected][0]);
  if (!it || it.page !== pi) return null;
  const tol = 7 / S.zoom;
  const hs = handlesOf(it);
  for (let i = hs.length - 1; i >= 0; i--) if (Math.abs(hs[i][0] - x) <= tol && Math.abs(hs[i][1] - y) <= tol) return { it, i };
  return null;
}

/* ============================== geometry editing ============================== */
function setBoxFrom(it, ax, ay, bx, by, square) {
  if (square) {
    const s = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    bx = ax + Math.sign(bx - ax || 1) * s; by = ay + Math.sign(by - ay || 1) * s;
  }
  it.x = Math.min(ax, bx); it.y = Math.min(ay, by); it.w = Math.abs(bx - ax); it.h = Math.abs(by - ay);
}
function setLineTo(it, ax, ay, bx, by, snap) {
  if (it.kind === 'underline' || it.kind === 'strike') by = ay;
  else if (snap) {
    const d = Math.hypot(bx - ax, by - ay), a = Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) * (Math.PI / 4);
    bx = ax + d * Math.cos(a); by = ay + d * Math.sin(a);
  }
  it.x1 = ax; it.y1 = ay; it.x2 = bx; it.y2 = by;
}
function dragHandle(it, i, x, y, shift, orig) {
  if (LINE_KINDS.has(it.kind)) {
    if (i === 1) setLineTo(it, orig.x1, orig.y1, x, y, shift);
    else { setLineTo(it, orig.x2, orig.y2, x, y, shift); [it.x1, it.y1, it.x2, it.y2] = [it.x2, it.y2, it.x1, it.y1]; }
    return;
  }
  if (it.kind === 'bubble' && i === 4) { it.tx = x; it.ty = y; return; }
  if (it.kind === 'pen') {                   // stretch the drawing to the new box
    const ob = bbox(orig), oc = [[ob.x, ob.y], [ob.x + ob.w, ob.y], [ob.x + ob.w, ob.y + ob.h], [ob.x, ob.y + ob.h]][(i + 2) % 4];
    const nb = {}; setBoxFrom(nb, oc[0], oc[1], x, y, false);
    it.points = orig.points.map(([px, py]) => [nb.x + (ob.w ? (px - ob.x) / ob.w : 0.5) * nb.w, nb.y + (ob.h ? (py - ob.y) / ob.h : 0.5) * nb.h]);
    return;
  }
  if (ROT_KINDS.has(it.kind) && i === 4) {    // turn handle
    const cx = orig.x + orig.w / 2, cy = orig.y + orig.h / 2;
    let a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
    a = ((a + 540) % 360) - 180;
    if (shift) a = Math.round(a / 15) * 15; else if (Math.abs(a) < 1.5) a = 0;      // snaps straight
    it.rot = +a.toFixed(1);
    return;
  }
  if (ROT_KINDS.has(it.kind) && orig.rot) {  // resize a turned item: the opposite corner stays put
    const [lx, ly] = rotPt(orig, x, y, -1);   // pointer in the item's own (unturned) frame
    const cs = [[orig.x, orig.y], [orig.x + orig.w, orig.y], [orig.x + orig.w, orig.y + orig.h], [orig.x, orig.y + orig.h]];
    const [ox, oy] = cs[(i + 2) % 4], aspect = orig.w / Math.max(orig.h, 1e-6);
    const w = Math.max(10, Math.abs(lx - ox)), h = w / aspect;
    const nx = lx >= ox ? ox : ox - w, ny = ly >= oy ? oy : oy - h;
    const [wcx, wcy] = rotPt(orig, nx + w / 2, ny + h / 2);       // new centre, turned like the item
    Object.assign(it, { x: wcx - w / 2, y: wcy - h / 2, w, h });
    if (it.kind === 'signature') it.width = Math.max(1, w / 110);
    return;
  }
  const corners = [[orig.x, orig.y], [orig.x + orig.w, orig.y], [orig.x + orig.w, orig.y + orig.h], [orig.x, orig.y + orig.h]];
  const [ox, oy] = corners[(i + 2) % 4];
  if (SQUARE_KINDS.has(it.kind)) {           // keep proportions
    const aspect = orig.w / Math.max(orig.h, 1e-6), w = Math.max(10, Math.abs(x - ox)), h = w / aspect;
    it.x = x >= ox ? ox : ox - w; it.y = y >= oy ? oy : oy - h; it.w = w; it.h = h;
    if (it.kind === 'signature') it.width = Math.max(1, w / 110);
    return;
  }
  setBoxFrom(it, ox, oy, x, y, shift && (it.kind === 'rect' || it.kind === 'rrect' || it.kind === 'cloud' || it.kind === 'ellipse'));
}
function moveItem(it, orig, dx, dy) {
  if (it.prot && PROT_KINDS.has(it.kind)) {          // turned with its page: move along the turned directions
    const a = (-it.prot * Math.PI) / 180, c = Math.round(Math.cos(a)), sn = Math.round(Math.sin(a));
    [dx, dy] = [dx * c - dy * sn, dx * sn + dy * c];
  }
  if (LINE_KINDS.has(it.kind)) { it.x1 = orig.x1 + dx; it.y1 = orig.y1 + dy; it.x2 = orig.x2 + dx; it.y2 = orig.y2 + dy; }
  else if (it.kind === 'pen') it.points = orig.points.map(([px, py]) => [px + dx, py + dy]);
  else {
    it.x = orig.x + dx; it.y = orig.y + dy;
    if (it.kind === 'bubble' && orig.tx !== undefined) { it.tx = orig.tx + dx; it.ty = orig.ty + dy; }
  }
}

/* ============================== pointer interaction ============================== */
function pageAt(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY)?.closest?.('.page');
  return el ? S.pages[+el.dataset.index] : null;
}
function toPage(pg, e) {
  const r = pg.el.getBoundingClientRect();
  return [(e.clientX - r.left) / S.zoom, (e.clientY - r.top) / S.zoom];
}

viewer.addEventListener('pointerdown', (e) => {
  if (!S.pdf) return;
  if (e.target.closest('.editor, .editor-grip')) return;
  if (e.button === 1 || (e.button === 0 && S.tool === 'hand')) {
    e.preventDefault();
    S.drag = { type: 'pan', x: e.clientX, y: e.clientY, sl: viewer.scrollLeft, st: viewer.scrollTop };
    document.body.classList.add('panning');
    viewer.setPointerCapture(e.pointerId);
    return;
  }
  if (e.button !== 0) return;
  if (S.editor) { commitEditor(); if (S.tool === 'text' || S.tool === 'bubble') return; }
  const pg = pageAt(e.clientX, e.clientY);
  if (!pg) { if (S.tool === 'select') { S.selected.clear(); renderAllAnnots(); } return; }
  const [x, y] = toPage(pg, e);
  if (HIDE_SEL[S.tool]) {                    // the browser selects the words; pointerup covers them
    if (S.selected.size) { S.selected.clear(); renderAllAnnots(); }
    if (!pg.text?.querySelector('span')) {
      window.getSelection()?.removeAllRanges();
      status(`This page has no selectable text (it may be a scan). Use ${drawName(S.tool)} instead.`, 6000);
    } else if (!e.target.closest('.textLayer')) {
      window.getSelection()?.removeAllRanges();
      status(pg.text ? `Start the drag on a word. (Pictures of text, like scans, can't be selected: use ${drawName(S.tool)}.)`
                     : `This page has no selectable text (it may be a scan). Use ${drawName(S.tool)} instead.`, 6000);
    }
    return;
  }
  if (FORM.on && FORM.pick) {                  // picking the fields a sum or formula uses: a click adds one, nothing moves
    e.preventDefault();
    const it = hitItem(pg.index, x, y);
    if (it) calcPick(it);
    return;
  }
  if (FORM.on && FORM.miss) { e.preventDefault(); missClick(pg, x, y); return; }
  if (FORM.on && FORM.tabView) {               // choosing the tab order: a click numbers the field, nothing moves
    e.preventDefault();
    const it = hitItem(pg.index, x, y);
    if (it) tabClick(it);
    return;
  }
  if (S.tool === 'select') {
    const h = hitHandle(pg.index, x, y), it = h ? null : hitItem(pg.index, x, y);
    if (!h && !it) {                          // nothing of ours here: let the browser select the page's text
      if (e.target.closest('.qp-field')) return;  // a form field: type in it
      if (S.selected.size) { S.selected.clear(); renderAllAnnots(); }
      if (!e.target.closest('.textLayer')) { viewer.focus({ preventScroll: true }); window.getSelection()?.removeAllRanges(); }
      return;
    }
    e.preventDefault();                       // moving/resizing an item: no text selection
    window.getSelection()?.removeAllRanges();
  }
  viewer.setPointerCapture(e.pointerId);
  viewer.focus({ preventScroll: true });

  if (S.tool === 'select') {
    const h = hitHandle(pg.index, x, y);
    if (h) { S.drag = { type: 'resize', it: h.it, i: h.i, orig: { ...h.it }, before: JSON.stringify(S.items) }; return; }
    const it = hitItem(pg.index, x, y);
    if (e.shiftKey) { S.selected.has(it.id) ? S.selected.delete(it.id) : S.selected.add(it.id); }
    else if (!S.selected.has(it.id)) S.selected = new Set([it.id]);
    const sel = S.items.filter((i) => S.selected.has(i.id));
    S.drag = { type: 'move', x, y, pg, items: sel.map((i) => [i, { ...i }]), before: JSON.stringify(S.items), moved: false };
    if (it.kind === 'note' && !e.shiftKey && sel.length === 1) S.drag.clickEdit = it;     // a click (no drag) opens the note
    renderAllAnnots();
    return;
  }
  if (S.tool === 'field') {                    // preparing a form: click or drag adds a field; on a field, picks it
    e.preventDefault();
    const hit = hitItem(pg.index, x, y);
    if (hit) {
      S.selected = new Set([hit.id]);
      S.drag = { type: 'move', x, y, pg, items: [[hit, { ...hit }]], before: JSON.stringify(S.items), moved: false };
      renderAllAnnots();
      return;
    }
    const it = newFieldItem(FORM.type, pg, x, y);
    S.drag = { type: 'draw', it, x, y, pg, before: JSON.stringify(S.items) };
    S.items.push(it);
    return;
  }
  if (S.tool === 'edittext') {
    e.preventDefault();
    const hit = hitItem(pg.index, x, y);
    if (hit && hit.kind === 'text') {               // an edited line: drag to move it, click to type
      S.selected = new Set([hit.id]);
      S.drag = { type: 'move', x, y, pg, items: [[hit, { ...hit }]], before: JSON.stringify(S.items), moved: false, clickEdit: hit };
      renderAllAnnots();
    } else editPdfText(pg, x, y);
    return;
  }
  if (S.tool === 'text') {
    e.preventDefault();                       // keep the focus in the new text box
    const hit = hitItem(pg.index, x, y);
    if (hit && (hit.kind === 'text' || hit.kind === 'bubble')) openEditor(pg, hit);
    else openEditor(pg, null, x, y - S.fontSize * 0.6);
    return;
  }
  if (S.tool === 'signature') {
    let sig = currentSig();
    if (!sig) { newSignature(); return; }
    pg.ghost = '';
    S.drag = { type: 'sig', pg, x, y, sig, cx: x, cy: y };
    return;
  }
  if (S.tool === 'note') {
    e.preventDefault();
    const hit = hitItem(pg.index, x, y);
    if (hit && hit.kind === 'note') {                 // drag to move it, click to open it
      S.selected = new Set([hit.id]);
      S.drag = { type: 'move', x, y, pg, items: [[hit, { ...hit }]], before: JSON.stringify(S.items), moved: false, clickEdit: hit };
      renderAllAnnots();
    } else placeNote(pg, x, y);
    return;
  }
  if (STAMP_KINDS.has(S.tool)) {
    pg.ghost = '';
    S.drag = { type: 'stamp', pg, x, y, cx: x, cy: y, kind: S.tool };
    return;
  }
  if (S.tool === 'bubble') {
    const hit = hitItem(pg.index, x, y);
    if (hit && hit.kind === 'bubble') { e.preventDefault(); openEditor(pg, hit); return; }
  }
  if (DRAW_TOOLS.has(S.tool)) {
    const hlp = S.tool === 'hlpen';
    const base = { id: S.nextId++, page: pg.index, kind: hlp ? 'pen' : S.tool, color: S.colors[S.tool], width: hlp ? S.hlWidth : S.width, ...(hlp ? { hl: true } : {}), ...(S.dash && LINE_STYLE_KINDS.has(S.tool) ? { dash: S.dash } : {}),
                   ...(S.tool === 'rect' && S.radius > 0 ? { radius: S.radius } : {}) };
    const it = base.kind === 'pen' ? { ...base, points: [[x, y]] }
      : S.tool === 'bubble' ? { ...base, x, y, w: 0, h: 0, text: '', size: S.fontSize, width: Math.max(1, Math.min(S.width, 4)) }
      : BOX_KINDS.has(S.tool) ? { ...base, x, y, w: 0, h: 0 } : { ...base, x1: x, y1: y, x2: x, y2: y };
    if (hlp) delete it.dash;
    S.drag = { type: 'draw', it, x, y, pg, before: JSON.stringify(S.items) };
    S.items.push(it);
  }
});

viewer.addEventListener('pointermove', (e) => {
  S.mouse = { x: e.clientX, y: e.clientY };
  const d = S.drag;
  if (!d) { hover(e); return; }
  if (d.type === 'pan') { viewer.scrollLeft = d.sl - (e.clientX - d.x); viewer.scrollTop = d.st - (e.clientY - d.y); return; }
  const pg = d.pg || S.pages[d.it?.page];
  if (!pg) return;
  const [x, y] = toPage(pg, e);
  if (d.type === 'draw' && d.it.kind === 'pen') {
    const pts = d.it.points, last = pts[pts.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) >= 1 / S.zoom) { pts.push([x, y]); renderAnnots(pg.index); }
  } else if (d.type === 'stamp') {
    d.cx = x; d.cy = y;
    const a = stampKindAspect(d.kind), s = Math.max(Math.abs(x - d.x) / a, Math.abs(y - d.y)), w = s * a;
    pg.preview = s > 4 / S.zoom ? `<rect x="${x < d.x ? d.x - w : d.x}" y="${y < d.y ? d.y - s : d.y}" width="${w}" height="${s}" fill="none" stroke="#1e88e5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : '';
    renderAnnots(pg.index);
  } else if (d.type === 'draw') {
    if (d.it.kind === 'field') setBoxFrom(d.it, d.x, d.y, x, y, e.shiftKey || d.it.ftype === 'check' || d.it.ftype === 'radio');
    else if (BOX_KINDS.has(d.it.kind) || d.it.kind === 'bubble') setBoxFrom(d.it, d.x, d.y, x, y, e.shiftKey && (d.it.kind === 'rect' || d.it.kind === 'rrect' || d.it.kind === 'cloud' || d.it.kind === 'ellipse'));
    else setLineTo(d.it, d.x, d.y, x, y, e.shiftKey);
    renderAnnots(pg.index);
  } else if (d.type === 'move') {
    if (d.clickEdit && !d.moved && Math.hypot(x - d.x, y - d.y) < 3 / S.zoom) return;     // still a click
    d.moved = true;
    for (const [it, o] of d.items) moveItem(it, o, x - d.x, y - d.y);
    printGuide(pg, d.items.map((m) => m[0]));
    renderAnnots(pg.index);
  } else if (d.type === 'resize') {
    dragHandle(d.it, d.i, x, y, e.shiftKey, d.orig);
    printGuide(pg, [d.it]);
    renderAnnots(d.it.page);
  } else if (d.type === 'sig') {
    d.cx = x; d.cy = y;
    const w = Math.abs(x - d.x), h = Math.abs(y - d.y);
    pg.preview = w > 3 / S.zoom ? `<rect x="${Math.min(x, d.x)}" y="${Math.min(y, d.y)}" width="${w}" height="${h}" fill="none" stroke="#1e88e5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : '';
    renderAnnots(pg.index);
  }
});

viewer.addEventListener('pointerup', (e) => {
  const d = S.drag;
  S.drag = null;
  guideOff();
  document.body.classList.remove('panning');
  if (!d) return;
  if (d.type === 'draw' && d.it.kind === 'pen') {
    const it = d.it;
    it.points = simplify(it.points, 0.3);
    pushBefore(d.before);
    changed();
  } else if (d.type === 'draw' && d.it.kind === 'bubble') {
    const it = d.it;
    if (it.w < 30 / S.zoom || it.h < 16 / S.zoom) { it.w = Math.max(it.w, 150); it.h = Math.max(it.h, 2 * bubblePad(it) + it.size * LINE_H * 2); }
    it.tx = it.x + Math.min(30, it.w * 0.25); it.ty = it.y + it.h + Math.max(22, it.h * 0.5);
    pushBefore(d.before);
    setTool('select');
    S.selected = new Set([it.id]);
    changed();
    openEditor(d.pg, it, undefined, undefined, true);
    status('Type your note. Then drag the round handle at the tail tip to point it.', 8000);
  } else if (d.type === 'stamp') {
    const pg = d.pg;
    pg.preview = '';
    const a = stampKindAspect(d.kind);
    let s = Math.max(Math.abs(d.cx - d.x) / a, Math.abs(d.cy - d.y)), x, y;
    if (s < 6 / S.zoom) { s = stampSizeFor(d.kind); x = d.x - s * a / 2; y = d.y - s / 2; }
    else { x = d.cx < d.x ? d.x - s * a : d.x; y = d.cy < d.y ? d.y - s : d.y; }
    snapshot();
    const it = { id: S.nextId++, page: pg.index, kind: d.kind, x, y, w: s * a, h: s, color: S.colors[d.kind], width: 2 };
    if (d.kind === 'marker') it.n = nextMarkerNumber();
    if (d.kind === 'stamp') { Object.assign(it, stampFromDesign(curStamp(), true, pg.index)); stampTilt = Math.random() * 2 - 1; }
    S.items.push(it);
    if (d.kind === 'stamp' && it.num !== undefined) takeNumbers(it.design, 1, [it.id], it.num);
    changed();
    if (d.kind === 'stamp' && (S.pages.length > 1 || stampAsks(it).length)) { S.drag = null; stampDialog(it, true); }
    updateGhost(pg, e);
  } else if (d.type === 'draw' && d.it.kind === 'field') {
    pushBefore(d.before);
    finishNewField(d.it);
  } else if (d.type === 'draw') {
    const it = d.it, tiny = 4 / S.zoom;
    const small = BOX_KINDS.has(it.kind) ? (it.w < tiny || it.h < tiny) : Math.hypot(it.x2 - it.x1, it.y2 - it.y1) < tiny;
    if (small) { S.items.pop(); renderAnnots(d.pg.index); return; }
    pushBefore(d.before);
    changed();
  } else if (d.type === 'move' && d.moved) {
    pushBefore(d.before); changed();
  } else if (d.type === 'move' && d.clickEdit) {
    if (d.clickEdit.kind === 'note') openNote(d.clickEdit); else openEditor(d.pg, d.clickEdit);
  } else if (d.type === 'resize') {
    pushBefore(d.before); changed();
  } else if (d.type === 'sig') {
    const pg = d.pg, sig = d.sig;
    pg.preview = '';
    let w = Math.abs(d.cx - d.x), h = Math.abs(d.cy - d.y), x, y;
    if (w < 12 / S.zoom) {                         // plain click: its own size, its line where you click
      [w, h] = defaultSigSize(sig.aspect, sig); x = d.x - w / 2; y = d.y - h * sigAt(sig);
    } else {                                      // fit inside the dragged box
      const bw = w, bh = Math.max(h, 1); w = Math.min(bw, bh * sig.aspect); h = w / sig.aspect;
      x = Math.min(d.x, d.cx); y = Math.min(d.y, d.cy);
    }
    snapshot();
    const it = { id: S.nextId++, page: pg.index, kind: 'signature', x, y, w, h,
                 color: S.colors.signature, width: Math.max(1, w / 110) };
    if (sig.img) { S.images[sig.imgKey] = sig.img; it.img = sig.imgKey; } else it.strokes = sig.strokes;
    S.items.push(it); sigUsed(sig.id);
    setTool('select');
    S.selected = new Set([it.id]);
    changed();
    status('Signature placed. Drag to move it, drag a corner to resize it, Del removes it.', 5000);
  }
});
function pushBefore(before) {
  S.undo.push(before);
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
}

viewer.addEventListener('dblclick', (e) => {
  if (!S.pdf || (S.tool !== 'select' && S.tool !== 'text')) return;
  const pg = pageAt(e.clientX, e.clientY);
  if (!pg) return;
  const [x, y] = toPage(pg, e);
  const it = hitItem(pg.index, x, y);
  if (it) editItem(it);
});
const EDITABLE = new Set(['text', 'bubble', 'marker', 'stamp']);
async function editItem(it) {
  if (it.kind === 'field') { $('#form-panel [data-p=name]')?.select(); return; }
  const pg = S.pages[it.page];
  if (it.kind === 'text' || it.kind === 'bubble') openEditor(pg, it);
  else if (it.kind === 'marker') {
    const v = await askText('Number for this marker', it.n);
    const n = parseInt(v, 10);
    if (v !== null && n >= 0 && n !== it.n) { snapshot(); it.n = n; changed(); }
  } else if (it.kind === 'stamp') stampDialog(it, false);
  else if (it.kind === 'note') openNote(it);
}

/* ---- right-click menu on anything you've added ---- */
// anywhere inside the outline of something already selected counts, also the empty middle of a box
function inSelected(pi, x, y) {
  const t = 6 / S.zoom;
  return S.items.find((it) => { if (it.page !== pi || !S.selected.has(it.id)) return false; const b = outerBox(it); return x >= b.x - t && x <= b.x + b.w + t && y >= b.y - t && y <= b.y + b.h + t; });
}
// the box around an item as it looks on the page, turned or not
function outerBox(it) {
  const b = bbox(it);
  if (!(it.rot && ROT_KINDS.has(it.kind))) return b;
  const c = [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]].map(([x, y]) => rotPt(it, x, y));
  const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
viewer.addEventListener('contextmenu', (e) => {
  if (!S.pdf) return;
  const pg = pageAt(e.clientX, e.clientY);
  if (!pg) return;
  const [x, y] = toPage(pg, e), it = hitItem(pg.index, x, y) || inSelected(pg.index, x, y);
  const sel = window.getSelection();
  if (!it && sel && !sel.isCollapsed && e.target.closest('.textLayer')) {     // selected words: copy, or hide them
    e.preventDefault();
    const m = $('#ctx-menu');
    m.innerHTML = '<button data-a="copy">Copy<span class="k">Ctrl+C</span></button><div class="sep"></div>' +
      '<button data-a="hl">Highlight selected text</button><button data-a="hidew">Whiteout selected text</button><button data-a="hider">Redact selected text</button>';
    m.classList.add('open');
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(e.clientX, window.innerWidth - r.width - 6) + 'px';
    m.style.top = Math.min(e.clientY, window.innerHeight - r.height - 6) + 'px';
    ctxItem = 'selection';
    return;
  }
  if (!it) return;                                   // the page itself: the browser's menu (copy text etc.)
  e.preventDefault();
  itemMenu(it, e.clientX, e.clientY);
});
function itemMenu(it, cx, cy) {
  if (S.editor) commitEditor();
  if (S.tool !== 'select') setTool('select');         // so the resize / turn handles show
  if (!S.selected.has(it.id)) S.selected = new Set([it.id]);
  renderAllAnnots();
  const one = S.selected.size === 1, rot = one && ROT_KINDS.has(it.kind);
  const editLabel = { text: 'Edit text', bubble: 'Edit text', marker: 'Change number…', stamp: 'Wording, size and pages…' }[it.kind];
  const m = $('#ctx-menu');
  m.innerHTML = (one && editLabel ? `<button data-a="edit">${editLabel}</button>` : '') +
    (one && it.kind === 'stamp' && it.design && S.stamps.some((d) => d.id === it.design) ? '<button data-a="design">Change this stamp design…</button>' : '') +
    (rot ? '<div class="sep"></div><button data-a="rl">↺ Turn 5° left</button><button data-a="rr">↻ Turn 5° right</button>' +
           (it.rot ? '<button data-a="r0">Straighten</button>' : '') : '') +
    '<div class="sep"></div><button data-a="dup">Duplicate<span class="k">Ctrl+D</span></button><button data-a="front">Bring to front</button><button data-a="back">Send to back</button>' +
    `<div class="sep"></div><button data-a="del" class="danger">${one && it.cover && !isBack(it) ? 'Put the original text back' : 'Delete'}<span class="k">Del</span></button>`;
  m.classList.add('open');
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(cx, window.innerWidth - r.width - 6) + 'px';
  m.style.top = Math.min(cy, window.innerHeight - r.height - 6) + 'px';
  ctxItem = it;
}
let ctxItem = null;
const closeCtx = () => { if ($('#ctx-menu').classList.contains('open')) ctxClosed = performance.now(); $('#ctx-menu').classList.remove('open'); };
let ctxClosed = 0;
/* ---- the ⋯ button beside an item: the same menu without right-clicking. It shows by the item under the mouse, else by
   the selected one, and by the blue grip while typing ---- */
const DOTS = { el: document.createElement('button'), it: null, over: null, timer: 0, raf: 0, last: 0 };
DOTS.el.className = 'item-dots'; DOTS.el.type = 'button'; DOTS.el.title = 'Options (or right-click)'; DOTS.el.setAttribute('aria-label', 'Options');
DOTS.el.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.6"/><circle cx="8" cy="8" r="1.6"/><circle cx="13" cy="8" r="1.6"/></svg>';
const dotsSoon = () => { cancelAnimationFrame(DOTS.raf); DOTS.raf = requestAnimationFrame(placeDots); };
function placeDots() {
  const el = DOTS.el, z = S.zoom, ed = S.editor;
  let it = null, left, top;
  if (S.pdf && !FORM.on && !(S.drag && S.drag.type !== 'pan')) {
    if (ed) {
      const typed = ed.rich ? ed.ta.textContent : ed.ta.value;
      if (ed.item.kind === 'text' && (S.items.includes(ed.item) || (typed.trim() && typed !== ed.item.orig))) { it = ed.item; left = it.x * z - 22; top = it.y * z - 1 + Math.max(0, (ed.ta.offsetHeight - 20) / 2) + 23; }
    } else if (['select', 'edittext', 'text'].includes(S.tool)) {
      it = S.items.includes(DOTS.over) ? DOTS.over : S.items.findLast((i) => S.selected.has(i.id));
      if (it && (it.kind === 'note' || isField(it) || !S.pages[it.page])) it = null;
      if (it) {
        const b = outerBox(it), W = S.pages[it.page].w * z;
        left = (b.x + b.w) * z + 10; top = b.y * z - 3;
        if (left + 22 > W) { left = b.x * z - 32; if (left < 2) { left = W - 24; top = b.y * z - 32; if (top < 2) top = (b.y + b.h) * z + 10; } }   // no room beside it
      }
    }
  }
  DOTS.it = it;
  if (!it) { el.remove(); return; }
  const host = S.pages[it.page].el;
  if (el.parentNode !== host) host.appendChild(el);
  el.style.left = left + 'px'; el.style.top = Math.max(2, top) + 'px';
}
viewer.addEventListener('pointermove', (e) => {
  if (S.drag || S.editor || !S.pdf || e.timeStamp - DOTS.last < 40 || DOTS.el.contains(e.target)) { if (DOTS.el.contains(e.target)) clearTimeout(DOTS.timer); return; }
  DOTS.last = e.timeStamp;
  let hit = null;
  if (['select', 'edittext', 'text'].includes(S.tool)) { const pg = pageAt(e.clientX, e.clientY); if (pg) hit = hitItem(pg.index, ...toPage(pg, e)); }
  if (hit) { clearTimeout(DOTS.timer); DOTS.timer = 0; if (hit !== DOTS.over) { DOTS.over = hit; dotsSoon(); } }
  else if (DOTS.over && !DOTS.timer) DOTS.timer = setTimeout(() => { DOTS.timer = 0; DOTS.over = null; dotsSoon(); }, 600);   // time to reach the button
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) viewer.addEventListener(t, dotsSoon);
DOTS.el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); clearTimeout(DOTS.timer); DOTS.timer = 0; });      // keeps a text box open until the click
DOTS.el.addEventListener('dblclick', (e) => e.stopPropagation());
DOTS.el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); DOTS.el.click(); });
DOTS.el.addEventListener('click', (e) => {
  e.stopPropagation();
  const it = DOTS.it, r = DOTS.el.getBoundingClientRect();
  if (!it || performance.now() - ctxClosed < 400) return;       // a second click closes the menu
  if (S.editor) commitEditor();
  if (S.items.includes(it)) itemMenu(it, r.left, r.bottom + 4);
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ctx-menu')) closeCtx(); }, true);
window.addEventListener('blur', closeCtx);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCtx(); }, true);
$('#ctx-menu').onclick = (e) => {
  const a = e.target.closest('[data-a]')?.dataset.a, it = ctxItem;
  if (!a || !it) return;
  closeCtx();
  if (it === 'selection') {
    if (a === 'copy') { navigator.clipboard?.writeText(window.getSelection().toString()).catch(() => document.execCommand('copy')); status('Copied.', 2000); }
    else coverSelection(a === 'hl' ? 'highlight' : a === 'hidew' ? 'whiteout' : 'redact');
    return;
  }
  const sel = S.items.filter((i) => S.selected.has(i.id));
  if (a === 'edit') editItem(it);
  else if (a === 'design') openStampCreator(S.stamps.find((d) => d.id === it.design));
  else if (a === 'rl' || a === 'rr' || a === 'r0') {
    snapshot(); it.rot = a === 'r0' ? 0 : +(((it.rot || 0) + (a === 'rl' ? -5 : 5) + 540) % 360 - 180).toFixed(1); changed();
  } else if (a === 'dup') duplicateSelected();
  else if (a === 'front' || a === 'back') {
    snapshot();
    const rest = S.items.filter((i) => !S.selected.has(i.id));
    S.items = a === 'front' ? [...rest, ...sel] : [...sel, ...rest];
    changed();
  } else if (a === 'del') deleteSelected();
};
function duplicateSelected() {
  const sel = S.items.filter((i) => S.selected.has(i.id));
  if (!sel.length) return;
  snapshot();
  const off = 12, copies = sel.map((i) => { const c = JSON.parse(JSON.stringify(i)); c.id = S.nextId++; delete c.group; moveItem(c, i, off, off); return c; });
  S.items.push(...copies);
  S.selected = new Set(copies.map((c) => c.id));
  changed();
}

let lastGhostPage = null;
function hover(e) {
  if (!S.pdf) return;
  const pg = pageAt(e.clientX, e.clientY);
  if (S.tool === 'edittext') { editHover(pg, e); return; }
  if (S.tool === 'select') {
    let cur = '';
    if (pg) {
      const [x, y] = toPage(pg, e);
      if (hitHandle(pg.index, x, y)) cur = 'nwse-resize';
      else if (hitItem(pg.index, x, y)) cur = 'move';
    }
    viewer.style.cursor = cur;
    if (!S.drag) document.body.classList.toggle('over-item', !!cur);    // the text I-beam only where there's no item
  } else viewer.style.cursor = '';
  if (S.tool === 'signature' || STAMP_KINDS.has(S.tool)) updateGhost(pg, e);
}
function updateGhost(pg, e) {
  if (GUIDE.pg !== pg) guideOff();
  if (lastGhostPage && lastGhostPage !== pg) { lastGhostPage.ghost = ''; renderAnnots(lastGhostPage.index); }
  lastGhostPage = pg;
  if (pg && STAMP_KINDS.has(S.tool)) {
    const [x, y] = toPage(pg, e), s = stampSizeFor(S.tool), w = s * stampKindAspect(S.tool);
    const tmp = { kind: S.tool, x: x - w / 2, y: y - s / 2, w, h: s, color: S.colors[S.tool], n: nextMarkerNumber() };
    if (S.tool === 'stamp') Object.assign(tmp, stampFromDesign(curStamp(), true, pg.index));
    pg.ghost = `<g opacity="0.45">${itemSvg(tmp, S.zoom)}</g>`;
    printGuide(pg, [tmp]);
    renderAnnots(pg.index);
    return;
  }
  const sig = currentSig();
  if (!pg || !sig || S.tool !== 'signature') return;
  const [x, y] = toPage(pg, e);
  const [w, h] = defaultSigSize(sig.aspect, sig);
  pg.ghost = sig.img
    ? `<image href="${imgHref(sig.imgKey)}" x="${x - w / 2}" y="${y - h * sigAt(sig)}" width="${w}" height="${h}" opacity="0.5" preserveAspectRatio="none"/>`
    : `<path d="${sigPath(sig.strokes, x - w / 2, y - h * sigAt(sig), w, h)}" fill="none" stroke="${S.colors.signature}" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  printGuide(pg, [{ kind: 'signature', x: x - w / 2, y: y - h * sigAt(sig), w, h }]);
  renderAnnots(pg.index);
}
function clearGhost() {
  guideOff();
  S.pages.forEach((pg) => { if (pg.ghost) { pg.ghost = ''; renderAnnots(pg.index); } });
  lastGhostPage = null;
}
viewer.addEventListener('pointerleave', () => { if (!S.drag) clearGhost(); });

viewer.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey) || !S.pdf) return;
  e.preventDefault();
  setZoom(S.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), { x: e.clientX, y: e.clientY });
}, { passive: false });
viewer.addEventListener('scroll', () => { scheduleRender(40); updatePageLabel(); }, { passive: true });
window.addEventListener('resize', () => scheduleRender(80));

/* ============================== text editor ============================== */
function newTextStyle() {                       // style for a new text box, from the style bar
  const t = S.textStyle, out = {};
  if (t.fam !== 'std:Helvetica' || t.bold || t.italic) {
    const std = t.fam.startsWith('std:') ? t.fam.slice(4) : null;
    const c = S.textFontCache;                       // a computer font, worked out when it was picked
    out.font = std ? { fam: t.fam, name: std, std, bold: t.bold, italic: t.italic, css: STD_CSS[std], exact: true }
      : c && c.fam === t.fam && c.bold === t.bold && c.italic === t.italic ? { ...c }
      : { fam: t.fam, name: t.fam.slice(6), std: guessStd(t.fam), bold: t.bold, italic: t.italic, css: `"${t.fam.slice(6)}"` };
  }
  if (t.underline) out.underline = true;
  if (t.strike) out.strike = true;
  return out;
}
// A text box is typed in a rich box (contenteditable), so a few words can be bold, italic or underlined:
// Ctrl+B with words selected changes those words; with none selected, the next words typed.
const FMT_CMD = { bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough' };
const FMT_FLAG = { bold: 'b', italic: 'i', underline: 'u', strike: 's' };
function richFill(el, it) {
  el.textContent = '';
  for (const r of textRuns(it)) {
    if (!r.t) continue;                          // an empty box stays empty: the caret then has one place to be
    const sp = document.createElement('span');
    sp.textContent = r.t;
    sp.style.fontWeight = r.b ? 'bold' : 'normal'; sp.style.fontStyle = r.i ? 'italic' : 'normal';
    sp.style.textDecoration = [r.u && 'underline', r.s && 'line-through'].filter(Boolean).join(' ') || 'none';
    el.appendChild(sp);
  }
}
function richRead(el) {                        // the words and their styles, as the page shows them
  const runs = [];
  const style = (node) => {
    const e = node.parentElement, cs = getComputedStyle(e);
    let u = false, s = false;
    for (let a = e; a && a !== el.parentElement; a = a.parentElement) {
      const d = getComputedStyle(a).textDecorationLine;
      if (/underline/.test(d)) u = true;
      if (/line-through/.test(d)) s = true;
      if (a === el) break;
    }
    return { b: (parseInt(cs.fontWeight, 10) || 400) >= 600, i: /italic|oblique/.test(cs.fontStyle), u, s };
  };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.data) runs.push({ t: c.data.replace(/\u00a0/g, ' ').replace(/\r/g, ''), ...style(c) }); }
      else if (c.nodeName === 'BR') { if (c !== el.lastChild || c.previousSibling) runs.push({ t: '\n', ...style(c.previousSibling?.nodeType === 3 ? c.previousSibling : c) }); }
      else if (c.nodeType === 1) {
        if (/^(DIV|P)$/.test(c.nodeName) && runs.length) runs.push({ t: '\n', ...style(c.firstChild || c) });
        walk(c);
      }
    }
  };
  walk(el);
  let text = runs.map((r) => r.t).join('');
  const keep = text.replace(/\s+$/, '').length;           // no blank lines or spaces at the end
  let n = 0;
  const out = [];
  for (const r of runs) { if (n >= keep) break; out.push({ ...r, t: r.t.slice(0, keep - n) }); n += r.t.length; }
  return { text: text.slice(0, keep), runs: out };
}
function richButtons() {                       // B I U S show the style where the caret is
  const ed = S.editor;
  if (!ed?.rich || document.activeElement !== ed.ta) return;
  for (const k of Object.keys(FMT_CMD)) $('#f-' + k).classList.toggle('on', document.queryCommandState(FMT_CMD[k]));
}
document.addEventListener('selectionchange', () => {
  const ed = S.editor;
  if (!ed?.rich) return;
  const sel = getSelection();
  if (sel.rangeCount && ed.ta.contains(sel.anchorNode)) ed.range = sel.getRangeAt(0).cloneRange();
  richButtons();
});
function openEditor(pg, item, x, y, noSnapshot = false) {
  if (S.editor) commitEditor();
  const it = item || { id: S.nextId++, page: pg.index, kind: 'text', x, y, text: '', color: S.colors.text, size: S.fontSize, ...newTextStyle() };
  const rich = it.kind === 'text';
  const ta = document.createElement(rich ? 'div' : 'textarea');
  ta.className = 'editor' + (rich ? ' rich' : '') + (it.kind === 'bubble' ? ' in-bubble' : '');
  ta.spellcheck = true;
  if (rich) { ta.contentEditable = 'true'; ta.setAttribute('role', 'textbox'); ta.setAttribute('aria-multiline', 'true'); richFill(ta, it); }
  else ta.value = it.text;
  S.editor = { ta, item: it, isNew: !item, pg, noSnapshot, rich };
  if (it.kind === 'text') {                         // grip to drag the box while typing (even when it's still empty)
    const g = document.createElement('div');
    g.className = 'editor-grip'; g.title = 'Drag to move this text';
    g.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M8 1l2.2 2.2H8.8V7h3.9V5.8L15 8l-2.3 2.2V9H8.8v3.8h1.4L8 15l-2.2-2.2h1.4V9H3.3v1.2L1 8l2.3-2.2V7h3.9V3.2H5.8z" fill="currentColor"/></svg>';
    S.editor.grip = g; pg.el.appendChild(g);
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();           // keep typing in the box
      g.setPointerCapture(e.pointerId);
      const ed = S.editor, start = { cx: e.clientX, cy: e.clientY, x: it.x, y: it.y };
      if (S.items.includes(it) && !ed.moveSnap) { snapshot(); ed.moveSnap = true; }
      const move = (ev) => {
        it.x = start.x + (ev.clientX - start.cx) / S.zoom; it.y = start.y + (ev.clientY - start.cy) / S.zoom;
        ed.styled = true; styleEditor(); renderAnnots(pg.index);
      };
      const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); ta.focus({ preventScroll: true }); };
      g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
  }
  pg.el.appendChild(ta);
  styleEditor();
  ta.focus({ preventScroll: true });
  renderAnnots(pg.index);
  ta.addEventListener('input', () => { styleEditor(); scheduleDraft(); });
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); commitEditor(); viewer.focus(); return; }
    if (rich && e.key === 'Enter' && !e.altKey) { e.preventDefault(); document.execCommand('insertText', false, '\n'); return; }
    fmtKey(e);
  });
  if (rich) {
    ta.addEventListener('paste', (e) => {              // words only: no colours, fonts or pictures from elsewhere
      e.preventDefault(); e.stopPropagation();
      const t = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
      if (t) document.execCommand('insertText', false, t);
    });
    ta.addEventListener('drop', (e) => e.preventDefault());
    ta.addEventListener('focus', () => {               // back from the colour box or a button: the caret where it was
      const r = S.editor?.ta === ta && S.editor.range;
      if (r && ta.contains(r.startContainer)) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      if (S.editor?.ta === ta && !ta.textContent) {      // still empty: keep the box's underline / strikethrough for the first words
        if (it.underline && !document.queryCommandState('underline')) document.execCommand('underline');
        if (it.strike && !document.queryCommandState('strikeThrough')) document.execCommand('strikeThrough');
      }
    });
  }
  // picking a colour from the colour box keeps the text box open, so the colour goes on these words
  ta.addEventListener('blur', () => setTimeout(() => { if (S.editor && S.editor.ta === ta && document.activeElement !== ta && document.activeElement !== $('#cur-color')) commitEditor(); }, 0));
  if (it.kind === 'text') { $('#cur-color').value = it.color; markSwatch(it.color); }
  const toEnd = () => {
    const sel = getSelection(); sel.selectAllChildren(ta); sel.collapseToEnd();
    S.editor.range = sel.getRangeAt(0).cloneRange();
    if (!it.text) {                                    // an empty box: the first words take the box's style
      if (it.underline) document.execCommand('underline');
      if (it.strike) document.execCommand('strikeThrough');
    }
    richButtons();
  };
  if (rich) toEnd();
  // the click that opened the box can take the focus back: return it, without moving a caret that's already in use
  setTimeout(() => {
    if (S.editor?.ta !== ta) return;
    if (!rich) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return; }
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
  }, 0);
  updateStyleBar();
}
function styleEditor() {
  const { ta, item } = S.editor, z = S.zoom;
  if (item.kind === 'bubble') {
    const pad = bubblePad(item), need = bubbleTextHeight({ ...item, text: ta.value || ' ' });
    Object.assign(ta.style, { left: (item.x + pad) * z + 'px', top: (item.y + pad) * z + 'px', fontSize: item.size * z + 'px', color: '#000',
                              width: (item.w - 2 * pad) * z + 'px', height: (Math.max(item.h, need) - 2 * pad) * z + 'px' });
    if (need > item.h + 0.5) { item.h = need; renderAnnots(item.page); }      // the bubble grows as you type
    return;
  }
  Object.assign(ta.style, { fontFamily: item.font ? item.font.css : '', fontWeight: item.font?.bold ? 'bold' : 'normal', fontStyle: item.font?.italic ? 'italic' : 'normal',
                            background: item.cover ? item.cover.c : '' });
  Object.assign(ta.style, { left: item.x * z - 1 + 'px', top: item.y * z - 1 + 'px', fontSize: item.size * z + 'px', color: item.color,
                            minWidth: Math.max(30, item.size * z) + 'px', minHeight: item.size * LINE_H * z + 'px', paddingRight: item.size * z + 'px' });
  const h = ta.offsetHeight;
  dotsSoon();
  if (S.editor.grip) Object.assign(S.editor.grip.style, { left: item.x * z - 22 + 'px', top: item.y * z - 1 + Math.max(0, (h - 20) / 2) + 'px' });
}
function commitEditor() {
  const ed = S.editor;
  if (!ed) return;
  S.editor = null;
  setTimeout(() => { updateStyleBar(); scheduleDraft(); }, 0);      // (words taken out again leave no recovery copy)
  const read = ed.rich ? richRead(ed.ta) : null;
  const text = read ? read.text : ed.ta.value.replace(/\s+$/, '');
  ed.ta.remove(); ed.grip?.remove();
  const exists = S.items.includes(ed.item);
  if (ed.item.kind === 'bubble') {                    // a bubble stays even when empty
    if (text !== ed.item.text) {
      if (!ed.noSnapshot) snapshot();
      ed.item.text = text;
      ed.item.h = Math.max(ed.item.h, bubbleTextHeight(ed.item));
      changed();
    } else renderAnnots(ed.pg.index);
    return;
  }
  if (!exists && ed.item.orig !== undefined && text === ed.item.orig && !ed.styled) { renderAnnots(ed.pg.index); return; }   // looked, didn't change
  if (!text && !ed.item.cover) {
    if (exists) { snapshot(); S.items = S.items.filter((i) => i !== ed.item); changed(); }
    else renderAnnots(ed.pg.index);
    return;
  }
  if (exists && text === ed.item.text && !ed.styled) { renderAnnots(ed.pg.index); return; }
  snapshot();
  if (read) setRuns(ed.item, read.runs); else ed.item.text = text;
  if (!exists) S.items.push(ed.item);
  changed();
}

/* ============================== Edit text: change the PDF's own words ============================== */
// Click a line of the page's text: it is covered (matching the background) and becomes an editable text item
// at the same place and size, in the same font when possible: the PDF's standard fonts exactly, otherwise the
// same font from this computer (Edge asks once to allow fonts), otherwise the closest look-alike.
// PDF's three built-in fonts are named Helvetica, Times and Courier. A Mac shows them as such; Windows (and others)
// show them with Arial, Times New Roman and Courier New, which have the same letter widths. Name them as seen here.
const IS_MAC = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || '');
const STD_LABEL = IS_MAC ? { Helvetica: 'Helvetica', Times: 'Times', Courier: 'Courier' }
                         : { Helvetica: 'Arial', Times: 'Times New Roman', Courier: 'Courier New' };
const STD_CSS = { Helvetica: FONT_CSS, Times: "'Times New Roman', Times, 'Liberation Serif', serif", Courier: "'Courier New', Courier, 'Liberation Mono', monospace" };
const STD_FACES = { Helvetica: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
                    Times: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
                    Courier: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'] };
const stdFace = (f) => STD_FACES[f.std || 'Helvetica'][(f.bold ? 1 : 0) + (f.italic ? 2 : 0)];
for (const o of document.querySelectorAll('#sn-font option, #wm-font option, #hf-font option')) {   // the other font boxes
  const k = { sans: 'Helvetica', serif: 'Times', mono: 'Courier' }[o.value];
  if (k) o.textContent = o.textContent.includes('(') ? o.textContent.replace(/\(.*\)/, `(${STD_LABEL[k]})`) : STD_LABEL[k];
}
document.querySelectorAll('.std-names').forEach((e) => (e.textContent = Object.values(STD_LABEL).join(', ')));
let spaceCtx = null;
function spaceWidth(p) {                         // how wide one space is in this text's font (a close stand-in)
  spaceCtx ||= document.createElement('canvas').getContext('2d');
  const fam = /mono|courier/i.test(p.family + p.fontName) ? 'Courier New, monospace' : /serif/i.test(p.family) && !/sans/i.test(p.family) ? 'Times New Roman, serif' : 'Arial, Helvetica, sans-serif';
  spaceCtx.font = `100px ${fam}`;
  return (spaceCtx.measureText(' ').width / 100) * p.size || p.size * 0.278;
}
function pageRuns(pg) {
  return (pg.runsP ||= (async () => {
    const tc = await pg.proxy.getTextContent(), U = S.pdfjs.Util, parts = [];
    for (const t of tc.items) {
      if (!t.str || !t.str.trim()) continue;
      const m = U.transform(pg.transform, t.transform);
      if (Math.abs(m[1]) > 1e-3 || Math.abs(m[2]) > 1e-3 || m[0] <= 0) continue;     // upright text only
      const size = Math.abs(m[3]), st = tc.styles[t.fontName] || {};
      if (size < 1) continue;
      parts.push({ str: t.str, x: m[4], base: m[5], size, w: t.width, fontName: t.fontName,
                   asc: st.ascent > 0 ? st.ascent : 0.8, desc: st.descent < 0 ? -st.descent : 0.2, family: st.fontFamily });
    }
    parts.sort((a, b) => a.base - b.base || a.x - b.x);
    const lines = [];
    for (const p of parts) {
      const ln = lines.find((l) => Math.abs(l.base - p.base) < 0.3 * Math.min(l.size, p.size));
      if (ln) { ln.parts.push(p); ln.size = Math.max(ln.size, p.size); } else lines.push({ base: p.base, size: p.size, parts: [p] });
    }
    const runs = [];
    for (const ln of lines) {
      ln.parts.sort((a, b) => a.x - b.x);
      let run = null;
      for (const p of ln.parts) {
        const end = run && run.x + run.w, gap = run ? p.x - end : 0;
        if (run && gap < p.size * 1.2 && gap > -p.size && Math.max(p.size, run.size) / Math.min(p.size, run.size) < 1.3 &&
            p.fontName === run.parts[run.parts.length - 1].fontName) {          // a change of font (e.g. a bold label) starts a new piece
          // a gap is one or more spaces (PDFs keep several spaces as one wide gap): as many as fit, at least one
          if (gap > 0.18 * p.size && !/\s$/.test(run.text) && !/^\s/.test(p.str)) run.text += ' '.repeat(Math.max(1, Math.round(gap / spaceWidth(p))));
          run.text += p.str; run.w = Math.max(run.w, p.x + p.w - run.x); run.parts.push(p); run.size = Math.max(run.size, p.size);
        } else runs.push(run = { text: p.str, x: p.x, w: p.w, base: p.base, size: p.size, parts: [p] });
      }
    }
    for (const r of runs) {
      const main = r.parts.reduce((a, b) => (b.str.trim().length > a.str.trim().length ? b : a));
      Object.assign(r, { text: r.text.trim(), fontName: main.fontName, family: main.family, size: main.size,
                         top: r.base - r.size * main.asc, bottom: r.base + r.size * main.desc });
    }
    return runs;
  })());
}
const runAt = (runs, x, y) => runs.find((r) => x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.top - 1 && y <= r.bottom + 1);
let localFontList = null;
async function localFonts() {
  if (localFontList) return localFontList;
  if (!('queryLocalFonts' in window)) return [];
  try { const l = await window.queryLocalFonts(); if (l.length) localFontList = l; return l; } catch (e) { return []; }
}
const normFont = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function findLocalFont(name, bold, italic) {
  const list = await localFonts();
  if (!list.length || !name) return null;
  const n = normFont(name);
  let f = list.find((d) => normFont(d.postscriptName) === n);
  if (f) return f;
  // "Arial,Bold", "TimesNewRomanPSMT", "Calibri-BoldItalic" -> family + style
  const fam = normFont(name.split(/[-,]/)[0].replace(/(PSMT|PS|MT)$/, ''));
  const cands = list.filter((d) => normFont(d.family) === fam);
  return cands.find((d) => /bold/i.test(d.style) === bold && /italic|oblique/i.test(d.style) === italic) || null;
}
const fontBytesCache = new Map();
async function localFontBytes(ps) {
  if (fontBytesCache.has(ps)) return fontBytesCache.get(ps);
  const d = (await localFonts()).find((f) => f.postscriptName === ps);
  if (!d) return null;
  const bytes = new Uint8Array(await (await d.blob()).arrayBuffer());
  fontBytesCache.set(ps, bytes);
  return bytes;
}
async function fontForRun(pg, run, local = true) {   // (local: look for it on this computer, which may ask)
  let fo = null;
  try { if (pg.proxy.commonObjs.has(run.fontName)) fo = pg.proxy.commonObjs.get(run.fontName); } catch (e) { /* not loaded */ }
  const raw = (fo?.name || '').replace(/^[A-Z]{6}\+/, ''), low = raw.toLowerCase();
  const bold = !!(fo?.bold || fo?.black) || /bold|black|heavy|semibold|demi/i.test(raw);
  const italic = !!fo?.italic || /italic|oblique/i.test(raw);
  let std = 'Helvetica';
  if (/courier|mono|consol|typewriter/.test(low) || fo?.isMonospace || run.family === 'monospace') std = 'Courier';
  else if ((/times|georgia|garamond|cambria|bookman|roman|palatino|minion|serif/.test(low) && !/sans/.test(low)) || fo?.isSerifFont || run.family === 'serif') std = 'Times';
  const f = { fam: 'std:' + std, name: raw || 'unknown', std, bold, italic, css: STD_CSS[std] };
  f.exact = /^(helvetica|times|courier)/.test(low);              // the PDF's own standard fonts
  if (!f.exact && raw && local) {
    const d = await findLocalFont(raw, bold, italic);
    if (d) { f.fam = 'local:' + d.family; f.ps = d.postscriptName; f.css = `"${d.family.replace(/"/g, '')}"`; f.local = d.fullName; f.bold = /bold/i.test(d.style); f.italic = /italic|oblique/i.test(d.style); }
  }
  return f;
}
// Background (from the edges of the box) and text colour (the pixels most unlike it), read from the rendered page.
function sampleColours(pg, box) {
  const out = { bg: '#ffffff', fg: '#000000' }, c = pg.base;
  if (!c) return out;
  const k = c.width / pg.w, x0 = Math.max(0, Math.floor(box.x * k)), y0 = Math.max(0, Math.floor(box.y * k));
  const w = Math.min(c.width - x0, Math.ceil(box.w * k)), h = Math.min(c.height - y0, Math.ceil(box.h * k));
  if (w < 2 || h < 2) return out;
  let px;
  try { px = c.getContext('2d').getImageData(x0, y0, w, h).data; } catch (e) { return out; }
  const at = (x, y) => { const i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  const counts = new Map();
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const p = at(x, y), key = p.map((v) => v >> 3).join(); counts.set(key, (counts.get(key) || 0) + 1); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const p = at(x, y), key = p.map((v) => v >> 3).join(); counts.set(key, (counts.get(key) || 0) + 1); }
  const bg = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map((v) => Math.min(255, (+v << 3) + 4));
  const hex = (p) => '#' + p.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  out.bg = bg.every((v) => v > 236) ? '#ffffff' : hex(bg);
  const dist = (p) => Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
  let max = 0;
  for (let i = 0; i < px.length; i += 4) max = Math.max(max, dist([px[i], px[i + 1], px[i + 2]]));
  if (max < 90) return out;
  const sum = [0, 0, 0]; let n = 0;
  for (let i = 0; i < px.length; i += 4) { const p = [px[i], px[i + 1], px[i + 2]]; if (dist(p) >= max * 0.9) { sum[0] += p[0]; sum[1] += p[1]; sum[2] += p[2]; n++; } }
  const fg = sum.map((v) => v / n);
  out.fg = fg.every((v) => v < 70) ? '#000000' : hex(fg);
  return out;
}
async function editPdfText(pg, x, y) {
  const run = runAt(await pageRuns(pg), x, y);
  if (!run) { status('No text there to edit. (Scanned pages are pictures, so they have no text.)', 5000); return; }
  if (S.items.some((i) => i.page === pg.index && i.cover && i.src === `${run.x.toFixed(1)},${run.base.toFixed(1)}`)) return;
  const font = await fontForRun(pg, run), pad = run.size * 0.1;
  const cover = { x: run.x - pad, y: run.top - pad * 0.5, w: run.w + 2 * pad, h: run.bottom - run.top + pad };
  const { bg, fg } = sampleColours(pg, cover);
  cover.c = bg;
  const it = { id: S.nextId++, page: pg.index, kind: 'text', x: run.x, y: run.base - run.size * BASELINE, size: +run.size.toFixed(2),
               text: run.text, orig: run.text, look: { size: +run.size.toFixed(2), color: fg, font }, color: fg, font, cover, src: `${run.x.toFixed(1)},${run.base.toFixed(1)}` };
  pg.preview = '';
  openEditor(pg, it);
  status(font.exact ? `Editing in ${font.name}, the PDF's own font. Esc or click elsewhere when done.`
    : font.ps ? `Editing in ${font.local} from this computer, the same font as the original. Esc or click elsewhere when done.`
    : `The original font (${font.name}) isn't on this computer, so this uses a close look-alike (${STD_LABEL[font.std] || font.std}${font.bold ? ' bold' : ''}${font.italic ? ' italic' : ''}).`, 8000);
}
/* ---------- Whiteout / Redact by selecting text ---------- */
// The words the browser has selected on the pages' text layers, as one tight box per line (page points).
async function selectionBoxes() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return [];
  const byPage = new Map();
  for (let i = 0; i < sel.rangeCount; i++) {
    for (const r of sel.getRangeAt(i).getClientRects()) {
      if (r.width < 0.5 || r.height < 0.5) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const pg = S.pages.find((p) => { const b = p.el.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
      if (!pg || !pg.text) continue;
      const b = pg.el.getBoundingClientRect(), z = S.zoom;
      if (!byPage.has(pg)) byPage.set(pg, []);
      byPage.get(pg).push({ x: (r.left - b.left) / z, y: (r.top - b.top) / z, w: r.width / z, h: r.height / z });
    }
  }
  const out = [];
  for (const [pg, rects] of byPage) {
    const runs = await pageRuns(pg);
    // fit each piece to the line of the PDF's own text it sits on (the text layer's boxes are a little loose)
    const fitted = rects.map((r) => {
      const cy = r.y + r.h / 2;
      const run = runs.filter((u) => cy >= u.top - 1 && cy <= u.bottom + 1 && r.x < u.x + u.w + 2 && r.x + r.w > u.x - 2)
        .sort((a, b) => Math.abs((a.top + a.bottom) / 2 - cy) - Math.abs((b.top + b.bottom) / 2 - cy))[0];
      if (!run) return { ...r, size: r.h };
      const x1 = Math.max(r.x, run.x - 1), x2 = Math.min(r.x + r.w, run.x + run.w + 1);
      return { x: x1, y: run.top, w: Math.max(0, x2 - x1), h: run.bottom - run.top, size: run.size };
    }).filter((r) => r.w > 0.3);
    // join the pieces of one line (but not across a wide gap, e.g. between columns)
    fitted.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines = [];
    for (const r of fitted) {
      const ln = lines.find((l) => Math.abs((l.y + l.h / 2) - (r.y + r.h / 2)) < Math.min(l.h, r.h) * 0.5 &&
                                  r.x <= l.x + l.w + Math.max(l.size, r.size) * 1.5 && r.x + r.w >= l.x - Math.max(l.size, r.size) * 1.5);
      if (ln) {
        const x1 = Math.min(ln.x, r.x), y1 = Math.min(ln.y, r.y), x2 = Math.max(ln.x + ln.w, r.x + r.w), y2 = Math.max(ln.y + ln.h, r.y + r.h);
        Object.assign(ln, { x: x1, y: y1, w: x2 - x1, h: y2 - y1, size: Math.max(ln.size, r.size) });
      } else lines.push({ ...r });
    }
    for (const l of lines) {
      const px = l.size * 0.08, py = l.size * 0.06;
      out.push({ pg, x: l.x - px, y: l.y - py, w: l.w + 2 * px, h: l.h + 2 * py });
    }
  }
  return out;
}
async function coverSelection(kind) {
  const boxes = await selectionBoxes();
  if (!boxes.length) return false;
  snapshot();
  const plainWhite = (S.colors.whiteout || '').toLowerCase() === '#ffffff';
  for (const b of boxes) {
    // whiteout in the page's own colour, so it disappears on tinted backgrounds too
    const color = kind === 'whiteout' && plainWhite ? sampleColours(b.pg, b).bg : S.colors[kind];
    S.items.push({ id: S.nextId++, page: b.pg.index, kind, color, x: b.x, y: b.y, w: b.w, h: b.h, width: 2 });
  }
  window.getSelection()?.removeAllRanges();
  changed();
  const n = boxes.length;
  status(kind === 'highlight' ? `Highlighted ${n} line${n > 1 ? 's' : ''}. Ctrl+Z undoes.` : kind === 'redact'
    ? `Redacted ${n} line${n > 1 ? 's' : ''}. This only covers the words: use Hide ▾ → "Save redacted copy…" to remove them for good. Ctrl+Z undoes.`
    : `Covered ${n} line${n > 1 ? 's' : ''} with Whiteout. The words are still in the file and can be searched or copied: Hide ▾ → "Save redacted copy…" removes them. Ctrl+Z undoes.`, 9000);
  if (kind === 'whiteout') whiteoutWarn(); else if (kind === 'redact') redactWarn();
  return true;
}
document.addEventListener('pointerup', (e) => {
  if (!HIDE_SEL[S.tool] || e.button !== 0 || !e.target.closest?.('#viewer')) return;
  setTimeout(() => coverSelection(HIDE_SEL[S.tool]), 0);       // after the browser has finished the selection
});

let editHoverKey = '';
function editHover(pg, e) {
  const clear = () => { if (editHoverKey) { const p = S.pages[+editHoverKey.split(':')[0]]; if (p) { p.preview = ''; renderAnnots(p.index); } editHoverKey = ''; } };
  if (!pg || S.editor) { clear(); return; }
  if (!pg.runsP) { pageRuns(pg); return; }
  pg.runsP.then((runs) => {
    const [x, y] = toPage(pg, e), r = runAt(runs, x, y), key = r ? `${pg.index}:${r.x},${r.base}` : '';
    if (key === editHoverKey) return;
    clear();
    if (!r || hitItem(pg.index, x, y)) return;
    editHoverKey = key;
    pg.preview = `<rect x="${r.x - 2}" y="${r.top - 1}" width="${r.w + 4}" height="${r.bottom - r.top + 2}" fill="#1e88e512" stroke="#1e88e5" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>`;
    renderAnnots(pg.index);
  });
}
let fontkitLoad = null;
function loadFontkit() {
  return (fontkitLoad ||= blobUrl('fontkit.js', 'text/javascript').then((url) => new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = url; s.onload = ok; s.onerror = () => fail(new Error('fontkit failed to load'));
    document.head.appendChild(s);
  })));
}

/* ============================== style bar: font, size, B I U S, thickness, line style ============================== */
const TEXT_STYLE_KEY = 'quickpdf.textStyle.v1';
const LINE_STYLE_KINDS = new Set(['rect', 'rrect', 'cloud', 'ellipse', 'line', 'arrow', 'underline', 'strike', 'pen', 'bubble']);
function loadTextStyle() {
  try { return { fam: 'std:Helvetica', bold: false, italic: false, underline: false, strike: false, ...JSON.parse(localStorage.getItem(TEXT_STYLE_KEY)) }; }
  catch (e) { return { fam: 'std:Helvetica', bold: false, italic: false, underline: false, strike: false }; }
}
S.textStyle = loadTextStyle();
const saveTextStyle = () => { try { localStorage.setItem(TEXT_STYLE_KEY, JSON.stringify(S.textStyle)); } catch (e) { /* ignore */ } };
const guessStd = (name) => { const l = (name || '').toLowerCase(); return /courier|mono|consol/.test(l) ? 'Courier' : /times|georgia|garamond|cambria|bookman|roman|palatino|minion|serif/.test(l) && !/sans/.test(l) ? 'Times' : 'Helvetica'; };
// A font for a family + bold/italic: the standard PDF fonts, or a face from this computer (faux bold/italic when it has none)
async function makeFont(fam, bold, italic) {
  if (!fam.startsWith('local:')) { const std = fam.slice(4) in STD_CSS ? fam.slice(4) : 'Helvetica'; return { fam: 'std:' + std, name: std, std, bold, italic, css: STD_CSS[std], exact: true }; }
  const family = fam.slice(6), faces = (await localFonts()).filter((d) => d.family === family);
  const isB = (d) => /bold|black|heavy/i.test(d.style), isI = (d) => /italic|oblique/i.test(d.style);
  const pick = faces.find((d) => isB(d) === bold && isI(d) === italic) || faces.find((d) => !isB(d) && !isI(d)) || faces[0];
  if (!pick) return makeFont('std:' + guessStd(family), bold, italic);
  return { fam, name: pick.fullName, std: guessStd(family), bold, italic, css: `"${family.replace(/"/g, '')}"`, ps: pick.postscriptName, local: pick.fullName,
           fauxBold: bold && !isB(pick), fauxItalic: italic && !isI(pick) };
}
const fontFam = (it) => it.font?.fam || (it.font ? (it.font.ps ? 'local:' + (it.font.css || '').replace(/"/g, '') : 'std:' + (it.font.std || 'Helvetica')) : 'std:Helvetica');
function styleTargets() {
  if (S.editor) return S.editor.item.kind === 'text' || S.editor.item.kind === 'bubble' ? [S.editor.item] : [];
  const t = S.styleTarget && S.items.includes(S.styleTarget) ? [S.styleTarget] : [];
  return [...new Set([...t, ...S.items.filter((i) => S.selected.has(i.id))])];
}
function fillFontSelect(cur) {
  const sel = $('#i-font'), fams = new Set();
  let html = '<optgroup label="Standard (exact in any PDF)">' + Object.keys(STD_LABEL).map((k) => `<option value="std:${k}">${STD_LABEL[k]}</option>`).join('') + '</optgroup>';
  if (localFontList) {
    for (const d of localFontList) fams.add(d.family);
    html += '<optgroup label="On this computer">' + [...fams].sort((a, b) => a.localeCompare(b)).map((f) => `<option value="local:${esc(f)}" style="font-family:&quot;${esc(f)}&quot;">${esc(f)}</option>`).join('') + '</optgroup>';
  } else {
    if (cur.startsWith('local:')) html += `<option value="${esc(cur)}">${esc(cur.slice(6))}</option>`;
    html += '<option value="__more">More fonts from this computer…</option>';
  }
  if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
  sel.value = cur;
}
function updateStyleBar() {
  const t = S.tool, targets = styleTargets();
  const textOn = ['text', 'edittext', 'bubble'].includes(t) || targets.some((i) => i.kind === 'text' || i.kind === 'bubble');
  const lineOn = t === 'hlpen' || (DRAW_TOOLS.has(t) && LINE_STYLE_KINDS.has(t)) || targets.some((i) => LINE_STYLE_KINDS.has(i.kind));
  $('#i-dash').style.display = t === 'hlpen' || (targets.length && targets.every((i) => i.hl)) ? 'none' : '';
  $('#sty-text').style.display = textOn ? '' : 'none';
  $('#sty-line').style.display = lineOn ? '' : 'none';
  const cornerOn = t === 'rect' || targets.some((i) => i.kind === 'rect' || i.kind === 'rrect');
  $('#sty-corner').style.display = cornerOn ? '' : 'none';
  const rr = targets.find((i) => i.kind === 'rect' || i.kind === 'rrect');
  $('#i-radius').value = rr ? +rrectRadius(rr).toFixed(1) : S.radius;
  const marks = targets.filter((i) => MARK_KINDS.has(i.kind));
  $('#sty-mark').style.display = MARK_KINDS.has(t) || marks.length ? '' : 'none';
  $('#i-mark').value = marks.length ? +marks[0].h.toFixed(1) : stampSizeFor(MARK_KINDS.has(t) ? t : 'check');
  const tx = targets.find((i) => i.kind === 'text');
  const all = (f) => textRuns(tx).every((r) => r[f]);
  const st = tx ? { fam: fontFam(tx), bold: all('b'), italic: all('i'), underline: all('u'), strike: all('s') } : S.textStyle;
  fillFontSelect(st.fam);
  for (const k of ['bold', 'italic', 'underline', 'strike']) $('#f-' + k).classList.toggle('on', !!st[k]);
  richButtons();
  const sz = targets.find((i) => i.kind === 'text' || i.kind === 'bubble');
  $('#i-size').value = sz ? +sz.size.toFixed(1) : S.fontSize;
  const ln = targets.find((i) => LINE_STYLE_KINDS.has(i.kind));
  $('#i-width').value = ln ? ln.width : t === 'hlpen' ? S.hlWidth : S.width;
  $('#i-dash').value = ln ? ln.dash || '' : S.dash || '';
  if (!S.colors[HIDE_SEL[t] || t] && !S.editor) {      // Select: the colours show what the picked item has, any colour included
    const own = targets.find((i) => i.color && !i.pic);
    $('#cur-color').style.visibility = own || t === 'edittext' ? 'visible' : 'hidden';
    if (own) $('#cur-color').value = own.color;
    markSwatch(own?.color);
  }
  const on = textOn || lineOn || cornerOn || MARK_KINDS.has(t) || !!S.colors[HIDE_SEL[t] || t] || targets.some((i) => i.color && !i.pic);
  $('#g-style').classList.toggle('off', !on);          // nothing to colour: it goes away
  fitStyle();
}
// change the text style: the text being typed, the selected text, and the style for new text
async function setTextStyle(change) {
  const targets = styleTargets().filter((i) => i.kind === 'text');
  const ed = S.editor, fmt = Object.keys(change).find((k) => FMT_CMD[k]);
  if (ed?.rich && fmt) {                       // typing: the selected words, or the next ones typed
    if (document.activeElement !== ed.ta) ed.ta.focus({ preventScroll: true });
    document.execCommand(FMT_CMD[fmt]); ed.styled = true; styleEditor(); richButtons();
    return;
  }
  if (!targets.length || !ed) {
    Object.assign(S.textStyle, change); saveTextStyle();
    if (S.textStyle.fam.startsWith('local:')) S.textFontCache = await makeFont(S.textStyle.fam, S.textStyle.bold, S.textStyle.italic);
  }
  if (targets.length && !ed) snapshot();
  for (const it of targets) {
    const cur = { fam: fontFam(it), bold: !!it.font?.bold, italic: !!it.font?.italic, ...change };
    if ('fam' in change || 'bold' in change || 'italic' in change) it.font = { ...(await makeFont(cur.fam, cur.bold, cur.italic)), ...(it.font?.orig ? { orig: it.font.orig } : {}) };
    if ('underline' in change) it.underline = change.underline;
    if ('strike' in change) it.strike = change.strike;
    if (it.runs && fmt) setRuns(it, it.runs.map((r) => ({ ...r, [FMT_FLAG[fmt]]: change[fmt] })));
  }
  if (ed && targets.length) { ed.styled = true; styleEditor(); renderAnnots(ed.pg.index); }
  else if (targets.length) changed();
  updateStyleBar();
}
// Ctrl+B / I / U: bold, italic, underline for the text being typed or the selected text boxes
const FMT_KEYS = { b: 'bold', i: 'italic', u: 'underline' };
function fmtKey(e) {
  const k = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !FMT_KEYS[k]) return false;
  const tx = styleTargets().find((i) => i.kind === 'text');
  if (!tx) { if (S.editor) e.preventDefault(); return !!S.editor; }   // a comment bubble has no bold: just don't let Edge act on it
  e.preventDefault();
  const f = FMT_KEYS[k];
  setTextStyle({ [f]: !textRuns(tx).every((r) => r[FMT_FLAG[f]]) });
  return true;
}
for (const k of ['bold', 'italic', 'underline', 'strike']) {
  const b = $('#f-' + k);
  b.addEventListener('pointerdown', (e) => e.preventDefault());     // keep typing in the text box
  b.onclick = () => setTextStyle({ [k]: !b.classList.contains('on') });
}
$('#sty-text').addEventListener('pointerdown', () => { if (S.editor) S.styleTarget = S.editor.item; }, true);
$('#i-font').onchange = async (e) => {
  let v = e.target.value;
  if (v === '__more') {
    await localFonts();
    if (!localFontList) { alert(`This computer did not share its fonts (${BR} may have blocked or not asked). The standard fonts still work.`); updateStyleBar(); return; }
    updateStyleBar(); openSelMenu($('#i-font')); return;          // straight back to the list, now with this computer's fonts
  }
  await setTextStyle({ fam: v });
  if (S.styleTarget && S.items.includes(S.styleTarget)) { S.selected = new Set([S.styleTarget.id]); renderAllAnnots(); }
};
// The font and line style boxes open pdFU's own list, like the other menus, with each font shown in itself.
// The <select> stays underneath (its value and change event do the work), so arrow keys on it still work too.
const SEL_MENU = $('#sel-menu');
let selOpen = null;
function openSelMenu(sel) {
  closeSelMenu();
  const items = [];
  let html = '';
  const add = (o) => {
    const v = o.value, more = v === '__more';
    const ff = v.startsWith('std:') ? STD_CSS[v.slice(4)] : o.style.fontFamily;
    items.push(v);
    html += `<button type="button" role="option" data-i="${items.length - 1}" class="${v === sel.value ? 'on' : ''}${more ? ' more' : ''}"${ff ? ` style="font-family:${esc(ff)}"` : ''}>` +
      `<span class="tick">${v === sel.value ? '✓' : ''}</span>${esc(o.textContent)}</button>`;
  };
  for (const c of sel.children) {
    if (c.tagName === 'OPTGROUP') { html += `<div class="sm-head">${esc(c.label.replace(/\s*\(.*\)$/, ''))}</div>`; [...c.children].forEach(add); }
    else add(c);
  }
  SEL_MENU.innerHTML = html;
  const r = sel.getBoundingClientRect();
  SEL_MENU.style.minWidth = Math.max(190, r.width) + 'px';
  SEL_MENU.classList.add('open');
  const h = SEL_MENU.offsetHeight, w = SEL_MENU.offsetWidth;
  SEL_MENU.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 6)) + 'px';
  SEL_MENU.style.top = (r.bottom + 4 + h > innerHeight - 6 ? Math.max(6, r.top - 4 - h) : r.bottom + 4) + 'px';
  const at = besideStyle(sel, w, h); if (at) { SEL_MENU.style.left = at.left + 'px'; SEL_MENU.style.top = at.top + 'px'; }
  selOpen = { sel, items, kb: Math.max(0, items.indexOf(sel.value)) };
  SEL_MENU.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function closeSelMenu(refocus = false) {
  if (!selOpen) return;
  const sel = selOpen.sel; selOpen = null;
  SEL_MENU.classList.remove('open');
  if (refocus && !S.editor) sel.focus();
}
function pickSel(i) {
  const { sel, items } = selOpen; closeSelMenu();
  if (sel.value === items[i] && items[i] !== '__more') return;
  sel.value = items[i];
  sel.dispatchEvent(new Event('change'));
}
function kbSel(i) {
  const bs = SEL_MENU.querySelectorAll('button');
  selOpen.kb = (i + bs.length) % bs.length;
  bs.forEach((b, k) => b.classList.toggle('kb', k === selOpen.kb));
  bs[selOpen.kb].scrollIntoView({ block: 'nearest' });
}
for (const sel of [$('#i-font'), $('#i-dash')]) {
  sel.addEventListener('pointerdown', (e) => {                    // instead of the browser's own list
    if (e.button !== 0) return;
    e.preventDefault();
    if (selOpen?.sel === sel) closeSelMenu(); else openSelMenu(sel);
  });
  sel.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'F4' || (e.altKey && e.key === 'ArrowDown')) { e.preventDefault(); openSelMenu(sel); kbSel(selOpen.kb); }
  });
}
SEL_MENU.addEventListener('pointerdown', (e) => e.preventDefault());   // keep typing in the text box
SEL_MENU.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && selOpen) pickSel(+b.dataset.i); });
SEL_MENU.addEventListener('pointermove', (e) => { const b = e.target.closest('button'); if (b && selOpen) SEL_MENU.querySelectorAll('.kb').forEach((x) => x !== b && x.classList.remove('kb')); });
document.addEventListener('keydown', (e) => {
  if (!selOpen) return;
  const k = e.key;
  if (k === 'Escape' || k === 'Tab') { e.preventDefault(); e.stopPropagation(); closeSelMenu(true); return; }
  if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); kbSel(selOpen.kb + (k === 'ArrowDown' ? 1 : -1)); return; }
  if (k === 'Home' || k === 'End') { e.preventDefault(); e.stopPropagation(); kbSel(k === 'Home' ? 0 : -1); return; }
  if (k === 'Enter' || k === ' ') { e.preventDefault(); e.stopPropagation(); pickSel(selOpen.kb); return; }
  if (k.length === 1 && /\S/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {   // jump to the next name starting with that letter
    e.preventDefault(); e.stopPropagation();
    const bs = [...SEL_MENU.querySelectorAll('button')], n = bs.length;
    for (let j = 1; j <= n; j++) { const b = bs[(selOpen.kb + j) % n]; if (b.textContent.trim().toLowerCase().startsWith(k.toLowerCase())) { kbSel((selOpen.kb + j) % n); break; } }
  }
}, true);
document.addEventListener('pointerdown', (e) => { if (selOpen && !SEL_MENU.contains(e.target) && e.target !== selOpen.sel) closeSelMenu(); }, true);
addEventListener('resize', () => closeSelMenu());
addEventListener('blur', () => closeSelMenu());
document.addEventListener('scroll', (e) => { if (selOpen && !SEL_MENU.contains(e.target)) closeSelMenu(); }, true);
S.radius = loadJson(RADIUS_KEY, 0);
const HLW_KEY = 'quickpdf.hlPenWidth.v1';
S.hlWidth = loadJson(HLW_KEY, 12);
S.markSize = { ...STAMP_SIZE, ...loadJson(MARK_SIZE_KEY, {}) };
// Corner radius: a small picture of the box as it will look, under the number while it changes and 2 seconds after.
// The picked box's own shape when there is one, else a middling box (160 × 100 points)
let radTimer = 0;
function radiusPreview() {
  const inp = $('#i-radius'), pop = $('#rad-pop'), box = styleTargets().find((i) => i.kind === 'rect' || i.kind === 'rrect');
  const bw = Math.max(8, Math.abs(box?.w ?? 160)), bh = Math.max(8, Math.abs(box?.h ?? 100)), lw = box?.width ?? S.width, most = Math.min(bw, bh) / 2;
  const want = clamp(+inp.value || 0, 0, 200), r = Math.min(want, most), W = 150, H = 96, k = Math.min((W - 22) / (bw + lw), (H - 22) / (bh + lw));
  const dash = box ? box.dash : S.dash, sw = Math.max(1, lw * k);
  pop.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/><rect class="rp" x="${(W - bw * k) / 2}" y="${(H - bh * k) / 2}" width="${bw * k}" height="${bh * k}" rx="${r * k}" fill="none" stroke="${esc(box?.color || S.colors.rect)}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash === 'dot' ? `${sw} ${sw * 1.6}` : `${sw * 3.5} ${sw * 2}`}"` : ''}/></svg>${want >= most ? `As round as this ${box ? 'box' : 'preview size'} goes` : want ? `Radius ${+want.toFixed(1)}` : 'Square corners'}`;
  const at = inp.getBoundingClientRect();
  pop.style.left = clamp(at.left + at.width / 2 - 84, 6, innerWidth - 174) + 'px'; pop.style.top = at.bottom + 9 + 'px';
  if (at.bottom + 15 + pop.offsetHeight > innerHeight) pop.style.top = at.top - 9 - pop.offsetHeight + 'px';     // the bar was moved low down
  const by = besideStyle(inp, pop.offsetWidth, pop.offsetHeight); if (by) { pop.style.left = by.left + 'px'; pop.style.top = by.top + 'px'; }
  pop.classList.add('on');
  clearTimeout(radTimer); radTimer = setTimeout(hideRadius, 2000);
}
function hideRadius() { clearTimeout(radTimer); $('#rad-pop').classList.remove('on'); }
$('#i-radius').addEventListener('input', radiusPreview);
$('#i-radius').addEventListener('focus', radiusPreview);
document.addEventListener('pointerdown', (e) => { if (e.target !== $('#i-radius')) hideRadius(); }, true);
$('#i-radius').onchange = (e) => {
  S.radius = clamp(+e.target.value || 0, 0, 200); e.target.value = S.radius; saveJson(RADIUS_KEY, S.radius);
  const sel = styleTargets().filter((i) => i.kind === 'rect' || i.kind === 'rrect');
  if (sel.length) { snapshot(); sel.forEach((i) => (i.radius = S.radius)); changed(); }
};
// size of ticks, crosses and markers: the selected ones (kept centred) and the next ones placed
function setMarkSize(h) {
  h = clamp(Math.round(h * 2) / 2, 6, 144);
  const sel = styleTargets().filter((i) => MARK_KINDS.has(i.kind));
  const kinds = new Set(sel.map((i) => i.kind));
  if (MARK_KINDS.has(S.tool)) kinds.add(S.tool);
  for (const k of kinds) S.markSize[k] = h;
  saveJson(MARK_SIZE_KEY, Object.fromEntries([...MARK_KINDS].map((k) => [k, S.markSize[k]])));
  if (sel.length) {
    snapshot();
    for (const i of sel) { const cx = i.x + i.w / 2, cy = i.y + i.h / 2, a = i.w / i.h; i.h = h; i.w = h * a; i.x = cx - i.w / 2; i.y = cy - i.h / 2; }
    changed();
  }
  $('#i-mark').value = h;
  if (MARK_KINDS.has(S.tool) && S.mouse) updateGhost(pageAt(S.mouse.x, S.mouse.y), { clientX: S.mouse.x, clientY: S.mouse.y });
}
$('#i-mark').onchange = (e) => setMarkSize(+e.target.value || 16);
$('#mark-minus').onclick = () => setMarkSize((+$('#i-mark').value || 16) - 2);
$('#mark-plus').onclick = () => setMarkSize((+$('#i-mark').value || 16) + 2);
$('#i-dash').onchange = (e) => {
  S.dash = e.target.value || '';
  const sel = styleTargets().filter((i) => LINE_STYLE_KINDS.has(i.kind));
  if (sel.length) { snapshot(); sel.forEach((i) => { if (S.dash) i.dash = S.dash; else delete i.dash; }); changed(); }
};

/* ============================== tools & style ============================== */
let whiteoutWarned = false;
function whiteoutWarn() {                          // once a session: Whiteout looks like it hides words, but they stay in the file
  if (whiteoutWarned) return;
  whiteoutWarned = true;
  toast('Whiteout does not remove the words', 'They can still be searched and copied. Hide ▾ → Save redacted copy… removes them', 9000, true);
}
let redactWarned = false;
function redactWarn() {                            // once a session: the black box alone doesn't remove anything yet
  if (redactWarned) return;
  redactWarned = true;
  toast('Redact only covers the words for now', 'To remove them for good, use Hide ▾ → Save redacted copy… when you are done', 9000, true);
}
function setTool(t) {
  if (t === 'whiteout' || t === 'whiteoutsel') whiteoutWarn();
  if (t === 'redact' || t === 'redactsel') redactWarn();
  if (S.editor) commitEditor();
  if (NOTE) closeNote();
  S.tool = t;
  document.body.className = document.body.className.replace(/\btool-\S+/g, '').trim() +
    ` tool-${t === 'select' || t === 'hand' || t === 'text' || t === 'edittext' ? t : HIDE_SEL[t] ? 'hidesel tool-' + t : 'draw'}`;
  if (!HIDE_SEL[t]) window.getSelection()?.removeAllRanges();
  document.querySelectorAll('#tools .btn').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  { const mb = $('#b-toolmore'), cur = document.querySelector(`#tools [data-tool="${t}"]`); mb?.classList.toggle('on', !!cur && cur.offsetParent === null && mb.offsetParent !== null); }
  const isShape = SHAPES.some((s) => s[0] === t);
  if (isShape) S.lastShape = t;
  updateShapesButton(isShape);
  updateHideButton(); updateHlButton();
  if (t !== 'select') S.selected.clear();
  clearGhost();
  if ((STAMP_KINDS.has(t) || t === 'signature') && S.mouse) updateGhost(pageAt(S.mouse.x, S.mouse.y), { clientX: S.mouse.x, clientY: S.mouse.y });
  const c = S.colors[HIDE_SEL[t] || t];
  $('#cur-color').style.visibility = c || t === 'edittext' ? 'visible' : 'hidden';
  if (c) $('#cur-color').value = c;
  markSwatch(c);
  S.styleTarget = null;
  renderAllAnnots();
  status(TOOL_TIPS[t]);
  if (FORM.on) setFieldType(FORM.type);
}
function setColor(c, live = false) {
  const ed = S.editor;
  if (ed && ed.item.kind === 'text') {             // the words being typed or edited take the colour at once
    if (S.items.includes(ed.item) && !ed.colorSnap) { snapshot(); ed.colorSnap = true; }
    ed.item.color = c; ed.styled = true; styleEditor(); renderAnnots(ed.pg.index);
    if (!live) ed.ta.focus({ preventScroll: true });
    $('#cur-color').value = c; markSwatch(c);
  } else if (!live) {
    const sel = styleTargets().filter((i) => S.items.includes(i));
    if (sel.length) { snapshot(); sel.forEach((i) => (i.color = c)); changed(); }
  }
  const ck = HIDE_SEL[S.tool] || S.tool;
  if (S.colors[ck]) { S.colors[ck] = c; $('#cur-color').value = c; markSwatch(c); }
}
function markSwatch(c) {             // ring around the colour the current tool will use
  c = (c || '').toLowerCase();
  document.querySelectorAll('#swatches .swatch').forEach((b) => b.classList.toggle('on', b.dataset.c.toLowerCase() === c));
  const chip = $('#sw-cur i'); if (chip) chip.style.background = c || $('#cur-color').value;   // the colour button of a narrow window
}
// The bars that float over the page (the style bar, the search box) have dots at their left end that move them out of the
// way, wherever you like over the page; a double-click puts them back. Remembered on this computer. The style bar (sides)
// stands up when it is pulled all the way to the left or right of the page, and lies down when it is pulled away again
function floatBar(bar, grip, KEY, from, fit, sides = false) {    // from(): where along the window it is measured from, so it keeps its place as the window changes
  const F = { at: loadJson(KEY, null) }; let d = null;
  if (!Number.isFinite(F.at?.y) || !(Number.isFinite(F.at.x) || (sides && /^[lr]$/.test(F.at.side)))) F.at = null;
  const top = (y) => clamp(y, 4, Math.max(4, viewer.clientHeight - bar.offsetHeight - 4)), left = (x) => clamp(x, 4, Math.max(4, viewer.clientWidth - bar.offsetWidth - 4));
  F.put = () => { bar.style.left = Math.round(left(from() + F.at.x)) + 'px'; bar.style.top = Math.round(top(F.at.y)) + 'px'; };       // never off the edge, however small the window gets
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();                            // (keeps typing in the text box)
    if (e.button) return;
    d = { x: e.clientX, y: e.clientY, l: bar.offsetLeft, t: bar.offsetTop, moved: false, side: F.at?.side || '', free: !!F.at?.side, up: bar.classList.contains('side') };
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4)) return;
    d.moved = true; bar.classList.add('barmove'); closeSwatches(); $('#find-cols').classList.remove('open');
    if (sides) {
      const v = viewer.getBoundingClientRect(), x = e.clientX - v.left, w = viewer.clientWidth, was = d.side;
      if (!was && !d.w) d.w = bar.offsetWidth;                                 // how long it is lying down
      if (was) d.side = was === 'l' ? (x > 70 ? '' : 'l') : (d.free ? x < w - 90 : d.l + e.clientX - d.x + d.w <= w) ? '' : 'r';
      else d.side = x < 16 ? 'l' : (d.free ? x > w - 40 : d.l + e.clientX - d.x + d.w > w + 20) ? 'r' : '';
      if (d.side) { F.at = { side: d.side, y: Math.round(e.clientY - v.top - 14) }; fit(true); return; }
      if (was) {                                                               // away from the side: it lies down, its dots under the mouse
        F.at = null; fit(true); d.w = bar.offsetWidth;
        if (d.up) Object.assign(d, { x: e.clientX, y: e.clientY, l: x - 14, t: e.clientY - v.top - bar.offsetHeight / 2, up: false });
      }
    }
    bar.style.right = 'auto'; bar.style.left = left(d.l + e.clientX - d.x) + 'px'; bar.style.top = top(d.t + e.clientY - d.y) + 'px';
  });
  const drop = () => {
    if (d?.moved) { F.at = d.side ? { side: d.side, y: bar.offsetTop } : { x: bar.offsetLeft - from(), y: bar.offsetTop }; saveJson(KEY, F.at); }
    d = null; bar.classList.remove('barmove'); fit();
  };
  grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
  grip.addEventListener('dblclick', () => { F.at = null; localStorage.removeItem(KEY); fit(); });
  return F;
}
const STYBAR = floatBar($('#g-style'), $('#sty-grip'), 'quickpdf.styleBar.v1', () => (viewer.clientWidth - $('#g-style').offsetWidth) / 2, (dragging) => fitStyle(dragging), true);
const FINDBAR = floatBar($('#find'), $('#find-grip'), 'quickpdf.findBar.v1', () => viewer.clientWidth - $('#find').offsetWidth, () => fitStyle());
function fitFind() {
  const b = $('#find');
  b.classList.toggle('put', !!FINDBAR.at);
  if (!FINDBAR.at) { b.style.left = b.style.right = b.style.top = ''; return; }
  if (b.offsetWidth) { b.style.right = 'auto'; FINDBAR.put(); }
}
// The style bar floats over the top of the page, centred over it and clear of the search box and the
// magnifier's pill. Too narrow for one line: its swatches fold into one colour button
function fitStyle(dragging = false) {
  const g = $('#g-style'), shown = () => g.offsetWidth > 0;
  if (!dragging) fitFind();
  g.classList.remove('swfold', 'side'); closeSwatches();
  const put = STYBAR.at;                         // where it was dragged to: from the middle, and from the top
  if (!dragging) styleRoom(shown() && (!put || (!put.side && put.y < STYLE_ROOM)));
  if (!shown()) return;
  if (put?.side && sideStyle(g, put)) return;
  const room = viewer.clientWidth - 16;
  g.style.setProperty('--room', room + 'px');
  if (g.scrollWidth > g.clientWidth + 1) g.classList.add('swfold');
  const v = viewer.getBoundingClientRect(), w = g.offsetWidth;
  if (put?.side) {                               // too low a window to stand up: it lies down at that side for now
    g.style.left = put.side === 'l' ? '4px' : Math.max(4, viewer.clientWidth - w - 4) + 'px'; g.style.top = clamp(put.y, 4, Math.max(4, viewer.clientHeight - g.offsetHeight - 4)) + 'px'; return;
  }
  if (put) { STYBAR.put(); return; }
  let right = 8 + room, top = 8;
  for (const o of [$('#find'), $('#loupebar')]) {
    if (!o.offsetWidth) continue;
    const r = o.getBoundingClientRect(), l = r.left - v.left - 8;
    if (r.top - v.top > top + g.offsetHeight + 6) continue;       // moved lower down: not in its way
    if (l - w >= 8) right = Math.min(right, l); else top = Math.max(top, r.bottom - v.top + 6);
  }
  g.style.left = Math.round(clamp((viewer.clientWidth - w) / 2, 8, Math.max(8, right - w))) + 'px';
  g.style.top = Math.round(top) + 'px';
}
// Standing at the left or right of the page. Its colours fold into one button when the window is low; false: still no room
function sideStyle(g, at) {
  const H = viewer.clientHeight - 8, v = viewer.getBoundingClientRect();
  g.classList.add('side');
  if (g.offsetHeight > H) g.classList.add('swfold');
  if (g.offsetHeight > H) { g.classList.remove('side', 'swfold'); return false; }
  let min = 4;                                    // clear of the search box and the magnifier's pill
  if (at.side === 'r') for (const o of [$('#find'), $('#loupebar')]) { const r = o.getBoundingClientRect(); if (r.width && r.right - v.left > viewer.clientWidth - g.offsetWidth - 12 && r.top - v.top < at.y + g.offsetHeight) min = Math.max(min, r.bottom - v.top + 6); }
  const most = viewer.clientHeight - g.offsetHeight - 4;
  g.style.left = (at.side === 'l' ? 8 : viewer.clientWidth - g.offsetWidth - 8) + 'px';
  g.style.top = Math.round(clamp(at.y, Math.min(min, most), most)) + 'px';
  return true;
}
// Where a pop-up of the standing bar goes: beside it, towards the page. null while the bar lies down
function besideStyle(el, w, h) {
  const g = $('#g-style'); if (!g.classList.contains('side') || !g.contains(el)) return null;
  const b = g.getBoundingClientRect(), r = el.getBoundingClientRect();
  return { left: b.left > innerWidth / 2 ? b.left - w - 8 : b.right + 8, top: clamp(r.top, 6, Math.max(6, innerHeight - h - 6)) };
}
// While it shows, the pages can be scrolled down that much further, so it never keeps the top of page 1 covered.
// The page itself stays where it is when the bar comes and goes
const STYLE_ROOM = 48;
function styleRoom(on) {
  const had = !!styleRoom.on;
  if (on) pagesEl.style.minHeight = viewer.clientHeight + STYLE_ROOM + 'px';
  if (on === had) return;
  styleRoom.on = on;
  const top = viewer.scrollTop;
  pagesEl.style.paddingTop = on ? 16 + STYLE_ROOM + 'px' : '';
  if (!on) pagesEl.style.minHeight = '';
  viewer.scrollTop = Math.max(0, top + (on ? STYLE_ROOM : -STYLE_ROOM));
}
{ let queued = false;                               // the search box, the magnifier, the side panel or the window changed
  const ro = new ResizeObserver(() => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (!$('#sw-wrap').classList.contains('open')) fitStyle(); }); } });
  for (const id of ['#find', '#loupebar', '#viewer']) ro.observe($(id)); }
function closeSwatches() { $('#sw-wrap')?.classList.remove('open'); }
$('#sw-cur').addEventListener('pointerdown', (e) => e.preventDefault());     // keep typing in the text box
$('#sw-cur').onclick = () => {
  const w = $('#sw-wrap');
  if (w.classList.contains('open')) { closeSwatches(); return; }
  const r = $('#sw-cur').getBoundingClientRect();
  w.style.left = Math.max(6, Math.min(r.left, innerWidth - 170)) + 'px'; w.classList.add('open');
  w.style.top = (r.bottom + 6 + w.offsetHeight > innerHeight - 6 ? r.top - 6 - w.offsetHeight : r.bottom + 6) + 'px';
  const at = besideStyle($('#sw-cur'), w.offsetWidth, w.offsetHeight); if (at) { w.style.left = at.left + 'px'; w.style.top = at.top + 'px'; }
};
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#sw-wrap, #sw-cur')) closeSwatches(); }, true);
function applyStyleToSelection() {
  const sel = styleTargets().filter((i) => S.items.includes(i));
  if (!sel.length) return;
  snapshot();
  for (const i of sel) {
    if (i.kind === 'text') i.size = S.fontSize;
    else if (i.kind === 'bubble') { i.size = S.fontSize; i.width = Math.min(S.width, 6); i.h = Math.max(i.h, bubbleTextHeight(i)); }
    else if (i.hl) i.width = S.hlWidth;
    else if (!SQUARE_KINDS.has(i.kind) && !['highlight', 'whiteout', 'redact'].includes(i.kind)) i.width = S.width;
  }
  changed();
}
// Taking back an edit of the PDF's own text shows the original again. In files saved before pdFU kept the original in the
// page (or changed by another program since) nothing is left under the cover: then its words are written there instead
const isBack = (it) => !!it.back && it.text === it.orig;
async function origGone(it) {                // → true when the page itself no longer has the words under this edit
  const c = it.cover, t = (it.orig || '').trim();
  if (!c || !t) return false;
  const runs = await pageRuns(S.pages[it.page]);
  return !runs.some((u) => u.text.trim() && u.x < c.x + c.w - 1 && u.x + u.w > c.x + 1 && (u.top + u.bottom) / 2 > c.y && (u.top + u.bottom) / 2 < c.y + c.h);
}
function writeOrig(it) {
  const l = it.look || {}, size = l.size || it.size, c = it.cover, base = +(it.src || '').split(',')[1];
  delete it.runs; delete it.rot; delete it.underline; delete it.strike;
  Object.assign(it, { text: it.orig, size, color: l.color || it.color, font: l.font || it.font, x: c.x + size * 0.1, back: true });
  if (base > c.y && base < c.y + c.h) it.y = base - size * BASELINE;
}
async function deleteSelected() {
  if (!S.selected.size) return;
  const gone = new Set(), pdf = S.pdf, sel = S.selected;
  for (const it of S.items.filter((i) => sel.has(i.id) && i.cover)) try { if (await origGone(it)) gone.add(it.id); } catch (e) { console.warn(e); }
  if (S.pdf !== pdf || !S.selected.size) return;
  snapshot();
  S.items = S.items.filter((i) => !S.selected.has(i.id) || gone.has(i.id));
  for (const it of S.items) if (gone.has(it.id)) { if (isBack(it)) { it.text = ''; delete it.back; delete it.runs; } else writeOrig(it); }
  S.selected.clear();
  changed();
}

/* ============================== signatures ============================== */
function loadSigs() {
  try { S.sigs = JSON.parse(localStorage.getItem(SIG_KEY)) || { fav: null, items: [] }; } catch (e) { S.sigs = { fav: null, items: [] }; }
  for (const s of S.sigs.items) if (s.img && s.imgKey) S.images[s.imgKey] = s.img;
  S.activeSig = S.sigs.fav;
  refreshSigSelect();
}
function saveSigs() {
  try { localStorage.setItem(SIG_KEY, JSON.stringify(S.sigs)); }
  catch (e) {
    alert('Could not save signatures in this browser: ' + e.message +
          (e.name === 'QuotaExceededError' ? '\n\nThe signature storage is full. Delete a signature you no longer use, or use a smaller picture.' : ''));
  }
  if (!sigById(S.activeSig)) S.activeSig = S.sigs.fav;
  refreshSigSelect();
}
const sigById = (id) => S.sigs.items.find((s) => s.id === id);
// S brings back the signature used last, also after a restart: placed, picked in the menu or just made
const SIG_LAST_KEY = 'quickpdf.lastSig.v1';
// (kept in the roomier storage too: signature pictures can fill the small one, and then nothing more is noted there)
let sigLast = loadJson(SIG_LAST_KEY, null);
const lastSigDb = (mode, fn) => new Promise((ok, fail) => {
  const o = indexedDB.open('quickpdf-last', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('v'); o.onerror = () => fail(o.error);
  o.onsuccess = () => { const tx = o.result.transaction('v', mode), q = fn(tx.objectStore('v')); tx.oncomplete = () => { o.result.close(); ok(q.result); }; tx.onerror = () => { o.result.close(); fail(tx.error); }; };
});
lastSigDb('readonly', (st) => st.get('sig')).then((id) => { if (id && !sigLast) sigLast = id; }).catch(() => {});
function sigUsed(id) {
  if (!sigById(id)) return;
  sigLast = id;
  localStorage.removeItem(SIG_LAST_KEY); saveJson(SIG_LAST_KEY, id);      // (never an old one left there: what is there is the last one)
  lastSigDb('readwrite', (st) => st.put(id, 'sig')).catch(() => {});
}
async function useLastSig() {
  if (!S.pdf) return;
  if (!S.sigs.items.length) { await newSignature(); return; }
  S.activeSig = (sigById(sigLast) || sigById(S.sigs.fav) || S.sigs.items[0]).id;      // never nothing: the favourite, else the first
  refreshSigSelect(); setTool('signature');
  const s = currentSig();
  if (s) status(`${s.name}: click to place it, or drag to set the size. Esc to cancel.`);
}
const currentSig = () => sigById(S.activeSig) || sigById(S.sigs.fav) || S.sigs.items[0] || null;
function refreshSigSelect() {                 // the Sign button's menu (and the Settings summary)
  const cur = currentSig();
  $('#sig-menu').innerHTML = (S.sigs.items.length ? S.sigs.items.map((s) =>
    `<button data-sig="${esc(s.id)}" class="${cur && s.id === cur.id ? 'on' : ''}"><canvas width="150" height="40"></canvas><span class="name">${esc(s.name)}</span><span class="star">${s.id === S.sigs.fav ? '★' : ''}</span></button>`).join('')
    : '<div class="empty">No signatures yet.</div>') +
    '<div class="sep"></div><button data-act="new"><span class="name">+ New signature…</span></button>' +
    '<button data-act="manage"><span class="name">Manage, rename, choose ★ favourite…</span></button>';
  $('#sig-menu').querySelectorAll('[data-sig] canvas').forEach((c, i) => drawSigPreview(c, S.sigs.items[i]));
  const fav = sigById(S.sigs.fav);
  if ($('#set-sig-info')) $('#set-sig-info').textContent = S.sigs.items.length
    ? `${S.sigs.items.length} signature${S.sigs.items.length === 1 ? '' : 's'}${fav ? ` · ★ favourite: ${fav.name}` : ''}` : 'No signatures yet';
}
function toggleSigMenu() {
  const m = $('#sig-menu');
  if (m.classList.contains('open')) { closeSigMenu(); return; }
  closeShapesMenu();
  refreshSigSelect();
  const r = $('#b-sign').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 300)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open'); $('#b-sign').classList.add('menu-open');
}
function closeSigMenu() { $('#sig-menu').classList.remove('open'); $('#b-sign')?.classList.remove('menu-open'); }
$('#sig-menu').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  closeSigMenu();
  if (b.dataset.act === 'new') { await newSignature(); return; }
  if (b.dataset.act === 'manage') { openSigManager(); return; }
  S.activeSig = b.dataset.sig; sigUsed(S.activeSig);
  if (S.pdf) { setTool('signature'); viewer.focus(); status(`${currentSig().name}: click to place it, or drag to set the size. Esc to cancel.`); }
  else status('Open a PDF first.', 3000);
};
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#sig-menu, #b-sign')) closeSigMenu(); }, true);
window.addEventListener('blur', () => closeSigMenu());
function updateStampButton() {
  const b = $('#b-stamp');
  if (b && S.stamps) b.title = `Stamp: ${designName(curStamp())} (click to pick a stamp, make your own, or set the size${soloKey('stamp') ? `; ${soloKey('stamp')} = last used` : ''})`;
}
// A small picture of a design, for the menu and the creator's preview.
function stampPreviewSvg(d, maxW, maxH, withSig = true, truePx = 0) {
  const it = { kind: 'stamp', x: 0, y: 0, color: d.color || S.colors.stamp, ...stampFromDesign(d, withSig) };
  if (!truePx) it.rot = 0;                         // small menu pictures stay straight
  const a = stampAspect(it), rad = ((it.rot || 0) * Math.PI) / 180, c = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
  it.h = truePx || Math.min(maxH, maxW / a); it.w = it.h * a;
  const W = it.w * c + it.h * sn, H = it.w * sn + it.h * c, p = 2;      // room for the turned stamp
  return `<svg width="${W + 2 * p}" height="${H + 2 * p}" viewBox="${(it.w - W) / 2 - p} ${(it.h - H) / 2 - p} ${W + 2 * p} ${H + 2 * p}">${itemSvg(it, 1, true)}</svg>`;
}
function toggleStampMenu() {
  const m = $('#stamp-menu');
  if (m.classList.contains('open')) { closeStampMenu(); return; }
  renderStampMenu();
  const r = $('#b-stamp').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 250)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open'); $('#b-stamp').classList.add('menu-open');
}
function renderStampMenu() {
  const m = $('#stamp-menu'), cur = curStamp(), item = stampFromDesign(cur, false), h = designH(cur);
  m.innerHTML = S.stamps.map((d) =>
    `<div class="st-item" draggable="true" data-drag="${esc(d.id)}"><span class="grip" title="Drag to reorder">⋮⋮</span>` +
    `<button data-id="${esc(d.id)}" class="pick${d === cur ? ' on' : ''}" title="${esc(designName(d))}">${stampPreviewSvg(d, 160, d.sigLine || ['round', 'seal', 'oval', 'octagon'].includes(d.shape) || d.rows?.length > 1 ? 46 : d.pic ? 34 : 22)}</button>` +
    `<button class="edit" data-edit="${esc(d.id)}" title="Change this stamp">✎</button></div>`).join('') +
    '<button data-act="new" class="wide"><span class="name">+ New stamp…</span></button>' +
    `<div class="sep"></div><div class="st-size-cap">Size of ${esc(cur.pic ? 'the picture' : cur.main || 'this stamp')}${cur.date || cur.time || cur.sigLine || cur.extra || cur.rows?.length > 1 ? ' (with extras)' : ''}: ${sizeText(h)} tall</div><div class="st-size-row">` +
    STAMP_SIZES.map(([n, s1]) => { const v = stampHFor(item, s1); return `<button data-h="${v.toFixed(1)}" class="${Math.abs(v - h) < 0.6 ? 'on' : ''}" title="${n}">${n === 'Extra large' ? 'XL' : n[0]}</button>`; }).join('') +
    (STAMP_SIZES.some(([, s1]) => Math.abs(stampHFor(item, s1) - h) < 0.6) ? '' : '<span class="custom-size on" title="Set with the Size slider in ✎">Custom</span>') + '</div>' +
    (S.stamps.some((d) => stampHas(d, 'date')) ? `<div class="sep"></div><div class="st-date-row${S.stampDate && S.stampDate !== todayISO() ? ' other' : ''}"><span>Date on stamps</span>` +
      `<input type="date" id="st-date" value="${S.stampDate || todayISO()}" title="Change to back-date or post-date stamps (until pdFU closes)">` +
      (S.stampDate && S.stampDate !== todayISO() ? '<button data-act="today" title="Back to today">Today</button>' : '') + '</div>' : '');
}
function closeStampMenu() { $('#stamp-menu').classList.remove('open'); $('#b-stamp')?.classList.remove('menu-open'); }
$('#stamp-menu').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.act === 'today') { S.stampDate = null; renderStampMenu(); refreshStampGhost(); return; }
  if (b.dataset.h) {                       // size row: sets the size of the selected stamp; stays open
    curStamp().h = +b.dataset.h; saveStamps(); renderStampMenu();
    if (S.tool === 'stamp' && S.mouse) updateGhost(pageAt(S.mouse.x, S.mouse.y), { clientX: S.mouse.x, clientY: S.mouse.y });
    return;
  }
  closeStampMenu();
  if (b.dataset.act === 'new') { openStampCreator(null); return; }
  if (b.dataset.edit) { openStampCreator(S.stamps.find((d) => d.id === b.dataset.edit)); return; }
  setCurStamp(b.dataset.id);
  if (S.pdf) { setTool('stamp'); viewer.focus(); } else status('Open a PDF first.', 3000);
};
const refreshStampGhost = () => { if (S.tool === 'stamp' && S.mouse) updateGhost(pageAt(S.mouse.x, S.mouse.y), { clientX: S.mouse.x, clientY: S.mouse.y }); };
$('#stamp-menu').addEventListener('change', (e) => {
  if (e.target.id !== 'st-date') return;
  S.stampDate = e.target.value && e.target.value !== todayISO() ? e.target.value : null;
  renderStampMenu(); refreshStampGhost();
  if (S.stampDate) status(`Date stamps will show ${fmtDate('D MMM YYYY')} until you change it back or close pdFU.`, 6000);
});
// drag a stamp up or down the list to reorder
let stampDragId = null;
$('#stamp-menu').addEventListener('dragstart', (e) => {
  const el = e.target.closest('[data-drag]'); if (!el) return;
  stampDragId = el.dataset.drag; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', stampDragId);
  setTimeout(() => el.classList.add('dragging'), 0);
});
$('#stamp-menu').addEventListener('dragover', (e) => {
  const el = e.target.closest('[data-drag]'); if (!el || !stampDragId) return;
  e.preventDefault();
  const from = S.stamps.findIndex((d) => d.id === stampDragId), to = S.stamps.findIndex((d) => d.id === el.dataset.drag);
  if (from < 0 || to < 0 || from === to) return;
  const r = el.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
  if ((to > from && !after) || (to < from && after)) return;     // wait until past the middle, so it doesn't flicker
  const [d] = S.stamps.splice(from, 1); S.stamps.splice(to, 0, d);
  const moving = $('#stamp-menu').querySelector(`[data-drag="${CSS.escape(stampDragId)}"]`);   // move the row itself: redrawing would end the drag
  el.parentNode.insertBefore(moving, after ? el.nextSibling : el);
});
$('#stamp-menu').addEventListener('drop', (e) => e.preventDefault());
$('#stamp-menu').addEventListener('dragend', () => { if (stampDragId) { stampDragId = null; saveStamps(); renderStampMenu(); } });
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#stamp-menu, #b-stamp')) closeStampMenu(); }, true);
window.addEventListener('blur', () => { if (!stampDragId) closeStampMenu(); });

// ---- ready-made stamps ----
// [type, [name, what is special about it, the design, what is still to be typed over: the words round it ('arc') or the first line]]
const STAMP_LIB = (() => {
  const R = STAMP_COLORS[0], B = STAMP_COLORS[1], G = STAMP_COLORS[2], K = STAMP_COLORS[3], O = '#c2570c';
  const DT = { k: 'date', f: 'MMM D, YYYY' }, DD = { k: 'date', f: 'MMM DD YYYY' }, TM = { k: 'time' }, ME = { k: 'name' }, LN = { k: 'line' }, BX = { k: 'box' }, N = { k: 'count' };
  const ask = (q, l) => ({ k: 'ask', q, ...(l ? { l } : {}) }), r = (f, ...p) => ({ p, f }), n = (row) => ({ ...row, n: true }), c = (row, col) => ({ ...row, c: col });
  const d = (color, rows, more) => ({ main: rows[0].p.filter((p) => typeof p === 'string').join('').trim() || 'Stamp', color, rows, sigLine: false, ...more }), SG = { sigLine: true, withSig: true };
  return [
  ['Received',  [
    ['Received, signed', 'Red date, your signature', d(B,[r(1,'Received'), c(r(.85,DD), R)],{border:'thin', square:true,outline:true,...SG})],
    ['Received dater', 'Company, big red date, counts up', d(B,[r(.55,'Your company'), r(.8,'Received'), c(r(.85,DD), R), n(r(.42,'No. ', N,' · By ', ME))],{border:'double', count:{pad:4}}), 'line'],
    ['Receiving check', 'Tick boxes, asks PO, signature', d(B,[r(.85,'Goods received'), c(r(.6,DD), R), n(r(.45,'PO ', ask('PO number'), ' · ', ask('Packages'), ' packages')), r(.45,BX,' Complete   ', BX,' Short   ', BX,' Damaged')],{border:'thin', square:true,...SG})],
    ['Plain', '', d(R,[r(1,'Received')])],
    ['With the date', "Today's date",d(B,[r(1,'Received'), r(.5,DT)],{border:'double'})],
    ['Date and time', 'The moment you stamp', d(R,[r(1,'Received'), r(.45,DT,' · ', TM)],{fill:true})],
    ['Received by', 'Date and your name', d(B,[r(1,'Received'), r(.5,DT), n(r(.42,'By: ', ME))])],
    ['Company round', 'Your company round the edge', d(B,[r(.8,'Received'), r(.42,DT)],{shape:'round', border:'double', arcT:'Your company', arcB:'Your town'}), 'arc'],
    ['PO and number', 'Asks for the PO, counts up', d(R,[r(1,'Received'), r(.5,'PO ', ask('PO number')), r(.45,DT,' · No. ', N)],{border:'double', count:{pad:4}})]]],
  ['Paid & invoices',  [
    ['Paid in full', 'Asks check no. and amount', d(G,[r(1,'Paid in full'), c(r(.65,DD), R), n(r(.45,'Check ', ask('Check number'), ' · $', ask('Amount')))],{border:'double', outline:true,...SG})],
    ['Accounts payable', 'Coding, approval and signature', d(K,[c(r(.7,'OK to pay'), G), n(r(.42,'PO ', ask('PO number'), ' · Account ', ask('Account'))), n(r(.42,'Amount $', ask('Amount'))), c(r(.45,DT), R)],{border:'thin', square:true,...SG})],
    ['Paid', '', d(G,[r(1,'Paid')],{spacing:.12,border:'double'})],
    ['Paid with date', "Today's date",d(R,[r(1,'Paid'), r(.45,DT)],{shape:'oval', border:'double'})],
    ['Paid by check', 'Asks for the check number', d(G,[r(1,'Paid'), r(.45,'Check no. ', ask('Check number')), r(.45,DT)])],
    ['Posted', "Today's date",d(B,[r(.9,'Posted'), r(.45,DT)],{border:'dash'})],
    ['Entered', 'Date and your name', d(B,[r(.9,'Entered'), n(r(.42,DT,' · ', ME))])],
    ['Past due', '', d(R,[r(1,'Past due')],{fill:true,shape:'octagon'})],
    ['Invoice coding', 'Asks for PO and account', d(K,[r(.6,'Invoice approval'), n(r(.42,'PO: ', ask('PO number'))), n(r(.42,'Account: ', ask('Account'))), n(r(.42,'Approved by: ', ME)), n(r(.42,'Date: ', DT))],{border:'thin', square:true})]]],
  ['Approved',  [
    ['Approved, signed', 'Signature above name and date', d(G,[r(1,'Approved'), r(.45,ME), c(r(.5,DD), R)],{border:'double', tint:true,...SG,sigAt:1})],
    ['Approval seal', 'Words round the edge, red date', d(B,[r(.8,'Approved'), c(r(.42,DD), R), n(r(.34,ME))],{shape:'seal', arcT:'Your company', arcB:'Your town'}), 'arc'],
    ['Approved', '', d(G,[r(1,'Approved')],{fill:true})],
    ['By you', 'Date and your name', d(G,[r(1,'Approved'), r(.45,ME), n(r(.42,DT))],{border:'double'})],
    ['To sign', 'Signature line above the date', d(G,[r(1,'Approved'), r(.42,DT)],{sigLine:true,sigAt:1})],
    ['Approved as noted', '', d(O,[r(.9,'Approved'), r(.55,'as noted')],{shape:'oval'})],
    ['Not approved', '', d(R,[r(.55,'Not'), r(.9,'Approved')],{shape:'octagon', border:'double'})],
    ['Yes or no', 'Tick boxes to mark', d(K,[r(.6,BX,' Approved'), r(.6,BX,' Rejected'), n(r(.4,'By ', LN))],{border:'thin'})]]],
  ['Inspection',  [
    ['Inspection report', 'Four checks, inspector, signature', d(B,[r(.8,'Inspection'), r(.42,BX,' Dimensions   ', BX,' Finish'), r(.42,BX,' Paperwork   ', BX,' Quantity'), n(r(.42,'Inspector ', ask('Inspector number'), ' · No. ', N)), c(r(.5,DD), R)],{border:'thin', square:true,count:{pad:4}, ...SG})],
    ['QC passed', 'Round, inspector and red date', d(G,[r(.42,'Quality control'), r(.95,'Passed'), c(r(.45,DD), R), n(r(.36,'Inspector ', ask('Inspector number')))],{shape:'round', border:'double', arcT:'Your company', arcB:'Quality department'}), 'arc'],
    ['Hold tag', 'Asks why, signature to release', d(O,[r(1,'Hold'), n(r(.45,'Reason: ', ask('Reason'))), c(r(.5,DD), R), n(r(.38,'Do not use until released'))],{border:'dash', tint:true,...SG})],
    ['Passed', "Today's date",d(G,[r(1,'Passed'), r(.42,DT)],{shape:'round', border:'double'})],
    ['Rejected', 'Asks for the reason', d(R,[r(1,'Rejected'), n(r(.42,ask('Reason', ['Damaged', 'Wrong size', 'No papers'])))],{fill:true})],
    ['On hold', 'Date and your name', d(O,[r(1,'On hold'), n(r(.42,ME,' · ', DT))],{border:'dash'})],
    ['Inspector seal', 'Asks for your number', d(B,[r(.95,'No. ', ask('Inspector number')), r(.38,DT)],{shape:'seal', arcT:'Inspected by'})],
    ['Material check', 'Tick boxes, PO, date, number', d(B,[r(.85,'Material check'), r(.5,BX,' Accept   ', BX,' Reject'), r(.45,'PO ', ask('PO number')), r(.42,DT,' · No. ', N)],{border:'double', count:{pad:4}})],
    ['Checked by', 'Your name', d(B,[r(.7,'Checked'), r(.42,ME)],{shape:'oval'})]]],
  ['Copy & file',  [
    ['Certified copy', 'Wording, signature, red date', d(B,[r(.8,'Certified copy'), n(r(.42,'True copy of the original')), c(r(.5,DD), R)],{border:'double', font:'serif', spacing:.08,...SG,sigAt:2})],
    ['Copy', '', d(R,[r(1,'Copy')],{spacing:.2})],
    ['File copy', '', d(B,[r(1,'File copy')],{border:'thin', square:true,outline:true})],
    ['Original', '', d(B,[r(1,'Original')],{font:'serif', border:'double', spacing:.12})],
    ['Controlled copy', 'Numbers every copy', d(R,[r(.8,'Controlled copy'), r(.5,'Copy no. ', N)],{border:'double', count:{pad:3}})],
    ['Scanned', "Today's date",d(K,[r(.8,'Scanned'), r(.45,DT)],{shape:'flag'})],
    ['Emailed', "Today's date",d(B,[r(.9,'Emailed'), r(.42,DT)],{shape:'arrow', dir:'right'})],
    ['Mailed', "Today's date",d(R,[r(.62,'Mailed'), r(.38,DT)],{shape:'round', border:'double'})]]],
  ['Status',  [
    ['Draft', '', d(K,[r(1,'Draft')],{border:'dash', spacing:.2})],
    ['Final', '', d(G,[r(1,'Final')],{border:'double', spacing:.12})],
    ['Void', '', d(R,[r(1,'Void')],{spacing:.3,border:'double'})],
    ['Confidential', '', d(R,[r(1,'Confidential')],{fill:true})],
    ['For comment', '', d(B,[r(1,'For comment')],{tint:true})],
    ['Completed', "Today's date",d(G,[r(.9,'Completed'), r(.42,DT)],{shape:'oval', border:'double'})]]],
  ['Drawings',  [
    ['Drawing release', 'Asks revision, signature', d(R,[r(.8,'Released'), n(r(.42,'For construction · Rev ', ask('Revision'))), c(r(.55,DD), B)],{border:'thin', square:true,outline:true,...SG})],
    ['For construction', "Today's date",d(G,[r(.55,'Issued for'), r(.9,'Construction'), r(.42,DT)],{border:'double'})],
    ['Not for construction', '', d(R,[r(.55,'Not for'), r(.9,'Construction')],{fill:true})],
    ['As-built', 'Your name and the date', d(B,[r(1,'As-built'), n(r(.42,'By: ', ME)), n(r(.42,DT))],{border:'thin', square:true})],
    ['Review', 'Four tick boxes', d(R,[...['Reviewed', 'Reviewed as noted', 'Revise and resubmit', 'Rejected'].map((t)=>r(.45,BX,' '+t)), n(r(.4,ME,' · ', DT))],{border:'thin', square:true})]]],
  ['Sign here',  [
    ['Sign here', '', d(R,[r(1,'Sign here')],{shape:'arrow', fill:true})],
    ['Initial here', '', d(B,[r(1,'Initial here')],{shape:'arrow', fill:true})],
    ['Date here', '', d(G,[r(1,'Date here')],{shape:'arrow', fill:true})],
    ['Signature and date', 'Your signature or a blank line', d(K,[n(r(.45,'Date: ', DT))],{...SG,sigAt:0,border:'none'})]]],
  ['Personal & school',  [
    ['Return address', 'Fill in once', d(K,[r(.7,'Your name'), n(r(.5,'123 Your Street')), n(r(.5,'Your town'))],{lower:true,font:'serif', border:'none'}), 'line'],
    ['My library', 'Your name', d(B,[r(.42,'From the library of'), r(.75,ME)],{shape:'oval', border:'double', font:'serif', lower:true})],
    ['For deposit only', 'Asks for the account number', d(B,[r(.7,'For deposit only'), n(r(.45,ask('Account number'))), n(r(.45,ME))],{border:'none'})],
    ['Great work', '', d(G,[r(.8,'Great'), r(.8,'Work!')],{shape:'seal'})],
    ['Parent signature', 'Line to sign', d(R,[r(.6,'Parent signature')],{sigLine:true,lineStyle:'plain'})],
    ['Name seal', 'Your name round the edge', d(K,[r(1,'YN')],{shape:'round', border:'double', arcT:'Your name'}), 'arc']]]];
})();
const LIB_SAMPLE = { 'PO number': '4471', 'Check number': '1052', Account: '6120', Reason: 'Damaged', 'Inspector number': '7', Amount: '1,250.00', Packages: '3', Revision: 'C', 'Account number': '000 123 456' };      // what the pictures show for a question
let libType = '';                                     // the type last looked at
function libStamp(i, j) {                             // a copy to use or change, with this person's signature and time
  const d = structuredClone(STAMP_LIB[i][1][j][2]), sig = d.withSig && (sigById(S.sigs.fav) || S.sigs.items[0]);
  if (sig) d.sigId = sig.id; else delete d.withSig;
  for (const row of d.rows) for (const p of row.p) if (p.k === 'time') p.f = snTimeFmt();
  return d;
}
function libPicture(i, j) {
  const d = libStamp(i, j), n = d.rows.length + (d.sigLine ? 1.6 : 0); d.id = 'lib'; d.next = 1;
  for (const row of d.rows) row.p = row.p.map((p) => (p.k === 'ask' ? LIB_SAMPLE[p.q] || p.q : p.k === 'name' ? noteAuthor() || 'Your name' : p));
  return stampPreviewSvg(d, 224, n > 3 || ['round', 'seal'].includes(d.shape) ? 128 : n > 1 ? 96 : 42);
}
// The faded collage along the bottom, behind the cards: hand stamps, old and new, and the prints they made
const LIB_TOOLS = [      // [width, height, drawing]; f: the body, d: the darker parts
  [120, 150, '<path class="f" d="M60 8c17 0 26 11 26 24 0 12-8 18-12 26-3 7-3 14 1 22 3 6 9 9 9 16H36c0-7 6-10 9-16 4-8 4-15 1-22-4-8-12-14-12-26C34 19 43 8 60 8z"/><path class="f" d="M12 96h96v26H12z"/><path class="d" d="M12 122h96v9H12z"/><path d="M45 60h30M43 84h34M46 20c4-5 9-6 13-6M12 109h96"/>'],
  [120, 150, '<path class="f" d="M30 14q0-8 8-8h44q8 0 8 8v34H30z"/><path class="f" d="M22 48h76v18H22z"/><path class="f" d="M14 66h92v66H88V92H32v40H14z"/><path class="d" d="M38 96h44v20H38z"/><path d="M40 18h40v18H40zM14 122h18M88 122h18M44 106h32"/>'],
  [110, 160, '<circle class="f" cx="55" cy="16" r="11"/><path class="f" d="M55 27c20 4 26 18 17 30-5 7-3 11 4 15 8 5 6 14-2 17-7 3-9 8-8 16H44c1-8-1-13-8-16-8-3-10-12-2-17 7-4 9-8 4-15-9-12-3-26 17-30z"/><path class="f" d="M34 105h42l8 14H26z"/><path class="d" d="M20 119h70v14q-35 12-70 0z"/><path d="M55 33c-9 6-9 16 0 23 9-7 9-17 0-23zM42 66q13 8 26 0M38 80q17 9 34 0M55 88v13M48 12q3-4 8-4M32 126q23 6 46 0"/>'],
  [130, 150, '<path class="f" d="M65 6c13 0 18 9 17 20l-4 26H52l-4-26C47 15 52 6 65 6z"/><path class="f" d="M44 52h42v14H44z"/><path class="f" d="M24 66h82v44H24z"/><path class="d" d="M18 110h94v12H18z"/><circle class="d" cx="16" cy="88" r="9"/><circle class="d" cx="114" cy="88" r="9"/><path d="M38 66v44M52 66v44M66 66v44M80 66v44M94 66v44M24 80h82M24 96h82"/>'],
  [110, 130, '<circle class="f" cx="55" cy="30" r="24"/><path class="f" d="M46 52h18l3 26H43z"/><path class="f" d="M18 78h74v18q0 6-6 6H24q-6 0-6-6z"/><path class="d" d="M22 102h66v8H22z"/><path d="M40 26q3-12 14-13M43 64h24M18 88h74"/>'],
  [170, 130, '<path class="f" d="M20 104h130v14H20z"/><path class="f" d="M34 104V60q0-22 24-24l84-20q12-2 13 7 0 7-10 10L78 52v52z"/><path class="d" d="M88 84h36v8H88zM94 66h24v18H94z"/><circle cx="56" cy="62" r="9"/><path d="M106 66V48M46 104V84M62 104V84M130 22l5 14"/>'],
  [150, 110, '<circle class="f" cx="75" cy="16" r="11"/><path class="f" d="M69 26h12v14H69z"/><path class="f" d="M14 40h122v14H14z"/><path class="d" d="M18 54h114q-10 44-57 44T18 54z"/><path d="M34 62q8 24 41 26 33-2 41-26M14 47h122"/>'],
  [80, 160, '<path class="f" d="M40 6l10 10-10 12-10-12z"/><path class="f" d="M34 27h12c-3 8 10 12 8 26-1 10-8 14-6 26l4 22H28l4-22c2-12-5-16-6-26-2-14 11-18 8-26z"/><path class="f" d="M22 101h36v10H22z"/><path class="d" d="M16 111h48v18H16z"/><path d="M30 44q10 8 20 0M30 58q10 6 20 0M32 78h16M40 84v14M22 120h36"/>'],
  [150, 90, '<path class="f" d="M14 46h122v30q0 6-6 6H20q-6 0-6-6z"/><path class="f" d="M26 8h118l-8 34H18z"/><path class="d" d="M26 50h98v14H26z"/><path d="M36 16h96l-4 18H30zM14 70h122"/>'],
  [100, 140, '<path class="f" d="M28 20q0-14 22-14t22 14v48H28z"/><path class="f" d="M20 68h60v14H20z"/><path class="f" d="M12 82h76v30q0 8-8 8H20q-8 0-8-8z"/><path class="d" d="M20 120h60v8H20z"/><path d="M38 24v34M50 22v36M62 24v34M26 92h48v16H26z"/>']];
const LIB_PRINTS = [['pdFU', { shape: 'seal', arcT: 'Fast. Free.', arcB: 'For U.' }], ['Approved', { shape: 'octagon', border: 'double', font: 'narrow', spacing: 0.05 }], ['VOID', { border: 'double', spacing: 0.3 }], ['Top secret', { border: 'thin', square: true, outline: true }], ['Fragile', {}],
  ['Done', { shape: 'round', border: 'double', arcT: 'Checked twice', arcB: 'No paper' }], ['Urgent', { border: 'dash' }], ['Filed', { shape: 'flag' }], ['With care', { shape: 'oval', border: 'double' }], ['Rush', { shape: 'arrow', dir: 'right' }]];
const LIB_ART = [        // [print or tool, which one, middle x, middle y, height, turned]
  ['print', 0, 158, 100, 164, -12], ['print', 2, 322, 42, 48, 5], ['print', 3, 362, 190, 38, -5], ['print', 1, 575, 106, 116, -8], ['print', 4, 764, 32, 40, 5], ['print', 6, 728, 192, 40, -4], ['print', 5, 868, 118, 154, 13], ['print', 8, 1000, 38, 56, -7], ['print', 7, 1004, 196, 42, 5], ['print', 9, 44, 196, 42, -10],
  ['ink', 0, 262, 82, 1.1, 20], ['ink', 0, 664, 152, 0.9, 140], ['ink', 0, 934, 26, 0.8, 60], ['ink', 0, 462, 24, 0.8, 200],
  ['tool', 0, 42, 90, 122, -10], ['tool', 2, 262, 160, 112, 6], ['tool', 1, 403, 108, 100, -14], ['tool', 8, 494, 205, 56, -5], ['tool', 4, 624, 192, 84, 4], ['tool', 3, 748, 118, 90, 10], ['tool', 7, 962, 118, 112, -8], ['tool', 9, 1030, 118, 98, 9], ['tool', 5, 322, 118, 68, -4],
  ['hit', 0, 32, 22, 1.4, -10]];
function drawLibArt() {
  // always the same size along the bottom, behind the cards; less of it, or none, where the list of types needs the room
  const el = $('#lb-art'), room = $('#dlg-stamplib').getBoundingClientRect().bottom - $('#lb-nav').lastElementChild.getBoundingClientRect().bottom - 10;
  el.hidden = room < 120 || $('#lb-list').clientWidth < 600; if (el.hidden) return;
  el.style.height = Math.min(208, room) + 'px';
  if (el.firstChild) return;
  const svg = (x, y, r, w, h, inner, box, cls) => `<g transform="translate(${x} ${y}) rotate(${r})"><svg class="${cls}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" viewBox="${box}">${inner}</svg></g>`;
  let out = '';
  for (const [kind, i, x, y, h, r] of LIB_ART) {
    if (kind === 'tool') { const [w0, h0, g] = LIB_TOOLS[i]; out += svg(x, y, r, h * w0 / h0, h, g, `0 0 ${w0} ${h0}`, 'tool'); continue; }
    if (kind === 'ink') { out += `<path class="ink" transform="translate(${x} ${y}) rotate(${r}) scale(${h})" d="M0-9c4-3 7 1 6 4 4-1 9 1 7 5-1 4-6 2-7 4 1 5-3 8-6 5-2-2-1-4-4-3-5 2-9-2-7-6 1-3 5-1 6-4 0-3 2-4 5-5zM15-10a2 2 0 1 0 .1 0zM19 5a1.400 1.400 0 1 0 .1 0zM-13 10a1.700 1.700 0 1 0 .1 0zM10 16a1.200 1.200 0 1 0 .1 0z"/>`; continue; }
    if (kind === 'hit') { out += `<path class="hit" transform="translate(${x} ${y}) rotate(${r}) scale(${h})" d="M-9 0l-7-3M-7-7l-5-6M9 0l7-3M7-7l5-6"/>`; continue; }
    const [t, o] = LIB_PRINTS[i], it = { kind: 'stamp', x: 0, y: 0, ...stampFromDesign({ id: 'art', main: t, rows: [{ p: [t], f: 1 }], lower: t === 'pdFU', worn: 45, ...o, color: '#123456' }), tex: 7 + i }; it.h = 100; it.w = 100 * stampAspect(it);
    out += svg(x, y, r, h * it.w / 100, h, itemSvg(it, 1, true).replaceAll('#123456', 'currentColor'), `0 0 ${it.w} 100`, 'print');
  }
  el.innerHTML = `<svg viewBox="0 0 1060 220" preserveAspectRatio="xMidYMin slice" width="100%" height="100%">${out}</svg>`;
}
addEventListener('resize', () => { if ($('#dlg-stamplib').open) drawLibArt(); });
function openStampLib() { drawStampLib(); if (!$('#dlg-stamplib').open) $('#dlg-stamplib').showModal(); drawLibArt(); $('#lb-nav .on').focus(); }
function drawStampLib() {
  const nav = (t, n, count) => `<button type="button" data-t="${esc(t)}" class="${t === libType ? 'on' : ''}"${t === libType ? ' aria-current="true"' : ''}>${esc(n)}<i>${count}</i></button>`;
  $('#lb-nav').innerHTML = nav('', 'All', STAMP_LIB.reduce((a, [, l]) => a + l.length, 0)) + STAMP_LIB.map(([t, l]) => nav(t, t, l.length)).join('');
  $('#lb-list').innerHTML = STAMP_LIB.map(([t, l], i) => (libType && t !== libType ? '' : `<h3>${esc(t)}</h3><div class="lb-grid">` + l.map(([name, note], j) =>
    `<div class="lb-card" data-i="${i}" data-j="${j}"><button type="button" class="pv" data-act="open" aria-label="Open ${esc(name)} in the editor">${libPicture(i, j)}</button><div class="tx"><b>${esc(name)}</b><span>${esc(note || 'Just the words')}</span></div>` +
    '<div class="bt"><button type="button" class="primary" data-act="use">Use it</button><button type="button" data-act="open">Open in editor</button></div></div>').join('') + '</div>')).join('');
  $('#lb-list').scrollTop = 0; if ($('#dlg-stamplib').open) drawLibArt();
}
$('#lb-nav').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { libType = b.dataset.t; drawStampLib(); $('#lb-nav .on').focus(); } };
$('#lib-close').onclick = () => $('#dlg-stamplib').close();
$('#lb-list').onclick = (e) => {
  const b = e.target.closest('[data-act]'), card = b?.closest('.lb-card'); if (!card) return;
  const { i, j } = card.dataset, fill = STAMP_LIB[i][1][j][3], d = libStamp(i, j), noName = stampHas(d, 'name') && !noteAuthor(), use = b.dataset.act === 'use';
  $('#dlg-stamplib').close();
  if (use && !fill && !noName) {                      // as it is: the same one again when it is already among the stamps
    const like = (o) => { const { id, h, sigId, withSig, ...x } = o; return JSON.stringify(Object.entries(x).sort()) + !!withSig; }, had = S.stamps.find((o) => like(o) === like(d)); if ($('#dlg-stampnew').open) $('#dlg-stampnew').close();
    if (had) { setCurStamp(had.id); if (S.pdf) setTool('stamp'); } else if (!addStamp(d)) return;
    if (S.pdf) viewer.focus(); status(S.pdf ? 'Click where the stamp goes. It is in your Stamp menu from now on.' : 'The stamp is in your Stamp menu. Open a PDF to use it.', 6000); return;
  }
  d.id = 's' + Date.now().toString(36); openStampCreator(d, true);
  if (fill === 'arc') { snTab('adv'); snPane('shape'); const el = $('#sn-arcT'); el.focus(); el.select(); } else if (fill) { snTab('adv'); const ed = $('#sn-rows .sn-ed'); ed.focus(); getSelection().selectAllChildren(ed); }
  $('#sn-err').classList.toggle('tip', !!fill || use);
  if (fill) $('#sn-err').textContent = `Type your own over "${(fill === 'arc' ? d.arcT : d.rows[0].p[0])}", then Save and use`; else if (use) { $('#sn-err').textContent = 'Type your name first'; snAskName(); }
};
// ---- stamp creator ----
// `creating` is the design being made: its lines are always rows here. The controls change it, snShow() shows it.
let creating = null, snSize = 0, snSizeSet = false, snOn = 0, snPic = null, snBmp = null;      // snSize: the height a one-line stamp of this size has; snOn: the line in use; snPic: the picture as kept { key, img, a }, snBmp: the one just picked, as it was
const customSwatch = (id) => `<label class="swatch custom" title="Any colour"><input type="color" id="${id}" aria-label="Any colour"><span>+</span></label>`;
const snSwatches = (id) => STAMP_COLORS.map((c) => `<button type="button" class="swatch" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('') + customSwatch(id);
$('#sn-colors').innerHTML = snSwatches('sn-color-any'); $('#sn-colors2').innerHTML = snSwatches('sn-color-any2');
const snTimeFmt = () => { try { return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ? 'h:mm A' : 'HH:mm'; } catch (e) { return 'h:mm A'; } };      // as this computer writes it
const snRadio = (name, v) => { const f = $('#stamp-new-form'); if (v !== undefined) { const el = f.querySelector(`input[name="${name}"][value="${v}"]`); if (el) el.checked = true; return v; } return f.querySelector(`input[name="${name}"]:checked`)?.value; };
const SN_SIZES = [['Extra large', 1.4], ['Large', 1], ['Medium', 0.75], ['Small', 0.5], ['Tiny', 0.36]];
// Ready-made looks: what each one sets; everything else about the stamp stays
const LOOK_KEYS = ['shape', 'dir', 'fill', 'tint', 'border', 'square', 'outline', 'font', 'spacing'];
const LOOKS = [['Plain', {}], ['Double border', { border: 'double' }], ['Solid', { fill: true }], ['Round', { shape: 'round', border: 'double' }], ['Oval', { shape: 'oval', border: 'double' }],
  ['Arrow', { shape: 'arrow', fill: true }], ['Stop sign', { shape: 'octagon', fill: true }], ['Classic', { border: 'double', font: 'serif', spacing: 0.12 }], ['Outline', { border: 'thin', square: true, outline: true }]];
const lookVal = (d, k) => (k === 'border' ? d.border || 'single' : k === 'font' ? d.font || 'sans' : k === 'dir' ? '' : d[k] || (k === 'shape' ? 'box' : false));
const hasLook = (d, look) => !d.pic && LOOK_KEYS.every((k) => lookVal(d, k) === lookVal(look, k));
function openStampCreator(d, fresh = false) {       // fresh: d is a ready-made one, to make a new stamp from
  creating = d ? structuredClone(d) : { id: 's' + Date.now().toString(36), main: '', sigLine: false, withSig: false, color: STAMP_COLORS[0] };
  const c = creating;
  if (c.dbl && !c.border) c.border = 'double';
  c.rows = c.pic ? [{ p: [''], f: 1 }] : stampRows(c); c.next = d && !fresh ? nextNumber(d.id) : 1;
  for (const k of ['dbl', 'date', 'time', 'bigDate', 'dateColor', 'extra', 'extraLower']) delete c[k];      // they are rows now
  snPic = c.pic ? { key: c.pic, img: c.img, a: c.picA || 1 } : null; snBmp = null; snOn = 0; snSaved = null;
  snSizeSet = !!c.h;
  snSize = c.h ? c.h * STAMP_H1 / stampLayout(stampFromDesign(d, false)).hu : stampDefaultH();
  $('#sn-title').textContent = d && !fresh ? 'Change stamp' : 'New stamp'; $('#sn-lib').hidden = d && !fresh; $('#sn-shared').hidden = !!d; $('#sn-lib span').textContent = fresh ? 'Back to ready-made stamps' : 'Ready-made stamps';
  $('#sn-sig').innerHTML = '<option value="">Nothing (sign on paper)</option>' +
    S.sigs.items.map((g) => `<option value="${esc(g.id)}">My signature: ${esc(g.name)}${g.id === S.sigs.fav ? ' ★' : ''}</option>`).join('');
  $('#sn-sig').value = c.withSig ? (sigById(c.sigId) || sigById(S.sigs.fav) || S.sigs.items[0] || {}).id || '' : '';
  $('#sn-del').style.display = d && !fresh && S.stamps.length > 1 ? '' : 'none';
  $('#sn-err').textContent = ''; $('#sn-err').classList.remove('tip');
  // simple enough for the Simple tab: a word, maybe a date under it, one of the looks
  const plain = c.pic || (!c.sigLine && !c.arcT && !c.arcB && !c.rot && !c.tilt && !(c.ink < 1) && c.rows.length < 3 && c.rows[0].p.every((p) => typeof p === 'string') && (!c.rows[1] || snJustDate(c.rows[1])) && LOOKS.some(([, l]) => hasLook(c, l)));
  snTab(plain ? 'simple' : 'adv'); snPane(c.pic ? 'finish' : 'lines');
  snDrawMain(); snDrawRows(); $('#sn-f-sig').open = !!c.sigLine;
  for (const k of ['arcT', 'arcB']) $('#sn-' + k).value = c[k] || '';
  $('#sn-rot-num').value = c.rot || 0;
  snShow();
  if (!$('#dlg-stampnew').open) $('#dlg-stampnew').showModal();
  if (!c.pic) snFocus(plain ? $('#sn-main') : $('#sn-rows .sn-ed'));
}
const snJustDate = (row) => row.p.length === 1 && row.p[0].k === 'date';
function snTab(t) { snRadio('sn-tab', t); $('#dlg-stampnew').classList.toggle('adv', t === 'adv'); snPop(null); }
function snPane(t) { snRadio('sn-pane', t); for (const p of $('#dlg-stampnew').querySelectorAll('.sn-pane')) p.hidden = p.dataset.pane !== t; snPop(null); }
const snItem = () => stampFromDesign(creating, false);
const snH = () => stampHFor(snItem(), snSize);

// ---- typing a line: words, with the parts that fill themselves in as blue chips ----
function snDraw(ed, row) {
  ed.replaceChildren(...row.p.flatMap((p) => {
    if (typeof p === 'string') return p ? [document.createTextNode(p)] : [];
    const b = document.createElement('span'); b.className = 'chip'; b.contentEditable = 'false'; b.dataset.p = JSON.stringify(p); b.textContent = snChip(p); b.title = 'Click to change or remove'; b.setAttribute('role', 'button');
    return [document.createTextNode('\u200b'), b, document.createTextNode('\u200b')];      // (somewhere for the cursor to stand)
  }));
}
const snChip = (p) => (p.k === 'date' ? fmtDate(p.f) : p.k === 'time' ? fmtTime(p.f) : p.k === 'name' ? noteAuthor() || 'My name' : p.k === 'page' ? 'Page no.' : p.k === 'ask' ? '? ' + p.q : p.k === 'count' ? 'No. ' + stampPart(p, 0, { num: creating.next, pad: creating.count?.pad }) : PART_NAMES[p.k]);
function snRead(ed) {
  const out = [];
  const walk = (n) => { for (const x of n.childNodes) {
    if (x.dataset?.p) out.push(JSON.parse(x.dataset.p));
    else if (x.nodeType === 3) { const t = x.data.replace(/\u200b/g, '').replace(/[\s\u00a0]+/g, ' '); if (t) { if (typeof out.at(-1) === 'string') out[out.length - 1] += t; else out.push(t); } }
    else walk(x);
  } };
  walk(ed);
  let room = 80; return out.map((p) => { if (typeof p !== 'string') return p; const t = p.slice(0, room); room -= t.length; return t; }).filter((p) => p !== '');
}
function snFocus(ed) { if (!ed) return; ed.focus({ preventScroll: true }); const s = getSelection(); s.selectAllChildren(ed); s.collapseToEnd(); }
// The order of the lines, with the signature line among them ('sig'); it is last unless creating.sigAt says how many are above it
const snOrder = () => { const l = creating.rows.map((_, i) => i); if (creating.sigLine) l.splice(creating.sigAt ?? l.length, 0, 'sig'); return l; };
function snReorder(l) {
  const on = creating.rows[snOn], at = l.indexOf('sig'), rows = l.filter((i) => i !== 'sig').map((i) => creating.rows[i]);
  creating.rows = rows; snOn = Math.max(0, rows.indexOf(on)); snSaved = null;
  if (at >= 0) snSigAt(at);
  snDrawMain(); snDrawRows(); snShow();
}
const snSigAt = (n) => { if (n < creating.rows.length) creating.sigAt = n; else delete creating.sigAt; };
const snPutRow = (at, r) => { if (creating.sigAt !== undefined && at <= creating.sigAt) creating.sigAt++; creating.rows.splice(at, 0, r); };
const snCutRow = (i) => { creating.rows.splice(i, 1); if (creating.sigAt !== undefined) snSigAt(creating.sigAt - (i < creating.sigAt ? 1 : 0)); };
// the signature line's own row
function snDrawSig() {
  const box = $('#sn-rows'), c = creating; let el = box.querySelector('.sig');
  if (!c.sigLine) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'sn-line sig'; el.tabIndex = 0; el.setAttribute('aria-label', 'Signature line. Alt and the arrow keys move it'); el.innerHTML = '<span class="grip" title="Drag to reorder (or Alt + ↑ ↓)">⠿</span><span class="sigt"><b>Signature line</b><i></i></span><button type="button" class="opt" data-act="sigopt">Options</button><button type="button" class="rm" data-act="sigrm" title="Remove this line" aria-label="Remove the signature line">✕</button>'; }
  el.querySelector('i').textContent = c.withSig ? 'your signature' : 'to sign by hand';
  const at = box.querySelectorAll('.sn-line:not(.sig)')[c.sigAt ?? c.rows.length] || null; if (el.parentNode !== box || el.nextElementSibling !== at) box.insertBefore(el, at);
}
const snEdRow = (ed) => (ed.id === 'sn-main' ? 0 : +ed.closest('.sn-line').dataset.i);
const snDrawMain = () => snDraw($('#sn-main'), creating.rows[0]);
function snDrawRows() {
  const one = creating.rows.length < 2;
  $('#sn-rows').innerHTML = creating.rows.map((r, i) => `<div class="sn-line" data-i="${i}"><span class="grip" title="Drag to reorder (or Alt + ↑ ↓)">⠿</span><div class="sn-ed" contenteditable="plaintext-only" role="textbox" aria-label="Line ${i + 1}" spellcheck="false" data-hint="${i ? 'Type here' : 'e.g. RECEIVED'}"></div>` +
    `<select aria-label="Size of line ${i + 1}" title="Size">${(SN_SIZES.some(([, f]) => f === (r.f || 1)) ? SN_SIZES : [...SN_SIZES, ['Own', r.f]]).map(([n, f]) => `<option value="${f}"${f === (r.f || 1) ? ' selected' : ''}>${n}</option>`).join('')}</select>` +
    `<button type="button" class="dot" data-act="col" title="Colour of this line" aria-label="Colour of line ${i + 1}"></button><button type="button" class="B" data-act="bold" title="Bold" aria-label="Line ${i + 1} bold">B</button><button type="button" class="rm" data-act="rm" title="Remove this line" aria-label="Remove line ${i + 1}"${one ? ' disabled' : ''}>✕</button></div>`).join('');
  $('#sn-rows').querySelectorAll('.sn-ed').forEach((ed, i) => snDraw(ed, creating.rows[i]));
}
// what was typed goes into the design; the same line in the other tab follows
$('#stamp-new-form').addEventListener('input', (e) => {
  const ed = e.target.closest?.('.sn-ed'); if (!ed) return;
  const i = snEdRow(ed); creating.rows[i].p = snRead(ed); $('#sn-err').textContent = '';
  if (ed.id === 'sn-main') { const o = $('#sn-rows .sn-ed'); if (o) snDraw(o, creating.rows[0]); } else if (!i) snDrawMain();
  snShow();
});
$('#stamp-new-form').addEventListener('focusin', (e) => { const l = e.target.closest?.('.sn-line:not(.sig)'); if (l) { snOn = +l.dataset.i; snMark(); } });
const snStep = (what, by) => { const l = snOrder(), a = l.indexOf(what), b = a + by; if (a < 0 || b < 0 || b >= l.length) return; [l[a], l[b]] = [l[b], l[a]]; snReorder(l); };
$('#stamp-new-form').addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.closest?.('.sig')) { e.preventDefault(); snStep('sig', e.key === 'ArrowUp' ? -1 : 1); $('#sn-rows .sig')?.focus(); return; }
  const ed = e.target.closest?.('.sn-ed'); if (!ed || e.isComposing) return;
  if (e.key === 'Enter') { e.preventDefault(); if (ed.id === 'sn-main') $('#sn-ok').click(); else snAddRow(snEdRow(ed) + 1); return; }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && ed.id !== 'sn-main') { const i = snEdRow(ed), to = i + (e.key === 'ArrowUp' ? -1 : 1); e.preventDefault(); snStep(i, to - i); snFocus($('#sn-rows').querySelectorAll('.sn-ed')[snOn]); }
  if ((e.ctrlKey || e.metaKey) && /^[biu]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'b' && ed.id !== 'sn-main') snBold(snEdRow(ed)); }
});
// where the cursor was in a line, for "Add to this line" (clicking a button takes it away)
let snSaved = null;
document.addEventListener('selectionchange', () => { const s = getSelection(), ed = s.rangeCount && s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement)?.closest?.('#sn-rows .sn-ed'); if (ed) snSaved = { ed, r: s.getRangeAt(0).cloneRange() }; });
function snAddRow(at = creating.rows.length, p = ['']) {
  if (creating.rows.length >= 12) { $('#sn-err').textContent = 'Twelve lines is the most a stamp can have.'; return; }
  snPutRow(at, { p, f: at ? 0.5 : 1 }); snOn = at; snDrawMain(); snDrawRows(); snShow(); snFocus($('#sn-rows').querySelectorAll('.sn-ed')[at]);
}
function snBold(i) { const r = creating.rows[i]; if (r.n) delete r.n; else r.n = true; snShow(); }
$('#sn-add').onclick = () => snAddRow();
// which signature goes on the line: each one is shown, and the one pointed at is tried on the stamp
$('#sn-sigbtn').onclick = (e) => {
  const opts = [null, ...S.sigs.items], m = snPop(e.currentTarget, opts.map((g) => `<button type="button" class="it sgi${(g?.id || '') === (creating.withSig ? creating.sigId : '') ? ' on' : ''}" data-sig="${esc(g?.id || '')}">${g ? snSigPic(g) : '<span class="sgp"></span>'}<span>${g ? esc(g.name) + (g.id === S.sigs.fav ? ' ★' : '') : 'Nothing (sign on paper)'}</span></button>`).join('')); if (!m) return;
  for (const b of m.querySelectorAll('button')) b.onpointerenter = b.onfocus = () => snPreview({ ...creating, sigId: b.dataset.sig, withSig: !!b.dataset.sig });
  m.onpointerleave = () => snPreview(creating);
  m.onclick = (ev) => { const b = ev.target.closest('[data-sig]'); if (!b) return; if (b.dataset.sig) creating.sigId = b.dataset.sig; else delete creating.sigId; $('#sn-sig').value = b.dataset.sig; snPop(null); snShow(); $('#sn-sigbtn').focus(); };
  (m.querySelector('.on') || m.querySelector('button')).focus();
};
$('#sn-rows').addEventListener('change', (e) => { const l = e.target.closest('.sn-line'); if (l && !l.classList.contains('sig') && e.target.matches('select')) { creating.rows[+l.dataset.i].f = +e.target.value; snShow(); } });
$('#sn-rows').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip'), b = e.target.closest('[data-act]'), l = e.target.closest('.sn-line'); if (!l) return;
  if (b?.dataset.act === 'sigrm') { creating.sigLine = false; delete creating.sigAt; snShow(); return; }
  if (b?.dataset.act === 'sigopt') { $('#sn-f-sig').open = true; $('#sn-linestyle').focus(); $('#sn-f-sig').scrollIntoView({ block: 'nearest' }); return; }
  if (l.classList.contains('sig')) return;
  const i = +l.dataset.i; snOn = i; snMark();
  if (chip) { snChipMenu(chip); return; }
  if (b?.dataset.act === 'bold') snBold(i);
  if (b?.dataset.act === 'rm' && creating.rows.length > 1) { snCutRow(i); snOn = Math.max(0, i - 1); snSaved = null; snDrawMain(); snDrawRows(); snShow(); snFocus($('#sn-rows').querySelectorAll('.sn-ed')[snOn]); }
  if (b?.dataset.act === 'col') {
    const m = snPop(b, `<div class="sw"><button type="button" class="same" data-c="">Same as the stamp</button>${snSwatches('sn-line-any')}</div>`); if (!m) return;
    const set = (c) => { if (c) creating.rows[i].c = c; else delete creating.rows[i].c; snShow(); };
    m.onclick = (ev) => { const q = ev.target.closest('[data-c]'); if (q) { set(q.dataset.c); snPop(null); } };
    m.querySelector('input').oninput = (ev) => { ev.stopPropagation(); set(ev.target.value); };
  }
});
$('#sn-main').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) { snOn = 0; snChipMenu(c); } });
// drag a line by its dots
$('#sn-rows').addEventListener('pointerdown', (e) => {
  const g = e.target.closest('.grip'); if (!g || e.button) return;
  e.preventDefault(); const l = g.closest('.sn-line'), box = $('#sn-rows'); l.classList.add('dragging'); snPop(null);
  const move = (ev) => { for (const o of box.querySelectorAll('.sn-line:not(.dragging)')) { const r = o.getBoundingClientRect(), before = l.compareDocumentPosition(o) & 2; if (before && ev.clientY < r.top + r.height / 2) { box.insertBefore(l, o); return; } if (!before && ev.clientY > r.top + r.height / 2) { box.insertBefore(l, o.nextSibling); return; } } };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); l.classList.remove('dragging'); const now = [...box.children].map((x) => (x.classList.contains('sig') ? 'sig' : +x.dataset.i)); if (now.join() !== snOrder().join()) snReorder(now); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
// ---- the small menus: what to add, a chip's own choices, a line's colour ----
function snPop(by, html = '') {
  const m = $('#sn-pop'), same = m.by === by && !m.hidden; if (!m.hidden && m.by?.id === 'sn-sigbtn') snPreview(creating);
  m.hidden = true; m.onclick = m.oninput = m.onpointerleave = null; m.by = null;
  if (!by || same) return null;
  m.innerHTML = html; m.hidden = false; m.by = by;
  const r = by.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = clamp(r.left, 8, innerWidth - w - 8) + 'px'; m.style.top = Math.max(8, r.bottom + 6 + h > innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 8)) + 'px';
  return m;
}
$('#dlg-stampnew').addEventListener('pointerdown', (e) => { const m = $('#sn-pop'); if (!m.hidden && !m.contains(e.target) && !m.by?.contains(e.target)) snPop(null); });
$('#dlg-stampnew').addEventListener('scroll', (e) => { if (!$('#sn-pop').contains(e.target)) snPop(null); }, true);
$('#sn-pop').addEventListener('keydown', (e) => { if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || !e.target.matches('.it')) return; e.preventDefault(); const l = [...$('#sn-pop').querySelectorAll('.it')]; l[(l.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); });
$('#dlg-stampnew').addEventListener('cancel', (e) => { if (!$('#sn-pop').hidden) { e.preventDefault(); snPop(null); } });
const snIco = (d) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const SN_PARTS = [['date', 'Date', 'The day you stamp', '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'], ['time', 'Time', 'When you stamp', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'],
  ['name', 'My name', '', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'], ['file', 'File name', '', '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>'], ['page', 'Page number', 'Of the page the stamp is on', '<path d="M9 4L7 20M17 4l-2 16M4 9h16M4 15h16"/>'], ['pages', 'Total pages', '', '<path d="M8 3h11v14H8zM5 7v14h11"/>'],
  ['ask', 'Ask me when I stamp', 'Type it, or pick from your own list', '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M9.800 9a2.200 2.200 0 1 1 2.900 2c-.6.3-.7.6-.7 1.100"/>'], ['count', 'Counting number', 'Goes up each time: 0001, 0002…', '<path d="M4 19h4v-5h4V9h4V4h4"/>'],
  ['line', 'Blank line', 'To write on', '<path d="M4 18h16"/>'], ['box', 'Tick box', '', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>'], ['logo', 'Logo or picture', 'As big as the line is', '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M4 18l6-5 4 3 3-3 4 4"/>']];
$('#sn-addto').onclick = (e) => {
  const m = snPop(e.currentTarget, SN_PARTS.map(([k, n, d, i]) => `<button type="button" class="it" data-k="${k}">${snIco(i)}<span>${n}${d ? `<small>${d}</small>` : ''}</span></button>`).join('')); if (!m) return;
  m.onclick = (ev) => { const b = ev.target.closest('[data-k]'); if (!b) return; snPop(null);
    if (b.dataset.k === 'logo') { $('#sn-logo-file').click(); return; }
    if (b.dataset.k === 'count') creating.count ||= { pad: 4 };
    { snInsert({ k: b.dataset.k, ...(b.dataset.k === 'ask' ? { q: 'Question' } : {}), ...(b.dataset.k === 'date' ? { f: 'MMM D, YYYY' } : b.dataset.k === 'time' ? { f: snTimeFmt() } : {}) }); } };
};
function snInsert(p) {
  const ed = $('#sn-rows').querySelectorAll('.sn-ed')[snOn] || $('#sn-rows .sn-ed'), i = snEdRow(ed); if (!ed) return;
  const mark = '\u0001', at = snSaved?.ed === ed && ed.contains(snSaved.r.startContainer) ? snSaved.r : null;      // the place in the line, else its end
  if (at) { at.deleteContents(); at.insertNode(document.createTextNode(mark)); } else ed.append(mark);
  const out = [];
  for (const q of snRead(ed)) { if (typeof q !== 'string' || !q.includes(mark)) { out.push(q); continue; } const [a, b] = q.split(mark); if (a) out.push(/[\p{L}\p{N}:,]$/u.test(a) ? a + ' ' : a); else if (typeof out.at(-1) === 'object') out.push(' '); out.push(p); if (b) out.push(/^[\p{L}\p{N}]/u.test(b) ? ' ' + b : b); }
  creating.rows[i].p = out; snDraw(ed, creating.rows[i]); if (!i) snDrawMain();
  snShow(); snFocus(ed);
  if (p.k === 'ask') snChipMenu([...ed.querySelectorAll('.chip')].filter((x) => JSON.parse(x.dataset.p).k === 'ask').at(-1), true); else if (p.k === 'name' && !noteAuthor()) snChipMenu([...ed.querySelectorAll('.chip')].find((x) => JSON.parse(x.dataset.p).k === 'name'));
}
// a picture in a line: one per stamp
$('#sn-logo-file').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const keep = [snPic, snBmp]; try { snBmp = await createImageBitmap(f); } catch (err) { $('#sn-err').textContent = 'That picture could not be read. Use a PNG or JPG.'; return; }
  snPic = null; $('#sn-white').checked = true; snMakePic(); const got = snPic; [snPic, snBmp] = keep; if (!got) return;
  const has = creating.logo && creating.rows.some((r) => r.p.some((p) => p.k === 'logo')); creating.logo = { key: got.key, img: got.img, a: got.a };
  if (has) { snShow(); return; }
  const own = !creating.rows[snOn]?.p.some((p) => typeof p !== 'string' || p.trim());      // in an empty line: that line, and a good size
  if (own) creating.rows[snOn].f = 1.4;
  snInsert({ k: 'logo' }); if (own) { snDrawRows(); }
};
function snChipMenu(chip, fresh) {
  const ed = chip.closest('.sn-ed'), i = snEdRow(ed), p = JSON.parse(chip.dataset.p), fmts = p.k === 'date' ? stampDateFmts().map((f) => [f, fmtDate(f)]) : p.k === 'time' ? TIME_FMTS.map((f) => [f, fmtTime(f)]) : [];
  const m = snPop(chip, (p.k === 'name' ? `<label class="nm">My name <input type="text" id="sn-name" maxlength="60" autocomplete="off" value="${esc(noteAuthor())}"></label>` : '') + (p.k === 'ask' ? `<label class="nm">What to ask <input type="text" id="sn-q" maxlength="40" autocomplete="off" value="${esc(p.q)}"></label><label class="nm">Answers to pick from <small>One on each line. Leave empty to type the answer</small><textarea id="sn-ql" rows="4" spellcheck="false">${esc((p.l || []).join('\n'))}</textarea></label><button type="button" class="it" data-done="1">Done</button>`
    : p.k === 'count' ? `<label class="nm">Next number <input type="number" id="sn-cn" min="0" max="999999999" value="${creating.next}"></label><label class="nm">Digits <select id="sn-cp">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === (creating.count?.pad || 1) ? ' selected' : ''}>${'1'.padStart(n, '0')}</option>`).join('')}</select></label><label class="nm">Goes up <select id="sn-ce"><option value="">each time I stamp</option><option value="1"${creating.count?.each ? ' selected' : ''}>on every page I stamp</option></select></label>` : p.k === 'logo' ? '<button type="button" class="it" data-other="1">Choose another…</button>' : '') + fmts.map(([f, t]) => `<button type="button" class="it${f === p.f ? ' on' : ''}" data-f="${f}">${t}</button>`).join('') + '<button type="button" class="it rm" data-rm="1">Remove</button>'); if (!m) return;
  const redraw = () => { creating.rows[i].p = snRead(ed); snDrawMain(); snDrawRows(); snShow(); };
  m.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.done) { snPop(null); snFocus($('#sn-rows').querySelectorAll('.sn-ed')[i]); return; }
    if (b.dataset.other) { snPop(null); $('#sn-logo-file').click(); return; }
    if (b.dataset.rm) chip.remove(); else chip.dataset.p = JSON.stringify({ ...p, f: b.dataset.f });
    snPop(null); redraw();
  };
  const q = m.querySelector('#sn-q');
  if (q) {
    const ql = m.querySelector('#sn-ql'), set = (e) => { e.stopPropagation(); const l = [...new Set(ql.value.split('\n').map((t) => t.trim().slice(0, 60)).filter(Boolean))].slice(0, 40); chip.dataset.p = JSON.stringify({ k: 'ask', q: q.value.trim() || 'Question', ...(l.length ? { l } : {}) }); chip.textContent = snChip(JSON.parse(chip.dataset.p)); creating.rows[i].p = snRead(ed); if (!i && ed.id !== 'sn-main') snDrawMain(); snShow(); };
    q.oninput = ql.oninput = set; q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); snPop(null); snFocus(ed); } };
    q.focus(); if (fresh) q.select();
  }
  if (p.k === 'count') m.oninput = (e) => {
    e.stopPropagation(); const n = Math.floor(+m.querySelector('#sn-cn').value), each = !!m.querySelector('#sn-ce').value; if (Number.isFinite(n) && n >= 0) creating.next = Math.min(n, 999999999);
    creating.count = { pad: +m.querySelector('#sn-cp').value, ...(each ? { each } : {}) }; for (const c of $('#dlg-stampnew').querySelectorAll('.chip')) c.textContent = snChip(JSON.parse(c.dataset.p)); snShow();
  };
  const nm = m.querySelector('#sn-name');
  if (nm) { nm.focus(); nm.select(); nm.oninput = (e) => { e.stopPropagation(); saveJson(AUTHOR_KEY, nm.value.trim()); saveJson(AUTHOR_ASKED_KEY, true); for (const c of $('#dlg-stampnew').querySelectorAll('.chip')) c.textContent = snChip(JSON.parse(c.dataset.p)); snShow(); }; nm.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); snPop(null); snFocus(ed.isConnected ? ed : $('#sn-rows .sn-ed')); } }; }
}
// ---- pictures ----
// A picture for a stamp: small enough to keep, the white paper round and in it see-through if wanted
function snMakePic() {
  if (!snBmp) return;
  for (let side = 900; ; side *= 0.75) {
    const k = Math.min(1, side / Math.max(snBmp.width, snBmp.height)); let c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(snBmp.width * k)); c.height = Math.max(1, Math.round(snBmp.height * k));
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(snBmp, 0, 0, c.width, c.height);
    if ($('#sn-white').checked) {
      const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const m = Math.min(d[i], d[i + 1], d[i + 2]); if (m > 225) d[i + 3] = Math.round(d[i + 3] * Math.max(0, (250 - m) / 25)); }
      g.putImageData(im, 0, 0);
    }
    c = cropToInk(c, 1);
    if (!c) { snPic = null; $('#sn-err').textContent = 'Nothing is left of that picture. Untick "Leave out white".'; return; }
    const img = c.toDataURL('image/png');
    if (img.length > 700000 && side > 200) continue;
    snPic = { key: 'st' + Date.now().toString(36), img, a: c.width / c.height }; S.images[snPic.key] = img; $('#sn-err').textContent = ''; return;
  }
}
async function snUsePicture(file) {
  if (!file) return;
  try { snBmp = await createImageBitmap(file); } catch (e) { $('#sn-err').textContent = 'That picture could not be read. Use a PNG or JPG.'; return; }
  snMakePic(); snSetPic(true);
}
function snSetPic(on) {                            // on: a picture stamp; off: words again
  const c = creating;
  if (on && snPic) Object.assign(c, { pic: snPic.key, img: snPic.img, picA: snPic.a }); else { delete c.pic; delete c.img; delete c.picA; }
  if (c.pic && $('#dlg-stampnew').classList.contains('adv')) snPane('finish');
  snShow();
}
$('#sn-pick').onclick = () => $('#sn-file').click();
$('#sn-words').onclick = () => { snSetPic(false); snPane('lines'); snFocus($('#sn-main')); };
$('#sn-file').onchange = (e) => { snUsePicture(e.target.files[0]); e.target.value = ''; };
$('#dlg-stampnew').addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
$('#dlg-stampnew').addEventListener('drop', (e) => { const f = e.dataTransfer?.files[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); if (/^image\//.test(f.type)) snUsePicture(f); else $('#sn-err').textContent = 'Drop a picture here (PNG or JPG).'; });
$('#dlg-stampnew').addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); e.stopPropagation(); snUsePicture(f); } });
$('#sn-white').onchange = () => { snMakePic(); snSetPic(true); };

// ---- showing the design in every control, the looks and the preview ----
function snMark() { $('#sn-rows').querySelectorAll('.sn-line:not(.sig)').forEach((l, i) => l.classList.toggle('on', i === snOn && creating.rows.length > 1)); }
function snShow() {
  const c = creating, pic = !!c.pic, dlg = $('#dlg-stampnew'); if (!c) return;
  dlg.classList.toggle('is-pic', pic); dlg.classList.toggle('lower', !!c.lower);
  $('#sn-white-row').classList.toggle('off', !snBmp);
  $('#sn-caps').checked = $('#sn-caps2').checked = !c.lower;
  const day = c.rows.findIndex(snJustDate); $('#sn-today').checked = day > 0;
  const more = c.rows.length - 1 - (day > 0 ? 1 : 0) + (c.sigLine ? 1 : 0) + (c.arcT ? 1 : 0) + (c.arcB ? 1 : 0);
  $('#sn-note').innerHTML = more > 0 && !pic ? `This stamp also has ${more === 1 ? 'a line' : more + ' lines'} made in <button type="button" class="lk" data-adv="1">Advanced</button>` : 'More lines, curved words, other shapes? <button type="button" class="lk" data-adv="1">Go to Advanced</button>';
  const wear = c.worn === true ? 50 : c.worn || 0; $('#sn-worn').checked = wear > 0; $('#sn-wear').value = wear; $('#sn-wear-val').textContent = !wear ? 'None' : wear < 35 ? 'A little' : wear < 70 ? 'Some' : 'A lot';
  // lines
  $('#sn-rows').querySelectorAll('.sn-line:not(.sig)').forEach((l, i) => { const r = c.rows[i]; if (!r) return; l.querySelector('.dot').style.background = r.c || c.color || STAMP_COLORS[0]; const b = l.querySelector('.B'); b.classList.toggle('on', !r.n || c.font === 'narrow'); b.setAttribute('aria-pressed', !r.n); b.disabled = c.font === 'narrow'; l.classList.toggle('typed', !!r.lc); });
  snMark(); snDrawSig();
  // shape
  const shape = c.shape || 'box'; snRadio('sn-shape', shape); snRadio('sn-dir', c.dir || 'left'); snRadio('sn-border', c.border || 'single'); snRadio('sn-fill', c.fill ? 'solid' : c.tint ? 'tint' : 'no');
  dlg.querySelectorAll('.sn-dir').forEach((e) => e.classList.toggle('gone', !POINTED.has(shape))); dlg.querySelectorAll('.sn-arc').forEach((e) => e.classList.toggle('gone', !ROUNDISH.has(shape)));
  dlg.querySelectorAll('.sn-corner').forEach((e) => e.classList.toggle('gone', ['round', 'oval', 'octagon', 'seal'].includes(shape))); snRadio('sn-corners', c.square ? 'square' : 'round');
  $('#sn-borders').classList.toggle('off', !!c.fill && c.border !== 'double');
  // finish
  $('#sn-font').value = c.font || 'sans'; $('#sn-letters').value = c.outline ? 'outline' : 'solid'; $('#sn-spacing').value = Math.round((c.spacing || 0) * 100); $('#sn-ink').value = Math.round((c.ink || 1) * 100);
  $('#sn-spacing-val').textContent = c.spacing ? '+' + Math.round(c.spacing * 100) + '%' : 'Normal'; $('#sn-ink-val').textContent = (c.ink || 1) >= 1 ? 'Solid' : Math.round(c.ink * 100) + '%';
  $('#sn-rot').value = c.rot || 0; if (document.activeElement !== $('#sn-rot-num')) $('#sn-rot-num').value = c.rot || 0; $('#sn-tilt').value = String(c.tilt || 0);
  // signature line
  const hasSig = S.sigs.items.length > 0; c.withSig = !!c.sigLine && !!c.sigId && hasSig;
  $('#sn-sigline').checked = !!c.sigLine; $('#sn-linestyle').value = c.lineStyle || 'x'; $('#sn-linestyle').disabled = !c.sigLine; $('#sn-sig').disabled = !c.sigLine || !hasSig; $('#sn-sigsize').value = Math.round((c.sigScale || 1) * 100); $('#sn-sigsize-val').textContent = $('#sn-sigsize').value + '%';
  $('#sn-f-sig').querySelectorAll('.sn-has').forEach((e) => e.classList.toggle('gone', !c.sigLine)); $('#sn-f-sig').querySelectorAll('.sn-own').forEach((e) => e.classList.toggle('gone', !c.withSig));
  $('#sn-sig-reset').disabled = !(c.sigDx || c.sigDy); $('#sn-preview').tabIndex = c.withSig ? 0 : -1;
  $('#sn-signote').textContent = !hasSig ? 'No signature saved yet: add one with Sign ▾ or ⚙ Settings.' : c.withSig ? 'Your signature goes on the line each time you stamp.' : 'Leaves the line blank, to sign by hand on paper.';
  $('#sn-sum-sig').textContent = !c.sigLine ? 'None' : c.withSig ? 'Your signature on the line' : 'Blank line to sign on paper';
  // colours
  for (const [box, any] of [['#sn-colors', '#sn-color-any'], ['#sn-colors2', '#sn-color-any2']]) {
    $(box).querySelectorAll('[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c === c.color));
    const lab = $(any).parentElement, other = c.color && !STAMP_COLORS.includes(c.color); lab.classList.toggle('on', !!other); lab.style.background = other ? c.color : ''; if (other) $(any).value = c.color;      // the + shows a colour that isn't one of the four
  }
  // size, looks, preview
  const h = snH(); $('#sn-size').value = Math.round(h); $('#sn-size-val').textContent = sizeText(h) + ' tall'; snRadio('sn-ssize', 'none'); for (const el of $('#stamp-new-form').querySelectorAll('[name=sn-ssize]')) el.checked = Math.abs(+el.value - snSize) < 0.6;
  const word = { ...c, rows: c.rows.slice(0, 1), arcT: '', arcB: '', sigLine: false, rot: 0, tilt: 0, pic: undefined }; if (!stampRowText(word.rows[0], c.lower)) word.rows = [{ p: ['WORDING'], f: 1 }];
  if (!dlg.classList.contains('adv')) $('#sn-looks').innerHTML = LOOKS.map(([n, l], i) => { const d = { ...word }; for (const k of LOOK_KEYS) delete d[k]; return `<button type="button" class="look${hasLook(c, l) ? ' on' : ''}" data-look="${i}" title="${n}" aria-label="${n}" aria-pressed="${hasLook(c, l)}">${stampPreviewSvg({ ...d, ...l }, 118, 50)}</button>`; }).join('') +
    `<button type="button" class="look pic${pic ? ' on' : ''}" data-look="pic" title="Your logo, or a scan of a real stamp">${snPic ? `<img src="${snPic.img}" alt="Your picture">` : snIco('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M4 18l6-5 4 3 3-3 4 4"/>') + '<span>Logo or picture</span>'}</button>`;
  const sg = c.withSig && sigById(c.sigId), sb = $('#sn-sigbtn'); sb.disabled = !c.sigLine || !hasSig; sb.innerHTML = sg ? snSigPic(sg) + `<span>${esc(sg.name)}</span>` : '<span>Nothing (sign on paper)</span>';
  snPreview(c);
}
// a signature as a small picture
const snSigPic = (g) => { const h = 26, w = Math.min(90, h * g.aspect), k = w / g.aspect; return `<svg class="sgp" width="98" height="34" viewBox="0 0 98 34" aria-hidden="true">${g.img ? `<image href="${esc(g.img)}" x="${49 - w / 2}" y="${17 - k / 2}" width="${w}" height="${k}" preserveAspectRatio="none"/>` : `<path d="${sigPath(g.strokes, 49 - w / 2, 17 - k / 2, w, k)}" fill="none" stroke="${S.colors.signature || '#0d2a8a'}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`}</svg>`; };
function snPreview(c) {
  const pic = !!c.pic, h = snH();
  const empty = !pic && !snWritten(); $('#sn-preview').innerHTML = stampPreviewSvg(empty ? { ...c, rows: [{ p: ['WORDING'], f: 1 }] } : c, 0, 0, true, (empty ? stampHFor(stampFromDesign({ ...c, rows: [{ p: ['WORDING'], f: 1 }] }, false), snSize) : h) * 4 / 3);   // true size: 1 pt = 4/3 screen px
}
const snWritten = () => creating.rows.some((r) => r.p.some((p) => typeof p !== 'string' || p.trim()));
$('#sn-looks').onclick = (e) => {
  const b = e.target.closest('[data-look]'); if (!b) return;
  if (b.dataset.look === 'pic') { if (snPic && !creating.pic) snSetPic(true); else $('#sn-file').click(); return; }
  for (const k of LOOK_KEYS) delete creating[k];
  Object.assign(creating, LOOKS[+b.dataset.look][1]); snSetPic(false);
  $('#sn-looks').querySelector(`[data-look="${b.dataset.look}"]`)?.focus();
};
$('#sn-note').onclick = (e) => { if (e.target.closest('[data-adv]')) { snTab('adv'); snShow(); if (!creating.pic) snFocus($('#sn-rows .sn-ed')); } };

// Moving the signature: drag it in the preview, or click the preview and use the arrow keys.
// The offset is in stamp units (the main wording's size), so it stays right when the stamp is made bigger or smaller.
const snUnitPx = () => snH() * 4 / 3 / stampLayout(stampFromDesign(creating)).hu;
function snMoveSig(dxPx, dyPx, from) {              // screen pixels, turned back by the stamp's angle
  const r = ((stampFromDesign(creating, false).rot || 0) * Math.PI) / 180, k = snUnitPx();
  const ux = (dxPx * Math.cos(r) + dyPx * Math.sin(r)) / k, uy = (-dxPx * Math.sin(r) + dyPx * Math.cos(r)) / k;
  creating.sigDx = +clamp((from?.[0] ?? creating.sigDx ?? 0) + ux, -20, 20).toFixed(3);
  creating.sigDy = +clamp((from?.[1] ?? creating.sigDy ?? 0) + uy, -10, 10).toFixed(3);
  if (Math.abs(creating.sigDx) < 0.01) delete creating.sigDx;
  if (Math.abs(creating.sigDy) < 0.01) delete creating.sigDy;
  snShow();
}
function snOverSig(e) {
  const g = creating?.withSig && $('#sn-preview .st-sig');
  if (!g) return false;
  const b = g.getBoundingClientRect(), pad = 8;
  return e.clientX > b.left - pad && e.clientX < b.right + pad && e.clientY > b.top - pad && e.clientY < b.bottom + pad;
}
let snDrag = null;
$('#sn-preview').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !snOverSig(e)) return;
  e.preventDefault(); $('#sn-preview').focus({ preventScroll: true });
  snDrag = { x: e.clientX, y: e.clientY, from: [creating.sigDx || 0, creating.sigDy || 0] };
  $('#sn-preview').setPointerCapture(e.pointerId); $('#sn-preview').classList.add('dragging');
});
$('#sn-preview').addEventListener('pointermove', (e) => {
  if (!snDrag) { $('#sn-preview').classList.toggle('over-sig', snOverSig(e)); return; }
  snMoveSig(e.clientX - snDrag.x, e.clientY - snDrag.y, snDrag.from);
});
const snDragEnd = () => { snDrag = null; $('#sn-preview').classList.remove('dragging'); };
$('#sn-preview').addEventListener('pointerup', snDragEnd);
$('#sn-preview').addEventListener('pointercancel', snDragEnd);
$('#sn-preview').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d || !creating?.withSig) return;
  e.preventDefault();
  const step = e.shiftKey ? 5 : 1;                 // a screen pixel at a time, five with Shift
  snMoveSig(d[0] * step, d[1] * step);
});
$('#sn-sig-reset').onclick = () => { delete creating.sigDx; delete creating.sigDy; snShow(); };
const snOr = (k, v) => { if (v) creating[k] = v; else delete creating[k]; };
$('#stamp-new-form').addEventListener('input', (e) => {
  const t = e.target, c = creating, v = t.value; if (t.closest('.sn-ed, .sn-line, #sn-pop')) return;
  if (t.name === 'sn-tab') { snTab(v); snShow(); return; }
  if (t.name === 'sn-pane') { snPane(v); return; }
  if (t.name === 'sn-ssize') { snSize = +v; snSizeSet = true; }
  else if (t.name === 'sn-shape') snOr('shape', v === 'box' ? '' : v);
  else if (t.name === 'sn-dir') snOr('dir', v === 'right' && v);
  else if (t.name === 'sn-border') c.border = v;
  else if (t.name === 'sn-corners') snOr('square', v === 'square');
  else if (t.name === 'sn-fill') { snOr('fill', v === 'solid'); snOr('tint', v === 'tint'); }
  else if (t.id === 'sn-arcT' || t.id === 'sn-arcB') snOr(t.id.slice(3), v.replace(/\s+/g, ' ').trim());
  else if (t.id === 'sn-caps' || t.id === 'sn-caps2') { snOr('lower', !t.checked); for (const r of c.rows) delete r.lc; }
  else if (t.id === 'sn-today') { const i = c.rows.findIndex(snJustDate); if (t.checked) snPutRow(1, { p: [{ k: 'date', f: 'MMM D, YYYY' }], f: 0.5 }); else if (i > 0) snCutRow(i); snOn = 0; snDrawRows(); }
  else if (t.id === 'sn-worn') snOr('worn', t.checked && 50);
  else if (t.id === 'sn-wear') snOr('worn', +v);
  else if (t.id === 'sn-color-any' || t.id === 'sn-color-any2') c.color = v;
  else if (t.id === 'sn-font') snOr('font', v !== 'sans' && v);
  else if (t.id === 'sn-letters') snOr('outline', v === 'outline');
  else if (t.id === 'sn-spacing') snOr('spacing', +v / 100);
  else if (t.id === 'sn-ink') snOr('ink', +v < 100 && +v / 100);
  else if (t.id === 'sn-rot') snOr('rot', +v);
  else if (t.id === 'sn-rot-num') { const n = Math.round(+v); if (!Number.isFinite(n) || v === '') return; snOr('rot', clamp(n, -180, 180)); }
  else if (t.id === 'sn-tilt') snOr('tilt', +v);
  else if (t.id === 'sn-sigline') { c.sigLine = t.checked; delete c.sigAt; }
  else if (t.id === 'sn-linestyle') snOr('lineStyle', v !== 'x' && v);
  else if (t.id === 'sn-sig') snOr('sigId', v);
  else if (t.id === 'sn-sigsize') snOr('sigScale', +v !== 100 && +v / 100);
  else if (t.id === 'sn-size') { snSize = +v * STAMP_H1 / stampLayout(snItem()).hu; snSizeSet = true; }
  else return;
  snShow();
});
// ---- sharing: a stamp as a small file. Read back piece by piece, so nothing but a stamp can come in ----
const STAMP_EXT = '.pdfu-stamp', isStampName = (n) => /\.pdfu-stamp$/i.test(n || '');
function cleanStamp(o) {
  if (!o || typeof o !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\uE000\uE001]/g, ' ').slice(0, n) : ''), col = (v) => (/^#[0-9a-f]{6}$/i.test(v) ? v : undefined), num = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : undefined), one = (v, l) => (l.includes(v) ? v : undefined);
  const img = (v) => (typeof v === 'string' && v.length < 3e6 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined), yes = (v) => v === true || undefined, d = {};
  const part = (p) => {
    if (typeof p === 'string') return str(p, 80);
    if (p?.k === 'date') return { k: 'date', f: one(p.f, stampDateFmts()) || 'MMM D, YYYY' };
    if (p?.k === 'time') return { k: 'time', f: one(p.f, TIME_FMTS) || TIME_FMTS[0] };
    if (p?.k === 'ask') { const l = Array.isArray(p.l) ? p.l.map((t) => str(t, 60).trim()).filter(Boolean).slice(0, 40) : []; return { k: 'ask', q: str(p.q, 40).trim() || 'Question', ...(l.length ? { l } : {}) }; }
    return PART_NAMES[p?.k] ? { k: p.k } : '';
  };
  Object.assign(d, { color: col(o.color) || STAMP_COLORS[0], shape: one(o.shape, ['arrow', 'round', 'oval', 'octagon', 'seal', 'flag']), dir: one(o.dir, ['right']), border: one(o.border, ['single', 'thin', 'double', 'dash', 'dot', 'none']), fill: yes(o.fill), tint: yes(o.tint), square: yes(o.square), outline: yes(o.outline), lower: yes(o.lower),
    font: one(o.font, Object.keys(STAMP_FONTS)), spacing: num(o.spacing, 0, 0.6), ink: num(o.ink, 0.4, 1), worn: o.worn === true ? 50 : num(o.worn, 1, 100), rot: num(o.rot, -180, 180), tilt: num(o.tilt, 0, 8), h: num(o.h, 8, 600), sigLine: o.sigLine === true, sigAt: o.sigLine === true ? num(o.sigAt, 0, 12) : undefined, lineStyle: one(o.lineStyle, ['plain', 'dash']), arcT: str(o.arcT, 40) || undefined, arcB: str(o.arcB, 40) || undefined });
  const pic = img(o.img); if (pic) { Object.assign(d, { main: '', pic: newImgKey(), img: pic, picA: num(o.picA, 0.02, 50) || 1 }); return JSON.parse(JSON.stringify(d)); }
  if (!Array.isArray(o.rows)) return null;
  d.rows = o.rows.slice(0, 12).filter((r) => Array.isArray(r?.p)).map((r) => ({ p: r.p.slice(0, 30).map(part).filter((p) => p !== ''), f: num(r.f, 0.2, 2) || 1, c: col(r.c), n: yes(r.n), lc: yes(r.lc) })).filter((r) => r.p.some((p) => typeof p !== 'string' || p.trim()));
  if (!d.rows.length) return null;
  const lg = img(o.logo?.img); if (lg) d.logo = { key: newImgKey(), img: lg, a: num(o.logo.a, 0.02, 50) || 1 };
  if (stampHas(d, 'count')) d.count = { pad: num(o.count?.pad, 1, 6) || 1, each: yes(o.count?.each) };
  const first = d.rows[0].p; d.main = first.filter((p) => typeof p === 'string').join('').trim() || PART_NAMES[first.find((p) => p.k).k];
  return JSON.parse(JSON.stringify(d));             // (without the empty ones)
}
$('#sn-share').onclick = async () => {
  if (!creating.pic && !snWritten()) { $('#sn-err').textContent = 'Type the stamp wording first.'; return; }
  const { id, sigId, withSig, next, h, ...c } = creating, d = cleanStamp({ ...c, h: snSizeSet ? snH() : undefined }); if (!d) return;
  delete d.pic; if (d.logo) delete d.logo.key;
  const name = ((d.main || designName(creating)).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 40) || 'Stamp') + STAMP_EXT;
  const got = await saveBlob(new Blob([JSON.stringify({ pdfuStamp: 1, stamp: d })], { type: 'application/octet-stream' }), name, 'pdFU stamp', 'application/octet-stream', STAMP_EXT);
  if (got) $('#sn-share-note').textContent = 'Saved. Whoever gets it drops it on pdFU, or uses Stamp ▾ → New stamp → Import stamp file';
};
async function addSharedStamp(file) {
  let d = null; try { const o = file.size < 8e6 && JSON.parse(await file.text()); if (o?.pdfuStamp) d = cleanStamp(o.stamp); } catch (e) { /* not one */ }
  if (!d) { alert('This is not a pdFU stamp, or it is damaged.'); return; }
  if ($('#dlg-stampnew').open) $('#dlg-stampnew').close();
  if (addStamp(d)) status(`Stamp "${designName(d)}" is added to your stamps.${S.pdf ? ' Click where it goes.' : ''}`, 6000);
}
function addStamp(d) {
  d.id = 's' + Date.now().toString(36); S.stamps.push(d);
  if (!saveStamps()) { S.stamps.pop(); alert(`There is no room left in ${SHELL ? 'the app' : 'this browser'}'s storage for this stamp.`); return false; }
  if (d.img) S.images[d.pic] = d.img; if (d.logo) S.images[d.logo.key] = d.logo.img;
  setCurStamp(d.id); backupNudge('stamp'); if (S.pdf) setTool('stamp');
  return true;
}
$('#stamp-file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) addSharedStamp(f); };
$('#sn-rot-num').addEventListener('change', (e) => { e.target.value = $('#sn-rot').value; });
$('#sn-rot-0').onclick = () => { delete creating.rot; $('#sn-rot-num').value = 0; snShow(); };
for (const id of ['#sn-colors', '#sn-colors2']) $(id).onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { creating.color = b.dataset.c; snShow(); } };
$('#sn-lib').onclick = () => { snPop(null); openStampLib(); };
$('#sn-shared').onclick = () => { snPop(null); $('#stamp-file').click(); };
$('#sn-cancel').onclick = $('#sn-close').onclick = () => $('#dlg-stampnew').close();
$('#dlg-stampnew').addEventListener('close', () => snPop(null));
$('#sn-del').onclick = async () => {
  if (!(await ask(`Delete the stamp "${designName(creating)}"?\n\nStamps already on your PDFs stay.`, { ok: 'Delete' }))) return;
  S.stamps = S.stamps.filter((d) => d.id !== creating.id); saveStamps(); updateStampButton();
  $('#dlg-stampnew').close();
};
const snAskName = () => { snTab('adv'); snPane('lines'); const chip = [...$('#sn-rows').querySelectorAll('.chip')].find((x) => JSON.parse(x.dataset.p).k === 'name'); if (chip) snChipMenu(chip); };
$('#stamp-new-form').addEventListener('submit', (e) => {
  const c = creating, stop = (t, el) => { e.preventDefault(); $('#sn-err').textContent = t; $('#sn-err').classList.remove('tip'); el?.focus(); };
  if (!c.pic) {
    if (!snWritten()) { stop('Type the stamp wording, e.g. RECEIVED', $('#dlg-stampnew').classList.contains('adv') ? $('#sn-rows .sn-ed') : $('#sn-main')); return; }
    if (stampHas(c, 'name') && !noteAuthor()) { stop('Type your name first: click My name'); snAskName(); return; }
    for (let i = c.rows.length - 1; i >= 0; i--) if (!c.rows[i].p.some((p) => typeof p !== 'string' || p.trim())) snCutRow(i);
    c.rows = c.rows.map((r) => ({ ...r, p: r.p.filter((p) => typeof p !== 'string' || p) })).filter((r) => r.p.some((p) => typeof p !== 'string' || p.trim()));
    if (!ROUNDISH.has(c.shape)) { delete c.arcT; delete c.arcB; }
    c.main = c.rows[0].p.filter((p) => typeof p === 'string').join('').trim() || PART_NAMES[c.rows[0].p.find((p) => p.k).k];
    if (!stampHas(c, 'count')) delete c.count;
    if (!stampHas(c, 'logo')) delete c.logo;
  } else { c.main = ''; delete c.rows; delete c.sigAt; delete c.count; delete c.logo; }
  const next = c.next, counts = !!c.count;
  if (snSizeSet) c.h = +stampHFor(stampFromDesign(c, false), snSize).toFixed(1); else delete c.h;
  delete c.next; const i = S.stamps.findIndex((d) => d.id === c.id), was = S.stamps[i];
  if (i >= 0) S.stamps[i] = c; else S.stamps.push(c);
  if (!saveStamps()) {                            // no room left in this browser's storage
    if (i >= 0) S.stamps[i] = was; else S.stamps.pop();
    if (!c.rows) c.rows = [{ p: [''], f: 1 }];
    c.next = next;
    stop(`There is no room left in ${SHELL ? 'the app' : 'this browser'}'s storage for this stamp. Use a smaller picture, or delete stamps or signatures you no longer use.`); return;
  }
  if (counts && next !== stampState(c.id).n) { setStampState(c.id, { n: next }); numsUsed.length = numsFreed.length = 0; }
  setCurStamp(c.id); backupNudge('stamp');
  if (S.pdf) { setTool('stamp'); viewer.focus(); status('Click where the stamp goes. To change it later, open the Stamp menu and click its pencil.', 5000); }
});
function openSigManager() { TURN.clear(); renderSigList(S.sigs.fav); $('#dlg-sigs').showModal(); }
function drawSigPreview(canvas, sig, color = '#0d2a8a') {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const bw = Math.min(W - 12, (H - 12) * sig.aspect), bh = bw / sig.aspect, ox = (W - bw) / 2, oy = (H - bh) / 2;
  if (sig.img) {
    const im = new Image();
    im.onload = () => ctx.drawImage(im, ox, oy, bw, bh);
    im.src = sig.img;
    return;
  }
  ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of sig.strokes) {
    ctx.beginPath();
    s.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * bw, oy + y * bh) : ctx.moveTo(ox + x * bw, oy + y * bh)));
    if (s.length === 1) ctx.lineTo(ox + s[0][0] * bw + 0.1, oy + s[0][1] * bh);
    ctx.stroke();
  }
}

/* ---------- the "New signature" window: draw, type or upload ---------- */
const SIG_FONTS = [['great-vibes', 'Great Vibes'], ['dancing-script', 'Dancing Script'], ['allura', 'Allura'], ['mr-dafoe', 'Mr Dafoe']];
const SIG_INKS = [['#0d2a8a', 'Blue'], ['#111111', 'Black']];
const sigUi = { mode: 'draw', font: 0, ink: SIG_INKS[0][0], picture: null, uploadBitmap: null, at: { w: 130 } };     // at: size and line, once set by hand
let padStrokes = [];
const pad = $('#sig-pad');

let sigFontsReady = null;
function loadSigFonts() {
  return (sigFontsReady ||= Promise.all(SIG_FONTS.map(async ([file, name]) => {
    const face = new FontFace('QP ' + name, await resource(`sigfont/${file}.woff2`));
    document.fonts.add(await face.load());
  })));
}
// Cut a canvas down to its inked area (plus a small margin). Returns null if nothing is drawn.
function cropToInk(src, margin = 4) {
  const { width: W, height: H } = src, data = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (data[(y * W + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(W - 1, x1 + margin); y1 = Math.min(H - 1, y1 + margin);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1; out.y0 = y0;
  out.getContext('2d').drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
function typedPicture() {
  const text = $('#sig-text').value.trim();
  if (!text) return null;
  const font = `160px "QP ${SIG_FONTS[sigUi.font][1]}"`;
  const m = document.createElement('canvas').getContext('2d');
  m.font = font;
  const c = document.createElement('canvas');
  c.width = Math.ceil(m.measureText(text).width + 240); c.height = 360;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = font; g.fillStyle = sigUi.ink; g.textBaseline = 'alphabetic';
  g.fillText(text, 120, 240);
  const out = cropToInk(c);
  if (out) out.line = (240 - out.y0) / out.height;          // the letters' own baseline
  return out;
}
function uploadPicture() {
  const bmp = sigUi.uploadBitmap;
  if (!bmp) return null;
  const k = Math.min(1, 1000 / bmp.width, 500 / bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, c.width, c.height);
  if (!$('#sig-bg').checked) return c;
  // Paper becomes see-through and ink keeps its colour. The paper's brightness is measured in small
  // blocks, so shadows and uneven light in a phone photo are removed too.
  const W = c.width, H = c.height, img = g.getImageData(0, 0, W, H), d = img.data, B = 32;
  const lum = new Float32Array(W * H);
  for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const bw = Math.ceil(W / B), bh = Math.ceil(H / B), paper = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const vals = [];
    for (let y = by * B; y < Math.min(H, by * B + B); y += 2) for (let x = bx * B; x < Math.min(W, bx * B + B); x += 2) vals.push(lum[y * W + x]);
    vals.sort((p, q) => p - q);
    paper[by * bw + bx] = Math.max(vals[Math.floor(vals.length * 0.9)] || 255, 40);
  }
  const paperAt = (x, y) => {                  // smooth between block centres
    const fx = Math.min(Math.max(x / B - 0.5, 0), bw - 1), fy = Math.min(Math.max(y / B - 0.5, 0), bh - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, bw - 1), y1 = Math.min(y0 + 1, bh - 1), tx = fx - x0, ty = fy - y0;
    const top = paper[y0 * bw + x0] * (1 - tx) + paper[y0 * bw + x1] * tx, bot = paper[y1 * bw + x0] * (1 - tx) + paper[y1 * bw + x1] * tx;
    return top * (1 - ty) + bot * ty;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = y * W + x, dark = 1 - lum[j] / paperAt(x, y);          // 0 = paper, 1 = black
    const a = Math.max(0, Math.min(1, (dark - 0.15) / 0.25));
    d[j * 4 + 3] = Math.round(d[j * 4 + 3] * a);
  }
  g.putImageData(img, 0, 0);
  return cropToInk(c);
}
function refreshPicture() {
  sigUi.picture = sigUi.mode === 'type' ? typedPicture() : sigUi.mode === 'upload' ? uploadPicture() : null;
  if (sigUi.picture) sigUi.picture.href = sigUi.picture.toDataURL('image/png');
  $('#sig-fit').hidden = sigUi.mode === 'upload' && !sigUi.picture;
  pad.hidden = sigUi.mode === 'type' || !!sigUi.picture;          // the picture is shown on the line below instead
  drawPad(); newSigFit.show();
}
function drawPad() {
  const ctx = pad.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, pad.width, pad.height);
  if (sigUi.mode === 'draw') {
    ctx.strokeStyle = '#ccc'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(20, PAD_LINE); ctx.lineTo(pad.width - 20, PAD_LINE); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (sigUi.mode !== 'draw') {
    if (!sigUi.picture) {
      ctx.fillStyle = '#999'; ctx.font = '15px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Choose a picture, drop one here, or paste one (Ctrl+V)', pad.width / 2, pad.height / 2);
      ctx.textAlign = 'start';
    }
    return;
  }
  ctx.strokeStyle = '#0d2a8a'; ctx.lineWidth = 2.6; ctx.lineCap = ctx.lineJoin = 'round';
  for (const s of padStrokes) {
    ctx.beginPath();
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
    ctx.stroke();
  }
}
function setSigMode(mode) {
  sigUi.mode = mode;
  document.querySelectorAll('#sig-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  document.querySelectorAll('.sig-mode').forEach((d) => { d.hidden = d.dataset.mode !== mode; });
  pad.style.cursor = mode === 'draw' ? 'crosshair' : 'default';
  if (mode === 'type') {
    loadSigFonts().then(() => { renderFontChoices(); refreshPicture(); }).catch((e) => alert('Could not load the handwriting fonts: ' + e.message));
    setTimeout(() => $('#sig-text').focus(), 0);
  }
  refreshPicture();
}
document.querySelectorAll('#sig-tabs button').forEach((b) => { b.onclick = () => setSigMode(b.dataset.mode); });
function renderFontChoices() {
  const sample = $('#sig-text').value.trim() || $('#sig-name').value.trim() || 'Your Name';
  $('#sig-fonts').innerHTML = SIG_FONTS.map(([, name], i) =>
    `<button data-i="${i}" class="${i === sigUi.font ? 'on' : ''}" title="${name}" style="font-family:'QP ${name}';color:${sigUi.ink}">${esc(sample)}</button>`).join('');
  $('#sig-fonts').querySelectorAll('button').forEach((b) => { b.onclick = () => { sigUi.font = +b.dataset.i; renderFontChoices(); refreshPicture(); }; });
}
$('#sig-inks').innerHTML = SIG_INKS.map(([c, name]) => `<button data-c="${c}" title="${name}" style="background:${c}"></button>`).join('');
function renderInks() { $('#sig-inks').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.c === sigUi.ink)); }
$('#sig-inks').querySelectorAll('button').forEach((b) => { b.onclick = () => { sigUi.ink = b.dataset.c; renderInks(); renderFontChoices(); refreshPicture(); }; });
renderInks();
$('#sig-text').addEventListener('input', () => { renderFontChoices(); refreshPicture(); });

async function useUploadedImage(file) {
  if (!file) return;
  if (!/^image\//.test(file.type)) { alert('Please choose a picture file (PNG or JPG).'); return; }
  try { sigUi.uploadBitmap = await createImageBitmap(file); }
  catch (e) { alert('Could not read that picture. Try saving it as a PNG or JPG first.'); return; }
  delete sigUi.at.line; delete sigUi.at.rot;     // another picture: found again
  if (sigUi.mode !== 'upload') setSigMode('upload'); else refreshPicture();
  if (!sigUi.picture) alert('No signature was found in that picture. If it is on a coloured or dark background, untick "Remove white background".');
}
$('#sig-pick').onclick = () => $('#sig-file').click();
$('#sig-file').onchange = (e) => { useUploadedImage(e.target.files[0]); e.target.value = ''; };
$('#sig-bg').onchange = refreshPicture;
for (const el of [pad, $('#sig-fit')]) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('drop'); });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation(); el.classList.remove('drop');
    useUploadedImage([...(e.dataTransfer?.files || [])][0]);
  });
}
$('#dlg-sig').addEventListener('paste', (e) => {
  const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
  if (file) { e.preventDefault(); useUploadedImage(file); }
});

pad.addEventListener('pointerdown', (e) => {
  if (sigUi.mode !== 'draw') { if (sigUi.mode === 'upload') $('#sig-file').click(); return; }
  pad.setPointerCapture(e.pointerId);
  const r = pad.getBoundingClientRect();
  padStrokes.push([[(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]]);
  drawPad(); newSigFit.show();
});
pad.addEventListener('pointermove', (e) => {
  if (sigUi.mode !== 'draw' || !(e.buttons & 1) || !padStrokes.length) return;
  const r = pad.getBoundingClientRect(), s = padStrokes[padStrokes.length - 1];
  const p = [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height];
  const last = s[s.length - 1];
  if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1.2) { s.push(p); drawPad(); newSigFit.show(); }
});
$('#sig-clear').onclick = () => {
  if (sigUi.mode === 'draw') padStrokes = [];
  else if (sigUi.mode === 'type') { $('#sig-text').value = ''; renderFontChoices(); }
  else sigUi.uploadBitmap = null;
  delete sigUi.at.line; delete sigUi.at.rot;
  refreshPicture();
};

let sigDialogResolve = null;
function newSignature() {
  return new Promise((resolve) => {
    padStrokes = []; sigUi.uploadBitmap = null; sigUi.picture = null;
    $('#sig-text').value = '';
    $('#sig-name').value = `Signature ${S.sigs.items.length + 1}`;
    sigUi.at = { w: 130 };
    sigDialogResolve = resolve;
    $('#dlg-sig').showModal();
    setSigMode('draw');
  });
}
$('#sig-cancel').onclick = () => { $('#dlg-sig').close(); };
$('#dlg-sig').addEventListener('close', () => { if (sigDialogResolve) { sigDialogResolve(null); sigDialogResolve = null; } refreshSigSelect(); });
const newImgKey = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
$('#sig-ok').onclick = () => {
  let n = 1;
  while (sigById('sig' + n)) n++;
  const sig = { id: 'sig' + n, name: $('#sig-name').value.trim() || 'Signature ' + n };
  if (sigUi.mode === 'draw') {
    const d = drawnSig();
    if (!d) { alert('Draw your signature first.'); return; }
    sig.aspect = d.aspect; sig.strokes = d.strokes;
  } else {
    const p = sigUi.picture;
    if (!p) { alert(sigUi.mode === 'type' ? 'Type your name first.' : 'Choose a picture of your signature first.'); return; }
    sig.aspect = p.width / p.height;
    sig.img = p.href;
    sig.imgKey = newImgKey();
    S.images[sig.imgKey] = sig.img;
  }
  let now = newSigNow();
  if (now.rot) {
    now = turnSig(now, sigUi.picture); sig.aspect = now.aspect;
    if (now.strokes) sig.strokes = now.strokes; else { sig.img = now.href; S.images[sig.imgKey] = sig.img; }
  }
  sig.w = +now.w.toFixed(1); sig.line = +now.line.toFixed(3);
  S.sigs.items.push(sig);
  if (!S.sigs.fav) S.sigs.fav = sig.id;
  S.activeSig = sig.id;
  saveSigs(); sigUsed(sig.id);
  const res = sigDialogResolve; sigDialogResolve = null;
  $('#dlg-sig').close();
  if (res) res(sig);
  backupNudge('new signature');
  renderSigList(sig.id);
  if (S.pdf && !$('#dlg-sigs').open) setTool('signature');
};

/* ---------- a signature on a sample line: its size and where the line crosses it, set by hand ---------- */
// get() → { aspect, href or strokes, w, line, rot } or null (nothing yet); set(change, finished) keeps what was changed.
// rot: degrees it is turned by, about its middle; w and line are those of the signature before turning
// Drawn enlarged beside ordinary print, so the size is what it will be on paper next to words
function turnedHalf(w, h, rot) {                  // → half the width and height it takes up once turned, half its own height upright, cos, sin
  const a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [(w * Math.abs(c) + h * Math.abs(s)) / 2, (w * Math.abs(s) + h * Math.abs(c)) / 2, h * Math.abs(c) / 2, c, s];
}
// a turned signature made straight again: { aspect, strokes or href, w, line } with the turn in the drawing itself, so the
// page, stamps and menus need to know nothing about it. pic: its picture (canvas or image)
function turnSig(s, pic) {
  const h = s.w / s.aspect, [ex, ey, , c, n] = turnedHalf(s.w, h, s.rot), low = (s.line - 0.5) * h;       // low: the line, below the middle
  let x0, y0, x1, y1, out;
  if (s.strokes) {
    const pts = s.strokes.map((l) => l.map(([x, y]) => { const a = (x - 0.5) * s.w, b = (y - 0.5) * h; return [a * c - b * n, a * n + b * c]; })), all = pts.flat();
    x0 = y0 = Infinity; x1 = y1 = -Infinity;
    for (const [x, y] of all) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const w = Math.max(x1 - x0, 0.5), t = Math.max(y1 - y0, 0.5);
    x1 = x0 + w; y1 = y0 + t;
    out = { strokes: pts.map((l) => l.map(([x, y]) => [+((x - x0) / w).toFixed(4), +((y - y0) / t).toFixed(4)])) };
  } else {
    const W0 = pic.naturalWidth || pic.width, q = W0 / s.w, cv = document.createElement('canvas');
    cv.width = Math.ceil(2 * ex * q); cv.height = Math.ceil(2 * ey * q);
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.translate(cv.width / 2, cv.height / 2); g.rotate(s.rot * Math.PI / 180); g.drawImage(pic, -W0 / 2, -h * q / 2, W0, h * q);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;           // the empty edges turning leaves come off
    let l = cv.width, t = cv.height, r = -1, b = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 20) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
    if (r < 0) { l = t = 0; r = cv.width - 1; b = cv.height - 1; }
    const o = document.createElement('canvas'); o.width = r - l + 1; o.height = b - t + 1; o.getContext('2d').drawImage(cv, -l, -t);
    x0 = (l - cv.width / 2) / q; x1 = x0 + o.width / q; y0 = (t - cv.height / 2) / q; y1 = y0 + o.height / q;
    out = { href: o.toDataURL('image/png') };
  }
  return { ...out, aspect: (x1 - x0) / (y1 - y0), w: x1 - x0, line: (low - y0) / (y1 - y0) };
}
function sigFitter(host, empty, get, set) {
  const W = 560, H = 176, LY = 112, cx = W / 2;            // LY: the line
  let k = 1.6, drag = null, box = { cy: 0, rot: 0 };
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}"></svg><div class="sf-cap"><span>Drag it onto the line. Corner: size. Round handle: turn</span><b></b></div>`;
  const svg = host.querySelector('svg');
  // the scale stays put while something is dragged, and after turning it only changes if the signature no longer fits:
  // a sample line that grows and shrinks along with every degree is a flicker
  const show = (turned) => {
    const s = get(), w = s?.w || 130, h = s ? w / s.aspect : 0;
    const rot = s?.rot || 0, [ex, ey, up, cos, sin] = turnedHalf(w, h, rot), c = s ? (s.line - 0.5) * h : 0;       // c: the line, below the middle
    if (!drag) { const fit = s ? Math.max(0.3, Math.min(1.6, (W - 40) / (2 * ex), (LY - 10) / Math.max(1, c + ey), (H - LY - 8) / Math.max(1, ey - c),      // the turning handle has to fit as well
      cos > 0 ? (LY - 8 - 20 * cos) / Math.max(1, c + up) : (H - LY - 8 + 20 * cos) / Math.max(1, up - c))) : 1.6; k = turned === true ? Math.min(k, fit) : fit; }
    const x = cx - w * k / 2, cy = LY - c * k, y = cy - h * k / 2, X1 = 40;
    box = { cy, rot };
    let out = `<rect width="${W}" height="${H}" fill="#ffffff"/><g font-family="Arial, Helvetica, sans-serif" fill="#8a919c"><path d="M${X1} ${LY}H${W - 40}" stroke="#444" stroke-width="${Math.max(0.7, 0.75 * k)}"/>` +
      `<text x="${X1}" y="${LY - 3 * k}" font-size="${11 * k}">X</text><text x="${X1}" y="${LY + 13 * k}" font-size="${10 * k}">Authorized signature</text><text x="${W - 40}" y="${LY + 13 * k}" font-size="${10 * k}" text-anchor="end">Date</text></g>`;
    if (s) {
      const bw = w * k, bh = h * k;
      out += `<g transform="rotate(${rot} ${cx} ${cy})">`;
      out += s.href ? `<image href="${s.href}" x="${x}" y="${y}" width="${bw}" height="${bh}" preserveAspectRatio="none"/>`
        : `<path d="${sigPath(s.strokes, x, y, bw, bh)}" fill="none" stroke="${S.colors.signature}" stroke-width="${Math.max(1, w / 110) * k}" stroke-linecap="round" stroke-linejoin="round"/>`;
      out += `<rect class="sf-body" x="${x}" y="${y}" width="${bw}" height="${bh}" fill="transparent" stroke="#2f7bff" stroke-dasharray="4 3"/>` +
        `<path d="M${cx} ${y}v-20" stroke="#2f7bff"/><circle class="sf-r" cx="${cx}" cy="${y - 20}" r="6"/>` +
        [[x, y, 'a'], [x + bw, y, 'b'], [x, y + bh, 'b'], [x + bw, y + bh, 'a']].map(([a, b, c]) => `<rect class="sf-c ${Math.abs(sin) > 0.71 ? (c === 'a' ? 'b' : 'a') : c}" x="${a - 5}" y="${b - 5}" width="10" height="10" rx="2"/>`).join('') + '</g>';
    } else out += `<text x="${cx}" y="${LY - 22}" text-anchor="middle" fill="#999" font-size="14" font-family="system-ui, sans-serif">${empty}</text>`;
    svg.innerHTML = out;
    host.querySelector('b').textContent = s ? sizeText(2 * ex) + ' wide' + (rot ? ` · ${Math.abs(rot)}° ${rot > 0 ? 'right' : 'left'}` : '') : '';
  };
  const put = (c, done) => {
    if (c.w != null) c.w = Math.round(clamp(c.w, 24, 400));
    if (c.rot != null) { c.rot = +((((c.rot + 540) % 360) + 360) % 360 - 180).toFixed(1); if (Math.abs(c.rot) === 180) c.rot = 180; }
    if (c.line != null) {                       // it stays near the line: counted on the turned signature's height
      const s = get(), h = (c.w ?? s.w) / s.aspect, ey = turnedHalf(c.w ?? s.w, h, c.rot ?? s.rot ?? 0)[1];
      c.line = clamp((c.line - 0.5) * h / (2 * ey) + 0.5, 0.1, 1.6); c.line = (c.line - 0.5) * 2 * ey / h + 0.5;
    }
    set(c, done); show(c.rot != null);
  };
  const along = (x, y, cy, rot) => { const a = rot * Math.PI / 180; return (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a); };      // how far from its middle, along its own width
  const at = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  svg.addEventListener('pointerdown', (e) => {
    const s = get(), c = e.target.closest('.sf-c, .sf-body, .sf-r');
    if (!s || !c || e.button) return;
    svg.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    drag = { corner: c.classList.contains('sf-c'), turn: c.classList.contains('sf-r'), y, line: s.line, cy: box.cy };
    drag.off = Math.abs(along(x, y, drag.cy, box.rot)) - s.w * k / 2;
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const s = get(), [x, y] = at(e);
    if (!s) return;
    if (drag.turn) {
      const a = Math.atan2(x - cx, drag.cy - y) * 180 / Math.PI;
      put({ rot: e.shiftKey ? Math.round(a / 15) * 15 : Math.abs(a) < 1.2 ? 0 : Math.round(a * 2) / 2 });
    } else if (drag.corner) put({ w: (Math.abs(along(x, y, drag.cy, box.rot)) - drag.off) * 2 / k }); else put({ line: drag.line - (y - drag.y) / (s.w / s.aspect * k) });
  });
  const end = () => { if (drag) { const turned = drag.turn; drag = null; set({}, true); show(turned); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  host.addEventListener('keydown', (e) => {
    const s = get(), step = e.shiftKey ? 5 : 1; if (!s || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') put({ line: s.line + (e.key === 'ArrowUp' ? 1 : -1) * step * 0.5 / (s.w / s.aspect) }, true);
    else if (e.key === '+' || e.key === '=') put({ w: s.w + 2 }, true);
    else if (e.key === '-') put({ w: s.w - 2 }, true);
    else if ('[]{}'.includes(e.key)) put({ rot: (s.rot || 0) + ('[{'.includes(e.key) ? -1 : 1) * step }, true);      // as on the page
    else return;
    e.preventDefault();
  });
  return { show };
}
const PAD_LINE = 150;                              // the line on the drawing pad
function drawnSig() {
  const pts = padStrokes.flat();
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(Math.max(...xs) - x0, 1), h = Math.max(Math.max(...ys) - y0, 1);
  return { aspect: w / h, line: clamp((PAD_LINE - y0) / h, 0.1, 1.6), strokes: padStrokes.map((s) => s.map(([x, y]) => [+((x - x0) / w).toFixed(4), +((y - y0) / h).toFixed(4)])) };
}
function newSigNow() {
  const p = sigUi.picture, s = sigUi.mode === 'draw' ? drawnSig() : p && { aspect: p.width / p.height, line: p.line ?? SIG_LINE, href: p.href };
  return s && { ...s, w: 130, ...sigUi.at };
}
const newSigFit = sigFitter($('#sig-fit'), 'Your signature shows here', newSigNow, (c) => Object.assign(sigUi.at, c));
// one being turned in the list: how it was before turning, so turning on and on never blurs it (until the list is closed)
const TURN = new Map();
async function keepTurned(s, t) {
  const n = (t.n = (t.n || 0) + 1);
  let to = { ...t.src };
  if (t.src.rot) {
    let pic = null;
    if (t.src.href) { pic = t.pic ||= Object.assign(new Image(), { src: t.src.href }); await pic.decode(); }
    if (t.n !== n || !S.sigs.items.includes(s)) return;                    // turned again meanwhile
    to = turnSig(t.src, pic);
  }
  Object.assign(s, { aspect: to.aspect, w: +to.w.toFixed(1), line: +to.line.toFixed(3) });
  if (to.strokes) s.strokes = to.strokes;
  else if (to.href !== s.img) { s.img = to.href; s.imgKey = newImgKey(); S.images[s.imgKey] = s.img; }     // (a new key: ones already on a page stay as they are)
  saveSigs(); saveStamps();
  document.querySelectorAll('#sig-list li').forEach((li, i) => { const g = S.sigs.items[i]; if (g === s) drawSigPreview(li.querySelector('canvas'), s); });
}
const mySigFit = sigFitter($('#sigs-fit'), 'Pick a signature above', () => {
  const s = sigById(sigListSel);
  if (TURN.has(s?.id)) return TURN.get(s.id).src;
  return s && { aspect: s.aspect, href: s.img, strokes: s.strokes, w: defaultSigSize(s.aspect, s)[0], line: s.line ?? SIG_LINE };
}, (c, done) => {
  const s = sigById(sigListSel);
  if (c.rot != null && !TURN.has(s.id)) TURN.set(s.id, { src: { aspect: s.aspect, href: s.img, strokes: s.strokes, w: defaultSigSize(s.aspect, s)[0], line: s.line ?? SIG_LINE, rot: 0 } });
  const t = TURN.get(s.id);
  if (t) {
    Object.assign(t.src, c);
    if (c.line != null || c.rot != null) for (const d of S.stamps) if (d.withSig && d.sigDy && (sigById(d.sigId) || sigById(S.sigs.fav) || S.sigs.items[0]) === s) delete d.sigDy;
    if (done) keepTurned(s, t).catch((e) => console.warn('turned signature', e));
    return;
  }
  if (c.w != null) s.w = c.w;
  if (c.line != null) {
    s.line = +c.line.toFixed(3);
    // stamps with it follow the line from now on, so a correction made by hand in one would count twice
    for (const d of S.stamps) if (d.withSig && d.sigDy && (sigById(d.sigId) || sigById(S.sigs.fav) || S.sigs.items[0]) === s) delete d.sigDy;
  }
  if (done) { saveSigs(); saveStamps(); }
});
let sigListSel = null;
function renderSigList(selId = sigListSel) {
  sigListSel = selId;
  const ul = $('#sig-list');
  setTimeout(mySigFit.show, 0);
  if (!S.sigs.items.length) { ul.innerHTML = '<li class="empty">No signatures yet. Click "New…" to add one.</li>'; return; }
  ul.innerHTML = '';
  for (const s of S.sigs.items) {
    const li = document.createElement('li');
    if (s.id === selId) li.className = 'sel';
    li.innerHTML = `<span class="star">${s.id === S.sigs.fav ? '★' : ''}</span><canvas width="200" height="56"></canvas><span>${esc(s.name)}</span>`;
    drawSigPreview(li.querySelector('canvas'), s);
    li.onclick = () => renderSigList(s.id);
    li.ondblclick = () => { S.sigs.fav = s.id; saveSigs(); renderSigList(s.id); };
    ul.appendChild(li);
  }
}

$('#sigs-close').onclick = () => $('#dlg-sigs').close();
$('#sigs-new').onclick = () => newSignature();
$('#sigs-rename').onclick = async () => {
  const s = sigById(sigListSel);
  if (!s) return;
  const name = await askText('New name for this signature', s.name, 'Rename');
  if (name && name.trim()) { s.name = name.trim(); saveSigs(); renderSigList(); }
};
$('#sigs-delete').onclick = async () => {
  const s = sigById(sigListSel);
  if (!s || !(await ask(`Delete the signature "${s.name}"?\n\nSignatures already placed in PDFs are not affected.`, { ok: 'Delete' }))) return;
  S.sigs.items = S.sigs.items.filter((x) => x !== s);
  if (S.sigs.fav === s.id) S.sigs.fav = S.sigs.items[0]?.id || null;
  saveSigs(); renderSigList(S.sigs.fav);
};
$('#sigs-fav').onclick = () => { if (sigById(sigListSel)) { S.sigs.fav = sigListSel; saveSigs(); renderSigList(); } };
async function useFavourite() {
  if (!S.pdf) return;
  if (!S.sigs.items.length) { await newSignature(); return; }
  S.activeSig = (sigById(S.sigs.fav) || S.sigs.items[0]).id;
  refreshSigSelect();
  setTool('signature');
  status(`★ ${currentSig().name}: click to place it, or drag to set the size. Esc to cancel.`);
}

/* ---------- letters the PDF's own fonts don't have (Ł Ω ≤ ✓ 日 …) ---------- */
// Helvetica, Times and Courier in a PDF only hold Western European letters. Beside those, Liberation Sans (the
// same shapes and widths as Arial, built in) writes Polish, Greek, Cyrillic, ≤ ≥ → and more as real text. What it
// lacks too, or what would look wrong beside Times or Courier, is drawn from the screen's font as a small sharp
// picture, with the words kept behind it for copying. Nothing is ever saved as "?".
const RTL_RE = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const PLAIN_CH = { '\t': ' ', '\u00a0': ' ', '\u2011': '-', '\r': '', '\u200b': '', '\ufeff': '', '\u00ad': '' };
const plainChars = (t) => t.replace(/[\t\u00a0\u2011\r\u200b\ufeff\u00ad]/g, (ch) => PLAIN_CH[ch]).normalize('NFC');
const hasAll = (set, t) => { for (const ch of t) if (!set.has(ch.codePointAt(0))) return false; return true; };
function extraLetters(doc) {
  const P = PDFLib, N = P.PDFName.of, libs = {}, pics = new Map(), g2 = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const styleKey = (o) => (o.b ? 'b' : '') + (o.i ? 'i' : '');
  const css = (o, px) => `${o.i ? 'italic ' : ''}${o.b ? 'bold ' : ''}${px}px ${o.css}`;
  const setup = (o, px) => { g2.font = css(o, px); g2.fontKerning = 'none'; g2.letterSpacing = `${(o.ls || 0) * px}px`; g2.textBaseline = 'alphabetic'; };
  const cache = new Map();
  // the text cut into pieces: m (the item's own font), l (Liberation Sans), p (picture)
  const pieces = (o) => {
    const key = [o.t, styleKey(o), o.sans, o.css, o.id].join('\n');
    if (cache.has(key)) return cache.get(key);
    const lib = libs[styleKey(o)], t = plainChars(o.t);
    let out = [];
    if (o.whole || RTL_RE.test(t)) out = [{ k: 'p', t }];         // right-to-left: the browser puts the letters in order
    else {
      for (const { segment: q } of seg.segment(t)) {
        const k = hasAll(o.set, q) ? 'm' : o.sans && [...q].length === 1 && lib?.set.has(q.codePointAt(0)) ? 'l' : 'p';
        const last = out[out.length - 1];
        if (last?.k === k) last.t += q; else out.push({ k, t: q });
      }
      for (let i = out.length - 2; i > 0; i--)                     // 日本 日本: one picture, spaces too
        if (out[i].k === 'm' && !out[i].t.trim() && out[i - 1].k === 'p' && out[i + 1].k === 'p') out.splice(i - 1, 3, { k: 'p', t: out[i - 1].t + out[i].t + out[i + 1].t });
    }
    cache.set(key, out);
    return out;
  };
  const pieceW = (o, q) => {                                       // width at size 1
    if (q.k !== 'p') return (q.k === 'm' ? o.font : libs[styleKey(o)].font).widthOfTextAtSize(q.t, 1000) / 1000;
    setup(o, 200); return g2.measureText(q.t).width / 200 - (o.ls || 0);          // (no space after the last letter)
  };
  const picture = (o, t, size) => {
    const key = [t, css(o, 1), o.color, o.outline ? 1 : 0, o.ls || 0, Math.ceil(size / 12)].join('\n');
    if (pics.has(key)) return pics.get(key);
    let px = clamp(Math.ceil(size / 12) * 12 * 400 / 72, 60, 600);  // about 400 dpi
    setup(o, px);
    const wide = g2.measureText(t).width;
    if (wide > 6000) { px *= 6000 / wide; setup(o, px); }
    const m = g2.measureText(t), pad = Math.ceil(px * 0.04) + 2;
    const left = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + pad, asc = Math.ceil(m.actualBoundingBoxAscent) + pad;
    const W = Math.max(1, left + Math.ceil(m.actualBoundingBoxRight) + pad), H = Math.max(1, asc + Math.ceil(m.actualBoundingBoxDescent) + pad);
    g2.canvas.width = W; g2.canvas.height = H;
    setup(o, px);
    g2.fillStyle = g2.strokeStyle = o.color; g2.lineWidth = px * 0.035;
    if (o.outline) g2.strokeText(t, left, asc); else g2.fillText(t, left, asc);
    const d = g2.getImageData(0, 0, W, H).data, rgb = new Uint8Array(W * H * 3), al = new Uint8Array(W * H), c = hexRgb(o.color).map((v) => Math.round(v * 255));
    for (let i = 0, j = 0, k = 0; k < al.length; i += 4, j += 3, k++) {
      al[k] = d[i + 3];
      if (d[i + 3]) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; } else { rgb[j] = c[0]; rgb[j + 1] = c[1]; rgb[j + 2] = c[2]; }
    }
    const cx = doc.context, img = { Type: 'XObject', Subtype: 'Image', Width: W, Height: H, BitsPerComponent: 8 };
    const mask = cx.register(cx.flateStream(al, { ...img, ColorSpace: 'DeviceGray' }));
    const pic = { ref: cx.register(cx.flateStream(rgb, { ...img, ColorSpace: 'DeviceRGB', SMask: mask })), W, H, left, asc, px, w: m.width };
    pics.set(key, pic);
    return pic;
  };
  return {
    // Liberation Sans in the styles these texts need: [{ t, b, i, set }]
    async load(texts) {
      for (const o of texts) {
        const k = styleKey(o);
        if (libs[k] || hasAll(o.set, plainChars(o.t))) continue;
        await loadFontkit(); doc.registerFontkit(window.fontkit);
        const font = await doc.embedFont(await resource(`fonts/LiberationSans-${o.b ? (o.i ? 'BoldItalic' : 'Bold') : o.i ? 'Italic' : 'Regular'}.ttf`), { subset: true });
        libs[k] = { font, set: new Set(font.getCharacterSet()) };
      }
    },
    width: (o, size) => pieces(o).reduce((w, q) => w + pieceW(o, q) * size, 0),
    // operators for one piece of text whose baseline starts at x, y (our space: y points down). It brings its own
    // text object, so call it outside BT … ET, with the fill colour already set. fit: the width to stretch it to
    ops(o, x, y, size, pg, fit = 0) {
      const ops = [], lib = libs[styleKey(o)], libName = () => (pg.names['X:' + styleKey(o)] ||= pg.node.newFontDictionary('QPX', lib.font.ref));
      const sq = fit ? fit / (this.width(o, size) || 1) : 1;
      for (const q of pieces(o)) {
        const w = pieceW(o, q) * size * sq;
        if (q.k !== 'p') {
          const own = q.k === 'm';
          ops.push(P.beginText(), P.setFontAndSize(own ? o.fname : libName(), size), P.setTextMatrix(sq, 0, own ? o.skew || 0 : 0, -1, x, y));
          if (own && o.fauxBold) ops.push(P.setStrokingRgbColor(...hexRgb(o.color)), P.setLineWidth(size * 0.035), P.setTextRenderingMode(P.TextRenderingMode.FillAndStroke));
          ops.push(P.showText((own ? o.font : lib.font).encodeText(q.t)), P.setTextRenderingMode(P.TextRenderingMode.Fill), P.endText());
        } else if (q.t.trim()) {
          const c = picture(o, q.t, size), u = size / c.px;
          // the words behind the picture: real invisible text where a font has them, otherwise a note for copying
          const real = lib && !RTL_RE.test(q.t) && hasAll(lib.set, q.t), lw = real && lib.font.widthOfTextAtSize(q.t, size);
          if (real && lw) ops.push(P.beginText(), P.setFontAndSize(libName(), size), P.setTextRenderingMode(P.TextRenderingMode.Invisible),
            P.setTextMatrix(w / lw, 0, 0, -1, x, y), P.showText(lib.font.encodeText(q.t)), P.setTextRenderingMode(P.TextRenderingMode.Fill), P.endText());
          else ops.push(P.PDFOperator.of('BDC', [N('Span'), doc.context.obj({ ActualText: P.PDFHexString.fromText(q.t) })]));
          const name = (pg.names['P:' + c.ref.toString()] ||= pg.node.newXObject('QPLet', c.ref));
          ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(c.W * u * sq, 0, 0, -c.H * u, x - c.left * u * sq, y - c.asc * u + c.H * u), P.drawObject(name), P.popGraphicsState());
          if (!(real && lw)) ops.push(P.endMarkedContent());
        }
        x += w;
      }
      return ops;
    },
  };
}

/* ============================== building the output PDF ============================== */
function invert([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
function itemOps(it, ctx) {
  if (it.kind === 'note' || it.kind === 'field') return [];   // comments are saved as PDF annotations (addNoteAnnots), fields as form fields
  const P = PDFLib, ops = [P.pushGraphicsState()];
  if (it.dash && LINE_STYLE_KINDS.has(it.kind)) { const w = it.width || 2; ops.push(P.setDashPattern(it.dash === 'dot' ? [0, w * 2] : [w * 3, w * 2.5], 0)); }
  const turned = (it.rot && ROT_KINDS.has(it.kind)) || (it.prot && PROT_KINDS.has(it.kind));
  if (turned) {                                       // turn around the centre, same as on screen
    const deg = ROT_KINDS.has(it.kind) ? it.rot : it.prot, [pcx, pcy] = ROT_KINDS.has(it.kind) ? [it.x + it.w / 2, it.y + it.h / 2] : protCentre(it);
    const a = (deg * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), cx = pcx, cy = pcy;
    ops.push(P.concatTransformationMatrix(c, sn, -sn, c, cx - c * cx + sn * cy, cy - sn * cx - c * cy));
  }
  const [r, g, b] = hexRgb(it.color);
  const poly = (pts) => { ops.push(P.moveTo(...pts[0])); for (const p of pts.slice(1)) ops.push(P.lineTo(...p)); };
  const rect = (x, y, w, h) => { poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); ops.push(P.closePath()); };
  switch (it.kind) {
    case 'highlight':
      ops.push(P.setGraphicsState(ctx.hlState()), P.setFillingRgbColor(r, g, b)); rect(it.x, it.y, it.w, it.h); ops.push(P.fill()); break;
    case 'whiteout': case 'redact':
      ops.push(P.setFillingRgbColor(r, g, b)); rect(it.x, it.y, it.w, it.h); ops.push(P.fill()); break;
    case 'cloud': {
      const sg = cloudSegs(it);
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width), P.moveTo(...sg[0][0]));
      for (const q of sg) ops.push(P.appendBezierCurve(...q[1], ...q[2], ...q[3]));
      ops.push(P.closePath(), P.stroke());
      break;
    }
    case 'rect': case 'rrect': {
      const rr = rrectRadius(it);
      if (!(rr > 0)) { ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width)); rect(it.x, it.y, it.w, it.h); ops.push(P.stroke()); break; }
      const k = 0.5522847498 * rr, { x, y, w, h } = it;
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width),
        P.moveTo(x + rr, y), P.lineTo(x + w - rr, y), P.appendBezierCurve(x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr),
        P.lineTo(x + w, y + h - rr), P.appendBezierCurve(x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h),
        P.lineTo(x + rr, y + h), P.appendBezierCurve(x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr),
        P.lineTo(x, y + rr), P.appendBezierCurve(x, y + rr - k, x + rr - k, y, x + rr, y), P.closePath(), P.stroke());
      break;
    }
    case 'ellipse': {
      const k = 0.5522847498, cx = it.x + it.w / 2, cy = it.y + it.h / 2, rx = it.w / 2, ry = it.h / 2;
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width), P.moveTo(cx + rx, cy),
        P.appendBezierCurve(cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry),
        P.appendBezierCurve(cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy),
        P.appendBezierCurve(cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry),
        P.appendBezierCurve(cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy), P.closePath(), P.stroke());
      break;
    }
    case 'bubble': {
      const G = bubbleGeom(it), rr = G.r, k = 0.5522847498 * rr, { x, y, w, h } = it;
      ops.push(P.setFillingRgbColor(1, 1, 1), P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width),
        P.moveTo(x + rr, y), P.lineTo(x + w - rr, y), P.appendBezierCurve(x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr),
        P.lineTo(x + w, y + h - rr), P.appendBezierCurve(x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h),
        P.lineTo(x + rr, y + h), P.appendBezierCurve(x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr),
        P.lineTo(x, y + rr), P.appendBezierCurve(x, y + rr - k, x + rr - k, y, x + rr, y), P.closePath(), P.fillAndStroke());
      if (G.tail) {
        const T = G.tail;
        poly([T.i1, T.b1, T.tip, T.b2, T.i2]); ops.push(P.closePath(), P.fill());
        poly([T.b1, T.tip, T.b2]); ops.push(P.stroke());
      }
      if (it.text) {
        const pad = bubblePad(it);
        ops.push(P.setFillingRgbColor(0, 0, 0), P.beginText(), P.setFontAndSize(ctx.fontName(), it.size));
        wrapText(it.text, it.size, Math.max(10, it.w - 2 * pad)).forEach((line, i) => {
          const t = plainChars(line), ly = y + pad + it.size * BASELINE + i * it.size * LINE_H;
          if (hasAll(ctx.charset, t)) { ops.push(P.setTextMatrix(1, 0, 0, -1, x + pad, ly), P.showText(ctx.font.encodeText(t))); return; }
          ops.push(P.endText(), ...ctx.extra.ops({ t, font: ctx.font, set: ctx.charset, fname: ctx.fontName(), css: FONT_CSS, color: '#000000', sans: true }, x + pad, ly, it.size, ctx.pg), P.beginText(), P.setFontAndSize(ctx.fontName(), it.size));
        });
        ops.push(P.endText());
      }
      break;
    }
    case 'pen':
      if (it.hl) ops.push(P.setGraphicsState(ctx.hlState()));
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width));
      poly(it.points.length === 1 ? [it.points[0], [it.points[0][0] + 0.01, it.points[0][1]]] : it.points);
      ops.push(P.stroke());
      break;
    case 'check': case 'cross':
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(stampWidth(it)));
      for (const s of it.kind === 'check' ? CHECK_PTS : CROSS_PTS) poly(s.map(([px, py]) => [it.x + px * it.w, it.y + py * it.h]));
      ops.push(P.stroke());
      break;
    case 'marker': {
      const k = 0.5522847498, cx = it.x + it.w / 2, cy = it.y + it.h / 2, rr = it.w / 2, fs = markerFont(it), label = String(it.n);
      ops.push(P.setFillingRgbColor(r, g, b), P.moveTo(cx + rr, cy),
        P.appendBezierCurve(cx + rr, cy + k * rr, cx + k * rr, cy + rr, cx, cy + rr),
        P.appendBezierCurve(cx - k * rr, cy + rr, cx - rr, cy + k * rr, cx - rr, cy),
        P.appendBezierCurve(cx - rr, cy - k * rr, cx - k * rr, cy - rr, cx, cy - rr),
        P.appendBezierCurve(cx + k * rr, cy - rr, cx + rr, cy - k * rr, cx + rr, cy), P.closePath(), P.fill());
      const tw = ctx.bold.widthOfTextAtSize(label, fs);
      ops.push(P.setFillingRgbColor(...hexRgb(contrastOn(it.color))), P.beginText(), P.setFontAndSize(ctx.boldName(), fs),
        P.setTextMatrix(1, 0, 0, -1, cx - tw / 2, cy + fs * 0.36), P.showText(ctx.bold.encodeText(label)), P.endText());
      break;
    }
    case 'stamp': {
      const P_ = stampParts(it);
      const stroke = (q) => { ops.push(P.setLineWidth(q.sw)); if (q.dash) ops.push(P.setDashPattern(q.dash, 0), P.setLineCap(q.dash[0] ? P.LineCapStyle.Butt : P.LineCapStyle.Round)); ops.push(...pdfSteps(stampOutline(q)), P.stroke()); if (q.dash) ops.push(P.setDashPattern([], 0), P.setLineCap(P.LineCapStyle.Round)); };
      if (it.tex) ops.push(...pdfSteps(stampWear(it)), P.clipEvenOdd(), P.endPath());
      if (it.ink) ops.push(P.setGraphicsState(ctx.inkState(it.ink)));
      ops.push(P.setStrokingRgbColor(r, g, b));
      if (it.pic) { ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(it.w, 0, 0, -it.h, it.x, it.y + it.h), P.drawObject(ctx.imageName(it.img)), P.popGraphicsState()); break; }
      if (P_.fill && !it.fill) ops.push(P.pushGraphicsState(), P.setGraphicsState(ctx.inkState(+(0.13 * (it.ink || 1)).toFixed(3))));      // a light tint
      if (P_.fill) ops.push(P.setFillingRgbColor(r, g, b), ...pdfSteps(stampOutline(P_.fill)), P.fill());
      if (P_.fill && !it.fill) ops.push(P.popGraphicsState());
      for (const q of P_.borders) stroke(q);
      if (P_.on) { if (it.ink) ops.push(P.setGraphicsState(ctx.plainState())); ops.push(P.setStrokingRgbColor(...hexRgb(P_.on))); }      // on a filled stamp: the letters' colour, not mixed into the fill
      for (const q of P_.rings) stroke(q);
      for (const q of P_.logos) ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(q.w, 0, 0, -q.h, q.x, q.y + q.h), P.drawObject(ctx.imageName(it.logo)), P.popGraphicsState());
      for (const q of P_.boxes) { if (q.color) ops.push(P.setStrokingRgbColor(...hexRgb(q.color))); stroke(q); if (q.color) ops.push(P.setStrokingRgbColor(...(P_.on ? hexRgb(P_.on) : [r, g, b]))); }
      if (P_.rule) {
        ops.push(P.setLineWidth(P_.rule.sw), P.setLineCap(P.LineCapStyle.Butt));
        if (P_.rule.dash) ops.push(P.setDashPattern(P_.rule.dash, 0));
        ops.push(P.moveTo(P_.rule.x1, P_.rule.y), P.lineTo(P_.rule.x2, P_.rule.y), P.stroke(), P.setDashPattern([], 0), P.setLineCap(P.LineCapStyle.Round));
      }
      for (const t of P_.texts) {
        const label = plainChars(t.t), [sfName, sFont, sSet] = ctx.stampFont(it, t.thin);
        if (!label) continue;
        const co = Math.cos(t.a || 0), si = Math.sin(t.a || 0);
        if (t.a && !hasAll(sSet, label)) {
          ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(co, si, -si, co, t.x, t.y), ...ctx.extra.ops({ t: label, b: true, set: sSet, whole: true, css: stampFontCss(it), color: t.color || it.color }, 0, 0, t.f, ctx.pg, t.w), P.popGraphicsState());
          continue;
        }
        if (!hasAll(sSet, label)) {                  // letters its font doesn't have: the whole line as the screen draws it
          ops.push(...ctx.extra.ops({ t: label, b: !t.thin, set: sSet, whole: true, css: stampFontCss(it), color: t.color || it.color, ls: t.ls || 0, outline: t.outline }, t.x, t.y, t.f, ctx.pg, t.w));
          continue;
        }
        const tc = (t.ls || 0) * t.f, n = [...label].length;
        const squeeze = (t.w / (plainWidth(sFont, label) * t.f + tc * (n - 1))) * 100;     // stretch to the same width as on screen
        ops.push(P.setFillingRgbColor(...(t.color ? hexRgb(t.color) : [r, g, b])), P.beginText(), P.setFontAndSize(sfName, t.f), P.setCharacterSqueeze(squeeze), P.setCharacterSpacing(tc));
        if (t.outline) ops.push(P.setLineWidth(t.f * 0.035), P.setTextRenderingMode(P.TextRenderingMode.Outline));
        ops.push(P.setTextMatrix(co, si, si, -co, t.x, t.y), P.showText(sFont.encodeText(label)));
        if (t.outline) ops.push(P.setTextRenderingMode(P.TextRenderingMode.Fill));
        ops.push(P.endText());
      }
      const sg = P_.sig;
      if (sg && it.img) {
        ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(sg.w, 0, 0, -sg.h, sg.x, sg.y + sg.h), P.drawObject(ctx.imageName(it.img)), P.popGraphicsState());
      } else if (sg) {
        ops.push(P.setStrokingRgbColor(...hexRgb(P_.on || it.sigColor || '#0d2a8a')), P.setLineWidth(Math.max(0.5, sg.w / 110)));
        for (const st of it.sigStrokes) poly((st.length === 1 ? [st[0], [st[0][0] + 0.001, st[0][1]]] : st).map(([px, py]) => [sg.x + px * sg.w, sg.y + py * sg.h]));
        ops.push(P.stroke());
      }
      break;
    }
    case 'line': case 'underline': case 'strike': case 'arrow':
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width));
      poly([[it.x1, it.y1], [it.x2, it.y2]]);
      if (it.kind === 'arrow') { const [h1, h2] = arrowHead(it); poly([h1, [it.x2, it.y2], h2]); }
      ops.push(P.stroke());
      break;
    case 'signature':
      if (it.img) {                     // picture: unit square -> the box (our y axis points down)
        ops.push(P.concatTransformationMatrix(it.w, 0, 0, -it.h, it.x, it.y + it.h), P.drawObject(ctx.imageName(it.img)));
        break;
      }
      ops.push(P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.width));
      for (const s of it.strokes) {
        const pts = (s.length === 1 ? [s[0], [s[0][0] + 0.001, s[0][1]]] : s).map(([px, py]) => [it.x + px * it.w, it.y + py * it.h]);
        poly(pts);
      }
      ops.push(P.stroke());
      break;
    case 'text': {
      if (it.cover) { ops.push(P.setFillingRgbColor(...hexRgb(it.cover.c))); rect(it.cover.x, it.cover.y, it.cover.w, it.cover.h); ops.push(P.fill()); }
      if (!it.text.trim()) break;
      const more = (sg) => { const [fname, font, set, f] = ctx.fontFor(it, sg); return { t: sg.t, b: !!sg.b, i: !!sg.i, fname, font, set, color: it.color, css: it.font ? it.font.css : FONT_CSS, sans: !f || (!f.ps && (f.std || 'Helvetica') === 'Helvetica'), skew: f?.fauxItalic ? 0.2 : 0, fauxBold: !!f?.fauxBold, id: fname }; };
      const L = textLayout(it, (sg) => { const [, fnt, fset] = ctx.fontFor(it, sg), t = plainChars(sg.t); return hasAll(fset, t) ? fnt.widthOfTextAtSize(t, it.size) : ctx.extra.width(more(sg), it.size); });
      ops.push(P.setFillingRgbColor(r, g, b));
      const bars = textDecoBars(it, L);
      for (const [bx, by, bw, bh] of bars) rect(bx, by, bw, bh);
      if (bars.length) ops.push(P.fill());
      ops.push(P.beginText(), P.setStrokingRgbColor(r, g, b), P.setLineWidth(it.size * 0.035));
      let stroked = false;
      for (const line of L) for (const sg of line.segs) {
        const [fname, fnt, fset, f] = ctx.fontFor(it, sg), fb = !!f?.fauxBold, skew = f?.fauxItalic ? 0.2 : 0, t = plainChars(sg.t);
        if (!hasAll(fset, t)) {                       // in its place among the others, so the words copy in order
          if (stroked) { ops.push(P.setTextRenderingMode(P.TextRenderingMode.Fill)); stroked = false; }
          ops.push(P.endText(), ...ctx.extra.ops(more(sg), sg.x, line.y, it.size, ctx.pg), P.beginText()); continue;
        }
        if (fb !== stroked) { ops.push(P.setTextRenderingMode(fb ? P.TextRenderingMode.FillAndStroke : P.TextRenderingMode.Fill)); stroked = fb; }
        // y axis points down in our space, so flip the text back upright
        ops.push(P.setFontAndSize(fname, it.size), P.setTextMatrix(1, 0, skew, -1, sg.x, line.y), P.showText(fnt.encodeText(t)));
      }
      if (stroked) ops.push(P.setTextRenderingMode(P.TextRenderingMode.Fill));
      ops.push(P.endText());
      break;
    }
  }
  ops.push(P.popGraphicsState());
  return ops;
}

/* ---------- Edit text: take the original words out of the page when saving ---------- */
// An edited line is drawn as new text over a cover. Without this, the old words would still be in the file under
// the cover: found by search, copied by copy-paste. When saving, the page's own text-drawing commands that start
// inside an edit's cover are removed from the page's content. Only where that is clearly safe: the whole command
// lies inside the cover, and nothing later on the same line relies on where it ended. Anything else (text inside
// a form XObject, a line that runs on past the cover, a content stream shared with another page) keeps the cover only.
function pdfTokens(s) {                          // content stream → tokens with their start and end offsets
  const out = [], n = s.length, WS = ' \t\r\n\f\0', DELIM = '()<>[]{}/%';
  let i = 0;
  while (i < n) {
    const ch = s[i];
    if (WS.includes(ch)) { i++; continue; }
    if (ch === '%') { while (i < n && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    const start = i;
    if (ch === '(') {                            // literal string, nested brackets and \ escapes
      let depth = 0, v = '';
      for (; i < n; i++) {
        const c = s[i];
        if (c === '\\') { v += c + s[i + 1]; i++; continue; }
        if (c === '(') { depth++; if (depth === 1) continue; }
        if (c === ')') { depth--; if (depth === 0) { i++; break; } }
        v += c;
      }
      out.push({ t: 'str', v, start, end: i }); continue;
    }
    if (ch === '<' && s[i + 1] === '<') { out.push({ t: '<<', start, end: i + 2 }); i += 2; continue; }
    if (ch === '>' && s[i + 1] === '>') { out.push({ t: '>>', start, end: i + 2 }); i += 2; continue; }
    if (ch === '<') { const e = s.indexOf('>', i); i = e < 0 ? n : e + 1; out.push({ t: 'hex', v: s.slice(start + 1, i - 1).replace(/\s/g, ''), start, end: i }); continue; }
    if (ch === '[' || ch === ']' || ch === '{' || ch === '}') { out.push({ t: ch, start, end: i + 1 }); i++; continue; }
    if (ch === '/') { i++; while (i < n && !WS.includes(s[i]) && !DELIM.includes(s[i])) i++; out.push({ t: 'name', v: s.slice(start, i), start, end: i }); continue; }
    while (i < n && !WS.includes(s[i]) && !DELIM.includes(s[i])) i++;
    if (i === start) { i++; continue; }          // a stray ) or >
    const w = s.slice(start, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) { out.push({ t: 'num', v: +w, start, end: i }); continue; }
    out.push({ t: 'op', v: w, start, end: i });
    if (w === 'ID') {                            // inline image data: skip to EI
      let j = i + 1;
      for (;;) {
        const k = s.indexOf('EI', j);
        if (k < 0) { j = n; break; }
        if (WS.includes(s[k - 1]) && (k + 2 >= n || WS.includes(s[k + 2]))) { j = k; break; }
        j = k + 2;
      }
      i = j;
    }
  }
  return out;
}
const mul6 = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
                        m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
// Where each text command on the page starts and ends, as pdf.js reads the page (exact letter widths). One entry per
// text command in the page's own content, in order; commands inside form XObjects are left out (they are not in it).
async function pageShowRuns(proxy) {
  const O = S.pdfjs.OPS, ol = await proxy.getOperatorList({ annotationMode: S.pdfjs.AnnotationMode.DISABLE });
  const runs = [], stack = [];
  let g = { ctm: [1, 0, 0, 1, 0, 0], size: 0, fm: 0.001, th: 1, tc: 0, tw: 0, tl: 0, rise: 0, tr: 0, dir: 1, vert: false };
  let tm = null, tlm = null, form = 0;
  for (let k = 0; k < ol.fnArray.length; k++) {
    const fn = ol.fnArray[k], a = ol.argsArray[k] || [];
    if (fn === O.paintFormXObjectBegin) { form++; continue; }
    if (fn === O.paintFormXObjectEnd) { form--; continue; }
    if (form) continue;
    const move = (x, y) => { tlm = mul6([1, 0, 0, 1, x, y], tlm || [1, 0, 0, 1, 0, 0]); tm = tlm; };
    switch (fn) {
      case O.save: stack.push({ ...g }); break;
      case O.restore: g = stack.pop() || g; break;
      case O.transform: g.ctm = mul6(a, g.ctm); break;
      case O.beginText: tm = tlm = [1, 0, 0, 1, 0, 0]; break;
      case O.endText: tm = tlm = null; break;
      case O.setFont: {
        let f = null;
        try { f = proxy.commonObjs.get(a[0]); } catch (e) { /* not loaded */ }
        g.fm = f?.fontMatrix?.[0] || 0.001; g.vert = !!f?.vertical || !!f?.isType3Font; g.size = Math.abs(a[1]); g.dir = a[1] < 0 ? -1 : 1;
        break;
      }
      case O.setTextMatrix: { const m = a[0] && a[0].length === 6 ? [...a[0]] : [...a]; tlm = tm = m; break; }
      case O.moveText: move(a[0], a[1]); break;
      case O.setLeadingMoveText: g.tl = -a[1]; move(a[0], a[1]); break;
      case O.nextLine: move(0, -g.tl); break;
      case O.setLeading: g.tl = a[0]; break;
      case O.setHScale: g.th = a[0] / 100; break;
      case O.setCharSpacing: g.tc = a[0]; break;
      case O.setWordSpacing: g.tw = a[0]; break;
      case O.setTextRise: g.rise = a[0]; break;
      case O.setTextRenderingMode: g.tr = a[0]; break;
      case O.showText: {
        if (!tm) { runs.push(null); break; }
        let x = 0, n = 0;
        for (const gl of a[0] || []) {
          if (typeof gl === 'number') { x -= (gl * g.size) / 1000; continue; }
          if (!gl) continue;
          n++; x += gl.width * g.size * g.fm + ((gl.isSpace ? g.tw : 0) + g.tc) * g.dir;
        }
        const trm = mul6(tm, g.ctm), up = g.rise + g.size * 0.3;
        runs.push({ p0: apply6(trm, 0, up), p1: apply6(trm, x * g.th, up), x, size: g.size, n, ok: !g.vert && g.tr < 4 && g.size > 0 });
        tm = mul6([1, 0, 0, 1, x * g.th, 0], tm);
        break;
      }
      default: break;
    }
  }
  return runs;
}
// take the covered original words out of one page; rects in the page's user space; refUse: how many pages use each stream
async function stripEditedText(doc, page, proxy, rects, refUse) {
  const P = PDFLib, ctx = doc.context, refs = contentRefs(page.node);
  if (!refs.length || refs.some((r) => (refUse.get(refKey(r)) || 0) > 1)) return null;
  const parts = [];
  for (const r of refs) {
    const o = ctx.lookup(r);
    try {
      if (o instanceof P.PDFRawStream) parts.push(P.decodePDFRawStream(o).decode());
      else if (o && o.getUnencodedContents) parts.push(o.getUnencodedContents());
      else return 0;
    } catch (e) { console.warn('content stream', e); return 0; }
  }
  let s = '';
  for (const b of parts) { for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); s += '\n'; }
  // the text commands as written, each with its operands
  const shows = [];
  let args = [];
  for (const tk of pdfTokens(s)) {
    if (tk.t !== 'op') { args.push(tk); continue; }
    if (tk.v === 'Tj' || tk.v === 'TJ' || tk.v === "'" || tk.v === '"') shows.push({ op: tk.v, start: args.length ? args[0].start : tk.start, end: tk.end, nums: args.filter((x) => x.t === 'num').map((x) => x.v) });
    args = [];
  }
  const runs = await pageShowRuns(proxy);
  if (runs.length !== shows.length) return 0;          // read differently from pdf.js: leave the page as it is
  const inside = (q) => rects.findIndex((r) => q[0] >= r[0] - 1 && q[0] <= r[2] + 1 && q[1] >= r[1] - 1 && q[1] <= r[3] + 1);
  const cuts = [];
  shows.forEach((sh, k) => {
    const r = runs[k];
    if (!r || !r.ok || !r.n) return;
    const i0 = inside(r.p0);
    if (i0 < 0 || inside(r.p1) !== i0) return;          // starts or ends outside the cover: keep it (the cover still hides it)
    // the same move, without the letters: a TJ of spacing only, so the text after it stays where it was
    const n = (-r.x * 1000 / r.size).toFixed(3);
    const rep = sh.op === "'" ? `T* [${n}] TJ` : sh.op === '"' ? `${sh.nums[0] ?? 0} Tw ${sh.nums[1] ?? 0} Tc T* [${n}] TJ` : `[${n}] TJ`;
    cuts.push([sh.start, sh.end, rep]);
  });
  if (!cuts.length) return 0;
  let out = '', at = 0;
  const back = [];                                   // for reopening: where, what stands there now, what stood there
  for (const [a, b, rep] of cuts) { out += s.slice(at, a); back.push([out.length, rep, s.slice(a, b)]); out += rep; at = b; }
  out += s.slice(at);
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  ctx.assign(refs[0], ctx.flateStream(bytes));
  for (const r of refs.slice(1)) ctx.assign(r, ctx.flateStream(new Uint8Array(0)));
  return { n: out.length, back };
}
// reopening a file saved with edited text: the original words go back under their covers, in their own font, so an edit
// can still be undone. Only if the page's content is exactly as pdFU left it (nothing else changed the file since)
function unstripText(doc, refs, cut) {
  const P = PDFLib, o = refs.length ? doc.context.lookup(refs[0]) : null;
  if (!(o instanceof P.PDFRawStream) || !Array.isArray(cut?.back)) return;
  const b = P.decodePDFRawStream(o).decode();
  if (b.length !== cut.n) return;
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
  if (!cut.back.every(([at, now]) => s.startsWith(now, at))) return;
  let out = '', at = 0;
  for (const [i, now, was] of cut.back) { out += s.slice(at, i) + was; at = i + now.length; }
  out += s.slice(at);
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
  doc.context.assign(refs[0], doc.context.flateStream(bytes));
}
const APP = S;
// of: the document to write, the open one unless said ({ baseBytes, items, hf, wm, pages, images, … })
// editable (a redacted copy only): the pages without boxes keep their markups, comments and bookmarks as they are here.
// Making it can take a while: it is made from a copy of the work as it is now, whatever happens to it meanwhile
async function buildPdf({ redacted = false, editable = false, notes = true, of: S = APP } = {}) {
  const P = PDFLib;
  commitNoteText();
  const src = S === APP ? currentBytes() : S.baseBytes, own = (v) => (v ? JSON.parse(JSON.stringify(v)) : v);
  S = { ...S, items: own(S.items), hf: own(S.hf), wm: own(S.wm), bm: own(S.bm), images: { ...S.images }, pages: [...S.pages] };
  let doc;
  try { doc = await P.PDFDocument.load(await src, { updateMetadata: false }); }
  catch (e) {
    if (/encrypt/i.test(e.message)) throw new Error('This PDF is encrypted (password or permission protected). pdFU can view and mark it up, but cannot save it.');
    throw e;
  }
  const font = await doc.embedFont(P.StandardFonts.Helvetica);
  const bold = S.items.some((i) => i.kind === 'marker' || i.kind === 'stamp') ? await doc.embedFont(P.StandardFonts.HelveticaBold) : null;
  const boldChars = new Set(bold ? bold.getCharacterSet() : []);
  const charset = new Set(font.getCharacterSet());
  const redactPages = new Set(redacted ? S.items.filter((i) => i.kind === 'whiteout' || i.kind === 'redact' || i.cover).map((i) => i.page) : []);
  // fonts for edited PDF text: the standard PDF fonts, or the same font from this computer (embedded, only the letters used)
  const fonts = {}, fkOf = new Map(), runFonts = new Map();
  const fontItems = [];
  for (const it of S.items) {
    if (it.kind !== 'text' || !it.text.trim() || redactPages.has(it.page)) continue;
    if (!it.runs) { fontItems.push(it); continue; }
    const by = {};                                       // a mixed box: one font per style it uses
    for (const r of it.runs) (by[runKey(r)] ||= { kind: 'text', text: '', b: r.b, i: r.i }).text += r.t;
    for (const v of Object.values(by)) {
      const fam = fontFam(it);
      v.font = it.font && !!it.font.bold === v.b && !!it.font.italic === v.i ? it.font
        : fam === 'std:Helvetica' && !v.b && !v.i ? undefined : await makeFont(fam, v.b, v.i);
      fontItems.push(v);
    }
    runFonts.set(it, by);
  }
  for (const it of fontItems) {
    if (!it.font) continue;
    const f = it.font, key = f.ps ? 'L:' + f.ps : 'S:' + stdFace(f);
    if (key in fonts) { const k = fonts[key] ? key : 'S:' + stdFace(f); fkOf.set(it, k); if (!fonts[k]) fonts[k] = await doc.embedFont(stdFace(f)); continue; }
    fonts[key] = null;
    try {
      if (f.ps) {
        const bytes = await localFontBytes(f.ps);
        if (bytes) { await loadFontkit(); doc.registerFontkit(window.fontkit); fonts[key] = await doc.embedFont(bytes, { subset: true }); }
      } else fonts[key] = await doc.embedFont(stdFace(f));
    } catch (e) { console.warn('font', f.ps, e); }
    const k = fonts[key] ? key : 'S:' + stdFace(f); fkOf.set(it, k);
    if (!fonts[k]) fonts[k] = await doc.embedFont(stdFace(f));
  }
  const stampFonts = {}, stampSets = {};               // bold Times / Courier for stamps that use them
  for (const it of S.items) {
    const main = it.kind === 'stamp' && !it.pic && (STAMP_FONTS[it.font] || STAMP_FONTS.sans)[1], thin = main && it.rs?.some((x) => x.n) && STAMP_THIN[main];
    if (thin && !stampFonts[thin]) { stampFonts[thin] = await doc.embedFont(thin); stampSets[thin] = new Set(stampFonts[thin].getCharacterSet()); }
    const face = main;
    if (!face || face === 'Helvetica-Bold' || stampFonts[face]) continue;
    if (face === 'Oswald-Bold') { await loadFontkit(); doc.registerFontkit(window.fontkit); stampFonts[face] = await doc.embedFont(await resource('stampfont/oswald-700.woff'), { subset: true }); }
    else stampFonts[face] = await doc.embedFont(face);
    stampSets[face] = new Set(stampFonts[face].getCharacterSet());
  }
  const fontSets = Object.fromEntries(Object.entries(fonts).filter(([, v]) => v).map(([k, v]) => [k, new Set(v.getCharacterSet())]));
  const extra = extraLetters(doc), extraTexts = [];
  for (const it of S.items) {
    if (redactPages.has(it.page)) continue;
    if (it.kind === 'bubble' && it.text) extraTexts.push({ t: it.text.replace(/\n/g, ''), set: charset });
    if (it.kind === 'text') for (const r of textRuns(it)) {
      const k = fkOf.get(runFonts.get(it)?.[runKey(r)] || it);
      extraTexts.push({ t: r.t.replace(/\n/g, ''), b: !!r.b, i: !!r.i, set: (k && fontSets[k]) || charset });
    }
  }
  await extra.load(extraTexts);
  const byPage = new Map();
  for (const it of S.items) {
    if (it.kind === 'text' && !it.text.trim() && !it.cover) continue;
    if (it.kind === 'pen' && !it.points.length) continue;
    if (!byPage.has(it.page)) byPage.set(it.page, []);
    byPage.get(it.page).push(it);
  }
  const layer = {}, cut = {};
  const pages = doc.getPages();
  let refUse = null;
  // header & footer: the pages it shows on, and its font
  const hf = S.hf, hfPages = new Set();
  let hfFont = null, hfSet = null;
  if (hf) {
    for (let i = 0; i < pages.length; i++) {
      const L = !redactPages.has(i) && hfLayout(hf, i, pages.length, S.pages[i].w, S.pages[i].h);
      if (L && (L.texts.length || L.pics.length)) hfPages.add(i);
    }
    if (hfPages.size) { const f = HF_FONTS[hf.font] || HF_FONTS.sans; hfFont = await doc.embedFont(f[hf.bold ? 1 : 0]); hfSet = new Set(hfFont.getCharacterSet());
      for (const i of hfPages) await extra.load(hfLayout(hf, i, pages.length, S.pages[i].w, S.pages[i].h).texts.map(([t]) => ({ t, b: !!hf.bold, set: hfSet }))); }
  }
  for (const i of hfPages) if (!byPage.has(i)) byPage.set(i, []);
  // the watermark: the pages it shows on, and its font
  const wm = S.wm, wmPages = new Set();
  let wmFont = null, wmSet = null;
  for (let i = 0; wm && i < pages.length; i++) if (!redactPages.has(i) && wmOn(wm, i, pages.length)) { wmPages.add(i); if (!byPage.has(i)) byPage.set(i, []); }
  if (wmPages.size && wm.kind !== 'image') {
    const face = (STAMP_FONTS[wm.font] || STAMP_FONTS.sans)[1];
    if (face === 'Oswald-Bold') { await loadFontkit(); doc.registerFontkit(window.fontkit); wmFont = await doc.embedFont(await resource('stampfont/oswald-700.woff'), { subset: true }); }
    else wmFont = await doc.embedFont(face);
    wmSet = new Set(wmFont.getCharacterSet());
  }
  const usedImages = {}, embedded = {};
  for (const it of S.items) for (const k of [it.img, it.kind === 'stamp' && it.logo]) if (k && S.images[k] && !redactPages.has(it.page)) usedImages[k] = S.images[k];
  if (hfPages.size) for (const slot of HF_SLOTS) { const p = hfPic(hf, slot); if (p) usedImages[p.img] = S.images[p.img]; }
  if (wmPages.size && wm.kind === 'image') usedImages[wm.img] = S.images[wm.img];
  for (const [key, url] of Object.entries(usedImages)) embedded[key] = await doc.embedPng(dataUrlBytes(url));
  for (const [pi, list] of byPage) {
    if (redactPages.has(pi) || !pages[pi]) continue;
    const page = pages[pi];
    const edits = list.filter((it) => it.kind === 'text' && it.cover);
    if (edits.length) {                                   // the original words under edited lines leave the file
      if (!refUse) { refUse = new Map(); for (const pg of pages) for (const r of contentRefs(pg.node)) refUse.set(refKey(r), (refUse.get(refKey(r)) || 0) + 1); }
      const inv = invert(S.pages[pi].transform);
      const rects = edits.map(({ cover: c }) => {
        const pts = [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]].map(([x, y]) => apply6(inv, x, y));
        return [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
      });
      try { const c = await stripEditedText(doc, page, S.pages[pi].proxy, rects, refUse); if (c) cut[pi] = c; } catch (e) { console.warn('edited text', e); }
    }
    const before = contentRefs(page.node).map(refKey);   // taken before pdf-lib adds its q/Q wrapper streams, so those
    page.node.normalize();                                // count as ours and are taken out again on reopening
    let fontName = null, hl = null, boldName = null;
    const imgNames = {};
    const ctx = {
      font, charset, bold, boldChars, extra, pg: { node: page.node, names: {} },
      boldName: () => (boldName ||= page.node.newFontDictionary('QPHelvB', bold.ref)),
      imageName: (key) => (imgNames[key] ||= page.node.newXObject('QPImg', embedded[key].ref)),
      fontName: () => (fontName ||= page.node.newFontDictionary('QPHelv', font.ref)),
      stampFont: (it, thin = false) => {
        const main = (STAMP_FONTS[it.font] || STAMP_FONTS.sans)[1], face = (thin && STAMP_THIN[main]) || main, f = stampFonts[face];
        if (face === 'Helvetica-Bold' || !f) return [ctx.boldName(), bold, boldChars];
        return [(ctx.fnames['B:' + face] ||= page.node.newFontDictionary('QPSF', f.ref)), f, stampSets[face]];
      },
      inkState: (a) => (ctx.inks[a] ||= page.node.newExtGState('QPInk', doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: a, CA: a, BM: 'Multiply' })))),
      inks: {},
      plainState: () => (ctx.inks.plain ||= page.node.newExtGState('QPInk', doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: 1, CA: 1, BM: 'Normal' })))),
      fontFor: (it, r) => {                  // [resource name, font, character set, font details] for a text item (one style of it)
        const v = r && runFonts.get(it)?.[runKey(r)], src = v || it, k = fkOf.get(src);
        if (!k || !fonts[k]) return [ctx.fontName(), font, charset, null];
        return [(ctx.fnames[k] ||= page.node.newFontDictionary('QPF', fonts[k].ref)), fonts[k], fontSets[k], src.font];
      },
      fnames: {},
      hlState: () => (hl ||= page.node.newExtGState('QPHL', doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: 0.5, CA: 0.5, BM: 'Multiply' })))),
    };
    const ops = [P.pushGraphicsState(), P.concatTransformationMatrix(...invert(S.pages[pi].transform)),
                 P.setLineCap(P.LineCapStyle.Round), P.setLineJoin(P.LineJoinStyle.Round)];
    if (wmPages.has(pi)) ops.push(...wmOps(wm, pi, pages.length, S.pages[pi].w, S.pages[pi].h, { font: wmFont, set: wmSet, imageName: ctx.imageName, ink: ctx.inkState, extra, pg: ctx.pg,
                                                 name: () => (ctx.fnames.wm ||= page.node.newFontDictionary('QPWM', wmFont.ref)) }));
    if (hfPages.has(pi)) ops.push(...hfOps(hf, pi, pages.length, S.pages[pi].w, S.pages[pi].h, hfFont, (ctx.fnames.hf ||= page.node.newFontDictionary('QPHF', hfFont.ref)), hfSet, ctx.imageName, extra, ctx.pg));
    for (const it of list) ops.push(...itemOps(it, ctx));
    ops.push(P.popGraphicsState());
    page.pushOperators(...ops);
    layer[pi] = contentRefs(page.node).map(refKey).filter((k) => !before.includes(k));
  }
  const putList = (doc, layer, items, hf, wm) => {             // our own list of markups, read back on reopening
    const info = doc.getInfoDict();
    const keys = Object.keys(usedImages);
    // comments are real PDF annotations, read back from the page on reopening: not part of our own list
    const mine = items.filter((it) => it.kind !== 'note');
    if ((mine.length || hf || wm) && keys.length) {
      const dict = doc.context.obj({});
      for (const k of keys) dict.set(P.PDFName.of(k), doc.context.register(doc.context.stream(dataUrlBytes(usedImages[k]), { Type: 'QuickPDFImage' })));
      doc.catalog.set(P.PDFName.of(META_KEY + 'Images'), doc.context.register(dict));   // not in Info: viewers list Info entries
    }
    if (mine.length || hf || wm) info.set(P.PDFName.of(META_KEY), P.PDFHexString.fromText(JSON.stringify({ v: 1, layer, ...(Object.keys(cut).length ? { cut } : {}), items: mine, ...(hf ? { hf } : {}), ...(wm ? { wm } : {}) })));
  };
  if (!redacted) {
    putList(doc, layer, S.items, S.hf, S.wm);
    if (notes) addNoteAnnots(doc, pages, S);
    if (S.bmTouched) writeOutline(doc, S.bm);
    return doc.save({ useObjectStreams: false });
  }
  // Redacted copy: build a brand-new document so nothing from the covered areas survives anywhere in the file.
  const out = await P.PDFDocument.create();
  const keep = [];
  for (let i = 0; i < pages.length; i++) if (!redactPages.has(i)) keep.push(i);
  emptyPages(doc, redactPages);
  for (const i of keep) { try { trimResources(doc, pages[i].node); } catch (e) { console.warn('page ' + (i + 1), e); } }   // unreadable drawing code: left as it is
  const made = new Map(), copied = await copyPagesTo(out, doc, keep, made), fresh = new Map();
  let k = 0;
  for (let i = 0; i < pages.length; i++) {
    if (!redactPages.has(i)) { out.addPage(copied.pages[k++]); continue; }
    busy(true, `Redacting page ${i + 1}…`);
    const png = await rasterPage(i, S);
    const img = await out.embedPng(png);
    const pg = S.pages[i];
    const np = out.addPage([pg.w, pg.h]); np.drawImage(img, { x: 0, y: 0, width: pg.w, height: pg.h }); fresh.set('/:' + i, np.ref);
  }
  dropEmptied(out, fresh);
  keepForm(doc, out, { fontsOnly: true });
  keepLayers(doc, out, made);
  if (editable) {
    const there = {}, at = (key) => { const r = copied.map.get(P.PDFRef.of(...key.split(' ').map(Number))); return r && refKey(r); };
    for (const [pi, keys] of Object.entries(layer)) there[pi] = keys.map(at);
    const flat = [...redactPages], secret = await coveredWordList(S, flat), safe = (t) => !secret.size || !wordsIn(t).some((w) => secret.has(w));
    const items = S.items.filter((it) => !redactPages.has(it.page)), skip = (v) => v && { ...v, skip: flat };       // (a flat page has its header and watermark in the picture)
    putList(out, there, items, skip(S.hf), skip(S.wm));
    addNoteAnnots(out, out.getPages(), { ...S, items: items.filter((it) => it.kind === 'note' && safe(noteWords(it))) });
    const only = (list) => list.flatMap((b) => (safe(b.title) ? [{ ...b, kids: only(b.kids), ...(redactPages.has(b.page) ? { x: null, y: null } : {}) }] : only(b.kids)));
    writeOutline(out, only(S.bm));
  }
  return out.save();
}

// Copying a page also copies whatever it points to: a link to a page that is left out (or a form field with a part on it)
// would bring that whole page along, unseen but readable. So the pages left out are emptied first (gone: their numbers;
// doc is a loaded copy, nothing on disk; tag: which file, when there are several). Every page gets a label, too …
function emptyPages(doc, gone, tag = '') {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = doc.context, pages = doc.getPages();
  const wipe = (d) => { for (const k of [...d.keys()]) d.delete(k); };
  const out = new Set(gone), shared = new Set();             // the same mark can be listed on a page that stays
  pages.forEach((p, i) => { const a = out.has(i) ? null : ctx.lookup(p.node.get(N('Annots'))); if (a instanceof P.PDFArray) for (let k = 0; k < a.size(); k++) shared.add(a.get(k)); });
  pages.forEach((p, i) => p.node.set(N('QPPage'), N(tag + ':' + i)));
  for (const i of gone) {
    const node = pages[i].node, an = ctx.lookup(node.get(N('Annots')));
    for (let a = 0; an instanceof P.PDFArray && a < an.size(); a++) {
      let ref = an.get(a), d = ctx.lookup(ref);
      if (!(d instanceof P.PDFDict) || shared.has(ref)) continue;
      for (let k = 0; k < 32 && d instanceof P.PDFDict; k++) {   // out of its form field; a field with nothing left goes too
        const up = d.get(N('Parent')), par = ctx.lookup(up), kids = par instanceof P.PDFDict ? ctx.lookup(par.get(N('Kids'))) : null;
        wipe(d);
        if (!(kids instanceof P.PDFArray)) break;
        for (let n = kids.size() - 1; n >= 0; n--) if (kids.get(n) === ref) kids.remove(n);
        if (kids.size()) break;
        ref = up; d = par;
      }
    }
    wipe(node);
    node.set(N('Type'), N('Page')); node.set(N('QPPage'), N(tag + ':' + i));
  }
}
// … because a link also copies a page that stays, a second time. Afterwards every link goes to the page itself, or to the one
// made in its place (to: label → page), or nowhere if there is none; the spare copies go.
function dropEmptied(out, to = new Map()) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = out.context, gone = new Map(), KEY = N('QPPage'), real = new Set();
  for (const p of out.getPages()) { const l = p.node.get(KEY); real.add(p.ref); if (l) { if (!to.has(String(l))) to.set(String(l), p.ref); p.node.delete(KEY); } }
  const all = ctx.enumerateIndirectObjects();
  for (const [ref, o] of all) if (!real.has(ref) && o instanceof P.PDFDict && o.get(KEY)) gone.set(ref, to.get(String(o.get(KEY))) || null);
  if (!gone.size) return;
  const dead = (v) => { const a = v instanceof P.PDFRef ? ctx.lookup(v) : v; return a instanceof P.PDFArray && a.size() > 0 && gone.has(a.get(0)) && !gone.get(a.get(0)); };
  const walk = (o) => {
    if (o instanceof P.PDFStream) o = o.dict;
    if (o instanceof P.PDFDict) {
      if (dead(o.get(N('Dest')))) o.delete(N('Dest'));
      const act = ctx.lookup(o.get(N('A'))); if (act instanceof P.PDFDict && dead(act.get(N('D')))) o.delete(N('A'));
      for (const [k, v] of o.entries()) if (gone.has(v)) { if (gone.get(v)) o.set(k, gone.get(v)); else o.delete(k); } else if (!(v instanceof P.PDFRef)) walk(v);
    } else if (o instanceof P.PDFArray) {
      for (let i = 0; i < o.size(); i++) { const v = o.get(i); if (gone.has(v)) o.set(i, gone.get(v) || P.PDFNull); else if (!(v instanceof P.PDFRef)) walk(v); }
    }
  };
  for (const [ref, o] of all) if (!gone.has(ref)) walk(o);
  for (const ref of gone.keys()) ctx.delete(ref);
  pruneUnreferenced(out);
}
// Copy pages into another document (or a page a second time in its own), with what they use. made: what the pages and layers
// copied earlier became, so a link or a layer leads to the one that is there, not to another copy of it
function layerRefs(doc) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), oc = doc.context.lookup(doc.catalog.get(N('OCProperties')));
  const l = oc instanceof P.PDFDict ? doc.context.lookup(oc.get(N('OCGs'))) : null;
  return l instanceof P.PDFArray ? l.asArray().filter((r) => r instanceof P.PDFRef) : [];
}
// A link can name its place ("chapter 2") instead of saying which page it is. The names are a list that belongs to the file and
// stays behind when pages are copied, so on those pages (idx) each named link gets the place itself; one with no such place goes
function nameLinks(doc, idx) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = doc.context, pages = doc.getPages(), latin = new TextDecoder('latin1');
  const look = (v) => ctx.lookup(v), dict = (v) => { v = look(v); return v instanceof P.PDFDict ? v : null; }, arr = (v) => { v = look(v); return v instanceof P.PDFArray ? v : null; };
  const isText = (v) => v instanceof P.PDFString || v instanceof P.PDFHexString, text = (v) => latin.decode(v.asBytes());
  let names = null;
  const load = () => {
    names = { text: new Map(), name: new Map() };
    const old = dict(doc.catalog.get(N('Dests'))), seen = new Set();
    for (const [k, v] of old?.entries() || []) names.name.set(k.decodeText(), v);
    const walk = (node) => {
      if (!node || seen.has(node)) return; seen.add(node);
      const list = arr(node.get(N('Names')));
      for (let i = 0; list && i + 1 < list.size(); i += 2) { const k = look(list.get(i)); if (isText(k) && !names.text.has(text(k))) names.text.set(text(k), list.get(i + 1)); }
      for (const k of arr(node.get(N('Kids')))?.asArray() || []) walk(dict(k));
    };
    walk(dict(dict(doc.catalog.get(N('Names')))?.get(N('Dests'))));
  };
  const place = (v) => {                                        // undefined: leave it; null: there is no such place
    v = look(v);
    if (isText(v) || v instanceof P.PDFName) {
      if (!names) load();
      const k = v instanceof P.PDFName ? v.decodeText() : text(v), [a, b] = v instanceof P.PDFName ? [names.name, names.text] : [names.text, names.name];
      const to = look(a.get(k) ?? b.get(k)); v = to instanceof P.PDFDict ? arr(to.get(N('D'))) : to;
      if (!(v instanceof P.PDFArray) || !v.size()) return null;
      v = v.clone(ctx);
    } else if (!(v instanceof P.PDFArray) || !(v.get(0) instanceof P.PDFNumber)) return undefined;
    else v = v.clone(ctx);
    if (v.get(0) instanceof P.PDFNumber) { const p = pages[v.get(0).asNumber()]; if (!p) return null; v.set(0, p.ref); }      // a page number: the page itself
    return v;
  };
  const fix = (d, key) => { if (!d?.get(N(key))) return true; const to = place(d.get(N(key))); if (to) d.set(N(key), to); return to !== null; };
  const action = (holder, key, depth = 0) => {
    const a = dict(holder.get(N(key))); if (!a || depth > 20) return;
    if (a.get(N('S')) === N('GoTo') && !fix(a, 'D')) { holder.delete(N(key)); return; }
    const next = arr(a.get(N('Next')));
    if (next) for (let i = 0; i < next.size(); i++) { const n = dict(next.get(i)); if (n?.get(N('S')) === N('GoTo') && !fix(n, 'D')) next.remove(i--); }
    else action(a, 'Next', depth + 1);
  };
  for (const i of idx) {
    const node = pages[i].node, list = arr(node.get(N('Annots')));
    for (const d of [node, ...(list?.asArray() || []).map(dict)]) {
      if (!d) continue;
      if (d !== node) { if (!fix(d, 'Dest')) d.delete(N('Dest')); action(d, 'A'); }
      const aa = dict(d.get(N('AA'))); if (aa) for (const k of aa.keys()) action(aa, k.decodeText());
    }
  }
}
async function copyPagesTo(out, doc, idx, made = new Map()) {
  const P = PDFLib, N = (n) => P.PDFName.of(n);
  if (doc !== out) try { nameLinks(doc, idx); } catch (e) { console.warn('named links', e); }
  await doc.flush();
  const c = P.PDFObjectCopier.for(doc.context, out.context), map = c.traversedObjects, from = doc.getPages();
  for (const [r, to] of made) map.set(r, to);
  const refs = idx.map((i) => { const r = out.context.nextRef(); map.set(from[i].ref, r); return r; });
  const pages = idx.map((i, n) => { const node = c.copy(from[i].node); out.context.assign(refs[n], node); return P.PDFPage.of(node, refs[n], out); });
  const seen = new Set();                                       // fields leave their form: take along the font and place it gave them
  const form = doc.context.lookup(doc.catalog.get(N('AcroForm')));
  if (form instanceof P.PDFDict && doc !== out) for (const p of pages) eachWidget(p, (ref, d, root) => {
    if (seen.has(root)) return; seen.add(root);
    const top = out.context.lookup(root); for (const k of ['DA', 'Q']) if (!top.get(N(k)) && form.get(N(k))) top.set(N(k), c.copy(form.get(N(k))));
  });
  idx.forEach((i, n) => { if (!made.has(from[i].ref)) made.set(from[i].ref, refs[n]); });
  for (const r of layerRefs(doc)) if (map.has(r)) made.set(r, map.get(r));
  return { pages, map };
}
// every form field box on a page: its number, itself, and its field (the top one, when fields are in groups)
function eachWidget(page, f) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = page.doc.context, annots = ctx.lookup(page.node.get(N('Annots')));
  if (!(annots instanceof P.PDFArray)) return;
  for (let i = 0; i < annots.size(); i++) {
    let r = annots.get(i), d = ctx.lookup(r);
    if (!(r instanceof P.PDFRef) || !(d instanceof P.PDFDict) || d.get(N('Subtype')) !== N('Widget')) continue;
    const w = [r, d];
    for (let k = 0; k < 32; k++) {                      // up to the top field (a field can have parts on several pages)
      const par = d.get(N('Parent'));
      if (!(par instanceof P.PDFRef) || !(ctx.lookup(par) instanceof P.PDFDict)) break;
      r = par; d = ctx.lookup(par);
    }
    f(...w, r);
  }
}
// The layers of the copied pages (made: which became which): hidden ones stay hidden, and a layer nothing uses stays behind
function keepLayers(doc, out, made) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), sc = doc.context, oc = out.context;
  if (doc === out) return;
  const used = layerRefs(doc).filter((r) => made.has(r));
  if (!used.length) return;
  const src = sc.lookup(doc.catalog.get(N('OCProperties'))), D = sc.lookup(src.get(N('D'))), has = new Set(used);
  let dst = oc.lookup(out.catalog.get(N('OCProperties')));
  if (!(dst instanceof P.PDFDict)) { dst = oc.obj({}); out.catalog.set(N('OCProperties'), dst); }
  let dd = oc.lookup(dst.get(N('D'))); if (!(dd instanceof P.PDFDict)) { dd = oc.obj({}); dst.set(N('D'), dd); }
  const list = (d, k) => { let a = oc.lookup(d.get(N(k))); if (!(a instanceof P.PDFArray)) { a = oc.obj([]); d.set(N(k), a); } return a; };
  const there = new Set(list(dst, 'OCGs').asArray());
  const arr = (d, k) => { const a = d instanceof P.PDFDict ? sc.lookup(d.get(N(k))) : null; return a instanceof P.PDFArray ? a.asArray() : []; };
  const on = new Set(arr(D, 'ON')), off = new Set(arr(D, 'OFF')), base = D instanceof P.PDFDict && D.get(N('BaseState')) === N('OFF');
  for (const r of used) {
    const to = made.get(r); if (there.has(to)) continue;
    list(dst, 'OCGs').push(to);
    list(dd, (base ? on.has(r) : !off.has(r)) ? 'ON' : 'OFF').push(to);
  }
  const pick = (a) => {                                         // the same list with only these layers in it, groups and their titles too
    const res = oc.obj([]);
    for (const v of a) {
      if (v instanceof P.PDFRef && has.has(v)) { res.push(made.get(v)); continue; }
      const x = sc.lookup(v);
      if (x instanceof P.PDFArray) { const p = pick(x.asArray()); if (p.asArray().some((q) => q instanceof P.PDFRef || q instanceof P.PDFArray)) res.push(p); }
      else if (x instanceof P.PDFString || x instanceof P.PDFHexString) res.push(x.clone());
    }
    return res;
  };
  for (const k of ['Order', 'Locked', 'RBGroups']) for (const v of pick(arr(D, k)).asArray()) list(dd, k).push(v);
  for (const v of arr(D, 'AS')) {                               // switched by zoom, for printing …
    const a = sc.lookup(v), g = pick(arr(a, 'OCGs')); if (!g.size()) continue;
    const c = oc.obj({ OCGs: g }); for (const k of ['Event', 'Category']) if (a.get(N(k))) c.set(N(k), P.PDFObjectCopier.for(sc, oc).copy(a.get(N(k))));
    list(dd, 'AS').push(c);
  }
}
// The pages of a list, in order, into a document: out is base itself (its pages arranged: everything else in the file stays)
// or a new one (pages taken out of it). docs: the files they come from ('doc': base, 'x' + number: added ones), loaded for this
async function layPages(out, docs, list) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), base = docs.get('doc'), here = out === base, keyOf = (e) => (e.src === 'doc' ? 'doc' : 'x' + e.ext);
  const first = new Map(), made = new Map(), from = new Map(), all = base.getPages();
  for (const [skey, doc] of docs) {
    const idx = [...new Set(list.filter((e) => e.src !== 'blank' && keyOf(e) === skey).map((e) => e.i))], m = new Map();
    made.set(skey, m);
    emptyPages(doc, doc.getPageIndices().filter((i) => !idx.includes(i)), skey);   // a deleted page doesn't stay behind, hidden
    if (doc === out) { for (const p of all) m.set(p.ref, p.ref); for (const r of layerRefs(doc)) m.set(r, r); idx.forEach((i) => first.set(skey + ':' + i, all[i])); continue; }
    const { pages } = await copyPagesTo(out, doc, idx, m);       // in one go: shared fonts and pictures stay shared
    idx.forEach((i, n) => first.set(skey + ':' + i, pages[n]));
  }
  const pages = [], seen = new Set();
  for (const e of list) {                                       // (repeats first, before a page is turned or resized)
    if (e.src === 'blank') { const p = P.PDFPage.create(out); p.setSize(e.w, e.h); pages.push(p); continue; }
    const skey = keyOf(e); let page = first.get(skey + ':' + e.i);
    const again = seen.has(page.ref); if (again) page = (await copyPagesTo(out, docs.get(skey), [e.i], made.get(skey))).pages[0];
    seen.add(page.ref); from.set(page.ref, { doc: docs.get(skey), again }); pages.push(page);
  }
  list.forEach((e, n) => {
    if (e.src === 'blank') return;
    if (e.fit) fitPage(pages[n], e.fit);
    if (e.rot) pages[n].setRotation(P.degrees((((pages[n].getRotation().angle + 90 * e.rot) % 360) + 360) % 360));
  });
  if (here) {
    const same = pages.length === all.length && pages.every((p, i) => p === all[i]), ctx = out.context, cat = out.catalog;
    if (!same) {                                                // a new page tree; what belonged to the old order goes with it
      const tree = P.PDFPageTree.withContext(ctx), ref = ctx.register(tree), kids = ctx.obj([]);
      for (const p of pages) {
        for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) if (!p.node.get(N(k))) { const v = p.node.getInheritableAttribute?.(N(k)); if (v) p.node.set(N(k), v); }
        p.node.set(N('Parent'), ref); kids.push(p.ref);
      }
      tree.set(N('Kids'), kids); tree.set(N('Count'), ctx.obj(pages.length)); cat.set(N('Pages'), ref);
      out.pageCache.invalidate(); out.pageCount = undefined;
      for (const k of ['StructTreeRoot', 'MarkInfo', 'PageLabels', 'Threads', 'PieceInfo']) cat.delete(N(k));
    }
    for (const k of ['Outlines', 'Perms', 'DSS']) cat.delete(N(k));       // the bookmarks are written from S.bm when saved; a signature no longer holds
  } else for (const p of pages) out.addPage(p);
  dropEmptied(out);
  for (const [skey, doc] of docs) keepLayers(doc, out, made.get(skey));
  keepForm(base, out, { from });
  if (here) pruneUnreferenced(out);
}
// Pages often share one list of pictures: a page that is kept must not bring along a picture only a redacted page shows.
function trimResources(doc, node) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = doc.context, seen = new Set(), latin = new TextDecoder('latin1');
  const read = (o) => { o = ctx.lookup(o); return o instanceof P.PDFRawStream ? latin.decode(P.decodePDFRawStream(o).decode()) : o?.getUnencodedContents ? latin.decode(o.getUnencodedContents()) : o instanceof P.PDFArray ? o.asArray().map(read).join('\n') : ''; };
  const names = (t) => (t.match(/\/[^\s()<>[\]{}\/%]+/g) || []).map((n) => N(n.slice(1)));
  const trim = (holder, res, text) => {                       // holder: the page or form that uses them
    if (!(res instanceof P.PDFDict)) return;
    const used = new Set(names(text)), xo = ctx.lookup(res.get(N('XObject')));
    const formsOf = (list) => list.map((k) => xo instanceof P.PDFDict && ctx.lookup(xo.get(k))).filter((f) => f instanceof P.PDFStream && f.dict.get(N('Subtype')) === N('Form'));
    const looked = new Set();
    for (let again = true; again;) {                          // forms without a list of their own use this one
      again = false;
      for (const f of formsOf([...used])) if (!looked.has(f)) { looked.add(f); if (!f.dict.get(N('Resources'))) { names(read(f)).forEach((n) => used.add(n)); again = true; } }
    }
    const mine = res.clone(ctx);
    for (const kind of ['XObject', 'Pattern', 'Properties']) {
      const d = ctx.lookup(res.get(N(kind))); if (!(d instanceof P.PDFDict)) continue;
      const c = d.clone(ctx); for (const k of c.keys()) if (!used.has(k)) c.delete(k);
      mine.set(N(kind), c);
    }
    holder.set(N('Resources'), mine);
    for (const f of looked) if (f.dict.get(N('Resources')) && !seen.has(f)) { seen.add(f); trim(f.dict, ctx.lookup(f.dict.get(N('Resources'))), read(f)); }
  };
  trim(node, node.Resources(), read(node.get(N('Contents'))));
}

const wordsIn = (t) => String(t || '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
const noteWords = (it) => JSON.stringify([it.text, it.author, it.replies]);
// words that are only under the boxes: a comment or bookmark that repeats one is left out of a redacted copy
async function coveredWordList(S, flat) {
  const out = new Set();
  for (const i of flat) {
    try {
      const inv = invert(S.pages[i].transform), boxes = S.items.filter((it) => it.page === i && (it.kind === 'redact' || it.kind === 'whiteout' || it.cover)).map((it) => {
        const b = it.cover && it.kind === 'text' ? it.cover : bbox(it), p = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => apply6(inv, x, y));
        return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
      });
      const seen = new Set(wordsIn(await pageText(S.pdf, i, boxes)));
      for (const w of wordsIn(await pageText(S.pdf, i))) if (!seen.has(w)) out.add(w);
    } catch (e) { console.warn('covered words', e); }
  }
  return out;
}
async function rasterPage(i, S = APP) {        // page + its annotations as one flat image: 400 dpi, sharper than a 300 dpi print
  // very large pages (drawings) are kept under about 70 million dots, which the browser can draw and save
  const pg = S.pages[i], scale = Math.min(400 / 72, Math.sqrt(70e6 / (pg.w * pg.h)));
  const vp = pg.proxy.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
  const g = c.getContext('2d');
  await pg.proxy.render({ canvasContext: g, viewport: vp, annotationMode: AM() }).promise;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${pg.w} ${pg.h}">` +
              wmSvg(S.wm, i, S.pages.length, pg.w, pg.h, true) + hfSvg(S.hf, i, S.pages.length, pg.w, pg.h, true) + S.items.filter((it) => it.page === i).map((it) => it.kind === 'highlight' || it.kind === 'note' ? '' : itemSvg(it, 1, true)).join('') + '</svg>';
  const hls = S.items.filter((it) => it.page === i && it.kind === 'highlight');
  if (hls.length) {
    g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.5;
    for (const h of hls) { g.fillStyle = h.color; g.fillRect(h.x * scale, h.y * scale, h.w * scale, h.h * scale); }
    g.restore();
  }
  const img = new Image();
  img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await img.decode();
  g.drawImage(img, 0, 0);
  URL.revokeObjectURL(img.src);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* ============================== saving / printing ============================== */
async function save() {
  if (!S.pdf) return;
  if (S.editor) commitEditor();
  if (!S.fileHandle) return saveAs();
  if (!(await redactGate())) return;
  if (S.signed && !S.signedOk) {
    const c = await askSigned();
    if (c === 'cancel') return;
    if (c === 'copy') return saveAs();
    S.signedOk = true;                        // asked once for this file
  }
  if (!(await lockAllows('save'))) return;
  // Permissions first (Edge only allows asking right after a key press or click), then build the file.
  let target = null;
  try { target = await folderHandleFor(S.fileHandle); } catch (e) { console.warn(e); }
  if (!target && (await S.fileHandle.queryPermission?.({ mode: 'readwrite' })) !== 'granted') {
    if (!S.folderTipShown && window.showDirectoryPicker && !loadJson(FOLDERS_NEVER_KEY, false) && !(await loadFolders()).length) {
      S.folderTipShown = true;
      const choice = await openFoldersDialog(true);
      if (choice === 'cancel') return;
      try { target = await folderHandleFor(S.fileHandle); } catch (e) { console.warn(e); }
      if (choice === 'added' && !target) status(`"${S.fileHandle.name}" is not inside the folder you chose, so ${br} asks for this file.`, 8000);
    }
    if (!target && (await S.fileHandle.requestPermission?.({ mode: 'readwrite' })) !== 'granted') {
      status(`Not saved: ${BR} was not allowed to change the file.`, 6000);
      return;
    }
  }
  const handle = target || S.fileHandle;
  if (await changedOnDisk(handle)) {
    const r = await msgBox({ kind: 'warn', ok: 'Save a copy…', cancel: 'Cancel', other: 'Replace it',
      text: `This file has changed\n\n${bold(S.fileName)} was saved by someone else, or by another program, after you opened it. Saving now would replace their version with yours.\n\n• ${bold('Save a copy')} keeps both: yours gets a new name\n• ${bold('Replace it')} keeps only yours` });
    if (r.ok) return saveAs();
    if (!r.other) return;
  }
  await writeOut(async () => {
    const bytes = await protect(await buildPdf());
    await writeFile(handle, bytes);
    S.disk = await diskMark(handle, bytes);
    return S.fileHandle.name;
  });
}
// Which version of the file is open: its time and size, and a fingerprint of what is in it (a synced folder can give a file a
// new time without changing it). S.disk is a promise until the fingerprint is ready; null: not known, so nothing to compare
const fingerprint = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function diskMark(src, bytes) {           // src: the file as read, or the handle it was just written to
  try { const [file, print] = await Promise.all([src.getFile ? src.getFile() : src, fingerprint(bytes)]); return { time: file.lastModified, size: bytes.length, print }; }
  catch (e) { console.warn(e); return null; }
}
async function changedOnDisk(handle) {
  const was = await S.disk;
  if (!was) return false;
  try {
    const f = await handle.getFile();
    // (the time and size alone can lie: a restored backup, or a sync tool that keeps the time)
    return f.size !== was.size || (await fingerprint(await f.arrayBuffer())) !== was.print;
  } catch (e) { return false; }                 // gone (moved, deleted): there is nothing to lose
}

/* ---------- Password-protected PDFs ---------- */
// qpdf (compiled to WebAssembly) takes the encryption off when a PDF opens, so everything else works on a
// plain copy, and puts it back when it is saved: the same open password, the author's limits kept.
// Passwords stay in memory only. S.lock: { user: open password or '', owner: permissions password if known,
// perms: the author's limits (null: none), plain: the bytes as opened, orig: the encrypted file, typed: the password
// given to open it, blind: user is not known (it is the permissions password), mine: changed in pdFU since }
let qpdfLoad = null;
function loadQpdf() {
  return (qpdfLoad ||= (async () => {
    const url = await blobUrl('qpdf.js', 'text/javascript');
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = url; s.onload = ok; s.onerror = () => fail(new Error('qpdf failed to load'));
      document.head.appendChild(s);
    });
    const factory = window.Module;
    window.Module = undefined;
    // qpdf only knows how to fetch its .wasm file, and this page fetches nothing: hand it the embedded copy
    const wasm = await resource('qpdf.wasm'), wasmUrl = 'quickpdf-embedded:qpdf.wasm', realFetch = window.fetch.bind(window);
    window.fetch = (u, o) => (u === wasmUrl ? Promise.resolve(new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })) : realFetch(u, o));
    return { factory, wasmUrl };
  })());
}
async function qpdf(args, input, more = {}) {    // runs qpdf once: { code, out, bytes } (0 fine, 2 error, 3 warnings)
  const { factory, wasmUrl } = await loadQpdf();
  let out = '', q, code;
  const keep = [console.log, console.warn, console.error];        // qpdf writes its messages to the console it finds when it starts
  console.log = console.warn = console.error = (...a) => { out += a.join(' ') + '\n'; };
  try {
    q = await factory({ noInitialRun: true, print: (s) => (out += s + '\n'), printErr: (s) => (out += s + '\n'), locateFile: () => wasmUrl });
    q.FS.writeFile('/in.pdf', input);
    for (const [name, b] of Object.entries(more)) q.FS.writeFile('/' + name, b);
    code = q.callMain(args);
  } catch (e) { code = typeof e?.status === 'number' ? e.status : 2; if (typeof e?.status !== 'number') out += String(e); }
  finally { [console.log, console.warn, console.error] = keep; }
  let bytes = null;
  if (code === 0 || code === 3) { try { bytes = q.FS.readFile('/out.pdf'); } catch (e) { /* no output asked for */ } }
  return { code, out, bytes };
}
function looksEncrypted(b) {                     // the trailer names /Encrypt: near the end, or the start (fast web view)
  const find = (from, to) => {
    for (let i = from; i < to - 8; i++) if (b[i] === 0x2f && b[i + 1] === 0x45 && b[i + 2] === 0x6e && b[i + 3] === 0x63 && b[i + 4] === 0x72 && b[i + 5] === 0x79 && b[i + 6] === 0x70 && b[i + 7] === 0x74) return true;
    return false;
  };
  const n = b.length, M = 2 << 20;
  return n <= 2 * M ? find(0, n) : find(0, M) || find(n - M, n);
}
function parseLock(out, pw, needed) {
  const yes = (k) => new RegExp('^' + k + ': allowed', 'mi').test(out);
  const isOwner = /supplied password is owner password/i.test(out), userShown = (out.match(/^User password = (.*)$/m) || [])[1];
  const perms = { print: yes('print high resolution') ? 'full' : yes('print low resolution') ? 'low' : 'none',
                  all: yes('modify anything'), annotate: yes('modify annotations'), forms: yes('modify forms'),
                  assembly: yes('modify document assembly'), extract: yes('extract for any purpose') };
  const free = perms.print === 'full' && perms.all && perms.extract;
  // blind: opened with the permissions password, and the open password can't be read from the file (AES-256)
  const blind = needed && isOwner && !userShown && !/supplied password is user password/i.test(out);
  return { user: needed ? (userShown || pw) : '', typed: needed ? pw : '', blind, owner: isOwner ? pw : null, perms: free ? null : perms };
}
// passwords that worked in this window, newest first: tried before asking again (switching back to a file,
// a batch of statements that share one password). Kept in memory only, gone when the window closes.
const KNOWN_PW = [];
function rememberPw(pw) {
  if (!pw) return;
  const i = KNOWN_PW.indexOf(pw);
  if (i >= 0) KNOWN_PW.splice(i, 1);
  KNOWN_PW.unshift(pw); KNOWN_PW.length = Math.min(KNOWN_PW.length, 12);
}
// a plain copy of an encrypted PDF, asking for its password if it needs one; null if the person gives up
async function unlockPdf(bytes, name) {
  let pw = '', needed = false, err = '';
  let r = await qpdf(['--decrypt', '/in.pdf', '/out.pdf'], bytes);
  for (const k of KNOWN_PW) {
    if (r.bytes || !/password/i.test(r.out)) break;
    needed = true; pw = k;
    r = await qpdf([`--password=${k}`, '--decrypt', '/in.pdf', '/out.pdf'], bytes);
  }
  while (!r.bytes && /password/i.test(r.out)) {
    needed = true;
    busy(false);
    pw = await askPassword({ title: '🔒 This PDF needs a password', text: `Type the password to open <b>${esc(name)}</b>.`, ok: 'Open', err });
    if (pw === null) return null;
    busy(true, 'Opening…');
    r = await qpdf([`--password=${pw}`, '--decrypt', '/in.pdf', '/out.pdf'], bytes);
    err = 'That password isn\'t right. Try again (capital letters count).';
  }
  if (!r.bytes) throw new Error('This PDF is protected and could not be unlocked' + (r.out.trim() ? ` (${r.out.trim().split('\n').pop()})` : '.'));
  rememberPw(pw);
  const info = await qpdf(['--show-encryption', ...(pw ? [`--password=${pw}`] : []), '/in.pdf'], bytes);
  const lock = parseLock(info.out, pw, needed);
  if (lock.perms && !lock.owner) for (const k of KNOWN_PW.filter((x) => x !== pw)) {      // a permissions password given before
    if (/supplied password is owner password/i.test((await qpdf(['--show-encryption', `--password=${k}`, '/in.pdf'], bytes)).out)) { lock.owner = k; break; }
  }
  return { bytes: r.bytes, lock: lock.user || lock.perms ? { ...lock, orig: bytes } : null };
}
function askPassword({ title, text, ok = 'OK', err = '' }) {       // the typed password, or null
  const d = $('#dlg-pass'), inp = $('#pass-input');
  $('#pass-title').innerHTML = icoTitle(title); $('#pass-text').innerHTML = text; $('#pass-ok').textContent = ok;
  $('#pass-err').textContent = err; inp.value = ''; inp.type = 'password'; $('#pass-show').checked = false;
  return new Promise((res) => {
    const done = (v) => { d.onclose = null; d.close(); res(v); };
    $('#pass-ok').onclick = () => done(inp.value);
    $('#pass-cancel').onclick = () => done(null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(inp.value); } };
    d.onclose = () => { if (!d.open) res(null); };   // Esc; not the late close event of the last prompt (it can come after this one opens)
    d.showModal();
    inp.focus();
  });
}
$('#pass-show').onchange = (e) => { $('#pass-input').type = e.target.checked ? 'text' : 'password'; $('#pass-input').focus(); };
async function isOwnerPassword(pw) {
  if (!S.lock?.orig || !pw) return false;
  const r = await qpdf(['--show-encryption', `--password=${pw}`, '/in.pdf'], S.lock.orig);
  return /supplied password is owner password/i.test(r.out);
}
async function askOwner(why) {                   // the permissions password, checked; true once known
  let err = '';
  for (;;) {
    const pw = await askPassword({ title: '🔒 Limited by the author', ok: 'Unlock', err,
      text: `The author of <b>${esc(S.fileName || 'this PDF')}</b> doesn't allow ${why}. If you have its <b>permissions password</b> (also called the owner password), type it to go ahead.` });
    if (pw === null) return false;
    busy(true, 'Checking…');
    const okPw = await isOwnerPassword(pw).finally(() => busy(false));
    if (okPw) { S.lock.owner = pw; rememberPw(pw); showLock(); return true; }
    err = 'That isn\'t the permissions password.';
  }
}
function changeKind() {                          // what saving would change, for the author's limits
  if (S.items.some((i) => i.kind !== 'note') || S.hf || S.wm || S.baseBytes !== S.lock?.plain || FORM.on) return 'other';
  if (S.items.length) return 'annotate';
  if (Object.keys(S.formVals || {}).length) return 'forms';
  return 'none';
}
async function lockAllows(what) {               // 'save' or 'print'
  const L = S.lock;
  if (!L?.perms || L.owner) return true;
  if (what === 'print') return L.perms.print !== 'none' || askOwner('printing');
  const k = changeKind(), p = L.perms;
  if (p.all || k === 'none' || (k === 'annotate' && p.annotate) || (k === 'forms' && (p.forms || p.annotate))) return true;
  return askOwner(k === 'forms' ? 'filling in its form' : k === 'annotate' ? 'adding comments' : 'changes to it');
}
const randomPassword = () => bytesToBase64(crypto.getRandomValues(new Uint8Array(24)));
async function protect(bytes, L = S.lock) {      // the saved file, encrypted again as it was (AES-256)
  if (!L || (!L.user && !L.perms)) return bytes;
  if (L.orig && !L.mine && (L.blind || !L.owner)) {   // a password we don't know: the file keeps its own encryption, and so both its passwords
    const r = await qpdf([`--copy-encryption=/orig.pdf`, `--encryption-file-password=${lockSecret(L) || ''}`, '/in.pdf', '/out.pdf'], bytes, { 'orig.pdf': L.orig });
    if (r.bytes) return r.bytes;
    if (L.blind) throw new Error('Could not keep the password that opens this file. To save it, click the lock at the bottom and set the passwords again.');
    console.warn('copy encryption', r.out);
  }
  const p = L.perms || { print: 'full', all: true, annotate: true, forms: true, assembly: true, extract: true };
  const modify = p.all ? 'all' : p.annotate ? 'annotate' : p.forms ? 'form' : p.assembly ? 'assembly' : 'none';
  const owner = L.owner || (L.perms ? randomPassword() : L.user);
  const r = await qpdf(['--encrypt', L.user || '', owner, '256', `--print=${p.print}`, `--modify=${modify}`, `--extract=${p.extract ? 'y' : 'n'}`,
                        '--', '/in.pdf', '/out.pdf'], bytes);
  if (!r.bytes) throw new Error('Could not protect the saved file' + (r.out.trim() ? ` (${r.out.trim().split('\n').pop()})` : ''));
  return r.bytes;
}
function permsText(p) {
  return [['Printing', { full: 'allowed', low: 'low quality only', none: 'not allowed' }[p.print]],
          ['Changes', p.all ? 'allowed' : p.annotate ? 'comments and form filling only' : p.forms ? 'form filling only' : p.assembly ? 'arranging pages only' : 'not allowed'],
          ['Copying text', p.extract ? 'allowed' : 'not allowed']];
}
function showLock() {
  const b = $('#lock-badge'), L = S.lock;
  b.classList.toggle('on', !!S.pdf);
  b.classList.toggle('locked', !!(L?.user || L?.perms));
  const lock = (shut) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="${shut ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V7a4 4 0 0 1 7.6-1.7'}"/></svg>`;
  b.innerHTML = L?.user ? lock(true) + ' Password' : L?.perms ? lock(true) + ' Limited' : lock(false) + '<span class="w"> Add password</span>';
  b.title = L?.user ? 'Opens with a password. Click to change or remove it'
          : L?.perms ? 'The author has limited what can be done with this PDF. Click for details'
          : 'Ask for a password to open this PDF, or limit changes, printing and copying';
  b.setAttribute('aria-label', b.title);
}
// the Password & permissions window (click the lock in the bottom bar)
async function openProtect() {
  if (!S.pdf) return;
  const d = $('#dlg-protect'), L = S.lock || { user: '', owner: null, perms: null, plain: S.baseBytes, orig: null };
  const same = (a, b) => { const k = (p) => p && [p.print, p.all ? 'all' : p.annotate ? 'annotate' : p.forms ? 'forms' : p.assembly ? 'assembly' : 'none', !!p.extract].join(); return k(a) === k(b); };
  const locked = () => !!(L.perms && !L.owner);       // changing the open password needs the permissions password
  const setLimits = () => {                          // the limits as they are now (or a starting point for new ones)
    const p = L.perms, hasForm = S.fieldById?.size > 0;
    $('#pr-limit').checked = !!p;
    $('#pr-change').value = !p ? (hasForm ? 'forms' : 'none') : p.all ? 'all' : p.annotate ? 'annotate' : p.forms ? 'forms' : p.assembly ? 'assembly' : 'none';
    $('#pr-change option[value=assembly]').hidden = $('#pr-change').value !== 'assembly';
    $('#pr-print').value = p?.print || 'full';
    $('#pr-copy').checked = p ? !!p.extract : true;
    $('#pr-opw').value = $('#pr-opw2').value = '';
  };
  const draw = () => {
    const on = $('#pr-on').checked;
    $('#pr-on').disabled = locked();
    $('#pr-fields').classList.toggle('off', !on || locked());
    for (const el of ['#pr-pw', '#pr-pw2']) $(el).disabled = !on || locked();
    $('#pr-keep').textContent = !L.user ? '' : L.blind ? 'You opened this with the permissions password, so the open password isn\'t known here. Leave these empty to keep it.' : 'Leave these empty to keep the current password.';
    let h = '';
    if (locked()) {
      h = `<div class="pr-limits"><b>Limits set by the author</b><ul>${permsText(L.perms).map(([k, v]) => `<li>${k}: ${v}</li>`).join('')}</ul>
           <p class="pr-hint">pdFU keeps these limits. To change them or the password, unlock with the permissions password.</p>
           <button id="pr-owner">Enter permissions password…</button></div>`;
    }
    $('#pr-limits').innerHTML = h;
    $('#pr-lim').hidden = locked();
    $('#pr-lim-fields').classList.toggle('off', !$('#pr-limit').checked);
    $('#pr-okeep').textContent = (L.perms && L.owner ? 'Leave these empty to keep the current permissions password. ' : '')
      + 'It is what lifts the limits, and isn\'t needed to open the file. Adobe, Edge and most PDF apps follow these limits; a few apps ignore them.';
    $('#pr-owner')?.addEventListener('click', async () => {
      const oc = d.onclose; d.onclose = null; d.close();          // step out for the password, then come back
      if (await askOwner('changing its password or limits')) { L.owner = S.lock.owner; setLimits(); }
      d.showModal(); d.onclose = oc; draw();
    });
  };
  $('#pr-on').checked = !!L.user; $('#pr-pw').value = $('#pr-pw2').value = ''; $('#pr-err').textContent = '';
  $('#pr-on').onchange = draw;
  $('#pr-limit').onchange = draw;
  setLimits();
  draw();
  const res = await new Promise((ok) => {
    $('#pr-ok').onclick = () => {
      const on = $('#pr-on').checked, a = $('#pr-pw').value, b = $('#pr-pw2').value;
      if (on && !locked()) {
        if (!a && !L.user) { $('#pr-err').textContent = 'Type a password.'; return; }
        if (a !== b) { $('#pr-err').textContent = 'The two passwords are different.'; return; }
      }
      const user = locked() ? L.user : on ? a || L.user : '';
      let perms = locked() ? L.perms : null, owner = L.owner;
      if (!locked() && $('#pr-limit').checked) {
        const o1 = $('#pr-opw').value, o2 = $('#pr-opw2').value, ch = $('#pr-change').value;
        if (!o1 && !L.owner) { $('#pr-err').textContent = 'Type a permissions password: it is what lifts the limits.'; $('#pr-opw').focus(); return; }
        if (o1 !== o2) { $('#pr-err').textContent = 'The two permissions passwords are different.'; return; }
        owner = o1 || L.owner;
        if (user && owner === user && !(L.blind && !a)) { $('#pr-err').textContent = 'Use a different permissions password from the open password, or anyone who can open the file could lift the limits.'; return; }
        perms = { print: $('#pr-print').value, all: ch === 'all', annotate: ch === 'annotate', forms: ch === 'forms' || ch === 'annotate',
                  assembly: ch === 'assembly' || ch === 'all', extract: $('#pr-copy').checked };
        if (same(perms, L.perms)) perms = L.perms;
      }
      if (on && L.blind && !a && (!same(perms, L.perms) || owner !== L.owner)) { $('#pr-err').textContent = 'To change the limits, type an open password too: the current one isn\'t known here.'; $('#pr-pw').focus(); return; }
      d.onclose = null; d.close();
      ok({ user, perms, owner });
    };
    $('#pr-cancel').onclick = () => { d.onclose = null; d.close(); ok(null); };
    d.onclose = () => { if (!d.open) ok(null); };
    d.showModal();
    ($('#pr-on').checked && !locked() ? $('#pr-pw') : $('#pr-ok')).focus({ preventScroll: true }); d.scrollTop = 0;
  });
  if (!res || (res.user === L.user && JSON.stringify(res.perms) === JSON.stringify(L.perms) && res.owner === L.owner)) return;
  const limitsNew = JSON.stringify(res.perms) !== JSON.stringify(L.perms);
  S.lock = res.user || res.perms ? { ...L, user: res.user, perms: res.perms, owner: res.perms ? res.owner : null, typed: '', blind: false, mine: true, kept: null }
                                 : (L.orig ? { ...L, user: '', perms: null, owner: null } : null);
  DRAFT.bytes = null;                              // the recovery copy is written again, protected the new way
  S.dirty = true; updateTitle(); showLock();
  const what = res.user ? (L.user && res.user !== L.user ? 'The new password' : 'The password') : 'No password';
  status(`${what}${res.perms ? ' and the limits' : ', with no limits,'} will be used when you save (Ctrl+S).`, 8000);
  toast(limitsNew && !(res.user !== L.user) ? (res.perms ? '🔒 Limits set' : '🔓 Limits removed') : res.user ? '🔒 Password set' : '🔓 Password removed', 'save to apply it to the file', 4000);
}
$('#lock-badge').onclick = openProtect;
$('#lock-badge').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProtect(); } };
// recovery copies of a protected PDF are kept encrypted too: the changes with a key made from its password
async function sealKey(pw, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(obj, pw) {
  const L = S.lock;
  if (!L.seal || L.seal.pw !== pw) { const salt = crypto.getRandomValues(new Uint8Array(16)); L.seal = { pw, salt, key: await sealKey(pw, salt) }; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, L.seal.key, new TextEncoder().encode(JSON.stringify(obj))));
  return { salt: L.seal.salt, iv, data };
}
async function unseal(s, pw) {
  const key = await sealKey(pw, s.salt);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv }, key, s.data)));
}

/* ---------- Digitally signed PDFs ---------- */
// Any change saved over a PDF with a digital signature (a certificate, not a drawn signature) makes that
// signature show as invalid, because the file is no longer byte for byte what was signed. Say so when it
// opens, and ask before Save overwrites it (once per file); Save as a copy leaves the signed original alone.
async function checkSigned() {
  const pdf = S.pdf;
  let sigs = null;
  try { sigs = await pdf.getSignatures?.(); } catch (e) { /* not readable: treat as unsigned */ }
  if (pdf !== S.pdf) return;
  S.signed = sigs?.length ? sigs : null;
  S.signedOk = false; S.redactOk = null;          // a newly opened file asks again before saving over Redact boxes
  showSigned();
  if (S.signed) toast('🔏 This PDF is digitally signed', `${signedWho()} · saving changes over it makes the signature invalid`, 7000, true);
}
function signedWho() {
  const names = [...new Set((S.signed || []).map((g) => g.signerName || g.fieldName).filter(Boolean))];
  const n = S.signed?.length || 0;
  return names.length ? 'Signed by ' + names.join(', ') : `${n} digital signature${n === 1 ? '' : 's'}`;
}
function showSigned() {
  const b = $('#signed-badge');
  b.classList.toggle('on', !!(S.signed && S.pdf));
  b.title = S.signed ? signedWho() + '. Saving changes over this file makes the signature show as invalid: use Save as for a copy.' : '';
}
// Black Redact boxes only cover the words until "Save redacted copy…" removes them, so a normal save asks first:
// once per file, and again whenever a Redact box has been added since. Whiteout (used for fixing typos) doesn't ask.
function redactIds() { return S.items.filter((i) => i.kind === 'redact').map((i) => i.id); }
async function redactGate() {                     // true: go on with the normal save
  const ids = redactIds();
  if (!ids.length || ids.every((id) => S.redactOk?.has(id))) return true;
  const d = $('#dlg-redact');
  const c = await new Promise((ok) => {
    const done = (v) => { d.onclose = null; d.close(); ok(v); };
    $('#redact-copy').onclick = () => done('copy');
    $('#redact-keep').onclick = () => done('keep');
    $('#redact-cancel').onclick = () => done('cancel');
    d.onclose = () => { if (!d.open) ok('cancel'); };
    d.showModal();
    $('#redact-copy').focus();
  });
  if (c === 'copy') { saveAs(true); return false; }
  if (c === 'keep') { S.redactOk = new Set(ids); return true; }
  return false;
}
function askSigned() {                       // 'copy', 'over' or 'cancel'
  const d = $('#dlg-signed');
  $('#signed-who').textContent = signedWho() + (S.signed?.[0]?.reason ? ` (${S.signed[0].reason})` : '');
  return new Promise((ok) => {
    const done = (v) => { d.onclose = null; d.close(); ok(v); };
    $('#signed-copy').onclick = () => done('copy');
    $('#signed-over').onclick = () => done('over');
    $('#signed-cancel').onclick = () => done('cancel');
    d.onclose = () => { if (!d.open) ok('cancel'); };
    d.showModal();
    $('#signed-copy').focus();
  });
}

/* ---------- Quick saving: folders the user allowed once, so files in them save without asking ---------- */
const IDB_NAME = 'quickpdf', IDB_STORE = 'folders';
function idb() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(IDB_NAME, 3);
    r.onupgradeneeded = () => { for (const st of [IDB_STORE, 'drafts', 'draftbytes', 'recent']) if (!r.result.objectStoreNames.contains(st)) r.result.createObjectStore(st); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(IDB_STORE, mode), req = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => ok(req?.result); tx.onerror = () => fail(tx.error);
    });
  } finally { db.close(); }
}
let foldersCache = null;
async function loadFolders() {
  if (foldersCache) return foldersCache;
  try { foldersCache = (await idbDo('readonly', (s) => s.getAll())) || []; } catch (e) { foldersCache = []; }
  return foldersCache;
}
async function saveFolders(list) {
  foldersCache = list;
  await idbDo('readwrite', (s) => { s.clear(); list.forEach((h, i) => s.put(h, i)); });
}
async function addFolder(h) {
  const list = await loadFolders();
  for (const f of list) if (await f.isSameEntry(h)) return;
  await saveFolders([...list, h]);
}
// A writable handle for `file` through one of the allowed folders, or null when no folder holds it.
async function folderHandleFor(file) {
  if (SHELL) return null;                       // the Windows app needs no allowing
  for (const dir of await loadFolders()) {
    let path = null;
    try { path = await dir.resolve(file); } catch (e) { path = null; }
    if (!path || !path.length) continue;
    let perm = await dir.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') perm = await dir.requestPermission({ mode: 'readwrite' });   // at most once per session
    if (perm !== 'granted') continue;
    let d = dir;
    for (const part of path.slice(0, -1)) d = await d.getDirectoryHandle(part);
    return d.getFileHandle(path[path.length - 1]);
  }
  return null;
}
async function renderFolderList() {
  const list = await loadFolders(), ul = $('#folder-list');
  ul.innerHTML = list.length ? '' : '<li class="empty">No folders yet.</li>';
  list.forEach((h, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${eico('folder')}${esc(h.name)}</span><button data-i="${i}">Remove</button>`;
    ul.appendChild(li);
  });
}
$('#folder-list').onclick = async (e) => {
  const b = e.target.closest('button[data-i]');
  if (!b) return;
  const list = [...(await loadFolders())];
  list.splice(+b.dataset.i, 1);
  await saveFolders(list); renderFolderList();
};
// the browser's own name in the Quick saving dialog (the rule on Windows' own folders is the same in Edge and Chrome)
let foldersResolve = null;
const FOLDERS_NEVER_KEY = 'quickpdf-folders-never';      // "Don't offer quick saving when I save"
function openFoldersDialog(fromSave = false) {
  renderFolderList();
  $('#folders-never').checked = false;
  $('#dlg-folders').classList.toggle('from-save', fromSave);
  $('#dlg-folders').showModal();
  return new Promise((ok) => { foldersResolve = ok; });
}
function closeFolders(choice) {
  const r = foldersResolve; foldersResolve = null;
  if ($('#dlg-folders').classList.contains('from-save') && $('#folders-never').checked) saveJson(FOLDERS_NEVER_KEY, true);
  $('#dlg-folders').close();
  if (r) r(choice);
}
$('#folders-add').onclick = async () => {
  if (!window.showDirectoryPicker) { alert('This browser cannot do quick saving. Please use Microsoft Edge or Google Chrome.'); return; }
  let h;
  try { h = await window.showDirectoryPicker({ id: 'quickpdf-folder', mode: 'readwrite' }); }
  catch (e) { if (e.name !== 'AbortError') alert('That folder could not be used:\n' + e.message); return; }
  await addFolder(h);
  await renderFolderList();
  toast('✓ Quick saving is on', `for "${h.name}"`);
  if ($('#dlg-folders').classList.contains('from-save')) closeFolders('added');
};
$('#folders-once').onclick = () => closeFolders('once');
$('#folders-close').onclick = () => closeFolders($('#dlg-folders').classList.contains('from-save') ? 'cancel' : 'close');
$('#dlg-folders').addEventListener('cancel', () => setTimeout(() => closeFolders('cancel'), 0));
/* ---------- Recent files: the start screen lists them, one click to open again ---------- */
// Edge keeps a link to each file opened through its Open dialog, Explorer or a drag (not the file itself), so it
// can be opened again; Edge may ask once to allow it. Also the quick saving folders, to open a file from one.
const RECENT_MAX = 12;
// Settings → Start screen: show recent files or not, and how many (1 to 10). The list is still kept while hidden.
const RECENT_PREF_KEY = 'quickpdf.recentShow.v1';
const recentPref = () => { const p = { on: true, n: 6, ...loadJson(RECENT_PREF_KEY, {}) }; p.n = clamp(Math.round(+p.n) || 6, 1, 10); return p; };
function renderRecentSetting() {
  const p = recentPref(), sel = $('#set-recent-n');
  if (!sel) return;
  if (!sel.options.length) sel.innerHTML = Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
  $('#set-recent-on').checked = p.on; sel.value = p.n; sel.disabled = !p.on;
  $('#set-recent-n-row').classList.toggle('off', !p.on);
  $('#set-recent-word').textContent = p.n === 1 ? 'file' : 'files';
}
for (const id of ['#set-recent-on', '#set-recent-n']) $(id)?.addEventListener('change', () => {
  saveJson(RECENT_PREF_KEY, { on: $('#set-recent-on').checked, n: +$('#set-recent-n').value || 6 });
  renderRecentSetting(); renderRecent();
});
// Settings → Quick saving folders: whether they show on the start screen, and which (off by default)
const SPLASH_FOLDERS_KEY = 'quickpdf.splashFolders.v1';
const splashPref = () => ({ on: false, off: [], ...loadJson(SPLASH_FOLDERS_KEY, {}) });
async function splashFolders() {                   // [{ h, i }] to show, i = its place in the folders list
  const pref = splashPref();
  if (!pref.on && !SHELL) return [];
  return (await loadFolders()).map((h, i) => ({ h, i })).filter((f) => SHELL || !pref.off.includes(f.h.name));
}
async function renderSplashSetting() {
  const pref = splashPref(), folders = await loadFolders().catch(() => []), box = $('#set-splash');
  if (!box) return;
  if (SHELL) {                                     // the Windows app: any folders you like, just to open files from
    box.innerHTML = '<div class="set-h">Folders on the start screen</div><div class="set-info">A button for each one, to open a file from it</div>' +
      folders.map((h, i) => `<div class="sf-row"><span>${eico('folder')}${esc(h.name)}</span><button data-sfx="${i}">Remove</button></div>`).join('') +
      '<div class="set-row"><button id="sf-add">Add folder…</button></div>';
    return;
  }
  if (!folders.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<label class="set-check"><input type="checkbox" id="set-splash-on"${pref.on ? ' checked' : ''}> Show my quick saving folders, to open a file from one</label>` +
    `<div class="set-splash-list${pref.on ? '' : ' off'}">` + folders.map((h) =>
      `<label class="set-check"><input type="checkbox" data-splash="${esc(h.name)}"${pref.off.includes(h.name) ? '' : ' checked'}${pref.on ? '' : ' disabled'}> ${eico('folder')}${esc(h.name)}</label>`).join('') + '</div>';
}
$('#set-splash')?.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !SHELL) return;
  if (b.id === 'sf-add') {
    try { await addFolder(await window.showDirectoryPicker()); } catch (err) { if (err.name !== 'AbortError') alert('That folder could not be used:\n' + err.message); return; }
  } else { const l = [...(await loadFolders())]; l.splice(+b.dataset.sfx, 1); await saveFolders(l); }
  renderSplashSetting(); renderRecent();
});
$('#set-splash')?.addEventListener('change', (e) => {
  const pref = splashPref();
  if (e.target.id === 'set-splash-on') pref.on = e.target.checked;
  else if (e.target.dataset.splash != null) { const n = e.target.dataset.splash; pref.off = pref.off.filter((x) => x !== n); if (!e.target.checked) pref.off.push(n); }
  saveJson(SPLASH_FOLDERS_KEY, pref);
  renderSplashSetting(); renderRecent();
});
async function recentList() {
  try { return (await idbTx(['recent'], 'readonly', (tx, out) => { const r = tx.objectStore('recent').get('list'); r.onsuccess = () => (out.v = r.result); })).v || []; }
  catch (e) { return []; }
}
const recentSave = (list) => idbTx(['recent'], 'readwrite', (tx) => tx.objectStore('recent').put(list, 'list'));
let recentChain = Promise.resolve();
function rememberRecent(handle) { recentChain = recentChain.then(() => rememberRecentNow(handle)); return recentChain; }   // one at a time
async function rememberRecentNow(handle) {
  if (!handle || handle.kind !== 'file' || !/\.pdf$/i.test(handle.name)) return;
  try {
    const out = [{ handle, name: handle.name, time: Date.now() }];
    for (const r of await recentList()) {
      if (out.length >= RECENT_MAX) break;
      if (!(await r.handle.isSameEntry(handle).catch(() => false))) out.push(r);
    }
    await recentSave(out);
  } catch (e) { console.warn('recent files', e); }
}
function agoText(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24);
  if (d === 1) return 'yesterday';
  if (d < 7) return d + ' days ago';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d > 300 ? 'numeric' : undefined });
}
async function renderRecent() {
  const box = $('#recent');
  if (!box) return;
  await recentChain;
  const rp = recentPref(), list = rp.on ? (await recentList()).slice(0, rp.n) : [], folders = await splashFolders();
  if (!list.length && !folders.length) { box.innerHTML = ''; return; }
  box.innerHTML = (list.length ? `<div class="rc-head"><span>Recent files</span><button class="rc-clear" title="Empty this list (the files stay where they are)">Clear</button></div>` +
    list.map((r, i) => `<div class="rc-row" data-rc="${i}" title="Open ${esc(r.name)}"><span class="rc-ico">${eico('page')}</span><span class="rc-name">${esc(r.name.replace(/\.pdf$/i, ''))}</span>` +
      `<span class="rc-when">${agoText(r.time)}</span><button class="rc-x" data-rcx="${i}" title="Take it off this list (the file stays where it is)">×</button></div>`).join('') : '') +
    (folders.length ? `<div class="rc-head"><span>${SHELL ? 'Open from a folder' : 'Open from a quick saving folder'}</span></div><div class="rc-folders">` +
      folders.map((f) => `<button class="rc-folder" data-rcf="${f.i}" title="Open a file from ${esc(f.h.name)}">${eico('folder')}${esc(f.h.name)}</button>`).join('') + '</div>' : '');
}
$('#recent')?.addEventListener('click', async (e) => {
  const x = e.target.closest('[data-rcx]'), row = e.target.closest('[data-rc]'), fo = e.target.closest('[data-rcf]');
  if (e.target.closest('.rc-clear')) { await recentSave([]); renderRecent(); return; }
  if (x) { const l = await recentList(); l.splice(+x.dataset.rcx, 1); await recentSave(l); renderRecent(); return; }
  if (fo) {
    const dir = (await loadFolders())[+fo.dataset.rcf];
    if (!dir || !window.showOpenFilePicker) return;
    try { const hs = await window.showOpenFilePicker({ startIn: dir, multiple: true, types: OPEN_TYPES }); openFiles(hs.map((h) => ({ handle: h, name: h.name }))); }
    catch (err) { if (err.name !== 'AbortError') console.warn(err); }
    return;
  }
  if (!row) return;
  const list = await recentList(), r = list[+row.dataset.rc];
  if (!r) return;
  let h = r.handle;
  try {
    let ok = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted';
    if (ok !== 'granted') {                                  // in a quick saving folder: ask for the folder, once for all its files (saving there too)
      const viaFolder = await folderHandleFor(h);
      if (viaFolder) { h = viaFolder; ok = 'granted'; } else ok = await h.requestPermission({ mode: 'read' });
    }
    if (ok !== 'granted') return;
    await h.getFile();                                       // still there?
  } catch (err) {
    if (err.name === 'NotFoundError') {
      list.splice(+row.dataset.rc, 1); await recentSave(list); renderRecent();
      alert(`${r.name} isn't where it was any more (moved, renamed or deleted), so it was taken off the list.`);
    } else console.warn(err);
    return;
  }
  openFiles([{ handle: h, name: h.name }]);
});

/* ---------- Recovery: unsaved work survives Edge closing, a crash or a restart ---------- */
// While a file has unsaved changes, a copy of the work (the clean PDF, the markups, form answers, header &
// footer) is kept in this browser's storage, a moment after each change. Saving or discarding removes it.
// At the next start, copies left behind by a window that is no longer open are offered back.
const DRAFT_STORE = 'drafts', DRAFT_BYTES = 'draftbytes', DRAFT_DAYS = 30;
const SESSION = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
try { navigator.locks?.request('quickpdf-' + SESSION, () => new Promise(() => {})); } catch (e) { /* older browser */ }
const DRAFT = { timer: 0, bytes: null, written: false, busy: false, again: false, warned: false };
// Each tab with unsaved work has its own recovery copy: the window's id plus the tab's own key.
let tabSeq = 0;
const tabKey = (e) => (e ? (e.key ||= ++tabSeq) : 0);
const draftKey = (e = S.list[S.listIdx]) => (e ? SESSION + '~' + tabKey(e) : SESSION);
const anyUnsaved = () => S.dirty || !!typing() || S.list.some((e, i) => i !== S.listIdx && e.stash);
// Words still being typed (a text box or a comment that is open) are unsaved work too, though the document only gets them
// when the box closes. typing(): the markups as they would be then, or null if closing it would change nothing
function typing() {
  const ed = S.editor, own = (v) => JSON.parse(JSON.stringify(v));
  if (ed) {
    const it = ed.item, there = S.items.includes(it), read = ed.rich ? richRead(ed.ta) : null, text = read ? read.text : ed.ta.value.replace(/\s+$/, '');
    if (it.kind !== 'bubble') {
      if (!there && it.orig !== undefined && text === it.orig && !ed.styled) return null;
      if (!text && !it.cover) return there ? S.items.filter((i) => i !== it) : null;
    }
    if (there && text === it.text && !ed.styled) return null;
    const c = own(it);
    if (read) setRuns(c, read.runs); else c.text = text;
    if (c.kind === 'bubble') c.h = Math.max(c.h, bubbleTextHeight(c));
    return there ? S.items.map((i) => (i === it ? c : i)) : [...S.items, c];
  }
  const t = NOTE && $('#np-text').value;
  if (!NOTE || !t.trim() || t === (NOTE.it.text || '')) return null;
  return S.items.map((i) => (i === NOTE.it ? { ...own(i), text: t, modified: new Date().toISOString() } : i));
}
function doneTyping() {                          // close the open text box or comment, keeping its words
  if (S.editor) commitEditor();
  if (NOTE) closeNote();
}
async function idbTx(stores, mode, fn) {
  const db = await idb();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(stores, mode), out = {};
      fn(tx, out);
      tx.oncomplete = () => ok(out); tx.onerror = () => fail(tx.error); tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}
function scheduleDraft() {
  clearTimeout(DRAFT.timer);
  if (S.pdf && (S.dirty || typing())) DRAFT.timer = setTimeout(writeDraft, 1200);
  else if (DRAFT.written || DRAFT.busy) dropDraft();     // saved or thrown away: at once, the window may close next
}
// Closing with unsaved changes: Edge asks "Leave site?". Clicking Leave takes a person a moment, while a crash or
// a restart never asks, so a close that comes a moment after the question was answered with Leave: the copy goes
// (unless Settings says keep it). The note in localStorage is written at once, so it holds even if the window
// is gone before the copy is deleted.
const KEEP_ON_LEAVE_KEY = 'quickpdf.keepOnLeave.v1', LEFT_PREFIX = 'quickpdf.left.';
let leaveAsked = 0;
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { leaveAsked = 0; }, true);   // chose Stay and carried on
window.addEventListener('pagehide', () => {
  const since = Date.now() - leaveAsked;
  if (anyUnsaved() && leaveAsked && since > 300 && since < 120000 && !loadJson(KEEP_ON_LEAVE_KEY, false)) {
    try { localStorage.setItem(LEFT_PREFIX + SESSION, '1'); } catch (e) { /* storage full */ }
    dropDraft();
    S.list.forEach((e) => { if (e.stash) dropDraft(draftKey(e)); });
  } else if (!S.dirty && !typing() && (DRAFT.written || DRAFT.busy)) dropDraft();
});
// the undo/redo history kept with a recovery copy: the newest steps, back to the last page change (those hold the
// whole file, too heavy to keep rewriting), at most 100 steps and about 8 MB
function historyTail(stack) {
  const out = []; let size = 0;
  for (let i = stack.length - 1; i >= 0 && out.length < 100; i--) {
    const e = stack[i];
    const light = typeof e === 'string' || (e && !e.doc && (e.wm !== undefined || e.hf !== undefined || e.bm !== undefined));
    if (!light) break;
    size += typeof e === 'string' ? e.length : JSON.stringify(e).length;
    if (size > 8e6) break;
    out.unshift(e);
  }
  return { list: out, dropped: stack.length - out.length };
}
async function writeDraft() {
  if (DRAFT.busy) { DRAFT.again = true; return; }
  if (!S.pdf || !S.baseBytes || !(S.dirty || typing())) return;
  DRAFT.busy = true;
  try {
    const key = draftKey();
    const disk = S.fileHandle ? await S.disk : null;
    const lock = await lockKept();
    if (key !== draftKey()) return;
    const words = typing(), was = words && (NOTE ? NOTE.before : JSON.stringify(S.items));        // (Undo takes the words off again)
    let meta = { session: key, win: SESSION, name: S.fileName || 'document.pdf', time: Date.now(), items: JSON.stringify(words || S.items),
                 images: { ...S.images }, hf: S.hf ? JSON.stringify(S.hf) : null, wm: S.wm ? JSON.stringify(S.wm) : null, form: { ...S.formVals },
                 handle: S.fileHandle || null, disk, page: currentPage(), pages: S.pages.length, formMode: FORM.on ? { orig: FORM.orig, tabSig: FORM.tabSig } : null,
                 bm: S.bmTouched ? JSON.stringify(S.bm) : null, lock };
    const u = historyTail(S.undo), r = historyTail(S.redo);   // so Undo and Redo carry on after a crash
    Object.assign(meta, { undo: words ? [...u.list, was] : u.list, redo: words ? [] : r.list, formUndoLen: FORM.on ? Math.max(0, FORM.undoLen - u.dropped) : null });
    const plain = S.baseBytes;
    let bytes = DRAFT.bytes !== plain ? plain : null;
    if (S.lock?.user) {                         // password-protected: the file and the changes are kept encrypted
      const { session, win, name, time, handle, disk, page, pages, ...rest } = meta;
      meta = { session, win, name, time, handle, disk, page, pages, sealed: await seal(rest, lockSecret(S.lock)) };
      if (bytes) bytes = await protect(bytes, { user: lockSecret(S.lock), perms: null, owner: null });
    }
    const put = (m) => idbTx([DRAFT_STORE, DRAFT_BYTES], 'readwrite', (tx) => {
      tx.objectStore(DRAFT_STORE).put(m, key);
      if (bytes) tx.objectStore(DRAFT_BYTES).put(bytes, key);
    });
    try { await put(meta); } catch (e) { if (!meta.handle) throw e; meta.handle = null; await put(meta); }   // a file link that can't be kept
    if (bytes) DRAFT.bytes = plain;
    DRAFT.written = true;
    if (!S.dirty && !typing() && key === draftKey()) await dropDraft(key);   // saved while this copy was being written
  } catch (e) {
    console.warn('recovery copy', e);
    if (!DRAFT.warned) { DRAFT.warned = true; status('Could not keep a recovery copy of your changes (browser storage full?). Save often.', 8000); }
  } finally {
    DRAFT.busy = false;
    if (DRAFT.again) { DRAFT.again = false; scheduleDraft(); }
  }
}
// The recovery copy opens with the password that was typed to open the file. The file's own passwords and limits come along in
// a tiny empty PDF protected the way the file will be: they can be put back from it, and no password is written down
const lockSecret = (L) => L.typed || L.user;
async function lockKept() {
  const L = S.lock;
  if (!L?.user && !L?.perms) return null;
  if (!L.kept) {
    const d = await PDFLib.PDFDocument.create(); d.addPage([72, 72]);
    L.kept = bytesToBase64(await protect(await d.save({ useObjectStreams: false }), L));
  }
  return { kept: L.kept, user: L.user, perms: L.perms, blind: !!L.blind, owned: !!L.owner && L.owner === L.typed, plain: S.baseBytes === L.plain };
}
async function dropDraft(session = draftKey()) {
  try {
    await idbTx([DRAFT_STORE, DRAFT_BYTES], 'readwrite', (tx) => { tx.objectStore(DRAFT_STORE).delete(session); tx.objectStore(DRAFT_BYTES).delete(session); });
  } catch (e) { console.warn(e); }
  if (session === draftKey()) { DRAFT.written = false; DRAFT.bytes = null; }
}
async function leftDrafts() {               // copies from windows that are no longer open, newest first
  let metas = [];
  try { metas = (await idbTx([DRAFT_STORE], 'readonly', (tx, out) => { const r = tx.objectStore(DRAFT_STORE).getAll(); r.onsuccess = () => (out.v = r.result); })).v || []; }
  catch (e) { return []; }
  let held = null;
  try { const q = await navigator.locks?.query(); if (q) held = new Set(q.held.map((l) => l.name)); } catch (e) { /* ignore */ }
  const out = [];
  for (const m of metas) {
    const win = m?.win || m?.session;             // the window it came from (its tabs share it)
    if (!m || win === SESSION || held?.has('quickpdf-' + win)) continue;
    if (localStorage.getItem(LEFT_PREFIX + win)) { dropDraft(m.session); continue; }   // closed with Leave
    if (Date.now() - m.time > DRAFT_DAYS * 864e5) { dropDraft(m.session); continue; }
    out.push(m);
  }
  for (const m of metas) { const win = m?.win || m?.session; if (win && win !== SESSION && localStorage.getItem(LEFT_PREFIX + win)) localStorage.removeItem(LEFT_PREFIX + win); }
  return out.sort((a, b) => b.time - a.time);
}
function whenText(t) {
  const d = new Date(t), now = new Date(), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  return days === 0 ? `today at ${time}` : days === 1 ? `yesterday at ${time}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${time}`;
}
async function offerRecovery() {
  const list = await leftDrafts();
  const dlg = $('#dlg-recover');
  if (!list.length) { if (dlg.open) dlg.close(); return; }
  $('#rec-list').innerHTML = list.map((m) => {
    const its = (() => { try { return JSON.parse(m.items || '[]'); } catch (e) { return []; } })(), f = Object.keys(m.form || {}).length;
    const c = its.filter((i) => i.kind === 'note').length, n = its.length - c;
    const what = [n ? `${n} markup${n === 1 ? '' : 's'}` : '', c ? `${c} comment${c === 1 ? '' : 's'}` : '', f ? 'form answers' : '',
                  m.hf ? 'header & footer' : '', m.wm ? 'watermark' : ''].filter(Boolean).join(', ') || (m.sealed ? 'changes (needs its password)' : 'page changes');
    return `<div class="rec-item"><div class="rec-txt"><b>${esc(m.name)}</b><span>Changed ${esc(whenText(m.time))} · ${esc(what)}</span></div>` +
           `<button class="primary" data-rec="${esc(m.session)}">Recover</button><button data-drop="${esc(m.session)}">Discard</button></div>`;
  }).join('');
  if (!dlg.open) dlg.showModal();
}
async function recoverDraft(session) {
  let meta, bytes;
  try {
    const r = await idbTx([DRAFT_STORE, DRAFT_BYTES], 'readonly', (tx, out) => {
      const a = tx.objectStore(DRAFT_STORE).get(session), b = tx.objectStore(DRAFT_BYTES).get(session);
      a.onsuccess = () => (out.meta = a.result); b.onsuccess = () => (out.bytes = b.result);
    });
    meta = r.meta; bytes = r.bytes;
  } catch (e) { alert('Could not read the recovered work:\n' + e.message); return; }
  if (!meta || !bytes) { alert('That recovered work is no longer there.'); await dropDraft(session); offerRecovery(); return; }
  $('#dlg-recover').close();
  const was = S.pdf;                              // (unsaved work in the open file stays in its tab)
  await openFiles([{ file: new File([bytes], meta.name, { type: 'application/pdf' }), name: meta.name }]);
  if (!S.pdf || S.pdf === was || S.fileName !== meta.name) return;
  if (meta.sealed) {                              // a protected PDF: its changes open with the same password
    let rest = null;
    for (const pw of [S.lock?.user, S.lock?.owner].filter(Boolean)) { try { rest = await unseal(meta.sealed, pw); break; } catch (e) { /* next */ } }
    if (!rest) { alert('The file opened, but its unsaved changes are locked with the password to open it. Open it with that password (not the permissions password) to get them back.'); return; }
    Object.assign(meta, rest);
  }
  if (meta.lock) {                                // its own passwords and limits, not the recovery copy's
    const L = meta.lock, typed = S.lock?.user || '';
    S.lock = { user: L.user, typed, perms: L.perms, blind: L.blind, owner: L.owned ? typed : null, orig: dataUrlBytes(',' + L.kept), kept: L.kept, plain: L.plain ? S.baseBytes : null };
    showLock();
  }
  Object.assign(S.images, meta.images || {});
  S.items = JSON.parse(meta.items || '[]');
  S.hf = meta.hf ? JSON.parse(meta.hf) : null;
  S.wm = meta.wm ? JSON.parse(meta.wm) : null;
  if (meta.bm) { S.bm = JSON.parse(meta.bm); S.bmTouched = true; bmUid = Math.max(bmUid, ...[...bmWalk()].map(([b]) => b.id)); renderBookmarks(); }
  S.nextId = S.items.reduce((m, it) => Math.max(m, it.id || 0), 0) + 1;
  S.undo = []; S.redo = []; S.selected = new Set();
  if (meta.handle) { S.fileHandle = meta.handle; S.disk = meta.disk || null; }
  await loadFormFields(meta.form || null);
  const hist = Array.isArray(meta.undo) ? meta.undo : [];
  S.undo = hist.slice();
  if (meta.formMode) await enterFormMode(meta.formMode);       // was preparing a form: carry on
  if (meta.formMode && FORM.on && meta.formUndoLen != null) FORM.undoLen = Math.min(meta.formUndoLen, S.undo.length);
  S.redo = Array.isArray(meta.redo) ? meta.redo.slice() : [];  // Undo and Redo carry on where they were
  updateButtons();
  S.dirty = true;
  renderAllAnnots(); updateTitle();
  goToPage(Math.min(meta.page || 0, S.pages.length - 1));
  await dropDraft(session);
  writeDraft();
  status(`Recovered your unsaved changes to ${meta.name}. Save (Ctrl+S) to keep them.`, 10000);
  toast('✓ Recovered', `${meta.name}: save to keep your changes`, 4000);
  offerRecovery();                            // any others left
}
$('#rec-list').addEventListener('click', async (e) => {
  const r = e.target.closest('[data-rec]'), d = e.target.closest('[data-drop]');
  if (r) recoverDraft(r.dataset.rec);
  if (d && (await ask('Throw away this unsaved work for good?', { ok: 'Throw away' }))) { await dropDraft(d.dataset.drop); offerRecovery(); }
});
$('#rec-later').onclick = () => $('#dlg-recover').close();

/* ============================== settings ============================== */
function renderSettingsStamp() {
  const h = stampDefaultH();
  $('#set-stamp').innerHTML = STAMP_SIZES.map(([n, v]) => `<button data-h="${v}" class="${Math.abs(v - h) < 0.5 ? 'on' : ''}">${n}</button>`).join('');
}
async function openSettings() {
  refreshSigSelect(); renderSettingsStamp();
  $('#set-author').value = noteAuthor(); $('#set-print-notes').checked = !!loadJson(PRINT_NOTES_KEY, false);
  $('#set-scripts').checked = scriptsWanted();
  const today = new Date(), ex = (f) => f.replace('yyyy', today.getFullYear()).replace('mmm', MONTH3[today.getMonth()][0].toUpperCase() + MONTH3[today.getMonth()].slice(1))
    .replace('mm', String(today.getMonth() + 1).padStart(2, '0')).replace(/dd|d/, (k) => (k === 'dd' ? String(today.getDate()).padStart(2, '0') : today.getDate()));
  $('#set-datefmt').innerHTML = `<option value="">Automatic, from ${SHELL ? 'Windows' : br}'s language: ${autoDateFmt()}</option>` +
    DATE_FORMATS.map((f) => `<option value="${f}">${f}  (today: ${ex(f)})</option>`).join('');
  $('#set-datefmt').value = DATE_FORMATS.includes(loadJson(DATE_FMT_KEY, '')) ? loadJson(DATE_FMT_KEY, '') : '';
  $('#set-keep-leave').checked = !!loadJson(KEEP_ON_LEAVE_KEY, false);
  const n = (await loadFolders().catch(() => [])).length;
  $('#set-folders-info').textContent = n ? `${n} folder${n === 1 ? '' : 's'} save without asking` : `No folders yet: ${br} asks before each save`;
  renderRecentSetting(); renderBackupSetting(); await renderSplashSetting();
  $('#dlg-settings').showModal();
}
$('#b-settings').onclick = openSettings;
$('#set-close').onclick = () => $('#dlg-settings').close();
// Settings: a page per section; it stays on the one you looked at until the app is closed, then starts at the top again (as Help does)
function showSetPane(k) {
  if (!document.querySelector(`#dlg-settings .set-pane[data-pane="${k}"]`)) k = 'general';
  for (const el of document.querySelectorAll('#dlg-settings [data-pane]')) el.classList.toggle('on', el.dataset.pane === k);
  $('#dlg-settings .set-main').scrollTop = 0;
}
$('#dlg-settings .set-nav').addEventListener('click', (e) => { const t = e.target.closest('.set-tab'); if (t) showSetPane(t.dataset.pane); });
showSetPane('general'); localStorage.removeItem('quickpdf.settingsPane.v1');      // (older versions kept it)
// the X at the top of a long dialog does what its Close button at the bottom does
for (const x of document.querySelectorAll('.dlg-x[data-same]')) x.onclick = () => document.getElementById(x.dataset.same)?.click();
$('#set-author').addEventListener('input', (e) => { saveJson(AUTHOR_KEY, e.target.value.trim()); saveJson(AUTHOR_ASKED_KEY, true); });
$('#set-print-notes').onchange = (e) => saveJson(PRINT_NOTES_KEY, e.target.checked);
$('#set-keep-leave').onchange = (e) => saveJson(KEEP_ON_LEAVE_KEY, e.target.checked);
$('#set-datefmt').onchange = (e) => saveJson(DATE_FMT_KEY, e.target.value);
$('#set-scripts').onchange = async (e) => {
  saveJson(SCRIPTS_KEY, e.target.checked);
  if (S.pdf && !FORM.on) {                       // this file's fields: the scripts start or stop now (typed answers stay)
    const vals = { ...S.formVals };
    await loadFormFields(vals);
    toast(e.target.checked ? 'Form scripts on' : 'Form scripts off', scriptsOn() ? 'this form\'s scripts are running' : e.target.checked ? 'this file has none' : 'pdFU does plain sums itself', 3500);
  }
};
$('#set-sig-manage').onclick = () => { $('#dlg-settings').close(); openSigManager(); };
$('#set-sig-new').onclick = () => { $('#dlg-settings').close(); newSignature(); };
$('#set-folders').onclick = () => { $('#dlg-settings').close(); openFoldersDialog(false); };
$('#set-stamp').onclick = (e) => { const b = e.target.closest('[data-h]'); if (b) { setStampDefaultH(+b.dataset.h); renderSettingsStamp(); } };
// A non-editable copy, for sending: form answers and markups become part of the page, so they can't be changed (or
// lifted back into editable markups by pdFU). Every annotation's own picture is pressed into the page, then the
// annotations and the form go. Links stay; comments (sticky notes) only if asked.
async function lockPdf(bytes, keepNotes) {
  const P = PDFLib, doc = await P.PDFDocument.load(bytes, { updateMetadata: false }), ctx = doc.context, N = P.PDFName.of;
  doc.getInfoDict().delete(N(META_KEY));
  doc.catalog.delete(N(META_KEY + 'Images'));
  const num = (o) => (o instanceof P.PDFNumber ? o.asNumber() : 0);
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const keep = [], ops = [];
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i), a = ctx.lookup(ref);
      if (!(a instanceof P.PDFDict)) continue;
      const sub = a.lookup(N('Subtype'))?.asString?.() || '';
      if (sub === '/Link' || (keepNotes && (sub === '/Text' || sub === '/Popup'))) { keep.push(ref); continue; }
      if (sub === '/Popup' || sub === '/Text') continue;            // comments: left out
      const flags = num(a.lookup(N('F')));
      if (flags & (2 | 32)) continue;                                // hidden, or not for showing
      const ft = (a.lookup(N('FT')) || a.lookup(N('Parent'))?.lookup?.(N('FT')))?.asString?.();
      if (ft === '/Sig') continue;                                   // a signature box: its "Sign here" isn't part of the page
      // its picture: the normal one, or for a tick box or choice, the one for the state it's in
      const apd = a.lookup(N('AP')), n = apd instanceof P.PDFDict ? apd.get(N('N')) : null, nd = n && ctx.lookup(n);
      const as = a.lookup(N('AS')), raw = nd instanceof P.PDFStream ? n : nd instanceof P.PDFDict && as ? nd.get(as) : null;
      const apRef = raw instanceof P.PDFStream ? ctx.register(raw) : raw;      // (a picture written inline gets its own number)
      const ap = apRef instanceof P.PDFRef ? ctx.lookup(apRef) : null;
      const rect = a.lookup(N('Rect'));
      if (!(ap instanceof P.PDFStream) || !rect) continue;
      const bb = ap.dict.lookup(N('BBox')), mt = ap.dict.lookup(N('Matrix'));
      if (!bb) continue;
      const [x0, y0, x1, y1] = bb.asArray().map(num), m = mt ? mt.asArray().map(num) : [1, 0, 0, 1, 0, 0];
      const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const bx0 = Math.min(...pts.map((q) => q[0])), by0 = Math.min(...pts.map((q) => q[1])), bw = Math.max(...pts.map((q) => q[0])) - bx0, bh = Math.max(...pts.map((q) => q[1])) - by0;
      const [r0, r1, r2, r3] = rect.asArray().map(num), rx = Math.min(r0, r2), ry = Math.min(r1, r3), rw = Math.abs(r2 - r0), rh = Math.abs(r3 - r1);
      if (bw <= 0 || bh <= 0 || rw <= 0 || rh <= 0) continue;
      if (!ap.dict.get(N('Subtype'))) { ap.dict.set(N('Type'), N('XObject')); ap.dict.set(N('Subtype'), N('Form')); }
      const sx = rw / bw, sy = rh / bh, name = page.node.newXObject('QPLock', apRef);
      ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(sx, 0, 0, sy, rx - bx0 * sx, ry - by0 * sy), P.drawObject(name), P.popGraphicsState());
    }
    if (ops.length) page.pushOperators(...ops);
    if (keep.length) page.node.set(N('Annots'), ctx.obj(keep)); else page.node.delete(N('Annots'));
  }
  doc.catalog.delete(N('AcroForm'));
  return doc.save({ useObjectStreams: false });
}
async function saveLocked() {
  if (!S.pdf) return;
  if (S.editor) commitEditor();
  if (FORM.on && !(await applyFormMode())) return;
  if (!(await redactGate())) return;
  const notes = S.items.some((i) => i.kind === 'note');
  const r = await msgBox({ kind: 'info', ok: 'Save copy', cancel: 'Cancel',
    text: `Save a non-editable copy\n\nA separate copy for sending: form answers, markups, stamps and signatures become part of the page, so they can't be changed or moved. Your working file stays as it is, still editable.\n\n• Fill-in fields become plain text (they can't be typed in any more)\n• Links keep working`,
    check: notes ? { on: false, label: '<b>Keep the comments (sticky notes)</b><span>Off: they are left out of the copy</span>' } : null });
  if (!r.ok) return;
  if (!(await lockAllows('save'))) return;
  const base = (S.fileName || 'document.pdf').replace(/\.pdf$/i, '');
  let bytes;
  busy(true, 'Making the copy…');
  try { bytes = await protect(await lockPdf(await buildPdf(), !!r.checked)); }
  catch (e) { console.error(e); busy(false); alert('Could not make the copy: ' + (e.message || e)); return; }
  busy(false);
  const where = await saveBlob(new Blob([bytes], { type: 'application/pdf' }), `${base} (non-editable).pdf`, 'PDF', 'application/pdf', '.pdf');
  if (!where) return;
  status(`Saved a non-editable copy as ${where}. Your working file is unchanged.`, 8000);
  toast('✓ Non-editable copy saved', where);
}
// Share: the file as it is now (with your changes) goes to Windows' own Share window, which offers Outlook, Mail,
// Teams, Nearby sharing… Nothing is uploaded by pdFU. Only shown where the browser can share files.
const canShareFiles = () => { try { return !!navigator.canShare?.({ files: [new File(['%PDF'], 'x.pdf', { type: 'application/pdf' })] }); } catch (e) { return false; } };
$('#mm-share').hidden = !canShareFiles();
$('#mm-email').hidden = !SHELL;
// Before sharing: is anything still there under a Redact or Whiteout box? 'redact', 'whiteout', 'both' or ''.
// A Whiteout over empty paper hides nothing, so the page is looked at without pdFU's own marks: any ink there counts.
async function coveredWords() {
  const red = redactIds().length > 0;
  let white = false;
  for (let k = 0; k < S.items.length && !white; k++) {
    const it = S.items[k];
    if (it.kind !== 'whiteout') continue;
    const r = bbox(it);
    white = !!it.prot || S.items.slice(0, k).some((o) => { if (o.page !== it.page || o.kind === 'whiteout' || o.kind === 'redact') return false; const q = bbox(o); return q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y; })
      || await inkUnder(it.page, r);
  }
  return red && white ? 'both' : red ? 'redact' : white ? 'whiteout' : '';
}
async function inkUnder(pi, r) {
  const pg = S.pages[pi], scale = Math.min(2, 3000 / Math.max(r.w, r.h, 1)), c = document.createElement('canvas');
  const w = c.width = Math.max(1, Math.round(r.w * scale)), h = c.height = Math.max(1, Math.round(r.h * scale)), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  try { await pg.proxy.render({ canvasContext: g, viewport: pg.proxy.getViewport({ scale, offsetX: -r.x * scale, offsetY: -r.y * scale }), annotationMode: AM() }).promise; }
  catch (e) { console.warn(e); return true; }               // can't tell: ask
  const d = g.getImageData(0, 0, w, h).data, lo = [255, 255, 255], hi = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) { if (d[i + k] < lo[k]) lo[k] = d[i + k]; if (d[i + k] > hi[k]) hi[k] = d[i + k]; }
  return lo.some((v, k) => hi[k] - v > 24);
}
function askShareCovered(what) {                // 'redacted', 'plain' or 'cancel'
  const d = $('#dlg-sharecov');
  $('#sharecov-what').textContent = what === 'both' ? 'Redact and Whiteout boxes' : what === 'redact' ? 'Redact boxes' : 'Whiteout boxes';
  return new Promise((ok) => {
    const done = (v) => { d.onclose = null; d.close(); ok(v); };
    $('#sharecov-red').onclick = () => done('redacted');
    $('#sharecov-plain').onclick = () => done('plain');
    $('#sharecov-cancel').onclick = () => done('cancel');
    d.onclose = () => { if (!d.open) ok('cancel'); };
    d.showModal();
    $('#sharecov-red').focus();
  });
}
// the pages a redacted copy turns into flat pictures
const flatPages = () => [...new Set(S.items.filter((i) => i.kind === 'whiteout' || i.kind === 'redact' || i.cover).map((i) => i.page))].sort((a, b) => a - b);
async function shareFile(mail = false) {       // mail: a new message in your email program (the Windows app only)
  if (!S.pdf) return;
  if (S.editor) commitEditor();
  if (FORM.on && !(await applyFormMode())) return;
  const covered = await coveredWords();        // asked every time: what is fine to keep in your own file may not be fine to send
  const how = covered ? await askShareCovered(covered) : 'plain';
  if (how === 'cancel') return;
  const redacted = how === 'redacted';
  if (!(await lockAllows('save'))) return;
  const base = (S.fileName || 'document').replace(/\.pdf$/i, ''), name = base + (redacted ? ' (redacted).pdf' : '.pdf');
  let bytes = null;
  if (!redacted && !S.dirty && S.fileHandle) {             // unchanged: the file exactly as it is (a digital signature stays valid)
    try { bytes = new Uint8Array(await (await S.fileHandle.getFile()).arrayBuffer()); } catch (e) { bytes = null; }
  }
  if (!bytes) {
    busy(true, 'Getting it ready to share…');
    try {
      bytes = await buildPdf({ redacted });
      if (redacted && loadJson(REDACT_OCR_KEY, true)) {
        try { bytes = (await ocrRedacted(bytes, flatPages(), (k, pi) => busy(true, `Reading page ${pi + 1} for search…`, skipReading))).bytes; }
        catch (e) { console.error(e); ocrStop(); }        // still a proper redacted copy, only not searchable
      }
      bytes = await protect(bytes);
    }
    catch (e) { console.error(e); busy(false); alert('Could not make the file to share: ' + (e.message || e)); return; }
    busy(false);
  }
  const data = { files: [new File([bytes], name, { type: 'application/pdf' })], title: name };
  if (mail) {
    let how = 2;
    try {
      const h = (await SHELL.call('mailfile', { name })).handles[0];
      await writeFile(h, bytes);
      status('Opening a new message in your email program…', 6000);
      how = (await SHELL.call('mail', { subject: name.replace(/\.pdf$/i, '') }, [h])).result;
    } catch (e) { console.error(e); }
    if (how > 1) alert('Your email program could not be opened with the PDF attached.\n\nSave the PDF and drag it into your email instead.');
    else if (redacted) status('Attached a redacted copy: what was under the boxes is not in it. Your working file is unchanged.', 7000);
    else if (S.dirty) status('Attached a copy with your changes. The file on your computer is not saved yet.', 7000);
    return;
  }
  const go = async () => { await navigator.share(data); return true; };
  try { await go(); }
  catch (e) {
    if (e.name === 'AbortError') return;      // closed the Share window
    if (e.name !== 'NotAllowedError') { alert('Could not share the file:\n' + (e.message || e)); return; }
    // getting it ready took a moment, and the browser only opens Share straight after a click: one more click
    const r = await msgBox({ kind: 'info', ok: 'Share', cancel: 'Cancel', text: `Ready to share\n\n"${name}" is ready.` });
    if (!r.ok) return;
    try { await go(); } catch (e2) { if (e2.name !== 'AbortError') alert('Could not share the file:\n' + (e2.message || e2)); return; }
  }
  if (redacted) status('Shared a redacted copy: what was under the boxes is not in it. Your working file is unchanged.', 7000);
  else if (S.dirty) status('Shared a copy with your changes. The file on your computer is not saved yet.', 7000);
}
async function saveAs(redacted = false) {
  if (!S.pdf) return;
  const base = (S.fileName || 'document.pdf').replace(/\.pdf$/i, '');
  const suggested = redacted ? `${base} (redacted).pdf` : `${base}.pdf`;
  if (S.editor) commitEditor();
  if (!redacted && !(await redactGate())) return;
  const flat = redacted ? flatPages() : [];
  let ocr = false, ocrOut = null, ocrErr = null, editable = false, disk = null;
  const rest = flat.length < S.pages.length;
  if (redacted) {
    const one = flat.length === 1, nums = flat.map((i) => i + 1), pages = one ? 'Page ' + nums[0] : 'Pages ' + nums.slice(0, -1).join(', ') + ' and ' + nums.at(-1);
    const r = await msgBox({ kind: 'info', ok: 'Save copy', cancel: 'Cancel',
      text: `Save redacted copy\n\nA separate copy with everything under the boxes gone for good. Your working file stays as it is.\n\n` +
        (flat.length === S.pages.length ? `• ${one ? 'The page becomes a flat picture, so its' : 'All pages become flat pictures, so their'} words can't be selected or edited`
          : `• ${pages} ${one ? 'becomes a flat picture' : 'become flat pictures'}, so ${one ? 'its' : 'their'} words can't be selected or edited\n• Other pages keep their real text and form fields`),
      check2: rest && (S.bm.length || S.hf || S.wm || S.items.some((i) => !flat.includes(i.page))) ? { on: loadJson(REDACT_KEEP_KEY, false), label: `<b>Keep the other pages editable</b><span>Markups, comments and bookmarks there can still be changed. Leave it off for a copy you're sending to someone</span>` } : null,
      check: { on: loadJson(REDACT_OCR_KEY, true), label: `<b>Make ${one ? 'the flat page' : 'the flat pages'} searchable (OCR)</b><span>Reads the words you can see, so Find and copy work again. What's under the boxes is already removed</span>` } });
    if (!r.ok) return;
    ocr = r.checked; localStorage.setItem(REDACT_OCR_KEY, JSON.stringify(ocr));
    if (r.checked2 != null) { editable = r.checked2; localStorage.setItem(REDACT_KEEP_KEY, JSON.stringify(editable)); }
  }
  if (!(await lockAllows('save'))) return;
  let handle = null, sent = null;
  if (window.showSaveFilePicker) {
    try {
      handle = await window.showSaveFilePicker({ suggestedName: suggested, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
    } catch (e) { if (e.name === 'AbortError') return; handle = null; }
  }
  const ok = await writeOut(async () => {
    let bytes = await buildPdf({ redacted, editable });
    if (ocr) {
      try {
        ocrOut = await ocrRedacted(bytes, flat, (k, pi) => busy(true, `Reading page ${pi + 1} for search` + (flat.length > 1 ? ` (${k + 1} of ${flat.length})` : '') + '…', skipReading));
        bytes = ocrOut.bytes;
      } catch (e) { if (OCR.cancel) ocr = false; else { console.error(e); ocrErr = e; ocrStop(); } }
      busy(true, 'Saving…');
    }
    bytes = await protect(bytes);
    if (handle) { await writeFile(handle, bytes); if (!redacted) disk = await diskMark(handle, bytes); return handle.name; }
    download(bytes, suggested); sent = bytes;
    return suggested + ' (to your Downloads folder)';
  }, !redacted);
  // a download can't be read back: the tab keeps what was saved, so coming back to it doesn't show the file from before
  if (ok && sent && !redacted && S.list[S.listIdx]) S.list[S.listIdx].kept = { file: new File([sent], S.fileName || suggested, { type: 'application/pdf' }), disk: await S.disk };
  if (ok && handle) rememberRecent(handle);
  if (ok && handle && !redacted) { S.disk = disk; S.fileHandle = handle; S.fileName = handle.name; S.signedOk = true; updateTitle(); markListSaved(); }   // the copy's signature is already broken: don't ask again
  if (ok && redacted) {
    const pg = flat.map((i) => i + 1), one = pg.length === 1;
    const words = !ocr ? `${one ? 'Its' : 'Their'} words can't be selected or edited. Run OCR on the copy to make them searchable again`
      : ocrErr ? `OCR didn't work this time, so ${one ? 'its' : 'their'} words can't be searched yet. Open the copy and use OCR (top bar) to try again`
      : !ocrOut?.words ? `OCR found no words to read on ${one ? 'it' : 'them'}`
      : `OCR read ${ocrOut.words} visible word${ocrOut.words === 1 ? '' : 's'} on ${one ? 'it' : 'them'}, so Find and copy work. Check names and numbers that matter: OCR can misread`;
    say(`Redacted copy saved\n\nWhatever was under the boxes is gone for good. It can't be searched, copied or uncovered, in pdFU or anywhere else.\n\n` +
      `• ${pg.length === 1 ? 'Page ' + pg[0] + ' is' : 'Pages ' + pg.slice(0, -1).join(', ') + ' and ' + pg.at(-1) + ' are'} now a flat picture: the page, your markups and the boxes merged into one layer\n` +
      `• ${words}\n` +
      (rest ? `• Other pages keep their real text and form fields${editable ? ', and your markups there can still be changed' : ''}\n` : '') +
      (editable ? `• Comments and bookmarks on the other pages are kept, except any that repeat a covered word\n• Your working file is unchanged` : `• Comments and bookmarks are left out, and your working file is unchanged`), 'ok');
  }
}
async function writeOut(fn, marksClean = true) {
  if (S.editor) commitEditor();
  busy(true, 'Saving…');
  try {
    const where = await fn();
    if (marksClean) { S.dirty = false; updateTitle(); }
    status('Saved ' + where, 6000);
    if (marksClean) markListSaved();
    toast('✓ Saved', where + (S.listIdx < S.list.length - 1 ? '  ·  next file: Ctrl+PgDn' : ''));
    return true;
  } catch (e) {
    console.error(e);
    alert(saveError(e, 'Could not save'));
    return false;
  } finally { busy(false); }
}
// Edge writes to a temporary copy and only swaps it in at the end, so a failed save leaves the file as it was:
// throw that copy away, so it doesn't linger or keep the file locked
async function writeFile(handle, data) {
  const w = await handle.createWritable();
  try { await w.write(data); await w.close(); }
  catch (e) { try { await w.abort(); } catch (e2) { /* already gone */ } throw e; }
}
function saveError(e, head) {
  const why = e?.name === 'QuotaExceededError' ? 'There is not enough free space on the disk.'
    : e?.name === 'NoModificationAllowedError' || e?.name === 'NotReadableError' ? 'The file is open in another program, or it is read-only.'
      : e?.name === 'NotAllowedError' ? `${BR} was not allowed to change the file.` : e?.message || String(e);
  return `${head}: ${why}\n\nThe file on disk was not changed, and your changes are still here. Free some space or close the file in the other program, then save again, or use Save as to save somewhere else.`;
}
function download(bytes, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Print from inside the app: draw every page (with your additions) as a sharp picture into a hidden
// frame, then open the normal print dialog. Works the same in a browser tab and in the installed app.
// Print hands the finished PDF to the browser's own PDF viewer, which sends the real text and drawings to the
// printer (crisp like Adobe or Word) and turns each sheet to suit its page. Where that viewer is turned off
// (some IT setups open PDFs in another app), pages go as 300 dpi pictures instead.
let printFrame = null;
async function printDoc() {
  if (!S.pdf) return;
  if (S.editor) commitEditor();
  if (!(await lockAllows('print'))) return;
  busy(true, 'Preparing for print…');
  let bytes;
  try {
    bytes = await buildPdf({ notes: !!loadJson(PRINT_NOTES_KEY, false) });
  }
  catch (e) { busy(false); alert('Could not prepare the print copy:\n' + e.message); return; }
  if (navigator.pdfViewerEnabled && !window.QP_PRINT_PICTURES) {
    try { await printWithViewer(bytes); return; } catch (e) { console.warn('PDF viewer print failed, printing pictures', e); }
  }
  return printAsPictures(bytes);
}
// The browser's PDF viewer runs a PDF's own scripts, which pdFU never does: the print copy goes without them
// (open actions, page and field triggers, document scripts). Values the scripts worked out are already filled in.
async function scriptFree(bytes) {
  const P = PDFLib, N = P.PDFName.of;
  const doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  const clean = (d) => {                        // also the dictionaries written inside this one (an action in a link)
    if (d instanceof P.PDFArray) { for (let i = 0; i < d.size(); i++) clean(d.get(i)); return; }
    if (!(d instanceof P.PDFDict)) return;
    d.delete(N('OpenAction')); d.delete(N('AA'));
    if (d.get(N('S')) === N('JavaScript')) d.set(N('JS'), P.PDFString.of(''));
    const names = d.lookup(N('Names'));
    if (names instanceof P.PDFDict) names.delete(N('JavaScript'));
    for (const [, v] of d.entries()) if (v instanceof P.PDFDict || v instanceof P.PDFArray) clean(v);
  };
  clean(doc.catalog);
  for (const [, o] of doc.context.enumerateIndirectObjects()) clean(o instanceof P.PDFStream ? o.dict : o);
  return doc.save({ useObjectStreams: false });
}
async function printWithViewer(bytes) {
  bytes = await scriptFree(bytes);
  if (printFrame) { URL.revokeObjectURL(printFrame.src); printFrame.remove(); printFrame = null; }   // the last print's copy
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const f = document.createElement('iframe');
  f.title = 'Print copy';
  Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '1px', height: '1px', border: '0', opacity: '0', pointerEvents: 'none' });
  document.body.appendChild(f);
  printFrame = f;
  try {
    await new Promise((ok, fail) => { f.onload = ok; f.onerror = fail; f.src = url; setTimeout(() => fail(new Error('the PDF viewer did not open')), 15000); });
    await new Promise((r) => setTimeout(r, 400));     // the viewer gets ready just after its page loads
    busy(false);
    f.contentWindow.focus();
    f.contentWindow.print();                          // the browser's print window, showing the PDF itself
  } catch (e) {
    f.remove(); URL.revokeObjectURL(url); printFrame = null;
    throw e;
  }
  // the copy stays until the next print (the print window may still be reading it)
}
/* ---------- Quick print (the Windows app): one click, straight to the printer ---------- */
// A browser always shows its print window first; Windows doesn't have to. The pages go over as sharp pictures, one at a time
const QP = { KEY: 'quickpdf.quickPrint.v1', busy: false, usual: null, names: [], can: SHELL?.version >= 2 };
const qpPref = () => ({ on: true, printer: '', ...loadJson(QP.KEY, {}) });
const qpTo = () => { const p = qpPref().printer; return p && QP.names.includes(p) ? p : QP.usual; };      // one that is gone: Windows' usual one
async function qpPrinters() {
  if (!QP.can) return;
  try { const r = await SHELL.call('printers'); QP.usual = r.usual || null; QP.names = r.names || []; } catch (e) { console.warn('printers', e); }
  qpShow();
}
function qpShow() {
  const b = $('#b-quickprint'), pref = qpPref(), to = qpTo();
  b.hidden = !QP.can || !pref.on;
  b.title = to ? `Quick print: every page, straight to ${to}` : 'Quick print: no printer is set up in Windows';
  if (!$('#set-qp-sec')) return;
  $('#set-qp-sec').hidden = !QP.can;
  $('#set-qp-on').checked = pref.on; $('#set-qp-row').style.display = pref.on ? '' : 'none';
  $('#set-qp-printer').innerHTML = `<option value="">Windows' default printer${QP.usual ? `: ${esc(QP.usual)}` : ''}</option>` + QP.names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  $('#set-qp-printer').value = QP.names.includes(pref.printer) ? pref.printer : '';
}
async function quickPrint() {
  if (!S.pdf || !QP.can || QP.busy) return;                 // (a double click prints once)
  QP.busy = true;
  let pdf = null;
  try {
    if (S.editor) commitEditor();
    if (!(await lockAllows('print'))) return;
    await qpPrinters();                                     // as Windows has it now
    const to = qpTo(), n = S.pages.length, name = S.fileName || 'pdFU';
    if (!to) { alert('No printer is set up in Windows.\n\nAdd one in Windows\' settings, under Printers & scanners.'); return; }
    if (n > 20 && !(await ask(`Print all ${n} pages?\n\nThey go straight to ${bold(to)}.`, { ok: `Print ${n} pages` }))) return;
    busy(true, 'Preparing to print…');
    pdf = await S.pdfjs.getDocument(docParams(await buildPdf({ notes: !!loadJson(PRINT_NOTES_KEY, false) }))).promise;
    const files = [], sizes = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      busy(true, pdf.numPages > 1 ? `Preparing page ${i} of ${pdf.numPages}…` : 'Preparing to print…');
      const page = await pdf.getPage(i), base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(400 / 72, Math.sqrt(40e6 / (base.width * base.height))) }), c = document.createElement('canvas');      // 400 dots per inch
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp, intent: 'print', annotationMode: S.pdfjs.AnnotationMode.ENABLE }).promise;
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      c.width = c.height = 0; page.cleanup();
      const h = (await SHELL.call('printpage')).handles[0], w = await h.createWritable();
      await w.write(blob); await w.close();
      files.push(h); sizes.push([base.width, base.height]);
    }
    busy(true, `Sending to ${to}…`);
    const r = await SHELL.call('print', { printer: to, name, sizes }, files);
    toast(`Sent to ${r.printer || to}`, `${n} page${n === 1 ? '' : 's'} of ${name}`, 5000);
  } catch (e) {
    if (e.name === 'AbortError') status('Not printed.', 4000);
    else { console.warn(e); busy(false); alert(`Could not print:\n${e.message}\n\nPrint (Ctrl+P) shows Windows' print window instead.`); }
  } finally { busy(false); if (pdf) closeDoc(pdf); QP.busy = false; }
}
async function printAsPictures(bytes) {
  busy(true, 'Preparing for print…');
  let pdf = null;
  const urls = [], wide = [];
  try {
    pdf = await S.pdfjs.getDocument(docParams(bytes)).promise;
    for (let i = 1; i <= pdf.numPages; i++) {
      busy(true, `Preparing page ${i} of ${pdf.numPages} for print…`);
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });        // 72 per inch
      // 300 dpi, like a normal office print; very large pages (drawings) are capped at about 40 million dots
      const vp = page.getViewport({ scale: Math.min(300 / 72, Math.sqrt(40e6 / (base.width * base.height))) });
      wide.push(vp.width > vp.height);                     // (turned pages included)
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp, intent: 'print',
                          annotationMode: S.pdfjs.AnnotationMode.ENABLE }).promise;
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));   // lossless: no blur around letters
      urls.push(URL.createObjectURL(blob));
      c.width = c.height = 0;
      page.cleanup();
    }
  } catch (e) {
    urls.forEach((u) => URL.revokeObjectURL(u));
    busy(false);
    alert('Could not prepare the print copy:\n' + e.message);
    return;
  } finally { if (pdf) closeDoc(pdf); }

  const frame = document.createElement('iframe');
  Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0', visibility: 'hidden' });
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  d.open();
  d.write(`<!DOCTYPE html><html><head><title>${esc(S.fileName || 'pdFU')}</title><style>
    @page { margin: 0; }
    @page tall { size: portrait; margin: 0; }
    @page wide { size: landscape; margin: 0; }
    html, body { margin: 0; padding: 0; }
    .p { overflow: hidden; display: flex; align-items: center; justify-content: center; break-after: page; }
    .p:last-child { break-after: auto; }
    /* each sheet turns to suit its page; vw and vh follow the first sheet, so the short side is the smaller one */
    .tall { page: tall; height: calc(max(100vw, 100vh) - 1px); }
    .wide { page: wide; height: calc(min(100vw, 100vh) - 1px); }
    img { max-width: 100%; max-height: 100%; }
  </style></head><body>${urls.map((u, i) => `<div class="p ${wide[i] ? 'wide' : 'tall'}"><img src="${u}"></div>`).join('')}</body></html>`);
  d.close();
  const cleanup = () => { frame.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); };
  try {
    await Promise.all([...d.images].map((im) => im.decode()));
    busy(false);
    frame.contentWindow.focus();
    frame.contentWindow.print();                // returns when the print dialog closes
  } catch (e) {
    busy(false);
    alert('Could not open the print dialog:\n' + e.message);
  } finally { setTimeout(cleanup, 1000); }
}

/* ============================== pictures become PDFs ============================== */
// A PNG or JPG (a scan, a photo, a screenshot) opens as a PDF: one page per picture, at its real size when
// the picture says how many dots per inch it has, else on a sheet of paper. The picture goes in untouched
// where it can (PNG and JPG), so nothing is lost. Nothing is saved until you save it as a PDF.
const IMG_RE = /\.(png|jpe?g|jfif|gif|webp|bmp)$/i;
const IMG_TYPES = { 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg', '.jfif'], 'image/gif': ['.gif'], 'image/webp': ['.webp'], 'image/bmp': ['.bmp'] };
const OPEN_TYPES = [{ description: 'PDFs and pictures', accept: { 'application/pdf': ['.pdf'], ...IMG_TYPES } }];
const isImageName = (name, type) => IMG_RE.test(name || '') || !!IMG_TYPES[type || ''];
const isPdfName = (name, type) => /\.pdf$/i.test(name || '') || type === 'application/pdf';
const be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
function imageDpi(b) {                          // dots per inch the picture records: PNG pHYs, JPEG JFIF, or null
  if (b[0] === 0x89 && b[1] === 0x50) {
    for (let i = 8; i + 12 <= b.length;) {
      const len = be32(b, i), type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
      if (type === 'pHYs' && b[i + 16] === 1) return [be32(b, i + 8) * 0.0254, be32(b, i + 12) * 0.0254];
      if (type === 'IDAT' || type === 'IEND') break;
      i += 12 + len;
    }
  } else if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 16 < b.length && b[i] === 0xff;) {
      const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe0 && String.fromCharCode(...b.subarray(i + 4, i + 9)) === 'JFIF\0') {
        const u = b[i + 11], x = (b[i + 12] << 8) | b[i + 13], y = (b[i + 14] << 8) | b[i + 15];
        if (u === 1) return [x, y];
        if (u === 2) return [x * 2.54, y * 2.54];
      }
      if (m === 0xda) break;
      i += 2 + len;
    }
  }
  return null;
}
function jpegTurned(b) {                        // a phone photo stored sideways with a note to turn it (EXIF orientation)
  for (let i = 2; i + 4 < b.length && b[i] === 0xff;) {
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 10)) === 'Exif\0\0') {
      const t = i + 10, le = b[t] === 0x49, u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : be32(b, o));
      const ifd = t + u32(t + 4), n = u16(ifd);
      for (let k = 0; k < n; k++) { const e = ifd + 2 + 12 * k; if (u16(e) === 0x0112) return u16(e + 8) > 1; }
      return false;
    }
    if (m === 0xda) break;
    i += 2 + len;
  }
  return false;
}
const paperSize = () => (/^(en-(US|CA|PH)|es-(MX|US)|fr-CA)$/i.test(navigator.language || '') ? [612, 792] : [595.28, 841.89]);
function picturePage(w, h, dpi) {              // [page width, height, x, y, drawn width, height] in points
  if (dpi && dpi[0] >= 100 && dpi[0] <= 1200 && dpi[1] >= 100 && dpi[1] <= 1200) {
    const pw = w / dpi[0] * 72, ph = h / dpi[1] * 72;
    if (Math.min(pw, ph) >= 144 && Math.max(pw, ph) <= 1440) return [pw, ph, 0, 0, pw, ph];   // a scan: its real size
  }
  let [PW, PH] = paperSize();
  if (w > h) [PW, PH] = [PH, PW];
  if (Math.min(w, h) >= 1000 && Math.abs(w / h - PW / PH) < 0.03) return [PW, PH, 0, 0, PW, PH];  // a full-page scan that doesn't say its size
  const s = Math.min((PW - 72) / w, (PH - 72) / h, 0.75);        // else on the paper, half-inch margins, never bigger than on screen
  return [PW, PH, (PW - w * s) / 2, (PH - h * s) / 2, w * s, h * s];
}
async function imagesToPdf(files, title) {
  const P = PDFLib, doc = await P.PDFDocument.create();
  for (const f of files) {
    const b = new Uint8Array(await f.arrayBuffer());
    let bmp;
    try { bmp = await createImageBitmap(new Blob([b])); }
    catch (e) { throw new Error(`${f.name} could not be read as a picture.`); }
    const { width: w, height: h } = bmp, png = b[0] === 0x89 && b[1] === 0x50, jpg = b[0] === 0xff && b[1] === 0xd8;
    let img = null;
    try { if (png) img = await doc.embedPng(b); else if (jpg && !jpegTurned(b)) img = await doc.embedJpg(b); } catch (e) { img = null; }
    if (!img) {                                 // GIF, WebP, BMP, a photo to turn upright, or a file pdf-lib can't take as it is
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const asJpg = jpg || /webp/i.test(f.type || f.name);
      const out = await new Promise((ok) => c.toBlob(ok, asJpg ? 'image/jpeg' : 'image/png', 0.92));
      const ob = new Uint8Array(await out.arrayBuffer());
      img = asJpg ? await doc.embedJpg(ob) : await doc.embedPng(ob);
      c.width = c.height = 0;
    }
    bmp.close();
    const [pw, ph, x, y, dw, dh] = picturePage(w, h, jpg && jpegTurned(b) ? null : imageDpi(b));
    doc.addPage([pw, ph]).drawImage(img, { x, y, width: dw, height: dh });
  }
  doc.setTitle(title); doc.setProducer('pdFU'); doc.setCreator('pdFU');
  return doc.save({ useObjectStreams: false });
}
// File ▾ → New blank PDF: one empty page, to paste pictures on and arrange. Named and saved when you say so
const PAPERS = [['Letter', 612, 792, '8.5 × 11 in'], ['Legal', 612, 1008, '8.5 × 14 in'], ['Tabloid', 792, 1224, '11 × 17 in'], ['A4', 595.28, 841.89, '210 × 297 mm'], ['A3', 841.89, 1190.55, '297 × 420 mm']];
const PAPER_KEY = 'quickpdf.blankPaper.v1';     // { name, land, w, h (custom, in points), unit }: what was picked last
const paperUnit = () => loadJson(PAPER_KEY, {}).unit || (paperSize()[0] === 612 ? 'in' : 'mm');
const inUnit = (pt, u) => +(u === 'mm' ? pt * 25.4 / 72 : pt / 72).toFixed(u === 'mm' ? 0 : 2);
const sizeIn = (w, h, u = paperUnit()) => `${inUnit(w, u)} × ${inUnit(h, u)} ${u}`;
const paperName = (w, h) => PAPERS.find(([, a, b]) => Math.abs(Math.min(w, h) - a) < 2 && Math.abs(Math.max(w, h) - b) < 2)?.[0] || sizeIn(w, h);
// width × height typed by hand: get() → [w, h] in points, or null when it isn't a size a PDF page can have
function customSize(host, start, changed) {
  let unit = paperUnit();
  host.innerHTML = `<input type="text" inputmode="decimal" maxlength="6" aria-label="Width"> × <input type="text" inputmode="decimal" maxlength="6" aria-label="Height"> <select aria-label="Unit"><option value="in">inches</option><option value="mm">mm</option></select>`;
  const [a, b] = host.querySelectorAll('input'), u = host.querySelector('select');
  const pts = (el) => { const v = parseFloat(el.value.replace(',', '.')) * (unit === 'mm' ? 72 / 25.4 : 72); return v >= 36 && v <= 14400 ? v : 0; };
  const put = (p) => { a.value = inUnit(p[0], unit); b.value = inUnit(p[1], unit); };
  u.value = unit; put(start); a.oninput = b.oninput = changed;
  u.onchange = () => { const p = [pts(a) || 612, pts(b) || 792]; unit = u.value; put(p); saveJson(PAPER_KEY, { ...loadJson(PAPER_KEY, {}), unit }); changed(); };
  return () => { const w = pts(a), h = pts(b); return w && h ? [w, h] : null; };
}
let blankSize = () => null;
function openBlank() {
  const d = $('#dlg-blank'), was = loadJson(PAPER_KEY, {}), home = paperSize()[0] === 612 ? 'Letter' : 'A4';
  const pick = was.name === 'Custom' || PAPERS.some(([n]) => n === was.name) ? was.name : home;
  $('#bl-sizes').innerHTML = [...PAPERS, ['Custom', 0, 0, 'your own']].map(([n, w, h, t]) => `<label><input type="radio" name="bl-size" value="${n}"${n === pick ? ' checked' : ''}><span class="bl-card"><span class="bl-pv">${w ? `<i data-w="${w}" data-h="${h}"></i>` : '<i class="own"></i>'}</span><b>${n}</b><small>${t}</small></span></label>`).join('');
  $(was.land ? '#bl-land' : '#bl-port').checked = true;
  const own = customSize($('#bl-own'), [was.w || 612, was.h || 792], () => show());
  const name = () => d.querySelector('[name=bl-size]:checked').value, land = () => $('#bl-land').checked;
  blankSize = () => {
    if (name() === 'Custom') return own();
    const [, w, h] = PAPERS.find(([n]) => n === name()); return land() ? [h, w] : [w, h];
  };
  const show = () => {
    const c = name() === 'Custom';
    $('#bl-own').hidden = !c; $('#bl-dir').hidden = c;
    for (const i of d.querySelectorAll('.bl-pv i[data-w]')) { const p = [i.dataset.w / 72 * 4.3, i.dataset.h / 72 * 4.3]; if (land()) p.reverse(); i.style.width = p[0] + 'px'; i.style.height = p[1] + 'px'; }
    $('#bl-ok').disabled = !blankSize();
  };
  $('#bl-form').onchange = show; show();
  $('#bl-form').onsubmit = (e) => {
    e.preventDefault();
    const size = blankSize(); if (!size) return;
    const own2 = own() || [was.w || 612, was.h || 792];
    saveJson(PAPER_KEY, { ...loadJson(PAPER_KEY, {}), name: name(), land: land(), w: own2[0], h: own2[1] });
    d.close(); newBlank(size);
  };
  d.showModal(); d.querySelector('[name=bl-size]:checked').focus();
}
$('#bl-cancel').onclick = () => $('#dlg-blank').close();
async function newBlank(size) {
  await libsReady;
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage(size); doc.setProducer('pdFU'); doc.setCreator('pdFU');
  let name = 'New document.pdf';
  for (let n = 2; S.list.some((e) => e.name === name); n++) name = `New document ${n}.pdf`;
  await addEntries([{ file: new File([await doc.save({ useObjectStreams: false })], name, { type: 'application/pdf' }), name, blank: true }], true);
  if (S.fileName === name) status('A blank page: Ctrl+V pastes a picture you copied (or several). Drag to arrange them. Pages adds more pages.', 15000);
}
$('#b-blank').onclick = openBlank;
const picName = (name) => name.replace(IMG_RE, '') + '.pdf';
// files about to be opened: pictures are turned into PDFs first (several at once: one PDF, or one each)
async function picturesToPdfs(entries) {
  const pics = entries.filter((e) => isImageName(e.name, e.file?.type));
  if (!pics.length) return entries;
  await libsReady;                               // makes the PDFs with pdf-lib
  let together = false;
  if (pics.length > 1) {
    const d = $('#dlg-pics');
    $('#pics-one').textContent = `One PDF with ${pics.length} pages`;
    $('#pics-text').textContent = `You opened ${pics.length} pictures. Put them together as pages of one PDF (in name order), or make a separate PDF for each?`;
    const pick = await new Promise((res) => {
      $('#pics-one').onclick = () => { d.close(); res('one'); };
      $('#pics-each').onclick = () => { d.close(); res('each'); };
      d.onclose = () => { if (!d.open) res(null); };
      d.showModal();
    });
    if (!pick) return entries.filter((e) => !pics.includes(e));
    together = pick === 'one';
  }
  busy(true, 'Making the PDF…');
  try {
    const files = [];
    for (const e of pics) files.push(e.handle ? await e.handle.getFile() : e.file);
    const make = async (fs, name) => ({ file: new File([await imagesToPdf(fs, name.replace(/\.pdf$/i, ''))], name, { type: 'application/pdf' }), name, pictures: fs.length });
    const made = [];
    if (together) {
      const order = files.map((f, i) => [f, i]).sort((a, b) => a[0].name.localeCompare(b[0].name, undefined, { numeric: true, sensitivity: 'base' }));
      made.push(await make(order.map(([f]) => f), picName(order[0][0].name)));
    } else for (const f of files) made.push(await make([f], picName(f.name)));
    const out = [];                                 // in the order they came, the combined PDF where the first picture was
    let first = true;
    for (const e of entries) {
      if (!pics.includes(e)) out.push(e);
      else if (!together) out.push(made.shift());
      else if (first) { out.push(made[0]); first = false; }
    }
    return out;
  } catch (e) {
    alert('Could not make a PDF from the picture:\n' + e.message);
    return entries.filter((x) => !pics.includes(x));
  } finally { busy(false); }
}

// Ctrl+V with a picture copied (a screenshot, a picture from a web page or a document, a file copied in
// Explorer): onto the page as a picture you can move and resize; with no PDF open, as a new PDF;
// in Pages, as a new page. Copied PDF files open next to the others.
document.addEventListener('paste', (e) => {
  if (document.querySelector('dialog[open]') || S.editor) return;      // the signature and header dialogs take their own
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"], .qp-field')) return;
  const files = [...(e.clipboardData?.files || [])];
  const pics = files.filter((f) => isImageName(f.name, f.type)), pdfs = files.filter((f) => isPdfName(f.name, f.type));
  if (!pics.length && !pdfs.length) return;
  e.preventDefault();
  const named = (f) => (/^image\.\w+$/i.test(f.name) ? new File([f], 'Pasted picture.' + (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg'), { type: f.type }) : f);
  if (FORM.on) { status('Finish preparing the form first (Done or Cancel at the top right), then paste.', 5000); return; }
  if (ORG.on) { orgInsertFiles([...pdfs, ...pics.map(named)]); return; }
  if (!S.pdf || !pics.length) { addEntries([...pdfs, ...pics.map(named)].map((f) => ({ file: f, name: f.name }))); return; }
  if (pdfs.length) addEntries(pdfs.map((f) => ({ file: f, name: f.name })));
  (async () => {                                 // several at once (copied in Explorer): each a little lower, all picked
    const ids = [];
    if (pics.length > 1) snapshot();
    for (const f of pics) { const id = await pastePicture(f, ids.length, pics.length); if (id) ids.push(id); }
    if (ids.length > 1) { S.selected = new Set(ids); changed(); status(`${ids.length} pictures pasted, all picked: click an empty spot, then drag them one by one.`, 8000); }
  })();
});
async function pastePicture(file, nth = 0, of = 1) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { alert('That picture could not be read.'); return; }
  const { width: w, height: h } = bmp, s0 = Math.min(1, 3000 / Math.max(w, h));     // very big pictures are scaled down a little
  const c = document.createElement('canvas');
  c.width = Math.round(w * s0); c.height = Math.round(h * s0);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const key = 'pic' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  S.images[key] = c.toDataURL('image/png');
  c.width = c.height = 0;
  const pi = currentPage(), pg = S.pages[pi];
  let pw = w * 0.75, ph = h * 0.75;                     // the size it has on screen, but at most 60% of the page
  const fit = Math.min(1, pg.w * 0.6 / pw, pg.h * 0.6 / ph); pw *= fit; ph *= fit;
  const step = nth * 24;
  const r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), sc = r.width / pg.w;
  const cx = ((Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2 - r.left) / sc;     // the middle of what you can see of the page
  const cy = ((Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2 - r.top) / sc;
  if (of === 1) snapshot();
  const it = { id: S.nextId++, page: pi, kind: 'signature', pic: true, img: key, x: clamp(cx - pw / 2 + step, 0, Math.max(0, pg.w - pw)), y: clamp(cy - ph / 2 + step, 0, Math.max(0, pg.h - ph)),
               w: pw, h: ph, color: S.colors.signature, width: Math.max(1, pw / 110) };
  S.items.push(it);
  setTool('select');
  S.selected = new Set([it.id]);
  changed();
  status('Picture pasted. Drag it to move it, drag a corner to resize it, Del removes it.', 6000);
  return it.id;
}

/* ============================== opening UI ============================== */
async function pickPdfs() {                   // the Open window, starting in the folder of the file showing
  const o = { id: 'quickpdf-open', multiple: true, types: OPEN_TYPES };
  if (S.fileHandle) try { return await window.showOpenFilePicker({ ...o, startIn: S.fileHandle }); } catch (e) { if (e.name === 'AbortError') throw e; }
  return window.showOpenFilePicker(o);
}
async function openDialog() {                 // Open, Ctrl+O and the + after the tabs: next to the files already open
  if (window.showOpenFilePicker) {
    try {
      const hs = await pickPdfs();
      return await addEntries(hs.map((h) => ({ handle: h, name: h.name })));
    } catch (e) { if (e.name === 'AbortError') return; console.error(e); }
  }
  $('#file-input').click();
}
$('#file-input').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) addEntries(fs.map((f) => ({ file: f, name: f.name }))); };
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files') && !document.querySelector('dialog[open]')) { dragDepth++; document.body.classList.add('dragover'); e.preventDefault(); } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragover'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragover');
  if (document.querySelector('dialog[open]')) return;
  const items = [...(e.dataTransfer?.items || [])].filter((i) => i.kind === 'file');
  if (!items.length) return;
  const st = items.length === 1 && items[0].getAsFile(); if (st && isStampName(st.name)) { addSharedStamp(st); return; }
  if (ORG.on) { orgInsertFiles(items.map((i) => i.getAsFile()).filter(Boolean), orgGapAt(e.clientX, e.clientY)[0]); return; }
  // read every handle before awaiting anything: the drop data is gone after the first await
  const pending = items.map((item) => [item.getAsFileSystemHandle ? item.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null), item.getAsFile()]);
  const entries = [];
  for (const [hp, f] of pending) {
    const handle = await hp;
    const file = handle && handle.kind === 'file' ? null : f;
    const name = handle?.name || f?.name || '';
    if (!isPdfName(name, f?.type) && !isImageName(name, f?.type)) continue;
    entries.push(handle && handle.kind === 'file' ? { handle, name } : { file, name });
  }
  if (!entries.length) { alert('Please drop a PDF or a picture (PNG, JPG).'); return; }
  while (isBusy()) await new Promise((r) => setTimeout(r, 200));       // dropped during a save: after it
  addEntries(entries);
});
window.addEventListener('beforeunload', (e) => { if (anyUnsaved() && !S.restarting) { e.preventDefault(); e.returnValue = ''; leaveAsked = Date.now(); } });

/* ============================== keyboard ============================== */
// Some browser extensions (picture zoomers, for one) take plain keys such as S and Esc for themselves while the mouse is
// over a picture, and a PDF page is one to them. A plain key pressed on the page itself that never got to mainKey
// is acted on anyway: seen at its start (KEYS.down) but stopped on the way, or only seen when let go.
// Never while typing, in a menu or in a window: there pdFU itself may have used the key up.
const KEYS = { got: new WeakSet(), down: new Set(), since: 0 };
const plainKey = (e) => e.isTrusted && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && (/^[a-z0-9?]$/i.test(e.key) || e.key === 'Escape');
const onPage = () => { const a = document.activeElement; return S.pdf && (!a || a === document.body || a === viewer) && !S.editor && !NOTE && !selOpen && !openMenu() && !$('#ctx-menu').classList.contains('open') && !document.querySelector('dialog[open]'); };
window.addEventListener('keydown', (e) => {
  KEYS.down.add(e.code);
  if (plainKey(e) && onPage()) setTimeout(() => { if (!KEYS.got.has(e) && onPage()) mainKey(e); }, 0);
}, true);
window.addEventListener('keyup', (e) => {
  if (KEYS.down.delete(e.code) || !plainKey(e) || !onPage() || performance.now() - KEYS.since < 600) return;      // (just back from another window: its key, not ours)
  mainKey(e);
}, true);
window.addEventListener('focus', () => { KEYS.since = performance.now(); KEYS.down.clear(); });
window.addEventListener('blur', () => { KEYS.since = Infinity; });
window.addEventListener('keydown', mainKey);
function mainKey(e) {
  KEYS.got.add(e);           // (each by itself: the next key can come before the look back at this one)
  if (CMP.on) { if (!document.querySelector('dialog[open]')) compareKey(e); return; }
  if (ORG.on) { organizerKey(e); return; }
  if (e.key === 'F3' && S.pdf && !document.querySelector('dialog[open]')) { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); return; }
  const tag = e.target.tagName;
  const typing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || e.target.closest?.('.qp-field') || document.querySelector('dialog[open]');
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (FORM.on && !document.querySelector('dialog[open]') && formKey(e, typing)) return;
  if (mod && !document.querySelector('dialog[open]')) {
    if (k === 'f' || k === 'g') { e.preventDefault(); k === 'f' ? openFind() : findStep(e.shiftKey ? -1 : 1); return; }
    if (k === 's') { e.preventDefault(); e.altKey ? saveAll() : e.shiftKey ? saveAs() : save(); return; }
    if (k === 'o') { e.preventDefault(); openDialog(); return; }
    if (!typing && S.pdf && fmtKey(e)) return;
    if (k === 'b' && !typing && !S.editor && S.pdf) { e.preventDefault(); addBookmark(); return; }
    if (k === 'p') { e.preventDefault(); printDoc(); return; }
    if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const by = e.key === 'PageDown' ? 1 : -1; e.shiftKey ? moveTab(S.listIdx, S.listIdx + by) : nextFile(by); return; }
    if (k === '=' || k === '+') { e.preventDefault(); zoomStep(1); return; }
    if (k === '-') { e.preventDefault(); zoomStep(-1); return; }
    if (k === '0') { e.preventDefault(); setZoom(1); return; }
    if (k === '1') { e.preventDefault(); fitWidth(); return; }
    if (k === '2') { e.preventDefault(); fitPage(); return; }
    if (typing) return;
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); return; }
    if (k === 'd') { e.preventDefault(); duplicateSelected(); return; }
    if (k === 'a') { e.preventDefault(); setTool('select'); S.selected = new Set(S.items.map((i) => i.id)); renderAllAnnots(); return; }
    return;
  }
  // a number box, colour or tick box keeps the keyboard after it is used, but has no use for letters: they stay shortcuts
  const noLetters = tag === 'INPUT' && ['number', 'color', 'checkbox', 'radio', 'range'].includes(e.target.type) && !S.editor && !e.altKey && !document.querySelector('dialog[open]') && /^[a-z?]$/.test(k);
  if (noLetters) viewer.focus({ preventScroll: true });
  else if (typing || e.altKey) return;
  if (e.key === 'Escape' && LOUPE.on && !S.drag) { setLoupe(false); return; }
  if (S.pdf && k === soloKey('loupe').toLowerCase()) { e.preventDefault(); setLoupe(!LOUPE.on); return; }
  if (LOUPE.on && ['+', '=', '-', '_'].includes(e.key)) { e.preventDefault(); loupePower(e.key === '+' || e.key === '=' ? 0.5 : -0.5); return; }
  if (e.key === 'Escape') {
    if (S.drag && S.drag.type === 'draw') { S.items.pop(); S.drag = null; renderAllAnnots(); return; }
    if (S.tool !== 'select') setTool('select'); else { S.selected.clear(); renderAllAnnots(); }
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return; }
  if (e.key === ' ') { if (soloKey('fav')) { e.preventDefault(); useFavourite(); } return; }
  if ((e.key === '[' || e.key === ']') && S.selected.size) {          // turn: 1° (Shift 5°)
    const sel = S.items.filter((i) => S.selected.has(i.id) && ROT_KINDS.has(i.kind));
    if (sel.length) {
      e.preventDefault(); snapshot();
      const d = (e.key === '[' ? -1 : 1) * (e.shiftKey ? 5 : 1);
      sel.forEach((i) => { i.rot = +((((i.rot || 0) + d + 540) % 360) - 180).toFixed(1); });
      changed();
    }
    return;
  }
  if (e.key.startsWith('Arrow') && S.selected.size) {
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    snapshot();
    for (const it of S.items) if (S.selected.has(it.id)) moveItem(it, { ...it }, dx, dy);
    changed();
    return;
  }
  if (e.key === 'PageDown') { e.preventDefault(); goToPage(currentPage() + 1); return; }
  if (e.key === 'PageUp') { e.preventDefault(); goToPage(currentPage() - 1); return; }
  if (e.key === '?') { $('#help').showModal(); return; }
  const solo = SOLO.find((o) => soloKey(o.id).toLowerCase() === k);
  if (solo && S.pdf) { e.preventDefault(); closeShapesMenu(); if (solo.id === 'signature') useLastSig(); else setTool(solo.id); }
}

/* ============================== Shapes drop-down ============================== */
const ico = (body) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const SHAPE_ICONS = {
  rect: ico('<rect x="4" y="6" width="16" height="12" rx="1"/>'),
  rrect: ico('<rect x="4" y="6" width="16" height="12" rx="4"/>'),
  cloud: ico('<path d="M7 18a3 3 0 0 1-1.5-5.6A3 3 0 0 1 9 8a3.5 3.5 0 0 1 6.2-.4A3 3 0 0 1 19 11a3 3 0 0 1-.5 6 3 3 0 0 1-4 1.3 3 3 0 0 1-4 .1A3 3 0 0 1 7 18z"/>'),
  hlpen: ico('<path d="M3 17c3-6 6-9 8-8s-2 7 1 7 4-6 8-7" stroke-width="5" stroke-opacity=".55"/>'),
  ellipse: ico('<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>'),
  line: ico('<line x1="5" y1="19" x2="19" y2="5"/>'),
  arrow: ico('<line x1="5" y1="19" x2="18" y2="6"/><polyline points="10,6 18,6 18,14"/>'),
  underline: ico('<path d="M8 5v6a4 4 0 0 0 8 0V5"/><line x1="5" y1="20" x2="19" y2="20"/>'),
  strike: ico('<path d="M16 7.5c-.8-1.6-2.4-2.5-4.3-2.5-2.4 0-4.2 1.4-4.2 3.3 0 1.1.6 2 1.8 2.6M8 16.5c.8 1.6 2.5 2.5 4.4 2.5 2.5 0 4.3-1.4 4.3-3.4 0-.9-.3-1.6-1-2.1"/><line x1="4" y1="12" x2="20" y2="12"/>'),
  bubble: ico('<path d="M5 5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-9l-4 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>'),
  pen: ico('<path d="M3 17c3-6 5-9 7-8s-1 6 1 7 4-6 6-6 1 5 4 5"/>'),
  check: ico('<polyline points="4,12.5 9.5,18 20,6"/>'),
  stamp: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="1.5" y="6" width="21" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><text x="12" y="14.6" text-anchor="middle" font-size="7.2" font-weight="bold" font-family="Arial" fill="currentColor">COPY</text></svg>',
  cross: ico('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>'),
  marker: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="currentColor"/><text x="12" y="16.3" text-anchor="middle" font-size="12" font-weight="bold" font-family="Arial" fill="#23272e">1</text></svg>',
};
const ico16 = (body) => ico(body).replace('width="20" height="20"', 'width="16" height="16"');
const TOOL_ICONS = {
  note: ico16('<path d="M4 4h16v11h-8l-5 4.5V15H4z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="11.5" x2="13.5" y2="11.5"/>'),
  select: ico16('<path d="M5 3l14 8-6 1.6L10 19z"/>'),
  hand: ico16('<path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.8-2.4L3.5 14a1.6 1.6 0 0 1 2.5-2l2 2"/>'),
  text: ico16('<polyline points="5,7 5,4 19,4 19,7"/><line x1="12" y1="4" x2="12" y2="20"/><line x1="9" y1="20" x2="15" y2="20"/>'),
  edittext: ico16('<polyline points="3,7 3,4 13,4 13,7"/><line x1="8" y1="4" x2="8" y2="17"/><path d="M14.5 20.5l1-3.5 5-5 2.5 2.5-5 5z"/>'),
  highlight: ico16('<path d="M14 4l6 6-8 8H6v-6z"/><line x1="3" y1="21" x2="21" y2="21"/>'),
  signature: ico16('<path d="M3 17c2.5-5 4.5-9 6-9 2 0-1 9 1 9s2.5-5 4-5 0 4 2 4 3-2 5-2"/><line x1="3" y1="21" x2="21" y2="21"/>'),
  whiteout: ico16('<rect x="4" y="6" width="16" height="12" rx="1.5"/><path d="M8 10h8M8 14h5" stroke-dasharray="2 2"/>'),
  redact: '<svg viewBox="0 0 24 24" width="16" height="16"><rect x="3" y="7" width="18" height="10" rx="1.5" fill="currentColor"/></svg>',
  highlightsel: '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="8" width="18" height="8" rx="1" fill="currentColor" fill-opacity=".45" stroke="none"/><path d="M5 12h14"/><path d="M3 4h18M3 20h18" stroke-width="1.5"/></svg>',
  whiteoutsel: ico16('<path d="M3 5h18M3 19h18"/><rect x="5" y="9" width="14" height="6" rx="1"/><path d="M12 8v8" stroke-width="1.5"/>'),
  redactsel: '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 5h18M3 19h18"/><rect x="4" y="9" width="16" height="6" rx="1" fill="currentColor" stroke="none"/></svg>',
  stamp: ico16('<path d="M9 3h6v5l3 3H6l3-3z"/><rect x="4" y="13" width="16" height="4" rx="1"/><line x1="5" y1="21" x2="19" y2="21"/>'),
};
S.lastShape = 'rect';
function updateShapesButton(active) {
  const b = $('#b-shapes');
  if (!b) return;
  b.classList.toggle('on', active);
  b.querySelector('.ico').innerHTML = SHAPE_ICONS[S.lastShape].replace('width="20" height="20"', 'width="16" height="16"');
  b.title = active ? `Shapes: ${SHAPES.find((s) => s[0] === S.lastShape)[1]} (click for more shapes)` : 'Shapes: box, circle, line, arrow, check mark, cross, speech bubble, revision cloud, numbered marker';
  document.querySelectorAll('#shapes-menu [data-shape]').forEach((m) => m.classList.toggle('on', m.dataset.shape === S.tool));
}
function toggleShapesMenu() {
  const m = $('#shapes-menu');
  if (m.classList.contains('open')) { closeShapesMenu(); return; }
  const r = $('#b-shapes').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 420)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open');
  $('#b-shapes').classList.add('menu-open');
}
// Highlight ▾: clicking the button starts the last-used kind and opens a small menu of the kinds
const DROPS = { hl: { list: HLS, last: 'highlight' } };
function updateDropButton(k) {
  const D = DROPS[k], b = $('#b-' + k);
  if (!b) return;
  const active = D.list.some((h) => h[0] === S.tool);
  if (active) D.last = S.tool;
  b.classList.toggle('on', active);
  b.querySelector('.ico').innerHTML = TOOL_ICONS[D.last] || SHAPE_ICONS[D.last].replace('width="20" height="20"', 'width="16" height="16"');
  document.querySelectorAll(`#${k}-menu [data-t]`).forEach((m) => m.classList.toggle('on', m.dataset.t === S.tool));
}
const updateHlButton = () => updateDropButton('hl');
function closeDropMenu(k) { $(`#${k}-menu`).classList.remove('open'); $('#b-' + k)?.classList.remove('menu-open'); }
const closeHlMenu = () => closeDropMenu('hl');
function toggleDropMenu(k) {
  const m = $(`#${k}-menu`), D = DROPS[k];
  if (m.classList.contains('open')) { closeDropMenu(k); return; }
  closeHlMenu();
  if (S.pdf && !D.list.some((h) => h[0] === S.tool)) setTool(D.last);
  const r = $('#b-' + k).getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 300)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open'); $('#b-' + k).classList.add('menu-open');
}
document.addEventListener('pointerdown', (e) => { for (const k in DROPS) if (!e.target.closest(`#${k}-menu, #b-${k}`)) closeDropMenu(k); }, true);
window.addEventListener('blur', closeHlMenu);
S.lastHide = 'whiteout';
function updateHideButton() {
  const b = $('#b-hide');
  if (!b) return;
  const active = HIDES.some((h) => h[0] === S.tool);
  if (active) S.lastHide = S.tool;
  b.classList.toggle('on', active);
  b.querySelector('.ico').innerHTML = TOOL_ICONS[S.lastHide];
  document.querySelectorAll('#hide-menu [data-hide]').forEach((m) => m.classList.toggle('on', m.dataset.hide === S.tool));
}
function toggleHideMenu() {
  const m = $('#hide-menu');
  if (m.classList.contains('open')) { closeHideMenu(); return; }
  const r = $('#b-hide').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 300)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open'); $('#b-hide').classList.add('menu-open');
}
function closeHideMenu() { $('#hide-menu').classList.remove('open'); $('#b-hide')?.classList.remove('menu-open'); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#hide-menu, #b-hide')) closeHideMenu(); }, true);
window.addEventListener('blur', closeHideMenu);
function closeShapesMenu() { $('#shapes-menu').classList.remove('open'); $('#b-shapes')?.classList.remove('menu-open'); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#shapes-menu, #b-shapes')) closeShapesMenu(); }, true);
window.addEventListener('blur', closeShapesMenu);

/* ============================== Pages: sort, add and remove pages ============================== */
// A grid of every page. Nothing changes in the document until Done: then the clean copy of the PDF
// (S.baseBytes) is rebuilt in the new order and the annotations move with their pages.
// Entries: { id, src: 'doc' | 'ext' | 'blank', i (page in its file), ext (key of an inserted PDF), w, h }
const ORG = { on: false, list: [], start: '', sel: new Set(), anchor: null, undo: [], redo: [], ext: new Map(), size: 220, drag: null, thumbs: new Map(), queue: [], busy: false, obs: null };
const ORG_SIZE_KEY = 'quickpdf.orgSize.v2';   // v2: the range grew to 140–520, so an old saved size starts fresh
let orgUid = 1;
const orgSig = (l) => JSON.stringify(l.map((e) => [e.src, e.i, e.ext, e.w, e.h, e.rot || 0, e.fit || 0]));
const orgEl = () => $('#organizer');
function openOrganizer() {
  if (FORM.on) return;
  if (!S.pdf) { status('Open a PDF first.', 3000); return; }
  if (S.editor) commitEditor();
  closeCtx?.();
  ORG.list = S.pages.map((pg) => ({ id: orgUid++, src: 'doc', i: pg.index, w: pg.w, h: pg.h }));
  ORG.start = orgSig(ORG.list);
  Object.assign(ORG, { on: true, sel: new Set(), anchor: null, undo: [], redo: [], ext: new Map(), drag: null });
  ORG.thumbs.clear();
  ORG.size = clamp(+localStorage.getItem(ORG_SIZE_KEY) || 220, 140, 520);
  $('#org-size').value = ORG.size;
  orgEl().classList.add('on');
  document.body.classList.add('organizing');
  const cur = currentPage();
  renderOrg();
  const card = $('#org-grid').children[cur];
  if (card) { ORG.sel = new Set([ORG.list[cur].id]); ORG.anchor = ORG.list[cur].id; markOrgSel(); card.scrollIntoView({ block: 'center' }); }
  status('Drag pages to put them in order. Click to select (Ctrl or Shift for several), Del removes, Done applies.', 8000);
}
function closeOrganizer() {
  closeOrgIns(); closeCrop();
  ORG.on = false; ORG.drag = null;
  ORG.obs?.disconnect(); ORG.queue = [];
  orgEl().classList.remove('on');
  document.body.classList.remove('organizing');
  for (const x of ORG.ext.values()) closeDoc(x.pdf);
  ORG.ext.clear(); ORG.thumbs.clear();
  $('#org-grid').innerHTML = '';
  viewer.focus({ preventScroll: true });
}
async function cancelOrganizer() {
  if (orgSig(ORG.list) !== ORG.start && !(await ask('Leave without changing the pages?\n\nThe changes you made here are dropped.', { ok: 'Leave', cancel: 'Keep editing' }))) return;
  closeOrganizer();
  status('Pages not changed.', 3000);
}
function orgSnap() { ORG.undo.push(ORG.list.map((e) => ({ ...e }))); ORG.redo = []; if (ORG.undo.length > 100) ORG.undo.shift(); }
function orgUndo(redo = false) {
  const from = redo ? ORG.redo : ORG.undo, to = redo ? ORG.undo : ORG.redo;
  if (!from.length) return;
  to.push(ORG.list); ORG.list = from.pop();
  ORG.sel = new Set([...ORG.sel].filter((id) => ORG.list.some((e) => e.id === id)));
  renderOrg();
}
const orgKey = (e) => (e.src === 'doc' ? 'd' + e.i : e.src === 'ext' ? `x${e.ext}:${e.i}` : `b${e.w}x${e.h}`) + 'r' + (e.rot || 0) + (e.fit ? JSON.stringify(e.fit) : '');
// old page point -> the page turned q quarter turns clockwise (W × H before turning), as an SVG matrix
const turnNums = (q, W, H) => [[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, H, 0], [-1, 0, 0, -1, W, H], [0, -1, 1, 0, 0, W]][q];
const turnMatrix = (q, W, H) => `matrix(${turnNums(q, W, H).join(' ')})`;
function orgRotate(dir) {
  if (!ORG.sel.size) { status('Click a page first (Ctrl+A selects them all), then turn it.', 4000); return; }
  orgSnap();
  for (const e of ORG.list) if (ORG.sel.has(e.id)) { e.rot = ((e.rot || 0) + dir + 4) % 4; [e.w, e.h] = [e.h, e.w]; }
  renderOrg();
}
function orgTitle(e) {
  if (e.src === 'doc') return `Page ${e.i + 1} of this file`;
  if (e.src === 'ext') return `Page ${e.i + 1} of ${ORG.ext.get(e.ext)?.name || 'another file'}`;
  return 'Blank page';
}
function renderOrg() {
  const grid = $('#org-grid'), z = ORG.size;
  ORG.obs?.disconnect();
  grid.style.setProperty('--org-w', z + 'px');
  grid.innerHTML = ORG.list.map((e, n) => {
    const h = Math.round(z * Math.min(e.h / e.w, 1.6));
    const tag = e.src === 'ext' ? `<span class="org-tag" title="${esc(orgTitle(e))}">+ ${esc(ORG.ext.get(e.ext)?.name.replace(/\.pdf$/i, '') || 'added')}</span>`
              : e.src === 'blank' ? '<span class="org-tag">Blank</span>' : '';
    const ins = (at, end = '') => `<button class="org-ins${end}" data-ins="${at}" style="top:${6 + h / 2 - 12}px" title="Add pages here, ${at === 0 ? 'before page 1' : at === ORG.list.length ? 'after the last page' : `between pages ${at} and ${at + 1}`}"><svg viewBox="0 0 12 12" width="12" height="12"><path d="M6 1.5v9M1.5 6h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`;
    return `<div class="org-card${ORG.sel.has(e.id) ? ' sel' : ''}" data-id="${e.id}" title="${esc(orgTitle(e))}">` + ins(n) + (n === ORG.list.length - 1 ? ins(n + 1, ' end') : '') +
      `<div class="org-pv" style="width:${z}px;height:${h}px">${tag}</div>` +
      `<div class="org-foot"><button class="org-b" data-a="rl" title="Turn left ([)">↺</button><span class="org-n">${n + 1}</span>` +
      `<button class="org-b" data-a="rr" title="Turn right (])">↻</button><button class="org-b" data-a="dup" title="Duplicate this page (Ctrl+D)">⧉</button><button class="org-b del" data-a="del" title="Remove this page (Del)">${eico('bin')}</button></div></div>`;
  }).join('');
  ORG.obs = new IntersectionObserver((ents) => {
    for (const en of ents) if (en.isIntersecting) { ORG.queue.push(en.target); ORG.obs.unobserve(en.target); }
    pumpOrg();
  }, { root: $('#org-scroll'), rootMargin: '300px 0px' });
  for (const c of grid.children) ORG.obs.observe(c);
  updateOrgBar();
}
function markOrgSel() {
  for (const c of $('#org-grid').children) c.classList.toggle('sel', ORG.sel.has(+c.dataset.id));
  updateOrgBar();
}
function updateOrgBar() {
  const n = ORG.list.length, s = ORG.sel.size;
  $('#org-count').textContent = `${n} page${n === 1 ? '' : 's'}` + (s ? ` · ${s} selected` : '');
  $('#org-del').disabled = $('#org-dup').disabled = $('#org-rl').disabled = $('#org-rr').disabled = $('#org-extract').disabled = !s;
  $('#org-undo').disabled = !ORG.undo.length; $('#org-redo').disabled = !ORG.redo.length;
}
// the selected pages as a new PDF of their own (with markups and form answers); this file is left as it is
const pageRanges = (nums) => nums.reduce((out, n) => { const l = out.at(-1); if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); return out; }, [])
  .map(([a, b]) => (a === b ? '' + a : `${a}-${b}`)).join(', ');
async function orgSaveSelected() {
  const nums = [], picked = [];
  ORG.list.forEach((e, n) => { if (ORG.sel.has(e.id)) { nums.push(n + 1); picked.push(e); } });
  if (!picked.length) { status('Select the pages first: click one, Ctrl+click or Shift+click for several.', 5000); return; }
  if (!(await lockAllows('save'))) return;
  const P = PDFLib, base = (S.fileName || 'document.pdf').replace(/\.pdf$/i, '');
  const name = `${base} (page${nums.length === 1 ? '' : 's'} ${pageRanges(nums).replace(/, /g, ',')}).pdf`;
  let bytes;
  busy(true, 'Making the new PDF…');
  try {
    const full = await P.PDFDocument.load(await buildPdf(), { updateMetadata: false }), out = await P.PDFDocument.create({ updateMetadata: false }), docs = new Map([['doc', full]]);
    for (const e of picked) if (e.src === 'ext' && !docs.has('x' + e.ext)) {
      const x = ORG.ext.get(e.ext);
      docs.set('x' + e.ext, await P.PDFDocument.load(x.items.length ? await buildPdf({ of: { ...S, baseBytes: x.bytes, items: x.items, pages: x.pages, hf: null, wm: null, bmTouched: false } }) : x.bytes, { updateMetadata: false }));
    }
    await layPages(out, docs, picked);
    try { const t = full.getTitle(); if (t) out.setTitle(t); } catch (e) { /* ignore */ }
    bytes = await protect(await out.save({ useObjectStreams: false }));       // from a protected file: the same password and limits
  } catch (e) { console.error(e); busy(false); alert('Could not make the new PDF: ' + (e.message || e)); return; }
  busy(false);
  const where = await saveBlob(new Blob([bytes], { type: 'application/pdf' }), name, 'PDF', 'application/pdf', '.pdf');
  if (!where) return;
  status(`Saved page${nums.length === 1 ? '' : 's'} ${pageRanges(nums)} as ${where}${S.lock?.user ? ', with the same password' : ''}. This file is unchanged.`, 8000);
  toast('✓ Saved', where + (S.lock?.user ? '  ·  same password as this file' : ''));
}
// an entry's page as it will be (turned, resized, cropped), wpx pixels wide → canvas, or null; and its markups, to lay over it
async function orgPicture(e, wpx) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const white = () => { c.width = wpx; c.height = Math.max(1, Math.round(wpx * e.h / e.w)); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); };
  if (e.src === 'blank') { white(); return c; }
  const proxy = e.src === 'doc' ? S.pages[e.i]?.proxy : await ORG.ext.get(e.ext)?.pdf.getPage(e.i + 1);
  if (!proxy) return null;
  const f = e.fit, k = wpx / e.w;
  try {
    if (!f) {
      const vp = proxy.getViewport({ scale: k, rotation: (proxy.rotate + 90 * (e.rot || 0)) % 360 });
      c.width = Math.max(1, Math.floor(vp.width)); c.height = Math.max(1, Math.floor(vp.height));
      await proxy.render({ canvasContext: g, viewport: vp, annotationMode: AM() }).promise;
    } else {
      white();
      const m = new DOMMatrix([k, 0, 0, k, 0, 0]).multiply(new DOMMatrix(turnNums(e.rot || 0, f.w, f.h))), at = m.translate(f.x, f.y), [a, b, x, y] = f.v.map((v) => v * f.s);
      await proxy.render({ canvasContext: g, viewport: proxy.getViewport({ scale: k * f.s }), transform: [at.a / k, at.b / k, at.c / k, at.d / k, at.e, at.f], annotationMode: AM() }).promise;
      g.setTransform(at); g.fillStyle = '#fff'; g.beginPath(); g.rect(-1e5, -1e5, 2e5, 2e5); g.rect(a, b, x - a, y - b); g.fill('evenodd'); g.setTransform(1, 0, 0, 1, 0, 0);
    }
  } catch (err) { return null; }
  return c;
}
function orgMarks(e) {
  const its = extItems(e), f = e.fit;
  if (!its.length) return '';
  const pg = extPage(e);
  return `<svg viewBox="0 0 ${e.w} ${e.h}" preserveAspectRatio="none"><g transform="${turnMatrix(e.rot || 0, f ? f.w : pg.w, f ? f.h : pg.h)}${f ? ` translate(${f.x} ${f.y}) scale(${f.s})` : ''}">` +
    its.filter((it) => it.kind === 'highlight' || it.hl).map((it) => itemSvg(it, 1, true)).join('') +
    its.filter((it) => !(it.kind === 'highlight' || it.hl)).map((it) => itemSvg(it, 1, true)).join('') + '</g></svg>';
}
// page pictures, a few at a time, with the annotations drawn on top
async function pumpOrg() {
  if (ORG.busy) return;
  ORG.busy = true;
  try {
    while (ORG.on && ORG.queue.length) {
      const card = ORG.queue.shift();
      if (!card.isConnected) continue;
      const e = ORG.list.find((x) => x.id === +card.dataset.id), pv = card.querySelector('.org-pv');
      if (!e || pv.querySelector('canvas')) continue;
      const dpr = window.devicePixelRatio || 1, wpx = Math.round(ORG.size * dpr), key = orgKey(e) + '@' + wpx;
      let src = ORG.thumbs.get(key);
      if (!src) {
        src = await orgPicture(e, wpx);
        if (!src) continue;
        ORG.thumbs.set(key, src);
      }
      if (!ORG.on || !card.isConnected) continue;
      const c = document.createElement('canvas');                    // a copy: one page can be shown twice
      c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
      pv.prepend(c);
      pv.insertAdjacentHTML('beforeend', orgMarks(e));
      await sleep(0);
    }
  } finally { ORG.busy = false; }
}
// where new pages go: after the last selected page, else at the end
const orgInsertAt = () => { let at = -1; ORG.list.forEach((e, n) => { if (ORG.sel.has(e.id)) at = n; }); return at < 0 ? ORG.list.length : at + 1; };
function orgAddBlank(at = orgInsertAt()) {
  const near = ORG.list[at - 1] || ORG.list[at] || { w: 612, h: 792 };
  orgSnap();
  const e = { id: orgUid++, src: 'blank', w: near.w, h: near.h };
  ORG.list.splice(at, 0, e);
  ORG.sel = new Set([e.id]); ORG.anchor = e.id;
  renderOrg(); orgScrollTo(e.id);
}
function orgDelete() {
  if (!ORG.sel.size) return;
  if (ORG.sel.size >= ORG.list.length) { alert('A PDF needs at least one page, so the last page can\'t be removed.'); return; }
  orgSnap();
  const first = ORG.list.findIndex((e) => ORG.sel.has(e.id));
  ORG.list = ORG.list.filter((e) => !ORG.sel.has(e.id));
  const next = ORG.list[Math.min(first, ORG.list.length - 1)];
  ORG.sel = new Set(next ? [next.id] : []); ORG.anchor = next?.id ?? null;
  renderOrg();
}
function orgDuplicate() {
  if (!ORG.sel.size) return;
  orgSnap();
  const picked = ORG.list.filter((e) => ORG.sel.has(e.id)), at = orgInsertAt();
  const copies = picked.map((e) => ({ ...e, id: orgUid++ }));
  ORG.list.splice(at, 0, ...copies);
  ORG.sel = new Set(copies.map((e) => e.id));
  renderOrg(); orgScrollTo(copies[0].id);
}
function orgScrollTo(id) { $(`#org-grid [data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }); }
// Another PDF for the Pages view: its clean copy, with what was put on it in pdFU beside it, still editable once added.
// st: a tab's unsaved work (stashCurrent)
async function orgSource(name, bytes, st = null) {
  const open = (b) => S.pdfjs.getDocument(docParams(b.slice())).promise;
  let pdf = await open(bytes), src;
  if (st) {
    if (Object.keys(st.fill || {}).length) {     // the answers typed into its form
      for (const [id, v] of Object.entries(st.fill)) pdf.annotationStorage.setValue(id, v);
      bytes = new Uint8Array(await pdf.saveDocument()); closeDoc(pdf); pdf = await open(bytes);
    }
    src = { pdf, bytes, items: JSON.parse(JSON.stringify(st.items)), hf: st.hf, wm: st.wm };
  } else src = await readMarks(pdf, bytes);
  const sizes = async () => {
    const out = [];
    for (let i = 0; i < src.pdf.numPages; i++) { const proxy = await src.pdf.getPage(i + 1), vp = proxy.getViewport({ scale: 1 }); out.push({ index: i, proxy, w: vp.width, h: vp.height, transform: vp.transform.slice() }); }
    return out;
  };
  src.pages = await sizes();
  if (src.hf || src.wm) {                        // its header, footer and watermark go on for good: they count its own pages
    src.bytes = await buildPdf({ notes: false, of: { ...S, baseBytes: src.bytes, items: [], hf: src.hf, wm: src.wm, pages: src.pages, bmTouched: false } });
    closeDoc(src.pdf); src.pdf = await open(src.bytes); src.pages = await sizes();
  }
  return { name, bytes: src.bytes, pdf: src.pdf, items: src.items, pages: src.pages };
}
const extItems = (e) => (e.src === 'doc' ? S.items : e.src === 'ext' ? ORG.ext.get(e.ext)?.items || [] : []).filter((it) => it.page === e.i);
const extPage = (e) => (e.src === 'ext' ? ORG.ext.get(e.ext).pages : S.pages)[e.i];
function pagesAllowed(lock, name) {              // the author's limits
  const p = lock?.perms;
  if (!p || lock.owner || p.all || p.assembly) return true;
  alert(`The author of ${name} doesn't allow its pages to be used in other files.`); return false;
}
// Pages from other PDFs: from the menu, or dropped onto the grid from Explorer. An entry of { tab } is one of the open tabs
async function orgInsertFiles(files, at = orgInsertAt()) {
  const added = [];
  busy(true, 'Adding pages…');
  try {
    for (const f of files) {
      const st = f.tab?.stash, name = st?.name || f.tab?.name || f.name;
      if (!f.tab && !isPdfName(f.name, f.type) && !isImageName(f.name, f.type)) continue;
      try {
        let bytes;
        if (st) { if (!pagesAllowed(st.lock, name)) continue; bytes = st.bytes; }
        else {
          const file = f.tab ? (f.tab.handle ? await f.tab.handle.getFile() : f.tab.file) : f;
          if (!file) throw new Error('save it first, then add it again');
          bytes = isImageName(file.name, file.type) ? await imagesToPdf([file], file.name) : new Uint8Array(await file.arrayBuffer());
          if (looksEncrypted(bytes)) {
            const u = await unlockPdf(bytes, name);
            busy(true, 'Adding pages…');
            if (!u || !pagesAllowed(u.lock, name)) continue;
            bytes = u.bytes;
          }
        }
        const src = await orgSource(name, bytes, st), key = String(orgUid++);
        ORG.ext.set(key, src);
        for (const pg of src.pages) added.push({ id: orgUid++, src: 'ext', ext: key, i: pg.index, w: pg.w, h: pg.h });
      } catch (e) { alert(`Could not add ${name}:\n${e.name === 'PasswordException' ? 'it is password protected' : e.message}`); }
    }
  } finally { busy(false); }
  if (!added.length) return;
  orgSnap();
  ORG.list.splice(at, 0, ...added);
  ORG.sel = new Set(added.map((e) => e.id)); ORG.anchor = added[0].id;
  renderOrg(); orgScrollTo(added[0].id);
  status(`Added ${added.length} page${added.length === 1 ? '' : 's'}. Drag them where you want them, then press Done.`, 6000);
}
async function orgPickFiles(at = orgInsertAt()) {
  if ('showOpenFilePicker' in window) {
    try {
      const hs = await window.showOpenFilePicker({ id: 'quickpdf-insert', multiple: true, types: OPEN_TYPES });
      orgInsertFiles(await Promise.all(hs.map((h) => h.getFile())), at);
    } catch (e) { if (e.name !== 'AbortError') console.warn(e); }
    return;
  }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/pdf,.pdf,image/png,image/jpeg,image/gif,image/webp,image/bmp'; inp.multiple = true;
  inp.onchange = () => orgInsertFiles([...inp.files], at);
  inp.click();
}
// the gap under the pointer: [index to insert at, x, y, height] of the marker
function orgGapAt(cx, cy) {
  const cards = [...$('#org-grid').children];
  if (!cards.length) return [0, 0, 0, 0];
  let best = null;
  cards.forEach((c, n) => {
    const r = c.getBoundingClientRect();
    if (cy < r.top - 14 || cy > r.bottom + 14) return;            // on this row
    const before = cx < r.left + r.width / 2, d = Math.abs(cx - (before ? r.left : r.right));
    if (!best || d < best.d) best = { d, at: before ? n : n + 1, x: before ? r.left - 6 : r.right + 6, y: r.top, h: r.height };
  });
  if (!best) {                                                    // above or below everything
    const first = cards[0].getBoundingClientRect(), last = cards[cards.length - 1].getBoundingClientRect();
    return cy < first.top ? [0, first.left - 6, first.top, first.height] : [cards.length, last.right + 6, last.top, last.height];
  }
  return [best.at, best.x, best.y, best.h];
}
function orgShowGap(cx, cy) {
  const [at, x, y, h] = orgGapAt(cx, cy), m = $('#org-gap'), host = $('#org-scroll').getBoundingClientRect();
  m.style.display = 'block'; m.style.left = x - host.left - 2 + 'px'; m.style.top = y - host.top + $('#org-scroll').scrollTop + 'px'; m.style.height = h + 'px';
  return at;
}
function orgMoveSelected(at) {
  const moving = ORG.list.filter((e) => ORG.sel.has(e.id));
  const before = ORG.list.slice(0, at).filter((e) => !ORG.sel.has(e.id)).length;
  const rest = ORG.list.filter((e) => !ORG.sel.has(e.id));
  const next = [...rest.slice(0, before), ...moving, ...rest.slice(before)];
  if (orgSig(next) === orgSig(ORG.list) && next.every((e, n) => e.id === ORG.list[n].id)) return false;
  orgSnap();
  ORG.list = next;
  renderOrg();
  return true;
}
function wireOrganizer() {
  const grid = $('#org-grid'), scroller = $('#org-scroll');
  grid.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const card = ev.target.closest('.org-card');
    if (!card) return;
    const plus = ev.target.closest('[data-ins]');
    if (plus) { ev.preventDefault(); openOrgIns(plus); return; }
    const id = +card.dataset.id, a = ev.target.closest('[data-a]')?.dataset.a;
    if (a) {                                                       // the little buttons act on that page
      ev.preventDefault();
      if (!ORG.sel.has(id)) ORG.sel = new Set([id]);
      if (a === 'del') orgDelete(); else if (a === 'rl' || a === 'rr') orgRotate(a === 'rl' ? -1 : 1); else orgDuplicate();
      return;
    }
    ev.preventDefault();
    if (ev.shiftKey && ORG.anchor != null) {
      const i1 = ORG.list.findIndex((e) => e.id === ORG.anchor), i2 = ORG.list.findIndex((e) => e.id === id);
      const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
      ORG.sel = new Set(ORG.list.slice(lo, hi + 1).map((e) => e.id));
    } else if (ev.ctrlKey || ev.metaKey) {
      ORG.sel.has(id) ? ORG.sel.delete(id) : ORG.sel.add(id); ORG.anchor = id;
    } else if (!ORG.sel.has(id)) { ORG.sel = new Set([id]); ORG.anchor = id; }
    else ORG.pendingSingle = id;                                   // click (no drag) on a selected page: just that one
    markOrgSel();
    ORG.drag = { x: ev.clientX, y: ev.clientY, on: false, id };
    grid.setPointerCapture(ev.pointerId);
  });
  grid.addEventListener('pointermove', (ev) => {
    const d = ORG.drag;
    if (!d) return;
    if (!d.on && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6) return;
    if (!d.on) {
      d.on = true; ORG.pendingSingle = null;
      const g = $('#org-ghost'), n = ORG.sel.size, src = $(`#org-grid [data-id="${d.id}"] canvas`);
      g.innerHTML = (src ? `<img src="${src.toDataURL()}">` : '') + (n > 1 ? `<span>${n} pages</span>` : '');
      g.style.display = 'block';
      for (const c of grid.children) if (ORG.sel.has(+c.dataset.id)) c.classList.add('moving');
    }
    const g = $('#org-ghost');
    g.style.left = ev.clientX + 12 + 'px'; g.style.top = ev.clientY + 12 + 'px';
    d.at = orgShowGap(ev.clientX, ev.clientY);
    const r = scroller.getBoundingClientRect();                    // near the top or bottom: scroll
    d.scroll = ev.clientY < r.top + 50 ? -1 : ev.clientY > r.bottom - 50 ? 1 : 0;
    d.cx = ev.clientX; d.cy = ev.clientY;
    if (d.scroll && !d.timer) d.timer = setInterval(() => { if (!ORG.drag?.scroll) return; scroller.scrollTop += ORG.drag.scroll * 18; ORG.drag.at = orgShowGap(ORG.drag.cx, ORG.drag.cy); }, 30);
  });
  const end = (ev) => {
    const d = ORG.drag;
    ORG.drag = null;
    if (!d) return;
    clearInterval(d.timer);
    $('#org-ghost').style.display = 'none'; $('#org-gap').style.display = 'none';
    for (const c of grid.children) c.classList.remove('moving');
    if (d.on && ev.type === 'pointerup' && d.at != null) orgMoveSelected(d.at);
    else if (!d.on && ORG.pendingSingle != null) { ORG.sel = new Set([ORG.pendingSingle]); ORG.anchor = ORG.pendingSingle; markOrgSel(); }
    ORG.pendingSingle = null;
  };
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
  grid.addEventListener('dblclick', (ev) => {                      // open that page
    const card = ev.target.closest('.org-card');
    if (!card || ev.target.closest('[data-a]')) return;
    const n = [...grid.children].indexOf(card);
    if (orgSig(ORG.list) === ORG.start) { closeOrganizer(); goToPage(n); }
  });
  scroller.addEventListener('pointerdown', (ev) => { if (ev.target === scroller || ev.target === grid) { ORG.sel.clear(); markOrgSel(); } });
  $('#org-extract').onclick = orgSaveSelected;
  $('#org-insert').onclick = (e) => openOrgIns(e.currentTarget);
  $('#org-dup').onclick = orgDuplicate;
  $('#org-del').onclick = orgDelete;
  $('#org-fit').onclick = (e) => openOrgIns(e.currentTarget);
  $('#org-rl').onclick = () => orgRotate(-1);
  $('#org-rr').onclick = () => orgRotate(1);
  $('#org-undo').onclick = () => orgUndo();
  $('#org-redo').onclick = () => orgUndo(true);
  $('#org-cancel').onclick = cancelOrganizer;
  $('#org-done').onclick = applyOrganizer;
  $('#org-size').oninput = (e) => { ORG.size = +e.target.value; try { localStorage.setItem(ORG_SIZE_KEY, ORG.size); } catch (er) { /* ignore */ } renderOrg(); };
  $('#nav-rl').onclick = () => turnCurrentPage(-1);
  $('#nav-rr').onclick = () => turnCurrentPage(1);
  $('#b-pages').onclick = () => (ORG.on ? applyOrganizer() : openOrganizer());
}
// + Add pages, and the + between two pages (the pages go right there): a file, a blank page, or another open tab
const insIcon = (d) => `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${d}</svg>`;
const INS_PAGE = '<path d="M4 1.8h5.2L12.6 5v9.2H4zM9 2v3.2h3.4"/>', INS_OPEN = '<path d="M1.8 12.8V3.6h4l1.4 1.6h7v7.6zM8 11V7.6M6.4 9L8 7.4 9.6 9"/>', INS_TAB = '<path d="M1.8 3h12.4v10H1.8zM1.8 6.2h12.4M7.4 3v3.2"/>';
function openOrgIns(btn) {
  const m = $('#org-ins-menu'), size = btn.id === 'org-fit', at = size ? 'fit' : btn.dataset.ins ?? 'sel', r = btn.getBoundingClientRect();
  if (m.classList.contains('open') && m.dataset.at === String(at)) { closeOrgIns(); return; }
  closeOrgIns();
  m.dataset.at = at;
  const tabs = S.list.filter((e, i) => i !== S.listIdx);
  if (size) m.innerHTML = '<button data-k="size"><span class="name">Page size…<span class="sub">Letter, A4 and more, content scaled to fit</span></span></button><button data-k="crop"><span class="name">Crop…<span class="sub">Trim the edges off pages</span></span></button>';
  else m.innerHTML = `<button data-k="pdf">${insIcon(INS_OPEN)}<span class="name">PDF or picture from this computer…</span></button><button data-k="blank">${insIcon(INS_PAGE)}<span class="name">Blank page</span></button>` +
    (tabs.length ? '<div class="sep"></div><div class="hd">From your open tabs</div><div class="tabs">' + tabs.map((e) => { const n = (e.stash?.name || e.name).replace(/\.pdf$/i, '');
      return `<button data-k="tab" data-i="${S.list.indexOf(e)}" title="${esc(n)}: adds a copy of all its pages${e.stash ? ', with your unsaved changes' : ''}. The tab stays as it is">${insIcon(INS_TAB)}<span class="name">${esc(n)}</span>${e.stash ? '<span class="ed">edited</span>' : ''}</button>`; }).join('') + '</div>' : '');
  m.classList.toggle('size', size);
  m.classList.add('open');
  const w = m.offsetWidth, hgt = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, at === 'sel' ? r.left : r.left + r.width / 2 - w / 2)) + 'px';
  m.style.top = Math.max(8, r.bottom + 6 + hgt > innerHeight - 8 ? r.top - 6 - hgt : r.bottom + 6) + 'px';
  btn.classList.add('open');
}
function closeOrgIns() { $('#org-ins-menu').classList.remove('open'); document.querySelectorAll('.org-ins.open, #org-fit.open, #org-insert.open').forEach((b) => b.classList.remove('open')); }
$('#org-ins-menu').onclick = (e) => {
  const b = e.target.closest('[data-k]'), to = $('#org-ins-menu').dataset.at, at = to === 'sel' ? orgInsertAt() : +to;
  if (!b) return;
  closeOrgIns();
  if (b.dataset.k === 'size') openPageSize(); else if (b.dataset.k === 'crop') openCrop(); else if (b.dataset.k === 'blank') orgAddBlank(at);
  else if (b.dataset.k === 'tab') whileBusy(() => orgInsertFiles([{ tab: S.list[+b.dataset.i] }], at)); else orgPickFiles(at);
};
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#org-ins-menu, .org-ins, #org-fit, #org-insert')) closeOrgIns(); }, true);
function organizerKey(e) {                     // keys while the Pages view is open
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (CROP.on) { cropKey(e); return; }
  if (document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.id !== 'org-size') return;
  if (mod && k === 'z') { e.preventDefault(); orgUndo(e.shiftKey); return; }
  if (mod && k === 'y') { e.preventDefault(); orgUndo(true); return; }
  if (mod && k === 'a') { e.preventDefault(); ORG.sel = new Set(ORG.list.map((x) => x.id)); markOrgSel(); return; }
  if (mod && k === 'd') { e.preventDefault(); orgDuplicate(); return; }
  if (mod && k === 's') { e.preventDefault(); applyOrganizer().then((ok) => ok && (e.shiftKey ? saveAs() : save())); return; }
  if (mod && k === 'o') { e.preventDefault(); orgPickFiles(); return; }
  if (mod) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); orgDelete(); return; }
  if (e.key === '[' || e.key === ']') { e.preventDefault(); orgRotate(e.key === '[' ? -1 : 1); return; }
  if (e.key === 'Escape') { e.preventDefault(); cancelOrganizer(); return; }
  if (e.key === 'Enter') { e.preventDefault(); applyOrganizer(); return; }
  if (e.key.startsWith('Arrow') && ORG.list.length) {             // move the selection
    e.preventDefault();
    const cur = ORG.list.findIndex((x) => x.id === ORG.anchor), cols = Math.max(1, Math.round($('#org-grid').clientWidth / (ORG.size + 28)));
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    const n = clamp((cur < 0 ? 0 : cur) + step, 0, ORG.list.length - 1);
    ORG.anchor = ORG.list[n].id; ORG.sel = new Set([ORG.anchor]); markOrgSel(); orgScrollTo(ORG.anchor);
  }
}
/* ---------- page size and crop ---------- */
// An entry whose page changed size has fit: { s, x, y, w, h, v, sized }: a point of the page as it was (before any turning
// done here) goes to s × it + (x, y) on a page w × h; v is the part of the old page that shows [left, top, right, bottom]
const fitOf = (e) => { if (e.fit) return e.fit; const [w, h] = e.rot % 2 ? [e.h, e.w] : [e.w, e.h]; return { s: 1, x: 0, y: 0, w, h, v: [0, 0, w, h], sized: false }; };
function withFit(e, f) { const q = (e.rot || 0) % 2; return { ...e, fit: f, w: q ? f.h : f.w, h: q ? f.w : f.h }; }
function sizedEntry(e, W, H, keep) {             // the page on paper W × H, as shown: scaled to fit, or at its own size in the middle
  if (Math.abs(e.w - W) < 0.5 && Math.abs(e.h - H) < 0.5) return e;
  if (e.src === 'blank') return { ...e, w: W, h: H };
  const f = fitOf(e), [w, h] = e.rot % 2 ? [H, W] : [W, H], k = keep ? 1 : Math.min(w / f.w, h / f.h);
  return withFit(e, { s: f.s * k, x: f.x * k + (w - f.w * k) / 2, y: f.y * k + (h - f.h * k) / 2, w, h, v: f.v, sized: true });
}
function croppedEntry(e, m) {                    // m: how much comes off, as shown [left, top, right, bottom]
  m = m.map((v) => Math.max(0, v));
  for (const [a, b, size] of [[0, 2, e.w], [1, 3, e.h]]) { const most = Math.max(0, size - 36), all = m[a] + m[b]; if (all > most) { m[a] *= most / all; m[b] *= most / all; } }
  if (m.every((v) => v < 0.05)) return e;
  if (e.src === 'blank') return { ...e, w: e.w - m[0] - m[2], h: e.h - m[1] - m[3] };
  for (let q = e.rot || 0; q > 0; q--) m = [m[1], m[2], m[3], m[0]];
  const f = fitOf(e), x = f.x - m[0], y = f.y - m[1], w = f.w - m[0] - m[2], h = f.h - m[1] - m[3], [l, t, r, b] = f.v;
  return withFit(e, { ...f, x, y, w, h, v: [Math.max(l, -x / f.s), Math.max(t, -y / f.s), Math.min(r, (w - x) / f.s), Math.min(b, (h - y) / f.s)] });
}
// the same done to the page in the file. Cropping only sets the page's crop box: nothing else in the file changes
function fitPage(page, f) {
  const P = PDFLib, N = (n) => P.PDFName.of(n), ctx = page.doc.context, node = page.node, s = f.s, norm = (b) => [Math.min(b.x, b.x + b.width), Math.min(b.y, b.y + b.height), Math.max(b.x, b.x + b.width), Math.max(b.y, b.y + b.height)];
  const M = norm(page.getMediaBox()), C = norm(page.getCropBox()), I = [Math.max(M[0], C[0]), Math.max(M[1], C[1]), Math.min(M[2], C[2]), Math.min(M[3], C[3])];
  const [x0, y0, x1, y1] = I[2] > I[0] && I[3] > I[1] ? I : M, R = ((page.getRotation().angle % 360) + 360) % 360, uu = node.lookup(N('UserUnit')), u = uu instanceof P.PDFNumber && uu.asNumber() > 0 ? uu.asNumber() : 1;
  const pt = (x, y) => { x /= u; y /= u; return R === 90 ? [x0 + y, y0 + x] : R === 180 ? [x1 - x, y0 + y] : R === 270 ? [x1 - y, y1 - x] : [x0 + x, y1 - y]; };
  const box = (l, t, r, b) => { const [a, c] = [pt(l, t), pt(r, b)]; return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])]; };
  const B = box(-f.x / s, -f.y / s, (f.w - f.x) / s, (f.h - f.y) / s), V = box(...f.v), num = (v) => +v.toFixed(4), arr = (b) => ctx.obj(b.map((v) => num(v * s)));
  const more = B[0] < V[0] - 0.02 || B[1] < V[1] - 0.02 || B[2] > V[2] + 0.02 || B[3] > V[3] + 0.02;     // paper beyond the old page: what was hidden there stays hidden
  if (s !== 1 || more) {
    const put = (t) => ctx.register(ctx.flateStream(t)), old = node.get(N('Contents')), list = ctx.lookup(old);
    const refs = list instanceof P.PDFArray ? list.asArray() : list ? [old] : [];
    if (refs.length) node.set(N('Contents'), ctx.obj([put(`q ${num(s) === s ? s : s.toFixed(8)} 0 0 ${num(s) === s ? s : s.toFixed(8)} 0 0 cm\n${more ? `${num(V[0])} ${num(V[1])} ${num(V[2] - V[0])} ${num(V[3] - V[1])} re W n\n` : ''}q\n`), ...refs, put('\nQ Q\n')]));
  }
  if (s !== 1) {
    const res = node.Resources(), pats = res?.lookup(N('Pattern'));
    if (pats instanceof P.PDFDict) {                // patterns are placed on the page itself, whatever the drawing is scaled by
      const own = res.clone(ctx), np = ctx.obj({});
      for (const [k] of pats.entries()) {
        const p = pats.lookup(k), d = p instanceof P.PDFDict ? p : p?.dict; if (!d) continue;
        const nd = d.clone(ctx), m = d.lookup(N('Matrix'))?.asArray?.().map((v) => ctx.lookup(v)?.asNumber?.() ?? 0) || [1, 0, 0, 1, 0, 0];
        nd.set(N('Matrix'), ctx.obj(m.map((v) => +(v * s).toFixed(8))));
        np.set(k, ctx.register(p === d ? nd : P.PDFRawStream.of(nd, p.getContents())));
      }
      own.set(N('Pattern'), np); node.set(N('Resources'), own);
    }
    const annots = node.Annots(), form = page.doc.catalog.lookup(N('AcroForm'));
    for (let i = 0; i < (annots?.size() || 0); i++) {
      const a = ctx.lookup(annots.get(i)); if (!(a instanceof P.PDFDict)) continue;
      const scaled = (v) => { v = ctx.lookup(v); return v instanceof P.PDFNumber ? P.PDFNumber.of(num(v.asNumber() * s)) : v instanceof P.PDFArray ? ctx.obj(v.asArray().map(scaled)) : v; };
      for (const k of ['Rect', 'QuadPoints', 'InkList', 'L', 'Vertices', 'CL', 'RD', 'LL', 'LLE', 'LLO']) if (a.get(N(k))) a.set(N(k), scaled(a.get(N(k))));
      const bs = a.lookup(N('BS')), bw = bs instanceof P.PDFDict && bs.get(N('W'));
      if (bw) { const nb = bs.clone(ctx); nb.set(N('W'), scaled(bw)); a.set(N('BS'), nb); }
      const da = (d) => { for (let k = 0; d instanceof P.PDFDict && k < 32; k++) { const v = d.lookup(N('DA')); if (v) return v; d = d.lookup(N('Parent')); } return form instanceof P.PDFDict ? form.lookup(N('DA')) : null; };
      const t = (a.get(N('Subtype')) === N('Widget') || a.get(N('DA'))) && da(a);
      if (t?.decodeText) a.set(N('DA'), P.PDFString.of(t.decodeText().replace(/([\d.]+)(\s+Tf)/, (m, v, r) => num(v * s) + r)));     // (0 = fits itself)
    }
  }
  if (f.sized) { node.set(N('MediaBox'), arr(B)); node.delete(N('CropBox')); if (node.getInheritableAttribute(N('CropBox'))) node.set(N('CropBox'), arr(B)); }
  else { node.set(N('MediaBox'), arr(M)); node.set(N('CropBox'), arr(B)); }
  for (const k of ['TrimBox', 'BleedBox', 'ArtBox']) node.delete(N(k));
}
function fitItem(it, f) {                        // a markup goes where its page went
  const s = f.s, X = (v) => v * s + f.x, Y = (v) => v * s + f.y;
  if (it.kind === 'note') {                      // a comment's symbol keeps its size, and stays on the page
    it.x = clamp(X(it.x + it.w / 2) - it.w / 2, 0, Math.max(0, f.w - it.w)); it.y = clamp(Y(it.y + it.h / 2) - it.h / 2, 0, Math.max(0, f.h - it.h));
    return;
  }
  for (const k of ['x', 'x1', 'x2', 'tx']) if (it[k] !== undefined) it[k] = X(it[k]);
  for (const k of ['y', 'y1', 'y2', 'ty']) if (it[k] !== undefined) it[k] = Y(it[k]);
  for (const k of ['w', 'h', 'width', 'size', 'radius']) if (typeof it[k] === 'number') it[k] *= s;
  if (it.points) it.points = it.points.map(([x, y]) => [X(x), Y(y)]);
  if (it.pc) it.pc = [X(it.pc[0]), Y(it.pc[1])];
  if (it.cover) it.cover = { ...it.cover, x: X(it.cover.x), y: Y(it.cover.y), w: it.cover.w * s, h: it.cover.h * s };
  if (it.look?.size) it.look = { ...it.look, size: it.look.size * s };
  if (it.src) { const [x, y] = it.src.split(',').map(Number); if (isFinite(x) && isFinite(y)) it.src = `${X(x).toFixed(1)},${Y(y).toFixed(1)}`; }
}
// draw an entry in a box on the page: its picture with the markups on top
async function orgShow(el, e, w, h) {
  el.style.width = w + 'px'; el.style.height = h + 'px';
  const t = el._t = {}, c = await orgPicture(e, Math.round(w * (window.devicePixelRatio || 1)));
  if (el._t !== t) return;
  el.innerHTML = orgMarks(e); if (c) el.prepend(c);
}
const orgMany = () => ORG.sel.size > 1 && ORG.sel.size < ORG.list.length;
function openPageSize() {
  const d = $('#dlg-psize'), n = ORG.list.length, s = ORG.sel.size, count = new Map();
  for (const e of ORG.list) { const k = paperName(e.w, e.h); count.set(k, (count.get(k) || 0) + 1); }
  const kinds = [...count].sort((a, b) => b[1] - a[1]);
  $('#ps-now').textContent = kinds.length === 1 ? `${n === 1 ? 'The page is' : `All ${n} pages are`} ${kinds[0][0]} now.`
    : `This PDF has pages of different sizes: ${kinds.slice(0, 4).map(([k, c]) => `${k} (${c} page${c === 1 ? '' : 's'})`).join(', ')}${kinds.length > 4 ? ' and more' : ''}.`;
  $('#ps-size').innerHTML = PAPERS.map(([k, , , t]) => `<option value="${k}">${k}, ${t}</option>`).join('') + '<option value="Custom">Custom size…</option>';
  const known = kinds.find(([k]) => PAPERS.some(([p]) => p === k))?.[0];
  $('#ps-size').value = kinds.length > 1 && known ? known : paperSize()[0] === 612 ? 'Letter' : 'A4';
  const own = customSize($('#ps-own'), [612, 792], () => show());
  $('#ps-all-lbl').textContent = n === 1 ? 'The page' : `All ${n} pages`;
  $('#ps-sel-lbl').textContent = s === 1 ? `Page ${ORG.list.findIndex((e) => ORG.sel.has(e.id)) + 1}, the selected one` : `The ${s} selected pages`;
  $('#ps-sel-l').hidden = !s || n === 1; $(orgMany() ? '#ps-sel' : '#ps-all').checked = true; $('#ps-dir-auto').checked = $('#ps-fit').checked = true;
  const plan = () => {
    const name = $('#ps-size').value, p = name === 'Custom' ? own() : PAPERS.find(([k]) => k === name).slice(1, 3); if (!p) return null;
    const dir = d.querySelector('[name=ps-dir]:checked').value, all = $('#ps-all').checked, keep = $('#ps-keep').checked, short = Math.min(...p), long = Math.max(...p);
    return ORG.list.map((e) => { if (!all && !ORG.sel.has(e.id)) return e; const land = dir === 'auto' ? e.w > e.h : dir === 'land'; return sizedEntry(e, land ? long : short, land ? short : long, keep); });
  };
  const show = () => {
    $('#ps-own').hidden = $('#ps-size').value !== 'Custom';
    const next = plan(), ch = next ? next.map((e, i) => i).filter((i) => next[i] !== ORG.list[i]) : [], i = ch[0];
    $('#ps-ok').disabled = !ch.length; $('#ps-pv').classList.toggle('same', !ch.length);
    $('#ps-same').textContent = next ? 'Already that size' : 'Type a width and height';
    if (!ch.length) return;
    const a = ORG.list[i], b = next[i], k = Math.min(128 / Math.max(a.w, b.w), 180 / Math.max(a.h, b.h));
    orgShow($('#ps-a'), a, Math.max(4, a.w * k), Math.max(4, a.h * k)); orgShow($('#ps-b'), b, Math.max(4, b.w * k), Math.max(4, b.h * k));
    $('#ps-a-t').innerHTML = `<b>Page ${i + 1} now</b><br>${esc(paperName(a.w, a.h))}`; $('#ps-b-t').innerHTML = `<b>After</b><br>${esc(paperName(b.w, b.h))}`;
  };
  $('#ps-form').onchange = show; show();
  $('#ps-form').onsubmit = (ev) => {
    ev.preventDefault();
    const next = plan(); if (!next) return;
    const c = next.filter((e, i) => e !== ORG.list[i]).length; if (!c) return;
    orgSnap(); ORG.list = next; d.close(); renderOrg();
    status(`${c} page${c === 1 ? '' : 's'} resized. Done applies it, Ctrl+Z undoes it.`, 7000);
  };
  d.showModal(); $('#ps-size').focus();
}
$('#ps-cancel').onclick = () => $('#dlg-psize').close();

const CROP = { on: false, i: 0, m: [0, 0, 0, 0], k: 1, drag: null, busy: null };
function openCrop() {
  if (!ORG.list.length) return;
  Object.assign(CROP, { on: true, i: Math.max(0, ORG.list.findIndex((e) => ORG.sel.has(e.id))), m: [0, 0, 0, 0], drag: null, busy: null });
  const s = ORG.sel.size, n = ORG.list.length;
  $('#cr-pages').innerHTML = (n > 1 ? `<option value="all">All ${n} pages</option>` : '') + (orgMany() ? `<option value="sel">The ${s} selected pages</option>` : '') + '<option value="this">This page only</option>';
  $('#cr-pages').value = orgMany() ? 'sel' : n > 1 ? 'all' : 'this';
  $('#crop').classList.add('on'); $('#cr-trim').disabled = false; $('#cr-ok').focus();
  showCrop();
}
function closeCrop() { if (!CROP.on) return; CROP.on = false; CROP.busy = CROP.drag = null; $('#crop').classList.remove('on'); $('#cr-page').innerHTML = ''; }
const cropTargets = () => { const v = $('#cr-pages').value; return ORG.list.filter((e, i) => (v === 'all' ? true : v === 'sel' ? ORG.sel.has(e.id) : i === CROP.i)); };
function showCrop() {
  const e = ORG.list[CROP.i], st = $('#cr-stage'), n = ORG.list.length;
  CROP.k = Math.max(0.02, Math.min((st.clientWidth - 40) / e.w, (st.clientHeight - 128) / e.h));
  orgShow($('#cr-page'), e, e.w * CROP.k, e.h * CROP.k);
  $('#cr-wrap').style.width = e.w * CROP.k + 'px'; $('#cr-wrap').style.height = e.h * CROP.k + 'px';
  $('#cr-nav').hidden = n < 2; $('#cr-num').textContent = `${CROP.i + 1} of ${n}`; $('#cr-prev').disabled = !CROP.i; $('#cr-next').disabled = CROP.i === n - 1;
  drawCrop();
}
function drawCrop() {
  const e = ORG.list[CROP.i], m = CROP.m, c = croppedEntry(e, m), over = [[0, 2, e.w], [1, 3, e.h]].map(([a, z, s]) => (m[a] + m[z] > s - 36 ? (s - 36) / (m[a] + m[z]) : 1));
  for (const { style: b } of [$('#cr-box'), $('#cr-shade i')]) { b.left = m[0] * over[0] * CROP.k + 'px'; b.top = m[1] * over[1] * CROP.k + 'px'; b.width = c.w * CROP.k + 'px'; b.height = c.h * CROP.k + 'px'; }
  $('#cr-dim').textContent = sizeIn(c.w, c.h);
  $('#cr-ok').disabled = m.every((v) => v < 0.05);
}
function cropPage(i) { CROP.i = clamp(i, 0, ORG.list.length - 1); showCrop(); }
function applyCrop() {
  const t = new Set(cropTargets()); let c = 0;
  const next = ORG.list.map((e) => { const x = t.has(e) ? croppedEntry(e, [...CROP.m]) : e; if (x !== e) c++; return x; });
  if (!c) return;
  const at = ORG.list[CROP.i].id;
  orgSnap(); ORG.list = next; closeCrop(); renderOrg(); orgScrollTo(at);
  status(`${c} page${c === 1 ? '' : 's'} cropped. Done applies it, Ctrl+Z undoes it.`, 7000);
}
// how much is empty round the edges of a page, as shown [left, top, right, bottom], or null when all of it is
async function emptyEdges(e) {
  const W = 600, c = await orgPicture(e, W); if (!c) return [0, 0, 0, 0];
  const H = c.height, w = c.width, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, H).data, cols = new Uint16Array(w), rows = new Uint16Array(H);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < w; x++, p += 4) { const v = d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11, k = v < 200 ? 2 : v < 240 ? 1 : 0; if (k) { cols[x] += k; rows[y] += k; } }
  const first = (a) => a.findIndex((v) => v > 1), last = (a) => a.findLastIndex((v) => v > 1), k = e.w / w;
  let b = first(cols) < 0 || first(rows) < 0 ? null : [first(cols) * k, first(rows) * k, (last(cols) + 1) * k, (last(rows) + 1) * k];
  c.width = c.height = 0;
  for (const it of extItems(e)) {                // markups count too
    const o = outerBox(it), f = fitOf(e), q = e.rot || 0, [x1, y1] = turnPagePt(o.x * f.s + f.x, o.y * f.s + f.y, q, f.w, f.h), [x2, y2] = turnPagePt((o.x + o.w) * f.s + f.x, (o.y + o.h) * f.s + f.y, q, f.w, f.h);
    const r = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]; if (r[0] > e.w || r[1] > e.h || r[2] < 0 || r[3] < 0) continue;
    b = b ? [Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])] : r;
  }
  return b && [b[0], b[1], e.w - b[2], e.h - b[3]].map((v) => Math.max(0, v - 9));           // an eighth of an inch is left
}
async function cropTrim() {                      // the same comes off every page chosen, so none of them loses anything
  const list = cropTargets(), job = CROP.busy = {}, btn = $('#cr-trim'), was = btn.textContent; let m = null;
  btn.disabled = true;
  try {
    for (let i = 0; i < list.length; i++) {
      if (list.length > 6) btn.textContent = `Looking… ${i + 1} of ${list.length}`;
      const e = await emptyEdges(list[i]);
      if (CROP.busy !== job) return;
      if (e) m = m ? m.map((v, k) => Math.min(v, e[k])) : e;
      await sleep(0);
    }
  } finally { btn.textContent = was; btn.disabled = false; }
  if (!m || m.every((v) => v < 1)) { toast(m ? 'No empty edges' : 'Nothing on the page', m ? 'Something is printed right up to the edge on at least one of these pages' : 'There is nothing to trim around', 4500, true); return; }
  CROP.m = m; drawCrop();
}
function cropKey(e) {
  if (document.querySelector('dialog[open]')) return;
  const stop = () => e.preventDefault();
  if (e.key === 'Escape') { stop(); closeCrop(); }
  else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { stop(); applyCrop(); }
  else if (e.key === 'PageDown' || e.key === 'PageUp') { stop(); cropPage(CROP.i + (e.key === 'PageDown' ? 1 : -1)); }
  else if ((e.ctrlKey || e.metaKey) && /^[sopz]$/i.test(e.key)) stop();
}
{ const wrap = $('#cr-wrap'), at = (e) => { const r = wrap.getBoundingClientRect(), p = ORG.list[CROP.i]; return [clamp((e.clientX - r.left) / CROP.k, 0, p.w), clamp((e.clientY - r.top) / CROP.k, 0, p.h)]; };
  $('#cr-stage').addEventListener('pointerdown', (e) => {
    if (e.button || !CROP.on) return;
    const h = e.target.closest('[data-h]')?.dataset.h, p = ORG.list[CROP.i], [x, y] = at(e);
    if (!h && !e.target.closest('#cr-wrap')) return;
    e.preventDefault(); CROP.busy = null;
    const full = CROP.m.every((v) => v < 0.05), inside = e.target.closest('#cr-box') && !full;
    CROP.drag = { h: h || (inside ? 'move' : 'new'), x, y, m: [...CROP.m] }; $('#cr-stage').setPointerCapture(e.pointerId);
    if (CROP.drag.h === 'new') CROP.drag.was = [...CROP.m];
  });
  $('#cr-stage').addEventListener('pointermove', (e) => {
    const d = CROP.drag; if (!d || !CROP.on) return;
    const p = ORG.list[CROP.i], [x, y] = at(e), m = [...d.m], room = 36;
    if (d.h === 'new') { if (Math.hypot(x - d.x, y - d.y) * CROP.k < 5) return; m[0] = Math.min(x, d.x); m[1] = Math.min(y, d.y); m[2] = p.w - Math.max(x, d.x); m[3] = p.h - Math.max(y, d.y); }
    else if (d.h === 'move') { const dx = clamp(x - d.x, -m[0], m[2]), dy = clamp(y - d.y, -m[1], m[3]); m[0] += dx; m[2] -= dx; m[1] += dy; m[3] -= dy; }
    else {
      if (d.h.includes('w')) m[0] = clamp(m[0] + x - d.x, 0, p.w - m[2] - room); if (d.h.includes('e')) m[2] = clamp(m[2] - x + d.x, 0, p.w - m[0] - room);
      if (d.h.includes('n')) m[1] = clamp(m[1] + y - d.y, 0, p.h - m[3] - room); if (d.h.includes('s')) m[3] = clamp(m[3] - y + d.y, 0, p.h - m[1] - room);
    }
    if (p.w - m[0] - m[2] >= room - 0.01 && p.h - m[1] - m[3] >= room - 0.01) { CROP.m = m; drawCrop(); }
  });
  for (const t of ['pointerup', 'pointercancel']) $('#cr-stage').addEventListener(t, () => { CROP.drag = null; });
  $('#cr-stage').addEventListener('wheel', (e) => { if (CROP.on && !CROP.drag && Math.abs(e.deltaY) > 3) { e.preventDefault(); cropPage(CROP.i + (e.deltaY > 0 ? 1 : -1)); } }, { passive: false });
  $('#cr-prev').onclick = () => cropPage(CROP.i - 1); $('#cr-next').onclick = () => cropPage(CROP.i + 1);
  $('#cr-trim').onclick = cropTrim; $('#cr-cancel').onclick = closeCrop; $('#cr-ok').onclick = applyCrop;
  $('#cr-pages').onchange = () => { CROP.busy = null; };
  window.addEventListener('resize', () => { if (CROP.on) showCrop(); });
}
// Done: build the new page order into a fresh copy of the PDF; the annotations move with their pages
async function applyOrganizer() {
  if (!ORG.on) return true;
  if (CROP.on) { status('Choose Crop or Cancel first.', 4000); return false; }
  if (orgSig(ORG.list) === ORG.start) { closeOrganizer(); return true; }
  const cur = ORG.list.findIndex((e) => ORG.sel.has(e.id));
  return rebuildPages(ORG.list, Math.max(0, cur), () => closeOrganizer());
}
// Turn the page being viewed (the ↺ ↻ buttons at the bottom right)
async function turnCurrentPage(dir) {
  if (!S.pdf || ORG.on || FORM.on) return;
  if (S.editor) commitEditor();
  const cur = currentPage();
  const list = S.pages.map((pg) => ({ src: 'doc', i: pg.index, w: pg.w, h: pg.h, rot: 0 }));
  list[cur].rot = (dir + 4) % 4;
  await rebuildPages(list, cur, null, `Page ${cur + 1} turned ${dir > 0 ? 'right' : 'left'}. Ctrl+Z turns it back.`);
}
// Build the clean copy of the PDF from a page list (order, added, turned pages); annotations follow their pages
async function rebuildPages(list, goTo, before = null, doneMsg = '') {
  const P = PDFLib;
  busy(true, 'Arranging pages…');
  try {
    let base;
    const src = await currentBytes();             // with the form answers written in
    try { base = await P.PDFDocument.load(src, { updateMetadata: false }); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'This PDF is protected (encrypted), so its pages can\'t be rearranged.' : e.message); }
    const docs = new Map([['doc', base]]);
    for (const e of list) if (e.src === 'ext' && !docs.has('x' + e.ext)) docs.set('x' + e.ext, await P.PDFDocument.load(ORG.ext.get(e.ext).bytes, { updateMetadata: false, ignoreEncryption: false }));
    await layPages(base, docs, list);
    const bytes = await base.save({ useObjectStreams: false, updateFieldAppearances: false });
    // annotations follow their page; a duplicated page gets its own copy
    const undoEntry = { doc: src, items: JSON.stringify(S.items), bm: JSON.stringify(S.bm), bmT: S.bmTouched, skip: [S.hf?.skip, S.wm?.skip] };
    const old = JSON.parse(undoEntry.items), items = [], used = new Set();
    list.forEach((e, n) => {
      if (e.src === 'blank') return;
      const own = e.src === 'doc', again = !own || used.has(e.i), pg = extPage(e); if (own) used.add(e.i);
      for (const it of own ? old : extItems(e)) if (it.page === e.i) {
        const c = again ? { ...JSON.parse(JSON.stringify(it)), id: S.nextId++ } : JSON.parse(JSON.stringify(it));
        c.page = n;
        if (!own && c.group) c.group += '-' + e.ext;       // stamps that belong together: not with ones already here
        if (e.fit) fitItem(c, e.fit);
        if (e.rot) turnItemWithPage(c, e.rot, e.fit?.w ?? pg.w, e.fit?.h ?? pg.h);    // annotations turn with their page
        items.push(c);
      }
    });
    const n = list.length, gone = old.length - old.filter((it) => used.has(it.page)).length;
    before?.();
    for (const v of [S.hf, S.wm]) if (v?.skip) v.skip = list.flatMap((e, n) => (e.src === 'doc' && v.skip.includes(e.i) ? [n] : []));
    remapBookmarks(list);                          // the new file has no outline of its own: written from S.bm when saved
    await loadBaseBytes(bytes, items);
    renderBookmarks();
    S.undo.push(undoEntry); S.redo = [];
    goToPage(goTo);
    if (doneMsg) { status(doneMsg, 5000); return true; }
    status(`Pages arranged: ${n} page${n === 1 ? '' : 's'}` + (gone ? ` (${gone} markup${gone === 1 ? '' : 's'} on removed pages went with them)` : '') +
           '. Ctrl+Z puts them back. Save to keep the change.', 8000);
    return true;
  } catch (e) {
    console.error(e);
    alert('Could not change the pages:\n' + e.message);
    return false;
  } finally { busy(false); }
}
// Copying pages copies their form fields but not the form they belong to, which leaves them dead in other
// programs. Gather the fields into a form again, with the original's fonts and text settings. from: which file each page
// came from, and whether it is a page's second copy. Two fields with one name are one field to every program (type in one
// and the other changes), so the fields of an added file or a copied page get a name of their own when theirs is taken.
function keepForm(base, out, { from = new Map(), fontsOnly = false } = {}) {
  const P = PDFLib, ctx = out.context, N = (n) => P.PDFName.of(n), here = base === out;
  const roots = new Map(), onPage = new Set(), text = (v) => { v = ctx.lookup(v); return v?.decodeText ? v.decodeText() : null; };
  for (const page of out.getPages()) {
    const o = from.get(page.ref);
    eachWidget(page, (r, d, root) => {
      d.set(N('P'), page.ref);                            // the widget's own page: the copy still names the page it came from
      onPage.add(r);
      if (!roots.has(root)) roots.set(root, { doc: o?.doc || base, page: page.ref, again: !!o?.again });
    });
  }
  const old = base.context.lookup(base.catalog.get(N('AcroForm'))), form = ctx.obj({}), fields = ctx.obj([]);
  if (here && old instanceof P.PDFDict) {                 // fields without a box on any page (a form's own notes and sums)
    const l = ctx.lookup(old.get(N('Fields')));
    for (const r of l instanceof P.PDFArray ? l.asArray() : []) { const d = ctx.lookup(r); if (r instanceof P.PDFRef && !roots.has(r) && d instanceof P.PDFDict && d.get(N('T')) && d.get(N('Subtype')) !== N('Widget') && !ctx.lookup(d.get(N('Kids')))?.size?.()) roots.set(r, { doc: base, page: null, again: false }); }
  }
  if (!roots.size) { if (here) out.catalog.delete(N('AcroForm')); return; }
  const kidsOf = (d) => { const k = ctx.lookup(d.get(N('Kids'))); return k instanceof P.PDFArray ? k.asArray() : []; };
  const each = (r, f, pre = '', depth = 0) => {           // a field and everything under it, with its full name
    const d = ctx.lookup(r); if (!(d instanceof P.PDFDict) || depth > 32) return;
    const t = text(d.get(N('T'))), name = t == null ? pre : pre ? pre + '.' + t : t;
    f(d, r, name, t != null); for (const k of kidsOf(d)) each(k, f, name, depth + 1);
  };
  // a page's second copy brings the whole field: its boxes on other pages aren't on any page here
  for (const [r, o] of roots) if (o.again) each(r, (d) => { const k = ctx.lookup(d.get(N('Kids'))); if (k instanceof P.PDFArray && !d.get(N('Opt'))) for (let i = k.size() - 1; i >= 0; i--) { const x = ctx.lookup(k.get(i)); if (x instanceof P.PDFDict && x.get(N('Subtype')) === N('Widget') && !onPage.has(k.get(i))) k.remove(i); } });
  const orders = new Map();                               // each lot of fields by the names they had: for the order totals are worked out in
  const lot = (o) => { const k = o.again ? o.page : o.doc; if (!orders.has(k)) orders.set(k, { doc: o.doc, by: new Map() }); return orders.get(k).by; };
  const taken = new Set(), late = [];
  for (const [r, o] of roots) {
    each(r, (d, q, name, own) => { if (own) lot(o).set(name, q); });
    const t = text(ctx.lookup(r).get(N('T')));
    if (o.doc === base && !o.again) { if (t != null) taken.add(t); } else late.push([r, o, t]);
  }
  const renamed = new Map();                              // per lot, so the boxes of one field stay one field
  for (const [r, o, t] of late) {
    if (t == null) continue;
    const by = lot(o); let names = renamed.get(by); if (!names) renamed.set(by, (names = { top: new Map(), full: new Map() }));
    let to = names.top.get(t);
    if (!to) { to = t; for (let k = 2; taken.has(to); k++) to = `${t}_${k}`; taken.add(to); names.top.set(t, to); }
    if (to === t) continue;
    each(r, (d, q, name) => names.full.set(name, to + name.slice(t.length)));
    ctx.lookup(r).set(N('T'), P.PDFHexString.fromText(to));
  }
  for (const [r, o] of late) {                            // their sums and scripts name other fields: by the new names
    const full = renamed.get(lot(o))?.full; if (!full?.size) continue;
    const fix = (v, k = 0) => {
      v = ctx.lookup(v); if (k > 8 || !(v instanceof P.PDFDict)) return;
      const js = v.get(N('JS')), t = text(js);
      if (t != null) { const n = t.replace(/(["'])((?:(?!\1)[^\\\n])+)\1/g, (m, q, w) => (full.has(w) ? q + full.get(w) + q : m)); if (n !== t) v.set(N('JS'), P.PDFHexString.fromText(n)); }
      for (const [key, x] of v.entries()) if (key !== N('Parent') && key !== N('P') && key !== N('JS')) { const y = ctx.lookup(x); if (y instanceof P.PDFDict && (k > 0 || key === N('AA') || key === N('A'))) fix(y, k + 1); }
    };
    each(r, (d) => fix(d));
  }
  for (const r of roots.keys()) fields.push(r);
  form.set(N('Fields'), fields);
  const docs = new Set([base, ...[...roots.values()].map((o) => o.doc)]), order = [];
  for (const doc of docs) {
    const af = doc.context.lookup(doc.catalog.get(N('AcroForm'))); if (!(af instanceof P.PDFDict)) continue;
    const copier = doc === out ? null : P.PDFObjectCopier.for(doc.context, ctx), copy = (v) => (copier ? copier.copy(v) : v);
    if (doc === base) for (const k of ['DA', 'Q']) { const v = af.get(N(k)); if (v) form.set(N(k), copy(v)); }
    if (String(doc.context.lookup(af.get(N('NeedAppearances')))) === 'true') form.set(N('NeedAppearances'), P.PDFBool.True);
    let dr = doc.context.lookup(af.get(N('DR')));
    if (dr instanceof P.PDFDict) {
      if (fontsOnly) { const c = dr.clone(doc.context); for (const k of c.keys()) if (k !== N('Font') && k !== N('Encoding')) c.delete(k); dr = c; }
      if (doc === base) form.set(N('DR'), copy(dr));
      else {                                              // the added file's own fonts, under another name when that is taken
        let mine = ctx.lookup(form.get(N('DR'))); if (!(mine instanceof P.PDFDict)) form.set(N('DR'), (mine = ctx.obj({})));
        let mf = ctx.lookup(mine.get(N('Font'))); if (!(mf instanceof P.PDFDict)) mine.set(N('Font'), (mf = ctx.obj({})));
        const fonts = doc.context.lookup(dr.get(N('Font'))), other = new Map(), face = (c, v) => { const d = c.lookup(v); return d instanceof P.PDFDict ? String(c.lookup(d.get(N('BaseFont')))) : ''; };
        if (fonts instanceof P.PDFDict) for (const [key, v] of fonts.entries()) {
          if (!mf.has(key)) { mf.set(key, copy(v)); continue; }
          if (face(ctx, mf.get(key)) === face(doc.context, v)) continue;
          const n0 = key.asString().replace(/^\//, ''); let k = 2; while (mf.has(N(n0 + '_' + k))) k++;
          mf.set(N(n0 + '_' + k), copy(v)); other.set('/' + n0, '/' + n0 + '_' + k);
        }
        if (other.size) for (const [r, o] of roots) if (o.doc === doc) each(r, (d) => { const t = text(d.get(N('DA'))); if (t) d.set(N('DA'), P.PDFString.of(t.replace(/\/[^\s/]+/g, (m) => other.get(m) || m))); });
      }
    }
    // the order totals are worked out in (Acrobat and the script sandbox only recalculate fields listed here):
    // the copies are new objects, so find each listed field again by its full name
    const co = doc.context.lookup(af.get(N('CO')));
    if (!(co instanceof P.PDFArray)) continue;
    const c = doc.context, fullName = (d) => {
      const parts = [];
      for (let k = 0; d instanceof P.PDFDict && k < 32; k++) { const t = c.lookup(d.get(N('T'))); if (t) parts.unshift(t.decodeText ? t.decodeText() : String(t)); d = c.lookup(d.get(N('Parent'))); }
      return parts.join('.');
    };
    const names = co.asArray().map((r) => fullName(c.lookup(r)));
    for (const o of orders.values()) if (o.doc === doc) for (const n of names) if (o.by.has(n)) order.push(o.by.get(n));
  }
  if (order.length) form.set(N('CO'), ctx.obj(order));
  out.catalog.set(N('AcroForm'), ctx.register(form));
}
// show a new clean copy of the document (page changes, or undoing them), keeping the zoom
async function loadBaseBytes(bytes, items) {
  const token = ++S.docToken;
  const pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise;
  if (token !== S.docToken) { closeDoc(pdf); return; }
  if (S.pdf) closeDoc(S.pdf);
  Object.assign(S, { pdf, baseBytes: bytes, items, selected: new Set(), dirty: true });
  S.nextId = Math.max(S.nextId, items.reduce((m, it) => Math.max(m, it.id || 0), 0) + 1);
  await buildPages();
  buildThumbs();
  setZoom(S.zoom);
  renderAllAnnots();
  updateTitle();
  if (S.list?.length) updateFileSwitcher();
  await loadFormFields();
}
async function restoreDocState(entry, pushTo) {
  pushTo.push({ doc: await currentBytes(), items: JSON.stringify(S.items), bm: JSON.stringify(S.bm), bmT: S.bmTouched, skip: [S.hf?.skip, S.wm?.skip] });
  if (entry.skip) [S.hf, S.wm].forEach((v, k) => { if (v) v.skip = entry.skip[k] || undefined; });
  const cur = currentPage();
  if (entry.bm !== undefined) { S.bm = JSON.parse(entry.bm); S.bmTouched = entry.bmT ?? true; }
  await loadBaseBytes(entry.doc, JSON.parse(entry.items));
  renderBookmarks();
  goToPage(Math.min(cur, S.pages.length - 1));
}

/* ============================== OCR: the words on scanned pages ============================== */
// Tesseract reads a picture of each page (in a worker, on this computer) and the words go into the PDF as
// invisible text lying exactly over the printed ones, as Adobe's "Recognize text" does: the page looks the
// same, but Find, selecting, copying and Edit text work. It becomes part of the file (Ctrl+Z takes it out).
const REDACT_OCR_KEY = 'quickpdf-redact-ocr', REDACT_KEEP_KEY = 'quickpdf-redact-keep';
const OCR = { worker: null, ready: null, jobs: new Map(), next: 1, running: false, cancel: false };
const OCR_MIN_CHARS = 10;                  // fewer letters than this on a page: it counts as a scan with no text yet
function ocrWorker() {
  if (OCR.ready) return OCR.ready;
  OCR.ready = (async () => {
    const [url, wasm, lang] = await Promise.all([blobUrl('ocr-worker.js', 'text/javascript'), resource('ocr.wasm'), resource('eng.traineddata')]);
    resCache.delete('ocr.wasm'); resCache.delete('eng.traineddata');     // the worker keeps its own copy
    const w = new Worker(url);
    w.onmessage = ({ data }) => {
      const j = OCR.jobs.get(data.id);
      if (!j) return;
      OCR.jobs.delete(data.id);
      if (data.error) j.fail(new Error(data.error)); else j.ok(data);
    };
    w.onerror = (e) => { e.preventDefault?.(); ocrStop(new Error(e.message || 'The text reader stopped')); };
    OCR.worker = w;
    await ocrCall({ init: true, wasm, lang }, [wasm.buffer, lang.buffer]);
    return w;
  })();
  OCR.ready.catch(() => ocrStop());
  return OCR.ready;
}
function ocrCall(msg, transfer = []) {
  const id = OCR.next++;
  return new Promise((ok, fail) => { OCR.jobs.set(id, { ok, fail }); OCR.worker.postMessage({ ...msg, id }, transfer); });
}
function ocrStop(err = new Error('cancelled')) {    // a page can't be interrupted half-way: the worker goes, and starts again next time
  OCR.worker?.terminate();
  OCR.worker = null; OCR.ready = null;
  for (const j of OCR.jobs.values()) j.fail(err);
  OCR.jobs.clear();
}
async function pageLetters(pi) { return (await pageFindText(pi)).s.replace(/\s/g, '').length; }
// a picture of page pi for the reader: 300 dpi, page furniture (fields, comments) left out, turned by rot
// Long straight lines and solid black bars confuse the reader: it takes a Redact box for a picture and drops the text
// beside it, and text touching a cell border is often skipped. So they are painted out of the picture the reader sees
// (never out of the page itself): anything dark running 0.45" or more across, and thin lines that long up and down.
// The sides of a table's cells are often shorter than that, and are read as [ | or, worse, as a 1 ("148.00" → "1148.00").
// They go too, when they run from one line across to another; a letter, a real [ or a | between words doesn't.
function ocrUnline(g, w, h, dpi) {
  const d = g.getImageData(0, 0, w, h), px = d.data, n = w * h;
  const L = Math.round(dpi * 0.45), T = Math.max(4, Math.round(dpi * 0.025));   // a line: 0.45" or longer, 0.025" or thinner
  const dark = new Uint8Array(n);
  for (let j = 0, i = 0; j < n; j++, i += 4) dark[j] = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11 < 235 ? 1 : 0;   // the faint edges of lines too
  const thick = (x, y, dx, dy, T) => {          // how far the dark goes across the line at (x, y), up to just over T
    let k = 1;
    for (let s = 1; s <= T + 1; s++) { const xx = x + dx * s, yy = y + dy * s; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !dark[yy * w + xx]) break; k++; }
    for (let s = 1; s <= T + 1; s++) { const xx = x - dx * s, yy = y - dy * s; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !dark[yy * w + xx]) break; k++; }
    return k;
  };
  const kill = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    let run = 0;
    for (let x = 0; x <= w; x++) {
      if (x < w && dark[y * w + x]) { run++; continue; }
      if (run >= L) kill.fill(1, y * w + x - run, y * w + x);   // across: rules, underlines and solid bars (Redact boxes) all go
      run = 0;
    }
  }
  const side = Math.round(dpi * 0.1), near = Math.max(2, Math.round(dpi * 0.01));   // a cell's side: 0.1" or longer, its ends on a line across
  const across = (x, y) => {                              // a line across at (x, y), or just above or below it
    for (let k = Math.max(0, y - near); k <= Math.min(h - 1, y + near); k++) if (kill[k * w + x] === 1) return true;
    return false;
  };
  for (let x = 0; x < w; x++) {
    let run = 0;
    for (let y = 0; y <= h; y++) {
      if (y < h && dark[y * w + x]) { run++; continue; }
      const cell = run >= side && across(x, y - run) && across(x, y - 1);
      if (run >= L || cell) {
        // thin at most places along it; where a line across meets it says nothing (a grid's lines cross everywhere)
        const y0 = y - run, max = cell ? Math.round(T * 2.2) : T;
        let thin = 0, seen = 0;
        for (let f = 0.1; f < 0.95; f += 0.1) {
          const yy = y0 + Math.floor(run * f);
          if (kill[yy * w + x] === 1) continue;
          seen++; if (thick(x, yy, 1, 0, max) <= max) thin++;
        }
        if (seen && thin >= seen * 0.75) for (let k = y0; k < y; k++) kill[k * w + x] ||= 2;
      }
      run = 0;
    }
  }
  // on a scan that isn't quite straight, slivers of the line's edges are left beside it: they go when they end within
  // a few dots (anything longer is a letter touching the line)
  const E = Math.max(2, Math.round(dpi * 0.012));
  const edge = (j, step, room) => {            // from the painted-out dot j, outwards
    let k = 1;
    while (k <= room && k <= E && dark[j + step * k] && !kill[j + step * k]) k++;
    if (k <= E) for (let m = 1; m < k; m++) kill[j + step * m] = 3;
  };
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j++) {
    if (kill[j] === 1) { edge(j, -w, y); edge(j, w, h - 1 - y); }
    else if (kill[j] === 2) { edge(j, -1, x); edge(j, 1, w - 1 - x); }
  }
  // dust: specks smaller than any full stop, with nothing dark round them, get read into the words beside them
  const D = Math.max(1, Math.floor(dpi * 0.007)), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && dark[y * w + x] && !kill[y * w + x];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y) || on(x - 1, y) || on(x, y - 1)) continue;          // a speck's top left dot
    let alone = true;
    for (let k = -1; k <= D && alone; k++) alone = !on(x + k, y - 1) && !on(x + k, y + D) && !on(x - 1, y + k) && !on(x + D, y + k);
    if (alone) for (let v = 0; v < D; v++) for (let u = 0; u < D; u++) if (on(x + u, y + v)) kill[(y + v) * w + x + u] = 4;
  }
  // filled with the paper's own shade: white on a greyish scan leaves ghosts of the boxes
  const tone = new Uint32Array(256); for (let i = 0; i < px.length; i += 4 * 7) tone[px[i + 1]]++;
  let paper = 255; for (let v = 200; v < 256; v++) if (tone[v] > tone[paper]) paper = v;
  let hit = 0;
  for (let j = 0, i = 0; j < n; j++, i += 4) if (kill[j]) { px[i] = px[i + 1] = px[i + 2] = paper; hit++; }
  if (hit) g.putImageData(d, 0, 0);
}
async function ocrPicture(pi, rot, dpi = 300) {       // pi: a page number here, or a page of another PDF
  const page = typeof pi === 'number' ? S.pages[pi].proxy : pi;
  const one = page.getViewport({ scale: 1 });
  const scale = (dpi / 72) * Math.min(1, 6000 / (Math.max(one.width, one.height) * dpi / 72), Math.sqrt(36e6 / (one.width * one.height * (dpi / 72) ** 2)));
  const vp = page.getViewport({ scale, rotation: (page.rotate + rot) % 360 });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d', { alpha: false });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  try {
    await page.render({ canvasContext: g, viewport: vp, annotationMode: S.pdfjs.AnnotationMode.DISABLE }).promise;
    ocrUnline(g, c.width, c.height, 72 * scale);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    return { png: new Uint8Array(await blob.arrayBuffer()), vp, dpi: Math.round(72 * scale) };
  } finally { c.width = c.height = 0; }
}
// Tesseract's table: lines (level 4) holding words (level 5), in picture pixels (times k)
function ocrLines(tsv, k = 1) {
  const lines = new Map();
  for (const row of tsv.split('\n')) {
    const c = row.split('\t');
    if (c.length < 12) continue;
    const key = c.slice(1, 5).join('.'), box = { x: c[6] * k, y: c[7] * k, w: c[8] * k, h: c[9] * k };
    if (c[0] === '4') lines.set(key, { ...box, words: [] });
    else if (c[0] === '5') {
      const t = c.slice(11).join(' ').trim();
      if (t && box.w > 0 && box.h > 0) lines.get(key)?.words.push({ ...box, t, conf: +c[10] });
    }
  }
  return [...lines.values()].filter((l) => l.words.length);
}
// A word of only marks is dust or a line, unless it is a separator (| / + - = …) the reader is sure of: as tall
// as the letters beside it and between two words with an ordinary space each side ("LOT | HEAT", "+0.002 / -0.000").
// Dust is a few dots high. A table border is often twice the height of the words, and always has a wide gap on
// one side (the cell's padding) or no word beside it at all.
const OCR_SEP = /^[|/\\+\-\u2013\u2014=±×%#<>]{1,2}$/;
function ocrSeparator(w, l) {
  const { t, conf, h } = w;
  if (!OCR_SEP.test(t) || conf < 50) return false;
  const k = l.words.indexOf(w), L = l.words[k - 1], R = l.words[k + 1];
  const real = (v) => v && /[\p{L}\p{N}]/u.test(v.t);
  if (!real(L) || !real(R)) return false;
  const hs = l.words.filter((w) => /[\p{L}\p{N}]/u.test(w.t) && !/[[\]|(){}]/.test(w.t)).map((w) => w.h).sort((a, b) => a - b);
  if (!hs.length) return false;
  const med = hs[(hs.length - 1) >> 1];       // plain words only: "[04" read with a cell's border is border-tall
  const gl = w.x - L.x - L.w, gr = R.x - w.x - w.w;
  return h >= med * 0.5 && h <= med * 1.6 && gl >= 0 && gr >= 0 && gl <= med && gr <= med;
}
// "lb" and "Ib" look the same in most fonts, and the reader nearly always picks Ib (or 1b). It's pounds where a
// weight would be: just after a number ("40 lb", "12.5 lbs", "40lb", "90 lb/ft") or in ft-lb and in-lb.
function ocrPounds(l) {
  const number = (v) => /^[~<>±$(]*\d[\d,./-]*$/.test(v.t);
  l.words.forEach((w, k) => {
    const p = l.words[k - 1];
    if (p && number(p) && w.x - p.x - p.w < Math.max(p.h, w.h)) w.t = w.t.replace(/^[I1|]b(?=s?(?:$|[.,;:)/-]))/, 'lb');
    w.t = w.t.replace(/(\d)Ib(?=s?(?:$|[.,;:)/-]))/, '$1lb').replace(/\b(ft|in)([-.\u00b7])[I1|]b(?=s?(?:$|[.,;:)/-]))/i, '$1$2lb');
  });
  return l;
}
function ocrKeep(lines) {                   // without dust, and without short bits the reader doubts
  return lines.map((l) => ({ ...l, words: l.words.filter((w) => {
    const { t, conf } = w;
    const specks = (!/[\p{L}\p{N}&]/u.test(t) && !ocrSeparator(w, l)) || (t.length === 1 && /\p{L}/u.test(t) && !/[aAI]/.test(t) && conf < 50);   // dust and lines read as | : i
    const unsure = conf < 20 && [...t.matchAll(/[\p{L}\p{N}]/gu)].length < 3;     // a doubtful real word still helps Find: keep it
    return !specks && !unsure;
  }) })).filter((l) => l.words.length).map(ocrPounds);
}
function ocrScore(lines) {                  // letters read with confidence: how well a way up worked
  let good = 0, all = 0, sum = 0;
  for (const l of lines) for (const w of l.words) { all += w.t.length; sum += w.conf * w.t.length; if (w.conf >= 70) good += w.t.length; }
  return { good, all, mean: all ? sum / all : 0, ok: good >= 40 && good >= all * 0.6 };
}
// A poor scan reads differently at different sizes (a faint t can come out as l, or vanish). A second
// reading at another size, word by word, keeps whichever the reader is surer of.
function ocrMerge(a, b) {
  const bw = b.flatMap((l) => l.words);
  const iou = (w, v) => {
    const ix = Math.max(0, Math.min(w.x + w.w, v.x + v.w) - Math.max(w.x, v.x)), iy = Math.max(0, Math.min(w.y + w.h, v.y + v.h) - Math.max(w.y, v.y));
    const i = ix * iy; return i / (w.w * w.h + v.w * v.h - i);
  };
  const closest = (w) => { let best = null, bo = 0; for (const v of bw) { const o = iou(w, v); if (o > bo) { bo = o; best = v; } } return [best, bo]; };
  const same = (w, v) => v.w < w.w * 1.25 && w.w < v.w * 1.25;
  const apart = (w) => {                     // two neighbouring words of the other reading that together fill w's box
    for (const l of b) for (let i = 0; i + 1 < l.words.length; i++) {
      const v = l.words[i], n = l.words[i + 1], y = Math.min(v.y, n.y);
      const u = { x: v.x, y, w: n.x + n.w - v.x, h: Math.max(v.y + v.h, n.y + n.h) - y };
      if (iou(w, u) > 0.6 && same(w, u) && Math.min(v.conf, n.conf) > w.conf + 5) return [{ ...v }, { ...n }];
    }
    return null;
  };
  for (const l of a) {
    for (let k = 0; k < l.words.length; k++) {
      const w = l.words[k];
      const [best, bo] = closest(w);
      // the same word, not one the other reading ran together with its neighbour ("Cr0.98" must not replace "0.98": "Cr Cr0.98")
      if (best && bo > 0.6 && same(w, best)) { if (best.conf > w.conf + 5) { w.t = best.t; w.conf = best.conf; } continue; }
      // this one is two words run together, which the other reading has apart and is surer of ("forvist:" → "for visit:")
      const two = w.conf < 50 && apart(w);
      if (two) { l.words.splice(k, 1, ...two); k++; continue; }
      // the other reading has this word and the one before as one, and both here are doubtful ("Si" 0 + "0.24" 0, read as "Si0.24" 91)
      const p = l.words[k - 1];
      if (!p) continue;
      const u = { x: Math.min(p.x, w.x), y: Math.min(p.y, w.y) }; u.w = Math.max(p.x + p.w, w.x + w.w) - u.x; u.h = Math.max(p.y + p.h, w.y + w.h) - u.y;
      const [ub, uo] = closest(u);
      if (ub && uo > 0.6 && same(u, ub) && p.conf < 30 && w.conf < 30 && ub.conf > Math.max(p.conf, w.conf) + 5) {
        l.words.splice(k - 1, 2, { ...u, t: ub.t, conf: ub.conf }); k--;
      }
    }
  }
}
async function ocrRead(pi, rot, dpi, k) {
  const pic = await ocrPicture(pi, rot, dpi);
  const { tsv } = await ocrCall({ png: pic.png, dpi: pic.dpi }, [pic.png.buffer]);
  return { raw: ocrLines(tsv, k ? k(pic.vp) : 1), vp: pic.vp };
}
async function ocrPage(pi) {
  let best = null;
  for (const rot of [0, 90, 270, 180]) {     // sideways or upside-down scans: try the other ways up when the first reads badly
    if (OCR.cancel) return best;
    const r = await ocrRead(pi, rot, 300), lines = ocrKeep(r.raw), score = ocrScore(lines);
    if (!best || score.good > best.score.good) best = { ...r, lines, score, rot };
    if (score.ok || (rot === 0 && score.all < 15)) break;      // fine, or next to nothing to read on this page
  }
  // a second reading for a poor page, or one with a number the reader doubts (a digit lost there matters most)
  const doubt = () => best.lines.some((l) => l.words.some((w) => /\d/.test(w.t) && w.conf < 50));
  if (best && !OCR.cancel && best.score.all >= 15 && (best.score.mean < 90 || doubt())) {
    const again = await ocrRead(pi, best.rot, 400, (vp) => best.vp.scale / vp.scale);
    ocrMerge(best.raw, again.raw);
    best.lines = ocrKeep(best.raw);
  }
  return best;
}
// the words as invisible text: each one placed over its picture and stretched to the same width
async function ocrWrite(bytes, results) {
  const P = PDFLib, N = P.PDFName.of;
  const doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  const font = await doc.embedFont(P.StandardFonts.Helvetica), chars = new Set(font.getCharacterSet());
  const SUBS = { 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl', '\u2212': '-', '\u2010': '-', '\u2011': '-' };
  const clean = (t) => [...t].map((ch) => SUBS[ch] ?? (chars.has(ch.codePointAt(0)) ? ch : '?')).join('');
  const pages = doc.getPages(), r2 = (v) => Math.round(v * 100) / 100;
  let words = 0;
  for (const [pi, { lines, vp }] of results) {
    const page = pages[pi];
    if (!page || !lines.length) continue;
    page.node.normalize();
    const fname = page.node.newFontDictionary('QPOCR', font.ref);
    const ops = [P.pushGraphicsState(), P.beginText(), P.setTextRenderingMode(P.TextRenderingMode.Invisible)];
    for (const L of lines) {
      const fsPx = L.h / 1.12, base = L.y + L.h - 0.2 * fsPx;   // Tesseract gives boxes, not baselines: a usual descender
      L.words.forEach((w, k) => {
        const text = clean(w.t);
        const p0 = vp.convertToPdfPoint(w.x, base), p1 = vp.convertToPdfPoint(w.x + w.w, base), pu = vp.convertToPdfPoint(w.x, base - fsPx);
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), size = Math.hypot(pu[0] - p0[0], pu[1] - p0[1]);
        const units = font.widthOfTextAtSize(text, 1);
        if (!len || !size || !units) return;
        const u = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len], v = [(pu[0] - p0[0]) / size, (pu[1] - p0[1]) / size];
        ops.push(P.setTextMatrix(r2(u[0]) || 0, r2(u[1]) || 0, r2(v[0]) || 0, r2(v[1]) || 0, r2(p0[0]), r2(p0[1])),
                 P.setFontAndSize(fname, r2(size)), P.setCharacterSqueeze(r2(100 * len / (size * units))),
                 P.showText(font.encodeText(k < L.words.length - 1 ? text + ' ' : text)));
        words++;
      });
    }
    ops.push(P.endText(), P.popGraphicsState());
    page.pushOperators(...ops);
  }
  if (!words) return { words: 0 };
  return { words, bytes: await doc.save({ useObjectStreams: false }) };
}
// The redacted copy's flat pages, read with OCR so Find and copy work on them again. It reads the
// picture, where the boxes are already solid: the covered words can't come back.
async function ocrRedacted(bytes, list, show) {
  if (!list.length || OCR.running) return { words: 0, bytes };
  const pdf = await S.pdfjs.getDocument(docParams(bytes.slice())).promise;
  Object.assign(OCR, { running: true, cancel: false });
  try {
    await ocrWorker();
    const results = new Map();
    for (let k = 0; k < list.length; k++) {
      if (OCR.cancel) throw new Error('cancelled');
      show(k, list[k]);
      const r = await ocrPage(await pdf.getPage(list[k] + 1));
      if (r) results.set(list[k], r);
    }
    const out = await ocrWrite(bytes, results);
    return out.words ? out : { words: 0, bytes };
  } finally { OCR.running = false; closeDoc(pdf); }
}
async function ocrPlan() {                   // how many pages have no text yet
  const scans = [];
  for (let pi = 0; pi < S.pages.length; pi++) if (await pageLetters(pi) < OCR_MIN_CHARS) scans.push(pi);
  return scans;
}
function openOcr() {
  if (!S.pdf) return;
  if (ORG.on || FORM.on) { status(`Finish ${ORG.on ? 'arranging pages' : 'preparing the form'} first (Done or Cancel at the top right), then use OCR.`, 6000); return; }
  if (OCR.running) return;
  const d = $('#dlg-ocr'), cur = currentPage(), pdf = S.pdf;
  let scans = null;
  $('#ocr-this-lbl').textContent = `This page only (page ${cur + 1})`;
  $('#ocr-scan-lbl').textContent = 'Scanned pages with no text yet (counting…)';
  d.querySelector('input[value="scan"]').checked = true;
  $('#ocr-choose').style.display = ''; $('#ocr-prog').style.display = 'none';
  $('#ocr-ok').style.display = ''; $('#ocr-ok').disabled = false; $('#ocr-cancel').textContent = 'Cancel';
  ocrPlan().then((s) => {
    if (S.pdf !== pdf) return;
    scans = s;
    const n = S.pages.length;
    $('#ocr-scan-lbl').textContent = !s.length ? 'Scanned pages with no text yet: none, every page already has text'
      : s.length === n ? (n === 1 ? 'The page (it has no text yet)' : `All ${n} pages (none has text yet)`) : `Scanned pages with no text yet: ${s.length} of ${n}`;
    if (!s.length) d.querySelector('input[value="this"]').checked = true;
  });
  ocrWorker().catch(() => {});                 // get the reader ready while the choice is made
  $('#ocr-ok').onclick = async () => {
    const which = d.querySelector('input[name="ocr-which"]:checked').value;
    if (which === 'scan' && !scans) { $('#ocr-scan-lbl').textContent = 'Scanned pages with no text yet (still counting…)'; scans = await ocrPlan(); }
    const list = which === 'all' ? S.pages.map((p, i) => i) : which === 'this' ? [cur] : scans;
    if (!list.length) { d.querySelector('input[value="this"]').checked = true; return; }
    runOcr(list, d);
  };
  $('#ocr-cancel').onclick = () => { if (OCR.running) { OCR.cancel = true; ocrStop(); } else d.close(); };
  d.oncancel = (e) => { if (OCR.running) { e.preventDefault(); OCR.cancel = true; ocrStop(); } };
  d.showModal();
}
async function runOcr(list, d) {
  const token = S.docToken, pdf = S.pdf, t0 = Date.now();
  const bar = $('#ocr-bar i'), msg = $('#ocr-msg');
  const show = (done, text) => { bar.style.width = (100 * done / list.length).toFixed(1) + '%'; msg.textContent = text; };
  Object.assign(OCR, { running: true, cancel: false });
  $('#ocr-choose').style.display = 'none'; $('#ocr-prog').style.display = ''; $('#ocr-ok').style.display = 'none';
  const results = new Map();
  let failed = null;
  try {
    show(0, 'Starting the text reader…');
    await ocrWorker();
    for (let k = 0; k < list.length; k++) {
      if (OCR.cancel) break;
      const left = k ? Math.round((Date.now() - t0) / k * (list.length - k) / 1000) : 0;
      show(k, `Reading page ${list[k] + 1}` + (list.length > 1 ? ` (${k + 1} of ${list.length})` : '') + '…' + (left > 5 ? ` about ${left < 90 ? left + ' s' : Math.round(left / 60) + ' min'} left` : ''));
      const r = await ocrPage(list[k]);
      if (r) results.set(list[k], r);
    }
  } catch (e) { if (!OCR.cancel) { failed = e; console.error(e); } }
  OCR.running = false;
  if (S.pdf !== pdf || token !== S.docToken) { d.close(); return; }    // the file was closed or changed meanwhile
  if (failed) { d.close(); alert('The text reader stopped:\n' + failed.message); return; }
  if (OCR.cancel && !results.size) { d.close(); status('OCR cancelled: nothing changed.', 4000); return; }
  show(list.length, 'Adding the text to the PDF…');
  try {
    const src = await currentBytes();
    const out = await ocrWrite(src, results);
    d.close();
    if (!out.words) { toast('No words found', 'These pages look blank or are pictures without text', 4000, true); return; }
    const undoEntry = { doc: src, items: JSON.stringify(S.items), bm: JSON.stringify(S.bm), bmT: S.bmTouched };
    const page = currentPage(), items = S.items;
    await loadBaseBytes(out.bytes, items);
    S.undo.push(undoEntry); S.redo = [];
    goToPage(page);
    const n = results.size;
    toast(`🔎 Text recognized on ${n} page${n === 1 ? '' : 's'}`, `${out.words} words · Find, select and copy now work${OCR.cancel ? ' (stopped early: the pages read so far)' : ''}`, 5000);
    status('OCR added the words as hidden text under the page pictures. Check names and numbers that matter: scans can be misread. Ctrl+Z takes it out; save to keep it.', 9000);
    if ($('#find').classList.contains('on') && $('#find-input').value) runFind($('#find-input').value);
  } catch (e) {
    d.close(); console.error(e);
    alert('Could not add the text to this PDF:\n' + e.message);
  }
}
async function ocrHint(token) {              // just opened a scan: say there's OCR
  const n = Math.min(3, S.pages.length);
  for (let pi = 0; pi < n; pi++) if (await pageLetters(pi) >= OCR_MIN_CHARS) return;
  if (token !== S.docToken) return;
  if (S.fromPictures) toast(`📄 Made a PDF from ${S.fromPictures === 1 ? 'the picture' : S.fromPictures + ' pictures'}`, 'OCR (top bar) reads the words · Save keeps it as a PDF', 6500);
  else if (S.list[S.listIdx]?.blank) return;            // New blank PDF: nothing on it to read
  else toast('This PDF looks like a scan', 'OCR (top bar) reads its words so you can find and copy them', 6000);
}

/* ============================== Compress: a smaller file size ============================== */
// Big PDFs are nearly always big pictures: scans and photos at far more detail than a screen or a printer
// needs. Each picture is scaled down to the chosen detail (dots per inch at full-page size) and saved as a
// JPEG at the chosen quality; qpdf then packs the rest tightly. Text, fields and drawings stay as they are.
const SHRINK_LEVELS = {
  light: { dpi: 200, q: 0.8, label: 'A little smaller', note: 'pictures stay sharp' },
  email: { dpi: 150, q: 0.7, label: 'Good for email', note: 'looks the same on screen and printed' },
  small: { dpi: 110, q: 0.55, label: 'Smaller', note: 'scanned text still easy to read' },
  tiny: { dpi: 80, q: 0.45, label: 'Smallest', note: 'pictures get soft; small print can blur' },
};
const fmtSize = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
async function inflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
function unpredictPng(raw, bpp, rowLen, h) {    // PNG row filters (PDF Predictor 10-15)
  const out = new Uint8Array(rowLen * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (rowLen + 1)], src = y * (rowLen + 1) + 1, o = y * rowLen;
    for (let x = 0; x < rowLen; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - rowLen + x] : 0, c = x >= bpp && y ? out[o - rowLen + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v;
    }
  }
  return out;
}
function imageColours(ctx, cs) {                // 1 (grey) or 3 (RGB) colour parts, or 0 for kinds left alone
  const P = PDFLib, N = P.PDFName.of;
  cs = ctx.lookup(cs);
  if (cs === N('DeviceGray')) return 1;
  if (cs === N('DeviceRGB')) return 3;
  if (cs instanceof P.PDFArray && cs.size()) {
    const kind = ctx.lookup(cs.get(0));
    if (kind === N('CalGray')) return 1;
    if (kind === N('CalRGB')) return 3;
    if (kind === N('ICCBased')) { const n = ctx.lookup(cs.get(1))?.dict?.lookup(N('N')); const v = n?.asNumber?.(); return v === 1 || v === 3 ? v : 0; }
  }
  return 0;
}
async function shrinkImages(doc, lvl, progress) {
  const P = PDFLib, N = P.PDFName.of, ctx = doc.context;
  const longest = Math.max(...doc.getPages().map((p) => { const { width, height } = p.getSize(); return Math.max(width, height); }));
  const maxDim = Math.round(lvl.dpi * longest / 72);   // a picture covering the biggest page at the chosen detail
  const images = [], masks = new Set();
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof P.PDFRawStream) || obj.dict.get(N('Subtype')) !== N('Image')) continue;
    images.push([ref, obj]);
    for (const k of ['SMask', 'Mask']) { const m = obj.dict.get(N(k)); if (m instanceof P.PDFRef) masks.add(m.tag); }
  }
  let changed = 0;
  for (let i = 0; i < images.length; i++) {
    progress(i, images.length);
    const [ref, s] = images[i], d = s.dict, num = (k) => d.lookup(N(k))?.asNumber?.();
    try {
      if (masks.has(ref.tag) || s.contents.length < 20000 || d.lookup(N('ImageMask')) === P.PDFBool.True || d.get(N('Decode')) ||
          d.lookup(N('Mask')) instanceof P.PDFArray || num('BitsPerComponent') !== 8) continue;
      let filter = d.lookup(N('Filter'));
      if (filter instanceof P.PDFArray) filter = filter.size() === 1 ? ctx.lookup(filter.get(0)) : null;
      const w = num('Width'), h = num('Height'), colours = imageColours(ctx, d.get(N('ColorSpace')));
      if (!w || !h || !colours || (filter !== undefined && filter !== N('DCTDecode') && filter !== N('FlateDecode'))) continue;   // none: plain pixels
      const f = Math.min(1, maxDim / Math.max(w, h)), nw = Math.max(1, Math.round(w * f)), nh = Math.max(1, Math.round(h * f));
      const opts = { resizeWidth: nw, resizeHeight: nh, resizeQuality: 'high' };
      let bmp;
      if (filter === N('DCTDecode')) bmp = await createImageBitmap(new Blob([s.contents], { type: 'image/jpeg' }), opts);
      else {
        let raw = filter ? await inflate(s.contents) : s.contents;
        const parms = ctx.lookup(d.get(N('DecodeParms'))), pred = parms?.lookup?.(N('Predictor'))?.asNumber?.() || 1;
        if (pred === 2) continue;                       // TIFF predictor: rare, left alone
        if (pred >= 10) raw = unpredictPng(raw, colours, w * colours, h);
        if (raw.length < w * h * colours) continue;
        const rgba = new Uint8ClampedArray(w * h * 4);
        for (let p = 0, q = 0; p < w * h; p++, q += colours) {
          rgba[p * 4] = raw[q]; rgba[p * 4 + 1] = raw[colours === 3 ? q + 1 : q]; rgba[p * 4 + 2] = raw[colours === 3 ? q + 2 : q]; rgba[p * 4 + 3] = 255;
        }
        bmp = await createImageBitmap(new ImageData(rgba, w, h), opts);
      }
      const c = document.createElement('canvas');
      c.width = nw; c.height = nh;
      const g = c.getContext('2d', { alpha: false });
      g.fillStyle = '#fff'; g.fillRect(0, 0, nw, nh); g.drawImage(bmp, 0, 0);
      bmp.close();
      const jpg = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', lvl.q))).arrayBuffer());
      c.width = c.height = 0;
      if (jpg.length > s.contents.length * 0.9) continue;          // not worth losing quality for
      const nd = ctx.obj({});
      for (const [k, v] of d.entries()) if (!['Filter', 'DecodeParms', 'Length', 'Width', 'Height', 'ColorSpace', 'BitsPerComponent'].includes(k.asString().slice(1))) nd.set(k, v);
      nd.set(N('Filter'), N('DCTDecode')); nd.set(N('Width'), P.PDFNumber.of(nw)); nd.set(N('Height'), P.PDFNumber.of(nh));
      nd.set(N('ColorSpace'), N('DeviceRGB')); nd.set(N('BitsPerComponent'), P.PDFNumber.of(8));
      ctx.assign(ref, P.PDFRawStream.of(nd, jpg));
      changed++;
    } catch (e) { console.warn('Left a picture as it was', e); }
    if (i % 4 === 3) await sleep(0);
  }
  return { images: images.length, changed };
}
async function shrinkBytes(src, lvl, progress) {
  const doc = await PDFLib.PDFDocument.load(src, { updateMetadata: false });
  const r = await shrinkImages(doc, lvl, progress);
  progress(1, 1, 'Packing the file…');
  let best = await doc.save({ useObjectStreams: true });
  try {                                          // qpdf: drops leftovers, packs the rest as tightly as it goes
    const q = await qpdf(['--object-streams=generate', '--recompress-flate', '--compression-level=9', '/in.pdf', '/out.pdf'], best);
    if (q.bytes && q.bytes.length < best.length) best = q.bytes;
  } catch (e) { console.warn(e); }
  return { ...r, bytes: best };
}
function openShrink() {
  if (!S.pdf) return;
  if (ORG.on || FORM.on) { status(`Finish ${ORG.on ? 'arranging pages' : 'preparing the form'} first (Done or Cancel at the top right), then compress.`, 6000); return; }
  const d = $('#dlg-shrink'), size = S.baseBytes.length;
  $('#sh-now').textContent = `This PDF is ${fmtSize(size)}.` + (size > 20e6 ? ' Outlook and Gmail take attachments up to about 20–25 MB.' : '');
  $('#sh-levels').innerHTML = Object.entries(SHRINK_LEVELS).map(([k, l]) =>
    `<label class="sh-opt"><input type="radio" name="sh-level" value="${k}"${k === 'email' ? ' checked' : ''}> <span><b>${l.label}</b> <span class="sh-hint">${l.note}</span></span></label>`).join('');
  $('#sh-choose').style.display = ''; $('#sh-prog').style.display = 'none'; $('#sh-ok').style.display = ''; $('#sh-cancel').disabled = false;
  $('#sh-ok').onclick = () => runShrink(d, SHRINK_LEVELS[d.querySelector('input[name="sh-level"]:checked').value]);
  $('#sh-cancel').onclick = () => d.close();
  d.oncancel = (e) => { if ($('#sh-cancel').disabled) e.preventDefault(); };
  d.showModal();
}
async function runShrink(d, lvl) {
  const token = S.docToken, pdf = S.pdf, bar = $('#sh-bar i'), msg = $('#sh-msg');
  $('#sh-choose').style.display = 'none'; $('#sh-prog').style.display = ''; $('#sh-ok').style.display = 'none'; $('#sh-cancel').disabled = true;
  const progress = (i, n, text) => { bar.style.width = (100 * i / Math.max(1, n)).toFixed(1) + '%'; msg.textContent = text || `Compressing pictures… ${i + 1} of ${n}`; };
  progress(0, 1, 'Looking at the pictures…');
  try {
    const src = await currentBytes(), before = S.baseBytes.length;
    const r = await shrinkBytes(src, lvl, progress);
    d.close();
    if (S.pdf !== pdf || token !== S.docToken) return;
    if (before - r.bytes.length < Math.max(before * 0.05, 50e3)) {      // a few percent or a few KB: not worth a change
      toast('Already about as small as it gets', r.images ? 'its pictures are already compact' : 'it has no big pictures to compress', 4500, true);
      return;
    }
    const undoEntry = { doc: src, items: JSON.stringify(S.items), bm: JSON.stringify(S.bm), bmT: S.bmTouched };
    const page = currentPage();
    await loadBaseBytes(r.bytes, S.items);
    S.undo.push(undoEntry); S.redo = [];
    goToPage(page);
    toast(`${fmtSize(before)} → ${fmtSize(r.bytes.length)}`, `${Math.round(100 - 100 * r.bytes.length / before)}% smaller · ${r.changed} picture${r.changed === 1 ? '' : 's'} compressed`, 6000);
    status('Look over the pages: Ctrl+Z puts the full quality back. Save as keeps the original file as it was.', 10000);
  } catch (e) {
    d.close(); console.error(e);
    alert('Could not compress this PDF:\n' + e.message);
  }
}

/* ============================== Export: pages as pictures, or the text ============================== */
// Pictures are drawn from the file as it would be saved (markups, header & footer and form answers in),
// the same way Print draws them. Several pictures go into a folder you pick, or one ZIP file. Text comes
// from the PDF's own text (or the OCR text), line by line, for pasting into an email or document.
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipFiles(files) {                       // [{ name, bytes }] -> a ZIP (stored: pictures don't compress further)
  const enc = new TextEncoder(), parts = [], dir = [];
  let off = 0;
  const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)), dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate());
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const h = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dt, 2], [12, dd, 2], [14, crc, 4], [18, n, 4], [22, n, 4], [26, name.length, 2], [28, 0, 2]]
      .forEach(([o, v, s]) => (s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
    const c = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dt, 2], [14, dd, 2], [16, crc, 4], [20, n, 4], [24, n, 4], [28, name.length, 2],
     [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, s]) => (s === 4 ? c.setUint32(o, v, true) : c.setUint16(o, v, true)));
    parts.push(new Uint8Array(h.buffer), name, f.bytes); dir.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + n;
  }
  const size = dir.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, off, 4]].forEach(([o, v, s]) => (s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true)));
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
async function saveBlob(blob, name, desc, mime, ext) {   // Save dialog where Edge has one, else Downloads; false if cancelled
  if (window.showSaveFilePicker) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: desc, accept: { [mime]: [ext] } }] });
      await writeFile(h, blob);
      return h.name;
    } catch (e) {
      if (e.name === 'AbortError') return false;
      if (e.name === 'QuotaExceededError' || e.name === 'NoModificationAllowedError' || e.name === 'NotReadableError') { alert(saveError(e, 'Not saved')); return false; }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return name + ' (to your Downloads folder)';
}
// one page's text, a line per line. hide: boxes (PDF space) whose letters are left out (Whiteout, Redact);
// edits: [box, new words] for edited lines, whose words take the old ones' place, so the reading order stays the same
async function pageText(pdf, i, hide = [], edits = []) {
  const tc = await (await pdf.getPage(i + 1)).getTextContent();
  const inBox = (r, x, y) => x >= r[0] - 1 && x <= r[2] + 1 && y >= r[1] - 1 && y <= r[3] + 1;
  const used = new Set();
  let s = '';
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    const m = it.transform, h = Math.hypot(m[2], m[3]) || 1, n = Math.max(1, it.str.length), sc = Math.hypot(m[0], m[1]) || 1;
    const ux = m[0] / sc, uy = m[1] / sc, cw = (it.width || 0) / n;
    const at = (d) => [m[4] + ux * d - uy * h * 0.35, m[5] + uy * d + ux * h * 0.35];
    let str = it.str;
    if (edits.length && str.trim()) {
      const e = edits.findIndex(([r]) => inBox(r, ...at((it.width || 0) / 2)));
      if (e >= 0) { str = used.has(e) ? '' : edits[e][1]; used.add(e); }
    }
    if (hide.length && str === it.str && str.trim()) {
      str = [...str].map((ch, k) => (hide.some((r) => inBox(r, ...at(cw * (k + 0.5)))) ? '' : ch)).join('');
    }
    s += str; if (it.hasEOL) s += '\n';
  }
  return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const baseName = () => (S.fileName || 'document.pdf').replace(/\.pdf$/i, '');
function openExport() {
  if (!S.pdf) return;
  if (ORG.on || FORM.on) { status(`Finish ${ORG.on ? 'arranging pages' : 'preparing the form'} first (Done or Cancel at the top right), then export.`, 6000); return; }
  const d = $('#dlg-export'), n = S.pages.length, cur = currentPage();
  $('#ex-this-lbl').textContent = `This page (page ${cur + 1})`;
  $('#ex-all-lbl').textContent = n === 1 ? 'The page' : `All ${n} pages`;
  d.querySelector('input[name="ex-pages"][value="this"]').checked = true;
  $('#ex-list').value = ''; $('#ex-err').textContent = '';
  const which = () => d.querySelector('input[name="ex-kind"]:checked').value;
  const pages = () => {
    const w = d.querySelector('input[name="ex-pages"]:checked').value;
    if (w === 'this') return [cur];
    if (w === 'all') return S.pages.map((p, i) => i);
    const r = parsePages($('#ex-list').value, n);
    return r instanceof Set ? [...r].sort((a, b) => a - b) : r;
  };
  const refresh = () => {
    const pics = which() !== 'text', list = pages();
    $('#ex-pic-opts').style.display = pics ? '' : 'none';
    $('#ex-copy').disabled = pics && (!Array.isArray(list) || list.length !== 1);
    $('#ex-copy').title = $('#ex-copy').disabled ? 'Copy works with one page at a time' : pics ? 'Copy the picture, to paste into an email or document (Ctrl+V)' : 'Copy the text, to paste anywhere (Ctrl+V)';
    $('#ex-err').textContent = '';
  };
  d.oninput = (e) => { if (e.target.id === 'ex-list') d.querySelector('input[name="ex-pages"][value="list"]').checked = true; refresh(); };
  refresh();
  const go = async (copy) => {
    const list = pages();
    if (!Array.isArray(list)) { $('#ex-err').textContent = list || 'Type the pages, e.g. 1-3, 5'; return; }
    if (!list.length) { $('#ex-err').textContent = 'Type the pages, e.g. 1-3, 5'; return; }
    const kind = which(), opts = { dpi: +$('#ex-dpi').value, marks: $('#ex-marks').checked };
    d.close();
    if (S.lock?.perms && !S.lock.owner && !S.lock.perms.extract && !(await askOwner('copying its text and pictures'))) return;
    if (kind === 'text') exportText(list, copy); else exportPictures(list, kind, opts, copy);
  };
  $('#ex-save').onclick = () => go(false);
  $('#ex-copy').onclick = () => go(true);
  $('#ex-cancel').onclick = () => d.close();
  d.showModal();
}
async function exportText(list, copy) {
  busy(true, 'Getting the text…');
  let txt = '';
  try {
    // the text as the page shows it: edited lines with their new words, words under Whiteout/Redact boxes left out,
    // and the text boxes you added after the page's own text
    const parts = [];
    for (const i of list) {
      const inv = invert(S.pages[i].transform);
      const box = (b) => {
        const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => apply6(inv, x, y));
        return [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
      };
      const mine = S.items.filter((it) => it.page === i);
      const hide = mine.filter((it) => it.kind === 'redact' || it.kind === 'whiteout').map(box);
      const edits = mine.filter((it) => it.kind === 'text' && it.cover).map((it) => [box(it.cover), it.text]);
      let t = await pageText(S.pdf, i, hide, edits);
      const added = mine.filter((it) => (it.kind === 'text' && !it.cover && it.text.trim()) || (it.kind === 'bubble' && it.text?.trim())).sort((a, b) => a.y - b.y || a.x - b.x);
      if (added.length) t += (t ? '\n\n' : '') + added.map((it) => it.text).join('\n');
      parts.push(list.length > 1 ? `--- Page ${i + 1} ---\n${t}` : t);
    }
    txt = parts.join('\n\n');
  } catch (e) { busy(false); alert('Could not get the text:\n' + e.message); return; }
  busy(false);
  if (!txt.replace(/---.*---/g, '').trim()) { toast('No text on ' + (list.length > 1 ? 'these pages' : 'this page'), 'It looks like a scan: OCR (top bar) reads its words first', 5500, true); return; }
  if (copy) {
    try { await navigator.clipboard.writeText(txt); toast('📋 Text copied', `${txt.length.toLocaleString()} characters · paste with Ctrl+V`, 3500); }
    catch (e) { alert('Could not copy:\n' + e.message); }
    return;
  }
  const name = `${baseName()}${list.length === 1 ? ` - page ${list[0] + 1}` : ''}.txt`;
  const where = await saveBlob(new Blob(['\ufeff' + txt.replace(/\n/g, '\r\n')], { type: 'text/plain' }), name, 'Text', 'text/plain', '.txt');
  if (where) toast('✓ Text saved', where, 4000);
}
async function exportPictures(list, kind, { dpi, marks }, copy) {
  const jpg = kind === 'jpg', mime = jpg ? 'image/jpeg' : 'image/png', ext = jpg ? '.jpg' : '.png';
  let pdf = null, own = false;
  const shots = [];
  busy(true, 'Preparing…');
  try {
    // without markups, the page's content changes still show: edited words, Whiteout and Redact boxes
    const content = (it) => it.kind === 'redact' || it.kind === 'whiteout' || (it.kind === 'text' && it.cover);
    if (marks && (S.items.some((it) => it.kind !== 'note') || S.hf || S.wm)) { pdf = await S.pdfjs.getDocument(docParams(await buildPdf({ notes: false }))).promise; own = true; }
    else if (!marks && S.items.some(content)) {
      const keep = { items: S.items, hf: S.hf, wm: S.wm };
      let bytes;
      try { S.items = keep.items.filter(content); S.hf = null; S.wm = null; bytes = await buildPdf({ notes: false }); } finally { S.items = keep.items; S.hf = keep.hf; S.wm = keep.wm; }
      pdf = await S.pdfjs.getDocument(docParams(bytes)).promise; own = true;
    } else pdf = S.pdf;
    for (const [k, i] of list.entries()) {
      busy(true, list.length > 1 ? `Drawing page ${i + 1} (${k + 1} of ${list.length})…` : 'Drawing the page…');
      const page = await pdf.getPage(i + 1), one = page.getViewport({ scale: 1 });
      const scale = Math.min(dpi / 72, Math.sqrt(40e6 / (one.width * one.height)));     // very big pages: kept under 40 million dots
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      const g = c.getContext('2d', { alpha: false });
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp, intent: 'print', annotationMode: S.pdfjs.AnnotationMode.ENABLE_STORAGE }).promise;
      const blob = copy ? await new Promise((ok) => c.toBlob(ok, 'image/png')) : await new Promise((ok) => c.toBlob(ok, mime, 0.9));
      shots.push({ name: `${baseName()} - page ${String(i + 1).padStart(String(S.pages.length).length, '0')}${ext}`, blob });
      c.width = c.height = 0;
    }
  } catch (e) {
    busy(false); console.error(e);
    alert('Could not make the pictures:\n' + e.message);
    return;
  } finally { if (own && pdf) closeDoc(pdf); }
  busy(false);
  if (copy) {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': shots[0].blob })]); toast('📋 Picture copied', 'paste it into an email or document with Ctrl+V', 3500); }
    catch (e) { alert('Could not copy the picture:\n' + e.message); }
    return;
  }
  if (shots.length === 1) {
    const where = await saveBlob(shots[0].blob, shots[0].name, jpg ? 'JPG picture' : 'PNG picture', mime, ext);
    if (where) toast('✓ Picture saved', where, 4000);
    return;
  }
  if (window.showDirectoryPicker) {               // several: into a folder of your choice
    let dir = null;
    try { dir = await window.showDirectoryPicker({ id: 'quickpdf-export', mode: 'readwrite' }); }
    catch (e) { if (e.name === 'AbortError') return; }
    if (dir) {
      try {
        for (const s of shots) await writeFile(await dir.getFileHandle(s.name, { create: true }), s.blob);
        toast(`✓ ${shots.length} pictures saved`, `in the folder ${dir.name}`, 4500);
        return;
      } catch (e) { console.warn(e); }
    }
  }
  const zip = zipFiles(await Promise.all(shots.map(async (s) => ({ name: s.name, bytes: new Uint8Array(await s.blob.arrayBuffer()) }))));
  const where = await saveBlob(zip, `${baseName()} - pages.zip`, 'ZIP file', 'application/zip', '.zip');
  if (where) toast(`✓ ${shots.length} pictures saved`, where, 4500);
}

/* ============================== Compare two versions ============================== */
// The words of both files are lined up (the same way programs compare text: the longest run of words they
// share), and what is left over is a change: red where it is only in this file, green where it is only in
// the other. The two files sit side by side, scrolling together, with a list of the changes to step through.
const CMP = { on: false, pdfA: null, pdfB: null, nameA: '', nameB: '', A: [], B: [], changes: [], cur: -1, obs: null, sync: true, lock: false };
const cmpCharW = (() => {                       // letters' widths relative to each other (an i is narrower than an M)
  let g = null; const cache = new Map();
  return (ch) => {
    if (!cache.has(ch)) { g ||= Object.assign(document.createElement('canvas').getContext('2d'), { font: '100px Helvetica, Arial, sans-serif' }); cache.set(ch, g.measureText(ch).width || 50); }
    return cache.get(ch);
  };
})();
async function docWords(pdf, progress) {        // every word: { t, page, box: [x0, y0, x1, y1] in PDF units }
  const words = [];
  for (let p = 0; p < pdf.numPages; p++) {
    progress?.(p, pdf.numPages);
    const tc = await (await pdf.getPage(p + 1)).getTextContent();
    let cur = null;
    const end = () => { if (cur) words.push(cur); cur = null; };
    for (const it of tc.items) {
      if (typeof it.str !== 'string' || !it.str) { if (it.hasEOL) end(); continue; }
      const [a, b, c, d, e, f] = it.transform, n = it.str.length;
      const sx = Math.hypot(a, b) || 1, h = Math.hypot(c, d) || it.height || 10;
      const ux = a / sx, uy = b / sx, vx = c / h, vy = d / h;
      const cw = [...it.str].map(cmpCharW), total = cw.reduce((t, v) => t + v, 0) || 1;
      let run = 0;
      for (let k = 0; k < n; k++) {
        const ch = it.str[k], x0 = it.width * run / total;
        run += cw[k] ?? 0;
        const x1 = it.width * run / total;
        if (/\s/.test(ch)) { end(); continue; }
        const pts = [[x0, -0.22 * h], [x1, -0.22 * h], [x0, 0.88 * h], [x1, 0.88 * h]].map(([x, y]) => [e + ux * x + vx * y, f + uy * x + vy * y]);
        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
        const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const sx0 = e + ux * x0, sy0 = f + uy * x0;
        if (cur && Math.hypot(sx0 - cur.ex, sy0 - cur.ey) > 0.3 * h) end();   // a gap with no space in the text: a new word
        if (!cur) cur = { t: '', page: p, box };
        else cur.box = [Math.min(cur.box[0], box[0]), Math.min(cur.box[1], box[1]), Math.max(cur.box[2], box[2]), Math.max(cur.box[3], box[3])];
        cur.t += ch; cur.ex = e + ux * x1; cur.ey = f + uy * x1;
      }
      if (it.hasEOL) end();
    }
    end();
  }
  return words;
}
// Myers' difference: the shortest list of words to take out and put in. null when the files are too different.
function diffWords(A, B, maxD = 3000) {
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const a = A.slice(pre, A.length - suf), b = B.slice(pre, B.length - suf), n = a.length, m = b.length, MAX = n + m;
  const ops = [];                                  // from the end backwards: 'e' same, 'd' only in A, 'i' only in B
  if (n || m) {
    const V = new Int32Array(2 * MAX + 3), trace = [];
    let D = -1;
    outer: for (let d = 0; d <= Math.min(MAX, maxD); d++) {
      trace.push(V.slice(MAX + 1 - d, MAX + 1 + d + 1));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && V[MAX + 1 + k - 1] < V[MAX + 1 + k + 1]) ? V[MAX + 1 + k + 1] : V[MAX + 1 + k - 1] + 1, y = x - k;
        while (x < n && y < m && a[x] === b[y]) { x++; y++; }
        V[MAX + 1 + k] = x;
        if (x >= n && y >= m) { D = d; break outer; }
      }
    }
    if (D < 0) return null;
    let x = n, y = m;
    for (let d = D; d > 0; d--) {
      const vp = trace[d], get = (k) => vp[k + d], k = x - y;
      const pk = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1, px = get(pk), py = px - pk;
      while (x > px + (pk === k - 1 ? 1 : 0) && y > py + (pk === k + 1 ? 1 : 0)) { ops.push('e'); x--; y--; }
      if (pk === k + 1) { ops.push('i'); y--; } else { ops.push('d'); x--; }
    }
    while (x > 0 && y > 0) { ops.push('e'); x--; y--; }
  }
  const script = [...Array(pre).fill('e'), ...ops.reverse(), ...Array(suf).fill('e')];
  const hunks = [];                                // { a: [indexes], b: [indexes], atA, atB }: where each change sits
  let i = 0, j = 0, h = null;
  for (const op of script) {
    if (op === 'e') { if (h) hunks.push(h); h = null; i++; j++; continue; }
    h ||= { a: [], b: [], atA: i, atB: j };
    if (op === 'd') h.a.push(i++); else h.b.push(j++);
  }
  if (h) hunks.push(h);
  return hunks;
}
function openCompare() {
  if (!S.pdf) return;
  if (ORG.on || FORM.on) { status(`Finish ${ORG.on ? 'arranging pages' : 'preparing the form'} first (Done or Cancel at the top right), then compare.`, 6000); return; }
  const others = (S.list || []).map((e, i) => [e, i]).filter(([, i]) => i !== S.listIdx);
  if (!others.length) { cmpPickFile(); return; }
  const d = $('#dlg-cmp');
  $('#cmp-files').innerHTML = others.map(([e, i]) => `<button data-i="${i}">${eico('page')}${esc(e.name)}</button>`).join('');
  $('#cmp-files').onclick = async (ev) => {
    const b = ev.target.closest('[data-i]');
    if (!b) return;
    d.close();
    const e = S.list[+b.dataset.i];
    try { startCompare(e.handle ? await e.handle.getFile() : e.file); } catch (err) { alert('Could not read ' + e.name + ':\n' + err.message); }
  };
  $('#cmp-pick').onclick = () => { d.close(); cmpPickFile(); };
  $('#cmp-cancel').onclick = () => d.close();
  d.showModal();
}
async function cmpPickFile() {
  if (window.showOpenFilePicker) {
    try { const [h] = await window.showOpenFilePicker({ id: 'quickpdf-compare', types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); startCompare(await h.getFile()); }
    catch (e) { if (e.name !== 'AbortError') console.warn(e); }
    return;
  }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/pdf,.pdf';
  inp.onchange = () => inp.files[0] && startCompare(inp.files[0]);
  inp.click();
}
async function startCompare(file) {
  busy(true, 'Opening ' + file.name + '…');
  let pdfB = null;
  try {
    let bytes = new Uint8Array(await file.arrayBuffer());
    if (looksEncrypted(bytes)) { const u = await unlockPdf(bytes, file.name); busy(true, 'Opening…'); if (!u) return; bytes = u.bytes; }
    pdfB = await S.pdfjs.getDocument(docParams(bytes)).promise;
    const A = await docWords(S.pdf, (p, n) => busy(true, `Reading this file… page ${p + 1} of ${n}`));
    const B = await docWords(pdfB, (p, n) => busy(true, `Reading ${file.name}… page ${p + 1} of ${n}`));
    busy(false);
    const scan = A.length < 5 ? (S.fileName || 'This file') : B.length < 5 ? file.name : '';
    if (scan) { closeDoc(pdfB); alert(`${scan} has no text to compare: it looks like a scan.\n\nOpen it and use OCR (top bar) to read its words, save it, then compare again.`); return; }
    busy(true, 'Comparing…'); await sleep(0);
    const hunks = diffWords(A.map((w) => w.t), B.map((w) => w.t));
    busy(false);
    Object.assign(CMP, { pdfA: S.pdf, pdfB, nameA: S.fileName || 'This file', nameB: file.name, A, B, cur: -1, changes: hunks || [], tooMany: !hunks });
    showCompare();
  } catch (e) {
    busy(false); if (pdfB) closeDoc(pdfB); console.error(e);
    alert('Could not compare:\n' + (e?.name === 'PasswordException' ? 'it is password protected' : e.message));
  } finally { busy(false); }
}
const cmpSnip = (words, idx) => { const t = idx.map((i) => words[i].t).join(' '); return t.length > 70 ? t.slice(0, 67) + '…' : t; };
function mergeBoxes(words, idx) {                // a box per run of words on one line (and page)
  const out = [];
  for (const i of idx) {
    const w = words[i], last = out.at(-1), bh = w.box[3] - w.box[1];
    if (last && last.page === w.page && Math.abs(last.box[1] - w.box[1]) < bh * 0.5 && w.box[0] - last.box[2] < bh * 1.5 && w.box[0] >= last.box[0] - 1) {
      last.box = [Math.min(last.box[0], w.box[0]), Math.min(last.box[1], w.box[1]), Math.max(last.box[2], w.box[2]), Math.max(last.box[3], w.box[3])];
    } else out.push({ page: w.page, box: [...w.box] });
  }
  return out;
}
function caretAt(words, at, other) {           // where a word is missing on this side: a thin mark after the word before
  const w = words[at - 1] || words[at];
  if (!w) return null;
  const h = w.box[3] - w.box[1], x = words[at - 1] ? w.box[2] + h * 0.1 : w.box[0] - h * 0.25;
  return { page: w.page, box: [x, w.box[1], x + Math.max(1.5, h * 0.12), w.box[3]], caret: true };
}
async function showCompare() {
  CMP.on = true;
  document.body.classList.add('comparing');
  const el = $('#cmp');
  el.classList.add('on');
  $('#cmp-name-a').textContent = CMP.nameA; $('#cmp-name-b').textContent = CMP.nameB;
  $('#cmp-name-a').title = CMP.nameA; $('#cmp-name-b').title = CMP.nameB;
  $('#cmp-sync').checked = CMP.sync;
  CMP.marks = CMP.changes.map((h, n) => ({
    n, a: h.a.length ? mergeBoxes(CMP.A, h.a) : [caretAt(CMP.A, h.atA)].filter(Boolean),
    b: h.b.length ? mergeBoxes(CMP.B, h.b) : [caretAt(CMP.B, h.atB)].filter(Boolean),
  }));
  const n = CMP.changes.length;
  $('#cmp-count').textContent = CMP.tooMany ? 'Too different to compare word by word' : n ? `${n} change${n === 1 ? '' : 's'}` : 'No differences in the text';
  $('#cmp-list').innerHTML = CMP.tooMany ? '<p class="cmp-none">These files share too little text to line up: they look like different documents.</p>'
    : !n ? '<p class="cmp-none">✓ The text is the same in both files.<br><span>Pictures, drawings, signatures and layout aren\'t compared.</span></p>'
    : CMP.changes.map((h, i) => {
      const pa = CMP.marks[i].a[0]?.page, pb = CMP.marks[i].b[0]?.page;
      const kind = h.a.length && h.b.length ? 'Changed' : h.a.length ? 'Removed' : 'Added';
      const where = pa === pb || pb === undefined ? `p.${(pa ?? pb) + 1}` : pa === undefined ? `p.${pb + 1}` : `p.${pa + 1} / ${pb + 1}`;
      const body = kind === 'Changed' ? `<s>${esc(cmpSnip(CMP.A, h.a))}</s> → <ins>${esc(cmpSnip(CMP.B, h.b))}</ins>`
        : kind === 'Removed' ? `<s>${esc(cmpSnip(CMP.A, h.a))}</s>` : `<ins>${esc(cmpSnip(CMP.B, h.b))}</ins>`;
      return `<button class="cmp-item" data-n="${i}"><span class="cmp-k ${kind.toLowerCase()}">${kind}</span><span class="cmp-p">${where}</span><span class="cmp-t">${body}</span></button>`;
    }).join('');
  await Promise.all([cmpBuildCol($('#cmp-a'), CMP.pdfA, 'a'), cmpBuildCol($('#cmp-b'), CMP.pdfB, 'b')]);
  if (n && !CMP.tooMany) cmpSelect(0);
}
async function cmpBuildCol(col, pdf, side) {
  col.innerHTML = '';
  const pages = [];
  for (let p = 0; p < pdf.numPages; p++) {
    const page = await pdf.getPage(p + 1), vp = page.getViewport({ scale: 1 });
    const div = document.createElement('div');
    div.className = 'cmp-page'; div.dataset.p = p; div.style.aspectRatio = `${vp.width} / ${vp.height}`;
    let marks = '';
    for (const m of CMP.marks) for (const r of m[side]) {
      if (r.page !== p) continue;
      const [x0, y0] = vp.convertToViewportPoint(r.box[0], r.box[1]), [x1, y1] = vp.convertToViewportPoint(r.box[2], r.box[3]), l = Math.min(x0, x1), t = Math.min(y0, y1);
      marks += `<i class="cmp-m ${side}${r.caret ? ' caret' : ''}" data-n="${m.n}" style="left:${(100 * l / vp.width).toFixed(3)}%;top:${(100 * t / vp.height).toFixed(3)}%;` +
               `width:${(100 * Math.abs(x1 - x0) / vp.width).toFixed(3)}%;height:${(100 * Math.abs(y1 - y0) / vp.height).toFixed(3)}%"></i>`;
    }
    div.innerHTML = `<canvas></canvas>${marks}<span class="cmp-pn">${p + 1}</span>`;
    col.appendChild(div);
    pages.push(div);
  }
  CMP.obs ||= new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) cmpDraw(e.target); }, { rootMargin: '600px 0px' });
  pages.forEach((d) => CMP.obs.observe(d));
}
async function cmpDraw(div) {
  if (div.dataset.drawn) return;
  div.dataset.drawn = '1';
  const pdf = div.parentElement.id === 'cmp-a' ? CMP.pdfA : CMP.pdfB;
  try {
    const page = await pdf.getPage(+div.dataset.p + 1), one = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(4, div.clientWidth * (window.devicePixelRatio || 1) / one.width) });
    const c = div.querySelector('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    await page.render({ canvasContext: c.getContext('2d', { alpha: false }), viewport: vp, annotationMode: S.pdfjs.AnnotationMode.ENABLE }).promise;
  } catch (e) { if (CMP.on) console.warn(e); }
}
function cmpSelect(n, scroll = true) {
  if (!CMP.changes.length) return;
  CMP.cur = (n + CMP.changes.length) % CMP.changes.length;
  document.querySelectorAll('#cmp .cmp-m.cur, #cmp .cmp-item.cur').forEach((e) => e.classList.remove('cur'));
  document.querySelectorAll(`#cmp [data-n="${CMP.cur}"]`).forEach((e) => e.classList.add('cur'));
  $(`#cmp-list [data-n="${CMP.cur}"]`)?.scrollIntoView({ block: 'nearest' });
  $('#cmp-count').textContent = `${CMP.cur + 1} of ${CMP.changes.length} change${CMP.changes.length === 1 ? '' : 's'}`;
  if (!scroll) return;
  CMP.lock = true;                                 // both sides go to the change, not to each other
  for (const side of ['a', 'b']) {
    const m = $(`#cmp-${side} .cmp-m[data-n="${CMP.cur}"]`), col = $(`#cmp-${side}`);
    if (!m) continue;
    const r = m.getBoundingClientRect(), cr = col.getBoundingClientRect();
    col.scrollTop += r.top - cr.top - col.clientHeight * 0.35;
  }
  setTimeout(() => { CMP.lock = false; }, 120);
}
function cmpScrolled(from) {                    // scrolling one side moves the other to the same page and spot
  if (!CMP.sync || CMP.lock) return;
  const to = from.id === 'cmp-a' ? $('#cmp-b') : $('#cmp-a');
  const fp = [...from.children], tp = [...to.children];
  const top = from.scrollTop, cur = fp.findLast((d) => d.offsetTop <= top + 1) || fp[0];
  if (!cur) return;
  const frac = (top - cur.offsetTop) / Math.max(1, cur.offsetHeight), target = tp[Math.min(+cur.dataset.p, tp.length - 1)];
  if (!target) return;
  CMP.lock = true;
  to.scrollTop = target.offsetTop + frac * target.offsetHeight;
  requestAnimationFrame(() => { CMP.lock = false; });
}
function closeCompare() {
  if (!CMP.on) return;
  CMP.on = false;
  CMP.obs?.disconnect(); CMP.obs = null;
  $('#cmp').classList.remove('on'); document.body.classList.remove('comparing');
  $('#cmp-a').innerHTML = $('#cmp-b').innerHTML = $('#cmp-list').innerHTML = '';
  if (CMP.pdfB) closeDoc(CMP.pdfB);
  Object.assign(CMP, { pdfA: null, pdfB: null, A: [], B: [], changes: [], marks: [] });
}
function compareKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); closeCompare(); }
  else if (e.key === 'F3' || (e.key === 'Enter' && !e.target.closest('input'))) { e.preventDefault(); cmpSelect(CMP.cur + (e.shiftKey ? -1 : 1)); }
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.closest('#cmp-list')) { e.preventDefault(); cmpSelect(CMP.cur + (e.key === 'ArrowDown' ? 1 : -1)); }
}
function wireCompare() {
  $('#cmp-close').onclick = closeCompare;
  $('#cmp-prev').onclick = () => cmpSelect(CMP.cur - 1);
  $('#cmp-next').onclick = () => cmpSelect(CMP.cur + 1);
  $('#cmp-sync').onchange = (e) => { CMP.sync = e.target.checked; };
  $('#cmp-list').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) cmpSelect(+b.dataset.n); };
  for (const id of ['#cmp-a', '#cmp-b']) {
    $(id).addEventListener('scroll', (e) => cmpScrolled(e.target), { passive: true });
    $(id).addEventListener('click', (e) => { const m = e.target.closest('.cmp-m'); if (m) cmpSelect(+m.dataset.n); });
  }
}
/* ---------- the File menu ---------- */
function toggleFileMenu() {
  const m = $('#file-menu');
  if (m.classList.contains('open')) { closeFileMenu(); return; }
  closeMoreMenu();
  const r = $('#b-file').getBoundingClientRect();
  m.style.left = Math.max(6, r.left - 3) + 'px'; m.style.top = r.bottom + 6 + 'px';
  for (const b of m.querySelectorAll('[data-go]')) b.disabled = $('#' + b.dataset.go).disabled;
  m.classList.add('open'); $('#b-file').classList.add('menu-open');
}
function closeFileMenu() { $('#file-menu').classList.remove('open'); $('#b-file').classList.remove('menu-open'); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#file-menu, #b-file')) closeFileMenu(); }, true);
window.addEventListener('blur', closeFileMenu);
$('#b-file').onclick = toggleFileMenu;
$('#file-menu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; closeFileMenu(); if (b.dataset.go) $('#' + b.dataset.go).click(); }, true);
/* ---------- the More menu ---------- */
function toggleMoreMenu() {
  const m = $('#more-menu');
  if (m.classList.contains('open')) { closeMoreMenu(); return; }
  const r = $('#b-more').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, window.innerWidth - 300)) + 'px';
  m.style.top = r.bottom + 6 + 'px';
  let folded = 0;                                // File buttons hidden for want of room show at the top
  for (const b of m.querySelectorAll('[data-fold]')) {
    const src = $('#' + b.dataset.fold), hide = !src || src.offsetParent !== null;
    b.hidden = hide; b.disabled = !!src?.disabled; if (!hide) folded++;
  }
  $('#more-fold').classList.toggle('on', folded > 0);
  m.classList.add('open'); $('#b-more').classList.add('menu-open');
}
function closeMoreMenu() { $('#more-menu').classList.remove('open'); $('#b-more')?.classList.remove('menu-open'); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#more-menu, #b-more')) closeMoreMenu(); }, true);
window.addEventListener('blur', closeMoreMenu);

/* ============================== Header & footer ============================== */
// One set of settings for the whole document (S.hf), drawn on every page it applies to, on screen and
// when saving. Page numbers are worked out as pages are drawn, so they stay right after pages move.
const HF_KEY = 'quickpdf.hf.v1', HF_SLOTS = ['hl', 'hc', 'hr', 'fl', 'fc', 'fr'];
const HF_FONTS = { sans: ['Helvetica', 'Helvetica-Bold', FONT_CSS], serif: ['Times-Roman', 'Times-Bold', STD_CSS.Times], mono: ['Courier', 'Courier-Bold', STD_CSS.Courier] };
const hfDefaults = () => ({ hl: '', hc: '', hr: '', fl: '', fc: '', fr: 'Page {page} of {pages}', apply: 'all', range: '', start: 1, skipCount: false,
                            dateMode: 'fixed', date: todayISO(), dateFmt: 'MMM D, YYYY', pics: {}, font: 'sans', bold: false, size: 9, color: '#000000', margin: 36 });
function hfLastUsed() { try { const v = JSON.parse(localStorage.getItem(HF_KEY)); if (v) return { ...hfUnpack(v), date: todayISO() }; } catch (e) { /* ignore */ } return hfDefaults(); }
// the text of one slot on page i (0-based), or '' where the header/footer doesn't apply
// skip: pages that are flat pictures (a redacted copy), with the header already in the picture
function hfPageInfo(hf, i, n) {
  if (hf.skip?.includes(i)) return null;
  let on = hf.apply === 'all' || (hf.apply === 'skip' && i > 0);
  if (hf.apply === 'list') { const set = parsePages(hf.range || '', n); on = set instanceof Set && set.has(i); }
  if (!on) return null;
  const skipped = hf.apply === 'skip' && hf.skipCount, start = Math.max(0, Math.round(+hf.start || 1));
  return { num: start + i - (skipped ? 1 : 0), total: start + (n - (skipped ? 1 : 0)) - 1 };
}
// 'today' is worked out each time the page is drawn, saved or printed; 'fixed' (and files from before the choice) keep hf.date
const hfDateISO = (hf) => (hf.dateMode === 'today' ? todayISO() : hf.date || todayISO());
function hfText(hf, slot, info) {
  const t = hf[slot] || '';
  if (!t.trim()) return '';
  const date = fmtDate(hf.dateFmt || 'MMM D, YYYY', new Date(hfDateISO(hf) + 'T12:00:00'));
  return t.replace(/\{page\}/gi, info.num).replace(/\{pages\}/gi, info.total).replace(/\{date\}/gi, date)
          .replace(/\{file\}/gi, (S.fileName || '').replace(/\.pdf$/i, ''));
}
// Text widths in the standard PDF fonts (the same numbers on screen and when saving), for centring text beside a picture
const HF_GAP = 5, hfEmbedders = {};
function hfTextWidth(hf, t, s) {
  const face = (HF_FONTS[hf.font] || HF_FONTS.sans)[hf.bold ? 1 : 0];
  try { return (hfEmbedders[face] ||= PDFLib.StandardFontEmbedder.for(face)).widthOfTextAtSize(t, s); } catch (e) { return t.length * s * 0.55; }
}
const hfPic = (hf, slot) => { const p = hf.pics && hf.pics[slot]; return p && S.images[p.img] ? p : null; };
const hfPicH = (p) => clamp(+p.h || 30, 6, 216);
// What goes where on page i, in the page's (as shown) coordinates: texts are [text, x, baseline y, anchor],
// pictures {img, x, y, w, h}. A picture sits at the edge of its box with the box's text beside it, centred on it.
function hfLayout(hf, i, n, W, H) {
  const out = { texts: [], pics: [] }, info = hf && hfPageInfo(hf, i, n);
  if (!info) return out;
  const m = clamp(+hf.margin || 24, 4, 144), s = clamp(+hf.size || 9, 4, 72);
  // a band with pictures is as tall as its tallest one; everything in the band is centred on that height
  const band = { h: 0, f: 0 };
  for (const slot of HF_SLOTS) { const p = hfPic(hf, slot); if (p) band[slot[0]] = Math.max(band[slot[0]], hfPicH(p)); }
  for (const slot of HF_SLOTS) {
    const text = hfText(hf, slot, info), p = hfPic(hf, slot), a = slot[1], top = slot[0] === 'h', bh = band[slot[0]];
    const mid = top ? m + bh / 2 : H - m - bh / 2, base = bh ? mid + s * 0.35 : top ? m + s * 0.75 : H - m;
    if (!p) {
      if (text) out.texts.push([text, a === 'l' ? m : a === 'c' ? W / 2 : W - m, base, a]);
      continue;
    }
    const ph = hfPicH(p), pw = ph * (p.ar || 1), y = mid - ph / 2;
    const gap = text ? HF_GAP : 0, tw = text ? hfTextWidth(hf, text, s) : 0;
    let x;
    if (a === 'l') { x = m; if (text) out.texts.push([text, x + pw + gap, base, 'l']); }
    else if (a === 'r') { x = W - m - pw; if (text) out.texts.push([text, x - gap, base, 'r']); }
    else { x = W / 2 - (pw + gap + tw) / 2; if (text) out.texts.push([text, x + pw + gap, base, 'l']); }
    out.pics.push({ img: p.img, x, y, w: pw, h: ph });
  }
  return out;
}
// inline: the pictures as data (for drawing into an image), otherwise the page's cached picture links
function hfSvg(hf, i, n, W, H, inline) {
  if (!hf) return '';
  const f = HF_FONTS[hf.font] || HF_FONTS.sans, s = clamp(+hf.size || 9, 4, 72), L = hfLayout(hf, i, n, W, H);
  return L.pics.map((p) => `<image href="${inline ? S.images[p.img] : imgHref(p.img)}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" preserveAspectRatio="none"/>`).join('') +
    L.texts.map(([t, x, y, a]) =>
    `<text x="${x}" y="${y}" text-anchor="${a === 'l' ? 'start' : a === 'c' ? 'middle' : 'end'}" font-family="${esc(f[2])}" font-size="${s}"` +
    `${hf.bold ? ' font-weight="bold"' : ''} fill="${esc(hf.color || '#000')}" xml:space="preserve">${esc(t)}</text>`).join('');
}
// PDF drawing operators for page i (inside the same flipped space the annotations use)
function hfOps(hf, i, n, W, H, font, fname, charset, imageName, extra, pg) {
  const P = PDFLib, s = clamp(+hf.size || 9, 4, 72), [r, g, b] = hexRgb(hf.color || '#000000'), ops = [], L = hfLayout(hf, i, n, W, H);
  for (const p of L.pics) ops.push(P.pushGraphicsState(), P.concatTransformationMatrix(p.w, 0, 0, -p.h, p.x, p.y + p.h), P.drawObject(imageName(p.img)), P.popGraphicsState());
  for (const [t, x, y, a] of L.texts) {
    const safe = plainChars(t), all = hasAll(charset, safe);
    const o = all ? null : { t: safe, b: !!hf.bold, font, fname, set: charset, css: (HF_FONTS[hf.font] || HF_FONTS.sans)[2], color: hf.color || '#000000', sans: !HF_FONTS[hf.font] || hf.font === 'sans' };
    const w = all ? font.widthOfTextAtSize(safe, s) : extra.width(o, s);
    const x0 = a === 'l' ? x : a === 'c' ? x - w / 2 : x - w;
    if (!all) { ops.push(P.setFillingRgbColor(r, g, b), ...extra.ops(o, x0, y, s, pg)); continue; }
    ops.push(P.setFillingRgbColor(r, g, b), P.beginText(), P.setFontAndSize(fname, s), P.setTextMatrix(1, 0, 0, -1, x0, y), P.showText(font.encodeText(safe)), P.endText());
  }
  return ops;
}
// Settings with their pictures' data, for keeping in this browser (last used, presets), and back
function hfPack(hf) {
  const picData = {};
  for (const slot of HF_SLOTS) { const p = hfPic(hf, slot); if (p) picData[p.img] = S.images[p.img]; }
  return { ...hf, picData };
}
function hfUnpack(v) {
  const hf = { ...hfDefaults(), ...v, pics: { ...(v.pics || {}) } };
  for (const [k, url] of Object.entries(v.picData || {})) if (url) S.images[k] = url;
  delete hf.picData;
  return hf;
}
function hfStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
}

// ---- the Header & footer window ----
let hfEdit = null, hfFocus = 'fr', hfPrevPage = 0;
function openHeaderFooter() {
  if (FORM.on) return;
  if (!S.pdf) { status('Open a PDF first.', 3000); return; }
  if (S.editor) commitEditor();
  hfEdit = S.hf ? { ...S.hf, pics: { ...(S.hf.pics || {}) } } : hfLastUsed();
  hfPrevPage = Math.min(currentPage(), S.pages.length - 1);
  $('#dlg-hf').classList.remove('pv-big'); $('#hf-preview').dataset.key = '';
  hfFill();
  $('#hf-remove').style.display = S.hf ? '' : 'none';
  hfFocus = 'fr';
  hfPresetList('');
  $('#dlg-hf').showModal();
  hfRead();
  $('#hf-' + (HF_SLOTS.find((k) => hfEdit[k]) || 'fr')).focus();
}
// put hfEdit into the window's boxes
function hfFill() {
  for (const k of HF_SLOTS) $('#hf-' + k).value = hfEdit[k] || '';
  $('#hf-apply').value = hfEdit.apply; $('#hf-range').value = hfEdit.range || '';
  $('#hf-start').value = hfEdit.start; $('#hf-skipcount').checked = !!hfEdit.skipCount;
  $('#hf-date').value = hfEdit.date || todayISO();
  $(hfEdit.dateMode === 'today' ? '#hf-dm-today' : '#hf-dm-fixed').checked = true;
  hfDateOptions(hfEdit.dateFmt);
  $('#hf-font').value = hfEdit.font; $('#hf-bold').checked = !!hfEdit.bold;
  $('#hf-size').value = hfEdit.size; $('#hf-color').value = hfEdit.color; $('#hf-margin').value = hfEdit.margin;
  hfPicList();
}
// ---- pictures (company logos and the like), one per box ----
const HF_SLOT_NAMES = { hl: 'Header left', hc: 'Header centre', hr: 'Header right', fl: 'Footer left', fc: 'Footer centre', fr: 'Footer right' };
const ptLen = (pt) => `${(pt / 72).toFixed(2)}″ · ${Math.round(pt / 72 * 25.4)} mm`;
function hfPicList() {
  const used = HF_SLOTS.filter((k) => hfPic(hfEdit, k));
  $('#hf-pics').innerHTML = used.map((k) => {
    const p = hfEdit.pics[k];
    return `<div class="hf-pic" data-slot="${k}"><img src="${imgHref(p.img)}" alt=""><b>${HF_SLOT_NAMES[k]}</b>` +
      `<label>Height <input type="range" min="8" max="144" step="1" value="${hfPicH(p)}" data-h></label><span class="hint" data-hv>${ptLen(hfPicH(p))}</span>` +
      `<button type="button" data-del title="Take this picture out">✕</button></div>`;
  }).join('');
  for (const k of HF_SLOTS) $('#hf-' + k).placeholder = (hfPic(hfEdit, k) ? 'Text beside the picture' : { l: 'Left', c: 'Centre', r: 'Right' }[k[1]]);
  $('#hf-' + 'hl').closest('form').classList.toggle('has-pics', used.length > 0);
}
// a picture file → a PNG no bigger than 1000px (keeps transparency); SVG logos work too
async function hfLoadPicture(file) {
  if (!file || !/^image\//.test(file.type)) { alert('Please choose a picture file (PNG, JPG or SVG).'); return null; }
  const url = URL.createObjectURL(file), im = new Image();
  try { im.src = url; await im.decode(); } catch (e) { URL.revokeObjectURL(url); alert('Could not read that picture. Try saving it as a PNG or JPG first.'); return null; }
  const w0 = im.naturalWidth || 300, h0 = im.naturalHeight || 150, k = Math.min(1, 1000 / Math.max(w0, h0)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const key = newImgKey();
  S.images[key] = c.toDataURL('image/png');
  return { img: key, ar: c.width / c.height };
}
async function hfAddPicture(file) {
  const slot = hfFocus, pic = await hfLoadPicture(file);
  if (!pic) return;
  const old = hfEdit.pics[slot];
  hfEdit.pics = { ...hfEdit.pics, [slot]: { ...pic, h: old ? hfPicH(old) : 30 } };
  hfPicList(); hfRead();
  status(`Picture added to ${HF_SLOT_NAMES[slot].toLowerCase()}. Text typed in that box goes beside it.`, 5000);
}
// ---- presets: whole setups kept in this browser, pictures included ----
const HF_PRESETS_KEY = 'quickpdf.hfPresets.v1';
const hfPresets = () => loadJson(HF_PRESETS_KEY, {}) || {};
function hfPresetList(sel) {
  const names = Object.keys(hfPresets()).sort((a, b) => a.localeCompare(b));
  $('#hf-preset').innerHTML = `<option value="">${names.length ? 'Choose a preset…' : 'No presets saved yet'}</option>` +
    names.map((n) => `<option>${esc(n)}</option>`).join('');
  $('#hf-preset').value = sel || '';
  $('#hf-preset').disabled = !names.length;
  $('#hf-preset-del').disabled = !$('#hf-preset').value;
}
async function hfPresetSave() {
  hfRead();
  const cur = $('#hf-preset').value, name = ((await askText('Name for this preset\n\nFor example "QC report" or "Drawings".', cur, 'Save')) || '').trim();
  if (!name) return;
  const all = hfPresets();
  if (all[name] && name !== cur && !(await ask(`Replace the preset "${name}"?`, { ok: 'Replace' }))) return;
  const { date, ...keep } = hfEdit;                  // the date is today's when the preset is used, unless it is fixed
  all[name] = hfPack(keep.dateMode === 'fixed' ? hfEdit : keep);
  if (!hfStore(HF_PRESETS_KEY, all)) { alert('Could not save the preset: this browser\'s storage for pdFU is full. Try a smaller picture, or delete an old preset.'); return; }
  hfPresetList(name); backupNudge('preset');
  status(`Preset "${name}" saved. Choose it from Preset in any document.`, 5000);
}
function hfPresetUse(name) {
  const v = hfPresets()[name];
  if (!v) return;
  hfEdit = { ...hfUnpack(v), ...(v.date ? {} : { date: todayISO() }) };
  hfFill(); hfRead();
  $('#hf-preset-del').disabled = false;
}
async function hfPresetDelete() {
  const name = $('#hf-preset').value;
  if (!name || !(await ask(`Delete the preset "${name}"?`, { ok: 'Delete' }))) return;
  const all = hfPresets(); delete all[name]; hfStore(HF_PRESETS_KEY, all);
  hfPresetList('');
}
// the format list shows the chosen date (or today) written each way
function hfDateOptions(keep) {
  const iso = $('#hf-dm-today').checked ? todayISO() : $('#hf-date').value || todayISO();
  $('#hf-datefmt').innerHTML = DATE_FMTS.map((f) => `<option value="${f}">${esc(fmtDate(f, new Date(iso + 'T12:00:00')))}</option>`).join('');
  $('#hf-datefmt').value = keep;
}
function hfRead() {
  for (const k of HF_SLOTS) hfEdit[k] = $('#hf-' + k).value;
  Object.assign(hfEdit, { apply: $('#hf-apply').value, range: $('#hf-range').value.trim(), start: Math.max(0, Math.round(+$('#hf-start').value || 1)),
    skipCount: $('#hf-skipcount').checked, dateMode: $('#hf-dm-today').checked ? 'today' : 'fixed', date: $('#hf-date').value || todayISO(), dateFmt: $('#hf-datefmt').value, font: $('#hf-font').value,
    bold: $('#hf-bold').checked, size: clamp(+$('#hf-size').value || 9, 4, 72), color: $('#hf-color').value, margin: clamp(+$('#hf-margin').value || 24, 4, 144) });
  $('#hf-range').style.display = hfEdit.apply === 'list' ? '' : 'none';
  $('#hf-skiprow').style.display = hfEdit.apply === 'skip' ? '' : 'none';
  $('#hf-date').disabled = hfEdit.dateMode === 'today';
  // most office printers can't print the outer 0.17–0.25″, and "Fit to page" shrinks the page a little more
  $('#hf-margin-val').textContent = ptLen(hfEdit.margin) + (hfEdit.margin < 22 ? ' – too close for many printers' : '');
  $('#hf-margin-val').classList.toggle('warn', hfEdit.margin < 22);
  let err = '';
  if (hfEdit.apply === 'list') { const r = parsePages(hfEdit.range, S.pages.length); if (!(r instanceof Set)) err = r; }
  $('#hf-err').textContent = err;
  $('#hf-ok').disabled = !!err;
  hfPreview();
}
async function hfPreview() {
  const pg = S.pages[hfPrevPage], box = $('#hf-preview');
  if (!pg) return;
  const n = S.pages.length, big = $('#dlg-hf').classList.contains('pv-big'), dpr = window.devicePixelRatio || 1;
  const info = hfPageInfo(hfEdit, hfPrevPage, n), m = clamp(+hfEdit.margin || 24, 4, 144), sz = clamp(+hfEdit.size || 9, 4, 72);
  // the document's own page count, and under it how this page is numbered when that differs
  const note = !info ? 'No header or footer on this page' : HF_SLOTS.some((k) => /\{page\}/i.test(hfEdit[k] || '')) && info.num !== hfPrevPage + 1 ? `Numbered as page ${info.num}` : '';
  $('#hf-pv-label').innerHTML = `Document page ${hfPrevPage + 1} of ${n}<small>${esc(note)}</small>`;
  $('#hf-pv-prev').disabled = hfPrevPage <= 0; $('#hf-pv-next').disabled = hfPrevPage >= n - 1;
  $('#hf-pv-big').innerHTML = big ? '← Back to the settings' : eico('find') + 'Enlarge preview';
  box.title = big ? 'Click to go back to the settings' : 'Click to enlarge';
  const overlay = (y0, y1) => S.items.filter((it) => it.page === hfPrevPage).map((it) => itemSvg(it, 1, true)).join('') +
    `<g stroke="#1e88e5" stroke-dasharray="3 3" stroke-width="${big ? 0.5 : 0.8}" opacity=".55">` +
    [m, pg.h - m].filter((y) => y >= y0 && y <= y1).map((y) => `<line x1="0" x2="${pg.w}" y1="${y}" y2="${y}"/>`).join('') + '</g>' +
    hfSvg(hfEdit, hfPrevPage, n, pg.w, pg.h);
  if (big) {
    // close-ups of the top and bottom of the page, as wide as the window allows, so small text can be read
    const dlg = $('#dlg-hf'), cs = getComputedStyle(dlg), inner = dlg.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const picH = Math.max(0, ...HF_SLOTS.map((k) => hfPic(hfEdit, k)).filter(Boolean).map(hfPicH));
    const wpx = Math.round(clamp(inner - 4, 260, 900)), sc = wpx / pg.w, band = Math.min(pg.h / 2, m + Math.max(sz, picH) + 36);
    const key = `big/${hfPrevPage}/${wpx}/${Math.round(band)}`;
    if (box.dataset.key !== key) {
      box.dataset.key = key; box.style.width = wpx + 'px'; box.style.height = '';
      const bh = Math.round(band * sc);
      box.innerHTML = ['Top of the page', 'Bottom of the page'].map((t, k) =>
        `<div class="hf-cap">${t}</div><div class="hf-band" style="height:${bh}px"><canvas width="${Math.round(wpx * dpr)}" height="${Math.round(bh * dpr)}"></canvas>` +
        `<svg viewBox="0 ${k ? pg.h - band : 0} ${pg.w} ${band}" preserveAspectRatio="none"></svg></div>`).join('');
      const full = document.createElement('canvas'), vp = pg.proxy.getViewport({ scale: sc * dpr });
      full.width = Math.floor(vp.width); full.height = Math.floor(vp.height);
      try { await pg.proxy.render({ canvasContext: full.getContext('2d'), viewport: vp, annotationMode: AM() }).promise; } catch (e) { /* ignore */ }
      if (box.dataset.key !== key) return;                                    // the page changed while drawing
      box.querySelectorAll('.hf-band canvas').forEach((c, k) => {
        const g = c.getContext('2d'), y = k ? full.height - c.height : 0;
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(full, 0, y, full.width, c.height, 0, 0, c.width, c.height);
      });
    }
    box.querySelectorAll('.hf-band svg').forEach((svg, k) => (svg.innerHTML = k ? overlay(pg.h - band, pg.h) : overlay(0, band)));
    hfOverlapCheck(pg);
    return;
  }
  const wpx = 300, hpx = Math.round(wpx * pg.h / pg.w), key = `small/${hfPrevPage}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    const c = document.createElement('canvas'), vp = pg.proxy.getViewport({ scale: (wpx * dpr) / pg.w });
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    box.style.width = wpx + 'px'; box.style.height = hpx + 'px';
    box.innerHTML = ''; box.appendChild(c);
    box.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${pg.w} ${pg.h}" preserveAspectRatio="none"></svg>`);
    try { await pg.proxy.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: AM() }).promise; } catch (e) { /* ignore */ }
  }
  const svg = box.querySelector('svg');
  if (svg) svg.innerHTML = overlay(0, pg.h);
  hfOverlapCheck(pg);
}
// Warn when, on the page being previewed, the header or footer lands on the document's own text
async function hfOverlapCheck(pg) {
  const i = hfPrevPage, runs = await pageRuns(pg).catch(() => []);
  if (i !== hfPrevPage || !hfEdit) return;
  const s = clamp(+hfEdit.size || 9, 4, 72), L = hfLayout(hfEdit, i, S.pages.length, pg.w, pg.h);
  const boxes = L.pics.map((p) => [p.x, p.y, p.x + p.w, p.y + p.h]).concat(L.texts.map(([t, x, y, a]) => {
    const w = hfTextWidth(hfEdit, t, s), x0 = a === 'l' ? x : a === 'c' ? x - w / 2 : x - w;
    return [x0, y - s * 0.75, x0 + w, y + s * 0.2];
  }));
  const hit = runs.some((r) => { const r0 = [r.x, r.base - r.size * 0.75, r.x + r.w, r.base + r.size * 0.15];
    return boxes.some((b) => b[0] < r0[2] - 1 && r0[0] < b[2] - 1 && b[1] < r0[3] - 1 && r0[1] < b[3] - 1); });
  const tall = L.pics.some((p) => p.h > 72 * 1.25);
  $('#hf-warn').textContent = hit ? '⚠ On this page the header or footer runs into the document\'s own text. Move it nearer the edge, make it smaller, or check it\'s what you want.'
    : tall ? '⚠ A picture reaches well into the page. Check the other pages don\'t have content there.' : '';
}
function hfApply(next) {
  if (next) {
    next.pics = Object.fromEntries(HF_SLOTS.filter((k) => hfPic(next, k)).map((k) => [k, next.pics[k]]));
    if (!HF_SLOTS.some((k) => next[k].trim() || next.pics[k])) next = null;
    else if (!hfStore(HF_KEY, hfPack(next))) hfStore(HF_KEY, { ...next, pics: {} });     // too big to remember with its pictures
  }
  S.undo.push({ hf: JSON.stringify(S.hf || null) }); S.redo = [];
  if (next && S.hf?.skip) next.skip = S.hf.skip;
  S.hf = next;
  changed();
  status(next ? 'Header & footer added. Ctrl+Z undoes; Header & footer again to change them.' : 'Header & footer removed.', 6000);
}
function wireHeaderFooter() {
  $('#b-ocr').onclick = openOcr;
  $('#b-more').onclick = toggleMoreMenu;
  $('#toolmore-menu').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; closeToolMore(); if (S.pdf) setTool(b.dataset.t); else status('Open a PDF first.', 3000); };
  $('#more-menu').addEventListener('click', (e) => { const b = e.target.closest('[data-fold]'); if (b && !b.disabled) { closeMoreMenu(); $('#' + b.dataset.fold).click(); } });
  $('#more-menu').onclick = (e) => { const b = e.target.closest('[data-act]'); if (!b) return; closeMoreMenu(); ({ hf: openHeaderFooter, wm: openWatermark, shrink: openShrink, lock: saveLocked, share: () => shareFile(), email: () => shareFile(true), compare: openCompare, export: openExport })[b.dataset.act](); };
  wireCompare();
  $('#hf-form').addEventListener('input', hfRead);
  $('#hf-form').addEventListener('change', hfRead);
  for (const k of HF_SLOTS) $('#hf-' + k).addEventListener('focus', () => (hfFocus = k));
  $('#hf-tokens').addEventListener('pointerdown', (e) => e.preventDefault());       // keep the cursor in the text box
  $('#hf-tokens').onclick = (e) => {
    const b = e.target.closest('[data-tok]');
    if (!b) return;
    const inp = $('#hf-' + hfFocus), tok = b.dataset.tok, a = inp.selectionStart ?? inp.value.length, z = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + tok + inp.value.slice(z);
    inp.focus(); inp.setSelectionRange(a + tok.length, a + tok.length);
    hfRead();
  };
  for (const id of ['#hf-date', '#hf-dm-fixed', '#hf-dm-today']) $(id).addEventListener('change', () => { hfDateOptions($('#hf-datefmt').value); hfRead(); });
  const pvBig = (on) => { $('#dlg-hf').classList.toggle('pv-big', on); hfPreview(); };
  $('#hf-preview').onclick = () => pvBig(!$('#dlg-hf').classList.contains('pv-big'));
  $('#hf-pv-big').onclick = () => pvBig(!$('#dlg-hf').classList.contains('pv-big'));
  // Esc in the enlarged preview goes back to the settings rather than closing the window
  $('#dlg-hf').addEventListener('cancel', (e) => { if ($('#dlg-hf').classList.contains('pv-big')) { e.preventDefault(); pvBig(false); } });
  $('#hf-pic-add').onclick = () => $('#hf-pic-file').click();
  $('#hf-pic-file').onchange = (e) => { hfAddPicture(e.target.files[0]); e.target.value = ''; };
  $('#dlg-hf').addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
    if (file) { e.preventDefault(); hfAddPicture(file); }
  });
  $('#hf-pics').addEventListener('input', (e) => {
    const row = e.target.closest('.hf-pic');
    if (!row || !e.target.matches('[data-h]')) return;
    e.stopPropagation();
    const k = row.dataset.slot;
    hfEdit.pics = { ...hfEdit.pics, [k]: { ...hfEdit.pics[k], h: +e.target.value } };
    row.querySelector('[data-hv]').textContent = ptLen(+e.target.value);
    $('#hf-preview').dataset.key = $('#dlg-hf').classList.contains('pv-big') ? '' : $('#hf-preview').dataset.key;
    hfPreview();
  });
  $('#hf-pics').addEventListener('change', (e) => { if (e.target.matches('[data-h]')) e.stopPropagation(); });
  $('#hf-pics').addEventListener('click', (e) => {
    const row = e.target.closest('.hf-pic');
    if (!row || !e.target.closest('[data-del]')) return;
    const { [row.dataset.slot]: gone, ...rest } = hfEdit.pics;
    hfEdit.pics = rest; hfPicList(); hfRead();
  });
  $('#hf-preset').onchange = () => { if ($('#hf-preset').value) hfPresetUse($('#hf-preset').value); else $('#hf-preset-del').disabled = true; };
  $('#hf-preset-save').onclick = hfPresetSave;
  $('#hf-preset-del').onclick = hfPresetDelete;
  $('#hf-pv-prev').onclick = () => { hfPrevPage = Math.max(0, hfPrevPage - 1); hfPreview(); };
  $('#hf-pv-next').onclick = () => { hfPrevPage = Math.min(S.pages.length - 1, hfPrevPage + 1); hfPreview(); };
  $('#hf-cancel').onclick = () => $('#dlg-hf').close();
  $('#hf-remove').onclick = () => { $('#dlg-hf').close(); hfApply(null); };
  $('#hf-ok').onclick = () => { hfRead(); if ($('#hf-ok').disabled) return; $('#dlg-hf').close(); hfApply({ ...hfEdit }); };
}

/* ============================== Watermark ============================== */
// One watermark for the whole document (S.wm), like the header & footer: drawn on every page it applies to,
// on screen and when saving, over the page as see-through ink (multiply), so the page always shows through.
// In the saved PDF it is marked as decoration (an Artifact), so screen readers and copy-paste skip it.
const WM_KEY = 'quickpdf.wm.v1', WM_COLORS = ['#808080', '#d32f2f', '#1e40af', '#2e7d32'];
const WM_PRESETS = ['COPY', 'DRAFT', 'CONFIDENTIAL'];
const wmDefaults = () => ({ kind: 'text', text: 'DRAFT', img: null, ar: 1, color: '#808080', font: 'sans', opacity: 0.25, angle: 'diag', size: 100, pos: 'c', apply: 'all', range: '' });
function wmLastUsed() {
  const v = loadJson(WM_KEY, null);
  if (!v) return wmDefaults();
  const wm = { ...wmDefaults(), ...v };
  if (v.picData && wm.img) S.images[wm.img] = v.picData;
  delete wm.picData;
  if (wm.kind === 'image' && !S.images[wm.img]) wm.kind = 'text';
  return wm;
}
const wmOn = (wm, i, n) => {
  if (!wm || (wm.kind === 'image' ? !S.images[wm.img] : !(wm.text || '').trim())) return false;
  if (wm.skip?.includes(i)) return false;
  if (wm.apply !== 'list') return true;
  const set = parsePages(wm.range || '', n);
  return set instanceof Set && set.has(i);
};
// Where it goes on page i (page coordinates as shown): centre, turn (degrees), and the size of the
// unturned text or picture. It fits inside its area whatever the angle, then Size scales it down.
function wmLayout(wm, i, n, W, H) {
  if (!wmOn(wm, i, n)) return null;
  const top = wm.pos === 't', bot = wm.pos === 'b';
  const BW = W * 0.86, BH = top || bot ? H * 0.24 : H * 0.86, cx = W / 2, cy = top ? H * 0.16 : bot ? H * 0.84 : H / 2;
  const rot = wm.angle === 'flat' ? 0 : -Math.atan2(BH, BW) * 180 / Math.PI, a = Math.abs(rot) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const k = clamp(+wm.size || 100, 10, 100) / 100;
  if (wm.kind === 'image') {
    const ar = wm.ar || 1, h = Math.min(BW / (ar * c + s), BH / (ar * s + c)) * k;
    return { cx, cy, rot, w: h * ar, h };
  }
  const text = wm.text.trim(), u = stampUnits(text, wm), fs = Math.min(BW / (u * c + 0.72 * s), BH / (u * s + 0.72 * c)) * k;
  return { cx, cy, rot, text, fs, w: u * fs, h: fs * 0.72 };
}
// inline: the picture as data (for drawing into an image), otherwise the cached picture link
function wmSvg(wm, i, n, W, H, inline) {
  const L = wmLayout(wm, i, n, W, H);
  if (!L) return '';
  const body = wm.kind === 'image'
    ? `<image href="${inline ? S.images[wm.img] : imgHref(wm.img)}" x="${L.cx - L.w / 2}" y="${L.cy - L.h / 2}" width="${L.w}" height="${L.h}" preserveAspectRatio="none"/>`
    : `<text x="${L.cx - L.w / 2}" y="${L.cy + L.h / 2}" font-family="${esc(stampFontCss(wm))}" font-weight="bold" font-size="${L.fs}" textLength="${L.w}" ` +
      `lengthAdjust="spacingAndGlyphs" fill="${esc(wm.color || '#808080')}" xml:space="preserve">${esc(L.text)}</text>`;
  return `<g class="wm" opacity="${clamp(+wm.opacity || 0.25, 0.03, 1)}" transform="rotate(${L.rot} ${L.cx} ${L.cy})">${body}</g>`;
}
// PDF operators for page i, inside the same flipped page space the annotations use
function wmOps(wm, i, n, W, H, f) {
  const P = PDFLib, L = wmLayout(wm, i, n, W, H);
  if (!L) return [];
  const a = (L.rot * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), { cx, cy } = L;
  const ops = [P.beginMarkedContent('Artifact'), P.pushGraphicsState(), P.setGraphicsState(f.ink(clamp(+wm.opacity || 0.25, 0.03, 1))),
               P.concatTransformationMatrix(c, sn, -sn, c, cx - c * cx + sn * cy, cy - sn * cx - c * cy)];
  if (wm.kind === 'image') ops.push(P.concatTransformationMatrix(L.w, 0, 0, -L.h, cx - L.w / 2, cy + L.h / 2), P.drawObject(f.imageName(wm.img)));
  else {
    const label = plainChars(L.text);
    if (label && !hasAll(f.set, label)) {
      ops.push(...f.extra.ops({ t: label, b: true, set: f.set, whole: true, css: stampFontCss(wm), color: wm.color || '#808080' }, cx - L.w / 2, cy + L.h / 2, L.fs, f.pg, L.w));
    } else if (label) {
      const squeeze = (L.w / (plainWidth(f.font, label) * L.fs || 1)) * 100;     // the same width as on screen
      ops.push(P.setFillingRgbColor(...hexRgb(wm.color || '#808080')), P.beginText(), P.setFontAndSize(f.name(), L.fs), P.setCharacterSqueeze(squeeze),
               P.setTextMatrix(1, 0, 0, -1, cx - L.w / 2, cy + L.h / 2), P.showText(f.font.encodeText(label)), P.endText());
    }
  }
  ops.push(P.popGraphicsState(), P.endMarkedContent());
  return ops;
}

// ---- the Watermark window ----
let wmEdit = null, wmPrevPage = 0;
function openWatermark() {
  if (FORM.on) return;
  if (!S.pdf) { status('Open a PDF first.', 3000); return; }
  if (S.editor) commitEditor();
  wmEdit = S.wm ? { ...S.wm } : wmLastUsed();
  wmPrevPage = Math.min(currentPage(), S.pages.length - 1);
  $('#wm-preview').dataset.key = '';
  wmFill();
  $('#wm-remove').style.display = S.wm ? '' : 'none';
  $('#dlg-wm').showModal();
  wmRead();
  if (wmEdit.kind === 'text') $('#wm-text').select();
}
function wmFill() {
  $('#wm-text').value = wmEdit.text || '';
  $('#wm-font').value = wmEdit.font in STAMP_FONTS ? wmEdit.font : 'sans';
  $(wmEdit.angle === 'flat' ? '#wm-a-flat' : '#wm-a-diag').checked = true;
  $('#wm-p-' + (wmEdit.pos || 'c')).checked = true;
  $('#wm-size').value = wmEdit.size; $('#wm-opacity').value = Math.round(wmEdit.opacity * 100);
  $('#wm-apply').value = wmEdit.apply; $('#wm-range').value = wmEdit.range || '';
  $('#wm-color-any').value = wmEdit.color;
}
function wmRead() {
  Object.assign(wmEdit, { text: $('#wm-text').value, font: $('#wm-font').value, angle: $('#wm-a-flat').checked ? 'flat' : 'diag',
    pos: $('#wm-p-t').checked ? 't' : $('#wm-p-b').checked ? 'b' : 'c', size: +$('#wm-size').value, opacity: +$('#wm-opacity').value / 100,
    apply: $('#wm-apply').value, range: $('#wm-range').value.trim() });
  const pic = wmEdit.kind === 'image' && S.images[wmEdit.img];
  $('#dlg-wm').classList.toggle('is-pic', !!pic);
  $('#wm-pic').innerHTML = pic ? `<img src="${imgHref(wmEdit.img)}" alt=""><span>Picture watermark</span><button type="button" id="wm-pic-del" title="Use text instead">✕ Use text instead</button>` : '';
  $('#wm-presets').querySelectorAll('[data-wm]').forEach((b) => b.classList.toggle('on', !pic && b.dataset.wm === wmEdit.text.trim()));
  $('#wm-colors').querySelectorAll('[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c === wmEdit.color));
  $('#wm-colors .custom').classList.toggle('on', !WM_COLORS.includes(wmEdit.color));
  if (!WM_COLORS.includes(wmEdit.color)) $('#wm-colors .custom').style.background = wmEdit.color; else $('#wm-colors .custom').style.background = '';
  $('#wm-size-val').textContent = wmEdit.size >= 100 ? 'Fills the area' : wmEdit.size + '%';
  $('#wm-opacity-val').textContent = wmEdit.opacity <= 0.15 ? 'Faint' : wmEdit.opacity <= 0.3 ? 'Light' : wmEdit.opacity <= 0.45 ? 'Medium' : 'Strong';
  $('#wm-range').style.display = wmEdit.apply === 'list' ? '' : 'none';
  let err = '';
  if (wmEdit.apply === 'list') { const r = parsePages(wmEdit.range, S.pages.length); if (!(r instanceof Set)) err = r; }
  if (!pic && !wmEdit.text.trim()) err = 'Type the watermark\'s wording, or choose a picture.';
  $('#wm-err').textContent = err;
  $('#wm-ok').disabled = !!err;
  wmPreview();
}
async function wmPreview() {
  const pg = S.pages[wmPrevPage], box = $('#wm-preview');
  if (!pg) return;
  const n = S.pages.length, dpr = window.devicePixelRatio || 1;
  $('#wm-pv-label').innerHTML = `Page ${wmPrevPage + 1} of ${n}<small>${wmOn(wmEdit, wmPrevPage, n) ? '' : 'No watermark on this page'}</small>`;
  $('#wm-pv-prev').disabled = wmPrevPage <= 0; $('#wm-pv-next').disabled = wmPrevPage >= n - 1;
  const wpx = 300, hpx = Math.round(wpx * pg.h / pg.w), key = `${wmPrevPage}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    const c = document.createElement('canvas'), vp = pg.proxy.getViewport({ scale: (wpx * dpr) / pg.w });
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    box.style.width = wpx + 'px'; box.style.height = hpx + 'px';
    box.innerHTML = ''; box.appendChild(c);
    box.insertAdjacentHTML('beforeend', `<svg class="wm-ink" viewBox="0 0 ${pg.w} ${pg.h}" preserveAspectRatio="none"></svg><svg viewBox="0 0 ${pg.w} ${pg.h}" preserveAspectRatio="none"></svg>`);
    try { await pg.proxy.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: AM() }).promise; } catch (e) { /* ignore */ }
  }
  const [ink, top] = box.querySelectorAll('svg');
  if (!ink) return;
  ink.innerHTML = wmSvg(wmEdit, wmPrevPage, n, pg.w, pg.h) + S.items.filter((it) => it.page === wmPrevPage && (it.kind === 'highlight' || it.hl)).map((it) => itemSvg(it, 1, true)).join('');
  top.innerHTML = S.items.filter((it) => it.page === wmPrevPage && !(it.kind === 'highlight' || it.hl)).map((it) => itemSvg(it, 1, true)).join('');
}
async function wmUsePicture(file) {
  const pic = await hfLoadPicture(file);
  if (!pic) return;
  Object.assign(wmEdit, { kind: 'image', img: pic.img, ar: pic.ar });
  if (wmEdit.color === '#808080' && wmEdit.opacity <= 0.25) wmEdit.opacity = 0.2;
  wmRead();
}
function wmApply(next) {
  if (next) {
    if (next.kind !== 'image') { next.img = null; next.text = next.text.trim(); }
    const keep = { ...next, picData: next.kind === 'image' ? S.images[next.img] : null };
    if (!hfStore(WM_KEY, keep)) hfStore(WM_KEY, { ...next, kind: 'text', img: null });   // too big to remember with its picture
  }
  S.undo.push({ wm: JSON.stringify(S.wm || null) }); S.redo = [];
  if (next && S.wm?.skip) next.skip = S.wm.skip;
  S.wm = next;
  changed();
  status(next ? 'Watermark added. Ctrl+Z undoes; Watermark… again to change it.' : 'Watermark removed.', 6000);
}
function wireWatermark() {
  $('#wm-colors').innerHTML = WM_COLORS.map((c) => `<button type="button" class="swatch" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('') + customSwatch('wm-color-any');
  $('#wm-form').addEventListener('input', wmRead);
  $('#wm-form').addEventListener('change', wmRead);
  $('#wm-colors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { wmEdit.color = b.dataset.c; wmRead(); } };
  $('#wm-color-any').addEventListener('input', (e) => { e.stopPropagation(); wmEdit.color = e.target.value; wmRead(); });
  $('#wm-presets').onclick = (e) => {
    const b = e.target.closest('[data-wm]');
    if (b) { wmEdit.kind = 'text'; $('#wm-text').value = b.dataset.wm; wmRead(); return; }
    if (e.target.closest('#wm-pic-add')) $('#wm-pic-file').click();
  };
  $('#wm-text').addEventListener('input', () => { if (wmEdit.kind === 'image') wmEdit.kind = 'text'; }, true);
  $('#wm-pic-file').onchange = (e) => { wmUsePicture(e.target.files[0]); e.target.value = ''; };
  $('#wm-pic').onclick = (e) => { if (e.target.closest('#wm-pic-del')) { wmEdit.kind = 'text'; wmRead(); $('#wm-text').focus(); } };
  $('#dlg-wm').addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
    if (file) { e.preventDefault(); wmUsePicture(file); }
  });
  $('#wm-pv-prev').onclick = () => { wmPrevPage = Math.max(0, wmPrevPage - 1); wmPreview(); };
  $('#wm-pv-next').onclick = () => { wmPrevPage = Math.min(S.pages.length - 1, wmPrevPage + 1); wmPreview(); };
  $('#wm-cancel').onclick = () => $('#dlg-wm').close();
  $('#wm-remove').onclick = () => { $('#dlg-wm').close(); wmApply(null); };
  $('#wm-ok').onclick = () => { wmRead(); if ($('#wm-ok').disabled) return; $('#dlg-wm').close(); wmApply({ ...wmEdit }); };
}

/* ============================== Find (Ctrl+F) ============================== */
// Searches the words of every page (not only the pages drawn so far), highlights each match on the page
// and steps through them. Text is read from the PDF once per page and kept while the document is open.
const FIND = { q: '', hits: [], cur: -1, token: 0, texts: new Map(), pdf: null, searching: false, timer: 0 };
const findMeasure = document.createElement('canvas').getContext('2d');
async function pageFindText(pi) {
  if (FIND.pdf !== S.pdf) { FIND.texts.clear(); FIND.pdf = S.pdf; }
  let t = FIND.texts.get(pi);
  if (t) return t;
  let items = [];
  const [vx, vy, vX, vY] = S.pages[pi].proxy.view, inView = ({ transform: [a, b, , , x, y], width: w = 0 }) => {        // (words cropped off the page can't be shown)
    const n = Math.hypot(a, b) || 1, x2 = x + a / n * w, y2 = y + b / n * w; return Math.max(x, x2) > vx && Math.min(x, x2) < vX && Math.max(y, y2) > vy - 1 && Math.min(y, y2) < vY; };
  try { items = (await S.pages[pi].proxy.getTextContent()).items.filter((it) => typeof it.str === 'string' && inView(it)); } catch (e) { /* no text */ }
  let s = '';
  const ik = [], io = [];
  const add = (ch, k, o) => { s += ch; ik.push(k); io.push(o); };
  items.forEach((it, k) => {
    for (let j = 0; j < it.str.length; j++) {
      const ch = it.str[j];
      if (/\s/.test(ch)) { if (s && !s.endsWith(' ')) add(' ', k, j); continue; }
      const lo = ch.toLowerCase();
      add(lo.length === 1 ? lo : ch, k, j);
    }
    if (it.hasEOL && s && !s.endsWith(' ')) add(' ', k, it.str.length);
  });
  t = { s, items, ik: Int32Array.from(ik), io: Int32Array.from(io) };
  FIND.texts.set(pi, t);
  return t;
}
function findNorm(q) { return q.replace(/\s+/g, ' ').trim().split('').map((c) => { const l = c.toLowerCase(); return l.length === 1 ? l : c; }).join(''); }
// outline of characters a..b-1 of a page's text, as polygons in page points (one per piece of text)
function findPolys(pi, a, b) {
  const t = FIND.texts.get(pi), pg = S.pages[pi], out = [];
  if (!t || !pg) return out;
  let i = a;
  while (i < b) {
    const k = t.ik[i];
    let j = i;
    while (j + 1 < b && t.ik[j + 1] === k) j++;
    const it = t.items[k], str = it.str, tr = it.transform;
    const o0 = t.io[i], o1 = Math.min(str.length, t.io[j] + 1);
    findMeasure.font = '100px Helvetica, Arial, sans-serif';
    const full = findMeasure.measureText(str).width || 1;
    const f0 = findMeasure.measureText(str.slice(0, o0)).width / full, f1 = findMeasure.measureText(str.slice(0, o1)).width / full;
    const ul = Math.hypot(tr[0], tr[1]) || 1, vl = Math.hypot(tr[2], tr[3]) || 1;
    const u = [tr[0] / ul, tr[1] / ul], v = [tr[2] / vl, tr[3] / vl], fs = it.height || vl, W = it.width || 0;
    const pt = (sx, sy) => apply6(pg.transform, tr[4] + u[0] * sx + v[0] * sy, tr[5] + u[1] * sx + v[1] * sy);
    const y0 = -0.24 * fs, y1 = 0.92 * fs;
    if (W > 0) out.push([pt(f0 * W, y0), pt(f1 * W, y0), pt(f1 * W, y1), pt(f0 * W, y1)]);
    i = j + 1;
  }
  return out;
}
function drawFindPage(pi) {
  const pg = S.pages[pi];
  if (!pg?.find) return;
  let html = '';
  FIND.hits.forEach((h, n) => {
    if (h.page !== pi) return;
    for (const poly of findPolys(pi, h.a, h.b)) html += `<polygon class="${n === FIND.cur ? 'cur' : ''}" points="${poly.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`;
  });
  pg.find.innerHTML = html;
}
function clearFindMarks() { for (const pg of S.pages) if (pg.find && pg.find.firstChild) pg.find.innerHTML = ''; }
function findCount() {
  const n = FIND.hits.length;
  $('#find-count').textContent = !FIND.q ? '' : FIND.searching ? (n ? `${FIND.cur + 1 || '–'} of ${n}…` : 'Searching…')
    : n ? `${FIND.cur + 1} of ${n}` : FIND.noText ? 'No text: a scan? Try OCR' : 'Not found';
  $('#find').classList.toggle('none', !!FIND.q && !FIND.searching && !n);
}
function showHit(n, scroll = true) {
  const old = FIND.hits[FIND.cur];
  FIND.cur = n;
  const h = FIND.hits[n];
  if (old && old.page !== h?.page) drawFindPage(old.page);
  if (!h) { findCount(); return; }
  drawFindPage(h.page);
  findCount();
  if (!scroll) return;
  const polys = findPolys(h.page, h.a, h.b);
  if (!polys.length) { goToPage(h.page); return; }
  const xs = polys.flat().map((p) => p[0]), ys = polys.flat().map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const pg = S.pages[h.page], r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), sc = r.width / pg.w;
  const sx = r.left + x * sc, sy = r.top + y * sc;
  if (sy < v.top + 40 || sy > v.bottom - 80 || sx < v.left + 20 || sx > v.right - 20) scrollToSpot(h.page, x, y);
}
async function runFind(q) {
  const token = ++FIND.token;
  q = findNorm(q);
  const shown = new Set(FIND.hits.map((h) => h.page));
  FIND.q = q; FIND.hits = []; FIND.cur = -1; FIND.noText = false;
  shown.forEach(drawFindPage);
  if (!q || !S.pdf) { FIND.searching = false; findCount(); return; }
  FIND.searching = true; findCount();
  const start = currentPage(), n = S.pages.length;
  let anyText = false;
  for (let pi = 0; pi < n; pi++) {
    const t = await pageFindText(pi);
    if (token !== FIND.token) return;
    if (t.s) anyText = true;
    let at = t.s.indexOf(q), found = false;
    while (at >= 0) { FIND.hits.push({ page: pi, a: at, b: at + q.length }); found = true; at = t.s.indexOf(q, at + q.length); }
    if (found) {
      if (FIND.cur < 0 && pi >= start) showHit(FIND.hits.findIndex((h) => h.page === pi));
      else drawFindPage(pi);
    }
    if (pi % 15 === 14) { findCount(); await sleep(0); if (token !== FIND.token) return; }
  }
  FIND.searching = false; FIND.noText = !anyText;
  if (FIND.cur < 0 && FIND.hits.length) showHit(0);
  findCount();
}
function findStep(dir) {
  if (!$('#find').classList.contains('on')) { openFind(); return; }
  const q = $('#find-input').value;
  if (FIND.pdf !== S.pdf || findNorm(q) !== FIND.q) { runFind(q); return; }
  const n = FIND.hits.length;
  if (!n) return;
  showHit(((FIND.cur < 0 ? (dir > 0 ? -1 : 0) : FIND.cur) + dir + n) % n);
}
function openFind() {
  if (!S.pdf) return;
  const bar = $('#find'), inp = $('#find-input');
  const sel = window.getSelection()?.toString().replace(/\s+/g, ' ').trim();
  bar.classList.add('on'); fitFind();
  $('#toast').classList.remove('on');           // a message banner would sit over the find bar
  if (sel && sel.length < 80 && !bar.contains(document.activeElement)) inp.value = sel;
  inp.focus(); inp.select();
  if (inp.value && (FIND.pdf !== S.pdf || findNorm(inp.value) !== FIND.q)) runFind(inp.value);
  else if (FIND.hits.length) new Set(FIND.hits.map((h) => h.page)).forEach(drawFindPage);
}
function closeFind() {
  FIND.token++; FIND.searching = false;
  $('#find').classList.remove('on'); $('#find-cols').classList.remove('open');
  clearFindMarks();
  viewer.focus({ preventScroll: true });
}
$('#find-input').addEventListener('input', (e) => { clearTimeout(FIND.timer); FIND.timer = setTimeout(() => runFind(e.target.value), 220); });
$('#find-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(FIND.timer); findStep(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); }
});
$('#find-next').onclick = () => findStep(1);
$('#find-prev').onclick = () => findStep(-1);
$('#find-close').onclick = closeFind;
$('#nav-find').onclick = openFind;
// The colour of the matches: some pages have yellow rows, some are grey scans. Remembered
const FINDCOL_KEY = 'quickpdf.findColour.v1', FIND_COLS = [['#ff8c00', 'Orange'], ['#facc15', 'Yellow'], ['#4ade80', 'Green'], ['#22d3ee', 'Blue'], ['#f472b6', 'Pink']];
function findColour(c) {
  if (!FIND_COLS.some(([x]) => x === c)) c = FIND_COLS[0][0];
  document.documentElement.style.setProperty('--find', c);
  for (const b of document.querySelectorAll('#find-cols button')) { b.classList.toggle('on', b.dataset.c === c); b.setAttribute('aria-pressed', b.dataset.c === c); }
}
$('#find-cols').innerHTML = FIND_COLS.map(([c, n]) => `<button type="button" data-c="${c}" style="background:${c}" title="${n}" aria-label="${n}"></button>`).join('');
findColour(loadJson(FINDCOL_KEY, null));
const findCols = (on) => {
  const m = $('#find-cols'), b = $('#find-col');
  m.classList.toggle('open', on);
  if (on) m.style.left = clamp(b.offsetLeft + b.offsetWidth / 2 - m.offsetWidth / 2, 0, $('#find').clientWidth - m.offsetWidth) + 'px';
  if (on) m.classList.toggle('up', $('#find').getBoundingClientRect().bottom + 8 + m.offsetHeight > innerHeight);      // moved low down
};
$('#find-col').onclick = () => findCols(!$('#find-cols').classList.contains('open'));
$('#find-cols').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { findColour(b.dataset.c); saveJson(FINDCOL_KEY, b.dataset.c); findCols(false); } };
for (const id of ['#find-col', '#find-cols']) $(id).addEventListener('pointerdown', (e) => e.preventDefault());       // the search word keeps the cursor
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#find-cols, #find-col')) findCols(false); }, true);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#find-cols').classList.contains('open')) { e.preventDefault(); e.stopImmediatePropagation(); findCols(false); } }, true);

/* ============================== Forms: fill in the PDF's own fields ============================== */
// pdf.js draws each field on the page picture with the answer typed here (its "annotation storage");
// see-through boxes laid over the fields take the typing. Saving writes the answers into the real form
// (with pdf.js), so Adobe and other programs see them as filled-in fields.
const AM = () => (FORM.on ? S.pdfjs.AnnotationMode.ENABLE_FORMS : S.pdfjs.AnnotationMode.ENABLE_STORAGE);   // preparing a form: fields drawn by us
/* ============================== calculated fields and number formats ============================== */
// A field can work out its value from other fields: the sum, product, average, smallest or largest of a list
// (Adobe's AFSimple_Calculate), or a formula such as "Qty1 * Price1 + Qty2 * Price2" (Adobe's simplified field
// notation, kept between BVCALC and EVCALC so Adobe's own form editor shows it too). Adobe and Edge run the
// script; pdFU reads the same definitions and does the sums itself (it never runs a file's scripts).
// Number formats are Adobe's AFNumber_Format: decimals, 1,000s separators and a currency sign.
const CALC_OPS = { SUM: 'Sum (+)', PRD: 'Product (×)', AVG: 'Average', MIN: 'Smallest', MAX: 'Largest', F: 'Formula' };
const NUM_DEFAULT = { dec: 2, sep: 0, neg: 0, cur: '', pre: true };
const jsq = (t) => JSON.stringify(String(t));                     // a JavaScript string
const sfnName = (n) => n.replace(/[\s+\-*/()\\]/g, (c) => '\\' + c); // a field name written in a formula
function calcTokens(expr) {
  const out = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i], s = i;
    if (/\s/.test(c)) { i++; continue; }
    if ('+-*/()'.includes(c)) { out.push({ t: 'op', v: c, s, e: ++i }); continue; }
    const m = /^(\d+(\.\d*)?|\.\d+)/.exec(expr.slice(i));
    if (m && !/[\p{L}_]/u.test(expr[i + m[0].length] || '')) { i += m[0].length; out.push({ t: 'num', v: +m[0], s, e: i }); continue; }
    let name = '';
    while (i < expr.length && !/[\s+\-*/()]/.test(expr[i])) { if (expr[i] === '\\' && i + 1 < expr.length) i++; name += expr[i++]; }
    out.push({ t: 'name', v: name, s, e: i });
  }
  return out;
}
function calcParse(expr) {                     // the formula as a tree; throws with a plain-words reason
  const tk = calcTokens(expr || '');
  let i = 0;
  const fail = (m) => { throw new Error(m); };
  const prim = () => {
    const t = tk[i++];
    if (!t) fail('The formula stops too soon.');
    if (t.t === 'num') return { n: t.v };
    if (t.t === 'name') return { f: t.v };
    if (t.v === '(') { const e = sum(); if (tk[i++]?.v !== ')') fail('A bracket is not closed.'); return e; }
    if (t.v === '-') return { op: 'neg', a: prim() };
    if (t.v === '+') return prim();
    fail(`"${t.v}" is in the wrong place.`);
  };
  const prod = () => { let a = prim(); while (tk[i]?.t === 'op' && '*/'.includes(tk[i].v)) { const op = tk[i++].v; a = { op, a, b: prim() }; } return a; };
  const sum = () => { let a = prod(); while (tk[i]?.t === 'op' && '+-'.includes(tk[i].v)) { const op = tk[i++].v; a = { op, a, b: prod() }; } return a; };
  if (!tk.length) fail('The formula is empty.');
  const e = sum();
  if (i < tk.length) {
    const t = tk[i];
    fail(t.v === ')' ? 'There is a ) without a (.' : t.t === 'op' ? `"${t.v}" is in the wrong place.`
      : `Two names or numbers in a row ("${tk[i - 1]?.v} ${t.v}"). A name with a space needs a \\ before the space: pick fields on the page to put them in for you.`);
  }
  return e;
}
function calcNames(a, out = []) { if (a.f !== undefined) out.push(a.f); if (a.a) calcNames(a.a, out); if (a.b) calcNames(a.b, out); return out; }
function calcEval(a, get) {
  if (a.n !== undefined) return a.n;
  if (a.f !== undefined) return get(a.f) ?? 0;
  if (a.op === 'neg') return -calcEval(a.a, get);
  const x = calcEval(a.a, get), y = calcEval(a.b, get);
  return a.op === '+' ? x + y : a.op === '-' ? x - y : a.op === '*' ? x * y : x / y;
}
function calcCompile(a) {
  if (a.n !== undefined) return String(a.n);
  if (a.f !== undefined) return `AFMakeNumber(getField(${jsq(a.f)}).value)`;
  if (a.op === 'neg') return `-(${calcCompile(a.a)})`;
  return `(${calcCompile(a.a)} ${a.op} ${calcCompile(a.b)})`;
}
function calcDeps(c) {
  if (!c) return [];
  if (c.op === 'F') { try { return calcNames(calcParse(c.expr)); } catch (e) { return []; } }
  return c.fields || [];
}
function renameInCalc(c, map) {                 // fields were renamed (Map old → new): formulas and lists follow
  if (!c || !map.size) return;
  if (c.fields) c.fields = c.fields.map((n) => map.get(n) ?? n);
  if (c.op === 'F' && c.expr) {
    let x = c.expr;
    for (const t of calcTokens(c.expr).reverse()) if (t.t === 'name' && map.has(t.v)) x = x.slice(0, t.s) + sfnName(map.get(t.v)) + x.slice(t.e);
    c.expr = x;
  }
}
function calcSummary(c) {
  if (c.op === 'JS') return '= (script)';
  if (c.op === 'F') return '= ' + (c.expr || '…');
  return `= ${CALC_OPS[c.op].replace(/ \(.*/, '').toLowerCase()} of ${c.fields.length === 1 ? c.fields[0] : c.fields.length + ' fields'}`;
}
function calcFromJs(js) {
  if (!js) return null;
  const sfn = js.match(/BVCALC([\s\S]*?)EVCALC/);
  if (sfn) return { op: 'F', expr: sfn[1].trim() };
  const m = js.match(/^\s*AFSimple_Calculate\(\s*["'](SUM|PRD|AVG|MIN|MAX)["']\s*,\s*(?:new\s+Array\s*\(([\s\S]*?)\)|\[([\s\S]*?)\])\s*\)\s*;?\s*$/);
  if (m) {
    const list = m[2] ?? m[3] ?? '', fields = [];
    for (const q of list.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)) fields.push((q[1] ?? q[2]).replace(/\\(.)/g, '$1'));
    return { op: m[1], fields };
  }
  return { op: 'JS', js };                       // a script of its own: kept as it is
}
function calcJs(c) {
  if (c.op === 'JS') return c.js;
  if (c.op === 'F') return `/** BVCALC ${c.expr.replace(/\*\//g, '* /')} EVCALC **/\nvar v = ${calcCompile(calcParse(c.expr))};\nevent.value = isFinite(v) ? v : "";`;
  return `AFSimple_Calculate("${c.op}", new Array(${c.fields.map(jsq).join(', ')}));`;
}
function calcValue(c, get) {                     // get(name) → a number or null (empty)
  if (!c || c.op === 'JS') return null;
  if (c.op === 'F') { try { return calcEval(calcParse(c.expr), get); } catch (e) { return null; } }
  const v = c.fields.map((n) => get(n) ?? 0);
  if (!v.length) return null;
  if (c.op === 'SUM') return v.reduce((a, b) => a + b, 0);
  if (c.op === 'PRD') return v.reduce((a, b) => a * b, 1);
  if (c.op === 'AVG') return v.reduce((a, b) => a + b, 0) / v.length;
  return c.op === 'MIN' ? Math.min(...v) : Math.max(...v);
}
function numFromJs(js) {
  const m = js?.match(/AFNumber_Format\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*\d+\s*,\s*["']((?:[^"'\\]|\\.)*)["']\s*,\s*(true|false)\s*\)/);
  return m ? { dec: +m[1], sep: +m[2], neg: +m[3], cur: m[4].replace(/\\(.)/g, '$1'), pre: m[5] === 'true' } : null;
}
function numJs(n, kind) {
  return `AFNumber_${kind}(${n.dec}, ${n.sep}, ${n.neg || 0}, 0, ${jsq(n.cur || '')}, ${n.pre !== false});`;
}
function parseNum(s, n = null) {                 // what someone typed ("£1,234.50") as a number; null when empty or not a number
  let t = String(s ?? '').trim();
  if (!t) return null;
  if (n && (n.sep === 2 || n.sep === 3)) t = t.replace(/\./g, '').replace(',', '.');
  const neg = /^\(.*\)$/.test(t) || /-/.test(t);
  t = t.replace(/[^\d.]/g, '');
  if (!t || t === '.') return null;
  const v = parseFloat(t);
  return Number.isFinite(v) ? (neg ? -v : v) : null;
}
function fmtNumber(v, n) {
  if (v == null || !Number.isFinite(v)) return '';
  const [ip, fp] = Math.abs(v).toFixed(Math.min(10, n.dec)).split('.');
  const group = n.sep === 0 ? ',' : n.sep === 2 ? '.' : '', point = n.sep === 2 || n.sep === 3 ? ',' : '.';
  let s = (group ? ip.replace(/\B(?=(\d{3})+(?!\d))/g, group) : ip) + (fp ? point + fp : '');
  if (n.cur) s = n.pre !== false ? n.cur + s : s + n.cur;
  return v < 0 && +Math.abs(v).toFixed(n.dec) !== 0 ? (n.neg === 2 || n.neg === 3 ? `(${s})` : '-' + s) : s;
}
// the order to work fields out in: anything a field uses comes before it (a loop is left where it is)
function calcOrder(names, depsOf) {
  const out = [], state = new Map(), set = new Set(names);
  const visit = (n) => {
    if (state.get(n)) return;
    state.set(n, 1);
    for (const d of depsOf(n)) if (set.has(d)) visit(d);
    out.push(n);
  };
  names.forEach(visit);
  return out;
}

/* ---------- doing the sums while someone fills in the form ---------- */
function fieldNumber(name) {
  const ws = S.allFields?.get(name);
  if (!ws?.length) return null;
  const w = ws[0];
  if (w.type === 'checkbox' || w.type === 'radiobutton') {      // a ticked box counts as its value ("5"), else nothing
    const on = ws.find((o) => fieldValue(o) === true);
    return on ? parseNum(on.exportValues) : null;
  }
  return parseNum(fieldValue(w), w.num);
}
function runCalcs() {                            // → the pages whose results changed
  const pages = new Set();
  if (scriptsOn()) return pages;                 // the form's own scripts do the sums
  for (const name of S.calcOrder || []) {
    const ws = S.allFields.get(name), w0 = ws[0];
    const v = calcValue(w0.calc, fieldNumber);
    const raw = v == null || !Number.isFinite(v) ? '' : String(+v.toFixed(10));
    for (const w of ws) {
      if (fieldValue(w) === raw) continue;
      storeField(w, raw);
      pages.add(w.page);
      if (w.el && w.el !== document.activeElement) w.el.value = w.num && raw !== '' ? fmtNumber(+raw, w.num) : raw;
    }
  }
  return pages;
}

/* ---------- the form's own scripts, in a sealed-off sandbox ---------- */
// Forms made in Adobe often carry scripts: totals, number and date formats, checks on what was typed, boxes that
// fill in from others. They run in pdf.js's sandbox (the one Firefox uses): a separate small JavaScript engine
// (QuickJS, compiled to WebAssembly) that can only see the form's fields and Adobe's form functions. It can't
// reach this page, the internet, files or pdFU's saved settings. Settings can turn it off; then pdFU
// does the plain sums itself (see runCalcs) and leaves other scripts alone.
const SCRIPTS_KEY = 'quickpdf.formScripts.v1';
const scriptsWanted = () => loadJson(SCRIPTS_KEY, true) !== false;
const SCRIPT = { sb: null, pdf: null, ids: null, user: false, state: new Map() };
// The sandbox runs in a worker of its own. A script that runs on and on (an endless loop, or one eating memory)
// would otherwise freeze pdFU: here the page sees it has stopped answering, ends the worker and carries on.
const SB_LIMIT = 4000;                         // ms one script event may take before it counts as stuck
let sandboxUrl = null;
async function newSandbox(data) {              // → { dispatchEvent, nukeSandbox } once the sandbox has started
  const url = (sandboxUrl ||= await blobUrl('sandbox-worker.mjs', 'text/javascript'));
  const wasm = await resource('quickjs.wasm');
  const w = new Worker(url, { type: 'module', name: 'form scripts' });
  const sb = {
    n: 0, pending: new Map(), updates: [], dead: false, ready: false, timer: 0,
    dispatchEvent(ev) {
      if (sb.dead) return;
      const n = ++sb.n;
      sb.pending.set(n, performance.now());
      w.postMessage({ t: 'event', n, ev });
      if (!sb.timer) sb.timer = setInterval(watch, 500);
    },
    nukeSandbox() { if (sb.dead) return; sb.dead = true; clearInterval(sb.timer); w.terminate(); },
  };
  const watch = () => {
    const now = performance.now();
    for (const t of sb.pending.values()) if (now - t > SB_LIMIT) { scriptsStuck(sb, 'stopped responding'); return; }
    if (!sb.pending.size) { clearInterval(sb.timer); sb.timer = 0; }
  };
  return new Promise((ok, fail) => {
    const giveUp = setTimeout(() => { sb.nukeSandbox(); fail(new Error('the form scripts took too long to start')); }, 8000);
    const broken = (msg) => { clearTimeout(giveUp); if (sb.ready) scriptsStuck(sb, 'stopped working'); else { sb.nukeSandbox(); fail(new Error(msg)); } };
    w.onmessage = (e) => {
      const m = e.data;
      if (sb.dead) return;
      if (m.t === 'ready') { clearTimeout(giveUp); sb.ready = true; ok(sb); }
      else if (m.t === 'done') sb.pending.delete(m.n);
      else if (m.t === 'update') {
        const now = performance.now();
        sb.updates.push(now);
        while (now - sb.updates[0] > 1000) sb.updates.shift();
        if (sb.updates.length > 5000) { scriptsStuck(sb, 'kept the page too busy'); return; }
        window.dispatchEvent(new CustomEvent('updatefromsandbox', { detail: m.d }));
      } else if (m.t === 'alert') scriptAlert(m.m);
      else if (m.t === 'error') { if (m.n) sb.pending.delete(m.n); if (m.fatal) broken(m.m); else console.warn('Form script:', m.m); }
    };
    w.onerror = (e) => { e.preventDefault?.(); broken(e.message || 'the form scripts failed'); };
    w.postMessage({ t: 'create', wasm, data });
  });
}
function scriptsStuck(sb, why) {               // end a runaway sandbox; pdFU does the plain totals from here on
  if (SCRIPT.sb !== sb) { sb.nukeSandbox(); return; }
  const pdf = SCRIPT.pdf;
  stopScripts();
  SCRIPT.off = pdf;                            // not again for this file
  if (pdf !== S.pdf) return;
  const pages = runCalcs();
  if (pages?.size) refreshFieldPages(pages);
  toast(`⚠ This form's own scripts ${why}`, 'pdFU stopped them for this file. Totals are still added up; the form\'s other scripts are off.', 9000, true);
}
let scriptAlerts = [];
function scriptAlert(msg) {                    // a form's message: as Adobe shows it, but never a flood of them
  if (!scriptsOn()) return;
  const now = Date.now();
  scriptAlerts = scriptAlerts.filter((t) => now - t < 10000);
  if (scriptAlerts.length >= 3) { toast('Form message', msg.slice(0, 200), 5000); return; }
  scriptAlerts.push(now);
  alert(msg);
}
// printing or saving asked for by a script: only straight after a click or key press, and not over and over
SCRIPT.lastUser = 0;
for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, () => { SCRIPT.lastUser = Date.now(); }, true);
function scriptMay(what) {
  const now = Date.now();
  if (now - SCRIPT.lastUser > 2000 || now - (SCRIPT['last' + what] || 0) < 10000) return false;
  SCRIPT['last' + what] = now;
  return true;
}
function stopScripts() {
  const sb = SCRIPT.sb;
  Object.assign(SCRIPT, { sb: null, pdf: null, ids: null, user: false, state: new Map() });
  if (sb) try { sb.nukeSandbox(); } catch (e) { /* gone already */ }
}
const scriptsOn = () => !!SCRIPT.sb && SCRIPT.pdf === S.pdf;
function toSandbox(ev, user = true) {
  const sb = SCRIPT.sb;
  if (!sb || SCRIPT.pdf !== S.pdf) return;
  if (user) SCRIPT.user = true;
  setTimeout(() => { if (SCRIPT.sb === sb) sb.dispatchEvent(ev); }, 0);
}
async function startScripts(pdf, objs, restored) {
  stopScripts();
  if (!scriptsWanted() || !objs || SCRIPT.off === pdf) return false;
  const has = (o) => o?.actions && (o.actions instanceof Map ? o.actions.size : Object.keys(o.actions).length);
  const list = objs instanceof Map ? [...objs.values()].flat() : Object.values(objs).flat();
  let docActions = null, order = null, meta = null;
  try { [docActions, order, meta] = await Promise.all([pdf.getJSActions(), pdf.getCalculationOrderIds(), pdf.getMetadata().catch(() => null)]); }
  catch (e) { return false; }
  if (!list.some(has) && !docActions) return false;          // nothing to run: no sandbox at all
  if (pdf !== S.pdf) return false;
  try {
    const sb = await newSandbox({ objects: objs, calculationOrder: order, appInfo: { platform: navigator.platform, language: navigator.language },
                                  docInfo: { ...(meta?.info || {}), filename: S.fileName || '', numPages: pdf.numPages, actions: docActions } });
    if (pdf !== S.pdf) { sb.nukeSandbox(); return false; }
    Object.assign(SCRIPT, { sb, pdf, ids: new Set(list.map((o) => o.id)), user: false, state: new Map() });
  } catch (e) { console.warn('Form scripts could not start; doing plain sums instead', e); stopScripts(); return false; }
  toSandbox({ id: 'doc', name: 'Open' }, false);
  const cur = currentPage(), pg = S.pages[cur];
  pg?.proxy?.getJSActions().then((actions) => toSandbox({ id: 'page', name: 'PageOpen', pageNumber: cur + 1, actions }, false)).catch(() => {});
  // answers brought back by recovery: tell the scripts, so the totals take them in
  for (const [id, v] of Object.entries(restored || {})) {
    const w = S.widgetById.get(id);
    if (w?.type === 'text') toSandbox({ id, name: 'Keystroke', value: String(v ?? ''), willCommit: true, commitKey: 1, selStart: 0, selEnd: 0 }, false);
  }
  return true;
}
const fieldState = (id) => SCRIPT.state.get(id) || SCRIPT.state.set(id, { formatted: null, committed: null, focused: false, waiting: false, queue: [], commitLater: null }).get(id);
let scriptPages = new Set(), scriptTimer = 0;
// what the scripts change: values, formatted values, hidden or locked fields; also a few viewer commands
window.addEventListener('updatefromsandbox', (e) => {
  if (!scriptsOn()) return;
  const d = { ...(e.detail || {}) }, { id, siblings, command, value } = d;
  if (!id) {
    if (command === 'print') { if (scriptMay('Print')) printDoc(); }
    else if (command === 'SaveAs') { if (scriptMay('Save')) saveAs(); }
    else if (command === 'page-num') goToPage(value);
    else if (command === 'FirstPage') goToPage(0);
    else if (command === 'LastPage') goToPage(S.pages.length - 1);
    else if (command === 'NextPage') goToPage(currentPage() + 1);
    else if (command === 'PrevPage') goToPage(currentPage() - 1);
    else if (command === 'error') console.warn('Form script:', value);
    else if (command === 'println') console.log('Form script:', value);
    return;
  }
  delete d.id; delete d.siblings;
  for (const fid of siblings ? [id, ...siblings] : [id]) {
    const w = S.widgetById.get(fid);
    if (!w) { if (SCRIPT.ids?.has(fid)) S.pdf.annotationStorage.setValue(fid, d); continue; }
    if (scriptUpdate(w, d)) scriptPages.add(w.page);
  }
  clearTimeout(scriptTimer);
  scriptTimer = setTimeout(() => { const p = scriptPages; scriptPages = new Set(); if (p.size) refreshFieldPages(p); }, 30);
});
function scriptUpdate(w, d) {                   // → true when the page needs drawing again
  const el = w.el, st = fieldState(w.id), store = S.pdf.annotationStorage;
  let redraw = false;
  if ('value' in d) {
    let v = d.value;
    if (w.type === 'checkbox') v = v !== 'Off' && v !== false && v != null;
    else if (w.type === 'radiobutton') v = v === true || (v != null && v === w.exportValues);
    else v = v == null ? '' : String(v);
    if (fieldValue(w) !== v) { if (SCRIPT.user) { S.dirty = true; updateTitle(); } redraw = true; }
    S.formVals[w.id] = v;
    store.setValue(w.id, { value: v });
    st.formatted = null;
    if (el && 'value' in el && w.type !== 'checkbox' && w.type !== 'radiobutton') el.value = v;
  }
  if ('formattedValue' in d && w.type === 'text') {
    st.formatted = d.formattedValue;
    store.setValue(w.id, { formattedValue: d.formattedValue });
    if (el && el !== document.activeElement && d.formattedValue != null) el.value = d.formattedValue;
    redraw = true;
  }
  if (d.selRange && el === document.activeElement && el.setSelectionRange) try { el.setSelectionRange(...d.selRange); } catch (e) { /* not a text box */ }
  if (d.selRange && st.waiting && el) setTimeout(() => keyDone(w, el), 0);       // the answer to a key: the next one can go
  const hide = 'hidden' in d ? !!d.hidden : 'display' in d ? d.display % 2 === 1 : null;
  if (hide !== null) { if (el) el.style.visibility = hide ? 'hidden' : ''; store.setValue(w.id, { noView: hide, noPrint: hide }); redraw = true; }
  if ('print' in d) store.setValue(w.id, { noPrint: !d.print });
  if ('readonly' in d && el) el.disabled = !!d.readonly;
  if ('editable' in d && el) el.disabled = !d.editable;
  if ('charLimit' in d && el && 'maxLength' in el) { if (d.charLimit) el.maxLength = d.charLimit; else el.removeAttribute('maxLength'); }
  if (d.focus && el) setTimeout(() => el.focus(), 0);
  if (Array.isArray(d.items) && el?.tagName === 'SELECT') {
    el.innerHTML = d.items.map((o) => `<option value="${esc(o.exportValue)}">${esc(o.displayValue)}</option>`).join('');
    store.setValue(w.id, { items: d.items });
  }
  return redraw;
}
// a date field refuses a date that doesn't exist (13/05/2027, 02/30/2027) instead of letting it roll into another month or year
const MONTH3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function dateOk(fmt, text) {                     // → true for an empty box, a real date, or something too unusual to judge
  const t = text.trim();
  if (!t || !fmt) return true;
  const toks = fmt.match(/yyyy|yy|mmmm|mmm|mm|m|dd|d|HH|H|hh|h|MM|ss|tt/g) || [];
  let parts = t.match(/[A-Za-z]+|\d+/g) || [];
  if (parts.length === 1 && /^\d+$/.test(parts[0]) && toks.every((k) => /^(yyyy|yy|mm|dd)$/.test(k))) {   // typed without separators: 12192026
    const w = toks.map((k) => k.length), all = parts[0];
    if (all.length !== w.reduce((a, b) => a + b, 0)) return false;
    let i = 0; parts = w.map((n) => all.slice(i, (i += n)));
  }
  if (parts.length !== toks.length) return true;  // a shape we don't know: the form's own script decides
  let y = 2000, m = null, d = null;
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i], v = parts[i], n = +v;
    if (/^m{3,4}$/.test(k)) { const j = MONTH3.indexOf(v.slice(0, 3).toLowerCase()); if (j < 0) return false; m = j + 1; continue; }
    if (!/^\d+$/.test(v)) return k === 'tt' ? /^(am|pm|a|p)$/i.test(v) : false;
    if (k === 'yyyy' || k === 'yy') y = k === 'yy' ? 2000 + n : n;
    else if (k === 'mm' || k === 'm') m = n;
    else if (k === 'dd' || k === 'd') d = n;
    else if (/^[Hh]/.test(k) && n > (k[0] === 'H' ? 23 : 12)) return false;
    else if ((k === 'MM' || k === 'ss') && n > 59) return false;
  }
  if (m !== null && (m < 1 || m > 12)) return false;
  if (d !== null) { const last = new Date(y, m || 1, 0).getDate(); if (d < 1 || d > (m ? last : 31)) return false; }
  return true;
}
function badDate(w, el) {                         // → true when the date was refused: the box keeps the typing to fix
  if (!w.dateFmt || dateOk(w.dateFmt, el.value)) return false;
  const st = fieldState(w.id);
  const good = st.good ?? '';
  storeField(w, good);                           // what gets saved stays the last real date (or empty)
  st.committed = el.value;
  toast(`"${el.value.trim()}" isn't a real date`, `Type it as ${w.dateFmt} (months go from 1 to 12). Esc puts back what was there.`, 5000, true);
  setTimeout(() => { if (el.isConnected) { const typed = el.value; el.focus(); el.value = typed; el.select(); } }, 0);
  return true;
}
// what someone does in a field, told to the scripts the way Adobe and Firefox tell them
const hasAction = (w, k) => (w.actions instanceof Map ? w.actions.has(k) : !!w.actions?.[k]);
pagesEl.addEventListener('focusin', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (w?.dateFmt && !fieldState(w.id).fixing) fieldState(w.id).good = dateOk(w.dateFmt, el.value) ? el.value : '';
  if (w) fieldState(w.id).fixing = false;
  if (!w || !scriptsOn()) return;
  const st = fieldState(w.id);
  if (st.focused) return;
  st.focused = true;
  if (w.type === 'text') { st.committed = el.value; st.commitKey = 1; }
  if (hasAction(w, 'Focus')) toSandbox({ id: w.id, name: 'Focus', value: 'value' in el && w.type !== 'checkbox' && w.type !== 'radiobutton' ? el.value : fieldValue(w) });
});
pagesEl.addEventListener('focusout', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (w?.dateFmt && document.hasFocus() && badDate(w, el)) { fieldState(w.id).fixing = true; return; }   // stays in the box to fix it
  if (!w || !scriptsOn()) return;
  const st = fieldState(w.id);
  st.focused = false;
  if (w.type === 'text') commitText(w, el, st.commitKey || 1);
  if (hasAction(w, 'Blur')) toSandbox({ id: w.id, name: 'Blur', value: w.type === 'text' ? el.value : fieldValue(w) });
  if (w.type === 'text' && st.formatted != null) setTimeout(() => { if (document.activeElement !== el && st.formatted != null) el.value = st.formatted; }, 0);
});
pagesEl.addEventListener('keydown', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (w?.dateFmt && e.key === 'Escape' && !dateOk(w.dateFmt, el.value)) { el.value = fieldState(w.id).good ?? ''; storeField(w, el.value); }
  if (w?.dateFmt && e.key === 'Enter' && badDate(w, el)) { e.preventDefault(); e.stopPropagation(); return; }
  if (!w || w.type !== 'text' || !scriptsOn()) return;
  const st = fieldState(w.id);
  st.commitKey = 1;
  let key = -1;
  if (e.key === 'Escape') key = 0;
  else if (e.key === 'Enter' && el.tagName !== 'TEXTAREA') key = 2;
  else if (e.key === 'Tab') st.commitKey = 3;
  else if ((st.waiting || st.queue.length) && /^(Home|End|ArrowLeft|ArrowRight)$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault(); st.queue.push({ nav: e.key, shift: e.shiftKey });     // moving the caret waits for the keys before it
  }
  if (key !== -1) commitText(w, el, key);
}, true);
function commitText(w, el, key) {                // Enter, Tab, Esc or leaving the field: the script checks the whole value
  const st = fieldState(w.id);
  if (st.waiting || st.queue.length) { st.commitLater = key; return; }      // after the keys still on their way
  if (st.committed === el.value) return;
  st.committed = el.value;
  toSandbox({ id: w.id, name: 'Keystroke', value: el.value, willCommit: true, commitKey: key, selStart: el.selectionStart, selEnd: el.selectionEnd });
}
// a field with its own keystroke script (numbers only, dates…): each key goes to the script, which answers with the new value
pagesEl.addEventListener('beforeinput', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (!w || w.type !== 'text' || !scriptsOn() || !hasAction(w, 'Keystroke') || e.isComposing) return;
  const key = { type: e.inputType, data: e.data ?? (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' ? e.dataTransfer?.getData('text/plain') || '' : '') };
  e.preventDefault();
  const st = fieldState(w.id);
  if (st.waiting) st.queue.push(key);            // typing faster than the script answers: each key waits its turn
  else sendKey(w, el, key);
});
function sendKey(w, el, key) {
  const st = fieldState(w.id), { value, selectionStart: a, selectionEnd: b } = el;
  let s0 = a, s1 = b;
  if (key.type === 'deleteContentBackward' && a === b) s0 = Math.max(0, a - 1);
  else if (key.type === 'deleteContentForward' && a === b) s1 = b + 1;
  else if (key.type === 'deleteWordBackward') { while (s0 > 0 && !/\w/.test(value[s0 - 1])) s0--; while (s0 > 0 && /\w/.test(value[s0 - 1])) s0--; }
  else if (key.type === 'deleteWordForward') { const m = value.substring(a).match(/^\W*\w*/); if (m) s1 += m[0].length; }
  st.committed = null; st.waiting = true;
  clearTimeout(st.timer);
  st.timer = setTimeout(() => keyDone(w, el), 500);        // a script that never answers doesn't hold the field forever
  toSandbox({ id: w.id, name: 'Keystroke', value, change: key.data || '', willCommit: false, selStart: s0, selEnd: s1 });
}
function moveCaret(el, { nav, shift }) {
  const n = el.value.length, a = el.selectionStart, b = el.selectionEnd, back = el.selectionDirection === 'backward';
  const head = back ? a : b, anchor = back ? b : a;
  const to = nav === 'Home' ? 0 : nav === 'End' ? n : Math.max(0, Math.min(n, (shift ? head : nav === 'ArrowLeft' ? a : b) + (shift || a === b ? (nav === 'ArrowLeft' ? -1 : 1) : 0)));
  if (!shift) el.setSelectionRange(to, to);
  else el.setSelectionRange(Math.min(anchor, to), Math.max(anchor, to), to < anchor ? 'backward' : 'forward');
}
function keyDone(w, el) {
  const st = fieldState(w.id);
  if (!st.waiting) return;
  st.waiting = false; clearTimeout(st.timer);
  while (st.queue.length && st.queue[0].nav) moveCaret(el, st.queue.shift());
  if (st.queue.length) sendKey(w, el, st.queue.shift());
  else if (st.commitLater != null) { const k = st.commitLater; st.commitLater = null; commitText(w, el, k); }
}
function scriptChoice(w, el) {                   // a tick box, radio button or list changed
  if (!scriptsOn()) return;
  if (w.type === 'combobox' || w.type === 'listbox') {
    const opt = el.selectedOptions?.[0];
    toSandbox({ id: w.id, name: 'Keystroke', value: el.value, change: opt?.textContent ?? el.value, changeEx: el.value, willCommit: true, commitKey: 1, keyDown: false });
    for (const name of ['Validate', 'Action']) if (hasAction(w, name)) toSandbox({ id: w.id, name, value: el.value });
  } else {
    const v = fieldValue(w);
    for (const name of ['Validate', 'Action']) toSandbox({ id: w.id, name, value: v });
  }
}
let calcTimer = 0;
function calcSoon() {                            // typing: the totals follow a moment later
  if (!S.calcOrder?.length || scriptsOn()) return;
  clearTimeout(calcTimer);
  calcTimer = setTimeout(() => { const p = runCalcs(); if (p.size) refreshFieldPages(p); }, 120);
}
const FIELD_TYPES = new Set(['text', 'checkbox', 'radiobutton', 'combobox', 'listbox']);
S.fields = new Map(); S.fieldById = new Map(); S.formVals = {};
let formToken = 0;
async function loadFormFields(vals = null) {
  const pdf = S.pdf, token = S.docToken, mine = ++formToken;
  S.fields = new Map(); S.fieldById = new Map(); S.formVals = {};
  let objs = null;
  try { objs = await pdf.getFieldObjects(); } catch (e) { console.warn('form fields', e); }
  if (pdf !== S.pdf || token !== S.docToken || mine !== formToken) return 0;
  S.allFields = new Map(); S.calcOrder = []; S.widgetById = new Map();
  stopScripts();
  const jsOf = (f, k) => { const a = f.actions instanceof Map ? f.actions.get(k) : f.actions?.[k]; return Array.isArray(a) ? a.join('\n') : a || ''; };
  for (const [name, list] of (objs instanceof Map ? [...objs] : Object.entries(objs || {}))) {   // a Map in pdf.js 6
    for (const f of list) {
      if (!FIELD_TYPES.has(f.type)) continue;
      const w = { ...f, name };
      if (f.type === 'text') { w.dateFmt = (jsOf(f, 'Format').match(/AFDate_(?:Format|Keystroke)Ex\(\s*["']([^"']+)/) || jsOf(f, 'Keystroke').match(/AFDate_KeystrokeEx\(\s*["']([^"']+)/) || [])[1] || null; w.num = numFromJs(jsOf(f, 'Format')); w.calc = calcFromJs(jsOf(f, 'Calculate')); if (w.calc?.op === 'JS') w.calc = null; }
      if (!S.allFields.has(name)) S.allFields.set(name, []);
      S.allFields.get(name).push(w);
      S.widgetById.set(w.id, w);
      if (!f.editable || f.hidden || !f.rect || !(f.page >= 0) || !S.pages[f.page]) continue;
      if (!S.fields.has(f.page)) S.fields.set(f.page, []);
      S.fields.get(f.page).push(w);
      S.fieldById.set(w.id, w);
    }
  }
  const calcs = [...S.allFields].filter(([, ws]) => ws[0].calc).map(([n]) => n);
  S.calcOrder = calcOrder(calcs, (n) => calcDeps(S.allFields.get(n)[0].calc));
  if (vals) for (const [id, v] of Object.entries(vals)) { const w = S.fieldById.get(id); if (w) storeField(w, v); }
  S.fieldTabs = S.fieldById.size ? await fieldTabOrder(S.baseBytes) : null;
  if (pdf !== S.pdf || token !== S.docToken || mine !== formToken) return 0;
  for (const pg of S.pages) placeFields(pg);
  if (!FORM.on && await startScripts(pdf, objs, vals)) { if (pdf !== S.pdf) return 0; }
  else if (vals) runCalcs();
  if (vals && Object.keys(S.formVals).length) refreshFieldPages(new Set([...S.fields.keys()]));
  return S.fieldById.size;
}
function fieldValue(w) {                      // what the field holds now: text, true/false for ticks, export value for lists
  if (w.id in S.formVals) return S.formVals[w.id];
  if (w.type === 'checkbox' || w.type === 'radiobutton') return w.value === w.exportValues;
  if (w.type === 'text') return w.value || '';
  return w.value ?? '';
}
function storeField(w, v) {                    // a number field keeps the number, and shows it formatted ("£1,234.50")
  S.formVals[w.id] = v;
  const n = w.num && typeof v === 'string' ? parseNum(v, w.num) : null;
  S.pdf.annotationStorage.setValue(w.id, n == null ? { value: v } : { value: v, formattedValue: fmtNumber(n, w.num) });
}
function sameName(w) { const out = []; for (const list of S.fields.values()) for (const o of list) if (o.name === w.name) out.push(o); return out; }
function setField(w, v, from = null) {         // a change by the user: the same field elsewhere follows
  const pages = new Set();
  for (const o of sameName(w)) {
    let ov = v;
    if (w.type === 'checkbox' && o.type === 'checkbox') ov = !!v && o.exportValues === w.exportValues;
    else if (w.type === 'radiobutton' && o.type === 'radiobutton') ov = o.id === w.id ? true : (o.exportValues === w.exportValues && !!v);
    else if (o.type !== w.type) continue;
    if (fieldValue(o) === ov && o.id in S.formVals) continue;
    storeField(o, ov);
    pages.add(o.page);
    if (o.el && o.el !== from && 'value' in o.el && o.type !== 'checkbox' && o.type !== 'radiobutton') o.el.value = ov ?? '';
  }
  S.dirty = true; updateTitle();
  return pages;
}
function refreshFieldPages(pages) {           // draw those pages again, with the answers
  for (const pi of pages) { const pg = S.pages[pi]; if (pg) { pg.gen = (pg.gen || 0) + 1; pg.baseScale = 0; if (pg.detail) pg.detailScale = 0; } }
  scheduleRender(0);
}
// how Tab goes through each page's fields, as Adobe and Edge do it: the page's Rows or Columns setting, else the
// order the page lists its fields in (Map: field id → place in the list)
async function fieldTabOrder(bytes) {
  const out = new Map();
  if (!bytes || bytes.length > 40e6) return out;                    // a huge file: reading order will do
  try {
    const P = PDFLib, doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
    doc.getPages().forEach((page, i) => {
      const t = page.node.get(P.PDFName.of('Tabs'))?.decodeText?.();
      if (t === 'R' || t === 'C') { out.set(i, t); return; }
      const a = page.node.Annots(), m = new Map();
      if (a) for (let k = 0; k < a.size(); k++) { const r = a.get(k); if (r instanceof P.PDFRef) m.set(`${r.objectNumber}R${r.generationNumber || ''}`, k); }
      out.set(i, m);
    });
  } catch (e) { console.warn('tab order', e); }
  return out;
}
function placeFields(pg) {
  pg.forms?.remove(); pg.forms = null;
  const list = S.fields.get(pg.index);
  if (!list?.length) return;
  const box = document.createElement('div');
  box.className = 'forms';
  const how = S.fieldTabs?.get(pg.index);
  let order;
  if (how instanceof Map && list.every((w) => how.has(w.id))) order = list.slice().sort((a, b) => how.get(a.id) - how.get(b.id));
  else {                                                     // rows (also when unknown) or columns, as the form builder shows them
    const boxes = list.map((f) => { const a = apply6(pg.transform, f.rect[0], f.rect[1]), b = apply6(pg.transform, f.rect[2], f.rect[3]);
      return { f, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) }; });
    order = bandOrder(boxes, how === 'C').map((o) => o.f);
  }
  for (const w of order) {
    const [x1, y1, x2, y2] = w.rect;
    const pts = [[x1, y1], [x2, y1], [x1, y2], [x2, y2]].map(([x, y]) => apply6(pg.transform, x, y));
    const l = Math.min(...pts.map((p) => p[0])), r = Math.max(...pts.map((p) => p[0]));
    const t = Math.min(...pts.map((p) => p[1])), b = Math.max(...pts.map((p) => p[1]));
    let el;
    if (w.type === 'text') {
      el = document.createElement(w.multiline ? 'textarea' : 'input');
      if (!w.multiline) el.type = w.password ? 'password' : 'text';
      if (w.charLimit > 0) el.maxLength = w.charLimit;
      el.value = fieldValue(w);
      el.spellcheck = false;
    } else if (w.type === 'combobox' || w.type === 'listbox') {
      el = document.createElement('select');
      const cur = fieldValue(w);
      el.innerHTML = (w.items || []).map((o) => `<option value="${esc(o.exportValue)}">${esc(o.displayValue)}</option>`).join('');
      if (!(w.items || []).some((o) => o.exportValue === cur)) el.insertAdjacentHTML('afterbegin', '<option value="" hidden></option>');
      el.value = cur ?? '';
    } else {
      el = document.createElement('button');
      el.type = 'button';
    }
    el.className = 'qp-field f-' + w.type;
    if (w.type === 'text' && w.comb && w.charLimit > 0 && !w.multiline) { el.classList.add('comb'); el.style.setProperty('--cw', (r - l) / w.charLimit); }   // a letter in each box
    el.title = w.name;
    Object.assign(el.style, { left: (l / pg.w) * 100 + '%', top: (t / pg.h) * 100 + '%', width: ((r - l) / pg.w) * 100 + '%', height: ((b - t) / pg.h) * 100 + '%' });
    el.style.setProperty('--fs', Math.max(6, Math.min(12, (b - t) * (w.multiline ? 0.5 : 0.7))));
    el.dataset.fid = w.id;
    w.el = el;
    box.appendChild(el);
  }
  pg.forms = box;
  pg.el.appendChild(box);
}
pagesEl.addEventListener('input', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (!w || w.type !== 'text') return;
  setField(w, el.value, el);
  calcSoon();
});
pagesEl.addEventListener('change', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (!w) return;
  if (w.type === 'text') refreshFieldPages(new Set([...sameName(w).map((o) => o.page), ...runCalcs()]));
  else if (w.type === 'combobox' || w.type === 'listbox') { refreshFieldPages(new Set([...setField(w, el.value, el), ...runCalcs()])); scriptChoice(w, el); }
});
pagesEl.addEventListener('click', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (!w || (w.type !== 'checkbox' && w.type !== 'radiobutton')) return;
  refreshFieldPages(new Set([...setField(w, w.type === 'radiobutton' ? true : !fieldValue(w)), ...runCalcs()]));
  scriptChoice(w, el);
});
pagesEl.addEventListener('focusin', (e) => { const el = e.target.closest('.qp-field'); if (el) el.classList.add('editing'); });
pagesEl.addEventListener('focusout', (e) => {
  const el = e.target.closest('.qp-field'), w = el && S.fieldById.get(el.dataset.fid);
  if (!el) return;
  if (w?.type === 'text') { refreshFieldPages(sameName(w).map((o) => o.page)); setTimeout(() => el.classList.remove('editing'), 250); }
  else el.classList.remove('editing');
});
pagesEl.addEventListener('keydown', (e) => {
  const el = e.target.closest('.qp-field');
  if (el && e.key === 'Escape') { e.stopPropagation(); el.blur(); viewer.focus({ preventScroll: true }); }
});
// one of our own markups on top of a field: clicking takes the markup, not the field
pagesEl.addEventListener('mousedown', (e) => {
  if (S.tool !== 'select' || !e.target.closest('.qp-field')) return;
  const pg = pageAt(e.clientX, e.clientY);
  if (pg) { const [x, y] = toPage(pg, e); if (hitItem(pg.index, x, y) || hitHandle(pg.index, x, y)) e.preventDefault(); }
}, true);
// the file with the answers written in (the clean copy itself when nothing was typed)
async function currentBytes() {
  if (!S.pdf || !Object.keys(S.formVals).length) return S.baseBytes;
  return new Uint8Array(await S.pdf.saveDocument());
}

/* ============================== Form builder (Make form) ============================== */
// A mode like the Pages view: the PDF's fields become boxes you can add, move, resize, rename and set up.
// While it's on, the page pictures leave the fields out (we draw the boxes), and the other markups are locked.
// Done writes real form fields into the clean copy of the PDF (untouched fields from other programs stay
// exactly as they were) and reopens it, so the form can be filled in straight away. Ctrl+Z after Done undoes it all.
const FIELD_TYPES_UI = [
  ['text', 'Text', 'One line of text'], ['multiline', 'Multi-line', 'A box for several lines of text'],
  ['check', 'Tick box', 'A box to tick'], ['radio', 'Radio button', 'Pick one of several: buttons with the same name form a group'],
  ['dropdown', 'Drop-down', 'Pick from a list'], ['date', 'Date', 'A date (Adobe shows a date picker)'],
  ['signature', 'Signature', 'An empty box someone signs in Adobe (with a digital ID)'],
];
const FIELD_DEFAULT = { text: [160, 18], multiline: [240, 56], check: [12, 12], radio: [12, 12], dropdown: [130, 18], date: [96, 18], signature: [180, 42] };
const FIELD_WORD = { text: 'Text', multiline: 'Text', check: 'Tick box', radio: 'Choice', dropdown: 'List', date: 'Date', signature: 'Signature' };
const DATE_FORMATS = ['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'd mmm yyyy'];
const FIELD_PROPS = ['ftype', 'name', 'opt', 'options', 'value', 'fontSize', 'align', 'maxLen', 'dateFmt', 'required', 'readOnly', 'border',
                     'font', 'color', 'bc', 'bw', 'bg', 'num', 'calc', 'aaJs', 'comb', 'fit'];
// the fonts every PDF reader has built in: [name shown, pdf-lib name, CSS for the preview, weight]
const STD_FONTS = {
  Helv: ['Helvetica', 'Helvetica', 'Helvetica, Arial, sans-serif', 400], HeBo: ['Helvetica Bold', 'HelveticaBold', 'Helvetica, Arial, sans-serif', 700],
  TiRo: ['Times', 'TimesRoman', '"Times New Roman", Times, serif', 400], TiBo: ['Times Bold', 'TimesRomanBold', '"Times New Roman", Times, serif', 700],
  Cour: ['Courier', 'Courier', '"Courier New", Courier, monospace', 400], CoBo: ['Courier Bold', 'CourierBold', '"Courier New", Courier, monospace', 700],
};
// how a new field looks when there is nothing to match: Helvetica in black, a thin grey border, no fill
const FIELD_STYLE = { font: 'Helv', color: '#000000', bc: '#737373', bw: 1, bg: '' };
const unitHex = (a) => '#' + a.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
function pdfColorHex(c) {                                  // PDF colour numbers (grey, RGB or CMYK) as #rrggbb; '' for none
  if (!c?.length) return '';
  if (c.length === 1) return unitHex([c[0], c[0], c[0]]);
  if (c.length === 3) return unitHex(c);
  if (c.length === 4) return unitHex([0, 1, 2].map((i) => (1 - c[i]) * (1 - c[3])));
  return '';
}
function stdFontFor(base) {                                // the built-in font nearest a font's name (Arial → Helvetica, Garamond → Times…)
  const b = base.replace(/^[A-Z]{6}\+/, ''), bold = /bold|black|heavy|semibold|demi|,bd\b|-bd\b/i.test(b);
  const fam = /courier|mono|consol/i.test(b) ? 'Co' : /times|roman|serif|georgia|garamond|cambria|antiqua|palatino|minion/i.test(b) && !/sans/i.test(b) ? 'Ti' : 'He';
  return { He: bold ? 'HeBo' : 'Helv', Ti: bold ? 'TiBo' : 'TiRo', Co: bold ? 'CoBo' : 'Cour' }[fam];
}
function fieldFontCss(font) {                              // [family, weight] for drawing a field's font on screen
  const dr = font?.startsWith('dr:') ? FORM.drFonts.find((d) => d.key === font.slice(3)) : null;
  const std = STD_FONTS[dr ? dr.std : font] || STD_FONTS.Helv;
  return [dr ? `"${dr.label}", ${std[2]}` : std[2], std[3]];
}
const FORM = { on: false, type: 'text', bytes: null, orig: [], drFonts: [], undoLen: 0, redoBefore: null, itemsBefore: null, before: null, panelKey: null,
               tabView: false, tabSig: '', tabNext: null, tabNums: null };
const isField = (it) => it.kind === 'field';
const DATE_FMT_KEY = 'quickpdf.dateFmt.v1';     // the date format chosen in Settings ('' = from Edge's language)
const autoDateFmt = () => (/^en-US/i.test(navigator.language || '') ? 'mm/dd/yyyy' : 'dd/mm/yyyy');
const defaultDateFmt = () => { const v = loadJson(DATE_FMT_KEY, ''); return DATE_FORMATS.includes(v) ? v : autoDateFmt(); };
function fieldSig(its) {
  return JSON.stringify(its.map((it) => [it.page, +it.x.toFixed(2), +it.y.toFixed(2), +it.w.toFixed(2), +it.h.toFixed(2), ...FIELD_PROPS.map((k) => it[k] ?? null)]));
}
// the largest size up to `size` at which a line of text fits `width` (Shrink long text to fit)
let fitCtx;
function fitFieldSize(text, family, weight, size, width) {
  fitCtx ??= document.createElement('canvas').getContext('2d');
  fitCtx.font = `${weight} 100px ${family}`;
  const w = (fitCtx.measureText(text).width / 100) * size;
  return w > width && w > 0 ? Math.max(4, Math.floor(((size * width) / w) * 4) / 4) : size;
}
function fieldSvg(it, z) {
  const sel = S.selected.has(it.id), c = '#2f6fdf', sw = `stroke-width="${sel ? 1.6 : 1}" vector-effect="non-scaling-stroke"`;
  const [ff, fw] = fieldFontCss(it.font), ink = it.color || '#222';
  let fs = Math.max(4, Math.min(it.h * 0.62, it.fontSize || 11));
  if (it.fit && it.fontSize > 0 && typeof it.value === 'string' && it.value) fs = fitFieldSize(it.value.split('\n')[0], ff, fw, fs, it.w - 4);   // shrink long text to fit
  let out = it.bg ? `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="${esc(it.bg)}"${it.ftype === 'radio' ? ` rx="${Math.min(it.w, it.h) / 2}"` : ''}/>` : '';
  out += `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="rgb(66 133 244 / 0.16)" stroke="${c}" ${sw}${it.ftype === 'radio' ? ` rx="${Math.min(it.w, it.h) / 2}"` : ''}/>`;
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2, m = Math.min(it.w, it.h);
  if (it.ftype === 'text' && it.comb && it.maxLen > 1) for (let k = 1; k < Math.min(it.maxLen, 200); k++) out += `<line x1="${it.x + (it.w * k) / it.maxLen}" x2="${it.x + (it.w * k) / it.maxLen}" y1="${it.y}" y2="${it.y + it.h}" stroke="${c}" stroke-width="0.6" vector-effect="non-scaling-stroke" opacity=".6"/>`;
  if (it.ftype === 'check' && it.value) out += `<path d="M${it.x + m * 0.2} ${cy} L${it.x + m * 0.42} ${it.y + m * 0.75} L${it.x + m * 0.82} ${it.y + m * 0.25}" fill="none" stroke="#111" stroke-width="${m * 0.12}"/>`;
  if (it.ftype === 'radio' && it.value) out += `<circle cx="${cx}" cy="${cy}" r="${m * 0.22}" fill="#111"/>`;
  const txt = (s, x, anchor = 'start', fill = '#555', own = true) => `<text x="${x}" y="${cy}" dy="0.35em" font-size="${fs}" font-family="${esc(own ? ff : FONT_CSS)}" font-weight="${own ? fw : 400}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
  const ax = it.align === 1 ? cx : it.align === 2 ? it.x + it.w - 2 : it.x + 2, an = it.align === 1 ? 'middle' : it.align === 2 ? 'end' : 'start';
  if (it.ftype === 'dropdown') {
    const t = Math.min(it.h * 0.3, 5);
    out += `<path d="M${it.x + it.w - 4 - 2 * t} ${cy - t / 2} l${t} ${t} l${t} ${-t}" fill="none" stroke="${c}" ${sw}/>`;
    if (it.value) out += txt(it.value, it.x + 2, 'start', ink);
  } else if (it.ftype === 'date') out += txt(it.value || it.dateFmt || 'dd/mm/yyyy', ax, an, it.value ? ink : '#8a96a8');
  else if (it.ftype === 'signature') out += txt('Sign here', it.x + 4, 'start', '#8a96a8', false);
  else if ((it.ftype === 'text' || it.ftype === 'multiline') && it.value) out += txt(it.value, ax, an, ink);
  else if (it.calc) out += txt(calcSummary(it.calc), ax, an, '#8a96a8', false);
  if (FORM.pick && it.name === FORM.pickFor) out += `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="none" stroke="#e8710a" stroke-width="2" stroke-dasharray="4 2" vector-effect="non-scaling-stroke"/>`;
  else if (FORM.pick && FORM.pickDeps?.has(it.name)) out += `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="rgb(30 158 87 / 0.28)" stroke="#1e9e57" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  // the name, in a small tag above the box
  const tag = (it.name || '?') + (it.ftype === 'radio' && it.opt ? ` = ${it.opt}` : '') + (it.required ? ' *' : '');
  const ts = Math.min(9.5 / z, 14);                     // about the same size on screen at any zoom
  out += `<text x="${it.x}" y="${it.y - 2}" font-size="${ts}" font-family="${FONT_CSS}" fill="${c}" stroke="#fff" stroke-width="${2.4 / z}" paint-order="stroke" font-weight="600">${esc(tag)}</text>`;
  const n = FORM.tabView && FORM.tabNums?.get(it.id);
  if (n) {                                              // the tab-order view: the field's number, in a badge on its left edge
    const r = Math.min(10 / z, 16), done = FORM.tabNext?.page === it.page && n <= FORM.tabNext.n;
    const bx = it.w < 4 * r ? it.x - r - 2 / z : it.x;     // a tick box: beside it, not over it
    out += `<circle cx="${bx}" cy="${cy}" r="${r}" fill="${done ? '#1e9e57' : '#e8710a'}" stroke="#fff" stroke-width="${1.5 / z}"/>`
         + `<text x="${bx}" y="${cy}" dy="0.36em" text-anchor="middle" font-size="${r * (n > 99 ? 0.95 : 1.15)}" font-family="${FONT_CSS}" font-weight="700" fill="#fff">${n}</text>`;
  }
  return out;
}
// the label next to a field, from the page's own words: to its left (or right, for tick boxes), else just above
async function labelFor(it, side = 'auto') {
  const pg = S.pages[it.page];
  if (!pg) return '';
  let runs = [];
  try { runs = await pageRuns(pg); } catch (e) { return ''; }
  // a short name: the label part nearest the field, without list numbers or fill-in lines, at most 4 words
  const clean = (s, nearEnd = false) => {
    const parts = s.replace(/[\p{C}\p{Co}\uFFFD]/gu, ' ').replace(/_{2,}|\.{3,}|…+/g, '\t').split(/\t|\s{2,}|:\s*/).map((x) => x.trim()).filter((x) => /\p{L}/u.test(x));
    let t = (nearEnd ? parts[parts.length - 1] : parts[0]) || '';
    t = t.replace(/^(\(?[0-9a-z]{1,3}[.)]|[•\-–*])\s+/i, '').replace(/\./g, '').replace(/[\s.,;:!?*]+$/, '').replace(/\s+/g, ' ').trim();
    const w = t.split(' ');
    if (w.length > 4) t = w.slice(0, 4).join(' ').replace(/[\s,;:]+$/, '');
    return t.slice(0, 32).trim();
  };
  const cy = it.y + it.h / 2;
  const onLine = runs.filter((r) => r.top - 3 <= cy && r.bottom + 3 >= cy && clean(r.text));
  const left = onLine.filter((r) => r.x + r.w <= it.x + 4 && it.x - (r.x + r.w) < 220).sort((a, b) => b.x + b.w - (a.x + a.w))[0];
  const right = onLine.filter((r) => r.x >= it.x + it.w - 4 && r.x - (it.x + it.w) < 60).sort((a, b) => a.x - b.x)[0];
  const above = runs.filter((r) => r.bottom <= it.y + 3 && it.y - r.bottom < 24 && r.x < it.x + it.w && r.x + r.w > it.x - 20 && clean(r.text))
    .sort((a, b) => b.bottom - a.bottom)[0];
  const pick = side === 'right' ? (right || left || above) : side === 'left' ? (left || above) : (left || above || right);
  return pick ? clean(pick.text, pick === left) : '';
}
function uniqueName(base, except = null) {
  const used = new Set(S.items.filter((i) => isField(i) && i !== except).map((i) => i.name));
  if (!used.has(base)) return base;
  const m = base.match(/^(.*?)(\d+)$/);
  let stem = m ? m[1] : base + ' ', n = m ? +m[2] + 1 : 2;
  if (!m && /\s$/.test(stem) === false) stem += ' ';
  while (used.has(stem + n)) n++;
  return stem + n;
}
async function nameNewField(it) {
  const word = FIELD_WORD[it.ftype];
  if (it.ftype === 'radio') {
    // a radio button next to one just placed on this page joins its group; its own value comes from the words beside it
    const prev = FORM.lastRadio && S.items.includes(FORM.lastRadio) && FORM.lastRadio.page === it.page ? FORM.lastRadio : null;
    const own = await labelFor(it, 'right');
    if (prev) { it.name = prev.name; }
    else it.name = uniqueName((await labelFor(it, 'left')) || 'Choice group');
    const taken = new Set(S.items.filter((i) => isField(i) && i !== it && i.name === it.name).map((i) => i.opt));
    let opt = own || `Choice ${taken.size + 1}`, n = 2;
    while (taken.has(opt)) opt = `${own || 'Choice'} ${n++}`;
    it.opt = opt;
    FORM.lastRadio = it;
  } else {
    it.name = uniqueName((await labelFor(it, it.ftype === 'check' ? 'right' : 'auto')) || `${word} 1`);
  }
}
function newFieldItem(type, pg, x, y, w = 0, h = 0) {
  return { id: S.nextId++, page: pg.index, kind: 'field', ftype: type, x, y, w, h, name: '', value: type === 'check' || type === 'radio' ? false : '',
           fontSize: 0, align: 0, maxLen: 0, required: false, readOnly: false, border: type !== 'signature', ...FIELD_STYLE, fit: true,
           ...(type === 'dropdown' ? { options: ['Choice 1', 'Choice 2', 'Choice 3'] } : {}), ...(type === 'date' ? { dateFmt: defaultDateFmt() } : {}) };
}
// a new field looks like the fields already there: font, size and colour from the nearest text field,
// border and fill from the nearest field of its sort; clicked (not drawn) it also takes their height
function matchStyle(it, clicked) {
  const sort = (t) => (t === 'check' || t === 'radio' ? 'box' : t === 'signature' ? 'sig' : 'text');
  const others = S.items.filter((o) => isField(o) && o !== it);
  const dist = (o) => (o.page === it.page ? 0 : 1e6 * Math.abs(o.page - it.page)) + Math.hypot(o.x + o.w / 2 - it.x - it.w / 2, o.y + o.h / 2 - it.y - it.h / 2);
  const near = (ok) => others.filter(ok).sort((a, b) => dist(a) - dist(b))[0];
  const mine = sort(it.ftype);
  const t = mine === 'text' && near((o) => sort(o.ftype) === 'text');
  if (t) Object.assign(it, { font: t.font || FIELD_STYLE.font, fontSize: t.fontSize || 0, color: t.color || FIELD_STYLE.color });
  const b = near((o) => sort(o.ftype) === mine) || (mine !== 'sig' && near((o) => sort(o.ftype) !== 'sig'));
  if (b) Object.assign(it, { border: !!b.border, bc: b.bc || FIELD_STYLE.bc, bw: b.bw || 1, bg: b.bg || '' });
  const same = clicked && it.ftype !== 'multiline' && it.ftype !== 'signature' && near((o) => o.ftype === it.ftype);
  if (same) {
    const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
    if (mine === 'box') { it.w = same.w; it.x = cx - it.w / 2; }
    it.h = same.h; it.y = cy - it.h / 2;
  }
}
async function finishNewField(it) {
  const [dw, dh] = FIELD_DEFAULT[it.ftype];
  if (it.w < 4 / S.zoom || it.h < 4 / S.zoom) {              // a click: the usual size, placed at the click
    const cx = it.x, cy = it.y;
    it.w = dw; it.h = dh;
    it.x = it.ftype === 'check' || it.ftype === 'radio' ? cx - dw / 2 : cx; it.y = cy - dh / 2;
  }
  if (it.ftype === 'check' || it.ftype === 'radio') { const s = Math.min(it.w, it.h); it.w = it.h = s; }
  matchStyle(it, it.w === dw && it.h === dh);
  await nameNewField(it);
  S.selected = new Set([it.id]);
  changed(); renderFormPanel(true);
  status(`Added "${it.name}". Its settings are at the right. Keep clicking to add more, Esc to stop.`, 6000);
}

/* ---------- finding the fields automatically ---------- */
// Reads each page's own drawing and words for the places a form is filled in: write-on lines, empty boxes and table
// cells (or the space under a box's small label), typed ____ and ..... runs, and ☐ squares. Rules, not guesses from
// examples, so it works on forms it has never seen; the fields it adds are ordinary ones, to check and change.
const AD_BOX_GLYPHS = /[☐□❏❑▢]/g;
// the page's straight lines (strokes, and hairline filled rectangles, as Word draws table borders), in page coordinates
async function pageLines(pg) {
  const O = S.pdfjs.OPS, U = S.pdfjs.Util, ol = await pg.proxy.getOperatorList({ annotationMode: S.pdfjs.AnnotationMode.DISABLE });
  const hs = [], vs = [], stack = [];
  let g = { ctm: pg.transform.slice(), lw: 1, fill: '#000000', stroke: '#000000' };
  const STROKE = new Set([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const FILL = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
  const light = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); if (!m) return false; const n = parseInt(m[1], 16); return ((n >> 16) & 255) > 235 && ((n >> 8) & 255) > 235 && (n & 255) > 235; };
  const pt = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const addSeg = (a, b, w) => {
    const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
    if (dy < 0.8 && dx >= 2) hs.push({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y: (a[1] + b[1]) / 2, lw: w });
    else if (dx < 0.8 && dy >= 2) vs.push({ y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]), x: (a[0] + b[0]) / 2, lw: w });
  };
  for (let k = 0; k < ol.fnArray.length; k++) {
    const fn = ol.fnArray[k], a = ol.argsArray[k] || [];
    switch (fn) {
      case O.save: stack.push({ ...g }); break;
      case O.restore: g = stack.pop() || g; break;
      case O.paintFormXObjectBegin: stack.push({ ...g }); if (Array.isArray(a[0]) || a[0]?.length === 6) g.ctm = U.transform(g.ctm, [...a[0]]); break;
      case O.paintFormXObjectEnd: g = stack.pop() || g; break;
      case O.transform: g.ctm = U.transform(g.ctm, a); break;
      case O.setLineWidth: g.lw = a[0]; break;
      case O.setStrokeRGBColor: g.stroke = a[0]; break;
      case O.setFillRGBColor: g.fill = a[0]; break;
      case O.setStrokeGray: case O.setStrokeCMYKColor: g.stroke = '#000000'; break;
      case O.setFillGray: case O.setFillCMYKColor: g.fill = '#000000'; break;
      case O.constructPath: {
        const op = a[0], data = a[1]?.[0];
        if (!data || (!STROKE.has(op) && !FILL.has(op))) break;
        const scale = Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2])) || 1;
        // split into pieces made only of straight lines
        // pieces of path: their points, and which steps between them are straight (rounded boxes keep their sides)
        const subs = []; let cur = null;
        for (let i = 0; i < data.length;) {
          const c = data[i++];
          if (c === 0) { cur = { pts: [pt(g.ctm, data[i++], data[i++])], straight: [], closed: false, curvy: false }; subs.push(cur); }
          else if (c === 1) { const p = pt(g.ctm, data[i++], data[i++]); if (cur) { cur.pts.push(p); cur.straight.push(true); } }
          else if (c === 2 || c === 3) { const n = c === 2 ? 6 : 4, p = pt(g.ctm, data[i + n - 2], data[i + n - 1]); i += n; if (cur) { cur.pts.push(p); cur.straight.push(false); cur.curvy = true; } }
          else if (c === 4) { if (cur) cur.closed = true; }
          else break;
        }
        const rects = [];
        for (const s of subs) {
          if (s.pts.length < 2) continue;
          if (STROKE.has(op) && !light(g.stroke)) {
            const w = g.lw * scale;
            for (let i = 1; i < s.pts.length; i++) if (s.straight[i - 1]) addSeg(s.pts[i - 1], s.pts[i], w);
            if (s.closed) addSeg(s.pts[s.pts.length - 1], s.pts[0], w);
          } else if (FILL.has(op) && !light(g.fill)) {
            if (s.curvy) {                                     // outlined strokes (design programs): the long straight sides
              for (let i = 1; i < s.pts.length; i++) if (s.straight[i - 1] && Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]) >= 12) addSeg(s.pts[i - 1], s.pts[i], 1);
              continue;
            }
            const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]);
            const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
            if (s.pts.length > 5 || s.pts.some((p) => (Math.abs(p[0] - x1) > 0.3 && Math.abs(p[0] - x2) > 0.3) || (Math.abs(p[1] - y1) > 0.3 && Math.abs(p[1] - y2) > 0.3))) continue;
            if (y2 - y1 <= 2.5 && x2 - x1 >= 2) hs.push({ x1, x2, y: (y1 + y2) / 2, lw: y2 - y1 });
            else if (x2 - x1 <= 2.5 && y2 - y1 >= 2) vs.push({ y1, y2, x: (x1 + x2) / 2, lw: x2 - x1 });
            else rects.push({ x1, x2, y1, y2 });
          }
        }
        // a filled ring (a box drawn as a square with a smaller one cut out of it): its outline
        for (const o of rects) for (const i of rects) {
          const m = Math.min(i.x1 - o.x1, o.x2 - i.x2, i.y1 - o.y1, o.y2 - i.y2);
          if (o === i || m <= 0 || Math.max(i.x1 - o.x1, o.x2 - i.x2, i.y1 - o.y1, o.y2 - i.y2) > 3) continue;
          const cx1 = (o.x1 + i.x1) / 2, cx2 = (o.x2 + i.x2) / 2, cy1 = (o.y1 + i.y1) / 2, cy2 = (o.y2 + i.y2) / 2;
          hs.push({ x1: cx1, x2: cx2, y: cy1, lw: m }, { x1: cx1, x2: cx2, y: cy2, lw: m });
          vs.push({ y1: cy1, y2: cy2, x: cx1, lw: m }, { y1: cy1, y2: cy2, x: cx2, lw: m });
        }
        break;
      }
    }
  }
  if (hs.length + vs.length > 6000) return { hs: new Array(501).fill({ x1: 0, x2: 0, y: 0, lw: 9 }), vs: [] };   // a drawing: don't bother
  // join pieces of the same line (dashed and dotted lines, table borders drawn cell by cell)
  const join = (list, pos, a, b) => {
    list.sort((p, q) => p[pos] - q[pos] || p[a] - q[a]);
    const out = [];
    for (const l of list) {
      const m = out.find((o) => Math.abs(o[pos] - l[pos]) < 1.2 && l[a] <= o[b] + 3.5 && l[b] >= o[a] - 3.5);
      if (m) { m[a] = Math.min(m[a], l[a]); m[b] = Math.max(m[b], l[b]); m.lw = Math.max(m.lw, l.lw); } else out.push({ ...l });
    }
    return out;
  };
  return { hs: join(hs, 'y', 'x1', 'x2'), vs: join(vs, 'x', 'y1', 'y2') };
}
// A scanned page has no lines to read, so they are found in its pixels: long dark runs across and down.
// Also gives ink(box): how much of a box is dark, to tell an empty box from one with writing in it.
async function scanLines(pg) {
  const k = 2, c = document.createElement('canvas'), vp = pg.proxy.getViewport({ scale: k });
  c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.proxy.render({ canvasContext: g, viewport: vp, annotationMode: S.pdfjs.AnnotationMode.DISABLE }).promise;
  const W = c.width, H = c.height, px = g.getImageData(0, 0, W, H).data, dark = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < dark.length; i += 4, j++) dark[j] = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11 < 170 ? 1 : 0;
  const hs = [], vs = [], sh = [], sv = [];
  const runs = (len, n, at, push, min = 24 * k, max = 1e9) => {     // dark runs min to max long, allowing 2px gaps
    for (let a = 0; a < n; a++) {
      let start = -1, gap = 0;
      for (let b = 0; b <= len; b++) {
        const d = b < len && at(a, b);
        if (d) { if (start < 0) start = b; gap = 0; }
        else if (start >= 0 && ++gap > 2) { const end = b - gap; if (end - start >= min && end - start <= max) push(a, start, end); start = -1; gap = 0; }
      }
    }
  };
  runs(W, H, (y, x) => dark[y * W + x], (y, x1, x2) => hs.push({ x1: x1 / k, x2: x2 / k, y: y / k, lw: 1 / k }));
  runs(H, W, (x, y) => dark[y * W + x], (x, y1, y2) => vs.push({ y1: y1 / k, y2: y2 / k, x: x / k, lw: 1 / k }), 12 * k);   // (a small box's sides are short)
  // little squares (tick boxes): short sides, 5 to 18pt
  runs(W, H, (y, x) => dark[y * W + x], (y, x1, x2) => sh.push({ x1: x1 / k, x2: x2 / k, y: y / k, lw: 1 / k }), 5 * k, 18 * k);
  runs(H, W, (x, y) => dark[y * W + x], (x, y1, y2) => sv.push({ y1: y1 / k, y2: y2 / k, x: x / k, lw: 1 / k }), 5 * k, 18 * k);
  // rows of one thick line become one line; solid dark areas (thicker than 4pt) are left out
  const thick = (list, pos, a, b) => {
    list.sort((p, q) => p[pos] - q[pos]);
    const out = [];
    for (const l of list) {
      const m = out.find((o) => l[pos] - o.last <= 1 / k + 0.01 && l[a] < o[b] && l[b] > o[a]);
      if (m) { m.sum += l[pos]; m.n++; m.last = l[pos]; m[a] = Math.min(m[a], l[a]); m[b] = Math.max(m[b], l[b]); } else out.push({ ...l, sum: l[pos], n: 1, last: l[pos] });
    }
    return out.filter((o) => o.n / k <= 4).map((o) => ({ ...o, [pos]: o.sum / o.n, lw: o.n / k }));
  };
  const ink = (bx) => {
    const x1 = Math.max(0, Math.round(bx.x * k)), y1 = Math.max(0, Math.round(bx.y * k)), x2 = Math.min(W, Math.round((bx.x + bx.w) * k)), y2 = Math.min(H, Math.round((bx.y + bx.h) * k));
    let n = 0;
    for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) n += dark[y * W + x];
    return n / Math.max(1, (x2 - x1) * (y2 - y1));
  };
  const H2 = thick(sh, 'y', 'x1', 'x2'), V2 = thick(sv, 'x', 'y1', 'y2'), squares = [];
  for (const t of H2) for (const b of H2) {
    const w = t.x2 - t.x1, h = b.y - t.y;
    if (h < 7 || w < 7 || Math.abs(b.x1 - t.x1) > 1.5 || Math.abs(b.x2 - t.x2) > 1.5 || Math.abs(h - w) > 2.5) continue;
    const side = (x) => V2.some((v) => Math.abs(v.x - x) < 1.5 && v.y1 <= t.y + 1.5 && v.y2 >= b.y - 1.5);
    if (side(t.x1) && side(t.x2) && !squares.some((q) => Math.abs(q.x - t.x1) < 2 && Math.abs(q.y - t.y) < 2)) squares.push({ x: t.x1, y: t.y, w, h });
  }
  return { hs: thick(hs, 'y', 'x1', 'x2'), vs: thick(vs, 'x', 'y1', 'y2'), ink, squares };
}
// where a piece of a run's text starts and ends across the page, measured in a similar font
function adSpan(r, from, to) {
  measureCtx.font = `${r.size}px ${r.family || 'Helvetica, Arial, sans-serif'}`;
  const all = measureCtx.measureText(r.text).width || 1, k = r.w / all;
  return [r.x + measureCtx.measureText(r.text.slice(0, from)).width * k, r.x + measureCtx.measureText(r.text.slice(0, to)).width * k];
}
const adOverlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const adTypeFor = (label) => (/\b(date|d\.o\.b|dob)\b/i.test(label) ? 'date' : /sign(ature|ed)?\b/i.test(label) && !/assign|design/i.test(label) ? 'signature' : 'text');
// a short field name from label text, as labelFor makes them
function adClean(s) {
  const parts = s.replace(/[\p{C}\p{Co}\uFFFD]/gu, ' ').replace(/_{2,}|\.{3,}|…+/g, '\t').replace(AD_BOX_GLYPHS, '\t').split(/\t|\s{2,}|:\s*/).map((x) => x.trim()).filter((x) => /\p{L}/u.test(x));
  let t = parts[parts.length - 1] || '';
  t = t.replace(/^(\(?[0-9a-z]{1,3}[.)]|[•\-–*])\s+/i, '').replace(/\./g, '').replace(/[\s.,;:!?*]+$/, '').replace(/\s+/g, ' ').trim();
  const w = t.split(' ');
  if (w.length > 4) t = w.slice(0, 4).join(' ').replace(/[\s,;:]+$/, '');
  t = t.slice(0, 32).trim();
  if (!/^[A-Z0-9 .,'&/-]+$/.test(t) || t.length <= 3) return t;
  t = t.toLowerCase();                                       // SIGNATURE OF INSPECTOR → Signature of inspector
  return t.charAt(0).toUpperCase() + t.slice(1);
}
async function detectPageFields(pg) {
  const runs = await pageRuns(pg).catch(() => []);
  let { hs, vs } = await pageLines(pg), ink = null, squares = [];
  if (hs.length + vs.length < 4 && (await pageHasPicture(pg))) {      // a scan: read the lines from its pixels
    const sc = await scanLines(pg);
    ({ hs, vs, ink } = sc);
    squares = sc.squares;
    const join = (list, pos, a, b) => {
      list.sort((p, q) => p[pos] - q[pos] || p[a] - q[a]);
      const out = [];
      for (const l of list) { const m = out.find((o) => Math.abs(o[pos] - l[pos]) < 2 && l[a] <= o[b] + 4 && l[b] >= o[a] - 4); if (m) { m[a] = Math.min(m[a], l[a]); m[b] = Math.max(m[b], l[b]); } else out.push({ ...l }); }
      return out;
    };
    hs = join(hs, 'y', 'x1', 'x2'); vs = join(vs, 'x', 'y1', 'y2');
  }
  const inked = (b, inset = 2) => !!ink && ink({ x: b.x + inset, y: b.y + inset, w: b.w - 2 * inset, h: b.h - 2 * inset }) > 0.012;
  if (hs.length + vs.length > 500) return Object.assign([], { busy: true });     // a drawing or map, not a form
  const across = (x1, x2, y) => vs.some((v) => v.x > x1 + 1 && v.x < x2 - 1 && v.y1 <= y && v.y2 >= y);   // a column border between
  const cands = [];                                          // {x, y, w, h, type, label, src, col}
  const textRuns = runs.filter((r) => !/^[_.…\s]+$/.test(r.text));
  const box = (r) => ({ x: r.x, y: r.top, w: r.w, h: r.bottom - r.top });
  const runsIn = (c) => textRuns.filter((r) => { const cx = r.x + r.w / 2, cy = (r.top + r.bottom) / 2; return cx > c.x && cx < c.x + c.w && cy > c.y && cy < c.y + c.h; });
  // 1. ☐ squares typed as text
  for (const r of runs) for (const m of r.text.matchAll(AD_BOX_GLYPHS)) {
    const [x1, x2] = adSpan(r, m.index, m.index + 1), s = Math.min(x2 - x1, r.size * 0.78) * 0.92;
    const after = r.text.slice(m.index + 1).split(AD_BOX_GLYPHS)[0];
    cands.push({ x: (x1 + x2) / 2 - s / 2, y: r.base - r.size * 0.36 - s / 2, w: s, h: s, type: 'check', label: adClean(after), src: 0, run: r });
  }
  // 1b. a scan's little squares
  for (const q of squares) if (!inked(q, 1.6)) cands.push({ ...q, type: 'check', label: '', src: 0 });
  // 2. typed fill-in runs: ______ and ........
  for (const r of runs) for (const m of r.text.matchAll(/_{3,}|\.{5,}|…{2,}/g)) {
    const [x1, x2] = adSpan(r, m.index, m.index + m[0].length);
    if (x2 - x1 < 18) continue;
    const h = Math.min(Math.max(r.size * 1.4, 12), 20), before = r.text.slice(0, m.index);
    let label = adClean(before);
    if (!label) { const left = textRuns.filter((o) => Math.abs(o.base - r.base) < 3 && o.x + o.w <= x1 + 2 && x1 - (o.x + o.w) < 200 && !across(o.x + o.w, x1, r.base - 3)).sort((a, b) => b.x - a.x)[0]; if (left) label = adClean(left.text); }
    cands.push({ x: x1, y: r.base + r.size * 0.22 - h, w: x2 - x1, h, type: adTypeFor(label), label, src: 2, run: r });
  }
  // 3. boxes and table cells: the smallest box each corner makes
  const cells = [];
  const K = 10;                                             // how far apart a corner's two sides may stop (rounded corners)
  for (const T of hs) for (const L of vs) {
    if (L.x < T.x1 - K || L.x > T.x2 + 2 || L.y1 > T.y + K || L.y2 < T.y + 5) continue;
    const R = vs.filter((o) => o.x > L.x + 5 && o.x <= T.x2 + K && o.y1 <= T.y + K && o.y2 >= T.y + 5).sort((a, b) => a.x - b.x)[0];
    if (!R) continue;
    const B = hs.filter((o) => o.y > T.y + 5 && o.x1 <= L.x + K && o.x2 >= R.x - K && o.y <= Math.min(L.y2, R.y2) + K).sort((a, b) => a.y - b.y)[0];
    if (!B) continue;
    const c = { x: L.x, y: T.y, w: R.x - L.x, h: B.y - T.y };
    if (c.w < 5 || c.h < 5 || c.w > pg.w * 0.97 || c.h > pg.h * 0.5) continue;
    if (!cells.some((o) => Math.abs(o.x - c.x) < 1.5 && Math.abs(o.y - c.y) < 1.5 && Math.abs(o.w - c.w) < 1.5 && Math.abs(o.h - c.h) < 1.5)) cells.push(c);
  }
  const usedLines = new Set();
  for (const c of cells) {
    const tol = ink ? 3 : 1.5;
    for (const l of hs) if (Math.abs(l.y - c.y) < tol || Math.abs(l.y - c.y - c.h) < tol) if (l.x1 <= c.x + c.w && l.x2 >= c.x) usedLines.add(l);
    const inside = runsIn(c), fill = runs.some((r) => /_{3,}|\.{5,}/.test(r.text) && adOverlap(box(r), c) > 0);
    if (fill) continue;                                       // the typed ____ in it is the field
    const pad = Math.min(2, c.w * 0.1, c.h * 0.1);
    if (!inside.length && inked(c, 3)) {                      // a scan, with print in this box: a label at its top, bottom or left leaves room?
      const st = 1.5, ys = [];
      for (let y = c.y + 2; y < c.y + c.h - 2; y += st) ys.push(ink({ x: c.x + 3, y, w: c.w - 6, h: st }) > 0.01);
      const lastY = ys.lastIndexOf(true), firstY = ys.indexOf(true);
      const below = c.h - 4 - (lastY + 1) * st, aboveFree = firstY * st;
      if (lastY * st < c.h * 0.55 && below >= 9) {
        const y = c.y + 2 + (lastY + 1) * st + 1, h = c.y + c.h - 2 - y;
        cands.push({ x: c.x + 2, y, w: c.w - 4, h, type: h > 44 && c.w > 120 ? 'multiline' : 'text', label: '', src: 1, cell: c });
      } else if (firstY * st > c.h * 0.5 && aboveFree >= 12) cands.push({ x: c.x + 2, y: c.y + 2, w: c.w - 4, h: aboveFree - 1, type: 'text', label: '', src: 1, cell: c });
      continue;
    }
    if (!inside.length) {
      if (c.w <= 20 && c.h <= 20 && Math.abs(c.w - c.h) <= 3) { cands.push({ x: c.x, y: c.y, w: c.w, h: c.h, type: 'check', label: '', src: 1, cell: c }); continue; }
      if (c.w < 14 || c.h < 8 || (c.h < 10 && c.w > 120)) continue;   // (a thin strip between a frame and the table in it)
      // small labels just under the box (AGE   HEIGHT   WEIGHT): a field over each
      const under = textRuns.filter((r) => r.top >= c.y + c.h - 1.5 && r.top - (c.y + c.h) < 10 && r.size <= 10 && r.x >= c.x - 3 && r.x < c.x + c.w - 10).sort((a, b) => a.x - b.x);
      if (under.length >= 2 && under[0].x - c.x < c.w * 0.25) {
        under.forEach((r, i) => {
          const x1 = i ? r.x - 2 : c.x + pad, x2 = (i + 1 < under.length ? under[i + 1].x - 6 : c.x + c.w - pad);
          if (x2 - x1 >= 20) cands.push({ x: x1, y: c.y + pad, w: x2 - x1, h: c.h - 2 * pad, type: adTypeFor(r.text), label: adClean(r.text), src: 1, cell: c });
        });
        continue;
      }
      const own = under.length === 1 && !cells.some((o) => o !== c && under[0].x > o.x && under[0].x < o.x + o.w && under[0].top > o.y && under[0].top < o.y + o.h);   // not the next box's words
      cands.push({ x: c.x + pad, y: c.y + pad, w: c.w - 2 * pad, h: c.h - 2 * pad, type: c.h > 44 && c.w > 120 ? 'multiline' : 'text', label: own ? adClean(under[0].text) : '', src: 1, cell: c });
      continue;
    }
    const lab = inside.map((r) => r.text).join(' '), bottom = Math.max(...inside.map((r) => r.bottom)), right = Math.max(...inside.map((r) => r.x + r.w));
    const small = inside.every((r) => r.size <= 9.5);
    const short = lab.length <= 45 && right - c.x < c.w * 0.75;
    // a tiny label in the box's corner (SHIPPER SIGNATURE, UNIT, DATE on a bill of lading): the space beside it.
    // A big lone number printed in the box (a section number, 14) isn't part of the label.
    const tiny = inside.filter((r) => !(r.size > 9 && /^\d{1,3}$/.test(r.text.trim()))), tinyLab = tiny.map((r) => r.text).join(' ');
    const tRight = tiny.length ? Math.max(...tiny.map((r) => r.x + r.w)) : 0, tBottom = tiny.length ? Math.max(...tiny.map((r) => r.bottom)) : 0, free = c.x + c.w - tRight - 4 - pad;
    if (tiny.length && tiny.every((r) => r.size <= 7) && tiny.length <= 3 && tinyLab.length <= 40 && Math.min(...tiny.map((r) => r.x)) - c.x < 8 && free >= 28 && c.y + c.h - tBottom < 12) {
      cands.push({ x: tRight + 4, y: c.y + pad, w: free, h: c.h - 2 * pad, type: adTypeFor(tinyLab), label: adClean(tinyLab), src: 1, cell: c, over: inside.filter((r) => !tiny.includes(r)) });
    } else if (short && bottom - c.y < c.h * 0.6 && c.y + c.h - bottom >= 9 && (small || c.y + c.h - bottom >= 16) && inside.length <= 2) {   // a small label in the box's top: the space under it
      const t = adTypeFor(lab), y = bottom + 1, h = c.y + c.h - y - pad;
      cands.push({ x: c.x + pad, y, w: c.w - 2 * pad, h, type: t === 'text' && h > 44 && c.w > 120 ? 'multiline' : t, label: adClean(lab), src: 1, cell: c });
    } else if (short && small && Math.min(...inside.map((r) => r.top)) - c.y > c.h * 0.5 && Math.min(...inside.map((r) => r.top)) - c.y >= 14 && inside.length <= 2) {   // a small label at the bottom: the space above it
      const t = adTypeFor(lab), top = Math.min(...inside.map((r) => r.top)), h = top - 1 - c.y - pad;
      cands.push({ x: c.x + pad, y: c.y + pad, w: c.w - 2 * pad, h, type: t === 'text' && h > 44 && c.w > 120 ? 'multiline' : t, label: adClean(lab), src: 1, cell: c });
    } else if (/:\s*$/.test(lab) && c.x + c.w - right >= 40 && inside.length <= 2) {          // "Name:" at the left of the box
      cands.push({ x: right + 4, y: c.y + pad, w: c.x + c.w - right - 4 - pad, h: c.h - 2 * pad, type: adTypeFor(lab), label: adClean(lab), src: 1, cell: c });
    }
  }
  // 3b. a filled-in form (a report with its values typed in): a field over each value, holding that value, so the
  // next report only needs what changes. Table values under their column headings, underlined values after a
  // label, and "Label: value" lines.
  const usedRuns = new Set(), filled = [];
  const fieldFont = async (r) => { const f = await fontForRun(pg, r, false); return (f.std === 'Times' ? 'Ti' : f.std === 'Courier' ? 'Co' : 'He') + (f.bold ? 'Bo' : '') + ''; };
  const FONT_KEY = { He: 'Helv', HeBo: 'HeBo', Ti: 'TiRo', TiBo: 'TiBo', Co: 'Cour', CoBo: 'CoBo' };
  const valueField = async (over, x, y, w, h, label, colour) => {
    over.sort((a, b) => a.top - b.top || a.x - b.x);
    const r0 = over[0], left = Math.min(...over.map((r) => r.x)), right = Math.max(...over.map((r) => r.x + r.w));
    const mid = (left + right) / 2, align = Math.abs(mid - (x + w / 2)) < w * 0.12 && left - x > 4 ? 1 : x + w - right < 4 && left - x > w * 0.3 ? 2 : 0;
    const lines = [];
    for (const r of over) { const ln = lines.find((l) => Math.abs(l.base - r.base) < r.size * 0.3); if (ln) ln.t.push(r); else lines.push({ base: r.base, t: [r] }); }
    const value = lines.map((l) => l.t.sort((a, b) => a.x - b.x).map((r) => r.text).join(' ')).join('\n');
    const { bg, fg } = colour || sampleColours(pg, { x, y, w, h });
    over.forEach((r) => usedRuns.add(r));
    filled.push({ x, y, w, h, type: lines.length > 1 ? 'multiline' : 'text', label, src: 4, over, value, align, fontSize: Math.round(r0.size * 2) / 2,
                  font: FONT_KEY[await fieldFont(r0)] || 'Helv', bg, color: fg });
  };
  // table values: a cell with words, under a column of cells topped by a heading
  const headPads = new Set();
  const cellAbove = (c) => cells.find((o) => o !== c && Math.abs(o.x - c.x) < 3 && Math.abs(o.w - c.w) < 3 && Math.abs(o.y + o.h - c.y) < 2.5);
  for (const c of cells) {
    const inside = runsIn(c);
    if (!inside.length || inside.some((r) => usedRuns.has(r))) continue;
    // the innermost box only (a table's first column also makes a wider box with the frame around the table)
    if (cells.some((o) => o !== c && Math.abs(o.y - c.y) < 1.5 && Math.abs(o.h - c.h) < 1.5 && o.x >= c.x - 0.5 && o.x + o.w <= c.x + c.w + 0.5 && o.w < c.w - 1 &&
                          inside.every((r) => runsIn(o).includes(r)))) continue;
    let head = c, steps = 0;
    const gap = [];                                           // empty boxes between the value and its heading (part of the heading)
    for (let up; (up = cellAbove(head)); ) { if (head !== c) (runsIn(head).length ? steps++ : gap.push(head)); head = up; }
    if (head === c) continue;
    steps++;
    const heads = runsIn(head), text = inside.map((r) => r.text).join(' ');
    if (inside.every((r) => heads.some((h) => h.fontName === r.fontName && Math.abs(h.size - r.size) < 0.3))) continue;   // another label in the heading's own style, not a value
    // a heading row of at least two columns, and short values (not a paragraph)
    if (!heads.length || text.length > 60 || inside.length > 3 || !cells.some((o) => o !== head && Math.abs(o.y - head.y) < 2 && runsIn(o).length)) continue;
    gap.forEach((g) => headPads.add(g));
    const name = adClean(heads.sort((a, b) => a.top - b.top || a.x - b.x).map((r) => r.text).join(' ').replace(/\s*\([^)]*\)/g, '').trim() || heads[0].text);
    const ins = Math.min(1.5, c.w * 0.1, c.h * 0.1);
    await valueField(inside, c.x + ins, c.y + ins, c.w - 2 * ins, c.h - 2 * ins, name + (steps > 1 ? ' ' + steps : ''));
  }
  for (let i = cands.length - 1; i >= 0; i--) if (cands[i].src === 1 && headPads.has(cands[i].cell)) cands.splice(i, 1);
  // underlined values (Heat Number: 8149M6-CY7638): the words on an underline, after a label
  const under = (r) => hs.filter((l) => l.lw <= 2 && l.y > r.base - 0.5 && l.y - r.base < r.size * 0.4 && l.x1 < r.x + r.w && l.x2 > r.x);
  const covered = (r) => { const ls = under(r); let got = 0; for (const l of ls) got += Math.max(0, Math.min(l.x2, r.x + r.w) - Math.max(l.x1, r.x)); return got / Math.max(1, r.w); };
  for (const r of textRuns) {
    if (usedRuns.has(r) || covered(r) < 0.6 || cells.some((c) => adOverlap(box(r), c) > 0.5 * r.w * (r.bottom - r.top))) continue;
    const line = textRuns.filter((o) => Math.abs(o.base - r.base) < r.size * 0.3).sort((a, b) => a.x - b.x);
    const label = line.filter((o) => o.x + o.w <= r.x + 1 && r.x - (o.x + o.w) < r.size * 3 && /:\s*$/.test(o.text)).pop();
    if (!label) continue;
    const vals = [r];                                          // the value may come as several pieces
    for (const o of line) if (o.x > r.x && !usedRuns.has(o) && covered(o) >= 0.6 && o.x - (vals[vals.length - 1].x + vals[vals.length - 1].w) < r.size * 1.5) vals.push(o);
    const ls = vals.flatMap(under);
    ls.forEach((l) => usedLines.add(l));
    const x = Math.min(...vals.map((o) => o.x), ...ls.map((l) => l.x1)), lineY = Math.min(...ls.map((l) => l.y));
    const next = line.find((o) => o.x > Math.max(...vals.map((v) => v.x + v.w)) + 2 && !vals.includes(o));
    const end = Math.max(...vals.map((o) => o.x + o.w), ...ls.map((l) => l.x2));
    const x2 = Math.max(end, Math.min(next ? next.x - 8 : pg.w - 30, end + 120));      // a little room to grow
    const bottom = lineY - 0.8, top = Math.min(...vals.map((o) => o.top)) - 1;        // the words' own height, so the new text sits where the old did
    await valueField(vals, x, top, x2 - x, bottom - top, adClean(label.text));
  }
  // "Label: value" with no underline, and a label with nothing after it (Grain Size:)
  const blanks = [], labelled = [];
  for (const r of textRuns) {
    if (usedRuns.has(r) || cells.some((c) => c.w < pg.w * 0.6 && adOverlap(box(r), c) > 0.5 * r.w * (r.bottom - r.top))) continue;   // (big frames are fine, table cells are not)
    const m = /^([^:]{1,40}?\p{L}[^:]{0,40}):\s*(.*)$/u.exec(r.text);
    if (!m || /\.\s/.test(m[1]) || m[1].trim().split(/\s+/).length > 5) continue;     // a label, not a sentence
    const line = textRuns.filter((o) => o !== r && Math.abs(o.base - r.base) < r.size * 0.3 && o.x > r.x).sort((a, b) => a.x - b.x);
    const wall = Math.min(...vs.filter((v) => v.x > r.x + r.w && v.y1 < r.top && v.y2 > r.bottom).map((v) => v.x), pg.w - 30);
    let vals = [], x;
    if (m[2]) {                                                // the value in the same piece of text
      x = adSpan(r, r.text.length - m[2].length, r.text.length)[0];
      vals.push(r);
    } else {
      for (const o of line) { if (usedRuns.has(o) || o.x >= wall || o.x - ((vals.at(-1) || r).x + (vals.at(-1) || r).w) > r.size * 2) break; vals.push(o); }
      x = vals.length ? vals[0].x : r.x + r.w + r.size * 0.4;
    }
    const valText = m[2] || vals.map((o) => o.text).join(' ');
    if (valText.split(/\s+/).length > 12 || (/\.$/.test(valText) && valText.split(/\s+/).length > 6)) continue;   // a sentence, not a value
    const after = line.find((o) => o.x > Math.max(x, ...vals.map((v) => v.x + v.w)) + 2 && !vals.includes(o));
    const x2 = Math.min(after ? after.x - 8 : 1e9, wall - 4, Math.max(x, ...vals.map((v) => v.x + v.w)) + 160);
    if (x2 - x < 40) continue;
    const top = r.top - 1, h = r.bottom - r.top + 2;
    if (vals.length) {
      if (m[2]) {                                            // a field over just the value part of this piece
        const { bg, fg } = sampleColours(pg, { x, y: top, w: x2 - x, h });
        usedRuns.add(r);
        filled.push({ x, y: top, w: x2 - x, h, type: 'text', label: adClean(m[1]), src: 4, over: [r], value: m[2].trim(), align: 0, fontSize: Math.round(r.size * 2) / 2,
                      font: FONT_KEY[await fieldFont(r)] || 'Helv', bg, color: fg });
      } else await valueField(vals, x, top, x2 - x, h, adClean(m[1]));
      labelled.push(r);
    } else if (!m[2]) {
      blanks.push({ x, y: top, w: x2 - x, h, type: adTypeFor(m[1]), label: adClean(m[1]), src: 4, value: '', fontSize: Math.round(r.size * 2) / 2, lx: r.x });
    }
  }
  // an empty "Label:" only among filled-in ones (on a blank form it is more likely a heading, e.g. for tick boxes)
  for (const b of blanks) if (labelled.some((r) => Math.abs(r.x - b.lx) < 3 && Math.abs(r.top - b.y) < 45)) filled.push(b);
  cands.push(...filled);
  // 4. write-on lines: a line with nothing drawn around it, minus any words sitting on it
  for (const l of hs) {
    if (usedLines.has(l) || l.lw > (ink ? 4 : 1.6) || l.x2 - l.x1 < 25) continue;      // (a scan's slight tilt makes its lines look thicker)
    if (hs.some((o) => o !== l && Math.abs(o.y - l.y) < 3.2 && Math.min(o.x2, l.x2) - Math.max(o.x1, l.x1) > 0.6 * Math.max(l.x2 - l.x1, o.x2 - o.x1))) continue;   // a double rule: decoration
    const touch = (x) => vs.some((v) => Math.abs(v.x - x) < 3 && v.y1 <= l.y + 2 && v.y2 >= l.y - 2 && v.y2 - v.y1 > 4);
    if ((touch(l.x1) && touch(l.x2)) || vs.some((v) => v.x > l.x1 + 3 && v.x < l.x2 - 3 && v.y1 < l.y - 2 && v.y2 > l.y + 2)) continue;   // part of a frame
    const on = textRuns.filter((r) => r.bottom >= l.y - 7 && r.base <= l.y + 1.5 && r.x < l.x2 && r.x + r.w > l.x1).sort((a, b) => a.x - b.x);
    // room above: up to the nearest words or line above
    const above = (x1, x2) => Math.min(...[...textRuns.filter((r) => r.bottom < l.y - 7 && r.x < x2 && r.x + r.w > x1).map((r) => l.y - r.bottom),
                                         ...hs.filter((o) => o !== l && o.y < l.y - 3 && o.x1 < x2 && o.x2 > x1).map((o) => l.y - o.y), 60]);
    const below = textRuns.filter((r) => r.top > l.y && r.top - l.y < 10 && r.x < l.x2 && r.x + r.w > l.x1).sort((a, b) => a.top - b.top)[0];
    const under = textRuns.filter((r) => r.top >= l.y - 1 && r.top - l.y < 10 && r.x >= l.x1 - 3 && r.x < l.x2 - 10 && r.size <= 10).sort((a, b) => a.x - b.x);
    if (!on.length && under.length >= 2) {                     // AGE   HEIGHT   WEIGHT under one line: a field over each
      under.forEach((r, i) => {
        const x1 = Math.max(l.x1, r.x - 2), x2 = (i + 1 < under.length ? under[i + 1].x - 2 : l.x2) - 4;
        if (x2 - x1 < 25) return;
        const label = adClean(r.text), t = adTypeFor(label), h = Math.max(9, Math.min(above(x1, x2) - 2, t === 'signature' ? 30 : 18));
        cands.push({ x: x1, y: l.y - 1 - h, w: x2 - x1, h, type: t, label, src: 3 });
      });
      continue;
    }
    let x = l.x1;
    for (const seg of [...on.map((r) => [r.x, r.x + r.w, r]), [l.x2, l.x2, null]]) {
      const x2 = Math.min(seg[0], l.x2) - 3, x1 = x + (x === l.x1 ? 0 : 3);
      if (x2 - x1 >= 25) {
        const prev = on.filter((r) => r.x + r.w <= x1 + 4).pop();
        const sub = textRuns.find((r) => r.top > l.y && r.top - l.y < 10 && r.size <= 8.5 && r.x >= x1 - 6 && r.x <= x1 + 0.3 * (x2 - x1));   // a small caption under the line's start
        let label = sub ? adClean(sub.text) : prev ? adClean(prev.text) : '';
        if (!label) { const left = textRuns.filter((r) => Math.abs(r.base - (l.y - 2)) < 6 && r.x + r.w <= x1 + 2 && x1 - (r.x + r.w) < 200 && !across(r.x + r.w, x1, l.y - 4)).sort((a, b) => b.x - a.x)[0]; if (left) label = adClean(left.text); }
        if (!label && below && below.x < x2 && below.x + below.w > x1) label = adClean(below.text);
        const t = adTypeFor(label), room = above(x1, x2) - 2;
        const h = Math.max(9, Math.min(room, t === 'signature' ? 30 : 18));
        let fx = x1;
        if (inked({ x: x1, y: l.y - 1 - h, w: x2 - x1, h }, 1.5)) {   // a scan with print on the line: the clear part after it
          for (let x = x2 - 2; x >= x1; x -= 2) if (ink({ x, y: l.y - h + 1, w: 2, h: h - 3 }) > 0.02) { fx = x + 5; break; }
        }
        if (x2 - fx >= 25 && !inked({ x: fx, y: l.y - 1 - h, w: x2 - fx, h }, 1.5) && (label || (x2 - fx >= 60 && room >= 11))) cands.push({ x: fx, y: l.y - 1 - h, w: x2 - fx, h, type: t, label, src: 3 });   // no label: only a proper line, with room to write
      }
      x = Math.max(x, seg[1]);
    }
  }
  // a row of 4 or more little empty boxes the same size, side by side: one field, a letter in each
  const small = cands.filter((c) => c.src === 1 && c.cell && !c.label && c.cell.w <= 26 && c.cell.h <= 30).sort((a, b) => a.cell.y - b.cell.y || a.cell.x - b.cell.x);
  for (let i = 0; i < small.length;) {
    let j = i + 1;
    while (j < small.length && Math.abs(small[j].cell.y - small[i].cell.y) < 1.5 && Math.abs(small[j].cell.h - small[i].cell.h) < 1.5 &&
           Math.abs(small[j].cell.w - small[i].cell.w) < 2 && Math.abs(small[j].cell.x - (small[j - 1].cell.x + small[j - 1].cell.w)) < 1.5) j++;
    if (j - i >= 4) {
      const a = small[i].cell, z = small[j - 1].cell, run = small.slice(i, j);
      run.forEach((c) => (c.gone = true));
      cands.push({ x: a.x + 1, y: a.y + 1, w: z.x + z.w - a.x - 2, h: a.h - 2, type: 'text', label: '', src: 1, cell: { x: a.x, y: a.y, w: z.x + z.w - a.x, h: a.h }, comb: j - i });
    }
    i = j;
  }
  // tidy up: drop ones on top of the page's words or of each other (☐ first, then boxes, typed runs, lines)
  const out = [];
  for (const c of cands.sort((a, b) => a.src - b.src || (b.comb || 0) - (a.comb || 0))) {
    if (c.w < 5 || c.h < 5 || c.gone) continue;
    if (c.src !== 0 && textRuns.some((r) => { if (r === c.run || c.over?.includes(r)) return false; const b = box(r); return adOverlap(b, c) > 0.5 * b.w * b.h; })) continue;
    if (out.some((o) => adOverlap(o, c) > 0.4 * Math.min(o.w * o.h, c.w * c.h))) continue;
    out.push(c);
  }
  // table cells with no label of their own: the column heading and the row number
  for (const c of out) {
    if (c.type !== 'check' || c.label) continue;
    const right = textRuns.filter((r) => Math.abs((r.top + r.bottom) / 2 - (c.y + c.h / 2)) < Math.max(c.h, 6) && r.x >= c.x + c.w - 1 && r.x - (c.x + c.w) < 40).sort((a, b) => a.x - b.x)[0];
    if (right) c.label = adClean(right.text);
  }
  for (const c of out.filter((o) => o.src === 3 && !o.label)) {
    const up = out.filter((o) => o !== c && o.label && o.src === 3 && o.y < c.y && c.y - o.y < 40 && Math.abs(o.x + o.w - c.x - c.w) < 8 && c.w > 0.5 * o.w).sort((a, b) => b.y - a.y)[0];
    if (up) c.label = up.label;
  }
  for (const c of out) {
    if (c.label || !c.cell) continue;
    const left = textRuns.filter((r) => Math.abs((r.top + r.bottom) / 2 - (c.y + c.h / 2)) < c.h / 2 && r.x + r.w <= c.x + 2 && c.x - (r.x + r.w) < 160 && !across(r.x + r.w, c.x - 1, c.y + c.h / 2)).sort((a, b) => b.x - a.x)[0];
    if (left && !out.some((o) => o !== c && o.x < c.x && o.x > left.x + left.w && Math.abs(o.y - c.y) < 3)) { c.label = adClean(left.text); continue; }
    // the column's heading sits just above its first empty cell
    let top = c;
    for (let up; (up = out.find((o) => o.cell && o !== top && Math.abs(o.cell.x - top.cell.x) < 2 && Math.abs(o.cell.w - top.cell.w) < 2 && Math.abs(o.cell.y + o.cell.h - top.cell.y) < 2)); ) top = up;
    const hc = cells.find((o) => Math.abs(o.y + o.h - top.cell.y) < 2 && Math.abs(o.x - top.cell.x) < 3 && Math.abs(o.w - top.cell.w) < 3);   // the heading's own box, as wide as the column
    const head = hc && textRuns.filter((r) => r.top >= hc.y - 1 && r.bottom <= hc.y + hc.h + 1 && r.x + r.w / 2 > Math.max(c.x, hc.x) && r.x + r.w / 2 < Math.min(c.x + c.w, hc.x + hc.w)).sort((a, b) => b.bottom - a.bottom)[0];
    if (head) {
      const row = out.filter((o) => o.cell && Math.abs(o.cell.x - c.cell.x) < 2 && o.y < c.y - 1 && o.y > head.bottom).length + 1;
      c.label = adClean(head.text) + ' ' + row; c.col = true;
    }
  }
  for (const c of out) if (c.type === 'text' && c.label && !(c.src === 4 && c.value)) c.type = adTypeFor(c.label);   // (a filled-in value stays as typed)
  return out;
}
// does the page show a picture (a scan, or a photo of a form)?
async function pageHasPicture(pg) {
  const O = S.pdfjs.OPS, ol = await pg.proxy.getOperatorList({ annotationMode: S.pdfjs.AnnotationMode.DISABLE });
  return ol.fnArray.some((f) => f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintImageMaskXObject);
}
function applyFound(it, c) {
  if (c.type === 'check' || c.type === 'radio') { const s = Math.min(c.w, c.h); Object.assign(it, { x: c.x + (c.w - s) / 2, y: c.y + (c.h - s) / 2, w: s, h: s }); }
  it.border = false;                                         // the page already draws the box or line
  if (c.comb) Object.assign(it, { maxLen: c.comb, comb: true });
  if (c.src === 4) {                                         // a filled-in value: keep it, in the page's own look, covering the print
    Object.assign(it, { value: c.value, fontSize: c.fontSize || 0, align: c.align || 0 });
    if (c.font) it.font = c.font;
    if (c.color) it.color = c.color;
    if (c.value) it.bg = c.bg || '#ffffff';
  }
}
async function autoDetectFields() {
  if (!FORM.on) return;
  busy(true, 'Looking for the fields…');
  const found = [], busyPages = [];
  try {
    for (const pg of S.pages) {
      busy(true, S.pages.length > 1 ? `Looking for the fields (page ${pg.index + 1} of ${S.pages.length})…` : 'Looking for the fields…');
      let list = [];
      try { list = await detectPageFields(pg); } catch (e) { console.warn('auto-detect page', pg.index + 1, e); }
      if (list.busy) busyPages.push(pg.index + 1);
      const have = S.items.filter((i) => isField(i) && i.page === pg.index);
      for (const c of list) if (!have.some((o) => adOverlap(o, c) > 0.25 * Math.min(o.w * o.h, c.w * c.h))) found.push([pg, c]);
    }
  } finally { busy(false); }
  if (!found.length) {
    alert(busyPages.length === S.pages.length ? 'These pages look like drawings rather than a form (too many lines), so nothing was added. Add the fields by hand.'
               : 'No empty boxes, write-on lines or ☐ squares were found that don\'t have a field already. Add the fields by hand.');
    return;
  }
  snapshot();
  const added = [];
  for (const [pg, c] of found) {
    const it = newFieldItem(c.type, pg, c.x, c.y, c.w, c.h);
    applyFound(it, c);
    it.name = uniqueName(c.label || `${FIELD_WORD[c.type]} 1`);
    S.items.push(it); added.push(it);
  }
  S.selected = new Set();
  changed(); renderFormPanel(true);
  const pages = new Set(added.map((i) => i.page)).size;
  status(`Found ${added.length} field${added.length === 1 ? '' : 's'}${S.pages.length > 1 ? ` on ${pages} page${pages === 1 ? '' : 's'}` : ''}. Check them: click one to change it, Del removes a wrong one, Ctrl+Z takes them all away. One missing? Use "Missing one? Click it" at the right.${busyPages.length ? ` Skipped page${busyPages.length === 1 ? '' : 's'} ${busyPages.join(', ')}: ${busyPages.length === 1 ? 'it looks' : 'they look'} like a drawing.` : ''}`, 12000);
}

/* ---------- Missing one? Click it: a harder look at one spot ---------- */
// The search over whole pages is careful: it leaves out what might not be a field. A click says there is one, so here
// the page is read as a picture, around that spot: any closed shape (also a shaded one with no lines, or a round one),
// the room over a line, or the space after a label. Moving the mouse shows what a click would add.
const MISS = { maps: new Map(), like: [], shown: '', raf: 0, at: null };
function setMiss(on) {
  if (!!FORM.miss === on) return;
  if (on) { if (FORM.pick) setPick(false); if (FORM.tabView) setTabView(false); setTool('select'); setFieldType(FORM.type); }
  FORM.miss = on; MISS.like = []; MISS.shown = '';
  if (!on) MISS.maps.clear();
  document.body.classList.toggle('form-miss', on);
  clearGhost(); S.selected.clear(); renderAllAnnots(); renderFormPanel(true);
  status(on ? 'Point at a field that was missed: a preview shows what a click adds. Esc when you\'re done.' : 'Click a field to change it.', on ? 60000 : 3000);
}
function missMap(pg) {                                      // the page as pixels, its words, and what the usual search finds
  if (!MISS.maps.has(pg.index)) MISS.maps.set(pg.index, (async () => {
    const k = Math.min(2, Math.sqrt(6e6 / (pg.w * pg.h))), vp = pg.proxy.getViewport({ scale: k }), c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.proxy.render({ canvasContext: g, viewport: vp, annotationMode: S.pdfjs.AnnotationMode.DISABLE }).promise;
    const W = c.width, H = c.height, px = g.getImageData(0, 0, W, H).data;
    const photo = await pageHasPicture(pg), runs = await pageRuns(pg).catch(() => []), cands = await detectPageFields(pg).catch(() => []);
    let x1 = W, x2 = 0;                                       // the print's left and right edges
    for (let i = 0, p = 0; i < px.length; i += 4, p++) if (px[i] + px[i + 1] + px[i + 2] < 600) { const x = p % W; if (x < x1) x1 = x; if (x > x2) x2 = x; }
    return { k, W, H, px, T: photo ? 150 : 24, photo, runs, cands, x1, x2, parts: new Map() };
  })());
  return MISS.maps.get(pg.index);
}
const missSame = (m, i, c) => Math.abs(m.px[i] - c[0]) + Math.abs(m.px[i + 1] - c[1]) + Math.abs(m.px[i + 2] - c[2]) <= m.T;
// every joined-up area of one colour: its edges and how much of them it fills
function missParts(m, col) {
  const key = m.T + ':' + col.join();
  if (m.parts.has(key)) return m.parts.get(key);
  const { W, H } = m, id = new Int32Array(W * H), list = [null], stack = [];
  for (let s = 0; s < id.length; s++) {
    if (id[s] || !missSame(m, s * 4, col)) continue;
    const n = list.length, r = { x1: W, x2: 0, y1: H, y2: 0, n: 0 };
    list.push(r); id[s] = n; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W;
      r.n++; if (x < r.x1) r.x1 = x; if (x > r.x2) r.x2 = x; if (y < r.y1) r.y1 = y; if (y > r.y2) r.y2 = y;
      if (x && !id[p - 1] && missSame(m, (p - 1) * 4, col)) { id[p - 1] = n; stack.push(p - 1); }
      if (x < W - 1 && !id[p + 1] && missSame(m, (p + 1) * 4, col)) { id[p + 1] = n; stack.push(p + 1); }
      if (y && !id[p - W] && missSame(m, (p - W) * 4, col)) { id[p - W] = n; stack.push(p - W); }
      if (y < H - 1 && !id[p + W] && missSame(m, (p + W) * 4, col)) { id[p + W] = n; stack.push(p + W); }
    }
  }
  if (m.parts.size > 2) m.parts.delete(m.parts.keys().next().value);
  const out = { id, list };
  m.parts.set(key, out);
  return out;
}
const missLetters = (r) => /[\p{L}\p{N}]{2}/u.test(r.text);
// what a click at x, y (page units) adds: { x, y, w, h, type, … }, or { guess } when nothing marks the spot
function missLook(pg, m, x, y) {
  let c;
  for (const T of m.photo ? [150, 28] : [24]) { m.T = T; c = missSpot(pg, m, x, y); if (!c.guess) break; }     // a scan: again for pale shading
  return c;
}
function missSpot(pg, m, x, y) {
  const { k, W, H, px } = m, have = S.items.filter((i) => isField(i) && i.page === pg.index);
  const free = (c) => !have.some((o) => adOverlap(o, c) > 0.25 * Math.min(o.w * o.h, c.w * c.h));
  const known = m.cands.filter((c) => x >= c.x - 2 && x <= c.x + c.w + 2 && y >= c.y - 2 && y <= c.y + c.h + 2 && free(c)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  if (known) return { ...known };
  let cx = clamp(Math.round(x * k), 1, W - 2), cy = clamp(Math.round(y * k), 1, H - 2);
  // the paper's colour here, and a clear spot next to the click (it may be on a line or a letter)
  const count = new Map(), R = Math.round(5 * k);
  for (let b = Math.max(0, cy - R); b <= Math.min(H - 1, cy + R); b++) for (let a = Math.max(0, cx - R); a <= Math.min(W - 1, cx + R); a++) { const i = (b * W + a) * 4, q = (px[i] >> 3) << 10 | (px[i + 1] >> 3) << 5 | px[i + 2] >> 3; count.set(q, (count.get(q) || 0) + 1); }
  const at = (a, b) => { const i = (b * W + a) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  const near = (c, a, b) => { let n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (missSame(m, ((b + v) * W + a + u) * 4, c)) n++; return n; };
  let col = at(cx, cy);
  if (near(col, cx, cy) < 9) {
    const top = [...count].sort((a, b) => b[1] - a[1])[0][0], c = [(top >> 10) * 8 + 4, (top >> 5 & 31) * 8 + 4, (top & 31) * 8 + 4];
    let best = null;
    for (let b = Math.max(1, cy - R); b <= Math.min(H - 2, cy + R); b++) for (let a = Math.max(1, cx - R); a <= Math.min(W - 2, cx + R); a++) {
      const d = Math.hypot(a - cx, b - cy) + (b > cy ? 2 * k : 0);                  // above rather than below: on a line, the field is over it
      if ((!best || d < best.d) && near(c, a, b) === 9) best = { d, a, b };
    }
    if (best) { cx = best.a; cy = best.b; col = at(cx, cy); }
  }
  const run = m.runs.find((r) => x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.top && y <= r.bottom && !/^[_.…\s]+$/.test(r.text));
  // a small closed shape: a tick box, or a round button; or one of a row of little boxes
  const parts = missParts(m, col), me = parts.list[parts.id[cy * W + cx]];
  const shape = (p) => ({ x: p.x1 / k, y: p.y1 / k, w: (p.x2 - p.x1 + 1) / k, h: (p.y2 - p.y1 + 1) / k, full: p.n / ((p.x2 - p.x1 + 1) * (p.y2 - p.y1 + 1)) });
  const b = me && shape(me);
  if (b && b.w >= 4.5 && b.h >= 4.5 && b.w <= 30 && b.h <= 30 && !(run && missLetters(run) && (b.full < 0.9 || b.w < run.size * 0.5))) {
    const row = parts.list.filter((p) => p && p !== me && Math.abs(p.y1 - me.y1) < 2 * k && Math.abs(p.y2 - me.y2) < 2 * k && Math.abs((p.x2 - p.x1) - (me.x2 - me.x1)) < 2.5 * k).concat(me).sort((p, q) => p.x1 - q.x1);
    let a = row.indexOf(me), z = a;
    while (a > 0 && row[a].x1 - row[a - 1].x2 < 2.5 * k) a--;
    while (z < row.length - 1 && row[z + 1].x1 - row[z].x2 < 2.5 * k) z++;
    if (z - a >= 3 && b.full > 0.85) return { x: row[a].x1 / k, y: b.y, w: (row[z].x2 - row[a].x1 + 1) / k, h: b.h, type: 'text', comb: z - a + 1, part: me };
    if (Math.abs(b.w - b.h) <= 2.5 && b.w <= 24 && b.full > (m.photo ? 0.82 : 0.88)) return { x: b.x - 0.5, y: b.y - 0.5, w: b.w + 1, h: b.h + 1, type: 'check', part: me };
    if (Math.abs(b.w - b.h) <= 1.5 && b.w <= 24 && b.full > 0.7) return { x: b.x - 0.5, y: b.y - 0.5, w: b.w + 1, h: b.h + 1, type: 'radio', part: me };
  }
  if (run) {                                                 // on print: a field over it that holds it (the part after the : )
    const c = /^([^:]*\p{L}[^:]*:\s*)(.+)$/u.exec(run.text), cut = c ? adSpan(run, c[1].length, run.text.length) : null, part = cut && x >= cut[0] - 2;
    const x1 = part ? cut[0] : run.x;
    return { x: x1 - 1, y: run.top - 1, w: run.x + run.w - x1 + 3, h: run.bottom - run.top + 2, type: 'text', value: (part ? c[2] : run.text).trim(), label: part ? adClean(c[1]) : '', run, src: 4 };
  }
  // a large empty box, or shaded area: all of it
  if (b && b.w > 24 && b.h > 24 && b.w < pg.w * 0.97 && b.h < pg.h * 0.5 && b.full > 0.93 && !m.runs.some((r) => r.x + r.w / 2 > b.x && r.x + r.w / 2 < b.x + b.w && (r.top + r.bottom) / 2 > b.y && (r.top + r.bottom) / 2 < b.y + b.h) &&
      free({ x: b.x, y: b.y, w: b.w, h: b.h })) {
    const e = Math.round(5 * k); let n = 0, all = 0;           // (a scan's label is only ink: then not all of it)
    for (let v = me.y1 + e; v < me.y2 - e; v++) for (let u = me.x1 + e; u < me.x2 - e; u++) { all++; if (parts.id[v * W + u] !== parts.id[cy * W + cx]) n++; }
    if (n < 0.0004 * all) return { x: b.x + 1.5, y: b.y + 1.5, w: b.w - 3, h: b.h - 3, type: b.h > 44 && b.w > 120 ? 'multiline' : 'text', part: me };
  }
  // open space: as far as it stays clear
  const boxes = have.map((o) => [o.x * k, o.y * k, (o.x + o.w) * k, (o.y + o.h) * k]);
  const inked = (x1, y1, x2, y2) => {
    if (x1 < 0 || y1 < 0 || x2 >= W || y2 >= H) return true;
    if (boxes.some((o) => o[0] <= x2 && o[2] >= x1 && o[1] <= y2 && o[3] >= y1)) return true;
    const max = m.photo ? Math.max(1, 0.02 * (x2 - x1 + y2 - y1)) : 0; let n = 0;
    for (let b = y1; b <= y2; b++) for (let a = x1; a <= x2; a++) if (!missSame(m, (b * W + a) * 4, col) && ++n > max) return true;
    return false;
  };
  // is there a line (also dashed, or the edge of a shaded area) along these rows? its ends around the click
  const line = (row, dir) => {
    const mark = (a, from = 0, to = 2 * k) => { for (let d = from; d < to; d++) { const b = row + d * dir; if (b < 0 || b >= H || !missSame(m, (b * W + a) * 4, col)) return true; } return false; };
    let l = cx, r = cx, gap = 0, hits = 0;
    for (let a = cx; a >= 0 && gap <= 6 * k; a--) if (mark(a)) { l = a; gap = 0; hits++; } else gap++;
    gap = 0;
    for (let a = cx; a < W && gap <= 6 * k; a++) if (mark(a)) { r = a; gap = 0; hits++; } else gap++;
    if (r - l < 18 * k || hits < 0.08 * (r - l)) return null;
    if (hits < 0.95 * (r - l)) { let past = 0; for (let a = l; a <= r; a++) if (mark(a, Math.round(2.5 * k), Math.round(4 * k))) past++; if (past > 0.12 * (r - l)) return null; }   // words, not a line
    return [l, r];
  };
  const reach = Math.round(160 * k), s = Math.max(1, Math.round(2 * k));
  const half = inked(cx - s, cy, cx + s, cy) ? 0 : s;
  let t = cy, d = cy;
  while (cy - t < reach && !inked(cx - half, t - 1, cx + half, t - 1)) t--;
  while (d - cy < reach && !inked(cx - half, d + 1, cx + half, d + 1)) d++;
  let base = d - cy < reach ? line(d + 1, 1) : null;
  if (base && d - cy > 26 * k && !line(t - 1, -1)) base = null;            // a line far below, open above: not this one's
  const shut = m.photo && base && b && b.w > 60 && b.h > 24 && b.w < pg.w * 0.97 && b.h < pg.h * 0.5 && b.full > 0.9;     // a scan's box, a little crooked: its own sides
  const [y1, y2] = base && !shut ? [Math.max(t, d - Math.round(8 * k)), d - Math.min(1, d - t)] : [Math.max(t, cy - Math.round(3 * k)), Math.min(d, cy + Math.round(3 * k))];
  let l = cx, r = cx;
  const lo = shut ? me.x1 + Math.round(2 * k) : base ? Math.max(base[0], 0) : m.x1, hi = shut ? me.x2 - Math.round(2 * k) : base ? Math.min(base[1], W - 1) : m.x2;
  while (l > lo && !inked(l - 1, y1, l - 1, y2)) l--;
  while (r < hi && !inked(r + 1, y1, r + 1, y2)) r++;
  t = y1; d = y2;
  while (y2 - t < reach && !inked(l + 1, t - 1, r - 1, t - 1)) t--;
  while (d - y1 < reach && !inked(l + 1, d + 1, r - 1, d + 1)) d++;
  const roof = y2 - t < reach && line(t - 1, -1), box = { x: l / k, y: t / k, w: (r - l + 1) / k, h: (d - t + 1) / k };
  if (box.w < 10 || box.h < 6.5) return { guess: true };
  // closed at the sides too? Two lines above each other are write-on lines, not a box, unless they are close
  const wall = (a, dir) => { let n = 0; for (let v = t; v <= d; v++) for (let u = 1; u <= 3 * k; u++) { const e = a + u * dir; if (e < 0 || e >= W || !missSame(m, (v * W + e) * 4, col)) { n++; break; } } return n > 0.8 * (d - t); };
  if (base && ((roof && box.h <= 24) || (wall(l, -1) && wall(r, 1)))) {
    const p = Math.min(1.5, box.h * 0.1);
    return { x: box.x + p, y: box.y + p, w: box.w - 2 * p, h: box.h - 2 * p, type: box.h > 44 && box.w > 120 ? 'multiline' : 'text', part: me };
  }
  if (base) { const h = Math.max(6.5, Math.min(box.h - 1, 18)); return { x: box.x + 1, y: box.y + box.h - 0.5 - h, w: box.w - 2, h, type: 'text', room: box.h - 1 }; }
  // nothing under it: beside a label, as high as its words
  const lab = m.runs.filter((o) => o.top - 2 <= y && o.bottom + 2 >= y && o.x + o.w <= box.x + 6 && box.x - (o.x + o.w) < 12 && missLetters(o)).pop();
  if (!lab && !(m.photo && l > m.x1 + 12 * k && inked(l - 2 * k, y1, l - 1, y2))) return { guess: true };      // (a scan's words are only ink)
  const h = Math.min(box.h, lab ? (lab.bottom - lab.top) + 2 : 14), mid = lab ? (lab.top + lab.bottom) / 2 : y;
  return { x: box.x + 3, y: clamp(mid - h / 2, box.y, box.y + box.h - h), w: Math.min(box.w - 3, 200), h, type: 'text' };
}
// the look-alikes of a closed shape elsewhere on the page that have no field yet
function missLike(pg, m, c, x, y) {
  if (!c.part) return [];
  const all = [...m.parts.values()].find((p) => p.list.includes(c.part))?.list || [], me = c.part, w = me.x2 - me.x1, h = me.y2 - me.y1, k = m.k;
  if (w > m.W * 0.9 || w * h > m.W * m.H * 0.3) return [];
  const out = [];
  for (const p of all) {
    if (!p || p === me || Math.abs(p.x2 - p.x1 - w) > 1.5 * k || Math.abs(p.y2 - p.y1 - h) > 1.5 * k || p.n < me.n * 0.75) continue;
    const q = missLook(pg, m, c.type === 'check' || c.type === 'radio' ? (p.x1 + p.x2) / 2 / k : p.x1 / k + (x - me.x1 / k), c.type === 'check' || c.type === 'radio' ? (p.y1 + p.y2) / 2 / k : p.y1 / k + (y - me.y1 / k));
    if (q.guess || q.type !== c.type || q.value || Math.abs(q.w - c.w) > 3 || Math.abs(q.h - c.h) > 3 || !!q.comb !== !!c.comb) continue;
    if (!out.some((o) => adOverlap(o, q) > 0.25 * q.w * q.h) && !(adOverlap(c, q) > 0.25 * q.w * q.h)) out.push(q);
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}
async function missAdd(pg, m, c) {
  const it = newFieldItem(c.type, pg, c.x, c.y, c.w, c.h);
  if (c.value) {
    const f = await fontForRun(pg, c.run, false), look = sampleColours(pg, { x: c.x, y: c.y, w: c.w, h: c.h });
    Object.assign(it, { value: c.value, fontSize: Math.round(c.run.size * 2) / 2, color: look.fg, bg: look.bg || '#ffffff',
                        font: { Times: f.bold ? 'TiBo' : 'TiRo', Courier: f.bold ? 'CoBo' : 'Cour' }[f.std] || (f.bold ? 'HeBo' : 'Helv') });
  } else applyFound(it, c);
  it.border = false;
  if (c.type === 'radio') {                                  // joins the buttons beside it, not any further away
    const by = S.items.filter((i) => isField(i) && i.ftype === 'radio' && i.page === pg.index && Math.hypot(i.x - it.x, (i.y - it.y) * 3) < 170).sort((a, b) => Math.hypot(a.x - it.x, a.y - it.y) - Math.hypot(b.x - it.x, b.y - it.y))[0];
    FORM.lastRadio = by || null;
    await nameNewField(it);
  } else {
    const label = c.label || (await labelFor(it, c.type === 'check' ? 'right' : 'auto'));
    if (it.ftype === 'text' && !c.value && !c.comb) {
      it.ftype = adTypeFor(label);
      if (it.ftype === 'date') it.dateFmt = defaultDateFmt();
      if (it.ftype === 'signature' && c.room > it.h) { const h = Math.min(30, c.room); it.y -= h - it.h; it.h = h; }
    }
    it.name = uniqueName(label || `${FIELD_WORD[it.ftype]} 1`);
  }
  S.items.push(it);
  return it;
}
async function missClick(pg, x, y) {
  if (MISS.busy) return;
  const on = S.items.findLast((i) => isField(i) && i.page === pg.index && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
  if (on) { MISS.like = []; S.selected = new Set([on.id]); renderAllAnnots(); renderFormPanel(true); status(`There is a field here already: "${on.name}".`, 4000); return; }
  MISS.busy = true;
  try {
    const m = await missMap(pg), c = missLook(pg, m, x, y);
    if (!FORM.miss) return;
    const like = c.guess ? [] : missLike(pg, m, c, x, y);
    snapshot();
    let it;
    if (c.guess) {                                           // nothing to go by: the usual size, where the click was
      const [w, h] = FIELD_DEFAULT.text;
      it = newFieldItem('text', pg, x, y - h / 2, Math.min(w, pg.w - x - 4), h); it.border = false; matchStyle(it, true);
      it.name = uniqueName((await labelFor(it)) || 'Text 1'); S.items.push(it);
    } else it = await missAdd(pg, m, c);
    MISS.like = like.map((q) => [pg, q]); MISS.shown = ''; clearGhost();
    S.selected = new Set([it.id]);
    changed(); renderFormPanel(true);
    status(c.guess ? `No box or line to see here, so "${it.name}" is the usual size. Drag a corner to fit it.` : `Added "${it.name}". Click the next one, or Esc when you're done.`, 8000);
  } finally { MISS.busy = false; }
}
async function missAddLike() {
  const list = MISS.like, ids = [];
  MISS.like = [];
  if (!list.length) return;
  snapshot();
  for (const [pg, c] of list) ids.push((await missAdd(pg, await missMap(pg), c)).id);
  S.selected = new Set(ids);
  changed(); renderFormPanel(true);
  status(`Added ${ids.length} more. Ctrl+Z takes them away again.`, 6000);
}
// the preview under the mouse
async function missHover() {
  const at = MISS.at;
  if (!at || !FORM.miss || S.drag) return;
  const pg = pageAt(at.x, at.y);
  if (!pg) { if (MISS.shown) { MISS.shown = ''; clearGhost(); } return; }
  const m = await missMap(pg);
  if (!FORM.miss || MISS.at !== at || MISS.busy || S.pages[pg.index] !== pg) return;
  const [x, y] = toPage(pg, { clientX: at.x, clientY: at.y });
  const on = S.items.some((i) => isField(i) && i.page === pg.index && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
  const c = on ? { guess: true } : missLook(pg, m, x, y), key = c.guess ? '' : [pg.index, c.x, c.y, c.w, c.h].map((v) => Math.round(v * 2)).join();
  if (key === MISS.shown) return;
  clearGhost(); MISS.shown = key;
  if (!key) return;
  const z = S.zoom, word = c.comb ? `${c.comb} letters` : c.value ? `Text: ${c.value.slice(0, 24)}` : { check: 'Tick box', radio: 'Radio button', multiline: 'Multi-line' }[c.type] || FIELD_WORD[c.type];
  pg.ghost = `<g class="miss-ghost" pointer-events="none"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${c.type === 'radio' ? c.w / 2 : 0}" fill="rgb(30 158 87 / .2)" stroke="#1e9e57" stroke-width="2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>` +
    `<text x="${c.x}" y="${c.y - 4 / z}" font-size="${11 / z}" font-weight="600" font-family="${FONT_CSS}" fill="#157a42" stroke="#fff" stroke-width="${3 / z}" paint-order="stroke">+ ${esc(word)}</text></g>`;
  lastGhostPage = pg; renderAnnots(pg.index);
}
viewer.addEventListener('pointermove', (e) => {
  if (!FORM.miss) return;
  MISS.at = { x: e.clientX, y: e.clientY };
  cancelAnimationFrame(MISS.raf); MISS.raf = requestAnimationFrame(missHover);
}, { passive: true });
viewer.addEventListener('pointerleave', () => { MISS.at = null; MISS.shown = ''; });
function missBar() {                                         // at the top of the panel while it is on
  const el = $('#form-panel'); $('#fp-missbar')?.remove();
  if (!FORM.on || !FORM.miss) return;
  const n = MISS.like.length;
  el.insertAdjacentHTML('afterbegin', `<div id="fp-missbar"><b>Click each field that was missed</b><span>A green preview shows what a click adds.</span>` +
    (n ? `<button type="button" id="fp-like" class="pri">Add ${n} more like it</button>` : '') + `<button type="button" id="fp-missdone">Finish</button></div>`);
}

/* ---------- entering and leaving the mode ---------- */
async function importFormFields(bytes) {
  const P = PDFLib, doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages(), where = new Map(), slot = new Map();
  pages.forEach((p, i) => { const a = p.node.Annots(); if (a) for (let k = 0; k < a.size(); k++) { const r = a.get(k); if (r instanceof P.PDFRef) { where.set(r.tag, i); slot.set(r.tag, k); } } });
  const tabsOf = (i) => { const t = pages[i].node.get(P.PDFName.of('Tabs'))?.decodeText?.(); return ['R', 'C', 'S'].includes(t) ? t : 'M'; };
  let fields = [];
  try { fields = doc.getForm().getFields(); } catch (e) { console.warn('form', e); }
  const items = [], orig = [], N = (n) => P.PDFName.of(n);
  // the fonts the form keeps for its fields; a fully included one can be used for new fields too
  const dr = new Map();
  let formDA = '';
  try {
    const af = doc.getForm().acroForm.dict, drd = af.lookup(N('DR')), fd = drd instanceof P.PDFDict ? drd.lookup(N('Font')) : null;
    const da = af.lookup(N('DA')); formDA = da?.decodeText?.() || '';
    if (fd instanceof P.PDFDict) for (const [k] of fd.entries()) {
      const font = fd.lookup(k);
      if (!(font instanceof P.PDFDict)) continue;
      const base = font.lookup(N('BaseFont'))?.decodeText?.() || k.decodeText();
      if (/zapf|dingbat|symbol/i.test(base)) continue;
      const kid = font.lookup(N('DescendantFonts')), desc = (kid instanceof P.PDFArray ? kid.lookup(0) : font).lookup?.(N('FontDescriptor'));
      const whole = desc instanceof P.PDFDict && ['FontFile', 'FontFile2', 'FontFile3'].some((n) => desc.has(N(n))) && !/^[A-Z]{6}\+/.test(base);
      dr.set(k.decodeText(), { key: k.decodeText(), base, std: stdFontFor(base), whole: whole && !STD_FONTS[stdFontFor(base)][0].startsWith(base) });
    }
  } catch (e) { console.warn('form fonts', e); }
  const drFonts = [], seen = new Set();
  for (const d of dr.values()) {
    const label = d.base.replace(/^[A-Z]{6}\+/, '').replace(/[-_]\d+$/, '').replace(/,?(PS)?MT$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-,_]+/g, ' ').trim();
    if (d.whole && !seen.has(label)) { seen.add(label); drFonts.push({ key: d.key, label, std: d.std }); }
  }
  const styleOf = (da) => {                               // font, size and text colour from a field's /DA
    const m = [...da.matchAll(/\/([^\s/()<>[\]]+)\s+([\d.]+)\s+Tf/g)].pop(), key = m?.[1];
    const c = [...da.matchAll(/((?:-?[\d.]+\s+){1,4})(rg|g|k)\b/g)].pop();
    let color = '#000000';
    if (c) { const n = c[1].trim().split(/\s+/).map(Number); color = pdfColorHex(n.slice(-{ g: 1, rg: 3, k: 4 }[c[2]])) || color; }
    const d = key && dr.get(key);
    const font = d ? (d.whole && drFonts.some((x) => x.key === key) ? 'dr:' + key : d.std) : key && STD_FONTS[key] ? key : key ? stdFontFor(key) : 'Helv';
    return { font, fontSize: m ? +m[2] : 0, color };
  };
  for (const f of fields) {
    try {
      const name = f.getName();
      let type = null;
      if (f instanceof P.PDFTextField) {
        type = f.isMultiline() ? 'multiline' : 'text';
        const aa = f.acroField.dict.lookup(N('AA'));
        const jsAt = (k) => {                   // the field's script for one moment: F format, K keystroke, C calculate, V validate
          const a = aa instanceof P.PDFDict ? aa.lookup(N(k)) : null, c = a instanceof P.PDFDict ? a.lookup(N('JS')) : null;
          try { return !c ? '' : c.decodeText ? c.decodeText() : c instanceof P.PDFRawStream ? new TextDecoder().decode(P.decodePDFRawStream(c).decode()) : ''; }
          catch (e) { return ''; }
        };
        f.__aa = { F: jsAt('F'), K: jsAt('K'), C: jsAt('C'), V: jsAt('V') };
        const fm = f.__aa.F.match(/AFDate_FormatEx\(\s*"([^"]+)"/);
        if (fm) type = 'date';
        f.__date = fm ? fm[1] : null;
      } else if (f instanceof P.PDFCheckBox) type = 'check';
      else if (f instanceof P.PDFRadioGroup) type = 'radio';
      else if (f instanceof P.PDFDropdown || f instanceof P.PDFOptionList) type = 'dropdown';
      else if (f instanceof P.PDFSignature) { if (f.acroField.dict.get(N('V'))) continue; type = 'signature'; }   // signed ones stay as they are
      if (!type) continue;                                // push buttons and the like stay as they are
      const fieldDA = f.acroField.getDefaultAppearance?.() || formDA;
      const opts = type === 'radio' ? f.getOptions() : type === 'dropdown' ? f.getOptions() : null;
      const its = [];
      f.acroField.getWidgets().forEach((w, wi) => {
        const ref = doc.context.getObjectRef(w.dict), pi = ref ? where.get(ref.tag) : undefined, pg = S.pages[pi];
        if (!pg || (w.getFlags() & 2)) return;            // not on a page, or hidden
        const r = w.getRectangle();
        const pts = [[r.x, r.y], [r.x + r.width, r.y + r.height]].map(([px, py]) => apply6(pg.transform, px, py));
        const mk = w.getAppearanceCharacteristics(), bw = w.getBorderStyle?.()?.getWidth?.();
        const bc = pdfColorHex(mk?.getBorderColor()), st = styleOf(w.getDefaultAppearance?.() || fieldDA);
        const it = { id: S.nextId++, page: pi, kind: 'field', ftype: type, name, src: name, wref: ref.tag, tab: slot.get(ref.tag), tabs: tabsOf(pi),
                     x: Math.min(pts[0][0], pts[1][0]), y: Math.min(pts[0][1], pts[1][1]), w: Math.abs(pts[1][0] - pts[0][0]), h: Math.abs(pts[1][1] - pts[0][1]),
                     ...st, align: 0, maxLen: 0, required: f.isRequired(), readOnly: f.isReadOnly(),
                     border: !!bc && (bw ?? 1) > 0, bc: bc || FIELD_STYLE.bc, bw: Math.max(1, Math.min(3, bw || 1)), bg: pdfColorHex(mk?.getBackgroundColor()), value: '' };
        if (type === 'text' || type === 'multiline' || type === 'date') {
          Object.assign(it, { value: f.getText() || '', align: f.getAlignment?.() || 0, maxLen: f.getMaxLength?.() || 0, comb: !!f.isCombed?.(),
                              fit: f.acroField.dict.get(PDFLib.PDFName.of('QPFit')) === PDFLib.PDFBool.True });
          if (type === 'date') it.dateFmt = f.__date;
          const a = f.__aa, keep = {};                // number format and sums; scripts we don't know stay as they are
          it.num = type === 'date' ? null : numFromJs(a.F);
          it.calc = calcFromJs(a.C);
          if (type !== 'date' && !it.num) { if (a.F) keep.F = a.F; if (a.K) keep.K = a.K; }
          if (a.V) keep.V = a.V;
          it.aaJs = Object.keys(keep).length ? keep : null;
        } else if (type === 'check') it.value = f.isChecked();
        else if (type === 'radio') { it.opt = opts[wi] ?? `Choice ${wi + 1}`; it.value = f.getSelected() === it.opt; }
        else if (type === 'dropdown') { it.options = opts.slice(); it.value = f.getSelected()[0] || ''; }
        its.push(it);
      });
      if (!its.length) continue;
      items.push(...its);
      orig.push({ name, sig: fieldSig(its) });
    } catch (e) { console.warn('field left as it is', e); }
  }
  return { items, orig, drFonts, allNames: new Set(fields.map((f) => { try { return f.getName(); } catch (e) { return ''; } })) };
}
function formRepaint() {
  for (const pg of S.pages) { pg.gen = (pg.gen || 0) + 1; pg.baseScale = 0; if (pg.detail) pg.detailScale = 0; }
  scheduleRender(0);
}
async function enterFormMode(restore = null) {
  if (!S.pdf || FORM.on || ORG.on) return;
  if (S.editor) commitEditor();
  if (NOTE) closeNote();
  $('#toast').classList.remove('on');           // "this is a form you can fill" no longer applies
  stopScripts();                                 // the form is being changed: its scripts start again after Done
  busy(true, 'Opening the form…');
  try {
    if (!restore && Object.keys(S.formVals).length) await loadBaseBytes(await currentBytes(), S.items);   // typed answers stay
    const scan = await importFormFields(S.baseBytes);
    const imp = restore ? { items: [], orig: restore.orig || [] } : scan;
    Object.assign(FORM, { on: true, bytes: S.baseBytes, orig: imp.orig, drFonts: scan.drFonts, allNames: scan.allNames, pick: false, undoLen: S.undo.length, redoBefore: S.redo, lastRadio: null,
                          itemsBefore: JSON.stringify(S.items.filter((i) => !isField(i))), panelKey: null });
    S.redo = [];
    S.items.push(...imp.items);
    FORM.tabSig = restore?.tabSig ?? tabSigOf(S.items.filter(isField));
    document.body.classList.add('form-mode');
    setTool('select');
    S.selected.clear();
    formRepaint();
    renderAllAnnots(); renderFormPanel(true);
    const n = S.items.filter(isField).length;
    status(n ? `${n} field${n === 1 ? '' : 's'} in this PDF. Pick a kind of field above and click or drag on the page to add one.`
             : 'Pick a kind of field above, then click on the page (or drag a box) to add one.', 8000);
    if (S.signed) toast('🔏 This PDF is digitally signed', 'changing its form makes the signature show as invalid', 6000, true);
  } catch (e) { console.error(e); alert('Could not open the form for changes:\n' + e.message); }
  finally { busy(false); }
}
function leaveFormMode() {
  FORM.on = false;
  setTabView(false); FORM.pick = false; document.body.classList.remove('form-pick', 'form-miss'); FORM.miss = false; MISS.maps.clear(); MISS.like = [];
  document.body.classList.remove('form-mode');
  setTool('select');
  formRepaint();
}
function cancelFormMode() {
  if (!FORM.on) return;
  const now = JSON.stringify(S.items);
  S.items = JSON.parse(FORM.itemsBefore);
  S.undo.length = Math.min(S.undo.length, FORM.undoLen); S.redo = FORM.redoBefore || [];
  S.selected.clear();
  leaveFormMode();
  renderAllAnnots();
  status(now === FORM.itemsBefore ? 'Form unchanged.' : 'Form changes thrown away.', 4000);
}
function formProblems() {
  const fields = S.items.filter(isField), byName = new Map();
  for (const it of fields) { if (!it.name.trim()) it.name = uniqueName(`${FIELD_WORD[it.ftype]} 1`, it); it.name = it.name.trim(); }
  for (const it of fields) { if (!byName.has(it.name)) byName.set(it.name, []); byName.get(it.name).push(it); }
  const probs = [];
  for (const [name, its] of byName) {
    const kinds = new Set(its.map((i) => (i.ftype === 'multiline' ? 'text' : i.ftype)));
    if (kinds.size > 1) probs.push([`Different kinds of field are all called "${name}". Fields with the same name share one answer, so they must be the same kind: rename one.`, its]);
    else if (its[0].ftype === 'signature' && its.length > 1) its.slice(1).forEach((i) => (i.name = uniqueName(i.name, i)));
    else if (its[0].ftype === 'radio') {
      const seen = new Set();
      for (const i of its) { if (!i.opt?.trim()) i.opt = 'Choice'; let o = i.opt.trim(), n = 2; while (seen.has(o)) o = `${i.opt.trim()} ${n++}`; i.opt = o; seen.add(o); }
      if (its.filter((i) => i.value).length > 1) its.forEach((i, k) => (i.value = i.value && k === its.findIndex((j) => j.value)));
    } else if (its[0].ftype === 'dropdown' && !(its[0].options || []).filter((o) => o.trim()).length) probs.push([`The drop-down list "${name}" has no choices yet.`, its]);
  }
  // sums and formulas: something to work from, names that exist, and no field that ends up using itself
  const calcd = new Map();
  for (const it of fields) if (it.calc && it.calc.op !== 'JS' && !calcd.has(it.name)) calcd.set(it.name, it);
  for (const [name, it] of calcd) {
    const c = it.calc;
    if (c.op === 'F') { try { calcParse(c.expr); } catch (e) { probs.push([`The formula in "${name}": ${e.message}`, [it]]); continue; } }
    else if (!c.fields.length) { probs.push([`"${name}" is set to work out a ${CALC_OPS[c.op].replace(/ \(.*/, '').toLowerCase()}, but has no fields to work from yet: pick them on the page.`, [it]]); continue; }
    const missing = [...new Set(calcDeps(c))].filter((n) => !fieldNameExists(n));
    if (missing.length) probs.push([`"${name}" uses ${missing.map((m) => `"${m}"`).join(', ')}, but there is no field called that.`, [it]]);
  }
  for (const [name, it] of calcd) {
    if (probs.some((x) => x[0].includes('its own value'))) break;   // one loop is enough to say
    const todo = [...calcDeps(it.calc)], seen = new Set();
    while (todo.length) {
      const n = todo.pop();
      if (n === name) { probs.push([`"${name}" ends up using its own value, so it can never be worked out. Take it out of the fields it works from.`, [it]]); break; }
      if (seen.has(n)) continue;
      seen.add(n);
      todo.push(...calcDeps(calcd.get(n)?.calc));
    }
  }
  return probs;
}
// write the fields into the PDF (pdf-lib) and reopen it
async function applyFormMode() {
  if (!FORM.on) return true;
  const probs = formProblems();
  if (probs.length) {
    S.selected = new Set(probs[0][1].map((i) => i.id)); renderAllAnnots(); renderFormPanel(true);
    scrollToSpot(probs[0][1][0].page, probs[0][1][0].x, probs[0][1][0].y);
    alert(probs.map((p) => p[0]).join('\n\n'));
    return false;
  }
  const fields = S.items.filter(isField);
  const others = S.items.filter((i) => !isField(i));
  if (fields.every((f) => f.src) && FORM.orig.every((o) => fieldSig(fields.filter((f) => f.src === o.name)) === o.sig) && tabSigOf(fields) === FORM.tabSig) {
    S.undo.length = Math.min(S.undo.length, FORM.undoLen); S.redo = FORM.redoBefore || [];
    leaveFormMode(); renderAllAnnots(); status('Form unchanged.', 3000); return true;
  }
  busy(true, 'Writing the form…');
  try {
    const bytes = await writeFormFields(FORM.bytes, fields);
    const entry = { doc: FORM.bytes, items: FORM.itemsBefore };
    const cur = currentPage(), n = fields.length;
    S.undo.length = Math.min(S.undo.length, FORM.undoLen);
    leaveFormMode();
    S.items = others;
    await loadBaseBytes(bytes, others);
    const sums = runCalcs();
    if (sums.size) refreshFieldPages(sums);
    S.undo.push(entry); S.redo = [];
    goToPage(cur);
    status(`Form ready: ${n} field${n === 1 ? '' : 's'}. Click a field to try it. Save to keep it. Ctrl+Z undoes the form changes.`, 9000);
    return true;
  } catch (e) {
    console.error(e);
    alert('Could not write the form:\n' + e.message);
    return false;
  } finally { busy(false); }
}
// (pdf-lib's own removeField stops at a field without a stored picture, and leaves the field in place)
function dropField(form, fld) {
  const ctx = form.doc.context, boxes = fld.acroField.getWidgets().map((w) => ctx.getObjectRef(w.dict)).filter(Boolean);
  form.acroForm.removeField(fld.acroField);
  for (const r of [...boxes, fld.ref]) ctx.delete(r);
}
async function writeFormFields(srcBytes, fields) {
  const P = PDFLib, N = (n) => P.PDFName.of(n);
  const doc = await P.PDFDocument.load(srcBytes, { updateMetadata: false }), form = doc.getForm(), pages = doc.getPages(), ctx = doc.context;
  // which of the fields that were there have changed: those are written again, the rest stay untouched
  const touched = new Set();
  for (const o of FORM.orig) if (fieldSig(fields.filter((f) => f.src === o.name)) !== o.sig) touched.add(o.name);
  const fresh = (f) => !f.src || touched.has(f.src);
  for (;;) {                                // a new field with the name of an untouched one: write both again, as one
    const names = new Set(fields.filter(fresh).map((f) => f.name));
    const more = FORM.orig.filter((o) => !touched.has(o.name) && names.has(o.name));
    if (!more.length) break;
    more.forEach((o) => touched.add(o.name));
  }
  const gone = new Set();
  for (const name of touched) {
    try {
      const fld = form.getField(name);
      fld.acroField.getWidgets().forEach((w) => { const r = ctx.getObjectRef(w.dict); if (r) gone.add(r.tag); }); gone.add(fld.ref.tag);
      dropField(form, fld);
    } catch (e) { console.warn('remove', name, e); }
  }
  if (gone.size) for (const page of pages) {         // pdf-lib can leave the old widget listed on its page: take it off
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) { const r = annots.get(i); if (r instanceof P.PDFRef && gone.has(r.tag)) annots.remove(i); }
  }
  const groups = new Map();
  for (const f of fields.filter(fresh)) { if (!groups.has(f.name)) groups.set(f.name, []); groups.get(f.name).push(f); }
  const used = new Set(), stdFonts = {}, N3 = (v) => +v.toFixed(3), refOf = new Map();
  const lastWidget = (fld, f) => { const ws = fld.acroField.getWidgets(); refOf.set(f.id, ctx.getObjectRef(ws[ws.length - 1].dict)); };
  const af = form.acroForm.dict;
  let drd = af.lookup(N('DR'));
  if (!(drd instanceof P.PDFDict)) { drd = ctx.obj({}); af.set(N('DR'), drd); }
  let drFont = drd.lookup(N('Font'));
  if (!(drFont instanceof P.PDFDict)) { drFont = ctx.obj({}); drd.set(N('Font'), drFont); }
  const stdFont = async (k) => {                          // a built-in font, listed in the form's fonts so readers find it
    if (!stdFonts[k]) { stdFonts[k] = await doc.embedFont(P.StandardFonts[STD_FONTS[k][1]]); drFont.set(N(stdFonts[k].name), stdFonts[k].ref); }
    return stdFonts[k];
  };
  // a text field's font, size and colour: the /DA readers type with, and the font pdf-lib draws its starting text in
  const textStyle = async (f) => {
    let key = null, font;
    const dk = f.font?.startsWith('dr:') ? f.font.slice(3) : null, drf = dk && FORM.drFonts.find((d) => d.key === dk);
    if (drf && drFont.has(N(dk))) { key = dk; font = await stdFont(drf.std); }       // the form's own font (Arial…): readers type in it
    else { font = await stdFont(STD_FONTS[f.font] ? f.font : 'Helv'); key = font.name; }
    const [r, g, b] = hexRgb(f.color || '#000000');
    return { font, da: `${N3(r)} ${N3(g)} ${N3(b)} rg\n/${key} ${f.fontSize > 0 ? f.fontSize : 0} Tf` };   // size 0 = Auto: readers fit the text
  };
  const place = (f) => {
    const pg = S.pages[f.page], page = pages[f.page], inv = invert(pg.transform);
    const a = apply6(inv, f.x, f.y), b = apply6(inv, f.x + f.w, f.y + f.h);
    used.add(f.page);
    const bw = f.border ? (f.bw || 1) : 0;   // pdf-lib grows the box by the border width: take it off so the field keeps its size
    return { page, opt: { x: Math.min(a[0], b[0]) + bw / 2, y: Math.min(a[1], b[1]) + bw / 2, width: Math.abs(b[0] - a[0]) - bw, height: Math.abs(b[1] - a[1]) - bw,
                          rotate: page.getRotation(), backgroundColor: f.bg ? P.rgb(...hexRgb(f.bg)) : undefined,
                          borderColor: f.border ? P.rgb(...hexRgb(f.bc || FIELD_STYLE.bc)) : undefined, borderWidth: bw } };
  };
  const common = (fld, f0) => { if (f0.required) fld.enableRequired(); if (f0.readOnly) fld.enableReadOnly(); };
  const jsAction = (code) => ctx.obj({ S: 'JavaScript', JS: P.PDFHexString.fromText(code) });   // any character, nothing to escape
  for (const [name, its] of groups) {
    const f0 = its[0], type = f0.ftype;
    if (type === 'text' || type === 'multiline' || type === 'date') {
      const fld = form.createTextField(name);
      if (its.some((i) => i.ftype === 'multiline')) fld.enableMultiline();
      if (f0.maxLen > 0) fld.setMaxLength(f0.maxLen);
      if (f0.comb && f0.maxLen > 0 && type === 'text') fld.enableCombing();
      fld.setAlignment([P.TextAlignment.Left, P.TextAlignment.Center, P.TextAlignment.Right][f0.align || 0]);
      const val = its.find((i) => i.value)?.value || '';
      if (val) { try { fld.setText(f0.maxLen > 0 ? val.slice(0, f0.maxLen) : val); } catch (e) { console.warn(e); } }
      common(fld, f0);
      const ts = await textStyle(f0);
      for (const f of its) { const { page, opt } = place(f); fld.addToPage(page, { ...opt, font: ts.font }); lastWidget(fld, f); }
      let size = f0.fontSize;
      if (f0.fit && size > 0 && val) {                   // Shrink long text to fit: drawn smaller if it must be; readers type at the set size
        const pad = 2 + (f0.border ? f0.bw || 1 : 0), boxW = Math.min(...its.map((i) => i.w)) - 2 * pad, boxH = Math.min(...its.map((i) => i.h)) - 2 * pad;
        if (its.some((i) => i.ftype === 'multiline')) {
          const fits = (z) => { try { const l = P.layoutMultilineText(val, { alignment: 0, font: ts.font, fontSize: z, bounds: { x: 0, y: 0, width: boxW, height: 1e6 } }); return l.lines.length * l.lineHeight <= boxH; } catch (e) { return true; } };
          while (size > 4 && !fits(size)) size = Math.max(4, size - 0.5);
        } else {
          const w = ts.font.widthOfTextAtSize(val.split('\n')[0], size);
          if (w > boxW && w > 0) size = Math.max(4, Math.floor(((size * boxW) / w) * 4) / 4);
        }
        fld.acroField.dict.set(N('QPFit'), P.PDFBool.True);    // pdFU shrinks it again as it's filled in
      } else if (f0.fit) fld.acroField.dict.set(N('QPFit'), P.PDFBool.True);
      if (size > 0) fld.setFontSize(size);                // first: its drawing otherwise guesses a size from the box's height
      fld.updateAppearances(ts.font);
      fld.acroField.setDefaultAppearance(ts.da);         // after: pdf-lib's drawing rewrites it (its own font name, Auto turned into a fixed size)
      const acts = {};
      if (type === 'date') {
        const fmt = f0.dateFmt || defaultDateFmt();
        Object.assign(acts, { F: `AFDate_FormatEx("${fmt}");`, K: `AFDate_KeystrokeEx("${fmt}");` });
        fld.acroField.dict.set(N('TU'), P.PDFHexString.fromText(`${name} (${fmt})`));
      } else if (f0.num) Object.assign(acts, { F: numJs(f0.num, 'Format'), K: numJs(f0.num, 'Keystroke') });
      else Object.assign(acts, f0.aaJs?.F ? { F: f0.aaJs.F } : {}, f0.aaJs?.K ? { K: f0.aaJs.K } : {});
      if (f0.aaJs?.V) acts.V = f0.aaJs.V;
      if (f0.calc) acts.C = calcJs(f0.calc);
      if (Object.keys(acts).length) fld.acroField.dict.set(N('AA'), ctx.obj(Object.fromEntries(Object.entries(acts).map(([k, v]) => [k, jsAction(v)]))));
    } else if (type === 'check') {
      const fld = form.createCheckBox(name);
      for (const f of its) { const { page, opt } = place(f); fld.addToPage(page, opt); lastWidget(fld, f); }
      if (its.some((i) => i.value)) fld.check();
      common(fld, f0);
    } else if (type === 'radio') {
      const fld = form.createRadioGroup(name);
      for (const f of its) { const { page, opt } = place(f); fld.addOptionToPage(f.opt, page, opt); lastWidget(fld, f); }
      fld.acroField.getWidgets().forEach((w, i) => { if (!its[i]?.bg) w.getAppearanceCharacteristics()?.dict.delete(N('BG')); });   // no white disc over the page
      const on = its.find((i) => i.value);
      if (on) fld.select(on.opt);
      common(fld, f0);
    } else if (type === 'dropdown') {
      const fld = form.createDropdown(name), opts = [...new Set((f0.options || []).map((o) => o.trim()).filter(Boolean))];
      fld.addOptions(opts);
      if (f0.value && opts.includes(f0.value)) fld.select(f0.value);
      common(fld, f0);
      const ts = await textStyle(f0);
      for (const f of its) { const { page, opt } = place(f); fld.addToPage(page, { ...opt, font: ts.font }); lastWidget(fld, f); }
      fld.updateAppearances(ts.font);
      fld.acroField.setDefaultAppearance(ts.da);         // after: pdf-lib's drawing rewrites it (its own font name, Auto turned into a fixed size)
    } else if (type === 'signature') {
      for (const f of its) {
        const { page, opt } = place(f), font = await doc.embedFont(P.StandardFonts.Helvetica);
        const rot = opt.rotate.angle % 360, turned = rot === 90 || rot === 270, W = turned ? opt.height : opt.width, H = turned ? opt.width : opt.height;
        const fsz = Math.min(10, H * 0.35);
        const mtx = { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, opt.width, 0], 180: [-1, 0, 0, -1, opt.width, opt.height], 270: [0, -1, 1, 0, 0, opt.height] }[rot] || [1, 0, 0, 1, 0, 0];
        const ap = ctx.formXObject([
          ...(f.bg ? [P.setFillingRgbColor(...hexRgb(f.bg)), P.rectangle(0, 0, W, H), P.fill()] : []),
          ...(f.border ? [P.setStrokingRgbColor(...hexRgb(f.bc || FIELD_STYLE.bc)), P.setLineWidth(f.bw || 1), P.rectangle((f.bw || 1) / 2, (f.bw || 1) / 2, W - (f.bw || 1), H - (f.bw || 1)), P.stroke()] : []),
          P.beginText(), P.setFontAndSize('F1', fsz), P.setFillingGrayscaleColor(0.55), P.moveText(4, Math.max(2, H / 2 - fsz / 3)), P.showText(font.encodeText('Sign here')), P.endText(),
        ], { BBox: [0, 0, W, H], Matrix: mtx, Resources: { Font: { F1: font.ref } } });
        const sig = ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: P.PDFHexString.fromText(f.name), F: 4, P: page.ref,
                              Rect: [opt.x, opt.y, opt.x + opt.width, opt.y + opt.height], MK: { R: rot }, AP: { N: ctx.register(ap) } });
        const ref = ctx.register(sig);
        refOf.set(f.id, ref);
        page.node.addAnnot(ref);
        form.acroForm.addField(ref);
      }
    }
  }
  // the order fields are worked out in (the form's /CO): a field after the ones it uses
  const calcd = [...new Set(fields.filter((f) => f.calc).map((f) => f.name))], ours = new Set(fields.map((f) => f.name));
  const nameOf = new Map();
  for (const fl of form.getFields()) { try { nameOf.set(fl.ref.tag, fl.getName()); } catch (e) { /* ignore */ } }
  const oldCo = af.lookup(N('CO')) instanceof P.PDFArray ? af.lookup(N('CO')).asArray() : [];
  const others = oldCo.filter((r) => r instanceof P.PDFRef && nameOf.has(r.tag) && !ours.has(nameOf.get(r.tag)));   // fields we don't show (buttons…)
  const seed = [...oldCo.map((r) => nameOf.get(r?.tag)).filter((n) => calcd.includes(n)), ...calcd];
  const co = [...others, ...calcOrder([...new Set(seed)], (n) => calcDeps(fields.find((f) => f.name === n)?.calc)).map((n) => { try { return form.getField(n).ref; } catch (e) { return null; } }).filter(Boolean)];
  if (co.length) af.set(N('CO'), ctx.obj(co)); else af.delete(N('CO'));
  form.updateFieldAppearances();
  // tab order: on the pages with new fields, or on every page with fields when the order was changed
  const mode = tabMode(fields), again = tabSigOf(fields) !== FORM.tabSig;
  for (const i of again ? new Set(fields.map((f) => f.page)) : used) {
    const node = pages[i].node, annots = node.Annots();
    if (mode === 'S') continue;                                  // the document's tags decide: left as it was
    if (mode === 'M') node.delete(N('Tabs')); else node.set(N('Tabs'), N(mode));   // own order: readers follow the list below
    if (!annots) continue;
    // the fields listed on the page in that order too, for readers that go by the list
    const at = new Map();
    for (let k = 0; k < annots.size(); k++) { const r = annots.get(k); if (r instanceof P.PDFRef) at.set(r.tag, k); }
    const want = tabOrderOf(i, fields).map((f) => refOf.get(f.id)?.tag ?? f.wref).filter((t) => t && at.has(t));
    const refs = want.map((t) => annots.get(at.get(t))), slots = want.map((t) => at.get(t)).sort((a, b) => a - b);
    slots.forEach((k, j) => annots.set(k, refs[j]));
  }
  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}


/* ---------- tab order ---------- */
// The order the Tab key goes through the fields. PDF readers go page by page; on each page the order is Rows
// (left to right, then down), Columns (down, then across) or the file's own list of fields, which "My own order"
// sets by clicking the fields one after another. The setting rides on the field items, so Ctrl+Z covers it.
const TAB_MODES = { R: ['Rows', 'left to right, then down the page'], C: ['Columns', 'down the page, then across'],
                    M: ['My own order', 'click the fields in turn'], S: ["The document's tags", 'the order the file\'s hidden structure gives'] };
function tabMode(fields = S.items.filter(isField)) { return fields.find((f) => f.tabs)?.tabs || 'R'; }
function setTabMode(m) { for (const f of S.items) if (isField(f)) f.tabs = m; }
// rows (or columns): take the topmost field left, then every field whose middle is level with it, left to right
function bandOrder(fs, cols) {
  const lo = (f) => (cols ? f.x : f.y), sz = (f) => (cols ? f.w : f.h), along = (f) => (cols ? f.y : f.x);
  const left = fs.slice().sort((a, b) => lo(a) - lo(b) || along(a) - along(b)), out = [];
  while (left.length) {
    const a = left[0], band = left.filter((f) => f === a || (lo(f) + sz(f) / 2 >= lo(a) && lo(f) + sz(f) / 2 <= lo(a) + sz(a)));
    band.sort((p, q) => along(p) - along(q) || lo(p) - lo(q));
    out.push(...band);
    for (const f of band) left.splice(left.indexOf(f), 1);
  }
  return out;
}
function tabOrderOf(page, fields = S.items.filter(isField)) {
  const fs = fields.filter((f) => f.page === page), m = tabMode(fields);
  if (m === 'R' || m === 'C') return bandOrder(fs, m === 'C');
  return fs.sort((a, b) => (a.tab ?? 1e9) - (b.tab ?? 1e9) || a.id - b.id);     // new fields go last
}
function tabSigOf(fields) {
  const m = tabMode(fields);
  if (m === 'R' || m === 'C') return m;
  return m + JSON.stringify([...new Set(fields.map((f) => f.page))].sort((a, b) => a - b).map((p) => tabOrderOf(p, fields).map((f) => f.id)));
}
function freezeTabs() {                              // the order as it stands becomes "my own order"
  for (const p of new Set(S.items.filter(isField).map((f) => f.page))) tabOrderOf(p).forEach((f, i) => (f.tab = i));
  setTabMode('M');
}
function setTabView(on) {
  if (on) setMiss(false);
  if (on && FORM.pick) { FORM.pick = false; document.body.classList.remove('form-pick'); }
  FORM.tabView = on; FORM.tabNext = null;
  document.body.classList.toggle('form-tabs', on);
  $('#fb-tabs')?.classList.toggle('on', on);
  if (!FORM.on) return;
  if (on) { setTool('select'); setFieldType(FORM.type); $('#fb-select').classList.remove('on'); S.selected.clear(); }
  renderAllAnnots(); renderFormPanel(true);
}
function tabClick(it) {
  const p = it.page;
  if (FORM.tabNext?.page !== p) FORM.tabNext = { page: p, n: 0 };
  snapshot();
  if (tabMode() !== 'M') freezeTabs();
  const order = tabOrderOf(p).filter((f) => f !== it);
  order.splice(Math.min(FORM.tabNext.n, order.length), 0, it);
  order.forEach((f, i) => (f.tab = i));
  const n = ++FORM.tabNext.n;
  changed(); renderFormPanel(true);
  status(n >= order.length ? `All ${order.length} fields on page ${p + 1} are in order. Done writes it into the form.`
                           : `"${it.name}" is number ${n} on page ${p + 1}. Click the field that comes next.`, 6000);
}
function renderTabPanel(el) {
  const m = tabMode(), fields = S.items.filter(isField);
  const modes = Object.keys(TAB_MODES).filter((k) => k !== 'S' || m === 'S');
  el.innerHTML = `<h3>Tab order</h3>
    <p>The order the Tab key moves through the fields when someone fills in the form. Each page has its own order.</p>
    <div class="fp-tabs">${modes.map((k) => `<label class="fp-chk"><input type="radio" name="fp-tabs" value="${k}"${k === m ? ' checked' : ''}>
      <span><b>${TAB_MODES[k][0]}</b><small>${TAB_MODES[k][1]}</small></span></label>`).join('')}</div>
    <p class="fp-hint">${!fields.length ? 'No fields yet.' : m === 'M'
      ? 'Click the fields one at a time in the order you want. The first click on a page makes that field number 1, the next number 2, and so on. Fields you don\'t click keep their order after them.'
      : 'The numbers show the order. To choose your own, just start clicking the fields in turn.'}</p>
    ${FORM.tabNext ? `<div class="fp-acts"><button data-act="tab-again" title="The next click makes a field number 1 again">Start again from 1</button></div>` : ''}
    <div class="fp-acts"><button data-act="tab-close" title="Esc">Back to the fields</button></div>`;
}
$('#form-panel').addEventListener('change', (e) => {
  if (e.target.name !== 'fp-tabs' || !FORM.on) return;
  const v = e.target.value;
  if (v === tabMode()) return;
  snapshot();
  if (v === 'M') freezeTabs(); else setTabMode(v);
  FORM.tabNext = null;
  changed(); renderFormPanel(true);
});

/* ---------- the settings panel at the right ---------- */
function fieldOptions(sel, cur) { return sel.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join(''); }
function renderFormPanel(force = false) { formPanel(force); missBar(); }
function formPanel(force) {
  const el = $('#form-panel');
  if (!FORM.on) { el.innerHTML = ''; return; }
  if (FORM.tabView) {
    const key = `tabs:${tabMode()}:${FORM.tabNext?.n ?? '-'}:${S.items.filter(isField).length}`;
    if (force || key !== FORM.panelKey) { FORM.panelKey = key; renderTabPanel(el); }
    return;
  }
  const sel = S.items.filter((i) => isField(i) && S.selected.has(i.id));
  const key = sel.map((i) => i.id).join(',');
  if (!force && key === FORM.panelKey) return;
  if (!force && el.contains(document.activeElement)) return;
  FORM.panelKey = key;
  const all = S.items.filter(isField);
  if (!sel.length) {
    if (FORM.miss) { el.innerHTML = ''; return; }
    el.innerHTML = `<h3>Make form</h3>
      <button type="button" id="fp-auto" class="fp-auto" title="Adds a field at each empty box, write-on line, ____ and ☐ on every page. On a filled-in report, also over each value (table values, underlined values, Label: value), keeping it, so next time you only change what's new. You can check and change them afterwards">${eico('spark')}Find the fields for me</button>
      <p class="fp-hint fp-autohint">Adds a field at each empty box, write-on line, ____ and ☐ on every page, and over the values of a filled-in report (keeping them).</p>
      <button type="button" id="fp-miss" class="fp-miss" title="Click where a field should be: pdFU looks harder at that spot, sizes the field to it and names it">Missing one? Click it</button>
      <p class="fp-hint fp-autohint">Or place them yourself:</p>
      <p>1. Pick a kind of field in the bar above.<br>2. Click on the page where it goes, or drag a box.<br>3. Set it up here: click a field to see its settings.</p>
      <p class="fp-hint">Names come from the words next to each field. Fields with the same name share one answer (handy for a job number on every page).
      Radio buttons placed one after another form a group: only one of them can be chosen.</p>
      <p class="fp-hint">Del removes, Ctrl+D duplicates (for table rows), arrows nudge. <b>Done</b> writes the form, then you can try it out.</p>
      <p class="fp-count">${!all.length ? 'No fields yet' : `${all.length} field${all.length === 1 ? '' : 's'} on ${new Set(all.map((i) => i.page)).size} page${new Set(all.map((i) => i.page)).size === 1 ? '' : 's'}`}</p>`;
    return;
  }
  const f = sel[0], one = sel.length === 1, t = f.ftype, texty = ['text', 'multiline', 'date', 'dropdown'].includes(t);
  const sameT = sel.every((i) => i.ftype === t);
  const chk = (p, label, tip = '') => `<label class="fp-chk" title="${esc(tip)}"><input type="checkbox" data-p="${p}"${sel.every((i) => i[p]) ? ' checked' : ''}> ${label}</label>`;
  let h = `<h3>${one ? 'Field settings' : `${sel.length} fields selected`}</h3>`;
  if (one) {
    h += `<label>Kind<select data-p="ftype">${fieldOptions(FIELD_TYPES_UI.map(([v, l]) => [v, l]), t)}</select></label>`;
    h += `<label>${t === 'radio' ? 'Group name' : 'Name'}<input data-p="name" value="${esc(f.name)}" spellcheck="false"></label>`;
    h += `<div class="fp-hint">${t === 'radio' ? 'Buttons with the same group name: only one can be chosen.' : 'Fields with the same name share one answer.'}</div>`;
    if (t === 'radio') h += `<label>This button's value<input data-p="opt" value="${esc(f.opt || '')}" spellcheck="false"></label>`;
    if (t === 'dropdown') h += `<label>Choices (one per line)<textarea data-p="options" rows="5" spellcheck="false">${esc((f.options || []).join('\n'))}</textarea></label>`;
    if (t === 'text' || t === 'multiline' || t === 'date') h += `<label>Starting text<input data-p="value" value="${esc(f.value || '')}" placeholder="(empty)"></label>`;
    if (t === 'dropdown') h += `<label>Chosen to start with<select data-p="value">${fieldOptions([['', '(nothing)'], ...(f.options || []).filter(Boolean).map((o) => [o, o])], f.value || '')}</select></label>`;
    if (t === 'check') h += chk('value', 'Ticked to start with');
    if (t === 'radio') h += chk('value', 'Chosen to start with');
    if (t === 'date') h += `<label>Date format<select data-p="dateFmt">${fieldOptions(DATE_FORMATS.map((d) => [d, d]), f.dateFmt)}</select></label>`;
    if (t === 'text' || t === 'multiline') h += `<label>Most characters<input data-p="maxLen" type="number" min="0" max="9999" value="${f.maxLen || ''}" placeholder="no limit"></label>`;
    if (t === 'text') h += chk('comb', 'One letter per box', 'Spreads the letters evenly, one in each of Most characters boxes: for printed rows of little boxes');
    if (t === 'text') h += calcPanel(f);
  }
  if (sel.every((i) => ['text', 'multiline', 'date', 'dropdown'].includes(i.ftype))) {
    const std = fieldOptions(Object.entries(STD_FONTS).map(([k, v]) => [k, v[0].replace(/^\w+/, (n) => STD_LABEL[n] || n)]), f.font || 'Helv');   // named as seen here
    const own = fieldOptions(FORM.drFonts.map((d) => ['dr:' + d.key, d.label]), f.font);
    h += `<div class="fp-row"><label>Font<select data-p="font" title="Built-in fonts work in every PDF reader. Fonts from this form are the ones it already includes">${
      own ? `<optgroup label="Built in">${std}</optgroup><optgroup label="From this form">${own}</optgroup>` : std}</select></label>
          <label class="fp-col">Colour<input type="color" data-p="color" value="${esc(f.color || '#000000')}"></label></div>`;
    h += `<div class="fp-sample" title="How typed answers will look">Aa Bb Cc 0123</div>`;
  }
  if (sameT && texty) {
    if (t !== 'dropdown') h += chk('fit', 'Shrink long text to fit', 'Keeps the text size you set, but makes it smaller when the text is too long for the box, instead of cutting it off. (With Auto size, the text always fits.)');
    h += `<div class="fp-row"><label>Text size<select data-p="fontSize">${fieldOptions([[0, 'Auto'], ...[...new Set([7, 8, 9, 10, 11, 12, 14, 16, 18, ...sel.map((i) => i.fontSize || 0).filter((n) => n > 0)])].sort((a, b) => a - b).map((n) => [n, n + ' pt'])], f.fontSize || 0)}</select></label>`;
    h += t !== 'dropdown' ? `<label>Align<select data-p="align">${fieldOptions([[0, 'Left'], [1, 'Centre'], [2, 'Right']], f.align || 0)}</select></label></div>` : '</div>';
  }
  if (sel.some((i) => i.ftype !== 'signature')) {
    h += chk('required', 'Required', 'Adobe asks for it before the form can be sent');
    h += chk('readOnly', 'Locked (can\'t be changed)', 'Shows its starting value, but nobody can change it');
  }
  const bOn = sel.every((i) => i.border), fOn = sel.every((i) => i.bg);
  h += `<div class="fp-row fp-bf">
    <label class="fp-chk" title="An outline round the field. Leave it off when the page already has a line or box there"><input type="checkbox" data-p="border"${bOn ? ' checked' : ''}> Border</label>
    <span class="fp-gap"></span>
    <input type="color" data-p="bc" value="${esc(f.bc || FIELD_STYLE.bc)}" title="Border colour"${bOn ? '' : ' disabled'}>
    <select data-p="bw" title="Border thickness"${bOn ? '' : ' disabled'}>${fieldOptions([[1, 'Thin'], [2, 'Medium'], [3, 'Thick']], f.bw || 1)}</select></div>
    <div class="fp-row fp-bf">
    <label class="fp-chk" title="A coloured background behind the field"><input type="checkbox" data-p="bgOn"${fOn ? ' checked' : ''}> Fill</label>
    <span class="fp-gap"></span>
    <input type="color" data-p="bg" value="${esc(f.bg || '#ffffff')}" title="Fill colour"${fOn ? '' : ' disabled'}></div>`;
  h += `<p class="fp-hint">New fields copy the look of the nearest field already there.</p>`;
  h += `<div class="fp-acts"><button data-act="dup" title="Ctrl+D">Duplicate</button><button data-act="del" class="danger" title="Del">Delete</button></div>`;
  el.innerHTML = h;
  showSample();
}
function fieldNameExists(n) { return S.items.some((i) => isField(i) && i.name === n) || !!FORM.allNames?.has(n); }
function calcMsg(expr) {
  if (!expr?.trim()) return 'Use + - * / and brackets with field names and numbers, e.g. Qty1 * Price1. Click fields on the page to put their names in.';
  try {
    const names = [...new Set(calcNames(calcParse(expr)))], missing = names.filter((n) => !fieldNameExists(n));
    return missing.length ? `There is no field called ${missing.map((m) => `"${m}"`).join(', ')}.` : `✓ Uses ${names.length} field${names.length === 1 ? '' : 's'}.`;
  } catch (e) { return e.message; }
}
function calcPanel(f) {
  const n = f.num, c = f.calc;
  let h = `<div class="fp-sec">Numbers and sums</div>
    <div class="fp-row"><label>Format<select data-p="numOn" title="Number: only numbers can be typed, and they show with the decimals and currency you choose">${fieldOptions([['', 'Text'], ['1', 'Number']], n ? '1' : '')}</select></label>`;
  if (n) h += `<label>Decimals<select data-p="numDec">${fieldOptions([0, 1, 2, 3].map((d) => [d, String(d)]), n.dec)}</select></label>`;
  h += '</div>';
  if (n) {
    const curs = [['', 'None'], ['£', '£'], ['$', '$'], ['€', '€']];
    if (n.cur && !curs.some((x) => x[0] === n.cur)) curs.push([n.cur, n.cur]);
    h += `<div class="fp-row"><label>Currency<select data-p="numCur">${fieldOptions(curs, n.cur || '')}</select></label>
      <label class="fp-chk fp-sep" title="Commas between thousands"><input type="checkbox" data-p="numSep"${n.sep === 0 || n.sep === 2 ? ' checked' : ''}> 1,000s</label></div>
      <div class="fp-hint">Shows as ${esc(fmtNumber(1234.5, n))}</div>`;
  }
  h += `<label>Value<select data-p="calcOp" title="Typed in by whoever fills in the form, or worked out from other fields">${
    fieldOptions([['', 'Typed in'], ...Object.entries(CALC_OPS), ...(c?.op === 'JS' ? [['JS', 'Its own script']] : [])], c?.op || '')}</select></label>`;
  if (c && c.op !== 'F' && c.op !== 'JS') {
    h += `<div class="fp-calc">${c.fields.length ? c.fields.map((nm) => `<span class="fp-chip${fieldNameExists(nm) ? '' : ' bad'}" title="${fieldNameExists(nm) ? '' : 'There is no field called this'}">${esc(nm)}<button data-act="calc-rm" data-n="${esc(nm)}" title="Take it out">×</button></span>`).join('')
      : '<span class="fp-hint">No fields yet: pick them on the page.</span>'}</div>`;
  }
  if (c?.op === 'F') h += `<textarea data-p="calcExpr" rows="2" spellcheck="false" placeholder="Qty1 * Price1 + Qty2 * Price2">${esc(c.expr || '')}</textarea><div class="fp-hint fp-calcmsg">${esc(calcMsg(c.expr))}</div>`;
  if (c?.op === 'JS') h += '<div class="fp-hint">This field works out its value with a script of its own. It is kept as it is.</div>';
  if (c && c.op !== 'JS') h += `<div class="fp-acts"><button data-act="calc-pick" class="${FORM.pick ? 'on' : ''}" title="${FORM.pick ? 'Esc' : 'Then click fields on the page'}">${
    FORM.pick ? 'Done picking' : c.op === 'F' ? 'Click fields to put them in' : 'Pick the fields on the page'}</button></div>`;
  return h;
}
function setPick(on, name = null) {
  FORM.pick = on; FORM.pickFor = on ? name : null;
  document.body.classList.toggle('form-pick', on);
  renderAllAnnots(); renderFormPanel(true);
}
function calcPick(it) {
  const targets = S.items.filter((i) => isField(i) && i.name === FORM.pickFor && i.calc);
  if (!targets.length) { setPick(false); return; }
  if (it.name === FORM.pickFor) { status('A field can\'t use its own value. Click the fields it works from.', 4000); return; }
  snapshot();
  const c0 = targets[0].calc;
  let msg;
  if (c0.op === 'F') {
    const e = (c0.expr || '').trimEnd(), expr = e + (!e ? '' : /[+\-*/(]$/.test(e) ? ' ' : ' + ') + sfnName(it.name);
    targets.forEach((t) => (t.calc = { ...t.calc, expr }));
    msg = `Put ${it.name} in the formula. Change the + to * - or / in the box if you need to.`;
  } else {
    const has = c0.fields.includes(it.name), fields = has ? c0.fields.filter((n) => n !== it.name) : [...c0.fields, it.name];
    targets.forEach((t) => (t.calc = { ...t.calc, fields }));
    msg = has ? `Took ${it.name} out.` : `Added ${it.name} (${fields.length} field${fields.length === 1 ? '' : 's'}).`;
  }
  changed(); renderFormPanel(true);
  status(msg + ' Esc when you\'re done.', 6000);
}
function showSample() {
  const smp = $('#form-panel .fp-sample'), f = S.items.find((i) => isField(i) && S.selected.has(i.id));
  if (!smp || !f) return;
  const [fam, wt] = fieldFontCss(f.font);
  Object.assign(smp.style, { fontFamily: fam, fontWeight: wt, color: f.color || '#000', background: f.bg || '#fff',
                             borderColor: f.border ? f.bc || FIELD_STYLE.bc : '#c4cbd6', borderStyle: f.border ? 'solid' : 'dashed',
                             fontSize: (f.fontSize > 0 ? Math.min(f.fontSize * 1.33, 22) : 15) + 'px' });
}
function formPanelInput(e, commit) {
  const inp = e.target.closest('[data-p]');
  if (!inp || !FORM.on) return;
  const p = inp.dataset.p, sel = S.items.filter((i) => isField(i) && S.selected.has(i.id));
  if (!sel.length) return;
  FORM.before ??= JSON.stringify(S.items);
  let v = inp.type === 'checkbox' ? inp.checked : inp.value;
  if (p === 'align' || p === 'maxLen' || p === 'bw' || p === 'numDec') v = Math.max(0, parseInt(v, 10) || 0);
  if (p === 'fontSize') v = Math.max(0, parseFloat(v) || 0);   // (7.5 pt, from a filled-in report)
  if (p === 'name' && sel.length === 1) FORM.renameFrom ??= sel[0].name;
  if (p === 'options') v = inp.value.split('\n').map((s) => s.trim()).filter(Boolean);
  for (const it of sel) {
    if (p === 'ftype') {
      const was = it.ftype; it.ftype = v;
      if (v === 'check' || v === 'radio') { const s = Math.min(it.w, it.h, 14); it.w = it.h = s; it.value = false; if (v === 'radio' && !it.opt) it.opt = 'Choice 1'; }
      else if (was === 'check' || was === 'radio') { [it.w, it.h] = FIELD_DEFAULT[v]; it.value = ''; }
      if (v === 'dropdown' && !it.options) it.options = ['Choice 1', 'Choice 2', 'Choice 3'];
      if (v === 'date' && !it.dateFmt) it.dateFmt = defaultDateFmt();
      if (v === 'signature') it.border = false;
    } else if (p === 'numOn') it.num = v ? { ...NUM_DEFAULT, ...(it.num || {}) } : null;
    else if (p === 'numDec' || p === 'numCur') { if (it.num) it.num = { ...it.num, [p === 'numDec' ? 'dec' : 'cur']: v }; }
    else if (p === 'numSep') { if (it.num) it.num = { ...it.num, sep: v ? 0 : 1 }; }
    else if (p === 'calcOp') {
      const was = it.calc;
      if (!v) it.calc = null;
      else if (v === 'F') it.calc = { op: 'F', expr: was?.op === 'F' ? was.expr : (was?.fields || []).map(sfnName).join(' + ') };
      else if (v !== 'JS') it.calc = { op: v, fields: was?.fields || (was?.op === 'F' ? [...new Set(calcDeps(was))] : []) };
      if (v && !was) { it.readOnly = true; it.num ||= { ...NUM_DEFAULT }; }   // worked out: nobody types in it
    } else if (p === 'calcExpr') { if (it.calc) it.calc = { ...it.calc, expr: v.replace(/\s*\n\s*/g, ' ') }; }
    else if (p === 'value' && it.ftype === 'radio' && v) {
      for (const o of S.items) if (isField(o) && o.ftype === 'radio' && o.name === it.name) o.value = o === it;
    } else if (p === 'value' && it.ftype === 'dropdown') it.value = v;
    else if (p === 'bgOn') it.bg = v ? $('#form-panel [data-p=bg]')?.value || '#ffffff' : '';
    else if (p === 'bc' || p === 'bg' || p === 'color') it[p] = v;
    else it[p] = v;
    if (p === 'options' && it.value && !v.includes(it.value)) it.value = '';
  }
  S.dirty = true; updateTitle();
  if (p === 'calcExpr') { const m = $('#form-panel .fp-calcmsg'); if (m) m.textContent = calcMsg(v); }
  if (p === 'name' && commit && FORM.renameFrom != null) {        // formulas and sums that used the old name follow
    const from = FORM.renameFrom, to = sel[0].name.trim();
    FORM.renameFrom = null;
    if (to && from !== to && !S.items.some((i) => isField(i) && i.name === from)) {
      for (const o of S.items) if (isField(o) && o.calc) renameInCalc(o.calc, new Map([[from, to]]));
    }
  }
  new Set(sel.map((i) => i.page)).forEach(renderAnnots);
  if (p === 'calcOp' || p === 'numOn') { if (!sel[0].calc && FORM.pick) setPick(false); renderAllAnnots(); }
  if (commit || inp.tagName === 'SELECT' || inp.type === 'checkbox') {
    if (FORM.before !== JSON.stringify(S.items)) pushBefore(FORM.before);
    FORM.before = null;
    if (['ftype', 'options', 'border', 'bgOn', 'numOn', 'numDec', 'numCur', 'numSep', 'calcOp'].includes(p)) renderFormPanel(true);
  }
  showSample();
}
$('#form-panel').addEventListener('input', (e) => formPanelInput(e, false));
$('#form-panel').addEventListener('change', (e) => formPanelInput(e, true));
$('#form-panel').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.blur(); viewer.focus({ preventScroll: true }); }
});
$('#form-panel').addEventListener('click', (e) => {
  if (e.target.closest('#fp-auto')) { autoDetectFields(); return; }
  if (e.target.closest('#fp-miss')) { setMiss(true); return; }
  if (e.target.closest('#fp-missdone')) { setMiss(false); return; }
  if (e.target.closest('#fp-like')) { missAddLike(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'tab-close') { setTabView(false); return; }
  if (a.dataset.act === 'calc-pick') {
    const f = S.items.find((i) => isField(i) && S.selected.has(i.id));
    if (FORM.pick || !f) setPick(false);
    else { setPick(true, f.name); status(f.calc?.op === 'F' ? 'Click the fields to put in the formula, in order. Esc when you\'re done.' : 'Click the fields to add up (click again to take one out). Esc when you\'re done.', 7000); }
    return;
  }
  if (a.dataset.act === 'calc-rm') {
    snapshot();
    for (const i of S.items) if (isField(i) && S.selected.has(i.id) && i.calc?.fields) i.calc = { ...i.calc, fields: i.calc.fields.filter((n) => n !== a.dataset.n) };
    changed(); renderFormPanel(true); return;
  }
  if (a.dataset.act === 'tab-again') { FORM.tabNext = null; renderAllAnnots(); renderFormPanel(true); status('Click the field that should be number 1.', 5000); return; }
  if (a.dataset.act === 'del') deleteSelected();
  if (a.dataset.act === 'dup') duplicateFields();
  renderFormPanel(true);
});
function duplicateFields() {
  const sel = S.items.filter((i) => isField(i) && S.selected.has(i.id));
  if (!sel.length) return;
  snapshot();
  const b = sel.reduce((m, i) => Math.max(m, i.y + i.h), -Infinity) - sel.reduce((m, i) => Math.min(m, i.y), Infinity);
  // a whole radio group copied becomes a new group; a single button copied joins its group
  const fieldsOf = (n) => S.items.filter((i) => isField(i) && i.ftype === 'radio' && i.name === n);
  const newGroup = new Map();
  for (const i of sel) if (i.ftype === 'radio' && !newGroup.has(i.name) && fieldsOf(i.name).every((o) => S.selected.has(o.id))) newGroup.set(i.name, null);
  const copies = [];
  for (const i of sel) {                   // the copy goes just below (the next row of a table), with the next number in its name
    const c = JSON.parse(JSON.stringify(i));
    c.id = S.nextId++; delete c.src; delete c.wref; c.y += b + 6;
    if (c.ftype !== 'radio') c.name = uniqueName(c.name);
    else if (newGroup.has(i.name)) c.name = newGroup.get(i.name) ?? newGroup.set(i.name, uniqueName(i.name)).get(i.name);
    else { const taken = new Set(fieldsOf(c.name).map((o) => o.opt)); let n = 2; while (taken.has(`${i.opt} ${n}`)) n++; c.opt = `${i.opt} ${n}`; c.value = false; }
    S.items.push(c); copies.push(c);
  }
  // a copied row works from the copied row (Amount2 = Qty2 * Price2), and a total of the row above takes in the new one
  const map = new Map();
  sel.forEach((i, k) => { if (i.name !== copies[k].name && i.ftype !== 'radio') map.set(i.name, copies[k].name); });
  let grew = 0;
  if (map.size) {
    for (const c of copies) if (c.calc) renameInCalc(c.calc, map);
    const copied = new Set(sel.map((i) => i.name));
    for (const o of S.items) {
      if (!isField(o) || !o.calc?.fields || copied.has(o.name) || copies.includes(o)) continue;
      const add = o.calc.fields.filter((n) => map.has(n) && !o.calc.fields.includes(map.get(n))).map((n) => map.get(n));
      if (add.length) { o.calc = { ...o.calc, fields: [...o.calc.fields, ...add] }; grew++; }
    }
  }
  S.selected = new Set(copies.map((c) => c.id));
  changed(); renderFormPanel(true);
  if (grew) status(`Copied. ${grew === 1 ? 'The total' : grew + ' totals'} that added up the row above now add${grew === 1 ? 's' : ''} up the new row too.`, 6000);
}
function setFieldType(t) {
  FORM.type = t;
  document.querySelectorAll('#form-bar [data-ft]').forEach((b) => b.classList.toggle('on', b.dataset.ft === t && S.tool === 'field'));
  $('#fb-select').classList.toggle('on', S.tool !== 'field');
}
$('#form-bar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ft]');
  if (b) { if (FORM.pick) setPick(false); if (FORM.tabView) setTabView(false); if (b.dataset.ft !== FORM.type) FORM.lastRadio = null; setTool('field'); setFieldType(b.dataset.ft); status(`${FIELD_TYPES_UI.find((x) => x[0] === b.dataset.ft)[2]}: click on the page, or drag a box. Esc stops.`, 6000); return; }
  if (b || e.target.closest('#fb-select')) setMiss(false);
  if (e.target.closest('#fb-select')) { if (FORM.pick) setPick(false); if (FORM.tabView) setTabView(false); setTool('select'); setFieldType(FORM.type); }
  if (e.target.closest('#fb-tabs')) {
    setTabView(!FORM.tabView);
    if (FORM.tabView) status(S.items.some(isField) ? 'The numbers show the order Tab goes through the fields. Click the fields in turn to change it.' : 'No fields yet: add some first.', 7000);
  }
  if (e.target.closest('#fb-cancel')) cancelFormMode();
  if (e.target.closest('#fb-done')) applyFormMode();
});
$('#hint-help').onclick = () => $('#b-help').click();
$('#b-form').onclick = () => (FORM.on ? applyFormMode() : enterFormMode());
// keys while preparing a form (true = handled)
function formKey(e, typing) {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && (k === 's' || k === 'p')) { e.preventDefault(); const shift = e.shiftKey; applyFormMode().then((ok) => ok && (k === 'p' ? printDoc() : shift ? saveAs() : save())); return true; }
  if (mod && k === 'o') { e.preventDefault(); toast('Finish the form first', 'Done or Cancel at the top right'); return true; }
  if (typing) return false;
  if (mod && k === 'd') { e.preventDefault(); duplicateFields(); return true; }
  if (mod && k === 'a') { e.preventDefault(); setTool('select'); setFieldType(FORM.type); S.selected = new Set(S.items.filter(isField).map((i) => i.id)); renderAllAnnots(); renderFormPanel(true); return true; }
  if (mod) return false;
  if (e.key === 'Escape' && FORM.pick) { e.preventDefault(); setPick(false); return true; }
  if (e.key === 'Escape' && FORM.miss) { e.preventDefault(); setMiss(false); return true; }
  if (e.key === 'Escape' && FORM.tabView) { e.preventDefault(); setTabView(false); return true; }
  if (e.key === 'Escape') { e.preventDefault(); if (S.tool === 'field') { setTool('select'); setFieldType(FORM.type); } else { S.selected.clear(); renderAllAnnots(); renderFormPanel(true); } return true; }
  if (e.key === 'Delete' || e.key === 'Backspace' || e.key.startsWith('Arrow') || e.key === 'PageUp' || e.key === 'PageDown' || e.key === '?') return false;
  if (e.key.length === 1) { e.preventDefault(); return true; }        // no markup tool letters while preparing a form
  return false;
}

/* ============================== Comments (sticky notes) ============================== */
// Real PDF comments (/Text annotations, "sticky notes"), so Adobe, Bluebeam and Edge list them; comments made there
// come in as notes that can be opened, edited, moved and deleted. On opening they are taken off the pages and
// shown as notes (it.kind 'note'); on saving they are written back. The author of someone else's note is kept.
const NOTE_SIZE = 20, AUTHOR_KEY = 'quickpdf.author.v1', AUTHOR_ASKED_KEY = 'quickpdf.authorAsked.v1', PRINT_NOTES_KEY = 'quickpdf.printNotes.v1';
const SIDE_KEY = 'quickpdf.sideTab.v1';
const noteAuthor = () => loadJson(AUTHOR_KEY, '') || '';
const noteCount = () => S.items.filter((it) => it.kind === 'note').length + (S.others || []).length;
const newNM = () => 'qp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
const apply6 = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const rgbHex = (c) => '#' + [...c].slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
function pdfDateStr(iso) {                  // D:YYYYMMDDHHmmSS+hh'mm' in this computer's time zone
  const d = iso && !isNaN(new Date(iso)) ? new Date(iso) : new Date(), p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}` +
         (off ? `${off > 0 ? '+' : '-'}${p(Math.floor(a / 60))}'${p(a % 60)}'` : 'Z');
}
function parsePdfDate(s) {
  const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/.exec(s || '');
  if (!m) return null;
  const [, Y, Mo = '01', D = '01', h = '00', mi = '00', se = '00', tz, th = '00', tm = '00'] = m;
  let t;
  if (!tz) t = new Date(+Y, +Mo - 1, +D, +h, +mi, +se).getTime();              // no time zone: this computer's
  else { t = Date.UTC(+Y, +Mo - 1, +D, +h, +mi, +se); if (tz === '+' || tz === '-') t -= (tz === '+' ? 1 : -1) * (+th * 60 + +tm) * 60000; }
  return isNaN(t) ? null : new Date(t).toISOString();
}
const noteWhen = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''; };
// the note symbol, in a NOTE_SIZE square: a speech balloon with lines of "writing"
const NOTE_BALLOON = [[2, 2], [18, 2], [18, 14], [9.5, 14], [5, 18.5], [5.5, 14], [2, 14]];
const NOTE_LINES = [[5, 5.6, 15], [5, 8.4, 15], [5, 11.2, 12]];
function noteSvg(it) {
  const k = it.w / NOTE_SIZE, X = (v) => it.x + v * k, Y = (v) => it.y + v * k;
  return `<g class="note"><path d="M${NOTE_BALLOON.map(([a, b]) => `${X(a)} ${Y(b)}`).join('L')}Z" fill="${esc(it.color || '#ffd200')}" stroke="#3d3300" stroke-width="${1.1 * k}" stroke-linejoin="round"/>` +
    `<path d="${NOTE_LINES.map(([a, b, c]) => `M${X(a)} ${Y(b)}H${X(c)}`).join('')}" stroke="#3d3300" stroke-width="${0.9 * k}" stroke-linecap="round"/>` +
    (it.replies?.length ? `<circle cx="${X(18)}" cy="${Y(2.5)}" r="${4 * k}" fill="#1e88e5" stroke="#fff" stroke-width="${0.8 * k}"/><text x="${X(18)}" y="${Y(4.3)}" font-size="${5.2 * k}" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${it.replies.length}</text>` : '') + '</g>';
}
// the same symbol as the annotation's appearance, so every viewer (and printing) draws it alike
function noteAppearance(doc, color, w, h) {
  const P = PDFLib, [r, g, b] = hexRgb(color || '#ffd200'), kx = w / NOTE_SIZE, ky = h / NOTE_SIZE, X = (v) => v * kx, Y = (v) => h - v * ky;
  const ops = [P.pushGraphicsState(), P.setFillingRgbColor(r, g, b), P.setStrokingRgbColor(0.24, 0.2, 0), P.setLineWidth(1.1 * kx),
    P.setLineJoin(P.LineJoinStyle.Round), P.setLineCap(P.LineCapStyle.Round), P.moveTo(X(2), Y(2))];
  for (const [a, c] of NOTE_BALLOON.slice(1)) ops.push(P.lineTo(X(a), Y(c)));
  ops.push(P.closePath(), P.fillAndStroke(), P.setLineWidth(0.9 * kx));
  for (const [a, c, e] of NOTE_LINES) ops.push(P.moveTo(X(a), Y(c)), P.lineTo(X(e), Y(c)));
  ops.push(P.stroke(), P.popGraphicsState());
  return doc.context.register(doc.context.formXObject(ops, { BBox: [0, 0, w, h] }));
}
const refId = (ref) => (ref.generationNumber ? `${ref.objectNumber}R${ref.generationNumber}` : `${ref.objectNumber}R`);
// Read the comments of a document. Sticky notes (and their replies) become notes and are taken out of the file
// bytes; other people's markups that carry a comment (a highlight with a note…) are listed, read-only.
async function importComments(pdf, bytes) {
  const notes = [], others = [], byId = new Map(), replies = [];
  for (let i = 0; i < pdf.numPages; i++) {
    const page = await pdf.getPage(i + 1);
    let annots = [];
    try { annots = await page.getAnnotations(); } catch (e) { /* ignore */ }
    const vt = page.getViewport({ scale: 1 }).transform;
    for (const a of annots) {
      const text = a.contentsObj?.str || '', author = a.titleObj?.str || '';
      const made = parsePdfDate(a.creationDate), when = parsePdfDate(a.modificationDate) || made;
      if (a.subtype === 'Text' && a.id) {
        if (a.inReplyTo) { replies.push({ id: a.id, to: a.inReplyTo, author, text, date: when, state: a.state || undefined, stateModel: a.stateModel || undefined }); continue; }
        const [x, y] = apply6(vt, a.rect[0], a.rect[3]);        // the icon's pinned corner (see addNoteAnnots)
        const it = { id: 0, page: i, kind: 'note', x, y, w: NOTE_SIZE, h: NOTE_SIZE,
                     color: a.color ? rgbHex(a.color) : '#ffd200', text, author, created: made || when, modified: when };
        if (a.name && a.name !== 'NoIcon') it.icon = a.name;
        if (Number.isInteger(a.annotationFlags)) it.flags = a.annotationFlags;
        byId.set(a.id, it); notes.push(it); it._ref = a.id;
      } else if (text.trim() && !['Popup', 'Link', 'Widget'].includes(a.subtype)) {
        const [x1, y1] = apply6(vt, a.rect[0], a.rect[3]);
        others.push({ page: i, x: x1, y: y1, kind: a.subtype, text, author, date: when });
      }
    }
    page.cleanup();
  }
  if (!notes.length && !replies.length) return { notes, others };
  // replies (and replies to replies) go with the note they answer; any other reply stays in the file as it is
  const replyOf = new Map(replies.map((r) => [r.id, r])), strip = new Set(byId.keys());
  for (const r of replies) {
    let to = r.to, guard = 0;
    while (replyOf.has(to) && guard++ < 50) to = replyOf.get(to).to;
    const parent = byId.get(to);
    if (!parent) continue;
    (parent.replies ||= []).push({ author: r.author, text: r.text, date: r.date, ...(r.state ? { state: r.state, stateModel: r.stateModel } : {}) });
    strip.add(r.id);
  }
  for (const n of notes) n.replies?.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // take them out of the file (with their pop-up windows), keeping each note's name so other programs recognise it
  const P = PDFLib, doc = await P.PDFDocument.load(bytes, { updateMetadata: false });
  for (const page of doc.getPages()) {
    const arr = page.node.lookup(P.PDFName.of('Annots'));
    if (!(arr instanceof P.PDFArray)) continue;
    const keep = [];
    for (let k = 0; k < arr.size(); k++) {
      const ref = arr.get(k), dict = doc.context.lookup(ref);
      let drop = ref instanceof P.PDFRef && strip.has(refId(ref));
      if (dict instanceof P.PDFDict) {
        if (drop) {
          const nm = dict.lookup(P.PDFName.of('NM')), n = ref instanceof P.PDFRef && byId.get(refId(ref));
          if (n && nm && nm.decodeText) n.nm = nm.decodeText();
        } else if (dict.get(P.PDFName.of('Subtype'))?.toString() === '/Popup') {
          const par = dict.get(P.PDFName.of('Parent'));
          drop = par instanceof P.PDFRef && strip.has(refId(par));
        }
      }
      if (drop) { if (ref instanceof P.PDFRef) doc.context.delete(ref); } else keep.push(ref);
    }
    page.node.set(P.PDFName.of('Annots'), doc.context.obj(keep));
  }
  for (const n of notes) delete n._ref;
  pruneUnreferenced(doc);
  return { notes, others, bytes: await doc.save({ useObjectStreams: false }) };
}
// write the notes into the saved file as PDF comments (with replies as replies)
function addNoteAnnots(doc, pages, S = APP) {
  const P = PDFLib, seen = new Set(), txt = (t) => P.PDFHexString.fromText(t || '');
  for (const it of S.items) {
    if (it.kind !== 'note' || !pages[it.page] || !S.pages[it.page]) continue;
    // Viewers keep a comment icon upright and pin it by the top-left corner of its box in the file's own
    // (unturned) coordinates, so that corner goes where the icon's top-left is shown, even on a turned page.
    const page = pages[it.page], [px, py] = apply6(invert(S.pages[it.page].transform), it.x, it.y);
    const rect = [px, py - it.h, px + it.w, py];
    let nm = it.nm || (it.was ? newNM().replace('qp-', 'c-') : newNM());
    if (seen.has(nm)) nm = newNM();
    seen.add(nm);
    const ref = doc.context.register(doc.context.obj({
      Type: 'Annot', Subtype: 'Text', Rect: rect, Contents: txt(it.text), T: txt(it.author), NM: txt(nm),
      ...(it.modified ? { M: P.PDFString.of(pdfDateStr(it.modified)) } : {}),          // a comment without dates stays without
      ...(it.created || it.modified ? { CreationDate: P.PDFString.of(pdfDateStr(it.created || it.modified)) } : {}),
      Name: it.icon || 'Comment', C: hexRgb(it.color || '#ffd200'), F: it.flags ?? 28, Open: false, P: page.ref,
      AP: { N: noteAppearance(doc, it.color, rect[2] - rect[0], rect[3] - rect[1]) },
    }));
    const pop = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [rect[2], rect[3] - 110, rect[2] + 200, rect[3]], Parent: ref, Open: false, F: 28 }));
    doc.context.lookup(ref).set(P.PDFName.of('Popup'), pop);
    page.node.addAnnot(ref); page.node.addAnnot(pop);
    for (const r of it.replies || []) {
      const rd = { Type: 'Annot', Subtype: 'Text', Rect: rect, Contents: txt(r.text), T: txt(r.author), NM: txt(newNM()), IRT: ref,
                   ...(r.date ? { M: P.PDFString.of(pdfDateStr(r.date)) } : {}), Name: 'Comment', F: 28, Open: false, P: page.ref };
      if (r.state) Object.assign(rd, { State: txt(r.state), StateModel: txt(r.stateModel || 'Review') });
      page.node.addAnnot(doc.context.register(doc.context.obj(rd)));
    }
  }
}

// ---- placing and the note window ----
let NOTE = null;                // { it, isNew, before }
async function placeNote(pg, x, y) {
  let author = noteAuthor();
  if (!author && !loadJson(AUTHOR_ASKED_KEY, false)) {
    author = ((await askText('Your name for comments\n\nIt is shown as the author of the comments you add. You can change it in ⚙ Settings.', '', 'Save')) || '').trim();
    saveJson(AUTHOR_KEY, author); saveJson(AUTHOR_ASKED_KEY, true);
  }
  const before = JSON.stringify(S.items), now = new Date().toISOString();
  const it = { id: S.nextId++, page: pg.index, kind: 'note', x: clamp(x - 4, 0, pg.w - NOTE_SIZE), y: clamp(y - NOTE_SIZE + 4, 0, pg.h - NOTE_SIZE),
               w: NOTE_SIZE, h: NOTE_SIZE, color: S.colors.note || '#ffd200', text: '', author, created: now, modified: now, nm: newNM() };
  S.items.push(it);
  S.selected = new Set([it.id]);
  renderAllAnnots();
  openNote(it, true, before);
}
function openNote(it, isNew = false, before = null) {
  if (NOTE) closeNote();
  if (!S.items.includes(it)) return;
  NOTE = { it, isNew, before: before || JSON.stringify(S.items) };
  const pop = $('#note-pop');
  $('#np-who').textContent = it.author || 'No name';
  $('#np-when').textContent = noteWhen(it.modified || it.created);
  $('#np-when').title = it.created && it.created !== it.modified ? `Made ${noteWhen(it.created)}, last changed ${noteWhen(it.modified)}` : '';
  $('#np-replies').innerHTML = (it.replies || []).map((r) => `<div class="np-reply"><div class="np-rh"><b>${esc(r.author || 'No name')}</b> <span>${esc(noteWhen(r.date))}</span></div>` +
    `<div>${r.state ? `<i>Set status: ${esc(r.state)}</i>` : esc(r.text).replace(/\n/g, '<br>')}</div></div>`).join('');
  $('#np-replies').style.display = it.replies?.length ? '' : 'none';
  $('#np-text').value = it.text || '';
  pop.classList.add('open');
  placeNotePop();
  const ta = $('#np-text');
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); ta.scrollTop = 0;      // a long comment is read from its start
  S.selected = new Set([it.id]);
  renderAllAnnots();
}
function placeNotePop() {
  if (!NOTE) return;
  const it = NOTE.it, pg = S.pages[it.page], pop = $('#note-pop');
  if (!pg) return;
  const r = pg.el.getBoundingClientRect(), sc = r.width / pg.w, pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left = r.left + (it.x + it.w) * sc + 10, top = r.top + it.y * sc - 6;
  if (left + pw > window.innerWidth - 8) left = r.left + it.x * sc - pw - 10;          // no room on the right: open to the left
  pop.style.left = clamp(left, 8, window.innerWidth - pw - 8) + 'px';
  pop.style.top = clamp(top, 8, window.innerHeight - ph - 8) + 'px';
}
// put what's typed into the note (saving while the window is open)
function commitNoteText() {
  if (!NOTE) return;
  const it = NOTE.it, t = $('#np-text').value;
  if (t === (it.text || '') || !t.trim()) return;
  if (!NOTE.isNew) pushBefore(NOTE.before);
  else { pushBefore(NOTE.before); NOTE.isNew = false; }
  it.text = t; it.modified = new Date().toISOString();
  NOTE.before = JSON.stringify(S.items);
  S.dirty = true; updateTitle();
}
function closeNote(discard = false) {
  if (!NOTE) return;
  const { it, isNew } = NOTE;
  $('#note-pop').classList.remove('open');
  if (discard) { NOTE = null; return; }
  const t = $('#np-text').value;
  if (isNew && !t.trim()) {                        // a new note left empty: it goes
    NOTE = null;
    S.items = S.items.filter((i) => i !== it); S.selected.delete(it.id);
    renderAllAnnots(); scheduleDraft(); return;
  }
  commitNoteText();
  NOTE = null;
  changed();
}
function deleteNote() {
  if (!NOTE) return;
  const { it, isNew, before } = NOTE;
  NOTE = null;
  $('#note-pop').classList.remove('open');
  if (!isNew) pushBefore(before);
  S.items = S.items.filter((i) => i !== it); S.selected.delete(it.id);
  if (isNew) { renderAllAnnots(); scheduleDraft(); } else { changed(); status('Comment deleted. Ctrl+Z brings it back.', 4000); }
}
$('#np-text').addEventListener('input', () => scheduleDraft());
$('#np-text').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); e.stopPropagation(); closeNote(); viewer.focus({ preventScroll: true }); }
});
$('#np-close').onclick = () => closeNote();
$('#np-del').onclick = deleteNote;
// a click anywhere else closes the note (with the Comment tool, that click doesn't also add a new one)
document.addEventListener('pointerdown', (e) => {
  if (!NOTE || $('#note-pop').contains(e.target)) return;
  closeNote();
  if (S.tool === 'note' && viewer.contains(e.target)) { e.stopPropagation(); e.preventDefault(); }
}, true);
viewer.addEventListener('scroll', () => placeNotePop(), { passive: true });
window.addEventListener('resize', () => placeNotePop());

// ---- the Comments panel (beside the page previews) ----
function sideTab() { return document.body.classList.contains('side-notes') ? 'notes' : document.body.classList.contains('side-bm') ? 'bm' : document.body.classList.contains('side-edits') ? 'edits' : 'pages'; }
function setSideTab(t) {
  document.body.classList.toggle('side-notes', t === 'notes');
  document.body.classList.toggle('side-bm', t === 'bm');
  const was = document.body.classList.contains('side-edits');
  document.body.classList.toggle('side-edits', t === 'edits');
  document.querySelectorAll('#side-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.side === t));
  if (t !== 'edits') saveJson(SIDE_KEY, t);        // (the edits list is for a look: a file opens without it)
  if (was !== (t === 'edits')) renderAllAnnots();
  if (t === 'edits') renderEdits(); else if (t === 'notes') renderNotesList(); else if (t === 'bm') { bmCur = null; renderBookmarks(); bmMarkCurrent(); } else { navCur = -1; updatePageLabel(); pumpThumbs(); }
  scheduleRender(30);
  placeNotePop();
}
const OTHER_NAMES = { Highlight: 'Highlight', Underline: 'Underline', StrikeOut: 'Strikethrough', Squiggly: 'Squiggly underline', FreeText: 'Text box',
  Square: 'Box', Circle: 'Circle', Line: 'Line', Polygon: 'Shape', PolyLine: 'Lines', Ink: 'Pen', Stamp: 'Stamp', Caret: 'Insert mark', FileAttachment: 'Attachment', Sound: 'Sound' };
function renderNotesList() {
  const n = noteCount();
  $('#notes-count').textContent = n ? n : '';
  if (sideTab() !== 'notes' || !S.pdf) return;
  const notes = S.items.filter((it) => it.kind === 'note'), others = S.others || [];
  const all = [...notes.map((it) => ({ it, page: it.page, y: it.y, x: it.x })), ...others.map((o, i) => ({ o, i, page: o.page, y: o.y, x: o.x }))]
    .sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  let html = '', last = -1;
  for (const e of all) {
    if (e.page !== last) { html += `<div class="nl-page">Page ${e.page + 1}</div>`; last = e.page; }
    if (e.it) {
      const it = e.it, sel = S.selected.has(it.id) ? ' on' : '';
      html += `<button class="nl-item${sel}" data-id="${it.id}"><span class="nl-dot" style="background:${esc(it.color || '#ffd200')}"></span>` +
        `<span class="nl-head"><b>${esc(it.author || 'No name')}</b><span>${esc(noteWhen(it.modified || it.created))}</span></span>` +
        `<span class="nl-text">${esc(it.text || '(empty)')}</span>${it.replies?.length ? `<span class="nl-rep">${it.replies.length} repl${it.replies.length === 1 ? 'y' : 'ies'}</span>` : ''}</button>`;
    } else {
      const o = e.o;
      html += `<button class="nl-item nl-other" data-other="${e.i}" title="A comment on a markup made in another program: shown here to read, not changed by pdFU">` +
        `<span class="nl-dot nl-odot"></span><span class="nl-head"><b>${esc(o.author || 'No name')}</b><span>${esc([OTHER_NAMES[o.kind] || o.kind, noteWhen(o.date)].filter(Boolean).join(' · '))}</span></span>` +
        `<span class="nl-text">${esc(o.text)}</span></button>`;
    }
  }
  $('#notes-list').innerHTML = html || `<div class="nl-empty">No comments yet.<br><br>Press <b>O</b> (or Comment in the toolbar) and click the page to add one.</div>`;
}
function scrollToSpot(pi, x, y) {
  const pg = S.pages[pi];
  if (!pg) return;
  const r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), sc = r.width / pg.w;
  viewer.scrollTop += r.top + y * sc - v.top - v.height / 3;
  const dx = r.left + x * sc - v.left;
  if (dx < 40 || dx > v.width - 300) viewer.scrollLeft += dx - v.width / 3;
}
$('#notes-list').addEventListener('click', (e) => {
  const b = e.target.closest('.nl-item');
  if (!b) return;
  if (b.dataset.id) {
    const it = S.items.find((i) => i.id === +b.dataset.id);
    if (!it) return;
    if (S.tool !== 'select' && S.tool !== 'note') setTool('select');
    scrollToSpot(it.page, it.x, it.y);
    requestAnimationFrame(() => openNote(it));
  } else {
    const o = (S.others || [])[+b.dataset.other];
    if (o) scrollToSpot(o.page, o.x, o.y);
  }
});
$('#side-tabs').onclick = (e) => { const b = e.target.closest('[data-side]'); if (b) setSideTab(b.dataset.side); };

/* ============================== Edits: everything added to the PDF, in a list, and marked on the pages ============================== */
const EDIT_MARK_KEY = 'quickpdf.editMarks.v1';
// mark: which are marked, all, sel (the selected ones) or off
const EDITS = { mark: ((v) => (v === false ? 'off' : ['sel', 'off'].includes(v) ? v : 'all'))(loadJson(EDIT_MARK_KEY, 'all')), html: '', back: null, sel: '' };
// (a comment that came with the file is not an edit until something about it is changed)
const noteSig = (it) => JSON.stringify([it.text, Math.round(it.x), Math.round(it.y), it.color, it.icon, it.replies?.length || 0]);
const isEdit = (it) => !isField(it) && !(it.was && it.was === noteSig(it));
const editsOpen = () => sideTab() === 'edits' && thumbsShown() && !FORM.on;
const editMarked = (it) => EDITS.mark !== 'off' && isEdit(it) && (EDITS.mark === 'all' || S.selected.has(it.id)) && editsOpen();
function editMark(it, z) {
  const b = outerBox(it), p = 4 / z;
  return `<rect class="edit-mark" x="${b.x - p}" y="${b.y - p}" width="${b.w + 2 * p}" height="${b.h + 2 * p}" rx="${3 / z}" fill="#ff8a00" fill-opacity=".16" stroke="#f57c00" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
}
const EDIT_NAMES = { text: 'Text', highlight: 'Highlight', whiteout: 'Whiteout', redact: 'Redaction', pen: 'Pen', rrect: 'Box', signature: 'Signature', stamp: 'Stamp', note: 'Comment', image: 'Picture' };
function editName(it) {
  if (it.kind === 'text' && it.cover) return isBack(it) ? 'Original text' : it.text.trim() ? 'Edited text' : 'Removed text';
  return EDIT_NAMES[it.kind] || SHAPES.find((s) => s?.[0] === it.kind)?.[1] || 'Markup';
}
const editWords = (it) => (it.kind === 'marker' ? `No. ${it.n}` : it.kind === 'stamp' ? it.main || '' : it.text || '') || '';
function renderEdits() {
  const list = S.pdf ? S.items.filter(isEdit) : [], n = list.length + (S.hf ? 1 : 0) + (S.wm ? 1 : 0), b = $('#b-edits');
  b.hidden = !n && !editsOpen(); b.classList.toggle('on', editsOpen());
  b.querySelector('.n').textContent = n; b.querySelector('.w').textContent = n === 1 ? ' edit' : ' edits';
  if (sideTab() !== 'edits') { EDITS.html = ''; return; }
  $(`#ed-bar [value=${EDITS.mark}]`).checked = true;
  const sorted = list.map((it) => [it, outerBox(it)]).sort((p, q) => p[0].page - q[0].page || p[1].y - q[1].y || p[1].x - q[1].x);
  let html = '', last = -1, i = 0;
  if (S.hf || S.wm) html += '<div class="nl-page">Every page</div>' + (S.hf ? '<button class="nl-item ed-item" data-doc="hf"><span class="ed-pic">☰</span><b>Header &amp; footer</b></button>' : '') + (S.wm ? '<button class="nl-item ed-item" data-doc="wm"><span class="ed-pic">W</span><b>Watermark</b></button>' : '');
  for (const [it, b] of sorted) {
    if (it.page !== last) { html += `<div class="nl-page">Page ${it.page + 1}</div>`; last = it.page; }
    const p = Math.max(1.5, (it.width || 0)), pw = it.kind === 'text' ? Math.min(b.w, (it.size || 12) * 4) : b.w, ph = it.kind === 'text' ? Math.min(b.h, (it.size || 12) * 2.6) : b.h, words = editWords(it), was = it.cover && it.orig && it.orig.trim() !== it.text.trim() ? it.orig : '';
    html += `<button class="nl-item ed-item" data-id="${it.id}"><span class="ed-pic${it.kind === 'whiteout' || it.color === '#ffffff' ? ' g' : ''}">${i++ < 400 ? `<svg viewBox="${b.x - p} ${b.y - p} ${pw + 2 * p} ${ph + 2 * p}" aria-hidden="true">${itemSvg(it, 1)}</svg>` : ''}</span>` +
      `<span class="ed-t"><b>${editName(it)}</b>${words.trim() ? `<span class="ed-w">${esc(words.slice(0, 160))}</span>` : ''}${was ? `<span class="ed-was">was: ${esc(was.slice(0, 160))}</span>` : ''}</span></button>`;
  }
  html ||= '<div class="nl-empty">Nothing added yet.<br><br>Text, highlights, signatures, stamps and edits you make show here, page by page.</div>';
  if (html !== EDITS.html) { EDITS.html = html; $('#ed-list').innerHTML = html; }
  let on = null;
  for (const r of $('#ed-list').querySelectorAll('[data-id]')) { const s = S.selected.has(+r.dataset.id); r.classList.toggle('on', s); if (s) on ||= r; }
  const key = [...S.selected].join();
  if (key !== EDITS.sel) { EDITS.sel = key; on?.scrollIntoView({ block: 'nearest' }); }
}
$('#ed-list').addEventListener('click', (e) => {
  const r = e.target.closest('.ed-item');
  if (!r) return;
  if (r.dataset.doc) { r.dataset.doc === 'hf' ? openHeaderFooter() : openWatermark(); return; }
  const it = S.items.find((i) => i.id === +r.dataset.id);
  if (!it) return;
  if (S.editor) commitEditor();
  if (!S.items.includes(it)) return;
  if (S.tool !== 'select') setTool('select');
  if (e.ctrlKey || e.metaKey || e.shiftKey) { S.selected.has(it.id) ? S.selected.delete(it.id) : S.selected.add(it.id); }
  else S.selected = new Set([it.id]);
  const b = outerBox(it), a = S.pages[it.page].el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), z = S.zoom;
  const seen = a.top + b.y * z > v.top + 10 && a.top + Math.min(b.y + b.h, b.y + v.height / z / 2) * z < v.bottom - 10 && a.left + b.x * z > v.left && a.left + b.x * z < v.right - 40;
  if (!seen) scrollToSpot(it.page, b.x, b.y);
  DOTS.over = null;
  renderAllAnnots();
  if (e.detail) viewer.focus({ preventScroll: true });          // (a mouse click: Del and the arrow keys now work on it)
});
$('#ed-list').addEventListener('dblclick', (e) => { const it = S.items.find((i) => i.id === +e.target.closest('[data-id]')?.dataset.id); if (it) editItem(it); });
$('#ed-bar').onchange = (e) => { EDITS.mark = e.target.value; saveJson(EDIT_MARK_KEY, EDITS.mark); renderAllAnnots(); };
// the button in the bottom bar: the list and the marks on; again: back to how it was
$('#b-edits').onclick = () => {
  if (S.editor) commitEditor();
  if (editsOpen()) { const b = EDITS.back || { t: 'pages', on: thumbsWanted() }; EDITS.back = null; setSideTab(b.t); setThumbsShown(b.on); return; }
  EDITS.back = { t: sideTab() === 'edits' ? 'pages' : sideTab(), on: thumbsShown() };
  setThumbsShown(true); setSideTab('edits');
};

/* ============================== Bookmarks (the PDF's outline) ============================== */
// S.bm: [{ id, title, page, x, y, open, bold, italic, url, kids }], page 0-based, x/y in PDF units (y: the top
// of what shows; null: the page's top). Read when a file opens; written back only once changed (S.bmTouched).
let bmUid = 0, bmSel = null, bmCur = null, bmDrag = null;
function* bmWalk(list = S.bm, depth = 0, parent = null) {
  for (const b of list) { yield [b, depth, parent, list]; yield* bmWalk(b.kids, depth + 1, b); }
}
function bmFind(id) {
  for (const [b, depth, parent, list] of bmWalk()) if (b.id === id) return { b, depth, parent, list, i: list.indexOf(b) };
  return null;
}
const bmCount = () => { let n = 0; for (const _ of bmWalk()) n++; return n; };
async function readOutline(pdf) {
  let raw = null;
  try { raw = await pdf.getOutline(); } catch (e) { return []; }
  if (!raw?.length) return [];
  const refIdx = new Map(), named = new Map(), jobs = [];
  let n = 0;
  const pageOf = (ref) => {
    if (Number.isInteger(ref)) return Promise.resolve(ref);
    if (!ref || typeof ref !== 'object') return Promise.resolve(null);
    const k = `${ref.num}R${ref.gen}`;
    if (!refIdx.has(k)) refIdx.set(k, pdf.getPageIndex(ref).catch(() => null));
    return refIdx.get(k);
  };
  const destOf = async (dest) => {
    if (typeof dest === 'string') { if (!named.has(dest)) named.set(dest, pdf.getDestination(dest).catch(() => null)); dest = await named.get(dest); }
    if (!Array.isArray(dest) || !dest.length) return null;
    const [ref, kind, ...a] = dest, page = await pageOf(ref), k = kind?.name;
    if (page == null || page < 0 || page >= pdf.numPages) return null;
    const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const [x, y] = k === 'XYZ' ? [a[0], a[1]] : k === 'FitH' || k === 'FitBH' ? [null, a[0]] : k === 'FitR' ? [a[0], a[3]] : k === 'FitV' || k === 'FitBV' ? [a[0], null] : [null, null];
    return { page, x: num(x), y: num(y) };
  };
  const conv = (items, depth) => items.slice(0, 20000).filter(() => ++n <= 20000).map((o) => {
    const b = { id: ++bmUid, title: String(o.title || '').replace(/\s+/g, ' ').trim() || '(no title)', page: null, x: null, y: null,
                open: o.count > 0, bold: !!o.bold, italic: !!o.italic, url: o.url || o.unsafeUrl || null, kids: [] };
    if (o.dest) jobs.push(destOf(o.dest).then((d) => d && Object.assign(b, d)).catch(() => {}));
    if (o.items?.length && depth < 40) b.kids = conv(o.items, depth + 1);
    return b;
  });
  const out = conv(raw, 0);
  await Promise.all(jobs);
  return out;
}
// written into the file being saved: a fresh /Outlines in place of the old one
function writeOutline(doc, bm) {
  const P = PDFLib, ctx = doc.context, N = (n) => P.PDFName.of(n), pages = doc.getPages();
  doc.catalog.delete(N('Outlines'));
  if (!bm.length) return;
  const shown = (list) => list.reduce((s, b) => s + 1 + (b.open ? shown(b.kids) : 0), 0);
  const all = (list) => list.reduce((s, b) => s + 1 + all(b.kids), 0);
  const build = (list, parent) => {
    const refs = list.map(() => ctx.nextRef());
    list.forEach((b, i) => {
      const d = ctx.obj({ Title: P.PDFHexString.fromText(b.title), Parent: parent });
      if (i > 0) d.set(N('Prev'), refs[i - 1]);
      if (i < list.length - 1) d.set(N('Next'), refs[i + 1]);
      if (b.url) d.set(N('A'), ctx.obj({ S: 'URI', URI: P.PDFString.of(b.url) }));
      else if (b.page != null && pages[b.page]) d.set(N('Dest'), ctx.obj([pages[b.page].ref, N('XYZ'), b.x ?? null, b.y ?? null, null]));
      if (b.bold || b.italic) d.set(N('F'), ctx.obj((b.italic ? 1 : 0) + (b.bold ? 2 : 0)));
      if (b.kids.length) {
        const [first, last] = build(b.kids, refs[i]);
        d.set(N('First'), first); d.set(N('Last'), last);
        d.set(N('Count'), ctx.obj(b.open ? shown(b.kids) : -all(b.kids)));
      }
      ctx.assign(refs[i], d);
    });
    return [refs[0], refs[refs.length - 1]];
  };
  const rootRef = ctx.nextRef();
  const [first, last] = build(bm, rootRef);
  ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: first, Last: last, Count: shown(bm) }));
  doc.catalog.set(N('Outlines'), rootRef);
}
// page changes (Pages view, turning a page): bookmarks follow their page; one on a removed page goes to the next page left
function remapBookmarks(list) {
  if (!S.bm.length) return;
  const map = new Map();
  list.forEach((e, n) => { if (e.src === 'doc' && !map.has(e.i)) map.set(e.i, n); });
  const olds = [...map.keys()].sort((a, b) => a - b);
  for (const [b] of bmWalk()) {
    if (b.page == null) continue;
    if (map.has(b.page)) {
      b.page = map.get(b.page);
      const k = list[b.page].fit?.s || 1; if (b.y != null) b.y *= k; if (b.x != null) b.x *= k;      // (its place on a page that was scaled)
      continue;
    }
    const next = olds.find((o) => o > b.page) ?? olds.filter((o) => o < b.page).pop();
    b.page = next == null ? null : map.get(next); b.y = null; b.x = null;
  }
  S.bmTouched = true;
}
function bmSnap() {
  S.undo.push({ bm: JSON.stringify(S.bm), bmT: S.bmTouched });
  if (S.undo.length > 200) S.undo.shift();
  S.redo = [];
}
function bmRestore(entry, pushTo) {
  pushTo.push({ bm: JSON.stringify(S.bm), bmT: S.bmTouched });
  S.bm = JSON.parse(entry.bm); S.bmTouched = entry.bmT ?? true;
  S.dirty = true; updateTitle(); updateButtons(); renderBookmarks();
}
function bmChanged() { S.bmTouched = true; S.dirty = true; updateTitle(); updateButtons(); renderBookmarks(); }
async function bmGo(b) {
  if (b.url) { if (await ask(`This bookmark links to a web page\n\n${b.url}\n\nOpen it?`, { ok: 'Open' })) window.open(b.url, '_blank', 'noopener'); return; }
  const pg = S.pages[b.page];
  if (!pg) { status('This bookmark doesn\'t go to a page in this file.', 4000); return; }
  const r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), sc = r.width / pg.w;
  let vy = 0, vx = null;
  if (b.y != null || b.x != null) {
    const p = apply6(pg.transform, b.x ?? 0, b.y ?? pg.h);
    vy = b.y != null ? Math.max(0, Math.min(pg.h, p[1])) : 0; vx = b.x != null ? p[0] : null;
  }
  viewer.scrollTop += r.top + vy * sc - v.top - 6;
  if (vx != null) { const dx = r.left + vx * sc - v.left; if (dx < 0 || dx > v.width - 60) viewer.scrollLeft += dx - 30; }
  bmCur = b.id; bmMarkCurrent(true);
}
function bmMarkCurrent(force = false) {
  if (sideTab() !== 'bm' || !S.pdf || !S.bm?.length) return;
  if (!force) {                              // the section the page in view belongs to: the last bookmark at or before it
    const cur = currentPage();
    let best = null;
    for (const [b] of bmWalk()) if (b.page != null && b.page <= cur && (!best || b.page >= best.page)) best = b;
    if (!best || best.id === bmCur) return;
    bmCur = best.id;
  }
  let id = bmCur, f = bmFind(id);                 // inside a closed bookmark: mark the one that shows
  const chain = [];
  for (let p = f?.parent; p; p = bmFind(p.id)?.parent) chain.unshift(p);
  const hidden = chain.find((p) => !p.open);
  if (hidden) id = hidden.id;
  document.querySelectorAll('#bm-tree .bm-row.cur').forEach((r) => r.classList.remove('cur'));
  const row = document.querySelector(`#bm-tree .bm-row[data-id="${id}"]`);
  if (row) { row.classList.add('cur'); if (!force) row.scrollIntoView({ block: 'nearest' }); }
}
function renderBookmarks() {
  $('#bm-count').textContent = S.pdf && S.bm.length ? bmCount() : '';
  if (sideTab() !== 'bm' || !S.pdf) return;
  const tree = $('#bm-tree'), top = tree.scrollTop;
  const rows = (list, depth) => list.map((b) => {
    const t = b.page != null ? b.page + 1 : b.url ? '↗' : '';
    return `<div class="bm-row${b.id === bmSel ? ' sel' : ''}${b.id === bmCur ? ' cur' : ''}" data-id="${b.id}" draggable="true" style="--d:${depth}"` +
      ` title="${esc(b.title)}${b.page != null ? ` (page ${b.page + 1})` : b.url ? ` (${esc(b.url)})` : ''}">` +
      `<span class="bm-tw" data-tw="1">${b.kids.length ? (b.open ? '▾' : '▸') : ''}</span>` +
      `<span class="bm-t" style="${b.bold ? 'font-weight:700;' : ''}${b.italic ? 'font-style:italic;' : ''}">${esc(b.title)}</span><span class="bm-p">${t}</span></div>` +
      (b.open && b.kids.length ? rows(b.kids, depth + 1) : '');
  }).join('');
  const has = !!S.bm.length, sel = !!(bmSel && bmFind(bmSel));
  $('#bm-rename').disabled = $('#bm-del').disabled = !sel;
  $('#bm-fold').disabled = !has;
  $('#bm-panel').classList.toggle('empty', !has);
  tree.innerHTML = has ? rows(S.bm, 0)
    : `<div class="nl-empty">No bookmarks in this PDF.<br><br>Bookmarks are a clickable table of contents that Adobe, Edge and phones show too.<br><br>` +
      `To add one, go to the spot and click <b>+ Add</b> (Ctrl+B). Select a heading on the page first to use its words as the name.</div>`;
  tree.scrollTop = top;
}
function bmSelect(id) { bmSel = id; renderBookmarks(); }
function addBookmark() {
  if (!S.pdf || FORM.on || ORG.on) return;
  const pi = currentPage(), pg = S.pages[pi];
  const r = pg.el.getBoundingClientRect(), v = viewer.getBoundingClientRect(), sc = r.width / pg.w;
  const vy = Math.max(0, (v.top - r.top) / sc);
  const y = vy < 2 ? null : apply6(invert(pg.transform), 0, vy)[1];
  const sel = window.getSelection(), words = (sel && !sel.isCollapsed && viewer.contains(sel.anchorNode) ? sel.toString() : '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const b = { id: ++bmUid, title: words || `Page ${pi + 1}`, page: pi, x: null, y, open: true, bold: false, italic: false, url: null, kids: [] };
  bmSnap();
  const s = bmSel && bmFind(bmSel);
  if (s) s.list.splice(s.i + 1, 0, b);           // after the chosen one, beside it
  else {                                          // in page order
    const at = S.bm.findIndex((o) => o.page != null && (o.page > pi || (o.page === pi && y != null && o.y != null && o.y < y)));
    S.bm.splice(at < 0 ? S.bm.length : at, 0, b);
  }
  if (words) sel.removeAllRanges();
  bmSel = b.id; bmCur = b.id;
  if (sideTab() !== 'bm') setSideTab('bm');
  if (!thumbsShown()) setThumbsShown(true);
  bmChanged();
  if (!words) bmRename(b.id);
  else status(`Added the bookmark "${words}". Double-click it to rename, drag to move it.`, 5000);
}
function bmRename(id) {
  const row = document.querySelector(`#bm-tree .bm-row[data-id="${id}"]`), f = bmFind(id);
  if (!row || !f) return;
  row.draggable = false;
  const t = row.querySelector('.bm-t'), inp = document.createElement('input');
  inp.className = 'bm-in'; inp.value = f.b.title; inp.spellcheck = true;
  t.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = (keep) => {
    if (done) return; done = true;
    const v = inp.value.replace(/\s+/g, ' ').trim();
    if (keep && v && v !== f.b.title) { bmSnap(); f.b.title = v; bmChanged(); } else renderBookmarks();
    $('#bm-tree').focus({ preventScroll: true });
  };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.preventDefault(); finish(false); } };
  inp.onblur = () => finish(true);
  inp.onclick = (e) => e.stopPropagation();
}
async function bmDelete(id) {
  const f = bmFind(id);
  if (!f) return;
  const n = (() => { let c = 0; for (const _ of bmWalk(f.b.kids)) c++; return c; })();
  if (n && !(await ask(`Delete "${f.b.title}"?\n\nThe ${n === 1 ? 'bookmark' : `${n} bookmarks`} inside it will be deleted too.`, { ok: 'Delete' }))) return;
  bmSnap();
  f.list.splice(f.i, 1);
  const next = f.list[f.i] || f.list[f.i - 1] || f.parent;
  bmSel = next ? next.id : null;
  bmChanged();
}
function bmMove(id, targetId, where) {          // where: 'before', 'after' or 'inside'
  const f = bmFind(id), t = bmFind(targetId);
  if (!f || !t || id === targetId) return;
  for (const [b] of bmWalk(f.b.kids)) if (b.id === targetId) return;      // not into itself
  bmSnap();
  f.list.splice(f.i, 1);
  const t2 = bmFind(targetId);
  if (where === 'inside') { t2.b.kids.push(f.b); t2.b.open = true; }
  else t2.list.splice(t2.i + (where === 'after' ? 1 : 0), 0, f.b);
  bmSel = id; bmChanged();
}
function bmVisible() { const out = []; const go = (l) => l.forEach((b) => { out.push(b); if (b.open) go(b.kids); }); go(S.bm); return out; }
$('#bm-add').onclick = addBookmark;
$('#bm-rename').onclick = () => bmSel && bmRename(bmSel);
$('#bm-del').onclick = () => bmSel && bmDelete(bmSel);
$('#bm-fold').onclick = () => {                  // open all, or close all if all are open
  const withKids = [...bmWalk()].map(([b]) => b).filter((b) => b.kids.length);
  const open = !withKids.every((b) => b.open);
  withKids.forEach((b) => (b.open = open));
  renderBookmarks();
};
$('#bm-tree').addEventListener('click', (e) => {
  const row = e.target.closest('.bm-row');
  if (!row || e.target.closest('.bm-in')) return;
  const f = bmFind(+row.dataset.id);
  if (!f) return;
  if (e.target.closest('[data-tw]') && f.b.kids.length) { f.b.open = !f.b.open; bmSel = f.b.id; renderBookmarks(); return; }
  bmSel = f.b.id; renderBookmarks(); bmGo(f.b);
});
$('#bm-tree').addEventListener('dblclick', (e) => { const row = e.target.closest('.bm-row'); if (row && !e.target.closest('[data-tw]')) bmRename(+row.dataset.id); });
$('#bm-tree').addEventListener('keydown', (e) => {
  if (e.target.closest('.bm-in')) return;
  const vis = bmVisible(), i = vis.findIndex((b) => b.id === bmSel), f = bmSel && bmFind(bmSel);
  const go = (b) => { if (b) { bmSel = b.id; renderBookmarks(); document.querySelector(`#bm-tree .bm-row[data-id="${b.id}"]`)?.scrollIntoView({ block: 'nearest' }); } };
  let used = true;
  if (e.altKey && f && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const j = f.i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j >= 0 && j < f.list.length) { bmSnap(); f.list.splice(f.i, 1); f.list.splice(j, 0, f.b); bmChanged(); }
  } else if (e.altKey && f && e.key === 'ArrowRight') {            // into the one above it
    const prev = f.list[f.i - 1];
    if (prev) { bmSnap(); f.list.splice(f.i, 1); prev.kids.push(f.b); prev.open = true; bmChanged(); }
  } else if (e.altKey && f && e.key === 'ArrowLeft') {             // out to the level above, just after its parent
    if (f.parent) { const p = bmFind(f.parent.id); bmSnap(); f.list.splice(f.i, 1); p.list.splice(p.i + 1, 0, f.b); bmChanged(); }
  } else if (e.key === 'ArrowDown') go(vis[Math.min(vis.length - 1, i + 1)] || vis[0]);
  else if (e.key === 'ArrowUp') go(vis[Math.max(0, i - 1)] || vis[0]);
  else if (e.key === 'ArrowRight' && f?.b.kids.length) { if (!f.b.open) { f.b.open = true; renderBookmarks(); } else go(f.b.kids[0]); }
  else if (e.key === 'ArrowLeft' && f) { if (f.b.open && f.b.kids.length) { f.b.open = false; renderBookmarks(); } else go(f.parent); }
  else if (e.key === 'Enter' && f) bmGo(f.b);
  else if (e.key === 'F2' && f) bmRename(f.b.id);
  else if ((e.key === 'Delete' || e.key === 'Backspace') && f) bmDelete(f.b.id);
  else used = false;
  if (used) { e.preventDefault(); e.stopPropagation(); }
});
// drag a bookmark: onto the top or bottom of another to go before or after it, onto its middle to go inside it
$('#bm-tree').addEventListener('dragstart', (e) => {
  const row = e.target.closest?.('.bm-row');
  if (!row) return;
  bmDrag = +row.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', row.textContent);
});
const bmZone = (row, e) => { const r = row.getBoundingClientRect(), f = (e.clientY - r.top) / r.height; return f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'inside'; };
const bmClearDrop = () => document.querySelectorAll('#bm-tree .drop-before, #bm-tree .drop-after, #bm-tree .drop-inside').forEach((r) => r.classList.remove('drop-before', 'drop-after', 'drop-inside'));
$('#bm-tree').addEventListener('dragover', (e) => {
  const row = e.target.closest('.bm-row');
  if (bmDrag == null || !row) return;
  e.preventDefault();
  bmClearDrop();
  if (+row.dataset.id !== bmDrag) row.classList.add('drop-' + bmZone(row, e));
});
$('#bm-tree').addEventListener('dragleave', (e) => { if (!e.relatedTarget || !$('#bm-tree').contains(e.relatedTarget)) bmClearDrop(); });
$('#bm-tree').addEventListener('drop', (e) => {
  const row = e.target.closest('.bm-row');
  bmClearDrop();
  if (bmDrag == null || !row) return;
  e.preventDefault();
  bmMove(bmDrag, +row.dataset.id, bmZone(row, e));
  bmDrag = null;
});
$('#bm-tree').addEventListener('dragend', () => { bmDrag = null; bmClearDrop(); });

if (['notes', 'bm'].includes(loadJson(SIDE_KEY, 'pages'))) setSideTab(loadJson(SIDE_KEY, 'pages'));

/* ============================== toolbar wiring ============================== */
// Full labels when the toolbar fits on one row on this computer (its fonts, zoom and window), otherwise icons only.
function fitToolbar() {
  const bar = $('.bar1');
  if (!bar || !$('#b-settings')) return;
  bar.classList.remove('snug', 'words', 'compact', 'tiny', 'fold1', 'fold2', 'tfold1', 'tfold2');
  const wrapped = () => $('#b-settings').getBoundingClientRect().top > $('#b-file').getBoundingClientRect().top + 8;
  // step down only as far as needed: tighter, then names without icons, then icons without names
  if (wrapped()) bar.classList.add('snug');
  if (wrapped()) bar.classList.add('words');
  if (wrapped()) { bar.classList.remove('words'); bar.classList.add('compact'); }
  if (wrapped()) bar.classList.add('tiny');
  if (!wrapped()) return;
  // still more than one row: buttons move into menus a step at a time, File's into More ▾ (Form and OCR,
  // then Pages), then the less-used tools into the Tools ▾ at the end of Tools (Hand and Comment,
  // then Pen and Edit text). The fewest steps that give the fewest rows win: nothing is hidden for no gain.
  const rows = () => [...bar.querySelectorAll(':scope > .grp, :scope > #corner')].map((g) => g.getBoundingClientRect().top)
    .sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 8).length;   // a pixel or two apart is the same row
  const STEPS = ['fold1', 'fold2', 'tfold1', 'tfold2'];
  let best = 0, bestRows = rows();
  for (let n = 1; n <= STEPS.length; n++) {
    bar.classList.add(STEPS[n - 1]);
    const r = rows();
    if (r < bestRows) { best = n; bestRows = r; }
  }
  bar.classList.remove(...STEPS.slice(best));
}

// pdFU's own hover card, in place of the browser's slow plain tooltip: the name (with the button's icon) on top,
// what it does underneath, and its shortcut as little keys in the corner. Toolbar buttons show it at once,
// everything else after a short pause. Inside an open dialog the card goes into the dialog, so it shows on top.
const TIP_NAMES = { 'b-toolmore': 'More tools', 'b-undo': 'Undo', 'b-redo': 'Redo', 'b-quickprint': 'Quick print', 'sty-grip': 'Move this bar', 'find-grip': 'Move the search box', 'b-open': 'Open', 'b-save': 'Save', 'b-saveas2': 'Save as', 'b-print': 'Print', 'b-loupe': 'Magnifier', 'b-settings': 'Settings', 'b-help': 'Help',
  'nav-find': 'Find', 'b-zout': 'Zoom out', 'b-zin': 'Zoom in', 'zoom-label': 'Zoom', 'nav-rl': 'Turn left', 'nav-rr': 'Turn right', 'nav-prev': 'Previous page',
  'nav-next': 'Next page', 'nav-thumbs': 'Side panel', 'lb-out': 'Weaker', 'lb-in': 'Stronger', 'lb-close': 'Close the magnifier', 'sw-cur': 'Colour', 'tab-add': 'Open more files' };
const ttip = document.createElement('div');
ttip.id = 'ttip'; ttip.setAttribute('role', 'tooltip'); document.body.appendChild(ttip);
let tipBtn = null, tipTimer = 0;
function tipText(el) {
  const raw = (el.dataset.tipTitle ?? el.title ?? '').trim();
  if (!raw) return null;
  const lbl = el.querySelector?.('.lbl, .name');
  let name = (lbl?.firstChild?.textContent || TIP_NAMES[el.id] || '').trim();
  if (!name && el.matches('button, .btn') && !el.querySelector('svg, img')) { const t = el.textContent.trim(); if (t.length <= 24 && !/[▾×+−]/.test(t)) name = t; }
  let d = raw, key = '';
  const end = d.match(/\s*\(([^()]{1,16})\)\s*$/), lead = d.match(/^([^:(]{1,30}?)\s*\(([^()]{1,16})\)\s*[:.]?/);
  if (end && !/\(\w{1,2}\)/.test(d.slice(0, end.index)) && /^(ctrl|shift|alt|[^ ]{1,3}$|[^ ]{1,3} or|page|esc|enter|space|del|f\d)/i.test(end[1])) { key = end[1]; d = d.slice(0, end.index); }
  else if (lead && /^(ctrl|shift|alt|[^ ]{1,3}$|esc|enter|space|del|f\d)/i.test(lead[2])) { key = lead[2]; d = lead[1] + d.slice(lead[0].length).replace(/^/, ': '); }
  const pre = d.match(/^([^:.]{1,32}):\s*/);   // "Text: click where…" → name "Text", "Click where…"
  if (pre) { if (!name) name = pre[1].trim(); if (pre[1].trim().toLowerCase() === name.toLowerCase() || !name) d = d.slice(pre[0].length); }
  d = d.trim(); d = d && d[0].toUpperCase() + d.slice(1);
  if (!name && d.length <= 34 && !/[.:]/.test(d)) { name = d; d = ''; }
  if (d.toLowerCase() === name.toLowerCase()) d = '';
  return { name, key, d };
}
function keyCaps(k) {                         // "Ctrl+Shift+S" → three little keys; "Ctrl++" keeps its plus; "/" and "or" in between
  const caps = (part) => part.replace(/\+\+$/, '+\u0000').split('+').map((x) => `<kbd>${esc(x === '\u0000' ? '+' : x)}</kbd>`).join('<span>+</span>');
  return k.split(/\s*(\/|\bor\b)\s*/).map((part) => (/^(\/|or)$/.test(part) ? `<i>${part}</i>` : caps(part))).join('');
}
function hideTip() {
  clearTimeout(tipTimer);
  if (tipBtn && tipBtn.dataset.tipTitle != null) { tipBtn.title = tipBtn.dataset.tipTitle; delete tipBtn.dataset.tipTitle; }
  tipBtn = null; ttip.classList.remove('on');
}
function showTip(el) {
  const t = tipText(el);
  if (!t) return;
  tipBtn = el;
  el.dataset.tipTitle = el.title; el.title = '';            // no browser tooltip on top of ours
  const ico = el.querySelector?.(':scope > .ico svg, :scope > svg');
  ttip.innerHTML = (t.name ? `<b>${ico ? `<span class="ti">${ico.outerHTML}</span>` : ''}<span>${esc(t.name)}</span></b>` : '') +
    (t.d ? `<span class="d">${esc(t.d)}</span>` : '') + (t.key ? `<span class="k"><em>Shortcut</em>${keyCaps(t.key)}</span>` : '');
  const host = el.closest('dialog[open]') || document.body;
  if (ttip.parentNode !== host) host.appendChild(ttip);
  ttip.classList.add('on');
  const r = el.getBoundingClientRect(), w = ttip.offsetWidth, h = ttip.offsetHeight;
  const below = r.bottom + 10 + h < innerHeight || r.top - 10 - h < 0;
  const left = clamp(r.left + r.width / 2 - w / 2, 6, innerWidth - w - 6);
  ttip.classList.toggle('up', !below);
  ttip.style.left = left + 'px';
  ttip.style.top = (below ? r.bottom + 9 : r.top - 9 - h) + 'px';
  ttip.style.setProperty('--ax', clamp(r.left + r.width / 2 - left, 14, w - 14) + 'px');
  const at = besideStyle(el, w, h); ttip.classList.toggle('beside', !!at);
  if (at) { ttip.style.left = at.left + 'px'; ttip.style.top = at.top + 'px'; }      // the standing style bar: next to it, not over its other buttons
}
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[title]:not(dialog):not(input[type=text]):not(textarea):not(.page)');
  if (el === tipBtn) return;
  hideTip();
  if (!el || e.pointerType === 'touch' || !el.title.trim()) return;
  const now = el.closest('#titlebar, #bar1, #statusbar, #loupebar, #g-style, #find-grip');
  tipTimer = setTimeout(() => { if (el.isConnected && el.matches(':hover')) showTip(el); }, now ? 60 : 350);
});
document.addEventListener('pointerdown', hideTip, true);         // clicking: the menu or the tool takes over
window.addEventListener('blur', hideTip);
document.addEventListener('keydown', hideTip, true);
let fitQueued = false;
window.addEventListener('resize', () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitToolbar(); fitStyle(); }); } });
document.fonts?.ready.then(fitToolbar);
// the tools folded away in a narrow window (Hand, Comment, Pen, Edit text): the ⋯ at the end of Tools lists them
function toggleToolMore() {
  const m = $('#toolmore-menu');
  if (m.classList.contains('open')) { closeToolMore(); return; }
  const folded = [...document.querySelectorAll('#tools [data-tool]')].filter((b) => !b.classList.contains('shapes-btn') && b.offsetParent === null);
  m.innerHTML = folded.map((b) => { const t = TOOLS.find((x) => x[0] === b.dataset.tool);
    return `<button data-t="${t[0]}" class="${S.tool === t[0] ? 'on' : ''}"><span class="ico">${b.querySelector('.ico').innerHTML}</span><span class="name">${t[1]}</span><span class="key">${soloKey(t[0])}</span></button>`; }).join('');
  const r = $('#b-toolmore').getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(r.left, innerWidth - 256)) + 'px'; m.style.top = r.bottom + 6 + 'px';
  m.classList.add('open'); $('#b-toolmore').classList.add('menu-open');
}
function closeToolMore() { $('#toolmore-menu')?.classList.remove('open'); $('#b-toolmore')?.classList.remove('menu-open'); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#toolmore-menu, #b-toolmore')) closeToolMore(); }, true);
function buildToolbar() {
  $('#tools').innerHTML = TOOLS.map(([id, label]) => id === 'shapes'
    ? `<button class="btn shapes-btn" id="b-shapes" title="Box, circle, line, arrow, check mark, cross, speech bubble, revision cloud, numbered marker">` +
      `<span class="ico"></span><span class="lbl">Shapes</span><span class="caret">▾</span></button>`
    : id === 'stamp'
    ? `<button class="btn shapes-btn" data-tool="stamp" id="b-stamp" title="Stamps: choose COPY, RECEIVED, PAID or your own wording">` +
      `<span class="ico">${TOOL_ICONS.stamp}</span><span class="lbl">${label}</span><span class="caret">▾</span><span class="k" data-key="${id}"></span></button>`
    : id === 'signature'
    ? `<button class="btn shapes-btn" data-tool="signature" id="b-sign">` +
      `<span class="ico">${TOOL_ICONS.signature}</span><span class="lbl">${label}</span><span class="caret">▾</span><span class="k" data-key="${id}"></span></button>`
    : id === 'highlight'
    ? `<button class="btn shapes-btn" id="b-hl" data-ktitle="Highlight: a see-through box{highlight}, select the words{highlightsel}, or draw freehand{hlpen}">` +
      `<span class="ico"></span><span class="lbl">Highlight</span><span class="caret">▾</span></button>`
    : id === 'hide'
    ? `<button class="btn shapes-btn" id="b-hide" title="Hide things on the page: Whiteout covers in white, Redact in black. Draw a box, or select the words. Save redacted copy… removes them for good">` +
      `<span class="ico"></span><span class="lbl">Hide</span><span class="caret">▾</span></button>`
    : `<button class="btn" data-tool="${id}" data-ktitle="${esc(TOOL_TIPS[id])}{${id}}"><span class="ico">${TOOL_ICONS[id] || SHAPE_ICONS[id].replace('width="20" height="20"', 'width="16" height="16"')}</span><span class="lbl">${label}</span><span class="k" data-key="${id}"></span></button>`).join('') +
    `<button class="btn" id="b-toolmore" title="More tools: the ones that don't fit on the bar"><span class="ico"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></span></button>`;
  $('#tools').onclick = (e) => {
    if (e.target.closest('#b-toolmore')) { closeSigMenu(); closeShapesMenu(); closeStampMenu(); closeHideMenu(); toggleToolMore(); return; }
    if (e.target.closest('#b-shapes')) { closeSigMenu(); toggleShapesMenu(); return; }
    for (const k in DROPS) if (e.target.closest('#b-' + k)) { closeSigMenu(); closeShapesMenu(); closeStampMenu(); closeHideMenu(); toggleDropMenu(k); return; }
    if (e.target.closest('#b-hide')) { closeSigMenu(); closeShapesMenu(); closeStampMenu(); toggleHideMenu(); return; }
    if (e.target.closest('#b-sign')) {
      closeStampMenu();
      // one click gets your ★ favourite ready to place; the list still opens to pick another instead
      const opening = !$('#sig-menu').classList.contains('open'), fav = sigById(S.sigs.fav) || S.sigs.items[0];
      if (opening && S.pdf && fav) {
        S.activeSig = fav.id; setTool('signature');
        status(`${fav.name}: click the page to place it, or drag to set the size. Or pick another signature from the list. Esc to cancel.`);
      }
      toggleSigMenu(); return;
    }
    if (e.target.closest('#b-stamp')) { closeSigMenu(); closeShapesMenu(); toggleStampMenu(); return; }
    const b = e.target.closest('[data-tool]'); if (b) { if (S.pdf) setTool(b.dataset.tool); else status('Open a PDF first.', 3000); }
  };
  $('#shapes-menu').innerHTML = SHAPES.map(([id, label], i) => (i === SHAPE_COL1 ? '<div></div>'.repeat(SHAPE_ROWS - SHAPE_COL1) : '') +
    `<button data-shape="${id}" title="${esc(TOOL_TIPS[id])}"><span class="ico">${SHAPE_ICONS[id]}</span><span class="name">${label}</span><span class="key" data-key="${id}"></span></button>`).join('');
  $('#shapes-menu').onclick = (e) => {
    const b = e.target.closest('[data-shape]');
    if (!b) return;
    closeShapesMenu();
    if (S.pdf) setTool(b.dataset.shape); else status('Open a PDF first.', 3000);
  };
  updateShapesButton(false);
  requestAnimationFrame(fitToolbar);
  wireOrganizer();
  wireHeaderFooter();
  wireWatermark();
  $('#hide-menu').innerHTML = HIDES.map(([id, label]) =>
    `<button data-hide="${id}" title="${esc(TOOL_TIPS[id])}"><span class="ico">${TOOL_ICONS[id]}</span><span class="name">${label}</span><span class="key" data-key="${id}"></span></button>`).join('') +
    '<div class="sep"></div><button data-act="redacted" title="Saves a separate copy with everything under the boxes gone for good. Pages with boxes become flat pictures, and OCR can make them searchable again. Other pages keep their text"><span class="ico"></span><span class="name">Save redacted copy…</span></button>';
  $('#hide-menu').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    closeHideMenu();
    if (b.dataset.act === 'redacted') { $('#b-redacted').click(); return; }
    if (S.pdf) setTool(b.dataset.hide); else status('Open a PDF first.', 3000);
  };
  updateHideButton();
  for (const k in DROPS) {
    $(`#${k}-menu`).innerHTML = DROPS[k].list.map(([id, label]) =>
      `<button data-t="${id}" title="${esc(TOOL_TIPS[id])}"><span class="ico">${TOOL_ICONS[id] || SHAPE_ICONS[id].replace('width="20" height="20"', 'width="16" height="16"')}</span><span class="name">${label}</span><span class="key" data-key="${id}"></span></button>`).join('');
    $(`#${k}-menu`).onclick = (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      closeHlMenu();
      if (S.pdf) setTool(b.dataset.t); else status('Open a PDF first.', 3000);
    };
  }
  updateHlButton();
  $('#swatches').innerHTML = SWATCHES.map((c) => `<button class="swatch" data-c="${c}" style="background:${c}" title="${c}"></button>`).join(' ');
  $('#swatches').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { setColor(b.dataset.c); closeSwatches(); } };
  $('#swatches').addEventListener('pointerdown', (e) => e.preventDefault());     // keep typing in the text box
  $('#cur-color').oninput = (e) => { const ck = HIDE_SEL[S.tool] || S.tool; if (S.colors[ck]) { S.colors[ck] = e.target.value; markSwatch(e.target.value); } if (S.editor) setColor(e.target.value, true); };
  $('#cur-color').onchange = (e) => setColor(e.target.value);
  $('#cur-color').addEventListener('blur', () => setTimeout(() => { const ed = S.editor; if (ed && document.activeElement !== ed.ta) ed.ta.focus({ preventScroll: true }); }, 0));
  $('#i-width').onchange = (e) => {
    const v = clamp(+e.target.value || 2, 1, 40), sel = styleTargets();
    if (S.tool === 'hlpen' || (sel.length && sel.every((i) => i.hl))) { S.hlWidth = v; saveJson(HLW_KEY, v); } else S.width = v;
    e.target.value = v; applyStyleToSelection();
  };
  $('#i-size').onchange = (e) => { S.fontSize = clamp(+e.target.value || 12, 5, 96); e.target.value = S.fontSize; applyStyleToSelection(); };
  $('#b-open').onclick = $('#b-open2').onclick = openDialog;
  $('#b-save').onclick = save;
  $('#b-saveas').onclick = $('#b-saveas2').onclick = () => saveAs(); $('#b-noedit').onclick = saveLocked;
  $('#b-print').onclick = printDoc; $('#b-quickprint').onclick = quickPrint;
  $('#b-redacted').onclick = () => {
    if (!S.items.some((i) => i.kind === 'whiteout' || i.kind === 'redact' || i.cover)) { alert('Nothing is covered yet\n\nCover something with Redact or Whiteout first (both are in Hide ▾), or change some text with Edit text. Then a redacted copy leaves out what was underneath.'); return; }
    saveAs(true);
  };
  $('#b-undo').onclick = undo; $('#b-redo').onclick = redo;
  $('#b-zin').onclick = () => zoomStep(1); $('#b-zout').onclick = () => zoomStep(-1);
  buildZoomMenu();
  $('#b-loupe').onclick = () => setLoupe(!LOUPE.on);
  $('#dlg-settings .ab-art').innerHTML = $('#help .ab-art').innerHTML;      // the same drawing on both About pages
  for (const d of [$('#help'), $('#dlg-settings')]) {       // its mug falls over when clicked, and stays down until the window is closed
    const art = d.querySelector('.ab-art'), c = art.classList;
    art.addEventListener('click', (e) => { if (!e.target.closest('.tip') || c.contains('spill')) return; c.add('spill'); setTimeout(() => c.toggle('cross', c.contains('spill')), 380); setTimeout(() => c.remove('cross'), 4300); });
    d.addEventListener('close', () => c.remove('spill', 'cross'));
  }
  $('#b-help').onclick = () => $('#help').showModal(); $('#help-close').onclick = () => $('#help').close();
  // Help: a page each for Shortcuts, How to and Features; the search box looks through all of them
  const helpPane = (k) => { for (const el of document.querySelectorAll('#help [data-pane]')) el.classList.toggle('on', el.dataset.pane === k); $('#help .set-main').scrollTop = 0; };
  const helpSearch = () => {
    const q = $('#help-q').value.trim().toLowerCase(), dlg = $('#help');
    dlg.classList.toggle('searching', !!q);
    let any = false;
    for (const it of dlg.querySelectorAll('.h-item')) {
      const hit = !q || it.textContent.toLowerCase().includes(q);
      it.classList.toggle('h-hide', !hit); any = any || (!!q && hit);
      if (it.tagName === 'DETAILS') it.open = !!q && hit;
    }
    for (const g of dlg.querySelectorAll('.h-grp, .set-pane')) g.classList.toggle('h-hide', !!q && !g.querySelector('.h-item:not(.h-hide)'));
    dlg.classList.toggle('nothing', !!q && !any);
  };
  $('#help .set-nav').addEventListener('click', (e) => { const t = e.target.closest('.set-tab'); if (t) { $('#help-q').value = ''; helpSearch(); helpPane(t.dataset.pane); } });
  $('#help-q').addEventListener('input', helpSearch);
  helpPane('keys');
  wireShortcuts(() => { $('#help-q').value = ''; helpSearch(); helpPane('keys'); });
}

/* ---------- Help → Shortcuts → Customize ---------- */
// Everything on screen that names a one-key shortcut: data-key="pen" gets the key (nothing when it is off), data-kif="pen" is
// only there while it is on, and in a data-ktitle each {pen} becomes " (P)" or nothing.
function paintKeys() {
  for (const el of document.querySelectorAll('[data-key]')) { const k = soloKey(el.dataset.key); el.textContent = k; el.hidden = !k; }
  for (const el of document.querySelectorAll('[data-kif]')) el.hidden = !soloKey(el.dataset.kif);
  for (const el of document.querySelectorAll('[data-ktitle]')) el.title = el.dataset.ktitle.replace(/\{(\w+)\}/g, (m, id) => soloPar(id));
  const sig = [['fav', 'your ★ favourite'], ['signature', 'last used']].filter(([id]) => soloKey(id)).map(([id, what]) => `${soloKey(id)} = ${what}`).join(', ');
  $('#b-sign').title = 'Signatures: pick one to place, or add a new one' + (sig ? ` (${sig})` : '');
  updateStampButton();
  // Help's own list of them
  $('#keys-tools').innerHTML = !SOLOS.on ? '' : SOLO.map((o) => { const k = soloKey(o.id); return `<div class="h-key h-item${k ? '' : ' k-off'}"><span class="hks">${k ? `<span class="hk"><kbd>${k}</kbd></span>` : '<i>Off</i>'}</span><span>${esc(o.name)}${o.more ? ` (${esc(o.more)})` : ''}</span></div>`; }).join('');
  $('#keys-off').hidden = SOLOS.on;
  const n = SOLOS.off.size, moved = SOLO.filter((o) => SOLOS.keys[o.id] !== o.def).length;
  $('#set-keys-info').textContent = !SOLOS.on ? 'Off: a single key does nothing by itself' : `One key picks a tool${soloKey('pen') ? `, such as ${soloKey('pen')} for Pen` : ''}` + (n || moved ? ` (${[moved && `${moved} changed`, n && `${n} off`].filter(Boolean).join(', ')})` : '');
}
function saveSolos() {
  const keys = Object.fromEntries(SOLO.filter((o) => SOLOS.keys[o.id] !== o.def).map((o) => [o.id, SOLOS.keys[o.id]])), off = [...SOLOS.off];
  if (SOLOS.on && !off.length && !Object.keys(keys).length) localStorage.removeItem(SOLO_KEY); else saveJson(SOLO_KEY, { on: SOLOS.on, off, keys });
  paintKeys(); renderKeyEdit();
}
const KEYEDIT = { on: false, listen: null, clash: null, bad: false };        // listen: waiting for a key for this one; clash: { id, k, by } that key belongs to another
function renderKeyEdit(focus = null) {
  $('#keys-view').hidden = KEYEDIT.on; $('#keys-custom').hidden = !KEYEDIT.on;
  $('#keys-edit').textContent = KEYEDIT.on ? 'Done' : 'Customize'; $('#keys-edit').classList.toggle('primary', KEYEDIT.on); $('.keys-head').classList.toggle('ed', KEYEDIT.on);
  if (!KEYEDIT.on) return;
  const all = $('#keys-all'); all.checked = SOLOS.on;
  $('#keys-rows').classList.toggle('off', !SOLOS.on);
  $('#keys-rows').innerHTML = SOLO.map((o) => {
    const c = KEYEDIT.clash?.id === o.id && KEYEDIT.clash, wait = KEYEDIT.listen === o.id, on = !SOLOS.off.has(o.id), dis = SOLOS.on ? '' : ' disabled';
    if (c) return `<div class="ke-row clash" data-id="${o.id}"><span class="ke-n" title="${c.k} is the key for ${esc(SOLO.find((x) => x.id === c.by).name)}. Swap gives it the key this one has now"><kbd>${c.k}</kbd> is ${esc(SOLO.find((x) => x.id === c.by).name)}</span><button type="button" data-do="swap" class="primary">Swap</button><button type="button" data-do="no">Cancel</button></div>`;
    const cap = o.id === 'fav' ? `<span class="ke-fix"><kbd>Space</kbd></span>`
      : `<button type="button" class="ke-key${wait ? ' wait' : ''}" data-do="key" title="${wait ? '' : 'Click, then press the new key'}" aria-label="${esc(o.name)}: ${wait ? 'press a key' : SOLOS.keys[o.id] + ', change'}"${dis}>${wait ? 'Press a key' : SOLOS.keys[o.id]}</button>`;
    return `<div class="ke-row${on ? '' : ' off'}" data-id="${o.id}"><span class="ke-n">${wait && KEYEDIT.bad ? '<em>A letter or a number</em>' : esc(o.name)}</span>${cap}<input type="checkbox" class="switch" role="switch" data-do="on" aria-label="${esc(o.name)}"${on ? ' checked' : ''}${dis}></div>`;
  }).join('');
  $('#keys-reset').disabled = SOLOS.on && !SOLOS.off.size && SOLO.every((o) => SOLOS.keys[o.id] === o.def);
  if (focus) $(`#keys-rows [data-id="${focus[0]}"] [data-do="${focus[1]}"]`)?.focus();
}
function setKeyEdit(on) { Object.assign(KEYEDIT, { on, listen: null, clash: null, bad: false }); renderKeyEdit(); }
function wireShortcuts(show) {
  const box = $('#keys-rows'), stop = () => Object.assign(KEYEDIT, { listen: null, clash: null, bad: false });
  $('#keys-edit').onclick = () => { setKeyEdit(!KEYEDIT.on); $('#help .set-main').scrollTop = 0; };
  $('#keys-turnon').onclick = () => { SOLOS.on = true; saveSolos(); };
  $('#keys-all').onchange = (e) => { stop(); SOLOS.on = e.target.checked; saveSolos(); };
  $('#keys-reset').onclick = () => { stop(); SOLOS.on = true; SOLOS.off.clear(); for (const o of SOLO) SOLOS.keys[o.id] = o.def; saveSolos(); $('#keys-all').focus(); };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]'), id = b?.closest('[data-id]').dataset.id, act = b?.dataset.do;
    if (!b || act === 'on') return;
    if (act === 'swap') { const c = KEYEDIT.clash; SOLOS.keys[c.by] = SOLOS.keys[id]; SOLOS.keys[id] = c.k; stop(); saveSolos(); renderKeyEdit([id, 'key']); return; }
    const was = KEYEDIT.listen; stop();
    if (act === 'key' && was !== id) KEYEDIT.listen = id;
    renderKeyEdit([id, 'key']);
  });
  box.addEventListener('change', (e) => { const id = e.target.closest('[data-id]').dataset.id; stop(); if (e.target.checked) SOLOS.off.delete(id); else SOLOS.off.add(id); saveSolos(); renderKeyEdit([id, 'on']); });
  box.addEventListener('keydown', (e) => {
    const id = KEYEDIT.listen, esc1 = e.key === 'Escape';
    if (esc1 && KEYEDIT.clash) { const c = KEYEDIT.clash.id; e.preventDefault(); e.stopPropagation(); stop(); renderKeyEdit([c, 'key']); return; }
    if (!id || e.key === 'Tab' || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    const k = e.key.toUpperCase();
    if (esc1 || k === SOLOS.keys[id]) { stop(); renderKeyEdit([id, 'key']); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !soloOk(k)) { KEYEDIT.bad = true; renderKeyEdit([id, 'key']); return; }
    const by = SOLO.find((o) => SOLOS.keys[o.id] === k)?.id; stop();
    if (by) { KEYEDIT.clash = { id, k, by }; renderKeyEdit([id, 'swap']); return; }
    SOLOS.keys[id] = k; saveSolos(); renderKeyEdit([id, 'key']);
  });
  box.addEventListener('focusout', () => setTimeout(() => { if ((KEYEDIT.listen || KEYEDIT.clash) && !box.contains(document.activeElement)) { stop(); renderKeyEdit(); } }, 0));      // gone elsewhere: as it was
  $('#help').addEventListener('cancel', (e) => { if (KEYEDIT.listen || KEYEDIT.clash) e.preventDefault(); });
  $('#help').addEventListener('close', () => setKeyEdit(false));
  $('#help-q').addEventListener('input', () => { if (KEYEDIT.on) setKeyEdit(false); });
  $('#set-keys').onclick = () => { $('#dlg-settings').close(); show(); setKeyEdit(true); $('#help').showModal(); $('#keys-all').focus({ preventScroll: true }); };
  window.addEventListener('storage', (e) => { if (e.key === SOLO_KEY || e.key === null) { loadSolos(); stop(); paintKeys(); renderKeyEdit(); } });      // changed in another window
  paintKeys(); renderKeyEdit();
}

/* ---------- Help: show me the button ---------- */
// The blue names in the How to steps. in: the button whose menu or view it is in; pdf: needs an open PDF
const SHOW = {
  file: { at: '#b-file', where: 'Toolbar, first on the left' }, more: { at: '#b-more', where: 'Toolbar, on the left', pdf: 1 },
  pages: { at: '#b-pages', where: 'Toolbar, on the left', pdf: 1 }, form: { at: '#b-form', where: 'Toolbar, on the left', pdf: 1 }, ocr: { at: '#b-ocr', where: 'Toolbar, on the left', pdf: 1 },
  sign: { at: '#b-sign', where: 'Toolbar, towards the right', pdf: 1 }, hide: { at: '#b-hide', where: 'Toolbar, last of the tools', pdf: 1 },
  save: { at: '#b-save', where: 'Top left: the disk', pdf: 1 }, settings: { at: '#b-settings', where: 'Toolbar, far right: the gear' }, password: { at: '#lock-badge', where: 'At the very bottom of the window', pdf: 1 },
  blank: { in: 'file', at: '#b-blank' }, saveas: { in: 'file', at: '#b-saveas', pdf: 1 },
  compress: { in: 'more', at: '#more-menu [data-act=shrink]', pdf: 1 }, noedit: { in: 'file', at: '#b-noedit', pdf: 1 }, compare: { in: 'more', at: '#more-menu [data-act=compare]', pdf: 1 },
  newsig: { in: 'sign', at: '#sig-menu [data-act=new]', name: '+ New signature…', pdf: 1 }, redacted: { in: 'hide', at: '#hide-menu [data-act=redacted]', name: 'Save redacted copy…', pdf: 1 },
  insert: { in: 'pages', at: '#org-insert', pdf: 1 }, remove: { in: 'pages', at: '#org-del', pdf: 1 }, extract: { in: 'pages', at: '#org-extract', pdf: 1 }, findfields: { in: 'form', at: '#fp-auto', name: 'Find the fields for me', pdf: 1 },
  setsaving: { in: 'settings', at: '#dlg-settings .set-tab[data-pane=saving]', pane: 'saving' }, folders: { in: 'settings', at: '#set-folders', pane: 'saving' },
  setbackup: { in: 'settings', at: '#dlg-settings .set-tab[data-pane=backup]', pane: 'backup' }, backup: { in: 'settings', at: '#set-backup', pane: 'backup' }, restore: { in: 'settings', at: '#set-restore', pane: 'backup' },
};
const SHOW_MENUS = { file: ['#file-menu', toggleFileMenu, closeFileMenu], more: ['#more-menu', toggleMoreMenu, closeMoreMenu], sign: ['#sig-menu', toggleSigMenu, closeSigMenu], hide: ['#hide-menu', toggleHideMenu, closeHideMenu] };
const showIcon = (t) => $(t.at)?.querySelector('.ico svg, :scope > svg')?.outerHTML || '';
{ const card = document.createElement('div'); card.id = 'bcard'; card.setAttribute('role', 'tooltip'); $('#help').append(card);
  const words = Object.fromEntries([...document.querySelectorAll('#help .bw')].map((b) => [b.dataset.show, b.textContent]));
  const name = (k) => SHOW[k].name || words[k] || $(SHOW[k].at)?.textContent.trim() || '';
  const chip = (k, it, n) => `<span class="chip${it ? ' it' : ''}">${n ? `<i>${n}</i>` : ''}${showIcon(SHOW[k])}<span>${esc(name(k).replace(/^⚙ /, ''))}</span></span>`;
  const hide = () => card.classList.remove('on');
  const hover = (b) => {
    const t = SHOW[b.dataset.show], up = t.in, tab = t.pane && !/set-tab/.test(t.at) ? (t.pane === 'saving' ? 'setsaving' : 'setbackup') : '';
    card.innerHTML = `<div class="pic">${up ? chip(up, false, 1) + '<span>→</span>' : ''}${tab ? chip(tab, false, 2) + '<span>→</span>' : ''}${chip(b.dataset.show, true, up ? (tab ? 3 : 2) : 0)}</div><div class="tx">${esc(up ? (SHOW_MENUS[up] ? `In the menu under ${name(up).replace(' ▾', '')}` : `Inside ${name(up).replace('⚙ ', '')}`) + `. ${SHOW[up].where}` : t.where)}<em>Click to show me where</em></div>`;
    card.classList.add('on');
    const r = b.getClientRects()[0], w = card.offsetWidth, h = card.offsetHeight;
    card.style.left = clamp(r.left - 14, 8, innerWidth - w - 8) + 'px'; card.style.top = (r.bottom + 9 + h < innerHeight - 6 ? r.bottom + 9 : r.top - 9 - h) + 'px';
  };
  let timer = 0, still = false;                    // still: Help just came back under the mouse; no card until it moves
  $('#help').addEventListener('pointermove', () => { still = false; });
  $('#help').addEventListener('pointerover', (e) => { clearTimeout(timer); if (still) return; const b = e.target.closest('.bw'); if (b && e.pointerType !== 'touch') timer = setTimeout(() => b.matches(':hover') && hover(b), 120); else hide(); });
  $('#help').addEventListener('focusin', (e) => { const b = e.target.closest('.bw'); if (b?.matches(':focus-visible')) hover(b); else hide(); });
  $('#help').addEventListener('scroll', hide, true); $('#help').addEventListener('close', () => { clearTimeout(timer); hide(); });
  $('#help').addEventListener('click', (e) => { const b = e.target.closest('.bw'); if (b) { still = true; hide(); helpTrip(b, name); } });
  new MutationObserver((m, o) => {                // the buttons' own icons, once the toolbar is there
    if (!$('#help').open) return; o.disconnect();
    for (const b of document.querySelectorAll('#help .bw')) if (!SHOW[b.dataset.show].in && b.dataset.show !== 'settings') b.insertAdjacentHTML('afterbegin', showIcon(SHOW[b.dataset.show]));
  }).observe($('#help'), { attributes: true, attributeFilter: ['open'] });
}
// Help shrinks into the button, the button glows, and Help grows back where you were reading. Using anything meanwhile
// (a click or a key) means you want to stay: then Help doesn't come back
let helpAway = null;
async function helpTrip(b, name) {
  if (helpAway) return;
  const dlg = $('#help'), main = $('#help .set-main'), k = b.dataset.show, t = SHOW[k], at = main.scrollTop, trip = helpAway = {}, seen = (el) => (el?.getClientRects().length ? el : $('#b-more'));
  const fly = (back) => {
    const r = seen($(SHOW[t.in || k].at)).getBoundingClientRect(), d = dlg.getBoundingClientRect(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const small = { transform: calm ? 'none' : `translate(${r.left + r.width / 2 - d.left - d.width / 2}px, ${r.top + r.height / 2 - d.top - d.height / 2}px) scale(.06)`, opacity: 0 }, big = { transform: 'none', opacity: 1 };
    const how = { duration: back ? 340 : 300, easing: back ? 'cubic-bezier(.2,.8,.25,1)' : 'cubic-bezier(.55,0,.8,.35)' };
    dlg.animate(back ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { ...how, pseudoElement: '::backdrop' });
    return dlg.animate(back ? [small, { opacity: 1, offset: 0.6 }, big] : [big, { opacity: 1, offset: 0.55 }, small], how).finished.catch(() => {});
  };
  try {
    await fly(false);
    if (!dlg.open) return;                         // Esc on the way
    dlg.close();
    const pane = $('#dlg-settings .set-tab.on')?.dataset.pane, tool = S.tool, view = [viewer.scrollTop, viewer.scrollLeft], opened = { org: !ORG.on, form: !FORM.on };
    const how = await showMe(k, name);
    if (how === 'stay' || helpAway !== trip) return;
    if (t.pane) { if ($('#dlg-settings').open) $('#dlg-settings').close(); if (pane) showSetPane(pane); }
    for (const [, , shut] of Object.values(SHOW_MENUS)) shut();
    if (opened.org && ORG.on) { closeOrganizer(); status(''); }         // nothing was touched in there: a click or key would have meant staying
    if (opened.form && FORM.on) { cancelFormMode(); status(''); if (S.tool !== tool) setTool(tool); }
    [viewer.scrollTop, viewer.scrollLeft] = view;
    if (how === 'esc' || document.querySelector('dialog[open]')) return;
    dlg.showModal(); main.scrollTop = at; b.focus({ preventScroll: true });
    await fly(true);
  } finally { helpAway = null; }
}
let showOff = () => {};
// The way to a button, one step after another: { el() → what to ring, open() → what clicking it would bring up }
function showSteps(k) {
  const t = SHOW[k], top = (key, open) => {
    const b = $(SHOW[key].at); if (b?.getClientRects().length) return [{ el: () => b, open }];
    const fold = () => $(`#more-menu [data-fold=${b?.id}]`);        // no room for it on the bar: it is in More ▾
    return [{ el: () => $('#b-more'), open: () => { if (!$('#more-menu').classList.contains('open')) toggleMoreMenu(); } }, { el: fold, open: async () => { closeMoreMenu(); await open?.(); } }];
  }, last = { el: () => $(t.at) };
  if (!t.in) return top(k);
  if (t.pane) {
    const tab = () => $(`#dlg-settings .set-tab[data-pane=${t.pane}]`), way = [...top('settings', openSettings), { el: tab, open: () => tab().click() }];
    return /set-tab/.test(t.at) ? way : [...way, last];
  }
  if (SHOW_MENUS[t.in]) { const [m, open] = SHOW_MENUS[t.in]; return [...top(t.in, () => { if (!$(m).classList.contains('open')) open(); }), last]; }
  if (t.in === 'pages' ? ORG.on && !CROP.on : FORM.on) return [last];
  return [...top(t.in, t.in === 'pages' ? openOrganizer : () => enterFormMode()), last];
}
async function showMe(k, name) {               // → 'stay' when you did something meanwhile, 'esc', or '' when it is over
  showOff();
  const t = SHOW[k], shown = (el) => (el?.getClientRects().length ? el : null), label = name(k).replace(' ▾', '');
  let steps = showSteps(k), note = '';
  const only = (text) => { steps = steps.slice(0, 1); note = text; };
  if (t.pdf && !S.pdf) {
    only(k === 'password' ? 'Open a PDF first: Add password is then at the bottom here.' : t.in ? `Open a PDF first. You'll find ${label} in here.` : 'Open a PDF first, then this works.');
    if (k === 'password') steps = [{ el: () => $('#statusbar') }];
  } else if (steps.length > 1 && (t.in === 'pages' || t.in === 'form')) {
    if (ORG.on || FORM.on) only(`Finish what you have open first (Done or Cancel), then click ${name(t.in)}`);
    else if (t.in === 'form' && (Object.keys(S.formVals).length || S.signed || S.lock)) only(`Click ${name(t.in)} first, then you'll see ${label}`);      // opening it would touch your answers, or raise a warning
  }
  const rings = [], many = steps.length > 1; let tip = null, how = null, onto = null, wake = () => {};
  const place = () => {
    for (const { el, ring } of rings) {
      const r = shown(el)?.getBoundingClientRect(), p = el.id === 'statusbar' ? 0 : 4, d = document.querySelector('dialog[open]');
      ring.hidden = !r || (d && !d.contains(el)); if (!r) continue;
      Object.assign(ring.style, { left: r.left - p + 'px', top: r.top - p + 'px', width: r.width + 2 * p + 'px', height: r.height + 2 * p + 'px' });
      if (tip) { const below = r.bottom + 14 + tip.offsetHeight < innerHeight; tip.style.left = clamp(r.left + Math.min(r.width, 200) / 2 - tip.offsetWidth / 2, 8, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (below ? r.bottom + 14 : r.top - 14 - tip.offsetHeight) + 'px'; }
    }
  };
  const used = (e) => {                          // clicking the step that glows goes on to the next; anything else means you want to stay
    if (e.type === 'keyup' && e.key !== 'Escape') return;
    if (e.type === 'pointerdown' && onto?.contains(e.target)) { onto.next = true; wake(); return; }
    how ??= e.key === 'Escape' ? 'esc' : 'stay'; wake();
  };
  const EVS = ['pointerdown', 'keydown', 'keyup', 'wheel'], look = setInterval(place, 120);
  showOff = () => { showOff = () => {}; how ??= 'stay'; wake(); };
  for (const ev of EVS) addEventListener(ev, used, true);
  let self = false;                              // you clicked your way there: Help stays away
  try {
    for (let i = 0; i < steps.length && !how; i++) {
      const st = steps[i], end = i === steps.length - 1; let el = null;
      for (let n = 0; n < 40 && !(el = shown(st.el())) && !how; n++) await sleep(50);
      if (!el || how) break;
      el.scrollIntoView({ block: 'nearest' });
      const ring = document.createElement('div'), host = el.closest('dialog[open]') || document.body; ring.className = 'showring' + (end ? ' last' : ''); if (many) ring.innerHTML = `<b>${i + 1}</b>`;
      rings.at(-1)?.ring.classList.add('past'); host.append(ring); rings.push({ el, ring });
      if (note) { tip = document.createElement('div'); tip.id = 'shownote'; tip.textContent = note; tip.setAttribute('role', 'status'); host.append(tip); }
      place();
      onto = end ? null : el; el.next = false;
      const t0 = performance.now(), long = end ? (note ? 4500 : 2600) : 1150;
      while (!how && !el.next && (performance.now() - t0 < long || (end && el.matches(':hover')))) {       // (the mouse on it: you may be about to click)
        await new Promise((r) => { wake = r; setTimeout(r, 100); });
        if (end && !shown(el)) { await sleep(250); break; }           // its menu closed; a key may have done that
      }
      onto = null;
      if (el.next) { self = true; await sleep(60); await new Promise((r) => { const up = () => { removeEventListener('pointerup', up, true); setTimeout(r, 80); }; addEventListener('pointerup', up, true); setTimeout(up, 700); }); }
      else if (!end && !how) await st.open();
    }
  } finally { showOff = () => {}; clearInterval(look); for (const r of rings) r.ring.remove(); tip?.remove(); for (const ev of EVS) removeEventListener(ev, used, true); }
  return how || (self ? 'stay' : '');
}


/* ============================== the Windows app's window ============================== */
if (SHELL) {
  qpShow(); qpPrinters();
  const qpSet = (c) => { saveJson(QP.KEY, { ...qpPref(), ...c }); qpShow(); };
  $('#set-qp-on').onchange = (e) => qpSet({ on: e.target.checked }); $('#set-qp-printer').onchange = (e) => qpSet({ printer: e.target.value });
  $('#b-settings').addEventListener('click', qpPrinters);
  const full = () => document.body.classList.toggle('win-full', outerWidth >= screen.availWidth && outerHeight >= screen.availHeight);
  addEventListener('resize', full); full();
  for (const [k, what] of [['.w-min', 'minimize'], ['.w-max', 'maximize'], ['.w-close', 'x']]) $('#tb-win ' + k).onclick = () => SHELL.call(what);
  // the X (or Alt+F4): pdFU asks about unsaved work itself
  let asking = false;
  SHELL.on('closing', async () => {
    SHELL.call('closing');                       // it was heard: no "isn't answering"
    if (asking) return;
    doneTyping();
    if (anyUnsaved()) {
      asking = true;
      const names = S.list.filter((e, i) => (i === S.listIdx ? S.dirty : e.stash)).map((e) => e.name);
      let go = await askUnsaved(names.length ? names : [S.fileName || 'This file']);
      if (go === 'save') { try { await (S.list.length ? saveAll() : save()); } catch (e) { console.warn(e); } if (anyUnsaved()) go = null; }      // not saved after all (cancelled): stay
      asking = false;
      if (!go) { SHELL.call('stay'); return; }
      S.restarting = true;
      if (!loadJson(KEEP_ON_LEAVE_KEY, false)) {
        try { localStorage.setItem(LEFT_PREFIX + SESSION, '1'); await dropDraft(); for (const e of S.list) if (e.stash) await dropDraft(draftKey(e)); } catch (e) { console.warn(e); }
      }
    } else if (DRAFT.written || DRAFT.busy) await dropDraft();
    SHELL.call('close');
  });
}
/* ============================== the app window's size ============================== */
// Edge sometimes opens the installed app at half size although it was closed filling the screen. pdFU remembers
// whether its window filled the screen, and if it did, stretches it back on start. (A web app can't ask Windows to
// maximize its window; this fills the screen the same way. Ignored where the browser doesn't allow it.)
const WIN_KEY = 'quickpdf.winFull.v1';
const appWindow = () => matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches;
const fillsScreen = () => outerWidth >= screen.availWidth - 16 && outerHeight >= screen.availHeight - 16;
if (appWindow()) {
  if (localStorage.getItem(WIN_KEY) === '1' && !fillsScreen()) {
    try { moveTo(screen.availLeft || 0, screen.availTop || 0); resizeTo(screen.availWidth, screen.availHeight); } catch (e) { /* not allowed here */ }
  }
  let winTimer;
  addEventListener('resize', () => { clearTimeout(winTimer); winTimer = setTimeout(() => localStorage.setItem(WIN_KEY, fillsScreen() ? '1' : '0'), 600); });
}
/* ============================== keys in the drop-down menus ============================== */
// Esc closes the open menu (and does nothing else), the arrow keys move through it, Enter or Space picks.
// Arrows go by where things are on screen, so menus with columns or a row of sizes work too.
const MENU_KEYS = [['#file-menu', '#b-file', () => closeFileMenu()], ['#more-menu', '#b-more', () => closeMoreMenu()], ['#shapes-menu', '#b-shapes', () => closeShapesMenu()], ['#hl-menu', '#b-hl', () => closeHlMenu()],
  ['#hide-menu', '#b-hide', () => closeHideMenu()], ['#sig-menu', '#b-sign', () => closeSigMenu()], ['#stamp-menu', '#b-stamp', () => closeStampMenu()],
  ['#toolmore-menu', '#b-toolmore', () => closeToolMore()], ['#zoom-menu', '#zoom-label', () => closeZoomMenu()], ['#ctx-menu', '', () => closeCtx()], ['#org-ins-menu', '.org-ins.open, #org-insert.open, #org-fit.open', () => closeOrgIns()]];
const openMenu = () => MENU_KEYS.find(([m]) => $(m).classList.contains('open'));
const menuItems = (m) => [...$(m).querySelectorAll('button, input')].filter((b) => !b.disabled && b.offsetParent !== null);
function menuStep(list, cur, key) {              // the item the arrow leads to
  if (key === 'Home') return list[0];
  if (key === 'End') return list[list.length - 1];
  if (!cur) return key === 'ArrowUp' ? list[list.length - 1] : list[0];
  const mid = (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, r: r.right, h: r.height }; };
  const c = mid(cur), all = list.filter((b) => b !== cur).map((b) => ({ b, ...mid(b) })), row = (o, y, h) => Math.abs(o.y - y) < Math.min(o.h, h) / 2;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const s = key === 'ArrowRight' ? 1 : -1, side = all.filter((o) => row(o, c.y, c.h) && (o.x - c.x) * s > 0).sort((a, b) => (a.x - b.x) * s);
    return side[0]?.b || cur;
  }
  const s = key === 'ArrowDown' ? 1 : -1, others = all.filter((o) => !row(o, c.y, c.h));
  if (!others.length) return cur;
  let next = others.filter((o) => (o.y - c.y) * s > 0);
  if (!next.length) next = others;                                      // past the end: around to the other end
  const first = next.reduce((a, b) => ((b.y - a.y) * s < 0 ? b : a));
  const off = (o) => Math.max(o.l - c.x, c.x - o.r, 0) * 1000 + Math.abs(o.x - c.x);
  return next.filter((o) => row(o, first.y, first.h)).reduce((a, b) => (off(b) < off(a) ? b : a)).b;
}
window.addEventListener('keydown', (e) => {
  const open = openMenu();
  if (!open || e.isComposing) return;
  const [m, btn, close] = open, menu = $(m), cur = menu.contains(document.activeElement) ? document.activeElement : null;
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopImmediatePropagation(); hideTip(); close();
    (S.pdf && !document.body.classList.contains('organizing') ? viewer : btn && document.querySelector(btn))?.focus({ preventScroll: true });
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // in a box: its own keys (arrows change a date), except Tab, and up and down out of a text box
  if (cur?.tagName === 'INPUT' && e.key !== 'Tab' && (cur.type === 'date' || !['ArrowUp', 'ArrowDown'].includes(e.key))) { if (cur.type === 'date') e.stopPropagation(); return; }
  if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || (e.key === 'Tab' && cur)) {
    e.preventDefault(); e.stopImmediatePropagation(); hideTip();
    const list = menuItems(m); if (!list.length) return;
    const to = e.key === 'Tab' ? list[(list.indexOf(cur) + (e.shiftKey ? -1 : 1) + list.length) % list.length] : menuStep(list.filter((b) => b.type !== 'date'), cur, e.key);      // (the date only by Tab or a click: an arrow would change it)
    to.focus({ focusVisible: true }); to.scrollIntoView({ block: 'nearest' });
  } else if (cur?.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const at = menuItems(m).indexOf(cur);
    cur.click();
    if (menu.classList.contains('open') && !menu.contains(document.activeElement)) menuItems(m)[at]?.focus({ focusVisible: true });   // a stamp size: the menu was drawn again
  }
}, true);

/* ============================== light and dark ============================== */
// Settings → Appearance: Automatic follows Windows (and changes with it), or always Light, or always Dark.
// The page's <head> already set the class before anything was drawn; this keeps it up to date.
const THEME_KEY = 'quickpdf-theme';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.getItem(THEME_KEY) || 'auto';
  const dark = t === 'dark' || (t === 'auto' && darkQuery.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.classList.toggle('light', !dark);
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--tstrip').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar || '#23272e');   // the installed app's window frame
  document.querySelectorAll('#set-theme button').forEach((b) => b.classList.toggle('on', b.dataset.theme === t));
  SHELL?.call('colour', { bar: bar || '#23272e', dark });
}
darkQuery.addEventListener('change', applyTheme);
$('#set-theme').onclick = (e) => {
  const b = e.target.closest('[data-theme]');
  if (!b) return;
  localStorage.setItem(THEME_KEY, b.dataset.theme);
  applyTheme();
};
// a double click: he yawns in his nightcap (Dark), or gives a thumbs-up in sunglasses (Light)
$('#set-theme').ondblclick = (e) => {
  const k = { dark: 'night', light: 'day' }[e.target.closest('[data-theme]')?.dataset.theme], el = k && $(`.egg.${k}`);
  if (!el || el.classList.contains('go')) return;
  for (const o of document.querySelectorAll('.egg.go')) o.classList.remove('go');
  el.classList.add('go'); clearTimeout(eggTimer); eggTimer = setTimeout(() => el.classList.remove('go'), k === 'night' ? 3700 : 3000);
};
let eggTimer = 0;
applyTheme();

/* ============================== privacy, credits, clear my data ============================== */
async function openInfo(which) {
  const d = $('#dlg-info');
  d.querySelector('h2').textContent = which === 'credits' ? 'Credits' : 'Privacy';
  $('#info-privacy').hidden = which === 'credits'; $('#info-credits').hidden = which !== 'credits';
  if (which === 'credits' && !$('#cr-list').firstChild) {
    await pageRead;
    const list = JSON.parse($('#credits-data').textContent);
    $('#cr-list').innerHTML = list.map((c) => `<details><summary title="Show the licence"><b>${esc(c.name)}</b><span class="cr-lic">${esc(c.lic)}</span><span class="cr-does">${esc(c.does)}. By ${esc(c.by)}.</span></summary><pre tabindex="0"></pre></details>`).join('');
    $('#cr-list').querySelectorAll('pre').forEach((p, i) => { p.textContent = list[i].text; });
  }
  d.showModal(); d.querySelector('.in-body').scrollTop = 0; d.querySelector('.in-body').focus();
}
for (const b of document.querySelectorAll('[data-info]')) b.onclick = () => openInfo(b.dataset.info);
$('#info-x').onclick = () => $('#dlg-info').close();
const clrBoxes = () => [...document.querySelectorAll('#clr-list input')], clrState = () => {
  const on = clrBoxes().filter((b) => b.checked).length, all = $('#clr-all');
  all.checked = on === clrBoxes().length; all.indeterminate = on > 0 && !all.checked; $('#clr-go').disabled = !on;
};
$('#clr-all').onchange = (e) => { clrBoxes().forEach((b) => { b.checked = e.target.checked; }); clrState(); };
$('#clr-list').onchange = clrState;
$('#clr-go').onclick = async () => {
  const on = clrBoxes().filter((b) => b.checked), what = on.map((b) => b.dataset.clr);
  let held = [];
  try { held = (await navigator.locks.query()).held.map((l) => l.name).filter((n) => n.startsWith('quickpdf-') && n !== 'quickpdf-' + SESSION); } catch (e) { /* older browser */ }
  if (held.length) { alert('Close the other pdFU windows first\n\nAnother pdFU window is open. It would write some of this back.'); return; }
  const r = await msgBox({ kind: 'danger', ok: 'Clear', cancel: 'Cancel',
    text: 'Clear this for good?\n\n' + on.map((b) => '• ' + b.parentNode.firstChild.nextSibling.textContent.trim()).join('\n') +
      `\n\nThis can't be undone.${what.some((w) => w === 'sigs' || w === 'stamps' || w === 'settings') ? ' To keep a copy, cancel and use Backup first.' : ''} pdFU then starts again${S.list.length ? ', and open files close' : ''}.` });
  if (!r.ok) return;
  if (anyUnsaved()) {
    const names = unsavedTabs().map((i) => (S.list[i] || i).name || S.fileName), go = await askUnsaved(names.length ? names : [S.fileName || 'This file'], 'Clear');
    if (go === 'save') await (S.list.length ? saveAll() : save());
    if (!go || (go === 'save' && anyUnsaved())) return;
  }
  try {
    clearTimeout(DRAFT.timer); await recentChain;
    const own = [draftKey(), ...S.list.filter((e) => e.stash).map(draftKey)];       // unsaved work just given up goes in any case
    const wipe = [...(what.includes('drafts') ? [DRAFT_STORE, DRAFT_BYTES] : []), ...(what.includes('recent') ? ['recent'] : []), ...(what.includes('folders') ? [IDB_STORE] : [])];
    if (wipe.length) await idbTx(wipe, 'readwrite', (tx) => wipe.forEach((n) => tx.objectStore(n).clear()));
    for (const k of own) await dropDraft(k);
    if (what.includes('sigs')) await lastSigDb('readwrite', (st) => st.clear());
    clearKeys(what); sessionStorage.setItem('quickpdf.cleared', JSON.stringify(what));
  } catch (e) { console.error(e); alert('Could not clear everything\n\n' + (e.message || e)); return; }
  S.restarting = true; location.reload();
};
if (justCleared) setTimeout(() => toast('✓ Cleared', 'pdFU no longer has it on this computer', 5000), 600);

/* ============================== backup ============================== */
// Signatures, stamps, presets and settings live only in this browser's storage. A backup is one file (.pdfu, JSON) the
// user keeps; with a password its contents are AES-256 encrypted. Not in it: what belongs to this browser alone
// (recent files, quick saving folders, drafts, window layout).
const BACKUP_KEY = 'quickpdf.backup.v1', BACKUP_REMIND_KEY = 'quickpdf.backupRemind.v1', BACKUP_APP = 'pdFU backup', BACKUP_ROUNDS = 600000;
const BACKUP_KEYS = [PAPER_KEY, SIG_KEY, STAMPS_KEY, STAMP_CUR_KEY, STAMP_SIZE_KEY, STAMP_SCOPE_KEY, HF_KEY, HF_PRESETS_KEY, WM_KEY, TEXT_STYLE_KEY, RADIUS_KEY, MARK_SIZE_KEY, HLW_KEY, FINDCOL_KEY,
  THEME_KEY, SOLO_KEY, RECENT_PREF_KEY, KEEP_ON_LEAVE_KEY, FOLDERS_NEVER_KEY, REDACT_OCR_KEY, SCRIPTS_KEY, DATE_FMT_KEY, AUTHOR_KEY, AUTHOR_ASKED_KEY, PRINT_NOTES_KEY, BACKUP_REMIND_KEY, STAMP_STATE_KEY];
const BACKUP_PLAIN = new Set([STAMP_CUR_KEY, STAMP_SIZE_KEY, THEME_KEY]);       // kept as plain text, the rest as JSON
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
// what a backup is really for, as one short number: tells whether anything was added or changed since the last one
function backupPrint() {
  const t = JSON.stringify([S.sigs.items.map((s) => [s.id, s.name, s.img || s.strokes]), S.stamps.map(({ h, w, ...d }) => d), hfPresets()]);
  let n = 0x811c9dc5; for (let i = 0; i < t.length; i++) n = Math.imul(n ^ t.charCodeAt(i), 0x01000193);
  return (n >>> 0).toString(36) + t.length;
}
async function backupKey(pw, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function makeBackup(pw = '') {
  const data = {};
  for (const k of BACKUP_KEYS) { const v = localStorage.getItem(k); if (v !== null) data[k] = v; }
  data[SIG_KEY] = JSON.stringify(S.sigs); data[STAMPS_KEY] = JSON.stringify(S.stamps);
  const out = { app: BACKUP_APP, v: 1, made: new Date().toISOString() };
  if (!pw) return JSON.stringify({ ...out, data });
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await backupKey(pw, salt, BACKUP_ROUNDS), new TextEncoder().encode(JSON.stringify(data)));
  return JSON.stringify({ ...out, locked: { salt: b64(salt), iv: b64(iv), rounds: BACKUP_ROUNDS, data: b64(new Uint8Array(sealed)) } });
}
// a backup file could come from anyone: only what pdFU itself stores is read, colours must be colours and pictures pictures
function backupClean(v, k = '', depth = 0) {
  if (typeof v === 'string') return /colou?r$/i.test(k) ? (/^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined) : /^(img|picData)$/.test(k) && !/^(data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]*|[\w-]{1,60})$/i.test(v) ? undefined : v;
  if (v === null || typeof v === 'number' || typeof v === 'boolean') return v;
  if (depth > 12) return undefined;
  if (Array.isArray(v)) return v.map((x) => backupClean(x, k, depth + 1)).filter((x) => x !== undefined);
  return Object.fromEntries(Object.entries(v).filter(([n]) => n !== '__proto__').map(([n, x]) => [n, backupClean(x, k === 'picData' ? 'img' : n, depth + 1)]).filter(([, x]) => x !== undefined));
}
function backupRead(data) {                      // { key: value } with only good values
  const out = {};
  for (const k of BACKUP_KEYS) {
    if (typeof data?.[k] !== 'string') continue;
    if (BACKUP_PLAIN.has(k)) { if (data[k].length < 80) out[k] = data[k]; continue; }
    try { out[k] = backupClean(JSON.parse(data[k])); } catch (e) { /* not readable: left out */ }
  }
  const sig = out[SIG_KEY], good = (l) => (Array.isArray(l) ? l.filter((x) => x && typeof x === 'object' && x.id) : []);
  if (SIG_KEY in out) out[SIG_KEY] = { fav: sig?.fav ?? null, items: good(sig?.items).filter((s) => +s.aspect > 0 && ((s.img?.startsWith('data:') && s.imgKey) || Array.isArray(s.strokes))) };
  if (STAMPS_KEY in out) { out[STAMPS_KEY] = good(out[STAMPS_KEY]).filter((s) => typeof s.main === 'string'); if (!out[STAMPS_KEY].length) delete out[STAMPS_KEY]; }
  if (HF_PRESETS_KEY in out && (!out[HF_PRESETS_KEY] || Array.isArray(out[HF_PRESETS_KEY]) || typeof out[HF_PRESETS_KEY] !== 'object')) delete out[HF_PRESETS_KEY];
  return out;
}
// Restore: signatures, stamps and presets are added to what's here (one that's in both takes the backup's version); settings are replaced
function backupApply(got) {
  const add = (bak, here) => { const ids = new Set(bak.map((x) => x.id)); return [...bak, ...here.filter((x) => !ids.has(x.id))]; };
  const next = { ...got };
  if (got[SIG_KEY]) { const items = add(got[SIG_KEY].items, S.sigs.items), fav = [got[SIG_KEY].fav, S.sigs.fav].find((f) => items.some((s) => s.id === f)); next[SIG_KEY] = { fav: fav ?? items[0]?.id ?? null, items }; }
  if (got[STAMPS_KEY]) next[STAMPS_KEY] = add(got[STAMPS_KEY], localStorage.getItem(STAMPS_KEY) === null ? [] : S.stamps);      // (the ready-made stamps, never touched here: only the backup's)
  if (got[HF_PRESETS_KEY]) next[HF_PRESETS_KEY] = { ...hfPresets(), ...got[HF_PRESETS_KEY] };
  const before = Object.keys(next).map((k) => [k, localStorage.getItem(k)]);
  try { for (const [k, v] of Object.entries(next)) localStorage.setItem(k, BACKUP_PLAIN.has(k) ? v : JSON.stringify(v)); }
  catch (e) {                                    // full: everything back as it was
    for (const [k] of before) localStorage.removeItem(k);
    for (const [k, v] of before) if (v !== null) localStorage.setItem(k, v);
    throw e;
  }
  S.stamps = loadStamps(); loadSigs(); updateStampButton();
  S.textStyle = loadTextStyle(); S.radius = loadJson(RADIUS_KEY, 0); S.hlWidth = loadJson(HLW_KEY, 12); findColour(loadJson(FINDCOL_KEY, null)); S.markSize = { ...STAMP_SIZE, ...loadJson(MARK_SIZE_KEY, {}) };
  applyTheme(); updateStyleBar(); renderRecent();
}
const backupDay = (iso) => { const d = new Date(iso); return isNaN(d) ? 'an unknown day' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); };
function renderBackupSetting() {
  const b = loadJson(BACKUP_KEY, null), el = $('#set-backup-when');
  el.innerHTML = !b?.at ? '<b>Not backed up yet.</b>' : `Last backup: <b>${esc(backupDay(b.at))}</b>. ${b.print === backupPrint() ? 'Nothing added or changed since.' : '<b>You have added or changed something since.</b>'}`;
  $('#set-backup-remind').checked = loadJson(BACKUP_REMIND_KEY, true) !== false;
}
$('#set-backup-remind').onchange = (e) => saveJson(BACKUP_REMIND_KEY, e.target.checked);
function openBackup() {
  $('#nudge').classList.remove('on');
  $('#bk-on').checked = false; $('#bk-pw').value = $('#bk-pw2').value = ''; backupLockShown();
  $('#dlg-backup').showModal(); $('#bk-ok').focus();
}
function backupLockShown() {
  const on = $('#bk-on').checked;
  $('#bk-fields').hidden = !on; $('#bk-err').textContent = '';
  $('#bk-note').innerHTML = on ? 'If you forget this password, the backup <b>can\'t be opened</b>. Nobody can reset it.' : S.sigs.items.length ? 'Without a password, anyone who gets this file could use your signatures.' : '';
}
$('#bk-on').onchange = () => { backupLockShown(); if ($('#bk-on').checked) $('#bk-pw').focus(); };
$('#set-backup').onclick = openBackup;
$('#bk-cancel').onclick = () => $('#dlg-backup').close();
for (const id of ['#bk-pw', '#bk-pw2']) $(id).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#bk-ok').click(); } };
$('#bk-ok').onclick = async () => {
  const lock = $('#bk-on').checked, pw = lock ? $('#bk-pw').value : '';
  if (lock && !pw) { $('#bk-err').textContent = 'Type a password, or untick the box.'; $('#bk-pw').focus(); return; }
  if (lock && pw !== $('#bk-pw2').value) { $('#bk-err').textContent = 'The two passwords are not the same.'; $('#bk-pw2').select(); return; }
  $('#bk-ok').disabled = true;
  try {
    const print = backupPrint(), text = await makeBackup(pw);
    const name = await saveBlob(new Blob([text], { type: 'application/octet-stream' }), `pdFU backup ${todayISO()}.pdfu`, 'pdFU backup', 'application/octet-stream', '.pdfu');
    if (!name) return;
    saveJson(BACKUP_KEY, { at: new Date().toISOString(), print });
    $('#dlg-backup').close(); renderBackupSetting();
    status(`Backed up: ${name}`, 6000); toast('Backed up', name, 3500);
  } catch (e) { alert('Could not make the backup:\n' + (e.message || e)); }
  finally { $('#bk-ok').disabled = false; }
};
$('#set-restore').onclick = () => $('#restore-input').click();
$('#restore-input').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await restoreBackup(f); };
async function restoreBackup(file) {
  let b = null;
  try { b = JSON.parse(await file.text()); } catch (e) { /* said below */ }
  if (b?.app !== BACKUP_APP || (!b.data && !b.locked)) { alert(`That file isn't a pdFU backup\n\nPick the file that Back up… saved. Its name ends in .pdfu.`); return false; }
  if (b.v !== 1) { alert('This backup is from a newer pdFU\n\nUpdate pdFU (close it and open it again), then try once more.'); return false; }
  let data = b.data;
  for (let err = ''; !data;) {
    const pw = await askPassword({ title: '🔒 Locked backup', ok: 'Open', err, text: 'Type the password you gave this backup.' });
    if (pw === null) return false;
    try {
      const L = b.locked, rounds = clamp(+L.rounds || 0, 1, 5000000);
      data = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(L.iv) }, await backupKey(pw, unb64(L.salt), rounds), unb64(L.data))));
    } catch (e) { err = 'That password didn\'t open it. If you are sure of the password, the file may be damaged.'; }
  }
  const got = backupRead(data), n = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;
  if (!Object.keys(got).length) { alert('There is nothing to restore in this backup.'); return false; }
  const what = `${n(got[SIG_KEY]?.items.length || 0, 'signature')}, ${n(got[STAMPS_KEY]?.length || 0, 'stamp')}, ${n(Object.keys(got[HF_PRESETS_KEY] || {}).length, 'header preset')} and settings`;
  if (!(await ask(`Restore this backup?\n\nFrom ${backupDay(b.made)}: ${what}.\n\nSignatures, stamps and presets that are only on this computer stay. If one is in both, the backup's version is used. Your settings are replaced by the ones in the backup.`, { ok: 'Restore' }))) return false;
  try { backupApply(got); }
  catch (e) { alert('Could not restore the backup:\n' + (e.name === 'QuotaExceededError' ? 'this browser\'s storage for pdFU is full. Delete signatures you no longer use, then try again. Nothing was changed.' : e.message || e)); return false; }
  if ($('#dlg-settings').open) { $('#dlg-settings').close(); await openSettings(); }
  await msgBox({ kind: 'ok', text: `Restored\n\n${what[0].toUpperCase() + what.slice(1)} are back.${SHELL ? '' : "\n\nQuick saving folders aren't in a backup: add them again in Settings → Saving."}` });
  return true;
}
// after a new or changed signature, stamp or preset: a small reminder in the corner, once each time pdFU is opened
let nudgeTimer = null;
function backupNudge(what) {
  if (S.nudged || loadJson(BACKUP_REMIND_KEY, true) === false || $('#update').classList.contains('on') || loadJson(BACKUP_KEY, null)?.print === backupPrint()) return;
  S.nudged = true;
  $('#nudge-text').textContent = `Your ${what} is only in this browser. Keep a backup?`;
  $('#nudge').classList.add('on');
  clearTimeout(nudgeTimer); nudgeTimer = setTimeout(() => $('#nudge').classList.remove('on'), 30000);
}
$('#nudge-go').onclick = openBackup;
$('#nudge-later').onclick = () => $('#nudge').classList.remove('on');
$('#nudge-never').onclick = () => { saveJson(BACKUP_REMIND_KEY, false); $('#nudge').classList.remove('on'); status('No more backup reminders. Settings → Backup turns them on again.', 6000); };

/* ============================== the installed app's title bar ============================== */
// In the installed app the browser can hand over its title bar (Window Controls Overlay): the strip with the everyday
// buttons and the tabs then is the title bar, next to the window's own buttons. In a browser tab it is just the top row.
function titleBarMode() {
  const wco = navigator.windowControlsOverlay;
  document.body.classList.toggle('wco', !!(wco && wco.visible));
}
navigator.windowControlsOverlay?.addEventListener('geometrychange', titleBarMode);
titleBarMode();
// Installed, with the browser's own title bar still showing (only the person can hide it): say what its ^ does. Installing
// moves the open page into the app's window without loading it again, so that moment is watched for too. Got it, or the ^
// itself, ends it for good; when it goes away by itself it shows again at the next start, three times in all
const TBTIP_KEY = 'quickpdf.titleBarTip.v1';
{
  const wco = navigator.windowControlsOverlay, tip = $('#tb-tip'), inApp = matchMedia('(display-mode: standalone)');
  let timer = 0;
  const seen = () => { const v = loadJson(TBTIP_KEY, 0); return v === true ? 3 : +v || 0; }, wanted = () => wco && !wco.visible && inApp.matches && seen() < 3;
  const look = () => {
    if (!wanted() || tip.classList.contains('on')) return;
    if (S.launching || document.hidden || document.querySelector('dialog[open]') || $('#busy').classList.contains('on')) { timer = setTimeout(look, 1500); return; }
    saveJson(TBTIP_KEY, seen() + 1);
    tip.classList.add('on'); timer = setTimeout(() => tip.classList.remove('on'), 20000);
  };
  const soon = () => { if (wanted() && !tip.classList.contains('on')) { clearTimeout(timer); timer = setTimeout(look, 2500); } };
  $('#tb-tip button').onclick = () => { tip.classList.remove('on'); saveJson(TBTIP_KEY, 3); };
  wco?.addEventListener('geometrychange', () => { if (wco.visible) { if (tip.classList.contains('on')) saveJson(TBTIP_KEY, 3); tip.classList.remove('on'); } });
  inApp.addEventListener?.('change', soon);
  window.addEventListener('appinstalled', () => { localStorage.removeItem(TBTIP_KEY); soon(); });      // installed (again): from the start
  soon();
}

/* ============================== installed app (web address only) ============================== */
// Only runs when pdFU is served from its web address; the single-file version skips all of this.
const IS_WEB = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const APP_VERSION = document.querySelector('meta[name="app-version"]')?.content || '';

async function setupInstalledApp() {
  if (!IS_WEB || !('serviceWorker' in navigator)) return;
  let reg;
  try { reg = await navigator.serviceWorker.register('sw.js'); }
  catch (e) { console.warn('Offline support is not available:', e); return; }

  const offer = (worker) => {
    const bar = $('#update');
    bar.classList.add('on');
    $('#update-later').onclick = () => bar.classList.remove('on');
    $('#update-go').onclick = async () => {
      if (anyUnsaved()) {
        const names = unsavedTabs().map((i) => (S.list[i] || i).name || S.fileName);
        const go = await askUnsaved(names.length ? names : [S.fileName || 'This file'], 'Restart');
        if (go === 'save') await (S.list.length ? saveAll() : save());
        if (!go || (go === 'save' && anyUnsaved())) return;
      }
      S.restarting = true;
      worker.postMessage('skip-waiting');
    };
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (S.restarting) location.reload(); });
  if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
    });
  });
  // Look for a new version now and then while the app stays open.
  // (only a tiny file is fetched; the app itself downloads only when there really is a new version)
  let lastCheck = Date.now();
  const check = () => { if (Date.now() - lastCheck < 60 * 1000) return; lastCheck = Date.now(); reg.update().catch(() => {}); };
  setInterval(check, 15 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.addEventListener('focus', check);          // clicking back into pdFU
}

/* ============================== start ============================== */
// Files opened from Explorer ("Open with pdFU", or as the default PDF app). Listen straight away,
// so the file is read while the PDF engine starts and the start card is never shown for it.
let libsReady = null;
function listenForLaunchFiles() {
  if (!('launchQueue' in window)) return;
  const take = (params) => {
    const files = (params.files || []).filter((h) => h.kind === 'file');
    if (files.length) { LAUNCH.wait.push(...files); countLaunch(files); takeLaunched(); }
  };
  window.launchQueue.setConsumer(take);
  (window.__launched || []).splice(0).forEach(take);      // those that came before the app was read (top of the page)
}
// One window for every file (launch_handler in the manifest). Windows can hand over ten selected files as ten
// launches a moment apart, so they queue: the first one shows, the ones right behind it become tabs next to it.
const LAUNCH = { wait: [], busy: false, last: 0, names: [], timer: 0, at: 0 };
// Edge on Windows can hand over the same file once for every file selected. Nothing in pdFU can know the others, so say so
function countLaunch(files) {
  if (Date.now() - LAUNCH.at > 8000) LAUNCH.names = [];      // a new lot (a slow computer can take seconds between two)
  LAUNCH.at = Date.now();
  LAUNCH.names.push(...files.map((f) => f.name));
  clearTimeout(LAUNCH.timer);
  LAUNCH.timer = setTimeout(() => {
    const all = LAUNCH.names, one = new Set(all).size === 1;
    if (all.length > 1 && one) {
      toast(`${BR} sent the same file ${all.length} times`, `${br} leaves out the others you selected`, 20000, true);
      const b = document.createElement('button'); b.id = 'toast-rest'; b.textContent = 'Open the others…'; b.title = 'Opens the same folder: Ctrl+A picks every PDF, Ctrl+click picks some';
      b.onclick = () => { clearTimeout(toastTimer); $('#toast').classList.remove('on'); openDialog(); };
      $('#toast').append(b);
    }
    else if (all.length > 1 && S.pdf) status(`${all.length} files from Windows, now in tabs`, 6000);
  }, 1800);
}
async function takeLaunched() {
  if (LAUNCH.busy) return;
  LAUNCH.busy = S.launching = true;
  hideSplash();
  try {
    if (!S.pdf) busy(true, 'Opening…');
    try { await libsReady; } finally { if (!S.pdf) busy(false); }
    while (LAUNCH.wait.length) {
      const files = LAUNCH.wait.splice(0), burst = Date.now() - LAUNCH.last < 1500;
      try { await addEntries(files.map((h) => ({ handle: h, name: h.name })), false, burst || inTheMiddle()); }
      catch (e) { console.error(e); alert('Could not open that file:\n' + e.message); }
      LAUNCH.last = Date.now();
    }
  } catch (e) { console.error(e); alert('Could not open that file:\n' + e.message); }
  finally { LAUNCH.busy = S.launching = false; if (!S.pdf) showSplash(); }
}
// a window, the Pages view or Make form is open for this PDF: it must stay the one showing
const inTheMiddle = () => !!S.pdf && (FORM.on || document.body.classList.contains('organizing') || !!document.querySelector('dialog[open]') || $('#busy').classList.contains('on'));
/* ============================== several files in one window ============================== */
// Opening several PDFs at once (Explorer, Open dialog, drag and drop) puts them in one list; the bottom
// bar switches between them. Each switch re-reads the file, so a file saved earlier shows its signature.
S.list = []; S.listIdx = -1;
// Each tab keeps its unsaved work: leaving a tab with changes puts its state aside in memory (and its recovery
// copy stays under the tab's own key); coming back opens the clean PDF again and puts the work back on it.
async function stashCurrent() {
  doneTyping();                                  // words still being typed count as changes
  const e = S.list[S.listIdx];
  if (!e || !S.dirty || !S.pdf) return;
  clearTimeout(DRAFT.timer);
  await writeDraft();                              // its recovery copy is up to date before it is put aside
  e.stash = { bytes: S.baseBytes, name: S.fileName, handle: S.fileHandle, lock: S.lock, items: S.items, hf: S.hf, wm: S.wm,
              form: { ...S.formVals }, fill: Object.fromEntries(Object.keys(S.formVals).map((id) => [id, S.pdf.annotationStorage.getRawValue(id) || { value: S.formVals[id] }])), bm: S.bm, bmTouched: S.bmTouched, undo: S.undo, redo: S.redo, nextId: S.nextId,
              page: currentPage(), zoom: S.zoom, signedOk: S.signedOk, redactOk: S.redactOk, disk: S.disk, pictures: S.fromPictures, drafted: DRAFT.written };
  S.dirty = false;
  DRAFT.written = false; DRAFT.bytes = null;       // the next tab's copy starts fresh
}
// While a tab opens, closes or is saved its place in the row is in use: moving tabs waits for that
let tabBusy = 0;
async function whileBusy(f) { tabBusy++; try { return await f(); } finally { tabBusy--; } }
const openEntry = (i) => whileBusy(() => openEntryAt(i));
async function openEntryAt(i) {
  const e = S.list[i];
  if (!e) return false;
  if (FORM.on) { toast('Finish the form first', 'Done or Cancel at the top right', 4000); return false; }
  const here = S.list[S.listIdx], pdf = S.pdf;
  if (i !== S.listIdx) await stashCurrent();
  // It didn't open (no password, damaged, gone): the tab you were on carries on as it was, unsaved work and all
  const back = async () => {
    S.listIdx = S.list.indexOf(here);
    if (here && here !== e) {
      if (S.pdf !== pdf) { const at = S.listIdx; S.listIdx = -1; await openEntryAt(at); }       // it got as far as closing yours: open that again
      else if (here.stash) { S.dirty = true; DRAFT.written = here.stash.drafted; here.stash = null; updateTitle(); }
    }
    updateFileSwitcher();
    return false;
  };
  const st = e.stash;
  let file;
  try { file = st ? new File([st.bytes], st.name || e.name, { type: 'application/pdf' }) : e.kept ? e.kept.file : e.handle ? await e.handle.getFile() : e.file; }
  catch (err) { alert(`Could not open ${e.name}:\n${err.message}`); return back(); }
  S.fromPictures = st ? 0 : e.pictures || 0;
  S.listIdx = i;                                   // (the recovery copy is written under this tab's key from now on)
  const ok = await openFile(file, st ? st.handle : e.handle || null);
  if (!ok) return back();
  if (!st && e.kept) S.disk = e.kept.disk;
  if (st) {
    e.stash = null;
    Object.assign(S, { fileName: st.name, fileHandle: st.handle, lock: st.lock, items: st.items, hf: st.hf, wm: st.wm, undo: st.undo, redo: st.redo, disk: st.disk,
                       nextId: st.nextId, selected: new Set(), fromPictures: st.pictures });
    if (st.bmTouched) { S.bm = st.bm; S.bmTouched = true; bmUid = Math.max(bmUid, ...[...bmWalk()].map(([b]) => b.id)); }
    renderBookmarks();
    await loadFormFields(st.form);
    S.dirty = true; DRAFT.written = st.drafted; DRAFT.bytes = null;
    setTimeout(() => { if (S.list[S.listIdx] === e) { S.signedOk = st.signedOk; S.redactOk = st.redactOk; } }, 1500);   // after the signature check resets them
    if (st.zoom && st.zoom !== S.zoom) setZoom(st.zoom);
    showLock(); renderAllAnnots(); updateTitle(); updateButtons();
    goToPage(Math.min(st.page || 0, S.pages.length - 1));
    scheduleDraft();
  }
  updateFileSwitcher();
  return ok;
}
async function openFiles(entries, made = false) {          // a new list replaces the old one
  doneTyping();                                  // a text box or comment still being typed in is unsaved work too
  if (!made) entries = await picturesToPdfs(entries);
  if (!entries.length) return;
  if (anyUnsaved()) return addEntries(entries, true);   // unsaved work stays: the files open as more tabs
  S.list = entries.map((e) => ({ ...e, saved: false })); S.listIdx = -1;
  await openEntry(0);
}
async function addEntries(entries, made = false, behind = false) {   // add to this window's files (Explorer, the + tab); behind: as tabs only
  if (S.editor) commitEditor();
  if (!made) entries = await picturesToPdfs(entries);
  if (!entries.length) return;
  if (!S.pdf) return openFiles(entries, true);
  // a file is already open: add the new files to this window's list (skipping ones already there)
  const fresh = []; let there = -1;
  for (const e of entries) {
    let dup = false;
    if (e.handle) for (const o of [...S.list, ...fresh]) if (o.handle && (await o.handle.isSameEntry(e.handle).catch(() => false))) { dup = true; there = S.list.indexOf(o); break; }
    if (!dup) fresh.push({ ...e, saved: false });
  }
  if (!S.list.length && S.pdf) {
    if (DRAFT.written) { clearTimeout(DRAFT.timer); await dropDraft(SESSION); }   // its recovery copy moves to the tab's key
    S.list = [{ handle: S.fileHandle, name: S.fileName, saved: false }], S.listIdx = 0;
    if (S.dirty) await writeDraft();
  }
  const firstNew = S.list.length;
  S.list.push(...fresh);
  updateFileSwitcher();
  if (behind) { if (fresh.length && inTheMiddle()) toast(`${fresh.length === 1 ? fresh[0].name + ' is' : fresh.length + ' files are'} in a new tab`, 'finish here first, then click it', 4000); return; }
  if (!fresh.length) { if (there >= 0 && there !== S.listIdx) await openEntry(there); return; }   // already open: show its tab
  await openEntry(firstNew);                                  // straight to the new file (unsaved work stays in its tab)
}
function nextFile(dir = 1) {
  if (S.list.length < 2) return;
  const i = S.listIdx + dir;
  if (i >= 0 && i < S.list.length) openEntry(i);
}
function updateFileSwitcher() {             // the file tabs
  const n = S.list.length, el = $('#tabs');
  if (!S.pdf || !n) { el.innerHTML = ''; return; }
  const at = $('#tablist')?.scrollLeft || 0, arrow = (d, n, pts) => `<button class="tab-go" data-go="${d}" title="${n}" aria-label="${n}"><svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${pts}"/></svg></button>`;
  el.innerHTML = arrow(-1, 'Earlier tabs', 'M7.5 2.5L4 6l3.5 3.5') + '<div id="tablist">' + S.list.map((e, i) => {
    const cur = i === S.listIdx, mark = (cur ? S.dirty : !!e.stash) ? '<span class="dot" title="Unsaved changes">●</span>' : e.saved ? '<span class="tk" title="Saved">✓</span>' : '';
    const base = e.name.replace(/\.pdf$/i, ''), cut = Math.max(0, base.length - 7);   // shorten in the middle: the end of a name tells files apart
    return `<div class="tab${cur ? ' cur' : ''}" data-i="${i}" role="tab" title="${esc(e.name)}">${mark}` +
           `<span class="nm"><span class="h">${esc(base.slice(0, cut))}</span><span class="t">${esc(base.slice(cut))}</span></span>` +
           `<button class="x" data-close="${i}" title="Close this file (middle-click a tab also closes it)"><svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M1 1l8 8M9 1L1 9"/></svg></button></div>`;
  }).join('') + '</div>' + arrow(1, 'More tabs', 'M4.5 2.5L8 6l-3.5 3.5') + `<button class="add" id="tab-add" title="Open more PDFs here, next to these (you can select several)" aria-label="Open more PDFs"><svg viewBox="0 0 12 12" width="12" height="12"><path d="M6 1.5v9M1.5 6h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button>` +
    (unsavedTabs().length > 1 ? `<button class="saveall" id="tab-saveall" title="Save every file with unsaved changes, one after another (Ctrl+Alt+S)">Save all (${unsavedTabs().length})</button>` : '');
  const list = $('#tablist');
  list.scrollLeft = at;
  list.onscroll = tabArrows;
  list.onwheel = (e) => { if (e.ctrlKey || list.scrollWidth <= list.clientWidth) return; e.preventDefault(); list.scrollLeft += e.deltaY || e.deltaX; };
  el.querySelectorAll('.tab-go').forEach((b) => (b.onclick = () => list.scrollBy({ left: b.dataset.go * Math.max(112, list.clientWidth * 0.75), behavior: 'smooth' })));
  keepTab();
}
// More tabs than fit: an arrow at each end, and the current tab in view with part of the next one showing. Only when
// the tab or the room changed, so looking along the row with the arrows isn't undone by the next edit
let tabsSeen = '';
function keepTab() {
  const list = $('#tablist'), cur = list?.querySelector('.tab.cur');
  if (!cur) return;
  const el = $('#tabs'), x = list.scrollLeft;
  el.classList.remove('over');
  el.classList.toggle('over', list.scrollWidth > list.clientWidth + 1);
  list.scrollLeft = x;                          // measuring without the arrows can nudge it
  const seen = [cur.dataset.i, list.children.length, list.clientWidth].join();
  if (seen !== tabsSeen) {
    tabsSeen = seen;
    const l = cur.offsetLeft - list.firstElementChild.offsetLeft, peek = Math.max(0, Math.min(34, (list.clientWidth - cur.offsetWidth) / 2));
    if (l - peek < list.scrollLeft) list.scrollLeft = l - peek;
    else if (l + cur.offsetWidth + peek > list.scrollLeft + list.clientWidth) list.scrollLeft = l + cur.offsetWidth + peek - list.clientWidth;
  }
  tabArrows();
}
function tabArrows() {                          // which sides have more: that arrow works and that edge fades
  const list = $('#tablist'), l = list.scrollLeft > 1, r = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
  list.classList.toggle('more-l', l); list.classList.toggle('more-r', r);
  const [a, b] = document.querySelectorAll('#tabs .tab-go');
  a.disabled = !l; b.disabled = !r;
}
// the tabs with unsaved changes (the one showing, and others kept aside)
const unsavedTabs = () => S.list.map((e, i) => i).filter((i) => (i === S.listIdx ? S.dirty : !!S.list[i].stash));
// Save all: each file with unsaved changes in turn, then back to the one you were on. A file never saved before
// asks where (Save as); stops if one isn't saved (cancelled or not allowed)
const saveAll = () => whileBusy(saveAllTabs);
async function saveAllTabs() {
  doneTyping();
  const todo = unsavedTabs();
  if (!todo.length) { status('Nothing to save: every file is saved.', 4000); return; }
  const back = S.listIdx;
  let done = 0;
  for (const i of todo) {
    if (i !== S.listIdx) { await openEntry(i); if (S.listIdx !== i) break; }
    await save();
    if (S.dirty) break;
    done++;
  }
  const left = unsavedTabs().length;
  if (!left && back !== S.listIdx && S.list[back]) await openEntry(back);
  if (left) status(`Saved ${done} of ${todo.length} files. ${S.fileName} isn't saved: Save all again for the rest.`, 9000);
  else toast('✓ All saved', `${done} file${done === 1 ? '' : 's'}`);
}
const closeListFile = (i) => whileBusy(() => closeTabAt(i));
async function closeTabAt(i) {
  const e = S.list[i];
  if (!e) return;
  if (i === S.listIdx) {
    doneTyping();
    if (S.dirty) {
      const go = await askUnsaved([e.name]);
      if (go === 'save') await save();
      if (!go || S.list[S.listIdx] !== e || (go === 'save' && S.dirty)) return;
    }
    if (S.dirty) { clearTimeout(DRAFT.timer); await dropDraft(); }
    S.dirty = false;
    S.list.splice(i, 1);
    if (!S.list.length) { closeDocument(); return; }
    S.listIdx = -1;
    const next = S.list[Math.min(i, S.list.length - 1)];      // if that one doesn't open, another; if none does, the start screen
    for (const t of [next, ...S.list.filter((x) => x !== next)]) if (await openEntry(S.list.indexOf(t))) return;
    if (!S.list.some((t) => t.stash)) closeDocument();
  } else {
    if (e.stash) {
      const go = await askUnsaved([e.name]), here = S.list[S.listIdx];
      if (!go) return;
      if (go === 'save') {                         // it is shown while it is saved, then back to the tab you were on
        await openEntry(S.list.indexOf(e));
        if (S.list[S.listIdx] === e) await save();
        if (S.list[S.listIdx] !== e || S.dirty) return;
        await openEntry(S.list.indexOf(here));
      }
      i = S.list.indexOf(e);
      if (i < 0) return;
    }
    if (e.stash) dropDraft(draftKey(e));
    S.list.splice(i, 1);
    if (i < S.listIdx) S.listIdx--;
    updateFileSwitcher();
  }
}
function closeDocument() {                    // the last tab was closed: back to the start screen
  stopScripts();
  ++S.docToken;
  if (S.editor) commitEditor();
  thumbObserver?.disconnect(); thumbQueue.clear(); thumbsEl.innerHTML = ''; textQueue.clear();
  if (S.pdf) closeDoc(S.pdf);
  if (NOTE) closeNote(true);
  closeFind();
  if (FORM.on) { FORM.on = false; document.body.classList.remove('form-mode'); }
  bmSel = bmCur = null;
  Object.assign(S, { bm: [], bmTouched: false, lock: null, signed: null, fields: new Map(), fieldById: new Map(), formVals: {}, pdf: null, pages: [], baseBytes: null, fileName: null, fileHandle: null, disk: null, items: [], others: [], undo: [], redo: [],
                     dirty: false, selected: new Set(), list: [], listIdx: -1 });
  pagesEl.innerHTML = '';
  document.body.classList.remove('thumbs-on');
  $('#pagenav').classList.remove('on');
  $('#empty').style.display = '';
  showSplash();
  updateTitle(); updateButtons(); updateFileSwitcher(); showSigned(); showLock();
  status('Ready.');
}
$('#tabs').addEventListener('click', (e) => {
  if (e.target.closest('#tab-add')) { openDialog(); return; }
  if (e.target.closest('#tab-saveall')) { saveAll(); return; }
  const x = e.target.closest('[data-close]');
  if (x) { closeListFile(+x.dataset.close); return; }
  const t = e.target.closest('.tab');
  if (t && +t.dataset.i !== S.listIdx) openEntry(+t.dataset.i);
});
// Drag a tab along the row to move it (Ctrl+Shift+PgUp / PgDn does the same for the open one)
function moveTab(from, to) {
  const n = S.list.length, open = S.list[S.listIdx], list = $('#tablist');
  if (tabBusy || from === to || !S.list[from] || to < 0 || to >= n) return false;
  const x = list.scrollLeft;
  S.list.splice(to, 0, S.list.splice(from, 1)[0]);
  S.listIdx = S.list.indexOf(open);
  updateFileSwitcher();
  if (from !== S.listIdx && to !== S.listIdx) { $('#tablist').scrollLeft = x; tabArrows(); }       // another tab: the row stays where you were looking
  return true;
}
{ let d = null;
  const stop = (drop) => {
    const g = d; d = null; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', esc, true); removeEventListener('blur', cancel);
    if (!g?.on) return;
    cancelAnimationFrame(g.raf); g.list.classList.remove('dragging');
    for (const t of g.tabs) { t.style.transform = ''; t.classList.remove('held'); }
    addEventListener('click', swallow, true); setTimeout(() => removeEventListener('click', swallow, true), 0);      // letting go isn't a click on the tab
    if (drop && g.list.isConnected) moveTab(g.from, g.to);
  };
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  const up = (e) => { if (e.pointerId === d?.id) stop(true); }, cancel = () => stop(false);
  const esc = (e) => { if (e.key === 'Escape' && d?.on) { e.preventDefault(); e.stopImmediatePropagation(); stop(false); } };
  const place = () => {
    const { list, tabs, box, from } = d, me = box[from], last = box[box.length - 1];
    const by = clamp(d.now - d.x + list.scrollLeft - d.scroll, box[0].l - me.l, last.r - me.r), l = me.l + by, r = me.r + by, mid = (b) => (b.l + b.r) / 2;
    let to = from;
    while (to < box.length - 1 && r > mid(box[to + 1])) to++;
    while (to > 0 && l < mid(box[to - 1])) to--;
    d.to = to;
    tabs.forEach((t, i) => { t.style.transform = `translateX(${i === from ? by : i > from && i <= to ? -(me.r - me.l + 2) : i < from && i >= to ? me.r - me.l + 2 : 0}px)`; });
  };
  const edge = () => {                             // held near an end of a long row: it moves along
    const v = d.list.getBoundingClientRect(), go = d.now < v.left + 26 ? -7 : d.now > v.right - 26 ? 7 : 0;
    if (go && d.list.scrollWidth > d.list.clientWidth + 1) { const was = d.list.scrollLeft; d.list.scrollLeft += go; if (d.list.scrollLeft !== was) place(); }
    d.raf = requestAnimationFrame(edge);
  };
  const move = (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.list.isConnected) { stop(false); return; }                 // the row was drawn again (a file opened or closed)
    d.now = e.clientX;
    if (!d.on) {
      if (Math.abs(d.now - d.x) < 6) return;
      d.on = true; d.scroll = d.list.scrollLeft; d.tabs = [...d.list.children];
      d.box = d.tabs.map((t) => { const r = t.getBoundingClientRect(); return { l: r.left, r: r.right }; });
      d.list.classList.add('dragging'); d.tabs[d.from].classList.add('held'); $('#ttip').classList.remove('on');
      try { $('#tabs').setPointerCapture(d.id); } catch (err) { /* let go already */ }
      d.raf = requestAnimationFrame(edge);
    }
    place();
  };
  $('#tabs').addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.tab');
    if (!t || e.button || e.target.closest('.x') || e.pointerType === 'touch' || S.list.length < 2) return;            // (a finger scrolls the row)
    if (d) stop(false);
    d = { id: e.pointerId, x: e.clientX, now: e.clientX, from: +t.dataset.i, to: +t.dataset.i, list: $('#tablist') };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true); addEventListener('blur', cancel);
  });
}
$('#tabs').addEventListener('wheel', (e) => {     // the mouse wheel scrolls the tabs sideways
  const list = e.target.closest('#tablist');
  if (!list || list.scrollWidth <= list.clientWidth || e.ctrlKey) return;
  e.preventDefault();
  list.scrollLeft += e.deltaY || e.deltaX;
}, { passive: false });
$('#tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('.tab'); if (t && e.button === 1) { e.preventDefault(); closeListFile(+t.dataset.i); } });
$('#tabs').addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });   // no autoscroll on middle-click
function markListSaved() {                  // called after a save: tick it off, follow a Save as
  const e = S.list[S.listIdx];
  if (!e) return;
  e.saved = true; e.kept = null;
  if (S.fileHandle && e.handle !== S.fileHandle) { e.handle = S.fileHandle; e.file = null; }
  e.name = S.fileName || e.name;
  updateFileSwitcher();
}

function showSplash() { if (!S.pdf && !S.launching) { $('#empty').classList.add('show'); renderRecent(); } }
// The little page in the bottom left corner: only where the card is clear of him
function startRoom() {
  const e = $('#empty'), c = $('#empty .card'); if (!e.clientWidth) return;
  e.classList.toggle('nopeek', e.clientHeight < 240 || ((e.clientWidth - c.offsetWidth) / 2 < 250 && (e.clientHeight - c.offsetHeight) / 2 < 112));
}
$('#empty .pal').onclick = () => { const c = $('#empty').classList; if (c.contains('hi')) return; c.add('hi'); setTimeout(() => c.remove('hi'), 1900); };
{ const o = new ResizeObserver(startRoom); o.observe($('#empty')); o.observe($('#empty .card')); }
function hideSplash() { $('#empty').classList.remove('show'); }

(async function start() {
  buildToolbar();
  updateStampButton();
  setTool('select');
  updateButtons();
  S.stamps = loadStamps();
  loadSigs();
  updateStampButton();
  status('Loading…');
  libsReady = Promise.all([loadLibraries(), loadStampFonts()]);
  libsReady.catch(() => {});
  listenForLaunchFiles();
  // The start card shows straight away, while the PDF engine loads. In the installed app a file may be on its
  // way from Windows: give it a moment, so the card doesn't flash before that file.
  const app = !!SHELL || window.matchMedia?.('(display-mode: standalone)').matches;
  if (app) setTimeout(showSplash, 150); else showSplash();
  try {
    await libsReady;
    status('Ready. Open a PDF (Ctrl+O) or drag one onto the window.');
    setupInstalledApp();
    setTimeout(offerRecovery, 400);
  } catch (e) {
    console.error(e);
    status('Could not start: ' + e.message);
    alert('pdFU could not start in this browser:\n' + e.message + '\n\nPlease use a current version of Edge or Chrome.');
  }
})();
// exposed for automated tests
window.QuickPDF = { refreshSigs: () => refreshSigSelect(), forgetLastSig: () => { sigLast = null; }, SCRIPT, scanLines, pageLines, detectPageFields, tabOrderOf, tabMode, rebuildPages, sizedEntry, croppedEntry, ORG, CROP, addBookmark, readOutline, writeOutline, bmFind, bmMove, bmDelete, protect, unlockPdf, FORM, enterFormMode, applyFormMode, cancelFormMode, FIND, offerRecovery, writeDraft, leftDrafts, currentBytes, docParams, backupRead, menuItems, stampParts, stampLayout, S, APP_VERSION, openFile, buildPdf, changed, bbox, goToPage, setTool, setZoom, useFavourite, openFiles, nextFile, addLaunchedFiles: (hs) => addEntries(hs.map((h) => ({ handle: h, name: h.name }))), closeListFile, addFolder, loadFolders, save };

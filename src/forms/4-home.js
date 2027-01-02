/* ---------- the first page: pick a form ---------- */
const formBy = (id) => EF.forms.find((f) => f.id === id), ago = (ms) => { const m = (Date.now() - ms) / 60000; return m < 2 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 && new Date(ms).getDate() === new Date().getDate() ? `${Math.round(m / 60)} h ago` : dateIn('mmm d', isoOf(new Date(ms))); };
const locked = () => !!cfg().lock;
function jobName(f, job) { const m = mainSec(f), x = m && nameField(m), n = fieldsOf(f).find((q) => q.type === 'next'), who = x ? textOf(f, job, x) : '', no = n ? textOf(f, job, n) : ''; return [no, who].filter(Boolean).join(' · ') || fieldsOf(f).map((q) => (q.type === 'text' && !q.auto ? textOf(f, job, q) : '')).find(Boolean) || ''; }
function goHome(tab = EF.tab) { EF.view = 'home'; EF.tab = tab; EF.q = ''; noNote(); EF.form = EF.job = null; EF.el.classList.remove('see'); drawHome(); if (tab === 'forms') setTimeout(() => { if (innerWidth > 900 && EF.view === 'home') $e('.ef-find input')?.focus(); }, 30); }
function drawHome(stay = false) {
  const t = EF.tab, n = EF.forms.length;
  top(head('Easy forms', '', `${n || EF.past.length || EF.lists.length ? segs('tab', [['forms', 'Forms'], ['past', 'Past forms'], ['lists', 'Lists']], t) : ''}<button type="button" class="i" data-a="homemenu" title="More: copy to another computer, backups, lock the layout" aria-label="More">${I.gear}</button>`, false));
  main(`<div class="ef-home">${t === 'forms' ? formsPage() : t === 'past' ? pastPage() : listsPage()}</div>`, stay); if (t === 'past') drawPast(); if (t === 'lists') drawRows();
}
A.tab = (b) => { EF.tab = b.dataset.k; EF.q = ''; noNote(); drawHome(); };
const thumb = (f) => `<span class="ef-th">${f.thumb ? `<img src="${f.thumb}" alt="" draggable="false">` : ''}</span>`;
// the order of the forms: by name, the one used last first, or as they were dragged
const SORTS = [['', 'Last used'], ['name', 'Name'], ['own', 'Custom order']], ownSort = () => cfg().sort === 'own' && EF.forms.length > 1 && !locked();
function sorted() {
  const l = [...EF.forms], how = cfg().sort || '', own = cfg().order || [], at = (f) => { const i = own.indexOf(f.id); return i < 0 ? 1e9 : i; };
  return l.sort((a, b) => (how === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) : how === 'own' ? at(a) - at(b) : (b.last || 0) - (a.last || 0) || (b.used || 0) - (a.used || 0)) || a.made - b.made);
}
const keepOrder = () => saveCfg({ order: $$e('.ef-card[data-form]').map((n) => n.dataset.form) });
function homeDown(e) {                             // a form dragged to its place
  const c = ownSort() && !e.button && e.target.closest('.ef-card[data-form]'), g = e.target.closest('.grip'); if (!c || e.target.closest('.i:not(.grip), .ed') || (e.pointerType !== 'mouse' && !g)) return; const box = c.parentNode; let on = false;
  const move = (ev) => {
    if (!on && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return; if (!on) { on = true; c.classList.add('drag'); } ev.preventDefault();
    const o = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.ef-card[data-form]'); if (!o || o === c || o.parentNode !== box) return; const l = [...box.children]; if (l.indexOf(o) > l.indexOf(c)) o.after(c); else o.before(c);
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!on) return; c.classList.remove('drag'); keepOrder(); EF.dragged = true; setTimeout(() => { EF.dragged = false; }, 0); }; addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function formsPage() {
  if (!EF.forms.length) return `<div class="ef-empty"><div class="ef-drop"><svg class="big" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM9 11h6M9 15h6M9 7h2"/></svg><h1>Add the forms you fill in over and over</h1><p class="dim">Any PDF form: bills of lading, work orders, inspections, time sheets. pdFU keeps its own copy and makes a clean page to fill it in from.</p><button type="button" class="b go" data-a="addform">${I.plus}Add a form</button><p class="dim">or drop a PDF here</p></div>
    <div class="ef-steps"><div><b>1. Add the PDF once</b><span class="dim">pdFU finds its boxes, lines and totals by itself.</span></div><div><b>2. Edit its page</b><span class="dim">Move, rename and link anything. Lists fill whole sections.</span></div><div><b>3. Fill it in, in seconds</b><span class="dim">Pick a customer, add the lines, print the real form.</span></div></div><p class="dim" style="margin-top:22px">Set up on another computer already? <button type="button" class="lk" data-a="import">Bring it over</button></p></div>`;
  const list = cfg().rows, groups = new Map(), order = sorted(), stars = EF.starts.filter((s) => formBy(s.form)).sort((a, b) => (b.used || 0) - (a.used || 0) || a.at - b.at);
  for (const f of order) groups.set(f.co || '', [...(groups.get(f.co || '') || []), f]); const many = [...groups.keys()].filter(Boolean).length > 1, dr = EF.drafts.filter((j) => formBy(j.form)), cls = list ? 'ef-list' : 'ef-grid';
  const card = (f) => `<div class="ef-card${ownSort() ? ' own' : ''}" data-form="${f.id}">${ownSort() ? `<button type="button" class="i sm grip" title="Drag to move it" aria-label="Move ${html(f.name)}: the arrow keys">${I.grip}</button>` : ''}<button type="button" class="op" data-a="start" data-id="${f.id}">${thumb(f)}<span class="ef-cap"><b>${html(f.name)}</b><span>${html([f.co, f.used ? `used ${plural(f.used, 'time')}` : 'new'].filter(Boolean).join(' · '))}</span></span></button><button type="button" class="i" data-a="formmenu" data-id="${f.id}" aria-label="${html(f.name)}: more" title="More">${I.more}</button>${locked() ? '' : `<button type="button" class="b s ed" data-a="editform" data-id="${f.id}" title="Move, rename, add or take away its boxes">${I.pen}Edit</button>`}</div>`;
  const star = (s) => { const f = formBy(s.form); return `<div class="ef-card"><button type="button" class="op" data-a="startas" data-id="${s.id}">${thumb(f)}<i class="star">${I.star}</i><span class="ef-cap"><b>${html(s.name)}</b><span>${html(f.name)}</span></span></button><button type="button" class="i" data-a="startmenu" data-id="${s.id}" aria-label="${html(s.name)}: more" title="More">${I.more}</button></div>`; };
  const add = locked() ? '' : `<button type="button" class="ef-card new" data-a="addform">${I.plus}Add a form</button>`;
  return `<div class="ef-find">${I.find}<input type="text" data-find placeholder="Find a form, a customer or a past form" value="${html(EF.q)}" aria-label="Find a form, a customer or a past form"></div>
    ${dr.length ? `<div class="ef-open"><b>Not finished</b>${dr.slice(0, 8).map((j) => `<span class="ef-chip"><button type="button" data-a="goon" data-id="${j.id}" title="${html(formBy(j.form).name)}, ${ago(j.changed)}">${html(jobName(formBy(j.form), j) || formBy(j.form).name)}</button><button type="button" class="i x" data-a="dropdraft" data-id="${j.id}" title="Throw it away" aria-label="Throw it away">${I.bin}</button></span>`).join('')}${dr.length > 8 ? `<span>and ${dr.length - 8} more</span>` : ''}</div>` : ''}
    <div class="ef-hb"><h2>${stars.length ? 'Ready to go' : 'Your forms'}</h2><span class="sp"></span>${EF.forms.length > 1 ? `<label class="ef-sort"><span class="dim">Sort</span>${sel('', SORTS, cfg().sort || '', 'data-sort')}</label>` : ''}<button type="button" class="i ${list ? '' : 'on'}" data-a="look" data-k="" title="Show as pictures" aria-label="Show as pictures">${I.tiles}</button><button type="button" class="i ${list ? 'on' : ''}" data-a="look" data-k="1" title="Show as a list" aria-label="Show as a list">${I.rows}</button></div>
    ${stars.length ? `<div class="${cls}">${stars.map(star).join('')}</div>` : ''}
    ${many ? [...groups].sort(([a], [b]) => !a - !b || a.localeCompare(b)).map(([co, l], i, all) => `<h3 class="ef-co">${html(co || 'Other forms')}</h3><div class="${cls}">${l.map(card).join('')}${i === all.length - 1 ? add : ''}</div>`).join('') : `${stars.length ? '<h3 class="ef-co">Your forms</h3>' : ''}<div class="${cls}">${order.map(card).join('')}${add}</div>`}`;
}
A.look = (b) => { saveCfg({ rows: !!b.dataset.k }); drawHome(true); };
// one box finds everything: a form to start, a customer to start one for, a start, a past form
function findAll(q) {
  const out = [], forms = [...EF.forms].sort((a, b) => (b.used || 0) - (a.used || 0));
  matches(EF.starts.filter((s) => formBy(s.form)), q, (s) => s.name, 4).forEach((s) => out.push({ t: s.name, sub: `Ready start: ${formBy(s.form).name}`, go: () => startAs(s) }));
  matches(forms, q, (f) => `${f.name} ${f.co}`, 5).forEach((f) => out.push({ t: f.name, sub: 'Start this form', go: () => startForm(f) }));
  for (const f of forms.slice(0, 12)) { const s = mainSec(f), l = listBy(s?.list); if (l) matches(usable(s), q, (r) => l.cols.slice(0, 4).map((c) => r[c[0]]).join(' '), 4).forEach((r) => out.length < 14 && out.push({ t: rowName(l, r), sub: `Start ${f.name}`, go: () => startForm(f, { row: r.id }) })); }
  matches(EF.past, q, pastText, 6).forEach((p) => out.push({ t: p.name || p.form.name, sub: `Past form: ${formBy(p.fid)?.name || p.title}, ${dateIn('mmm d, yyyy', p.when.slice(0, 10))}`, go: () => pastMenu($e('[data-find]'), p) }));
  return out;
}
function homeInput(t) {
  if (t.matches('[data-find]')) { EF.q = t.value; if (!t.value.trim()) return pop.close(); const o = findAll(t.value); pop.show(t, o, null, { at: o.length ? 0 : -1, none: 'No matches found. Try rewording your search.' }); return; }
  if (t.matches('[data-pastq]')) { EF.q = t.value; drawPast(); return; } if (t.matches('[data-rowq]')) { EF.q = t.value; drawRows(); return; } listInput(t);
}
function homeChange(t) { if (t.matches('[data-sort]')) { const was = sorted().map((f) => f.id), own = cfg().order || []; saveCfg({ sort: t.value, ...(t.value === 'own' ? { order: own.length ? own : was } : {}) }); drawHome(true); $e('[data-sort]')?.focus(); return; } if (t.matches('[data-pastform]')) { EF.pastForm = t.value; drawPast(); return; } listChange(t); }
function homeKey(e, k, ctrl) { const g = e.target.closest?.('.ef-card > .grip'), d = { arrowleft: -1, arrowup: -1, arrowright: 1, arrowdown: 1 }[k]; if (g && d) { e.preventDefault(); const c = g.parentNode, o = d < 0 ? c.previousElementSibling : c.nextElementSibling; if (o?.dataset.form) { if (d < 0) o.before(c); else o.after(c); g.focus(); keepOrder(); } return; } if (k === 'escape' && !pop.on) { const t = e.target; if (t.matches?.('input') && t.value && /find|pastq|rowq/.test(Object.keys(t.dataset).join())) { t.value = ''; EF.q = ''; homeInput(t); } else hideForms(); } if (k === 'enter' && e.target.closest('.ef-row') && e.target.matches('input')) { e.preventDefault(); A.rowshut(); } }
function homePaste(e) { if (EF.tab === 'lists' && !e.target.closest('input, textarea') && EF.list) { const t = e.clipboardData.getData('text/plain'); if (/\t/.test(t)) { e.preventDefault(); importRows(listBy(EF.list), t.replace(/\r/g, '').split('\n').filter(Boolean).map((l) => l.split('\t'))); } } }
A.start = (b) => !EF.dragged && startForm(formBy(b.dataset.id)); A.startas = (b) => startAs(EF.starts.find((s) => s.id === b.dataset.id));
A.goon = async (b) => { const j = EF.drafts.find((d) => d.id === b.dataset.id); if (j) openJob(formBy(j.form), clone(j)); };
A.dropdraft = async (b) => { const j = EF.drafts.find((d) => d.id === b.dataset.id); EF.drafts = EF.drafts.filter((d) => d !== j); await drop('drafts', j.id); drawHome(true); note('Thrown away', false, async () => { EF.drafts.unshift(j); await keep('drafts', j); drawHome(true); }); };
A.startmenu = (b) => { const s = EF.starts.find((q) => q.id === b.dataset.id); menu(b, [{ t: 'Rename…', go: async () => { const n = await askText('Name for this start', s.name, 'Rename'); if (n?.trim()) { s.name = n.trim(); await keep('starts', s); drawHome(true); } } }, !SHELL && { t: 'Put an icon on the desktop…', go: () => desktopIcon('start', s.id, s.name) }, { t: 'Delete', red: true, go: async () => { EF.starts = EF.starts.filter((q) => q !== s); await drop('starts', s.id); drawHome(true); note(`${s.name} deleted`, false, async () => { EF.starts.push(s); await keep('starts', s); drawHome(true); }); } }]); };
A.editform = (b) => arrange(b.dataset.id ? formBy(b.dataset.id) : EF.form);
A.formmenu = (b) => {
  const f = formBy(b.dataset.id), lk = locked();
  menu(b, [{ t: 'Fill it in', ico: I.form, go: () => startForm(f) }, { t: 'Same as last time', ico: I.again, go: () => { const p = EF.past.find((q) => q.fid === f.id); p ? useAgain(p) : note('This form hasn\'t been filled in yet'); } }, { t: 'Fill in one for each…', ico: I.batch, go: () => batch(f) }, '-', !lk && { t: 'Edit form…', ico: I.pen, go: () => arrange(f) }, !lk && { t: 'Base a new form on this…', ico: I.copy, go: () => baseOn(f) }, !lk && { t: 'New version of this PDF…', ico: I.open, go: () => newVersion(f) }, !lk && { t: 'Rename…', ico: I.list, go: () => renameForm(f) }, { t: 'Copy to another computer…', ico: I.save, go: () => exportSetup(f.id) }, !SHELL && { t: 'Put an icon on the desktop…', ico: I.star, go: () => desktopIcon('form', f.id, f.name) }, { t: 'Open the empty PDF', ico: I.open, go: async () => toPdfu(await get('pdfs', f.hash), f.name + '.pdf') }, !lk && '-', !lk && { t: 'Delete', ico: I.x, red: true, go: () => removeForm(f) }]);
};
async function renameForm(f) { const v = await win('Rename', `<label class="f"><span class="lb">Name of the form</span><input name="name" value="${html(f.name)}" required></label><label class="f"><span class="lb">Company or group (optional)</span><input name="co" value="${html(f.co)}" placeholder="Forms of the same group stand together"></label>`, { ok: 'Save' }); if (!v || !v.name.trim()) return; f.name = v.name.trim(); f.co = v.co.trim(); await keep('forms', f); drawHome(true); }
async function removeForm(f) {
  if (!(await ask(`Delete ${f.name}?\n\nIts page, its ready lines and its ready starts go. Your lists and the past forms you made with it stay.`, { ok: 'Delete' }))) return; const st = EF.starts.filter((s) => s.form === f.id), rl = setsOf(f, 'row'), tl = setsOf(f, 'text'); EF.sets = EF.sets.filter((t) => !rl.includes(t)); for (const t of rl) await drop('sets', t.id); for (const t of tl) { t.form = ''; await keep('sets', t); }      // the past forms are written with those
  EF.forms = EF.forms.filter((q) => q !== f); EF.starts = EF.starts.filter((s) => !st.includes(s)); await drop('forms', f.id); for (const s of st) await drop('starts', s.id); drawHome(true); note(`${f.name} deleted`, false, async () => { EF.forms.push(f); EF.starts.push(...st); await keep('forms', f); for (const s of st) await keep('starts', s); EF.sets.push(...rl); for (const t of [...rl, ...tl]) { t.form = f.id; await keep('sets', t); } drawHome(true); });
}
A.homemenu = (b) => menu(b, [!locked() && { t: 'Add a form…', ico: I.plus, go: () => A.addform() }, { t: 'Copy to another computer…', ico: I.save, go: () => exportSetup() }, { t: 'Bring in from a file…', ico: I.open, go: () => A.import() }, { t: 'Folders and backups…', ico: I.copy, go: () => foldersWin() }, { t: 'Log of past forms to Excel…', ico: I.list, go: () => logToExcel(EF.past) }, '-', { t: cfg().first ? 'Open pdFU on my PDFs' : 'Open pdFU on Easy forms', ico: I.star, go: () => { saveCfg({ first: !cfg().first }); try { cfg().first ? localStorage.setItem('pdfu.forms.first', '1') : localStorage.removeItem('pdfu.forms.first'); } catch (e) { /* not kept */ } note(cfg().first ? 'pdFU opens on this page from now on' : 'pdFU opens on your PDFs again'); } }, !SHELL && { t: 'Put an icon on the desktop…', ico: I.star, go: () => desktopIcon() }, { t: locked() ? 'Unlock the layout…' : 'Lock the layout…', ico: I.arrange, go: lockWin }]);
async function lockWin() {
  if (locked()) { const c = cfg(); if (c.pin) { const v = await askText('Unlock the layout\n\nType the word it was locked with.', '', 'Unlock'); if (v === null) return; if (await hashOf(new TextEncoder().encode(low(v))) !== c.pin) return say('That isn\'t the word it was locked with'); } await saveCfg({ lock: false, pin: '' }); drawHome(true); note('The layout can be changed again'); return; }
  const v = await win('Lock the layout', '<p class="dim">Forms can still be filled in, and customers added. Editing, adding and deleting forms is switched off on this computer.</p><label class="f"><span class="lb">A word to unlock it with (optional)</span><input name="pin" autocomplete="off"></label>', { ok: 'Lock' }); if (!v) return;
  await saveCfg({ lock: true, pin: v.pin.trim() ? await hashOf(new TextEncoder().encode(low(v.pin))) : '' }); drawHome(true); note('Locked. Unlock it from the same menu');
}
async function desktopIcon(kind = '', id = '', name = '') {
  const url = `${location.origin}${location.pathname}?${kind ? `${kind}=${encodeURIComponent(id)}` : 'forms'}`, body = new Blob([`[InternetShortcut]\r\nURL=${url}\r\n`], { type: 'application/octet-stream' });
  if (!(await win('An icon that opens straight to it', `<p>pdFU saves a small shortcut file called <b>${html(name || 'Easy forms')}</b>. Put it on the desktop, and a double-click opens ${kind ? 'this form, ready to fill in' : 'Easy forms'}.</p>`, { ok: 'Save the shortcut' }))) return;
  const h = await saveBlob(body, cleanName(name || 'Easy forms') + '.url', 'Shortcut', 'application/octet-stream', '.url'); if (h !== false) note('Saved');
}
const cleanName = (t) => (t || '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120) || 'Form';

/* ---------- a new form ---------- */
A.addform = () => pickFile('.pdf,application/pdf', takeFiles, true);
async function takeFiles(files) {
  const set = files.find((f) => /\.(pdfuforms|json)$/i.test(f.name)); if (set) return importSetup(set); const xl = files.find((f) => /\.(xlsx|csv|tsv|txt)$/i.test(f.name)); if (xl && EF.view === 'home' && EF.tab === 'lists' && EF.list) return importFile(listBy(EF.list), xl);
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'); if (!pdfs.length) return say('Only PDF forms can be added here\n\nA Word or Excel form can be saved as a PDF first: File → Save as → PDF.'); if (locked()) return note('The layout is locked on this computer', true); let last = null, redo = null;
  for (const f of pdfs) { const r = await addForm(new Uint8Array(await f.arrayBuffer()), f.name); if (r) { last = r; redo ||= r; } } if (!last) return; if (pdfs.length === 1) arrange(last, true); else { goHome('forms'); note(`${plural(pdfs.length, 'form')} added`); }
}
async function cleanPdf(bytes, name) {            // readable without a password, and not one of the old kind only Adobe can show
  if (looksEncrypted(bytes)) { const r = await unlockPdf(bytes, name); if (!r) return null; bytes = r.bytes; } return bytes;
}
async function addForm(bytes, name) {
  return working('Reading the form…', async () => {
    bytes = await cleanPdf(bytes, name); if (!bytes) return null; let read = await readForm(bytes); busy(true, 'Reading the form…');
    const probe = await S.pdfjs.getDocument(docParams(bytes.slice())).promise; try { const t = (await (await probe.getPage(1)).getTextContent()).items.map((i) => i.str).join(' '); if (/please wait/i.test(t) && /adobe reader|proper contents/i.test(t)) { busy(false); await say('This form only works in Adobe\n\nIt is an old kind of form (XFA) that other programs can\'t show. Open it in Adobe, print it to "Microsoft Print to PDF", and add that copy.'); return null; } } finally { closeDoc(probe); }
    const hash = await hashOf(bytes), once = (n) => { let t = n, i = 2; while (EF.forms.some((g) => low(g.name) === low(t))) t = `${n} ${i++}`; return t; }, twin = EF.forms.find((f) => f.hash === hash); if (twin) { busy(false); const r = await msgBox({ text: `${twin.name} is this same PDF\n\nIt is in your forms already. Add it once more, with a page of its own?`, kind: 'ask', ok: 'Add it again', cancel: 'Cancel' }); if (!r.ok) return null; busy(true, 'Reading the form…'); }
    const file = name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').replace(/\s*\(\d+\)$/, '').trim(), title = /[a-z]{4}/i.test(file) && !/^(scan|document|img|image|form|doc|untitled|download|print)[\s\d_-]*$/i.test(file) ? file.replace(/^[a-z]/, (c) => c.toUpperCase()) : read.title || file || 'Form', f = joinLists(firstPage(read, once(title))); f.hash = hash; f.sizes = read.sizes; f.names = Object.fromEntries(read.fields.filter((a) => a.name).map((a) => [a.name, a.label]));
    if (!(await keep('pdfs', bytes, hash))) return null; f.thumb = await thumbOf(f); EF.forms.push(f); if (!(await keep('forms', f))) { EF.forms.pop(); return null; } navigator.storage?.persist?.().catch(() => {}); return f;
  });
}
async function thumbOf(f) { try { const E = await engineOf(f), c = await drawPage(E, 0, 320 / E.pages[0].w); return c.toDataURL('image/jpeg', 0.82); } catch (e) { console.warn(e); return ''; } }
async function baseOn(f) {                        // the whole setup of a form, for another customer or another PDF
  const v = await win(`A new form based on ${f.name}`, `<label class="f"><span class="lb">Name of the new form</span><input name="name" value="${html(f.name)} 2" required></label><label class="f"><span class="lb">Company or group (optional)</span><input name="co" value="${html(f.co)}"></label><div class="ef-picks"><label><input type="radio" name="pdf" value="same" checked>Use the same PDF</label><label><input type="radio" name="pdf" value="new">Use another PDF: what has the same name is linked by itself</label></div><p class="dim">The layout, lists, ready lines, choices, totals and rules are copied. For the same form with other answers in it, a ready start is less work: fill it in, then More → Save as a ready start.</p>`, { ok: 'Make it' }); if (!v) return;
  const g = clone(f); g.id = uid(); g.name = v.name.trim() || f.name; g.co = v.co.trim(); g.made = Date.now(); g.used = 0; if (v.pdf === 'new') return pickFile('.pdf', async ([file]) => { const ok = await working('Reading the form…', () => relink(g, file)); if (ok) { EF.forms.push(g); await copySets(f, g); await keep('forms', g); arrange(g); note(ok); } });
  EF.forms.push(g); await copySets(f, g); await keep('forms', g); arrange(g);
}
const twinsOf = (f) => EF.forms.filter((g) => g !== f && g.hash === f.hash);      // the other forms made from the same PDF
const newVersion = (f) => pickFile('.pdf', async ([file]) => {
  const more = twinsOf(f), n = more.length; let list = [f];
  if (n) { const r = await msgBox({ kind: 'ask', text: `Update ${n === 1 ? 'the other form' : `the ${n} other forms`} too?\n\n${n === 1 ? 'This one is' : 'These are'} made from the same PDF:\n\n${more.map((g) => `• ${g.name}`).join('\n')}`, ok: n === 1 ? 'Update both' : `Update all ${n + 1}`, cancel: 'Only this one' }); if (r.ok) list = [f, ...more]; }
  const r = await working('Reading the form…', () => renew(list, file)); if (!r) return; arrange(f); note(r.says, false, async () => { await r.undo(); if (EF.view === 'arrange') arrange(f); });
});
// forms move to a new version of their PDF, all or none. → what to say, and how to take it back
async function renew(list, file) {
  const bytes = await cleanPdf(new Uint8Array(await file.arrayBuffer()), file.name); if (!bytes) return null; const same = new File([bytes], file.name), done = [], look = [];
  for (const f of list) { const g = clone(f), says = await relink(g, same); if (!says) return null; done.push([f, g, says]); if (/again/.test(says)) look.push(f.name); }
  const old = list.map(clone); for (const [f, g] of done) { Object.assign(f, g); await keep('forms', f); }
  return { look, says: list.length === 1 ? done[0][2] : `${list.length} forms are on the new PDF${look.length ? `. Have a look at ${look.join(', ')}: not every box was found again` : ', with all their boxes linked'}`, undo: async () => { for (const [i, f] of list.entries()) { for (const k of Object.keys(f)) delete f[k]; Object.assign(f, old[i]); await keep('forms', f); } } };
}
async function relink(f, file) {                  // the page moves to another PDF: by the names of its fields first, then by what is printed there, then by place
  const bytes = await cleanPdf(new Uint8Array(await file.arrayBuffer()), file.name); if (!bytes) return null; const read = await readForm(bytes), names = new Set(read.fields.map((a) => a.name).filter(Boolean)), byLabel = new Map(), was = f.names || {}, old = await engineOf(f).catch(() => null), had = new Set(); let lost = 0, hit = 0, byPlace = 0;
  for (const a of read.fields) if (a.name) { const k = canon(a.label); byLabel.set(k, byLabel.has(k) ? null : a.name); } const taken = new Set([...names].filter((n) => was[n]));
  const go = (p) => { if (!p) return p; if (p.r) { if (p.p < read.sizes.length) { hit++; return p; } lost++; return null; } if (names.has(p.f)) { hit++; return p; } const to = byLabel.get(canon(was[p.f] || '')); if (to && !taken.has(to)) { hit++; return { ...p, f: to }; } lost++; return null; };
  // nothing there by that name: the box that stands in the same place, or on a PDF without fields simply that place itself
  const sameSize = (i) => old && read.sizes[i] && Math.abs(old.pages[i].w - read.sizes[i][0]) < 3 && Math.abs(old.pages[i].h - read.sizes[i][1]) < 3;
  const placed = (p) => {
    if (!p) return p; const a = !p.r && (old?.ann.get(p.f) || []).find((q) => p.x === undefined || String(q.on) === String(p.x)), to = go(p); if (to || p.r || !a || !sameSize(a.page)) return to;
    const over = (q) => Math.max(0, Math.min(a.x + a.w, q.x + q.w) - Math.max(a.x, q.x)) * Math.max(0, Math.min(a.y + a.h, q.y + q.h) - Math.max(a.y, q.y)) / Math.max(1, Math.min(a.w * a.h, q.w * q.h)), tick = (q) => q.kind === 'tick' || q.kind === 'radio';
    const b = read.fields.filter((q) => q.page === a.page && tick(q) === tick(a) && (q.kind === 'sig') === (a.kind === 'sig') && !had.has(q)).map((q) => [over(q), q]).sort((x, y) => y[0] - x[0])[0], on = b && b[0] > 0.6 ? b[1] : null, { f: _, x: __, ...rest } = p;
    if (!on && names.size) return null; lost--; hit++; byPlace++; if (on) had.add(on); if (on?.name) return { ...rest, f: on.name, ...(tick(on) ? { x: on.on } : {}) };
    const near = on && Math.abs(on.w - a.w) < a.w * 0.3 && Math.abs(on.h - a.h) < a.h * 0.5; return { ...rest, id: uid(), p: a.page, r: near ? on.r : a.raw.rect.map((v) => Math.round(v * 10) / 10), ...(a.area ? { area: true } : {}) };
  };
  // lines: when its boxes are there by name, the table follows the new PDF: as many lines as it has now, the columns it has now
  const grids = tablesIn(read.fields), gone = [], more = [], follow = (s) => {
    const on = s.body.cols.map((c) => c.at?.find((p) => p?.f && names.has(p.f))?.f), g = grids.find((t) => t.some((c) => c.some((a) => a.name && on.includes(a.name)))); if (!g) return false; const used = new Set(), put = (c, l) => { c.at = l.map((a) => ({ f: a.name, ...(a.kind === 'tick' && a.on !== undefined ? { x: a.on } : {}) })); c.w = Math.round(l[0].w); if (l[0].area) c.area = true; else delete c.area; hit += l.length; used.add(l); };
    s.body.cols = s.body.cols.filter((c, i) => { if (c.sum && !c.at?.length) return true; const l = on[i] && g.find((q) => q.some((a) => a.name === on[i])); if (!l) { if (c.at?.length) gone.push(c.label); return !c.at?.length; } put(c, l); return true; });
    for (const [i, l] of g.entries()) if (!used.has(l) && l.every((a) => a.name)) { const t = sentence(l[0].col || l[0].label || 'Column'), c = { k: uid(), label: s.body.cols.some((q) => low(q.label) === low(t)) ? `${t} 2` : t, type: l[0].kind === 'tick' ? 'tick' : 'text' }; put(c, l); s.body.cols.splice(i, 0, c); more.push(c.label); }
    { const n = Math.min(...g.map((l) => l.length)); s.body.rows = s.body.set ? Math.min(n, s.body.rows) : n; } return true;
  };
  for (const x of fieldsOf(f)) x.at = (x.at || []).map(placed).filter(Boolean); for (const s of bodies(f)) { if (s.body.kind === 'table') { if (follow(s)) continue; s.body.cols.forEach((c) => { c.at = (c.at || []).map(placed); }); { const n = Math.max(1, placesOf(s)); s.body.rows = s.body.set ? Math.min(n, s.body.rows) : n; } } else s.body.at = placed(s.body.at); }
  // a line to sign that this form had no place for yet
  if (!fieldsOf(f).some((x) => x.type === 'sign')) for (const a of read.fields.filter((q) => q.kind === 'sig' && q.name && !notOurs(`${nice(q.name)} ${q.label} ${q.head}`)).slice(0, 1)) { const x = { k: uid(), label: codeName(a.name) ? 'Signature' : sentence(nice(a.name)), type: 'sign', w: 3, at: [{ f: a.name }] }, s = [...f.secs].reverse().find((q) => /sign/i.test(q.t)); if (s) { const i = (s.f ||= []).findIndex((q) => q.w !== 6); s.f.splice(i < 0 ? s.f.length : i, 0, x); delete s.shut; } else f.secs.push({ id: uid(), t: 'Signatures', f: [x] }); more.push(x.label); }
  f.hash = await hashOf(bytes); f.sizes = read.sizes; f.names = Object.fromEntries(read.fields.filter((a) => a.name).map((a) => [a.name, a.label])); if (!(await keep('pdfs', bytes, f.hash))) return null; f.thumb = await thumbOf(f);
  const look = `${byPlace ? `. ${byPlace === hit ? 'They went' : plural(byPlace, 'went', 'went')} by place: have a look at the form` : ''}${gone.length ? `. Not on it any more: ${gone.join(', ')}` : ''}${more.length ? `. New: ${more.join(', ')}` : ''}`; return lost ? `${plural(hit, 'box is', 'boxes are')} linked. ${plural(lost, 'box isn\'t', 'boxes aren\'t')} on this PDF: link ${lost === 1 ? 'it' : 'them'} again${look}` : `All ${hit} boxes are linked to the new PDF${look}`;
}
async function toPdfu(bytes, name) { if (!bytes) return; hideForms(); await addEntries([{ file: new File([bytes], name, { type: 'application/pdf' }), name }]); }

// What the Windows app adds around pdFU, from the page's side (the real windows/bridge.js, a stand-in for Windows): files
// right-clicked in a folder (combine, print, pictures), the taskbar's recent files, dragging the PDF out. And for everyone:
// full screen, and an open file changed by another program. (windows/test runs the real one.)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1400, height: 800 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.stack.slice(0, 400))); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf')).toString('base64');
  await p.addInitScript((b64) => {
    const put = IDBObjectStore.prototype.put, holds = (v) => v instanceof FileSystemHandle || (v && typeof v === 'object' && !(v instanceof Blob) && !ArrayBuffer.isView(v) && Object.values(v).some(holds));
    IDBObjectStore.prototype.put = function (v, ...k) { if (holds(v)) throw new DOMException('not in this test', 'DataCloneError'); return put.call(this, v, ...k); };
    const hear = [], say = (data, additionalObjects = []) => hear.forEach((f) => f({ data, additionalObjects }));
    window.file = async (n, bytes) => {
      const d = await navigator.storage.getDirectory(), h = await d.getFileHandle(n, { create: true });
      if (bytes) { const w = await h.createWritable(); await w.write(bytes); await w.close(); }
      return h;
    };
    window.five = () => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    window.png = async () => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(5, 5, 20, 20); return new Uint8Array(await (await new Promise((ok) => c.toBlob(ok))).arrayBuffer()); };
    const got = async (m, hs) => {
      if (m.what === 'open' || m.what === 'save' || m.what === 'where' || m.what === 'drag' || m.what === 'recent') asked.push([m.what, m.name || m.paths || hs[0]?.name || '']);
      if (m.what === 'ready') { say({ event: 'job', job: early }, early ? [await file('PO 1.pdf', five()), await file('PO 2.pdf', five()), await file('PO 10.pdf', five())] : []); return; }
      if (m.what === 'save' || m.what === 'mailfile') { starts.push(hs[0]?.name); return say({ id: m.id }, [await file(m.what === 'save' ? 'Mine.pdf' : m.name, new Uint8Array(0))]); }
      if (m.what === 'where') return say({ id: m.id, path: 'S:\\Quality\\' + hs[0].name });
      if (m.what === 'drag') { out = [hs[0].name, (await hs[0].getFile()).size]; return say({ id: m.id, result: let_go ? 'late' : 'dropped' }); }
      if (m.what === 'recent') return say({ id: m.id, gone: removed });
      if (m.what === 'printers') return say({ id: m.id, usual: 'Office', names: ['Office'] });
      if (m.what === 'printpage') return say({ id: m.id }, [await file(`page${++sheets}.png`)]);
      if (m.what === 'print') { jobs.push([m.name, hs.length]); return say({ id: m.id, printer: m.printer }); }
    };
    Object.assign(window, { asked: [], starts: [], early: sessionStorage.early ?? 'combine', out: null, let_go: false, removed: [], sheets: 0, jobs: [], sayTo: say, chrome: window.chrome || {} });
    window.chrome.webview = { addEventListener: (n, f) => hear.push(f), postMessage: (m) => got(m, []), postMessageWithAdditionalObjects: (m, h) => got(m, [...h]) };
  }, pdf);
  await p.addInitScript({ path: path.join(__dirname, '..', '..', 'windows', 'bridge.js') });
  const wait = (f, a, t = 15000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false), S = (f) => p.evaluate(f), sl = (t) => p.waitForTimeout(t);
  const msg = async () => (await p.innerText('#dlg-msg').catch(() => '')).replace(/\s+/g, ' '), open = (t = 8000) => p.waitForSelector('#dlg-msg[open]', { timeout: t }).then(() => true, () => false);
  const job = (what, names, make = '') => p.evaluate(async ([w, ns, mk]) => { const hs = []; for (const n of ns) hs.push(await file(n, mk === 'png' ? await png() : n === 'broken.pdf' ? new TextEncoder().encode('nothing') : five())); sayTo({ event: 'job', job: w }, hs); }, [what, names, make]);
  // Combine, with pdFU still closed: it is told before the page is there
  await p.goto(URL); await wait(() => QuickPDF?.S?.pages?.length === 15); await sl(600);
  let s = await S(() => ({ n: S.pages.length, name: S.fileName, dirty: S.dirty, org: ORG.on, h: !!S.fileHandle, undo: S.undo.length, tabs: S.list.length, toast: document.querySelector('#toast').innerText }));
  check(s.n === 15 && s.name === 'Combined.pdf' && s.dirty && !s.org && !s.h && !s.undo && s.tabs === 1 && /3 files combined: 15 pages/.test(s.toast), 'Combine in pdFU: three PDFs, one new unsaved one', JSON.stringify(s));
  await p.keyboard.press('Control+s'); await wait(() => S.fileName === 'Mine.pdf' && !S.dirty); s = await S(() => [starts.at(-1), S.fileName, S.dirty]);
  check(s[0] === 'PO 1.pdf' && s[1] === 'Mine.pdf' && !s[2], 'saving it asks where, starting in the folder of the files', s.join());
  await job('combine', ['A.pdf', 'broken.pdf', 'B.pdf']); await open(); const br = await msg(); await p.click('#msg-ok').catch(() => {});
  await wait(() => S.fileName === 'Combined.pdf' && S.pages.length === 10 && !ORG.on); check(/broken\.pdf/.test(br) && await S(() => S.pages.length === 10 && S.list.length === 2), 'one that is broken is named; the others are combined, in a new tab', br);
  await job('combine', ['Only.pdf']); await open(); check(/Only one PDF/.test(await msg()) && await S(() => S.fileName) === 'Only.pdf', 'one PDF: it opens, and says to select several'); await p.click('#msg-ok');
  // pictures
  await job('topdf', ['p1.png', 'p2.png'], 'png');
  await p.waitForSelector('#dlg-pics[open]', { timeout: 8000 }).catch(() => {}); await p.click('#pics-one').catch(() => {}); check(await wait(() => S.fileName === 'p1.pdf' && S.pages.length === 2), 'Turn into a PDF: two photos, one PDF');
  // print
  await job('print', ['A.pdf', 'B.pdf']); check(await wait(() => jobs.length === 2), 'Print with pdFU: both go to the printer', JSON.stringify(await S(() => jobs))); await sl(400);
  s = await S(() => ({ jobs, tabs: S.list.length, t: document.querySelector('#toast').innerText })); check(JSON.stringify(s.jobs) === '[["A.pdf",5],["B.pdf",5]]' && s.tabs === 4 && /10 pages in 2 files/.test(s.t), 'each whole, and none of them opens', JSON.stringify(s));
  await job('print', ['A.pdf', 'B.pdf', 'C.pdf', 'D.pdf', 'E.pdf']); await open(); const q = await msg(); await p.click('#dlg-msg button:has-text("Cancel")').catch(() => {}); await sl(400); check(/25 pages/.test(q) && await S(() => jobs.length === 2), 'more than 20 pages: it asks first', q);
  // the taskbar
  await S(() => { asked.length = 0; const l = [{ handle: { isSameEntry: async () => false }, name: 'x.pdf', time: 1, path: 'S:\\x.pdf' }, { name: 'y.pdf', time: 1, path: 'S:\\y.pdf' }, { name: 'z.pdf', time: 1 }]; window.recentList = async () => l; taskbarSoon(); }); await sl(700);
  check(JSON.stringify(await S(() => asked)) === '[["recent",["S:\\\\x.pdf","S:\\\\y.pdf"]]]', 'the taskbar gets the recent files', JSON.stringify(await S(() => asked)));
  await S(() => { asked.length = 0; const c = document.querySelector('#set-recent-on'); c.checked = false; c.dispatchEvent(new Event('change')); }); await sl(700); check(JSON.stringify(await S(() => asked)) === '[["recent",[]]]', 'and none when they are off in Settings', JSON.stringify(await S(() => asked)));
  await S(() => sayTo({ event: 'gone', names: ['Old.pdf'], paths: ['S:\\Old.pdf'] })); await open(); check(/Old\.pdf isn't there/.test(await msg()), 'one that is gone: it says so'); await p.click('#msg-ok');
  // dragging the PDF out
  const drag = async () => { const r = await p.locator('#b-dragout').boundingBox(); await p.mouse.move(r.x + 12, r.y + 12); await p.mouse.down(); await p.mouse.move(r.x + 14, r.y + 60, { steps: 5 }); await sl(900); await p.mouse.up(); await sl(500); };
  await p.click('#b-dragout'); await sl(200); check(/Drag this button/.test(await p.innerText('#toast')) && !(await S(() => out)), 'the drag button, clicked: it says what to do');
  await S(() => openEntry(S.list.findIndex((e) => e.name === 'Only.pdf'))); await wait(() => S.fileName === 'Only.pdf'); await drag(); s = await S(() => [out, five().length]); check(s[0]?.[0] === 'Only.pdf' && s[0][1] === s[1], 'dragged: the file goes along', JSON.stringify(s));
  await S(() => { out = null; let_go = true; S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 90, w: 80, h: 60, color: '#d00000', width: 2, opacity: 1 }); changed(); }); await drag(); s = await S(() => [out, five().length, document.querySelector('#toast').innerText]);
  check(s[0]?.[1] !== s[1] && /drag the button again/.test(s[2]), 'with changes: a copy with them; let go too early: it is ready for the next time', JSON.stringify(s));
  await S(() => { out = null; let_go = false; S.items.push({ id: S.nextId++, kind: 'redact', page: 0, x: 72, y: 60, w: 200, h: 60 }); changed(); }); await drag();
  check(await p.isVisible('#dlg-sharecov') && !(await S(() => out)), 'something under a Redact box: it asks first'); await S(() => { document.querySelector('#toast').className = ''; }); await p.click('#sharecov-red'); await wait(() => /drag the button again/.test(document.querySelector('#toast.on')?.innerText)); await sl(500); const o1 = await S(() => out); await drag(); s = await S(() => out); check(!o1 && s?.[0] === 'Only (redacted).pdf', 'then the redacted copy goes along', JSON.stringify([o1, s]));
  if (process.env.SHOTS) for (const t of ['light', 'dark']) { await S(() => document.querySelector('#toast').classList.remove('on')); await p.evaluate((x) => document.querySelector(`#set-theme [data-theme=${x}]`).click(), t); await sl(300); await p.screenshot({ path: `${process.env.SHOTS}/desk_${t}.png`, clip: { x: 0, y: 0, width: 1400, height: 180 } }); await p.click('#zoom-label'); await sl(150); await p.screenshot({ path: `${process.env.SHOTS}/zoom_${t}.png`, clip: { x: 1000, y: 400, width: 400, height: 400 } }); await p.keyboard.press('Escape'); await p.mouse.click(700, 500); }
  // full screen
  await S(() => { S.selected.clear(); setZoom(1.25); goToPage(1); }); await p.keyboard.press('F11'); await sl(700);
  const seen = () => S(() => ({ on: !!document.fullscreenElement, bars: ['#titlebar', '#bar1', '#g-style', '#rail', '#side', '#statusbar'].filter((q) => document.querySelector(q).offsetWidth), v: document.querySelector('#viewer').clientHeight === innerHeight && document.querySelector('#viewer').clientWidth > innerWidth - 20, page: currentPage(), zoom: S.zoom, fit: S.pages[1].h * S.zoom <= innerHeight }));
  s = await seen(); check(s.on && !s.bars.length && s.v && s.page === 1 && s.fit && s.zoom !== 1.25, 'F11: only the page, fitted, still on it', JSON.stringify(s));
  if (process.env.SHOTS) { await p.mouse.move(700, 2); await sl(300); await p.screenshot({ path: `${process.env.SHOTS}/full.png` }); }
  check(await p.isVisible('#full-hint') && /turn pages/.test(await p.innerText('#full-hint')), 'a hint: the arrow keys, and Esc'); await sl(4200); check(!(await p.isVisible('#full-hint')), 'which fades away');
  await p.keyboard.press('ArrowRight'); await sl(200); check((await seen()).page === 2, 'an arrow key turns the page'); await p.mouse.move(700, 300); await p.mouse.move(700, 2); await sl(250); check(await p.isVisible('#full-exit'), 'the mouse at the top: a way out'); await p.click('#full-exit'); await sl(700);
  s = await seen(); check(!s.on && s.bars.length >= 4 && s.zoom === 1.25 && s.page === 2, 'and back: everything there, the zoom as it was', JSON.stringify(s));
  await S(() => { setZoom(1.25); goToPage(1); }); await p.keyboard.press('Control+2'); await sl(200); check(await S(() => S.pages[1].h * S.zoom <= document.querySelector('#viewer').clientHeight && S.zoom < 1.2), 'Ctrl+2 fits the page');
  // changed by another program
  const other = (n, k) => p.evaluate(async ([n, k]) => { const d = await PDFLib.PDFDocument.create(); for (let i = 0; i < k; i++) d.addPage([612, 792]); await file(n, await d.save()); }, [n, k]);
  await S(() => { S.dirty = false; return openFiles([]); }); await job('topdf', ['Live.pdf']); await wait(() => S.fileName === 'Live.pdf' && !document.querySelector('#busy.on')); await sl(3500); check(!(await p.isVisible('#changed')), 'nothing changed: nothing said');
  await S(async () => { S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 90, w: 80, h: 60, color: '#d00000', width: 2, opacity: 1 }); changed(); await save(); }); await sl(4500); check(!(await p.isVisible('#changed')) && !(await S(() => S.dirty)), "pdFU's own save is not another program");
  await S(() => goToPage(3)); await other('Live.pdf', 7); const at = await p.waitForSelector('#changed.on', { timeout: 9000 }).then(() => true, () => false); check(at && /Live\.pdf was changed by another program/.test(await p.innerText('#changed')), 'saved by another program: it says so');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/changed.png` });
  await p.click('#changed-later'); await sl(4000); check(!(await p.isVisible('#changed')) && await S(() => S.pages.length) === 5, 'Not now: it stays as it is, and is not said again');
  await other('Live.pdf', 8); await p.waitForSelector('#changed.on', { timeout: 9000 }).catch(() => {}); await p.click('#changed-go'); await wait(() => S.pages.length === 8); s = await S(() => [S.pages.length, currentPage(), S.dirty, S.list.length]); check(s[0] === 8 && s[1] === 3 && !s[2], 'Load the new version: on the same page', s.join()); await sl(3500); check(!(await p.isVisible('#changed')), 'and that was it');
  await S(() => { S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 90, w: 80, h: 60, color: '#d00000', width: 2, opacity: 1 }); changed(); }); await other('Live.pdf', 9); await p.waitForSelector('#changed.on', { timeout: 9000 }).catch(() => {}); await p.click('#changed-go'); await open(); const c = await msg();
  check(/You have changes here too/.test(c) && await S(() => S.pages.length) === 8, 'with changes of your own: it asks', c); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/both.png` });
  await p.click('#msg-ok'); await wait(() => S.fileName === 'Live.pdf' && S.pages.length === 9); s = await S(async () => [S.fileName, S.pages.length, S.dirty, S.list.map((e) => e.name).join('|'), (await PDFLib.PDFDocument.load(await (await (await file('Mine.pdf')).getFile()).arrayBuffer())).getPageCount()]);
  check(s[1] === 9 && !s[2] && /Mine\.pdf/.test(s[3]) && s[4] === 8, 'Save mine as a copy: both are there, in two tabs', s.join());
  check(!errs.length, 'no errors', errs.join(' | ')); await b.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(' FAIL ', e.message); process.exit(1); });

// pdFU inside its own Windows app: the real windows/bridge.js with a stand-in for Windows. Files arrive as tabs, Open
// and Save use Windows' windows, email gets the PDF, and the X asks about unsaved work. (windows/test runs the real one.)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1400, height: 800 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf')).toString('base64');
  await p.addInitScript((b64) => {                         // "Windows": answers what the bridge asks, with files kept in the page
    // GitHub's small test browser dies when a file handle is kept in a database (recent files); here it is refused instead
    const put = IDBObjectStore.prototype.put, holds = (v) => v instanceof FileSystemHandle || (v && typeof v === 'object' && !(v instanceof Blob) && !ArrayBuffer.isView(v) && Object.values(v).some(holds));
    IDBObjectStore.prototype.put = function (v, ...k) { if (holds(v)) { if (this.name === 'folders') return put.call(this, 0, ...k); throw new DOMException('not in this test', 'DataCloneError'); } return put.call(this, v, ...k); };
    const hear = [], file = async (n, empty) => {
      const d = await navigator.storage.getDirectory(), h = await d.getFileHandle(n, { create: true });
      if (!empty) { const w = await h.createWritable(); await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); await w.close(); }
      return h;
    };
    const say = (data, additionalObjects = []) => hear.forEach((f) => f({ data, additionalObjects }));
    // folders on "disk": Windows knows each by a key, here its path
    const dirs = {}, dirAt = async (path) => { let d = await navigator.storage.getDirectory(); for (const n of path.split('/')) d = await d.getDirectoryHandle(n, { create: true }); return d; };
    Object.assign(window, { places: [], nextFolder: 'Documents', dirAt, dirs });
    const got = async (m, hs) => {
      asked.push(m.what);
      if (m.what === 'ready') return say({ event: 'files' }, [await file('A.pdf'), await file('B.pdf')]);
      if (m.what === 'open') places.push(m.keys[0] || 'wherever it was last');
      if (m.what === 'open') return next === 'cancel' ? say({ id: m.id, error: 'AbortError', message: 'cancelled' }) : say({ id: m.id }, [await file('C.pdf')]);
      if (m.what === 'save' || m.what === 'mailfile') { lastName = m.name; return say({ id: m.id }, [await file('out.pdf', true)]); }
      if (m.what === 'folder') { dirs[nextFolder] = 1; return say({ id: m.id, keys: [nextFolder] }, [await dirAt(nextFolder)]); }
      if (m.what === 'grant') { const l = m.keys[0] ? [m.keys[0]] : Object.keys(dirs).filter((d) => m.names.includes(d.split('/').pop())); return say({ id: m.id, keys: l }, await Promise.all(l.map(dirAt))); }
      if (m.what === 'where') return hs[0].name === 'B.pdf' ? null : say({ id: m.id, path: 'S:\\Quality\\' + hs[0].name });      // (one goes unanswered)
      if (m.what === 'mail') { mailed = { subject: m.subject, size: (await hs[0].getFile()).size }; return say(next === 'nomail' ? { id: m.id, result: 2, said: 2, copied: true } : { id: m.id, result: 0 }); }
      if (m.what === 'copy') { copied = (await hs[0].getFile()).size; return say({ id: m.id, copied: true }); }
      if (m.what === 'newmail') { opened = m.subject; return say({ id: m.id, opened: true }); }
      if (m.what === 'printers') return say({ id: m.id, usual: printers[0] || null, names: printers });
      if (m.what === 'printpage') return say({ id: m.id }, [await file(`page${++sheets}.png`, true)]);
      if (m.what === 'print') { const got = []; for (const h of hs) { const f = await h.getFile(), i = await createImageBitmap(f); got.push([h.name, i.width, i.height]); } jobs.push({ ...m, got });
        return next === 'cancel' ? say({ id: m.id, error: 'AbortError', message: 'cancelled' }) : say({ id: m.id, printer: m.printer }); }
      if (m.what === 'colour') { colour = m; say({ id: m.id }); }
    };
    Object.assign(window, { asked: [], next: '', lastName: '', mailed: null, copied: 0, opened: '', colour: null, sayTo: say, printers: ['Office <1>', 'Shop printer'], jobs: [], sheets: 0 });
    window.chrome = window.chrome || {};
    window.chrome.webview = { addEventListener: (n, f) => hear.push(f), postMessage: (m) => got(m, []), postMessageWithAdditionalObjects: (m, h) => got(m, [...h]) };
  }, pdf);
  await p.addInitScript({ path: path.join(__dirname, '..', '..', 'windows', 'bridge.js') });
  await p.goto(URL); await p.waitForFunction(() => document.querySelectorAll('.tab').length === 2 && QuickPDF.S.pages.length); await p.waitForTimeout(500);
  { // Copy as PDF: just that page, on Windows' clipboard; signed: it asks first
    const cp = async () => { await p.evaluate(() => { copied = 0; pageMenu(1, 300, 200); }); await p.click('#ctx-menu [data-a=cpdf]'); }, got = () => p.evaluate(async () => { const d = await PDFLib.PDFDocument.load(await (await (await (await navigator.storage.getDirectory()).getFileHandle('out.pdf')).getFile()).arrayBuffer()); return { n: d.getPageCount(), notes: d.getPage(0).node.Annots()?.size() || 0, name: lastName, tabs: S.list.length, dirty: S.dirty }; });
    await cp(); await p.waitForFunction(() => copied > 0); let g = await got(); check(g.n === 1 && /page 2/.test(g.name) && g.tabs === 2 && !g.dirty, 'Copy as PDF: one page, ready to paste', JSON.stringify(g)); if (process.env.SHOTS) { await p.evaluate(() => pageMenu(1, 300, 200)); await p.screenshot({ path: `${process.env.SHOTS}/pagecopy.png` }); await p.keyboard.press('Escape'); }
    { const n0 = await p.evaluate(() => S.pages.length); await p.evaluate(async () => { const f = await (await (await navigator.storage.getDirectory()).getFileHandle('out.pdf')).getFile(), dt = new DataTransfer(); dt.items.add(new File([f], lastName, { type: 'application/pdf' })); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
      await p.waitForFunction((n) => S.pages.length === n + 1 && !CLIP.busy, n0); check(await p.evaluate(() => S.list.length === 2), 'pasted in pdFU: that page goes in, not a new tab'); await p.keyboard.press('Control+z'); await p.waitForFunction((n) => S.pages.length === n, n0); await p.waitForTimeout(400);
      await p.evaluate(() => { copied = 0; }); await p.keyboard.press('Control+Shift+c'); await p.waitForFunction(() => copied > 0); check(await p.evaluate(() => CLIP.d.file.name === lastName), 'Ctrl+Shift+C: the page as a PDF'); await p.evaluate(() => { S.dirty = false; updateTitle(); }); }
    await p.evaluate(() => { S.items.push({ id: 901, page: 1, kind: 'signature', x: 60, y: 60, w: 120, h: 40, color: '#1a237e', width: 2, strokes: [[[0, 0], [1, 1]]], aspect: 3 }); changed(); }); await cp(); await p.waitForSelector('dialog[open]'); await p.locator('dialog[open] button', { hasText: 'Share non-editable copy' }).click(); await p.waitForFunction(() => copied > 0); g = await got(); check(g.n === 1 && !g.notes, 'a signed page: the copy can be made non-editable', JSON.stringify(g));
    await p.evaluate(() => { S.items = []; S.undo = []; S.dirty = false; renderAllAnnots(); updateTitle(); }); await p.waitForTimeout(200); }
  const tabs = () => p.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.replace(/[^A-Z]/g, '')).join(' '));
  check(/^A.*B/.test(await tabs()), 'files from Windows open as tabs', await tabs());
  const bar = await p.evaluate(() => ({ undo: !!document.querySelector('#titlebar #b-undo'), win: [...document.querySelectorAll('#tb-win i')].map((i) => getComputedStyle(i).appRegion || getComputedStyle(i).getPropertyValue('-webkit-app-region')).join(), shown: document.querySelector('#tb-win').offsetWidth, h: document.querySelector('#tb-win i').offsetHeight, tip: getComputedStyle(document.querySelector('#tb-tip')).visibility }));
  check(bar.undo && bar.shown === 138 && bar.h > 28 && bar.tip === 'hidden', 'Undo and Redo and the window buttons are in the title bar', JSON.stringify(bar));
  check(await p.evaluate(() => /^#|^rgb/.test(colour?.bar)), 'the window frame gets the theme colour');
  if (process.env.SHOTS) for (const t of ['light', 'dark']) { await p.evaluate((x) => document.querySelector(`#set-theme [data-theme=${x}]`).click(), t); await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.SHOTS}/shell_${t}.png`, clip: { x: 0, y: 0, width: 1400, height: 180 } }); }
  await p.evaluate(() => { next = 'cancel'; }); await p.click('#tab-add'); await p.waitForTimeout(400);
  check(!/C/.test(await tabs()), 'Open, then Cancel: nothing happens');
  await p.evaluate(() => { next = ''; }); await p.click('#tab-add'); await p.waitForFunction(() => document.querySelectorAll('.tab').length === 3, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(300);
  check(/C/.test(await tabs()), "Open uses Windows' window", await tabs());
  await p.click('#b-file'); await p.waitForTimeout(200);
  check(await p.isVisible('#mm-email'), 'File has Email'); await p.click('#mm-email'); await p.waitForFunction(() => mailed, null, { timeout: 8000 }).catch(() => {});
  const m = await p.evaluate(() => ({ mailed, lastName })); check(m.mailed?.subject === 'C' && m.mailed.size > 500 && m.lastName === 'C.pdf', 'Email hands over the whole PDF, with its name', JSON.stringify(m));
  // an email program that takes no files: the PDF is copied, a new message opens on OK
  await p.evaluate(() => { next = 'nomail'; }); await p.click('#b-file'); await p.click('#mm-email'); await p.waitForSelector('#dlg-msg[open]', { timeout: 8000 }).catch(() => {}); const nm = await p.innerText('#dlg-msg').catch(() => '');
  check(/paste the PDF/.test(nm) && /Ctrl\+V/.test(nm), 'no program takes the file: it says to paste it', nm); await p.click('#dlg-msg button:has-text("Open a new email")').catch(() => {}); await p.waitForTimeout(200); check(await p.evaluate(() => opened) === 'C', 'and opens a new email', await p.evaluate(() => opened));
  await p.evaluate(() => { next = ''; }); await p.click('#b-file'); await p.click('#mm-copy'); await p.waitForFunction(() => copied, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(200); check(await p.evaluate(() => copied) > 500 && /Ctrl\+V/.test(await p.innerText('#toast')), 'Copy the PDF copies the whole file', await p.innerText('#toast'));
  // quick print: one click, straight to the printer
  const qp = await p.evaluate(() => { const b = document.querySelector('#b-quickprint'), r = b.getBoundingClientRect(), u = document.querySelector('#b-saveas2').getBoundingClientRect(); return { next: Math.round(r.x - u.right), y: Math.round(r.y - u.y), w: r.width, tip: b.title || b.dataset.tip }; });
  check(qp.next >= 0 && qp.next < 8 && qp.y === 0 && qp.w > 20 && await p.evaluate(() => document.querySelector('#b-quickprint').parentNode.id === 'tb-edit'), 'the printer icon is beside Save as', JSON.stringify(qp));
  const printed = async (n) => { await p.waitForFunction((k) => jobs.length >= k && !document.querySelector('#busy.on, #busy[open]'), n, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(300); return p.evaluate(() => jobs); };
  await p.evaluate(() => { const b = document.querySelector('#b-quickprint'); b.click(); b.click(); });
  let j = await printed(1);
  check(j.length === 1 && j[0].printer === 'Office <1>' && j[0].got.length === 5 && j[0].sizes.length === 5 && j[0].got.every((g, i) => g[0] === `page${i + 1}.png` && Math.abs(g[1] / j[0].sizes[i][0] - 400 / 72) < .05), 'a double click prints once: 5 sharp pages, in order, to the usual printer', JSON.stringify(j.map((x) => [x.printer, x.sizes, x.got])));
  check(await p.evaluate(() => /Sent to Office <1>/.test(document.body.innerText)), 'and says where it went');
  await p.click('#b-settings'); await p.waitForTimeout(300); await p.click('#dlg-settings .set-tab[data-pane=general]'); await p.selectOption('#set-qp-printer', 'Shop printer');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/shell_qp.png` });
  await p.keyboard.press('Escape'); await p.click('#b-quickprint'); j = await printed(2); check(j[1]?.printer === 'Shop printer', 'another printer can be chosen in Settings');
  await p.evaluate(() => { printers = ['Office <1>']; next = 'cancel'; }); await p.click('#b-quickprint'); j = await printed(3);
  check(j[2]?.printer === 'Office <1>', 'a printer that is gone: the usual one is used'); await p.evaluate(() => { printers = []; next = ''; });
  const seen = errs.length; await p.click('#b-quickprint'); await p.waitForTimeout(600);
  check(await p.evaluate(() => jobs.length === 3 && /No printer is set up/.test(document.querySelector('#dlg-msg')?.textContent)) || /No printer is set up/.test(errs.splice(seen).join()), 'no printer: it says so');
  await p.evaluate(() => { document.querySelector('#dlg-msg')?.close(); printers = ['Office <1>']; });
  await p.click('#b-settings'); await p.waitForTimeout(200); await p.click('#dlg-settings .set-tab[data-pane=general]'); await p.click('#set-qp-on'); check(!(await p.isVisible('#b-quickprint')) && !(await p.isVisible('#set-qp-row')), 'the button can be turned off'); await p.click('#set-qp-on'); check(await p.isVisible('#b-quickprint'), 'and on again'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.click('#b-settings'); await p.waitForTimeout(300); await p.click('#dlg-settings [data-tab=general], #dlg-settings button:has-text("General")').catch(() => {}); await p.click('#sf-add'); await p.waitForTimeout(400);
  check(await p.evaluate(() => /Documents/.test(document.querySelector('#set-splash').textContent) && /Open from a folder.*Documents/.test(document.querySelector('#recent').textContent)), 'Folders on the start screen: Documents can be added');
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/shell_set.png` });
  { const h = await p.evaluate(() => [...document.querySelectorAll('#set-splash .sf-row button')].map((x) => x.offsetHeight + '/' + getComputedStyle(x).fontSize)); check(h.length === 2 && h[0] === h[1], 'Nickname and Remove are the same size', h.join(' ')); }
  // each button opens its own folder, also after a restart (a folder from pdFU's own storage has lost its key), and with two of the same name
  for (const f of ['Office/Certs', 'Shop/Certs']) { await p.evaluate((f) => { nextFolder = f; }, f); await p.click('#sf-add'); await p.waitForTimeout(300); }
  await p.keyboard.press('Escape'); await p.evaluate(() => { next = 'cancel'; }); const each = async () => { await p.evaluate(() => { places.length = 0; }); for (const i of [0, 1, 2]) { await p.evaluate((i) => document.querySelectorAll('#recent [data-rcf]')[i].click(), i); await p.waitForTimeout(200); } return p.evaluate(() => places.join()); };
  check(await each() === 'Documents,Office/Certs,Shop/Certs', 'each folder button opens its own folder', await p.evaluate(() => places.join()));
  await p.evaluate(async () => { foldersCache = await Promise.all(['Documents', 'Office/Certs', 'Shop/Certs'].map(dirAt)); }); check(await each() === 'Documents,Office/Certs,Shop/Certs', 'after a restart too', await p.evaluate(() => places.join()));
  await p.evaluate(() => { delete dirs.Documents; places.length = 0; document.querySelector('#recent [data-rcf]').click(); }); await p.waitForTimeout(300); check(await p.evaluate(() => !places.length && /can't be found/.test(document.querySelector('#dlg-msg').textContent)), 'a folder that is gone: says so, opens nothing'); await p.keyboard.press('Escape');
  await p.evaluate(async () => { next = ''; await saveFolders([foldersCache[0]]); }); await p.click('#b-settings'); await p.waitForTimeout(300); await p.click('#dlg-settings .set-tab[data-pane=general]');
  await p.click('#set-splash [data-sfx]', { timeout: 3000 }); await p.waitForTimeout(300); check(await p.evaluate(() => !document.querySelector('.rc-folder')), 'and taken off'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // nothing about quick saving folders, or a browser, anywhere in the Windows app
  const text = await p.evaluate(() => { document.querySelector('#set-folders-sec').remove(); return [...document.querySelectorAll('#dlg-settings, #help, #dlg-backup, #recent')].map((d) => d.textContent).join(' ').replace(/\s+/g, ' '); });
  const left = text.match(/.{0,50}(quick sav|(?<!Adobe.{0,18})\bEdge\b|browser|choose Leave).{0,50}/gi) || [];
  check(text.length > 5000 && !left.length && /new message in your email program/.test(text), 'Settings and Help speak of the Windows app, not of a browser', text.length + ' ' + left.join(' | '));
  const count = (w) => p.evaluate((x) => asked.filter((a) => a === x).length, w);
  const dirty = () => p.evaluate(() => QuickPDF.setTool('rect'));
  await dirty(); const r = await p.locator('.page').first().boundingBox();
  await p.mouse.move(r.x + 60, r.y + 60); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + 160, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(200);
  await p.evaluate(() => sayTo({ event: 'closing' })); await p.waitForTimeout(400);
  check(await p.isVisible('#dlg-msg') && await count('closing') === 1 && await count('close') === 0, 'the X with unsaved work: it asks');
  await p.click('#dlg-msg button:has-text("Cancel")'); await p.waitForTimeout(200); check(await count('stay') === 1 && await count('close') === 0, 'Cancel stays');
  await p.keyboard.press('Control+s'); await p.waitForTimeout(1200);
  check(await p.evaluate(() => !QuickPDF.S.dirty) && await count('save') === 0 && !(await p.isVisible('#dlg-folders')), 'Ctrl+S saves straight to the file, nothing asked');
  await p.evaluate(() => sayTo({ event: 'closing' })); await p.waitForTimeout(400); check(await count('close') === 1, 'all saved: the X just closes');
  // Windows' web part says no to every file: no folder question, and Downloads always works
  await p.evaluate(() => { S.fileHandle.queryPermission = async () => 'denied'; S.fileHandle.requestPermission = async () => 'denied'; snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 80, y: 80, w: 60, h: 40, color: '#e53935', width: 2 }); changed(); });
  await p.keyboard.press('Control+s'); await p.waitForSelector('#dlg-msg[open]'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/no.png' });
  const dl = p.waitForEvent('download', { timeout: 9000 }).catch(() => null); await p.click('#msg-ok').catch(() => {}); const d = await dl; await p.waitForTimeout(300);
  check(d && fs.statSync(await d.path()).size > 1000 && await p.evaluate(() => !QuickPDF.S.dirty) && await count('save') === 0, 'every file refused: a copy goes to Downloads', d ? d.suggestedFilename() : 'nothing came');
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

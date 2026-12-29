// Looks inside the running pdFU.exe (see run.ps1)
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const { PDFU_FOLDER: F, PDFU_DESK: D, PDFU_OUT: O } = process.env, step = process.argv[2];
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${d ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
const sl = (t) => new Promise((r) => setTimeout(r, t));
(async () => {
  let b, why = ''; for (let i = 0; i < 40 && !b; i++) { b = await chromium.connectOverCDP('http://127.0.0.1:9333').catch((e) => { why = e.message; return null; }); if (!b) await sl(500); }
  if (!b) { console.log('FAIL pdFU could not be reached: ' + why.slice(0, 600)); process.exit(1); }
  let p; for (let i = 0; i < 40 && !p; i++) { p = b.contexts().flatMap((c) => c.pages()).find((q) => q.url().startsWith('http://127.0.0.1:8125')); if (!p) await sl(300); }
  await p.waitForFunction(() => window.QuickPDF && window.pdfuShell, null, { timeout: 30000 });
  const windows = () => b.contexts().flatMap((c) => c.pages()).filter((q) => q.url().startsWith('http://127.0.0.1:8125'));
  const tabs = () => p.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.replace(/[×✓•]/g, '').trim()).join(', '));
  const has = async (n) => { await p.waitForFunction((k) => document.querySelectorAll('.tab').length >= k && !!QuickPDF.S.pdf, n, { timeout: 20000 }).catch(() => {}); await sl(800); return tabs(); };
  const draw = async () => {
    await p.evaluate(() => QuickPDF.setTool('rect')); const r = await p.locator('.page').first().boundingBox();
    await p.mouse.move(r.x + 80, r.y + 90); await p.mouse.down(); await p.mouse.move(r.x + 220, r.y + 200, { steps: 4 }); await p.mouse.up(); await sl(300);
  };
  const saves = async (file, what) => {
    const before = fs.statSync(file).size; await draw(); await p.keyboard.press('Control+s');
    await p.waitForFunction(() => !QuickPDF.S.dirty, null, { timeout: 8000 }).catch(() => {}); await sl(300);
    const asked = await p.evaluate(() => document.querySelector('dialog[open]')?.id || '');
    check(fs.statSync(file).size !== before && !asked, what, `${before} → ${fs.statSync(file).size} bytes ${asked}`);
  };
  if (step === 'closed') {
    const t = await has(3); check(/PO 1.*PO 2.*PO 3/.test(t), 'pdFU closed, 3 files selected, Enter: 3 tabs, in order', t);
    const name = await p.evaluate(() => QuickPDF.S.fileName); await saves(path.join(F, name), 'Ctrl+S saves to a Desktop folder with nothing asked');
    const u = await p.evaluate(() => ({ undo: !!document.querySelector('#titlebar #b-undo'), win: document.querySelector('#tb-win').offsetWidth, w: innerWidth, h: innerHeight, mail: !document.querySelector('#mm-email').hidden, share: !document.querySelector('#mm-share').hidden, region: getComputedStyle(document.querySelector('.w-max')).getPropertyValue('app-region') }));
    check(u.undo && u.win > 100 && u.mail, 'title bar and Email are there', JSON.stringify(u));
    const at0 = await p.evaluate(() => pathOf(QuickPDF.S.fileHandle)), odd = await p.evaluate(() => pdfuShell.call('showfile', { path: 'C:\\Windows\\notepad.exe' }).then(() => 'shown', () => 'no')); check(at0 === path.join(F, name) && odd === 'no', 'Properties knows where the file is; only PDFs are shown in their folder', at0 + ' ' + odd);
    // email: the copy Windows would attach
    const m = await p.evaluate(async () => { const h = (await pdfuShell.call('mailfile', { name: 'PO: 1?.pdf' })).handles[0]; const w = await h.createWritable(); await w.write('%PDF test'); await w.close(); return h.name; });
    const mails = path.join(process.env.PDFU_TEST_DATA, 'Mail'), at = path.join(mails, fs.readdirSync(mails)[0], m);
    check(m === 'PO_ 1_.pdf' && fs.readFileSync(at, 'utf8') === '%PDF test', 'the copy for an email can be written', m);
    const left = await p.evaluate(async () => (await pdfuShell.call('forget')).left); check(left === 0 && !fs.readdirSync(mails).length, 'and Clear in Settings deletes it', String(left));
    // Copy the PDF: Windows has the file itself on its clipboard
    const cb = await p.evaluate(async () => { const h = (await pdfuShell.call('mailfile', { name: 'Copied.pdf' })).handles[0]; const w = await h.createWritable(); await w.write('%PDF copy'); await w.close(); return (await pdfuShell.call('copy', {}, [h])).copied; });
    const on = require('child_process').spawnSync('powershell', ['-STA', '-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::GetFileDropList()'], { encoding: 'utf8' }).stdout.trim();
    check(cb && /Copied\.pdf$/.test(on) && fs.readFileSync(on, 'utf8') === '%PDF copy', 'Copy puts the file on the clipboard', on);
    // the window buttons, pressed as a person does (run.ps1 looks at the window)
    const g = await p.evaluate(() => { const r = document.querySelector('.w-max').getBoundingClientRect(); return { x: screenX + (outerWidth - innerWidth) / 2 + r.x + 23, y: screenY + r.y + 15, dpr: devicePixelRatio }; }); console.log('max button', JSON.stringify(g));
  } else if (step === 'open') {
    const t = await has(4); check(/PO 1.*PO 2.*PO 3.*PO 4/.test(t) && t.split(',').length === 4, 'pdFU open, 2 more (one of them already open): 4 tabs', t);
  } else if (step === 'no') {                            // Windows' web part remembers a no to files (an early test copy did that) ...
    await has(1); check(await p.evaluate(() => S.fileHandle.queryPermission({ mode: 'readwrite' })) === 'denied', 'the no is there'); await p.evaluate(() => { S.dirty = false; pdfuShell.call('close'); }).catch(() => {});
  } else if (step === 'yes') {                           // ... and the next start puts it right
    await has(1); await saves(path.join(F, 'PO 1.pdf'), 'a remembered no is put right: it saves with nothing asked');
  } else if (step === 'desktop') {
    const t = await has(5); check(/On the Desktop/.test(t), 'a file right on the Desktop opens', t);
    await p.waitForFunction(() => /On the Desktop/.test(QuickPDF.S.fileName), null, { timeout: 8000 }).catch(() => {});
    await saves(path.join(D, 'On the Desktop.pdf'), 'and saves with nothing asked');
  } else if (step === 'combine') {                     // two files, right-click, Combine in pdFU
    await p.waitForFunction(() => S.fileName === 'Combined.pdf' && S.pages.length === 10 && !ORG.on, null, { timeout: 20000 }).catch(() => {}); await sl(400);
    const c = await p.evaluate(() => [S.fileName, S.pages.length, S.dirty, S.list.length].join()); check(/^Combined\.pdf,10,true/.test(c), 'Combine in pdFU: one new PDF of both', c);
    await p.evaluate(async () => { S.dirty = false; await closeListFile(S.listIdx); });
  } else if (step === 'single') {                      // "combine" with one: it just opens. Then the taskbar's list
    await p.evaluate(() => { document.querySelector('dialog[open]')?.close(); return taskbarNow(); }); await sl(1500);
    const all = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Recent', 'CustomDestinations'), has = (n) => fs.existsSync(all) && fs.readdirSync(all).some((f) => { try { return fs.readFileSync(path.join(all, f)).includes(Buffer.from(n, 'utf16le')); } catch (e) { return false; } });
    const paths = await p.evaluate(async () => (await recentList()).map((r) => r.path)); check(paths.length > 1 && has(paths[0]), 'the taskbar icon lists the recent files', JSON.stringify(paths));
    const odd = await p.evaluate(() => pdfuShell.call('recent', { paths: ['C:\\Windows\\notepad.exe'] }).then((r) => JSON.stringify(r.gone), (e) => e.message)); check(!has('notepad.exe') && !has(paths[0]), 'only files opened with pdFU; none: an empty list', odd);
    await p.evaluate(() => taskbarNow()); await sl(800); check(has(paths[0]), 'and back again');
  } else if (step === 'full') {
    const s = await p.evaluate(() => ({ on: !!document.fullscreenElement, bars: document.querySelector('#titlebar').offsetHeight + document.querySelector('#bar1').offsetHeight, w: innerWidth, h: innerHeight, sw: screen.width, sh: screen.height })); check(s.on && !s.bars && s.w === s.sw && s.h === s.sh, 'F11: only the page, on the whole screen', JSON.stringify(s));
  } else if (step === 'notfull') {
    const s = await p.evaluate(() => ({ on: !!document.fullscreenElement, bars: document.querySelector('#titlebar').offsetHeight, w: innerWidth })); check(!s.on && s.bars > 20, 'and back to the window', JSON.stringify(s));
  } else if (step === 'dragfrom') {                    // where the drag button is on the screen, for run.ps1
    const r = await p.evaluate(() => { const r = document.querySelector('#b-dragout').getBoundingClientRect(); return [Math.round(screenX + (outerWidth - innerWidth) / 2 + r.x + r.width / 2), Math.round(screenY + (outerHeight - innerHeight) - (outerWidth - innerWidth) / 2 + r.y + r.height / 2)]; }); fs.writeFileSync(path.join(O, 'from.txt'), r.join(' ')); console.log('drag from', r.join());
  } else if (step === 'dragged') {
    const f = path.join(O, 'dropped.txt'), got = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim() : '', name = await p.evaluate(() => S.fileName), said = await p.evaluate(() => document.querySelector('#status').textContent + ' / ' + document.querySelector('#toast').textContent + ' / ' + (document.querySelector('dialog[open]')?.innerText || ''));
    check(got.endsWith('\\' + name) && fs.existsSync(got) && fs.statSync(got).size > 500, 'the PDF dragged out arrives in another program', got + ' | ' + said);
  } else if (step === 'tabfrom' || step === 'tabfrom2' || step === 'tabready') {        // where the open tab is on the screen (2: in the second window, with only that tab)
    if (step === 'tabready') { await draw(); await draw(); await sl(400); }
    let q = p; if (step === 'tabfrom2') { for (const x of windows()) if (await x.evaluate(() => S.list.length) === 1) q = x; await q.evaluate(() => pdfuShell.call('front')); await sl(800); }
    await q.evaluate(() => document.querySelector('.tab.cur').scrollIntoView()); const r = await q.evaluate(() => { const r = document.querySelector('.tab.cur').getBoundingClientRect(); return [Math.round(screenX + (outerWidth - innerWidth) / 2 + r.x + 40), Math.round(screenY + (outerHeight - innerHeight) - (outerWidth - innerWidth) / 2 + r.y + r.height / 2)]; }); fs.writeFileSync(path.join(O, 'from.txt'), r.join(' ')); console.log('tab from', r.join());
  } else if (step === 'tabdropped') {
    const f = path.join(O, 'dropped.txt'), got = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim() : '', name = await p.evaluate(() => S.fileName);
    check(got.endsWith('\\' + name) && fs.existsSync(got) && windows().length === 1 && (await tabs()).includes(name.replace(/\.pdf$/, '')), 'a tab let go over another program: the PDF arrives there, the tab stays', got + ' | ' + windows().length);
    await draw(); await draw();                        // unsaved, for the next ones
  } else if (step === 'tabesc') {
    const s = await p.evaluate(() => [S.dirty, S.items.length, S.fileName].join()); check(windows().length === 1 && /^true,/.test(s), 'Esc while dragging it: nothing happens', s);
  } else if (step === 'two') {                         // the tab's own window, and both of them save at the same time
    const w = []; for (const x of windows()) { await x.waitForFunction(() => window.QuickPDF && S.pdf && !isBusy(), null, { timeout: 20000 }).catch(() => {}); w.push([x, await x.evaluate(async () => ({ n: S.list.length, name: S.fileName, dirty: S.dirty, items: S.items.length, undo: S.undo.length, path: S.fileHandle && await pathOf(S.fileHandle), all: S.list.map((e) => e.name).join('|'), at: [screenX, screenY, outerWidth, outerHeight].join() }))]); }
    console.log(JSON.stringify(w.map((x) => x[1]))); check(w.length === 2, 'let go on the desktop: a second window', String(w.length)); if (w.length !== 2) process.exit(1);
    const two = w.find((x) => x[1].n === 1), one = w.find((x) => x !== two); check(two && two[1].dirty && two[1].items >= 2 && two[1].undo >= 2 && fs.existsSync(two[1].path || '') && !one[1].all.includes(two[1].name), 'the tab moved there, with its unsaved work and Undo');
    const f = await one[0].evaluate(async () => (S.fileHandle ? pathOf(S.fileHandle) : '')), was = [f, two[1].path].map((x) => fs.statSync(x).size), n = two[1].items;
    for (const [x] of w) { await x.evaluate(() => { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 300, w: 80, h: 60, color: '#0060d0', width: 2, opacity: 1 }); changed(); }); }
    await Promise.all(w.map(([x]) => x.evaluate(() => save()))); await sl(800); const now = [f, two[1].path].map((x) => fs.statSync(x).size), left = await Promise.all(w.map(([x]) => x.evaluate(() => S.dirty || !!document.querySelector('dialog[open]'))));
    check(f !== two[1].path && now.every((s, i) => s !== was[i]) && !left.some(Boolean), 'both windows save at the same time, nothing asked', `${was} then ${now} ${left}`);
    const marks = await two[0].evaluate(async () => { const b = new Uint8Array(await (await S.fileHandle.getFile()).arrayBuffer()), d = await S.pdfjs.getDocument(docParams(b.slice())).promise; return (await readMarks(d, b)).items.length; }); check(marks === n + 1, 'and its file has every mark', `${marks} of ${n + 1}`);
    await two[0].evaluate(() => { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 400, w: 80, h: 60, color: '#0060d0', width: 2, opacity: 1 }); changed(); });
  } else if (step === 'elsewhere') {                   // opened from the folder while the first window has it: that one shows it
    const s = []; for (const x of windows()) s.push(await x.evaluate(() => [S.list.length, S.fileName, document.hasFocus()])); const many = s.find((x) => x[0] > 1), one = s.find((x) => x[0] === 1); check(many && one && many[1] === 'PO 1.pdf', 'a PDF open in the other window: it is shown there, not opened twice', JSON.stringify(s));
  } else if (step === 'ownpage') {
    const w = []; for (const x of windows()) { await x.waitForFunction(() => window.QuickPDF && S.pdf && !isBusy(), null, { timeout: 20000 }).catch(() => {}); w.push(await x.evaluate(() => [S.list.length, S.fileName, S.dirty, S.items.length, S.undo.length])); }
    const two = w.find((x) => x[0] === 1); check(w.length === 2 && two && two[2] && two[4] >= 2, 'maximized, a tab let go over the page: its own window, with its unsaved work and Undo', JSON.stringify(w));
  } else if (step === 'one') {
    const s = await p.evaluate(() => [S.list.length, S.fileName, S.dirty, S.items.length].join()); check(windows().length === 1 && /,true,/.test(s) && !(await p.evaluate(() => isBusy())), 'dropped on the first window: its tab is back there, unsaved work and all, and the empty window is gone', `${windows().length} ${s}`);
    await p.evaluate(() => save()); await sl(500); check(!(await p.evaluate(() => S.dirty)), 'and it saves with nothing asked');
    const q = (v) => require('child_process').spawnSync('reg', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', '/v', 'Start_TrackDocs', '/t', 'REG_DWORD', '/d', v, '/f']);
    q('0'); await sl(500); const off = await p.evaluate(async () => { await taskbarNow(); return taskbarOff; }); q('1'); await sl(500); const on = await p.evaluate(async () => { await taskbarNow(); return taskbarOff; }); check(off && !on, 'Windows set to show no recent files: pdFU knows', `${off} ${on}`);
  } else if (step === 'printverb') {
    const ok = await p.waitForFunction(() => /10 pages in 2 files/.test(document.querySelector('#toast').innerText), null, { timeout: 40000 }).then(() => true, () => false); check(ok, 'Print with pdFU: both files, straight to the printer', ok ? '' : await p.evaluate(() => document.querySelector('#toast').innerText + ' ' + (document.querySelector('dialog[open]')?.innerText || '')));
  } else if (step === 'changed') {                     // the open file, saved by another program
    const name = await p.evaluate(() => S.fileName), f = [path.join(D, name), path.join(F, name)].find((x) => fs.existsSync(x)); await sl(3500); const early = await p.evaluate(() => document.querySelector('#changed').classList.contains('on'));
    const was = fs.readFileSync(f); fs.writeFileSync(f, Buffer.concat([was, Buffer.from('\n% changed\n')])); const said = await p.waitForSelector('#changed.on', { timeout: 10000 }).then(() => true, () => false); check(!early && said, 'an open file changed by another program: it says so', name + ' ' + early);
    await p.click('#changed-go').catch(() => {}); await sl(1500); const s = await p.evaluate(() => [document.querySelector('#changed').classList.contains('on'), S.pages.length, S.dirty]); check(!s[0] && s[1] === 5 && !s[2], 'and loads the new version', s.join());
  } else if (step === 'print') {                       // one click, no window; then what came out, against the page itself
    const paper = process.env.PDFU_PAPER;
    await p.evaluate(() => { const k = 'quickpdf.quickPrint.v1'; localStorage.setItem(k, JSON.stringify({ printer: 'pdFU test printer' })); });
    const names = await p.evaluate(async () => { const r = await pdfuShell.call('printers'); return JSON.stringify([r.usual, r.names]); }); check(/pdFU test printer/.test(names), 'Windows gives its printers', names);
    const t0 = Date.now(); await p.click('#b-quickprint');
    await p.waitForFunction(() => /Sent to pdFU test printer/.test(document.body.innerText) || document.querySelector('#dlg-msg[open]'), null, { timeout: 60000 }).catch(() => {});
    console.log('sent after', Date.now() - t0, 'ms', await p.evaluate(() => document.querySelector('#dlg-msg[open]')?.innerText || ''));
    let size = 0; for (let i = 0; i < 40; i++) { const s = fs.existsSync(paper) ? fs.statSync(paper).size : 0; if (s && s === size) break; size = s; await sl(1000); }
    const ink = (b64) => p.evaluate(async (b) => {
      const d = await QuickPDF.S.pdfjs.getDocument(QuickPDF.docParams(b ? Uint8Array.from(atob(b), (c) => c.charCodeAt(0)) : (await QuickPDF.currentBytes()).slice())).promise, out = [];
      for (let n = 1; n <= d.numPages; n++) {
        const g = await d.getPage(n), v = g.getViewport({ scale: 1 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const x = c.getContext('2d'); await g.render({ canvasContext: x, viewport: v }).promise;
        const a = x.getImageData(0, 0, c.width, c.height).data; let l = 1e9, t = 1e9, r = 0, m = 0; for (let i = 0; i < a.length; i += 4) if (a[i + 1] < 128) { const q = i / 4, X = q % c.width, Y = q / c.width | 0; l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); m = Math.max(m, Y); }
        out.push([Math.round(v.width), Math.round(v.height), l, t, r, m]);
      } return out; }, b64);
    const is = size ? await ink(fs.readFileSync(paper).toString('base64')) : [], was = await ink('');
    // the sheet can be another size than the page (then it is centred, or made to fit); page 1 has a box drawn on it
    const same = is.length === was.length && is.slice(1).every((a, j) => { const i = j + 1, o = was[i], k = Math.min(1, a[0] / o[0], a[1] / o[1]), dx = (a[0] - o[0] * k) / 2, dy = (a[1] - o[1] * k) / 2; return [2, 3, 4, 5].every((n) => Math.abs(a[n] - (o[n] * k + (n % 2 ? dy : dx))) < 9); });
    check(is.length === 5 && same, 'quick print: every page on paper, in place and at its size', `${size} bytes, page then paper: ${JSON.stringify([was[0], is[0], was[4], is[4]])}`);
    check(!fs.existsSync(path.join(process.env.PDFU_TEST_DATA, 'Print')) || !fs.readdirSync(path.join(process.env.PDFU_TEST_DATA, 'Print')).length, 'nothing is left behind');
  } else if (step === 'windows') {                     // Windows' own Save and Open windows, in Documents
    const docs = process.env.PDFU_DOCS, as = path.join(docs, 'Saved as.pdf'), other = path.join(docs, 'In Documents.pdf');
    const type = (t) => { const r = require('child_process').spawnSync('powershell', ['-NoProfile', '-Command', `Start-Sleep 2; Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.SendKeys]::SendWait('${t}{ENTER}')`]); if (r.status) console.log(String(r.stderr)); };
    fs.copyFileSync(path.join(F, 'PO 3.pdf'), other);
    await p.click('#b-file'); await p.click('#b-saveas'); await sl(1500);
    const d = await p.evaluate(() => document.querySelector('dialog[open]')?.id || ''); if (d) console.log('dialog', d);
    type(as); await sl(2500);
    check(fs.existsSync(as) && fs.statSync(as).size > 1000, 'Save as, in Documents', fs.existsSync(as) ? `${fs.statSync(as).size} bytes` : 'not there');
    const n = await p.evaluate(() => document.querySelectorAll('.tab').length);
    p.click('#tab-add').catch(() => {}); await sl(1000); type(other); const t = await has(n + 1); check(/In Documents/.test(t), 'Open, from Documents', t);
    await p.waitForFunction(() => /In Documents/.test(QuickPDF.S.fileName), null, { timeout: 8000 }).catch(() => {});
    await saves(other, 'and saves in Documents with nothing asked');
    await draw();                                       // unsaved, for the X
  } else if (step === 'online') {
    check(await p.evaluate(() => !!window.QuickPDF && !!window.pdfuShell), 'back online: Try again opens pdFU');
  } else if (step === 'unsaved') {
    const q = await p.evaluate(() => (document.querySelector('#dlg-msg[open]')?.innerText || '').replace(/\s+/g, ' '));
    check(/not saved/.test(q), 'the X with unsaved work: it asks', q);
    await p.click('#dlg-msg button:has-text("Cancel")').catch(() => {}); await sl(4500);        // past "isn't answering"
    await p.keyboard.press('Control+s'); await sl(1500); check(!(await p.evaluate(() => QuickPDF.S.dirty)), 'Cancel stays, and it can be saved');
  } else if (step === 'update') {                       // a new version while files are open: Save and restart
    const sw = path.join(process.env.TEMP, 'pdfu-site', 'pdFU', 'sw.js'), kept = await p.evaluate(() => QuickPDF.S.fileName), next = path.join(F, 'PO 2.pdf');
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    if (process.env.PDFU_TWO) { require('child_process').spawn(process.env.PDFU_TWO, [next], { detached: true, stdio: 'ignore' }).unref(); await has(2); }
    const all = await p.evaluate(() => S.list.map((e) => e.name)), at = all.map((n) => [path.join(D, n), path.join(F, n), path.join(process.env.PDFU_DOCS, n)].find((x) => fs.existsSync(x))), was = at.map((f) => fs.statSync(f).size);
    for (let i = 0; i < all.length; i++) { await p.evaluate((i) => openEntry(i), i); await sl(500); await draw(); }
    console.log('allowed', JSON.stringify(await p.evaluate(async () => { const o = []; for (const e of S.list) { const h = e.handle || S.fileHandle; o.push([e.name, h && await h.queryPermission({ mode: 'readwrite' })]); } return o; })));
    fs.appendFileSync(sw, '\n// another version ' + Date.now());
    await p.evaluate(async () => { window.wrong = []; addEventListener('unhandledrejection', (e) => wrong.push(String(e.reason))); (await navigator.serviceWorker.getRegistration()).update(); window.same = true; });
    await p.waitForSelector('#update.on', { timeout: 20000 }); await p.click('#update-go'); await p.waitForSelector('#dlg-msg[open]'); await p.click('#msg-ok');
    const again = await p.waitForFunction(() => !window.same && window.QuickPDF, null, { timeout: 15000 }).then(() => true, () => false);
    const why = again ? '' : await p.evaluate(() => [document.querySelector('#status').textContent, document.querySelector('dialog[open]')?.innerText, S.dirty, anyUnsaved(), wrong.join()].join(' | ')).catch((e) => e.message);
    check(again && at.every((f, i) => fs.statSync(f).size !== was[i]), `Save and restart with ${all.length} file${all.length > 1 ? 's' : ''}: saved, and restarted`, `${why} ${was} then ${at.map((f) => fs.statSync(f).size)}`);
  } else if (step === 'mail') {                         // no email program here: it is ready to paste instead
    const r = await Promise.race([p.evaluate(async () => { const h = (await pdfuShell.call('mailfile', { name: 'To send.pdf' })).handles[0]; const w = await h.createWritable(); await w.write('%PDF mail'); await w.close(); return pdfuShell.call('mail', { subject: 'To send' }, [h]); }), sl(20000).then(() => null)]);
    check(r && r.result > 1 && r.copied, 'no email program: the PDF is copied to paste', JSON.stringify(r));
  } else {
    await sl(1500); await p.waitForSelector('.rc-row', { timeout: 10000 }).catch(() => {});
    const n = await p.evaluate(() => document.querySelectorAll('.rc-row').length); check(n >= 1, 'recent files are remembered', String(n));
    await p.click('.rc-row >> nth=0').catch(() => {}); const t = await has(1); check(!!t, 'a recent file opens with nothing asked', t);
    const name = await p.evaluate(() => QuickPDF.S.fileName).catch(() => ''); const f = [path.join(D, name || '-'), path.join(F, name || '-'), path.join(process.env.PDFU_DOCS, name || '-')].find((x) => fs.existsSync(x));
    { await p.click('#b-props'); await p.waitForSelector('#dlg-props[open]'); const w = await p.evaluate(() => [document.querySelector('#pp-where').hidden, document.querySelector('#pp-path').textContent]); check(!w[0] && !!f && w[1] === path.dirname(f), 'Properties: its folder, also from the recent files', w.join()); await p.click('#pp-folder'); await sl(2500); check(await p.evaluate(() => !document.querySelector('#dlg-msg[open]')), 'Show in folder opens it'); await p.keyboard.press('Escape'); await p.bringToFront(); await sl(500); }
    if (f) await saves(f, 'and saves with nothing asked'); else check(false, 'found the recent file', name);
  }
  await p.screenshot({ path: path.join(O, step + '-page.png') }).catch(() => {});
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });

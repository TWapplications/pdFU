// Work never goes missing on the way: opening a file that then doesn't open, words still being typed (a text box or a
// comment) when the tab changes, closes or the window goes, saving as a download, and a file changed by someone else
// that has the same size and time.
const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { b: ctx } = await require('./profile')({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }), errs = [];
  const start = async (init) => {
    const p = await ctx.newPage(); p.left = 0; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { if (d.type() === 'beforeunload') p.left++; d.accept().catch(() => {}); });
    if (init) await p.addInitScript(init); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    p.go = async (i) => { await p.evaluate((i) => openEntry(i), i); await p.waitForTimeout(400); };
    p.texts = () => p.evaluate(() => S.items.map((i) => i.text).filter(Boolean).join('|'));
    p.tabs = () => p.evaluate(() => [...document.querySelectorAll('#tablist .tab')].map((t) => (t.classList.contains('cur') ? '*' : '') + t.querySelector('.nm').textContent + (t.querySelector('.dot') ? '●' : '')).join(' '));
    p.open = async (...f) => { await p.setInputFiles('#file-input', f.map((n) => SP + n)); await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(500); };
    p.type = async (t, done = true) => { await p.evaluate(() => setTool('text')); const r = await p.locator('.page').first().boundingBox(); await p.mouse.click(r.x + 120, r.y + 90); await p.waitForFunction(() => S.editor); await p.keyboard.type(t); if (done) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } };
    p.note = async (t) => { await p.evaluate(() => { localStorage.setItem('quickpdf.authorAsked.v1', 'true'); saveJson(AUTHOR_ASKED_KEY, true); setTool('note'); }); const r = await p.locator('.page').first().boundingBox(); await p.mouse.click(r.x + 200, r.y + 200); await p.waitForSelector('#note-pop.open'); await p.keyboard.type(t); };
    p.kept = () => p.evaluate(async () => { const r = await idbTx([DRAFT_STORE], 'readonly', (tx, out) => { const q = tx.objectStore(DRAFT_STORE).getAll(); q.onsuccess = () => (out.v = q.result); }); return r.v.map((m) => (m.sealed ? 'sealed' : JSON.parse(m.items).map((i) => i.text).join('+'))).join('|'); });
    return p;
  };
  const parts = {
    async cancelled() {
      console.log('== a file that does not open leaves the one you were on as it was');
      const p = await start(); await p.open('five.pdf'); await p.type('KEEP ME');
      await p.setInputFiles('#file-input', SP + 'chain_src.pdf'); await p.waitForSelector('#dlg-pass[open]'); await p.click('#pass-cancel'); await p.waitForTimeout(600);
      check(await p.evaluate(() => S.dirty) && (await p.texts()) === 'KEEP ME', 'password cancelled: still unsaved, markup there', await p.tabs());
      check(await p.evaluate(() => unsavedTabs().length === 1 && !S.list.some((e) => e.stash)), 'Save all counts it');
      await p.evaluate(() => { closeListFile(0); }); check(await p.waitForSelector('#dlg-msg[open]', { timeout: 3000 }).then(() => true, () => false), 'closing its tab asks first');
      await p.click('#msg-cancel').catch(() => {}); await p.waitForTimeout(200);
      await p.waitForTimeout(1500); check((await p.kept()) === 'KEEP ME', 'its recovery copy is still there', await p.kept());
      // a file that is broken, and one that is gone: the same
      fs.writeFileSync(OUT + 'nl_broken.pdf', 'this is not a PDF'); await p.setInputFiles('#file-input', OUT + 'nl_broken.pdf'); await p.waitForSelector('#dlg-msg[open]'); await p.click('#msg-ok'); await p.waitForTimeout(400);
      check(await p.evaluate(() => S.dirty) && (await p.texts()) === 'KEEP ME', 'a damaged file: the same', await p.tabs());
      await p.evaluate(() => { S.list.push({ name: 'gone.pdf', handle: { getFile: async () => { throw new Error('gone'); } } }); openEntry(S.list.length - 1); }); await p.waitForSelector('#dlg-msg[open]'); await p.click('#msg-ok'); await p.waitForTimeout(400);
      check(await p.evaluate(() => S.dirty) && (await p.texts()) === 'KEEP ME', 'a file that is gone: the same', await p.tabs());
      await p.evaluate(() => { S.list.push({ name: 'half.pdf', file: S.list[0].file }); const real = buildPages; window.buildPages = async () => { window.buildPages = real; throw new Error('half way'); }; openEntry(S.list.length - 1); }); await p.waitForSelector('#dlg-msg[open]'); await p.click('#msg-ok'); await p.waitForTimeout(1200);
      check(await p.evaluate(() => S.dirty && S.listIdx === 0 && S.fileName === 'five.pdf' && S.pages.length === 5) && (await p.texts()) === 'KEEP ME', 'one that fails half way: back to yours', await p.tabs());
      await p.close();
      // closing a tab when the one that would show next can't open
      const q = await start(); await q.open('extra.pdf', 'five.pdf'); await q.evaluate(() => { S.list[1].file = null; S.list[1].handle = { getFile: async () => { throw new Error('gone'); } }; closeListFile(0); });
      await q.waitForSelector('#dlg-msg[open]'); await q.click('#msg-ok'); await q.waitForTimeout(500);
      check(await q.evaluate(() => !S.pdf && !S.list.length), 'closing a tab whose neighbour is gone: no leftover on the screen', await q.tabs()); await q.close();
    },
    async typing() {
      console.log('== words still being typed when the tab changes or closes');
      const p = await start(); await p.open('five.pdf', 'extra.pdf');
      await p.note('half a comment'); await p.keyboard.press('Control+PageDown'); await p.waitForFunction(() => S.fileName === 'extra.pdf'); await p.waitForTimeout(400);
      check(/five●/.test(await p.tabs()), 'a comment, then Ctrl+PgDn: the tab shows unsaved', await p.tabs());
      await p.go(0); check((await p.texts()) === 'half a comment', 'and the comment is there on coming back', await p.texts());
      await p.evaluate(() => { S.items = []; S.undo = []; changed(); S.dirty = false; updateTitle(); });
      await p.note('second'); await p.evaluate(() => { closeListFile(0); }); check(await p.waitForSelector('#dlg-msg[open]', { timeout: 3000 }).then(() => true, () => false), 'closing a tab with an unfinished comment asks');
      await p.click('#msg-cancel').catch(() => {}); await p.waitForTimeout(200); check((await p.texts()) === 'second', 'Cancel keeps it', await p.texts());
      await p.evaluate(() => { S.items = []; changed(); S.dirty = false; updateTitle(); });
      await p.type('unfinished', false); await p.evaluate(() => { closeListFile(0); }); check(await p.waitForSelector('#dlg-msg[open]', { timeout: 3000 }).then(() => true, () => false), 'the same with an unfinished text box');
      await p.click('#msg-cancel').catch(() => {}); await p.waitForTimeout(200); check((await p.texts()) === 'unfinished', 'Cancel keeps it', await p.texts());
      await p.evaluate(() => { S.items = []; changed(); S.dirty = false; updateTitle(); });
      await p.note(''); await p.go(1); check(!/five●/.test(await p.tabs()), 'an empty comment is not a change', await p.tabs());
      await p.close();
    },
    async recovery() {
      console.log('== words still being typed are in the recovery copy');
      for (const [kind, words] of [['text', 'three lines of typing'], ['note', 'a long comment']]) {
        const p = await start(); await p.open('five.pdf');
        if (kind === 'text') await p.type(words, false); else await p.note(words);
        await p.waitForTimeout(2200);
        check((await p.kept()) === words, kind + ': kept while typing', await p.kept());
        check(await p.evaluate((k) => (k === 'text' ? !!S.editor : !!NOTE) && !S.dirty, kind), kind + ': and you are still typing, nothing closed');
        await p.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); dispatchEvent(e); window.__asked = e.defaultPrevented; leaveAsked = 0; }); check(await p.evaluate(() => __asked), kind + ': closing the window asks');
        const url = p.url(); await p.close({ runBeforeUnload: false });                      // gone, as in a crash
        const q = await start(); await q.waitForSelector('#dlg-recover[open]', { timeout: 6000 }).catch(() => {});
        await q.click('[data-rec]', { timeout: 3000 }).catch(() => {}); await q.waitForFunction(() => S.pdf && S.dirty, null, { timeout: 8000 }).catch(() => {}); await q.waitForTimeout(400);
        check((await q.texts()) === words, kind + ': recovered after a crash', await q.texts());
        await q.evaluate(() => undo()); check((await q.texts()) === '', kind + ': and Undo takes it off');
        await q.evaluate(async () => { S.dirty = false; await dropDraft(); }); await q.close();
      }
      const p = await start(); await p.open('five.pdf'); await p.type('oops', false); await p.waitForTimeout(1800); for (let i = 0; i < 4; i++) await p.keyboard.press('Backspace'); await p.keyboard.press('Escape'); await p.waitForTimeout(1800);
      check((await p.kept()) === '' && !(await p.evaluate(() => S.dirty)), 'typed and taken out again: no copy left behind', await p.kept());
      await p.note('oops'); await p.waitForTimeout(1800); await p.click('#np-del'); await p.waitForTimeout(1800); check((await p.kept()) === '', 'a comment deleted before it was finished: the same', await p.kept());
      // changing words that are there already
      await p.type('first'); await p.evaluate(async () => { S.dirty = false; updateTitle(); await dropDraft(); }); await p.evaluate(() => openEditor(S.pages[0], S.items[0])); await p.keyboard.press('End'); await p.keyboard.type(' second'); await p.waitForTimeout(1800);
      check((await p.kept()) === 'first second' && (await p.texts()) === 'first', 'more words in an existing box: kept, the page itself waits', await p.kept());
      await p.evaluate(async () => { commitEditor(); S.dirty = false; await dropDraft(); }); await p.close();
    },
    async download() {
      console.log('== saved as a download');
      const p = await start(() => { delete window.showSaveFilePicker; delete window.showOpenFilePicker; delete window.showDirectoryPicker; }); await p.open('five.pdf', 'extra.pdf'); await p.type('DOWNLOADED');
      const d = p.waitForEvent('download'); await p.keyboard.press('Control+s'); await d; await p.waitForFunction(() => !S.dirty); await p.waitForTimeout(300);
      await p.go(1); await p.go(0); check((await p.texts()) === 'DOWNLOADED', 'to another tab and back: what was saved shows, not the file from before', (await p.texts()) + ' ' + await p.tabs());
      check(!(await p.evaluate(() => S.dirty)), 'and it counts as saved'); await p.close();
      // a file with a place on disk, whose Save as window failed: downloaded, and the file on disk is still not taken for someone else's
      const q = await start(); await q.evaluate(async (a) => { window.__h = async (n) => (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }); FileSystemFileHandle.prototype.queryPermission = async () => 'granted';
        for (const n of ['x.pdf', 'y.pdf']) { const w = await (await __h(n)).createWritable(); await w.write(new Uint8Array(a)); await w.close(); } window.showSaveFilePicker = async () => { throw new Error('not allowed here'); };
        await openFiles([{ handle: await __h('x.pdf'), name: 'x.pdf' }, { handle: await __h('y.pdf'), name: 'y.pdf' }]); }, [...fs.readFileSync(SP + 'five.pdf')]);
      await q.waitForFunction(() => S.pages[0]?.base); await q.waitForTimeout(500); await q.type('COPY');
      const e = q.waitForEvent('download'); await q.evaluate(() => { saveAs(); }); await e; await q.waitForFunction(() => !S.dirty); await q.go(1); await q.go(0);
      check((await q.texts()) === 'COPY', 'Save as that fell back to a download: the same', await q.texts());
      await q.evaluate(() => save()); await q.waitForFunction(() => !document.querySelector('#busy').classList.contains('on')); check(!(await q.evaluate(() => document.querySelector('#dlg-msg').open)), 'then Save goes to the file, with no false warning');
      await q.go(1); await q.go(0); check((await q.texts()) === 'COPY' && await q.evaluate(async () => (await (await __h('x.pdf')).getFile()).size === S.list[0].handle && 0 || !S.list[0].kept), 'and from then on the file itself is read'); await q.close();
    },
    async sametime() {
      console.log('== changed by someone else, with the same size and time');
      const p = await start(); await p.evaluate(async (a) => { window.__h = async (n) => (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }); window.__put = async (n, d) => { const w = await (await __h(n)).createWritable(); await w.write(d); await w.close(); }; FileSystemFileHandle.prototype.queryPermission = async () => 'granted';
        const get = FileSystemFileHandle.prototype.getFile; FileSystemFileHandle.prototype.getFile = async function () { const f = await get.call(this); return new File([await f.arrayBuffer()], f.name, { type: f.type, lastModified: 1e12 }); };
        window.__orig = new Uint8Array(a); await __put('s.pdf', __orig); await openFiles([{ handle: await __h('s.pdf'), name: 's.pdf' }]); }, [...fs.readFileSync(SP + 'five.pdf')]);
      await p.waitForFunction(() => S.pages[0]?.base); await p.waitForTimeout(500); await p.type('MINE');
      await p.evaluate(async () => { const d = __orig.slice(); d[d.length - 1] ^= 1; await __put('s.pdf', d); window.__s = save(); });
      check(await p.waitForSelector('#dlg-msg[open]', { timeout: 4000 }).then(() => p.textContent('#msg-title')).catch(() => '') === 'This file has changed', 'asks before replacing it');
      // it changes while pdFU is busy making the file: looked at again just before writing
      const during = async (answer) => { await p.evaluate(async () => { document.querySelector('#dlg-msg').open && document.querySelector('#msg-cancel').click(); await window.__s; await __put('s.pdf', __orig); S.disk = await diskMark(await (await __h('s.pdf')).getFile(), __orig); S.dirty = true;
          const real = buildPdf; window.buildPdf = async (o) => { const b = await real(o); window.buildPdf = real; const d = __orig.slice(); d[d.length - 1] ^= 1; await __put('s.pdf', d); return b; }; window.__s = save(); });
        const t = await p.waitForSelector('#dlg-msg[open]', { timeout: 6000 }).then(() => p.textContent('#msg-title')).catch(() => ''); if (t) await p.click(answer); await p.evaluate(() => window.__s); return [t, await p.evaluate(async () => [(await (await __h('s.pdf')).getFile()).size === __orig.length, S.dirty])]; };
      let [t, [theirs, dirty]] = await during('#msg-cancel'); check(t === 'This file has changed' && theirs && dirty, 'changed while the file was being made: asks, and Cancel leaves theirs alone', t);
      [t, [theirs, dirty]] = await during('#msg-other'); check(t === 'This file has changed' && !theirs && !dirty, 'Replace it: yours is saved', t); await p.close();
    },
  };
  for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(parts)) try { await parts[k](); } catch (e) { check(false, k, e.message.split('\n')[0]); for (const p of ctx.pages().slice(1)) await p.close(); }
  finally { const p = await start(); await p.evaluate(() => idbTx([DRAFT_STORE, DRAFT_BYTES], 'readwrite', (tx) => { tx.objectStore(DRAFT_STORE).clear(); tx.objectStore(DRAFT_BYTES).clear(); })); await p.close(); }      // no recovery copies for the next part
  check(!errs.length, 'no page errors', errs.join(' | '));
  await ctx.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

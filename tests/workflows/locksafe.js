// A protected PDF keeps its own passwords and limits: opened with either password, saved, brought back after a crash.
// The saved files are checked with PyMuPDF, not with pdFU.
const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (code) => execFileSync('python3', ['-c', 'import pymupdf as fitz, sys\nfitz.TOOLS.mupdf_display_errors(False)\n' + code]).toString().trim();
// what each password gives: 0 refused, 2 opens it, 4 lifts the limits, 6 both; and the limits
const look = (f, ...pw) => py(`import json\nr=[]\nfor p in ${JSON.stringify(pw)}:\n d=fitz.open('${f}'); r.append(d.authenticate(p) if d.needs_pass or p else 1)\nd=fitz.open('${f}')\nd.authenticate('${pw[0]}')\nq=d.permissions\nprint(','.join(map(str,r)), 'print' if q&4 else '-', 'change' if q&8 else '-', 'copy' if q&16 else '-', 'forms' if q&256 else '-', len(d))`);
(async () => {
  py(`
def make(name, enc, u, o, perm):
  d=fitz.open()
  for i in range(2):
    p=d.new_page(); p.insert_text((72,72),'Protected page %d'%(i+1),fontsize=20)
  w=fitz.Widget(); w.field_name='who'; w.field_type=fitz.PDF_WIDGET_TYPE_TEXT; w.rect=fitz.Rect(72,200,300,224); d[0].add_widget(w)
  d.save('${OUT}ls_'+name+'.pdf', encryption=enc, user_pw=u, owner_pw=o, permissions=perm)
F=int(fitz.PDF_PERM_FORM)
make('two', fitz.PDF_ENCRYPT_AES_256, 'open1', 'owner1', F)
make('free', fitz.PDF_ENCRYPT_AES_256, 'open1', 'owner1', -4)
make('old', fitz.PDF_ENCRYPT_AES_128, 'open1', 'owner1', F)
make('rc4', fitz.PDF_ENCRYPT_RC4_128, 'open1', 'owner1', F)
make('limits', fitz.PDF_ENCRYPT_AES_256, '', 'owner1', F)
`);
  const { b: ctx } = await require('./profile')({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }), errs = [];
  const start = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept().catch(() => {})); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.evaluate(() => { FileSystemFileHandle.prototype.queryPermission = async () => 'granted'; window.__h = async (n) => (await navigator.storage.getDirectory()).getFileHandle(n, { create: true }); }); return p; };
  const open = async (p, n, pw) => {
    await p.evaluate(async ([n, a]) => { const w = await (await __h(n)).createWritable(); await w.write(new Uint8Array(a)); await w.close(); __h(n).then((h) => openFiles([{ handle: h, name: n }])); }, [n + '.pdf', [...fs.readFileSync(OUT + 'ls_' + n + '.pdf')]]);
    if (pw) { await p.waitForSelector('#dlg-pass[open]'); await p.fill('#pass-input', pw); await p.click('#pass-ok'); } await p.waitForFunction(() => S.pages[0]?.base && !document.querySelector('#busy').classList.contains('on')); await p.waitForTimeout(500);
  };
  const box = (p) => p.evaluate(() => { snapshot(); S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 90, y: 300, w: 90, h: 50, color: '#e53935', width: 2 }); changed(); });
  const fill = async (p, t) => { await p.click('.page input[type=text], .page textarea'); await p.keyboard.type(t); await p.keyboard.press('Tab'); await p.waitForFunction(() => S.dirty); };
  const save = async (p, n, owner) => {       // Save, giving the permissions password if it is asked for
    const s = p.evaluate(() => save()); const asked = await Promise.race([p.waitForSelector('#dlg-pass[open]', { timeout: 20000 }).then(() => true, () => false), s.then(() => false)]);
    if (asked && owner) { await p.fill('#pass-input', owner); await p.click('#pass-ok'); } else if (asked) await p.click('#pass-cancel'); await s; await p.waitForTimeout(150);
    fs.writeFileSync(OUT + `ls_out${process.pid}.pdf`, Buffer.from(await p.evaluate(async (n) => [...new Uint8Array(await (await (await __h(n)).getFile()).arrayBuffer())], n + '.pdf'))); return asked;
  };
  const f = OUT + `ls_out${process.pid}.pdf`, crash = async (p) => { await p.waitForFunction(() => DRAFT.written && !DRAFT.busy, null, { timeout: 15000 }); await p.waitForTimeout(1500); await p.close({ runBeforeUnload: false }); };
  const recover = async (pw) => { const p = await start(); await p.waitForSelector('#dlg-recover[open]'); await p.click('[data-rec]'); if (pw) { await p.waitForSelector('#dlg-pass[open]'); await p.fill('#pass-input', pw); await p.click('#pass-ok'); } await p.waitForFunction(() => S.pdf && S.dirty && S.pages[0]?.base, null, { timeout: 15000 }); await p.waitForTimeout(500); return p; };
  const parts = {
    async owner() {
      console.log('== opened with either password, then saved');
      for (const pw of ['owner1', 'open1']) for (const n of ['two', 'free', 'old', 'rc4']) {
        if (pw === 'open1' && n !== 'free') continue;       // (limits: see below)
        const want = look(OUT + 'ls_' + n + '.pdf', 'open1', 'owner1', 'wrong'); const p = await start(); await open(p, n, pw); await box(p); await save(p, n);
        check(!(await p.evaluate(() => S.dirty)) && look(f, 'open1', 'owner1', 'wrong') === want, `${n} (${pw}): both passwords and the limits as before`, look(f, 'open1', 'owner1', 'wrong') + ' / was ' + want);
        await box(p); await save(p, n); check(look(f, 'open1', 'owner1', 'wrong') === want, n + ': and after a second save'); await p.close();
      }
    },
    async change() {
      console.log('== changing the password or limits when only the permissions password is known');
      const p = await start(); await open(p, 'two', 'owner1'); await p.click('#lock-badge'); await p.waitForSelector('#dlg-protect[open]'); await p.waitForTimeout(150);
      const say = await p.textContent('#pr-keep'); await p.screenshot({ path: OUT + 'ls_protect.png' });
      check(/open password/i.test(say), 'the window says the open password can\'t be read', say);
      await p.selectOption('#pr-print', 'full').catch(() => {}); await p.evaluate(() => { document.querySelector('#pr-print').value = 'full'; }); await p.click('#pr-ok'); await p.waitForTimeout(150);
      check(await p.evaluate(() => document.querySelector('#dlg-protect').open && /password/i.test(document.querySelector('#pr-err').textContent)), 'changed limits need the open password typed', await p.textContent('#pr-err'));
      await p.fill('#pr-pw', 'open2'); await p.fill('#pr-pw2', 'open2'); await p.click('#pr-ok'); await p.waitForTimeout(200); await save(p, 'two');
      check(look(f, 'open2', 'owner1', 'open1').startsWith('2,4,0 print'), 'with it: the new open password, the same permissions password, the new limits', look(f, 'open2', 'owner1', 'open1')); await p.close();
      const q = await start(); await open(q, 'two', 'owner1'); await q.click('#lock-badge'); await q.waitForSelector('#dlg-protect[open]'); await q.click('#pr-ok'); await q.waitForTimeout(150);
      check(await q.evaluate(() => !document.querySelector('#dlg-protect').open && !S.dirty), 'OK with nothing changed: nothing happens');
      await q.click('#lock-badge'); await q.evaluate(() => { document.querySelector('#pr-on').click(); document.querySelector('#pr-limit').click(); }); await q.click('#pr-ok'); await q.waitForTimeout(150); await save(q, 'two');
      check(look(f, '').startsWith('1 print change copy'), 'both taken off: an open file', look(f, '')); await q.close();
    },
    async crash() {
      console.log('== recovered after a crash, then saved');
      for (const [n, pw, act] of [['two', 'open1', fill], ['old', 'open1', fill], ['limits', '', fill], ['two', 'owner1', box], ['old', 'owner1', box], ['free', 'open1', box]]) {
        const all = n === 'limits' ? ['', 'owner1', 'wrong'] : ['open1', 'owner1', 'wrong'], want = look(OUT + 'ls_' + n + '.pdf', ...all), t = `${n} (${pw || 'no password'})`;
        const p = await start(); await open(p, n, pw); await act(p, 'Alex Example'); await crash(p); const q = await recover(pw);
        check(await q.evaluate((n) => !!S.lock?.perms === (n !== 'free'), n), t + ': the limits are back'); const asked = await save(q, n);
        check(!asked && !(await q.evaluate(() => S.dirty)), t + ': saved without asking for more', String(asked)); check(look(f, ...all) === want, t + ': passwords and limits as before', look(f, ...all) + ' / was ' + want); await q.close();
      }
      // a change the limits don't allow, made with the permissions password: after a crash it is asked for again
      const p = await start(); await open(p, 'limits'); await p.evaluate(() => { askOwner('changes'); }); await p.fill('#pass-input', 'owner1'); await p.click('#pass-ok'); await p.waitForFunction(() => S.lock.owner); await box(p); await crash(p);
      const q = await recover(); check((await save(q, 'limits', 'owner1')) && look(f, '', 'owner1').startsWith('1,4'), 'limits lifted with the password: asked again, then saved, still protected', look(f, '', 'owner1')); await q.close();
      // a password set in pdFU and not saved yet
      const r = await start(); await open(r, 'limits'); await r.evaluate(() => { S.lock = { ...S.lock, user: 'new1', perms: { print: 'none', all: false, annotate: true, forms: true, assembly: false, extract: false }, owner: 'boss1' }; DRAFT.bytes = null; S.dirty = true; updateTitle(); }); await crash(r);
      const s = await recover('new1'); await save(s, 'limits', 'boss1'); check(look(f, 'new1', 'boss1', 'owner1').startsWith('2,4,0 - - - forms'), 'a new password and limits not saved yet: they come back too', look(f, 'new1', 'boss1', 'owner1')); await s.close();
      { const w = await start(); await open(w, 'limits'); await w.click('.page input[type=text], .page textarea'); await w.keyboard.type('half an ans'); await w.waitForFunction(() => DRAFT.written && !DRAFT.busy, null, { timeout: 5000 }).catch(() => {}); await w.waitForTimeout(1300);
        check(await w.evaluate(async () => S.dirty && JSON.stringify((await idbTx([DRAFT_STORE], 'readonly', (tx, out) => { const q = tx.objectStore(DRAFT_STORE).getAll(); q.onsuccess = () => (out.v = q.result); })).v).includes('half an ans')), 'a form answer still being typed is in the recovery copy'); await w.evaluate(async () => { S.dirty = false; await dropDraft(); }); await w.close(); }
      const secret = await (async () => { const p = await start(); await open(p, 'limits'); await p.evaluate(() => { S.lock.owner = 'owner1'; }); await box(p); await p.waitForFunction(() => DRAFT.written && !DRAFT.busy); const has = await p.evaluate(async () => { const r = await idbTx([DRAFT_STORE], 'readonly', (tx, out) => { const q = tx.objectStore(DRAFT_STORE).getAll(); q.onsuccess = () => (out.v = q.result); }); return JSON.stringify(r.v).includes('owner1'); }); await p.evaluate(async () => { S.dirty = false; await dropDraft(); }); await p.close(); return has; })();
      check(!secret, 'no password is written in the recovery copy');
    },
  };
  for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(parts)) try { await parts[k](); } catch (e) { check(false, k, e.stack.split('\n').slice(0, 4).join(' ')); for (const p of ctx.pages().slice(1)) await p.close(); }
  finally { const p = await start(); await p.evaluate(() => idbTx([DRAFT_STORE, DRAFT_BYTES], 'readwrite', (tx) => { tx.objectStore(DRAFT_STORE).clear(); tx.objectStore(DRAFT_BYTES).clear(); })); await p.close(); }      // no recovery copies for the next part
  check(!errs.length, 'no page errors', errs.join(' | '));
  await ctx.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

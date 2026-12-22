// Settings → Backup: signatures, stamps, presets and settings saved to one file and brought back, with and without a
// password; what is only here stays; wrong password, wrong file and a tampered file; the reminder after a new signature.
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], msgs = [];
  const open = async (init) => {
    const c = await b.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true }), p = await c.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { msgs.push(d.message()); p.answer === false ? d.dismiss() : d.accept(); });
    await require('./qpmsg')(p);
    await p.addInitScript(() => { delete window.showSaveFilePicker; });       // straight to a download, so the test gets the file
    if (init) await p.addInitScript(init);
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF?.S.stamps && document.querySelector('#b-sign')); await p.waitForTimeout(300);
    return p;
  };
  const pane = async (p) => { if (!(await p.isVisible('#dlg-settings'))) await p.click('#b-settings'); await p.click('#dlg-settings .set-tab[data-pane="backup"]'); };
  const back = async (p, pw) => { await pane(p); await p.click('#set-backup'); if (pw) { await p.check('#bk-on'); await p.fill('#bk-pw', pw); await p.fill('#bk-pw2', pw); }
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('#bk-ok')]); await p.waitForFunction(() => !document.querySelector('#dlg-backup').open); return { name: d.suggestedFilename(), buf: fs.readFileSync(await d.path()) }; };
  const restore = async (p, buf, name = 'x.pdfu') => { await pane(p); await p.setInputFiles('#restore-input', { name, mimeType: 'application/octet-stream', buffer: buf }); };
  const done = (p, n) => p.waitForFunction((n) => QuickPDF.S.sigs.items.length === n, n, { timeout: 10000 }).then(() => p.waitForTimeout(400));
  const sigs = (p) => p.evaluate(() => QuickPDF.S.sigs.items.map((s) => s.name));

  // ---- a computer with things on it
  const a = await open();
  await pane(a); check(/Not backed up yet/.test(await a.textContent('#set-backup-when')), 'says when nothing is backed up yet'); await a.click('#set-close');
  await a.click('#b-sign'); await a.click('#sig-menu [data-act="new"]'); await a.waitForSelector('#dlg-sig[open]');
  const pad = await a.locator('#dlg-sig canvas:visible').first().boundingBox();
  await a.mouse.move(pad.x + 40, pad.y + 40); await a.mouse.down(); for (let i = 1; i < 12; i++) await a.mouse.move(pad.x + 40 + i * 18, pad.y + 40 + (i % 2) * 40); await a.mouse.up();
  await a.fill('#dlg-sig input[type=text]:visible', 'Initials Ł').catch(() => {});
  await a.click('#dlg-sig button.primary'); await a.waitForFunction(() => QuickPDF.S.sigs.items.length === 1);
  check(await a.isVisible('#nudge') && /new signature/.test(await a.textContent('#nudge-text')), 'a new signature: a reminder to back up'); if (process.env.QP_SHOTS) await a.screenshot({ path: process.env.QP_SHOTS + '/nudge.png' });
  await a.click('#nudge-later'); check(!(await a.isVisible('#nudge')), 'Later puts it away');
  await a.evaluate(() => { const S = QuickPDF.S, c = document.createElement('canvas'); c.width = 60; c.height = 20; c.getContext('2d').fillRect(5, 5, 40, 8); const pic = c.toDataURL();
    S.sigs.items.push({ id: 'pic1', name: 'Picture', aspect: 3, img: pic, imgKey: 'ipic1', w: 120 }); S.sigs.fav = 'pic1'; localStorage.setItem('quickpdf.signatures.v1', JSON.stringify(S.sigs));
    S.stamps = S.stamps.filter((s) => s.id !== 'paid'); S.stamps.push({ id: 'mine', main: 'PRZYJĘTO ✓', color: '#1e40af' }); localStorage.setItem('quickpdf.stamps.v1', JSON.stringify(S.stamps));
    localStorage.setItem('quickpdf.hfPresets.v1', JSON.stringify({ 'QC report': { hl: '', fc: 'Page {page}', pics: { hl: { img: 'ilogo', ar: 3 } }, picData: { ilogo: pic } } }));
    localStorage.setItem('quickpdf.author.v1', '"Pat"'); localStorage.setItem('quickpdf-theme', 'dark'); });
  const plain = await back(a), locked = await back(a, 'tőwer 9');
  check(/^pdFU backup \d{4}-\d\d-\d\d\.pdfu$/.test(plain.name), 'the file is named with the date', plain.name);
  check(plain.buf.includes('Picture') && !locked.buf.includes('Picture') && !locked.buf.includes('strokes') && !locked.buf.includes('Pat'), 'with a password nothing in the file can be read');
  check(/Last backup.*Nothing added/.test(await a.textContent('#set-backup-when')), 'Settings shows the last backup'); if (process.env.QP_SHOTS) await a.screenshot({ path: process.env.QP_SHOTS + '/pane.png' });
  await a.evaluate(() => { QuickPDF.S.sigs.items[0].name = 'Renamed'; }); await a.click('#set-close'); await pane(a);
  check(/changed something since/.test(await a.textContent('#set-backup-when')), 'and when something changed since');
  await a.click('#set-backup'); await a.check('#bk-on'); await a.fill('#bk-pw', 'a'); await a.fill('#bk-pw2', 'b'); await a.click('#bk-ok');
  check(/not the same/.test(await a.textContent('#bk-err')), 'two different passwords: says so, saves nothing'); if (process.env.QP_SHOTS) await a.screenshot({ path: process.env.QP_SHOTS + '/dialog.png' });
  await a.click('#bk-cancel');

  // ---- a new computer
  const n = await open(); await restore(n, plain.buf); await done(n, 2);
  let st = await n.evaluate(() => ({ fav: QuickPDF.S.sigs.fav, stamps: QuickPDF.S.stamps.map((s) => s.id), pre: JSON.parse(localStorage.getItem('quickpdf.hfPresets.v1')), author: localStorage.getItem('quickpdf.author.v1'), dark: document.documentElement.classList.contains('dark'), img: !!QuickPDF.S.images.ipic1 }));
  check((await sigs(n)).includes('Picture') && st.fav === 'pic1' && st.img, 'new computer: signatures and the ★ favourite are back', (await sigs(n)).join(', '));
  check(st.stamps.includes('mine') && !st.stamps.includes('paid'), 'stamps as they were (a deleted one stays deleted)', st.stamps.join(' '));
  check(st.pre['QC report'].picData.ilogo.startsWith('data:image/png') && st.pre['QC report'].pics.hl.img === 'ilogo', 'header presets with their pictures'); check(st.author === '"Pat"' && st.dark, 'settings, straight away without a restart');
  await n.reload(); await n.waitForFunction(() => window.QuickPDF?.S.sigs?.items.length === 2); check(true, 'still there after a restart');

  // ---- with things of its own, and a password
  const o = await open(() => { if (!localStorage.getItem('x')) { localStorage.setItem('x', 1); localStorage.setItem('quickpdf.signatures.v1', JSON.stringify({ fav: 'own', items: [{ id: 'own', name: 'Own', aspect: 2, strokes: [[[0, 0], [1, 1]]] }] })); } });
  await restore(o, locked.buf); await o.waitForSelector('#dlg-pass[open]'); await o.fill('#pass-input', 'wrong'); await o.click('#pass-ok');
  await o.waitForFunction(() => document.querySelector('#pass-err').textContent, null, { timeout: 10000 }); check((await sigs(o)).length === 1, 'wrong password: says so, asks again, changes nothing', await o.textContent('#pass-err'));
  await o.fill('#pass-input', 'tőwer 9'); await o.click('#pass-ok'); await done(o, 3);
  check((await sigs(o)).includes('Own') && (await sigs(o)).includes('Picture'), 'right password: restored, and what was only here stays', (await sigs(o)).join(', '));
  await restore(o, locked.buf); await o.fill('#pass-input', 'tőwer 9'); await o.click('#pass-ok'); await o.waitForTimeout(1500); check((await sigs(o)).length === 3, 'restoring twice does not double anything');

  // ---- not a backup, cancelled, tampered with, storage full
  const t = await open(); msgs.length = 0; await restore(t, Buffer.from('%PDF-1.4')); await t.waitForTimeout(400); check(/isn't a pdFU backup/.test(msgs.join()), 'another file: says it is not a backup');
  t.answer = false; await restore(t, plain.buf); await t.waitForTimeout(500); check((await sigs(t)).length === 0, 'Cancel changes nothing'); t.answer = true;
  const bad = JSON.parse(plain.buf); bad.data['quickpdf.stamps.v1'] = JSON.stringify([{ id: 'z', main: 'Z', color: '"><img src=x onerror=alert(1)>', dateColor: '#ff0000' }, 5, { main: 'no id' }]); bad.data['evil'] = 'x'; bad.data['quickpdf.signatures.v1'] = '{"items":[{"id":"q","aspect":1,"img":"https://example.com/a.png","imgKey":"k"}]}'; bad.data['quickpdf.wm.v1'] = 'not json';
  await restore(t, Buffer.from(JSON.stringify(bad))); await t.waitForFunction(() => QuickPDF.S.stamps.some((s) => s.id === 'z')); await t.waitForTimeout(400);
  const z = await t.evaluate(() => ({ s: QuickPDF.S.stamps, sig: QuickPDF.S.sigs.items.length, evil: localStorage.getItem('evil') }));
  check(z.s.length === 1 && !('color' in z.s[0]) && z.s[0].dateColor === '#ff0000' && !z.sig && !z.evil, 'a tampered file: bad colours, web pictures and unknown entries are left out');
  await t.evaluate(() => { const set = Storage.prototype.setItem; let k = 0; Storage.prototype.setItem = function (a, v) { if (++k === 3) throw new DOMException('full', 'QuotaExceededError'); set.call(this, a, v); }; });
  const was = await t.evaluate(() => JSON.stringify({ ...localStorage })); msgs.length = 0; await restore(t, plain.buf); await t.waitForTimeout(700);
  check(/full/.test(msgs.join()) && (await sigs(t)).length === 0 && (await t.evaluate(() => JSON.parse(localStorage.getItem('quickpdf.stamps.v1')).length)) === 1, 'storage full: says so and puts everything back', msgs.slice(-1)[0]?.slice(0, 60));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

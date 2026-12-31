// Settings → Privacy: the privacy text (the same as on the public page), the credits with every licence, and Clear my
// data: only what is ticked goes, it asks first, and what is cleared stays gone after the restart.
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', SHOT = process.env.QP_SHOT;
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { b, p } = await require('./profile')({ viewport: { width: 1200, height: 800 } }), errs = [], said = []; let yes = true;
  p.setDefaultTimeout(15000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { said.push(d.message()); return yes ? d.accept() : d.dismiss(); });
  await require('./qpmsg')(p); const ready = () => p.waitForFunction(() => window.QuickPDF && document.querySelector('#clr-go')); await p.goto(BASE + '/'); await ready();
  const shot = async (n) => { if (SHOT) for (const t of ['light', 'dark']) { await p.evaluate((t) => { document.documentElement.classList.toggle('dark', t === 'dark'); document.documentElement.classList.toggle('light', t === 'light'); }, t); await p.waitForTimeout(150); await p.screenshot({ path: `${SHOT}${n}-${t}.png` }); } };
  const pane = async () => { if (!(await p.isVisible('#dlg-settings'))) await p.click('#b-settings'); await p.click('#dlg-settings .set-tab[data-pane=privacy]'); await p.waitForTimeout(150); };
  await pane(); await shot('pane');
  const fit = await p.evaluate(() => { const m = document.querySelector('#dlg-settings .set-main'); return m.scrollHeight - m.clientHeight; }); check(fit <= 0, 'the page fits without a scroll bar', fit + '');
  await p.click('#dlg-settings [data-pane=privacy] [data-info=privacy]'); await p.waitForTimeout(150);
  const text = (await p.innerText('#info-privacy')).replace(/\s+/g, ' ').trim();
  check(/never leave your computer/.test(text) && /after 30 days/.test(text) && !/\{\{/.test(text), 'the privacy page opens'); await shot('privacy');
  await p.click('#info-x'); check(await p.isVisible('#dlg-settings') && !(await p.isVisible('#dlg-info')), 'its X goes back to Settings');
  await p.click('#dlg-settings .set-tab[data-pane=about]'); await p.waitForTimeout(150); await shot('about');
  const gap = await p.evaluate(() => document.querySelector('#dlg-settings .ab-art svg').getBoundingClientRect().top + 38 - document.querySelector('#dlg-settings .set-abt-links').getBoundingClientRect().bottom);
  check(gap >= 12, 'the links on About are clear of the bunting', gap + ' px');
  await p.click('#dlg-settings .set-abt [data-info=credits]'); await p.waitForTimeout(200);
  const cr = await p.$$eval('#cr-list details', (l) => l.map((d) => [d.querySelector('b').textContent, d.querySelector('pre').textContent.length]));
  check(cr.length >= 20 && cr.every((c) => c[1] > 400), 'credits: every part with its licence text', cr.map((c) => c.join(' ')).join(', '));
  await p.click('#cr-list summary'); check(await p.isVisible('#cr-list pre'), 'a click shows the licence'); await shot('credits');
  await p.keyboard.press('Escape'); check(await p.isVisible('#dlg-settings'), 'Esc closes only the credits');

  // things to clear
  const fill = () => p.evaluate(async () => {
    const put = (k, v) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    put('quickpdf.signatures.v1', { items: [{ id: 'a', name: 'Test', strokes: [[[0, 0], [20, 8], [40, 2]]], w: 40, h: 10 }], fav: 'a' }); put('quickpdf.lastSig.v1', 'a');
    put('quickpdf.hfPresets.v1', [{ name: 'x' }]); put('quickpdf.author.v1', 'Someone'); put('quickpdf-theme', 'dark'); put('quickpdf.splashFolders.v1', { on: true, off: [] }); put('quickpdf.left.old', '1');
    const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('F', { create: true }), file = await root.getFileHandle('r.pdf', { create: true });
    await idbTx(['recent', 'drafts', 'draftbytes', 'folders'], 'readwrite', (tx) => { tx.objectStore('recent').put([{ name: 'r.pdf', time: 1, handle: file }], 'list'); tx.objectStore('drafts').put({ session: 'old', win: 'old', name: 'd.pdf', time: Date.now() }, 'old'); tx.objectStore('draftbytes').put(new Uint8Array(3), 'old'); tx.objectStore('folders').put(dir, 'F'); });
  });
  const have = () => p.evaluate(async () => { const o = {}; for (const st of ['recent', 'drafts', 'draftbytes', 'folders']) o[st] = (await idbTx([st], 'readonly', (tx, out) => { const r = tx.objectStore(st).count(); r.onsuccess = () => (out.v = r.result); })).v;
    for (const k of ['signatures.v1', 'lastSig.v1', 'hfPresets.v1', 'author.v1', 'splashFolders.v1', 'left.old']) o[k] = localStorage.getItem('quickpdf.' + k) !== null; o.theme = localStorage.getItem('quickpdf-theme'); return o; });
  const clear = async (which) => { await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }); await pane(); check(await p.isDisabled('#clr-go'), 'nothing ticked: nothing to clear'); for (const w of which) await p.check(w === 'all' ? '#clr-all' : `[data-clr=${w}]`); };
  await fill(); yes = false; await clear(['sigs']); await p.click('#clr-go'); await p.waitForTimeout(400);
  let h = await have(); check(/Clear this for good/.test(said.at(-1)) && /Signatures, initials, my details and Quick sign & fill forms/.test(said.at(-1)) && h['signatures.v1'], 'it asks first; Cancel keeps everything', (said.at(-1) || '').replace(/\n+/g, ' / '));
  yes = true;
  const go = async () => { await Promise.all([p.waitForEvent('load'), p.click('#clr-go')]); await ready(); await p.waitForTimeout(700); };
  await go(); h = await have();
  check(!h['signatures.v1'] && !h['lastSig.v1'] && h.recent === 1 && h['hfPresets.v1'] && h['author.v1'] && h.theme === 'dark' && h.folders === 1, 'only the signatures went', JSON.stringify(h));
  check(await p.evaluate(() => QuickPDF.S.sigs.items.length) === 0, 'and pdFU has forgotten them');
  await fill(); await clear(['recent', 'drafts']); await go(); h = await have();
  check(!h.recent && !h.drafts && !h.draftbytes && !h['left.old'] && h['signatures.v1'] && h.folders === 1, 'recent files and unsaved copies went, the rest stayed', JSON.stringify(h));

  // an open file with changes: it asks about them
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(400);
  await p.evaluate(() => { const S = QuickPDF.S; S.items.push({ id: S.nextId++, page: 0, kind: 'rect', x: 60, y: 60, w: 90, h: 40, color: '#e53935', width: 2 }); S.dirty = true; scheduleDraft(); }); await p.waitForTimeout(1800);
  await fill(); await clear(['all']); check(await p.$$eval('#clr-list input', (l) => l.every((x) => x.checked)), 'Everything ticks them all');
  const n = said.length; await p.evaluate(() => { window.askUnsaved = async () => { sessionStorage.setItem('asked', '1'); return 'drop'; }; }); await go(); h = await have();
  check(await p.evaluate(() => sessionStorage.getItem('asked') === '1') && said.length > n, 'unsaved changes: it asks about them too');
  check(!h.recent && !h.drafts && !h.draftbytes && !h.folders && !h['signatures.v1'] && !h['hfPresets.v1'] && !h['author.v1'] && !h['splashFolders.v1'] && !h.theme, 'Everything: all of it is gone', JSON.stringify(h));
  check(await p.evaluate(() => S.stamps.length > 0 && !document.querySelector('#dlg-recover').open), 'the ready-made stamps are there, and nothing is offered back');

  // the public page
  const web = await (await fetch(BASE + '/privacy.html')).text(), plain = await p.evaluate((h) => { const d = new DOMParser().parseFromString(h, 'text/html'); return d.querySelector('main').textContent.replace(/\s+/g, ' ').trim(); }, web);
  const inApp = await p.$eval('#info-privacy', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  check(plain.endsWith(inApp) && inApp.length > 1500 && !/<script/.test(web), 'the public page says exactly the same');
  await p.evaluate(() => navigator.serviceWorker?.ready.catch(() => {})); await p.goto(BASE + '/privacy.html'); check(await p.title() === 'pdFU privacy', 'it opens as a page of its own, also with pdFU installed'); if (SHOT) await p.screenshot({ path: SHOT + 'web.png' });
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

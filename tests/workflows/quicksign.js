// Quick sign: a form signed once is remembered, and the next one like it is signed with J. fixtures/qs_*.pdf come from quicksign_fixture.py
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1300, height: 850 }, deviceScaleFactor: process.env.QP_SHOTS ? 2 : 1, colorScheme: 'light', acceptDownloads: true });
  const p = await cx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
  let said = [], answer = 'ok'; p.on('dialog', (d) => { said.push(d.message().replace(/\s+/g, ' ')); return answer === 'ok' ? d.accept() : d.dismiss(); });
  await require('./qpmsg')(p);
  await p.addInitScript(() => { window.__toasts = []; new MutationObserver(() => { const t = document.querySelector('#toast'); if (t?.classList.contains('on') && window.__toasts.at(-1) !== t.textContent) window.__toasts.push(t.textContent); }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] }); });
  const start = async () => { await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.evaluate(() => sessionStorage.setItem('x', '1')); };
  const shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/${n}.png` }); };
  const open = async (f) => { said = []; await p.evaluate(() => { S.dirty = false; S.clean = null; window.__toasts = []; }); await p.setInputFiles('#file-input', SP + f); await p.waitForFunction((f) => S.fileName === f && S.pages.length && S.pages[0].base, f); await p.waitForTimeout(700); };
  const toasts = () => p.evaluate(() => window.__toasts.join(' | '));
  const press = async (k = 'j') => { await p.keyboard.press('Escape'); await p.keyboard.press(k); await p.waitForTimeout(150); await p.waitForFunction(() => !QS.busy && !document.querySelector('#busy.on, #busy.open'), null, { timeout: 90000 }); await p.waitForTimeout(250); };
  // the things on the pages: how far a signature's line is from the words beside it
  const placed = (label = 'received by') => p.evaluate(async (label) => { const o = []; for (const it of S.items) { const q = it.kind === 'signature' ? qsPoint(it) : { x: it.x, y: it.y + (it.size || 0) * BASELINE }, w = (await qsPage(S.pages[it.page])).ph.find((c) => qsSame(c.t, it.kind === 'signature' ? label : 'date')); o.push({ kind: it.kind, page: it.page, text: it.text, dx: w && +(q.x - w.x).toFixed(1), dy: w && +(q.y - w.base).toFixed(1), w: it.w }); } return o; }, label);
  const clear = () => p.evaluate(() => { S.items = []; S.undo = []; changed(); });
  await start();
  await p.evaluate(() => { const st = [[[0, 0.75], [0.15, 0.1], [0.3, 0.9], [0.45, 0.35], [0.7, 0.78], [1, 0.55]]]; S.sigs.items = [{ id: 'sig1', name: 'Gary Page', aspect: 130 / 55, strokes: st, w: 130, line: 0.8 }, { id: 'sig2', name: 'Initials', aspect: 2, strokes: [[[0, 0.8], [0.3, 0], [0.5, 0.8], [1, 0.2]]], w: 50, line: 0.9 }]; S.sigs.fav = 'sig1'; localStorage.setItem('quickpdf.signatures.v1', JSON.stringify(S.sigs)); });

  // nothing known yet: J gets the signature ready; signed by hand, J again remembers it
  await open('qs_a.pdf'); await press(); check(await p.evaluate(() => S.tool === 'signature' && !S.items.length) && /doesn't know this form/.test(await toasts()), 'a new form: says so and gets the signature ready', await toasts());
  const spot = async (label, dx, dy, pi = 0) => p.evaluate(async ([l, dx, dy, pi]) => { const w = (await qsPage(S.pages[pi])).ph.filter((c) => c.t === l).at(-1), r = S.pages[pi].el.getBoundingClientRect(); viewer.scrollTop += r.top + w.base * S.zoom - 500; const q = S.pages[pi].el.getBoundingClientRect(); return [q.left + (w.x + dx) * S.zoom, q.top + (w.base + dy) * S.zoom]; }, [label, dx, dy, pi]);
  let at = await spot('received by', 150, 0); await p.mouse.click(...at); await p.waitForTimeout(200);
  const today = await p.evaluate(() => qsDate('YYYY-MM-DD')); at = await spot('date', 45, -4); await p.keyboard.press('Escape'); await p.keyboard.press('t'); await p.mouse.click(...at); await p.keyboard.type(today); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  at = await spot('print name', 90, -4); await p.keyboard.press('t'); await p.mouse.click(...at); await p.keyboard.type('Gary Page'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  const first = await placed(); check(first.length === 3 && Math.abs(first[0].dy) < 1.5, 'signed by hand, with the date and the name', JSON.stringify(first));
  await p.keyboard.press('Escape'); await p.keyboard.press('j'); await p.waitForSelector('#dlg-qs[open]'); await shot('learn');
  const rows = await p.$$eval('.qs-row', (l) => l.map((r) => [r.querySelector('input').checked, r.querySelector('.qs-w').innerText.replace(/\s+/g, ' ')])); check(rows.length === 3 && rows[0][0] && /Gary Page Beside .Received by/.test(rows[0][1]) && rows.some((r) => r[0] && /Today's date/.test(r[1]) && /Date/.test(r[1])) && rows.some((r) => !r[0] && /These words/.test(r[1]) && /Print name/.test(r[1])), 'the window lists what goes where: the date ticked, other words not', JSON.stringify(rows));
  check(await p.inputValue('#qs-name') === 'DELIVERY SLIP', 'named after its title', await p.inputValue('#qs-name'));
  await p.fill('#qs-name', 'Northwind slip'); await p.click('#qs-list .qs-row >> nth=2'); await p.click('#qs-ok'); await p.waitForTimeout(200);
  check(await p.evaluate(() => { const t = localStorage.getItem(QS_KEY); return QS.list.length === 1 && !/acme|king street|galvanized/i.test(t.replace(/"t":"[^"]*"/g, '')); }), 'remembered; the page\'s words are kept as numbers');

  // the same form with other data, the line lower: one key
  await open('qs_b.pdf'); check(/Northwind slip.*Press J/.test(await toasts()), 'opening one: says it knows it', await toasts()); await shot('known');
  await press(); let r = await placed(); await shot('signed');
  check(r.length === 3 && !said.length && Math.abs(r[0].dx - first[0].dx) < 1 && Math.abs(r[0].dy - first[0].dy) < 1, 'signed in the same place, without a question', JSON.stringify([r, said]));
  check(r.some((i) => i.text === today && Math.abs(i.dy - first[1].dy) < 1) && r.some((i) => i.text === 'Gary Page'), 'with today\'s date and the name'); check(await p.evaluate(() => S.dirty && S.selected.size === 3), 'not saved; selected, to move together');
  await press(); check((await placed()).length === 3 && /Already signed/.test(await toasts()), 'J again: not twice'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); check(!(await placed()).length, 'one Ctrl+Z takes it all off');
  // tomorrow's date
  check(await p.evaluate(() => qsDate('MMMM D, YYYY', new Date(2027, 0, 5)) === 'January 5, 2027' && qsDate('DD-MMM-YY', new Date(2027, 4, 9)) === '09-May-27' && qsDateIn('Signed ' + qsDate('MMM D, YYYY').toUpperCase() + ' by GP').caps && qsDateIn('Order 1999-01-01') === null), 'dates in the way they were typed');

  // signed by hand in another place: J remembers the new one, and doesn't sign twice
  at = await spot('received by', 250, -60); await p.keyboard.press('Escape'); await p.keyboard.press('s'); await p.mouse.click(...at); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.keyboard.press('j'); await p.waitForSelector('#dlg-qs[open]', { timeout: 5000 }).catch(() => {}); check(/again/.test(await p.textContent('#qs-title')) && await p.inputValue('#qs-name') === 'Northwind slip' && (await placed()).length === 1, 'signed by hand elsewhere on it: J offers to remember that instead'); await p.click('#qs-cancel'); await clear();

  // forms that aren't it: nothing is placed
  await open('qs_quote.pdf'); check(!/Press J/.test(await toasts()), 'a quote from the same company: not taken for it', await toasts()); answer = 'no'; await press(); check(!(await placed()).length, 'J places nothing on it', JSON.stringify([said, await toasts()]));
  await open('five.pdf'); await press(); check(!(await placed()).length && !said.length && /doesn't know/.test(await toasts()), 'another PDF: nothing', await toasts());
  // changed by the company: asks first
  await open('qs_changed.pdf'); check(!/Press J/.test(await toasts()), 'the slip after a change: no promise'); await press(); check(said.some((t) => /Is this/.test(t)) && !(await placed()).length, 'J asks, and No places nothing', JSON.stringify([said, await toasts()]));
  answer = 'ok'; said = []; await press(); r = await placed(); check(r[0] && Math.abs(r[0].dx - first[0].dx) < 1.5 && Math.abs(r[0].dy - first[0].dy) < 1.5, 'Yes signs it in the right place', JSON.stringify(r));
  await clear(); await press(); await clear(); said = []; await press(); check(!said.length || !said.some((t) => /Is this/.test(t)), 'known from then on', JSON.stringify(said)); await clear();
  // signed on paper already
  await open('qs_signed.pdf'); answer = 'no'; await press(); check(said.some((t) => /already on the line/.test(t)) && !(await placed()).length, 'a line with a signature on it: asks', JSON.stringify([said, await toasts()])); answer = 'ok';
  // several in one PDF
  await open('qs_three.pdf'); await press(); check((await placed()).filter((i) => i.kind === 'signature').length === 1 && said.some((t) => /3 pages/.test(t)), 'three slips in one PDF: only the first'); await clear();
  await p.evaluate(() => { const was = msgBox; window.__box = was; msgBox = async (o) => (o.other === 'Only the first' ? { ok: true } : was(o)); }); await press(); await p.evaluate(() => { msgBox = window.__box; }); r = (await placed()).filter((i) => i.kind === 'signature'); check(r.map((i) => i.page).join() === '0,1,2' && r.every((i) => Math.abs(i.dx - first[0].dx) < 1 && Math.abs(i.dy - first[0].dy) < 1), 'or all of them', JSON.stringify([said, r])); await clear();
  // scans
  await open('qs_scan_b.pdf'); await press(); r = await placed(); check(r[0]?.dx !== undefined && Math.abs(r[0].dx - first[0].dx) < 6 && Math.abs(r[0].dy - first[0].dy) < 5, 'a scan of it: read, and signed', JSON.stringify([said, r, await toasts()])); await shot('scan'); await clear();

  // a contract: two signers with the same words, and the page to sign further on in a longer one
  await open('qs_contract.pdf'); await p.evaluate(() => goToPage(1)); at = await p.evaluate(() => { const r = S.pages[1].el.getBoundingClientRect(); viewer.scrollTop += r.top - 80; const q = S.pages[1].el.getBoundingClientRect(); return [q.left + 470 * S.zoom, q.top + 200 * S.zoom]; });
  await p.keyboard.press('Escape'); await p.keyboard.press(' '); await p.mouse.click(...at); await p.waitForTimeout(150); const m = await p.evaluate(() => { const i = S.items.find((x) => x.kind === 'signature'), r = S.pages[i.page].el.getBoundingClientRect(); return [r.left + (i.x + i.w / 2) * S.zoom, r.top + (i.y + i.h / 2) * S.zoom]; });
  await p.mouse.click(...m, { button: 'right' }); await p.click('#ctx-menu [data-a=learn]'); await p.waitForSelector('#dlg-qs[open]'); check(/Page 2, beside/.test(await p.textContent('#qs-list')), 'right-click → Remember this form', await p.textContent('#qs-list')); await p.click('#qs-ok'); await p.waitForTimeout(150);
  await open('qs_contract2.pdf'); await press(); r = await p.evaluate(() => S.items.map((i) => { const q = qsPoint(i); return [i.page, Math.round(q.x), Math.round(q.y)]; })); check(r.length === 1 && r[0][0] === 4 && Math.abs(r[0][1] - 470) < 3 && Math.abs(r[0][2] - 200) < 2, 'the contractor\'s line, now on page 5', JSON.stringify([r, said, await toasts()]));
  check(await p.evaluate(() => { const v = viewer.getBoundingClientRect(), i = S.items[0], y = S.pages[4].el.getBoundingClientRect().top + (i.y + i.h / 2) * S.zoom; return y > v.top && y < v.bottom; }), 'and it is on the screen'); await clear();

  // the menu, Settings, another signature, deleted signature, the key, backup, clearing
  await open('qs_a.pdf'); await p.click('#b-sign'); check(/Quick sign: Northwind slip/.test(await p.textContent('#sig-menu [data-act=quick]')), 'in the Sign menu', await p.textContent('#sig-menu')); await shot('menu'); await p.click('#sig-menu [data-act=quick]'); await p.waitForFunction(() => S.items.length > 2); await clear();
  await p.evaluate(() => openSettings()); await p.click('#dlg-settings .set-tab[data-pane=quick]'); await p.waitForTimeout(150); await shot('settings');
  check(await p.$$eval('#set-qs li', (l) => l.length) === 2, 'Settings lists both', await p.textContent('#set-qs')); await p.selectOption('#set-qs li:has-text("Northwind slip") select', 'sig2'); await p.click('#set-close');
  await press(); r = await p.evaluate(() => { const i = S.items.find((x) => x.kind === 'signature'); return i && [i.strokes[0].length, +(i.w / i.h).toFixed(2), qsPoint(i)]; }); check(r && r[0] === 4 && r[1] === 2, 'another signature chosen for a form is used, in its own shape', JSON.stringify(r)); await clear();
  await p.evaluate(() => { S.sigs.items = S.sigs.items.filter((s) => s.id !== 'sig2'); localStorage.setItem('quickpdf.signatures.v1', JSON.stringify(S.sigs)); refreshSigSelect(); }); await press(); check(!(await placed()).length && /was deleted/.test(await toasts()), 'its signature deleted: says so', await toasts());
  await p.evaluate(() => openSettings()); await p.click('#dlg-settings .set-tab[data-pane=quick]'); await p.click('#set-qs li:has-text("Northwind slip") [data-a=del]'); await p.waitForTimeout(200); check(await p.evaluate(() => QS.list.length === 1 && JSON.parse(localStorage.getItem(QS_KEY)).length === 1), 'Delete');
  await p.uncheck('#set-qs-tell'); await p.click('#set-close'); await open('qs_contract.pdf'); check(!/Press J/.test(await toasts()), 'the note on opening can be turned off');
  const back = await p.evaluate(() => { const g = backupRead({ [QS_KEY]: localStorage.getItem(QS_KEY) }), bad = qsClean([{ id: 'x"><img>', name: 'a', groups: [] }, { id: 'ok', name: 'b', groups: [{ pi: 0, heads: [1], keys: ['a'], spots: [{ what: 'text', w: 1, h: 1, anchors: [{ t: 'a', dx: 0, dy: 0, d: 1 }], item: { text: 'hi', size: 12, color: '"><img src=x>' } }] }] }, 7, null]); return [g[QS_KEY]?.length, bad.length, JSON.stringify(bad).includes('<img')]; }); check(back[0] === 1 && back[1] === 1 && !back[2], 'a backup has them; a tampered one is cleaned', JSON.stringify(back));
  check(await p.evaluate(() => CLEAR_KEYS.sigs.includes(QS_KEY) && BACKUP_KEYS.includes(QS_KEY)), 'cleared with the signatures');
  check(!errs.length, 'no errors', errs.join(' | ')); await b.close(); console.log(fails.length ? `${fails.length} FAILED` : 'all ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('  FAIL ', e.message.slice(0, 600)); process.exit(1); });

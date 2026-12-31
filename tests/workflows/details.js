// My details: sets of name, address and so on, offered in a form's fields. fixtures/dt_*.pdf come from details_fixture.py
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1300, height: 850 }, deviceScaleFactor: process.env.QP_SHOTS ? 2 : 1, colorScheme: 'light', acceptDownloads: true });
  const p = await cx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
  let said = []; p.on('dialog', (d) => { said.push(d.message().replace(/\s+/g, ' ')); return d.accept(d.type() === 'prompt' ? 'Home office' : undefined); }); await require('./qpmsg')(p);
  const shot = async (n) => { if (process.env.QP_SHOTS) for (const t of ['light', 'dark']) { await p.evaluate((t) => { document.documentElement.classList.toggle('dark', t === 'dark'); document.documentElement.classList.toggle('light', t === 'light'); }, t); await p.waitForTimeout(150); await p.screenshot({ path: `${process.env.QP_SHOTS}/${n}_${t}.png` }); } };
  const open = async (f) => { await p.evaluate(() => { S.dirty = false; S.clean = null; }); await p.setInputFiles('#file-input', SP + f); await p.waitForFunction((f) => S.fileName === f && S.fieldById.size, f); await p.waitForTimeout(900); };
  const vals = () => p.evaluate(() => Object.fromEntries([...S.fieldById.values()].map((w) => [w.name, String(fieldValue(w) ?? '')]).filter(([, v]) => v.trim())));
  const kinds = () => p.evaluate(() => Object.fromEntries([...S.fieldById.values()].map((w) => [w.name, MYD.kinds.get(w.id) || ''])));
  const field = (n) => p.evaluate((n) => { const w = [...S.fieldById.values()].find((w) => w.name === n); w.el.scrollIntoView({ block: 'center' }); w.el.dataset.t = n; return `[data-t="${n}"]`; }, n);
  const click = async (n) => { await p.click(await field(n)); await p.waitForTimeout(80); }, pop = () => p.evaluate(() => (dtPop.classList.contains('on') ? [...dtPop.querySelectorAll('button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim()) : []));
  const pane = async () => { await p.click('#b-settings'); await p.click('#dlg-settings .set-tab[data-pane=forms]'); };
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);

  // off until it's turned on
  await open('dt_vendor.pdf'); await click('Text1'); check(!(await pop()).length && !(await p.evaluate(() => MYD.on || MYD.kinds.size)), 'off at first: no suggestions');
  await pane(); check(!(await p.isVisible('#set-dt-on')) && (await p.innerText('#set-dt-state')) === 'Off', 'in Settings, folded, with its state'); await p.click('#set-dt-more summary');
  check(await p.isVisible('#set-dt-more .set-care') && !(await p.isVisible('#set-dt-list')), 'the warning first, the list once it is on'); await p.check('#set-dt-on');
  const put = async (o) => { for (const [k, v] of Object.entries(o)) await p.fill('#dt-' + k, v); };
  await put({ first: 'Jordan', last: 'Ellis', job: 'Purchasing', company: 'Northwind Supply Ltd.', address: '14 Harbour Road', city: 'Halifax', prov: 'NS', postal: 'B3J 0A1', country: 'Canada', phone: '902-555-0142', email: 'jordan@northwind.example' });
  await p.click('#set-dt-sets label:nth-child(2)'); check((await p.inputValue('#dt-first')) === '', 'each set has its own'); await put({ first: 'Jordan', last: 'Ellis', address: '88 Mill Lane', phone: '902-555-0177' }); await p.click('#set-dt-sets label:nth-child(1)');
  await p.evaluate(() => document.querySelector('#set-dt-more').scrollIntoView()); await shot('settings'); check((await p.inputValue('#dt-company')) === 'Northwind Supply Ltd.', 'and they stay');
  await p.click('#set-dt-add'); await p.waitForTimeout(300); check((await p.$$('#set-dt-sets label')).length === 3, 'a set can be added', await p.innerText('#set-dt-sets')); await p.click('#set-dt-del'); await p.waitForTimeout(300); check((await p.$$('#set-dt-sets label')).length === 2, 'and deleted');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  // which field is which
  let k = await kinds(); check(JSON.stringify(Object.values(k)) === JSON.stringify(['company', 'name', 'job', 'address', 'city', 'prov', 'postal', 'phone', 'email', '', '']), 'fields known by the words beside them; "PO number" and "Item name" are not', JSON.stringify(k));
  await click('Text2'); let l = await pop(); check(l[0] === 'Jordan Ellis Work, Personal' && /^Fill in all 9 from Work$/.test(l[1]) && /^Fill in all 3 from Personal$/.test(l[2]) && l.length === 3, 'under the field: the same value once, then all from a set', l.join(' / ')); await shot('pop');
  check(!Object.keys(await vals()).length, 'nothing goes in by itself');
  await click('Text8'); l = await pop(); check(l[0] === '902-555-0142 Work' && l[1] === '902-555-0177 Personal', 'two sets, two numbers', l.join(' / ')); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  check((await vals()).Text8 === '902-555-0177' && !(await pop()).length, 'picked with the arrow keys', JSON.stringify(await vals()));
  await click('Text8'); check(!(await pop()).length, 'a field with an answer gets no offer'); await click('Text10'); check(!(await pop()).length, 'nor does PO number');
  await click('Text1'); check((await pop()).length > 0, 'offered'); await p.keyboard.type('Acme'); check(!(await pop()).length, 'typing puts the offer away'); await p.keyboard.press('Tab'); await p.waitForTimeout(100);
  await p.keyboard.press('Escape'); await p.waitForTimeout(50); check(!(await pop()).length && (await p.evaluate(() => !!document.activeElement.closest('.qp-field'))), 'Esc puts away only the offer');
  await click('Text4'); await p.evaluate(() => { const w = MYD.sets[0]; dtFillAll(w); }); await p.waitForTimeout(300); let v = await vals();
  check(v.Text1 === 'Acme' && v.Text8 === '902-555-0177' && v.Text2 === 'Jordan Ellis' && v.Text4 === '14 Harbour Road' && v.Text5 === 'Halifax' && v.Text6 === 'Nova Scotia' && v.Text7 === 'B3J0A1' && !v.Text10 && !v.Text11, 'all at once: answers stay, NS picks Nova Scotia, the code fits its 6 boxes', JSON.stringify(v));
  check((await p.$$('.qp-field.dt-new')).length === 7, 'what went in is tinted', (await p.$$('.qp-field.dt-new')).length + ''); await p.evaluate(() => document.activeElement.blur()); await shot('filled'); await p.keyboard.press('Control+z'); await p.waitForTimeout(300); v = await vals(); check(v.Text1 === 'Acme' && v.Text8 && !v.Text2 && !v.Text4, 'one undo takes all of it off', JSON.stringify(v)); check(!(await p.$('.qp-field.dt-new')), 'and the tint with it');

  await p.evaluate(() => { document.documentElement.classList.remove('light'); document.documentElement.classList.add('dark'); const x = document.createElement('p'); x.id = 'dt-probe'; document.querySelector('#dt-box').append(x); });
  check(await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#dt-probe')).color.match(/\d+/g).map(Number); document.querySelector('#dt-probe').remove(); return Math.min(...c) > 150; }), 'the words in the panel are light in dark mode'); await p.evaluate(() => { document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light'); });
  // a small window: the list fits
  await p.setViewportSize({ width: 620, height: 640 }); await pane(); await p.click('#set-dt-more summary'); await p.evaluate(() => document.querySelector('#set-dt-more').scrollIntoView()); await p.waitForTimeout(200);
  check(await p.evaluate(() => { const m = document.querySelector('#dlg-settings .set-main'); return m.scrollWidth <= m.clientWidth && [...document.querySelectorAll('#set-dt-edit input, #set-dt-edit button')].every((e) => e.getBoundingClientRect().right <= m.getBoundingClientRect().right); }), 'in a small window nothing sticks out'); await shot('small'); await p.keyboard.press('Escape'); await p.setViewportSize({ width: 1300, height: 850 }); await p.waitForTimeout(300);

  // the panel
  await p.evaluate(() => { S.dirty = false; }); await open('dt_vendor.pdf'); await p.evaluate(() => { if (sideTab() !== 'fields') document.querySelector('[data-side=fields], #b-side-fields')?.click(); }); await p.waitForTimeout(500);
  check(await p.isVisible('#dt-box [data-a=fill]'), 'in the Form fields panel too', await p.innerText('#dt-box').catch(() => '')); await shot('panel');
  await p.click('#dt-box .seg label:nth-child(2)'); await p.waitForTimeout(200); check(/Fill in 3 from Personal/.test(await p.innerText('#dt-box')), 'the set can be picked there', await p.innerText('#dt-box')); await p.click('#dt-box [data-a=fill]'); await p.waitForTimeout(300);
  v = await vals(); check(v.Text4 === '88 Mill Lane' && !v.Text5, 'only what the set has', JSON.stringify(v));
  await click('Text9'); await p.keyboard.type('jordan@home.example'); await p.keyboard.press('Tab'); await p.waitForTimeout(300); said = []; await p.click('#dt-box [data-a=keep]'); await p.waitForTimeout(400);
  check((await p.evaluate(() => MYD.sets[1].v.email)) === 'jordan@home.example' && (await p.evaluate(() => MYD.sets[0].v.email)) === 'jordan@northwind.example', 'a typed answer can be saved to the set, after asking');

  // other people, headings, names that disagree
  await open('dt_apply.pdf'); k = await kinds(); check(k.a1 === 'first' && k.a2 === 'last' && !k.a3 && k.b1 === 'city' && k.b2 === 'prov' && k.b3 === 'postal' && k.b5 === 'address', 'words above the boxes, and several on a line', JSON.stringify(k));
  check(!k.b4 && !k.name && !k.c1 && !k.c2 && !k.c3, 'nothing for "Phone / Email", Supplier, an emergency contact or office use'); check(k.d1 === 'country' && k.contact_email === 'email', 'the form\'s own words for a field count');
  await open('dt_list.pdf'); await p.evaluate(() => dtFillAll(MYD.sets[0])); await p.waitForTimeout(300); v = await vals(); check(v.q130 === '14 Harbour Road, Halifax, NS B3J 0A1' && v.q100 === 'Jordan Ellis' && !v.q190, 'one box for the address gets all of it; a second Name stays empty', JSON.stringify(v));

  // remembered forms: the set goes with the form
  await p.evaluate(() => { localStorage.setItem(QS_ON_KEY, 'true'); MYD.cur = 'personal'; dtSave(); }); await open('qf_a.pdf'); await p.evaluate(() => { MYD.sets[1].v.company = 'Ellis Studio'; dtSave(); dtFillAll(MYD.sets[1]); }); await p.waitForTimeout(300);
  await p.keyboard.press('Escape'); await p.keyboard.press('j'); await p.waitForSelector('#dlg-qs[open]'); await p.click('#qs-ok'); await p.waitForTimeout(300); const q = await p.evaluate(() => QS.list.map((q) => [q.set, q.fields.map((f) => [f.name, f.dt || ''])]));
  check(q[0]?.[0] === 'personal' && q[0][1].some((f) => f[0] === 'company' && f[1] === 'company'), 'a remembered form knows its set', JSON.stringify(q));
  await p.evaluate(() => { MYD.sets[1].v.company = 'Ellis Studio Inc.'; MYD.cur = 'work'; dtSave(); }); await open('qf_b.pdf'); await p.keyboard.press('Escape'); await p.keyboard.press('j'); await p.waitForTimeout(1500); if (await p.isVisible('dialog[open]')) { console.log('asked:', (await p.innerText('dialog[open]')).slice(0, 200)); await p.keyboard.press('Enter'); await p.waitForTimeout(800); }
  v = await vals(); check(v.company === 'Ellis Studio Inc.' && (await p.evaluate(() => MYD.cur)) === 'personal', 'the next one is filled in from it, as the details are now', JSON.stringify(v));

  // kept, backed up, cleared
  check(await p.evaluate(() => BACKUP_KEYS.includes(DT_KEY) && CLEAR_KEYS.sigs.includes(DT_KEY)), 'in the backup, and in Clear my data'); await p.evaluate(() => { S.dirty = false; }); await p.reload(); await p.waitForFunction(() => window.QuickPDF); check((await p.evaluate(() => MYD.sets[0].v.city)) === 'Halifax', 'still there next time');
  await p.evaluate(() => { localStorage.setItem(DT_KEY, JSON.stringify({ on: 1, cur: 5, sets: [{ id: '<b>', name: 'x' }, { id: 'ok', name: '<img src=x>', v: { first: 5, last: 'B', bad: 'z' } }] })); MYD.cur = ''; dtLoad(); }); check(JSON.stringify(await p.evaluate(() => [MYD.on, MYD.sets])) === '[false,[{"id":"ok","name":"<img src=x>","v":{"last":"B"}}]]', 'a damaged or strange backup is cleaned');
  check(!errs.length, 'no errors on the page', errs.join('; ')); await b.close(); console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

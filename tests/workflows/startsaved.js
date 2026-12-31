// pdFU starts with everything it can have kept from last time, and keeps all of it: a form remembered with answers in its fields, words, a date, a tick and a signature
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1300, height: 850 } }), p = await cx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await require('./qpmsg')(p);
  const ready = (q) => q.waitForFunction(() => window.QuickPDF, null, { timeout: 15000 }).then(() => true, () => false);
  await p.goto(BASE + '/'); await ready(p);
  await p.evaluate(() => { localStorage.setItem('quickpdf.quicksignOn.v1', 'true'); S.sigs.items = [{ id: 'sig1', name: 'Gary Page', aspect: 2, strokes: [[[0, 0.75], [0.3, 0.1], [1, 0.55]]], w: 130, line: 0.8 }]; saveSigs(); });
  await p.setInputFiles('#file-input', SP + 'qf_a.pdf'); await p.waitForFunction(() => S.fileName === 'qf_a.pdf' && S.fieldById.size); await p.waitForTimeout(500);
  // a real answer in a field, then Remember, as a person does it
  await p.evaluate(() => { const w = [...S.fieldById.values()].find((w) => w.name === 'company'); w.el.scrollIntoView({ block: 'center' }); w.el.dataset.t = '1'; }); await p.click('[data-t="1"]'); await p.keyboard.type('Northwind Supply Ltd.'); await p.keyboard.press('Tab'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.keyboard.press('j'); await p.waitForSelector('#dlg-qs[open]'); await p.evaluate(() => document.querySelectorAll('.qs-row input').forEach((i) => { if (!i.checked) i.click(); })); await p.click('#qs-ok'); await p.waitForTimeout(400);
  check(await p.evaluate(() => QS.list.length === 1 && QS.list[0].fields.length > 0), 'a form is remembered with its answers');
  // and one with every other kind of thing on it
  const was = await p.evaluate(() => {
    const at = { w: 80, h: 14, anchors: [{ t: 'abc', dx: 5, dy: 1, d: 20 }], n: 1, k: 0, line: 3, ink: 0 }, item = (o) => ({ x: 0, y: 0, id: 1, page: 0, color: '#112233', ...o });
    QS.list.push(...qsClean([{ id: 'q2', name: 'All kinds', pages: 1, used: 2, last: 5, fields: [], groups: [{ pi: 0, heads: ['h'], keys: ['a', 'b'], spots: [{ ...at, what: 'sig', ref: 'sig1' }, { ...at, what: 'text', item: item({ kind: 'text', text: 'Gary Page', size: 11 }) }, { ...at, what: 'text', item: item({ kind: 'text', text: '2026-12-31', size: 11 }), date: 'YYYY-MM-DD', pre: '', post: '' },
      { ...at, what: 'mark', item: item({ kind: 'check', w: 12, h: 12 }) }, { ...at, what: 'stamp', ref: 'd1' }] }] }])); qsSave(); return JSON.stringify(QS.list);
  });
  check(JSON.parse(was)[1]?.groups[0].spots.length === 5, 'and one with a signature, words, a date, a tick and a stamp', JSON.parse(was)[1]?.groups[0].spots.map((s) => s.what).join());
  const q = await cx.newPage(); q.on('pageerror', (e) => errs.push(e.message)); await q.goto(BASE + '/'); check(await ready(q), 'pdFU starts again'); check((await q.evaluate(() => JSON.stringify(QS.list)).catch((e) => e.message)) === was, 'and knows all of it, nothing lost');
  // things kept by a broken copy, or damaged, must never stop it
  await q.evaluate(() => { for (const k of Object.keys(localStorage)) if (k !== 'quickpdf-theme') localStorage.setItem(k, '{"a":[null,{"b":1}]}'); }); const z = await cx.newPage(), zz = []; z.on('pageerror', (e) => zz.push(e.message)); await z.goto(BASE + '/'); check(await ready(z), 'also when what was kept is damaged', zz.join('; '));
  check(!errs.length, 'no errors on the page', errs.join('; ')); await b.close(); console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

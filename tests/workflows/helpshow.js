// Help → How to: the blue button names. Hover shows the button and where it is; a click closes Help and rings the real one,
// inside its menu, Settings page or view when that is where it lives, without pressing it. Every name, with and without a PDF,
// in a wide and a narrow window.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const run = async (width, pdf) => {                // (the names shared out over three pages, side by side)
    const bad = [], notes = [], nums = {}; let keys;
    const [p, ...others] = await Promise.all([0, 1, 2].map(async (part) => {
    const p = await b.newPage({ viewport: { width, height: 760 } }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    if (pdf) { await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(500); }
    await p.evaluate(() => document.querySelector('#help .set-tab[data-pane=how]').click());
    const all = await p.$$eval('#help .bw', (l) => [...new Set(l.map((e) => e.dataset.show))]); keys = all;
    for (const k of all.filter((_, i) => i % 3 === part)) {
      let r; for (let go = 0; go < 2 && (!r || r.t === 'no ring'); go++) {       // (a busy computer can miss the ring, which goes by itself; a name that doesn't work misses it twice)
      if (go) await p.waitForTimeout(3500);
      await p.evaluate((k) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('#help').showModal(); document.querySelector(`#help .bw[data-show=${k}]`).click(); }, k); await p.waitForSelector('.showring.last', { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(80);
      r = await p.evaluate(() => { const g = document.querySelector('.showring.last'), n = document.querySelector('#shownote'); if (!g) return { t: 'no ring' }; const q = g.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, e = document.elementFromPoint(x, y), in_ = q.left > -6 && q.top > -6 && q.right < innerWidth + 6 && q.bottom < innerHeight + 6;
        const o = n?.getBoundingClientRect(); return { t: (e?.closest('button, #lock-badge, #statusbar, .set-tab, #set-qs-h')?.textContent || e?.closest('button')?.id || '').trim(), id: e?.closest('[id]')?.id, in_, note: n?.textContent || '', nIn: !o || (o.left >= 0 && o.right <= innerWidth && o.top >= 0 && o.bottom <= innerHeight), nums: [...document.querySelectorAll('.showring b')].map((b) => b.textContent).sort().join(''), help: document.querySelector('#help').open, view: QuickPDF.ORG.on ? 'pages' : QuickPDF.FORM.on ? 'form' : '', dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.id).join() }; });
      }
      const word = await p.$eval(`#help .bw[data-show=${k}]`, (e) => e.textContent.replace(/[▾⚙+]/g, '').trim()), same = r.t.includes(word) || (k === 'settings' && r.id === 'b-settings') || ({ save: 'b-save', print: 'b-print', find: 'nav-find', theme: 'set-theme' })[k] === r.id;
      if (!r.in_ || !r.nIn || r.help || (r.view && !['insert', 'remove', 'extract', 'findfields', 'turnl', 'turnr', 'pagesize'].includes(k)) || !(same || r.note)) bad.push(k + ' ' + JSON.stringify(r)); if (r.note) notes.push(k);
      if (/^dlg/.test(r.dlg) && r.dlg !== 'dlg-settings') bad.push(k + ' opened ' + r.dlg);
      await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.waitForFunction(() => !document.querySelector('.showring'), null, { timeout: 1500 }).catch(() => {}); if (await p.$('.showring')) bad.push(k + ': ring stays'); if (await p.evaluate(() => document.querySelector('#help').open)) bad.push(k + ': Esc, and Help still came back'); if (await p.evaluate(() => QuickPDF.ORG.on || QuickPDF.FORM.on)) bad.push(k + ': its view stays open'); nums[k] = r.nums; await p.mouse.click(5, 755);
    }
    return p; })); for (const o of others) await o.close();
    check(!bad.length && keys.length >= 25, `${width} wide, ${pdf ? 'a PDF open' : 'nothing open'}: all ${keys.length} names point to the right thing`, bad.join(' || ')); console.log('       with a note: ' + notes.join(', '));
    if (pdf) check(!notes.length, 'no notes needed', notes.join()); if (pdf && width > 1000) check(nums.hide === '' && nums.redacted === '12' && nums.findfields === '12' && nums.insert === '12' && nums.restore === '123', 'the steps are numbered: 1, 2 (and 3 in Settings)', JSON.stringify(nums)); if (width < 700 && pdf) check(nums.findfields === '123', 'narrow: More, Make form, then the button', nums.findfields);
    return p;
  };
  const [p, ...rest] = await Promise.all([run(1366, true), run(1366, false), run(600, true), run(900, true)]); for (const q of rest) await q.close();
  const open = (q, k) => q.evaluate((k) => { const h = document.querySelector('#help'), c = document.querySelector(`#help .h-hows .bw[data-show=${k}]`).closest('.h-how'), all = document.querySelector('#h-all'); if (!h.open) h.showModal(); if (c.matches('.h-rest')) all.click(); if (c.matches('.h-shut')) document.querySelector(`#help .h-cat[data-c=${c.dataset.c}] button`).click(); if (!c.matches('.on')) c.querySelector('.h-t').click(); }, k), pick = async (k) => { await open(p, k); await p.locator(`#help .h-hows .bw[data-show=${k}]`).first().click(); };      // (its how-to opened first)
  // hover, and pointing at the real thing while its view is open
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.click('#b-help'); await p.click('#help .set-tab[data-pane=how]'); await open(p, 'redacted'); await p.hover('#help .bw[data-show=redacted]'); await p.waitForTimeout(350);
  check(await p.isVisible('#bcard') && /Hide.*→.*Save redacted copy.*menu under Hide/.test(await p.textContent('#bcard')), 'hover: a picture of the button and where it is', await p.textContent('#bcard'));
  await p.keyboard.press('Escape'); await p.click('#b-pages'); await p.waitForTimeout(400); await p.click('#b-help'); await pick('remove'); await p.waitForSelector('.showring.last'); await p.waitForTimeout(80);
  check(await p.evaluate(() => { const a = document.querySelector('.showring.last').getBoundingClientRect(), z = document.querySelector('#org-del').getBoundingClientRect(); return Math.abs(a.left + 4 - z.left) < 2 && !document.querySelector('#shownote') && QuickPDF.ORG.on; }), 'Pages already open: the button itself');
  await p.mouse.click(5, 755); await p.click('#org-cancel'); await p.click('#b-help'); await pick('hide'); await p.waitForSelector('.showring.last'); await p.click('#b-hide'); check(!(await p.$('.showring')) && await p.isVisible('#hide-menu.open'), 'clicking the real button works and the ring goes');
  await p.waitForTimeout(3200); check(!(await p.evaluate(() => document.querySelector('#help').open)), 'and Help stays away, since you got to work'); await p.keyboard.press('Escape');
  // left alone, Help comes back where it was: from a button, a menu and Settings
  for (const [k, left] of [['compare', () => !document.querySelector('#more-menu.open')], ['restore', () => !document.querySelector('#dlg-settings').open], ['ocr', () => true], ['findfields', () => !QuickPDF.FORM.on && !QuickPDF.S.dirty && !QuickPDF.S.undo.length && !document.body.classList.contains('form-mode')], ['remove', () => !QuickPDF.ORG.on && !QuickPDF.S.dirty]]) {
    await p.evaluate(() => { const h = document.querySelector('#help'); if (!h.open) h.showModal(); }); await open(p, k); await p.locator(`#help .bw[data-show=${k}]`).first().scrollIntoViewIfNeeded(); const at = await p.evaluate(() => document.querySelector('#help .set-main').scrollTop);
    await pick(k); await p.waitForSelector('.showring.last'); const away = await p.evaluate(() => !document.querySelector('#help').open); await p.mouse.move(640, 600);
    await p.waitForFunction(() => document.querySelector('#help').open, null, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(450);
    check(away && (at > 0 || !['compare', 'restore'].includes(k)) && await p.evaluate(([at]) => document.querySelector('#help').open && Math.abs(document.querySelector('#help .set-main').scrollTop - at) < 2 && !document.querySelector('.showring.last'), [at]) && await p.evaluate(left), `${k}: Help goes, comes back to the same place, and tidies up`, at); }
  await p.keyboard.press('Escape'); await p.click('#b-help'); await pick('hide'); await p.waitForSelector('.showring.last'); await p.hover('#b-hide'); await p.waitForTimeout(3300); const wait = await p.evaluate(() => !document.querySelector('#help').open); await p.mouse.move(400, 500); await p.waitForTimeout(900);
  check(wait && await p.evaluate(() => document.querySelector('#help').open), 'the mouse on the glowing button: it waits');
  // clicking the glowing step yourself: on to the next one, and Help leaves you to it. Typed answers: the form isn't opened for you
  await pick('findfields'); await p.waitForSelector('.showring'); await p.click('#b-form'); await p.waitForSelector('.showring.last', { timeout: 5000 }); check(await p.evaluate(() => document.querySelector('.showring.last b').textContent === '2' && QuickPDF.FORM.on), 'step 1 clicked: 2 glows'); await p.mouse.move(400, 500); await p.waitForTimeout(3600);
  check(await p.evaluate(() => QuickPDF.FORM.on && !document.querySelector('#help').open && !document.querySelector('.showring')), 'and you stay in the form maker'); await p.evaluate(() => { QuickPDF.cancelFormMode(); QuickPDF.S.formVals = { a: 'x' }; });
  await p.click('#b-help'); await pick('findfields'); await p.waitForSelector('.showring.last'); check(await p.isVisible('#shownote') && !(await p.evaluate(() => QuickPDF.FORM.on)), 'answers typed in: it only points, with a note');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

// Help → How to: the blue button names. Hover shows the button and where it is; a click closes Help and rings the real one,
// inside its menu, Settings page or view when that is where it lives, without pressing it. Every name, with and without a PDF,
// in a wide and a narrow window.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const run = async (width, pdf) => {
    const p = await b.newPage({ viewport: { width, height: 760 } }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    if (pdf) { await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(500); }
    await p.evaluate(() => document.querySelector('#help .set-tab[data-pane=how]').click());
    const keys = await p.$$eval('#help .bw', (l) => [...new Set(l.map((e) => e.dataset.show))]), bad = [], notes = [];
    for (const k of keys) {
      await p.evaluate((k) => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('#help').showModal(); document.querySelector(`#help .bw[data-show=${k}]`).click(); }, k); await p.waitForSelector('#showring', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(80);
      const r = await p.evaluate(() => { const g = document.querySelector('#showring'), n = document.querySelector('#shownote'); if (!g) return { t: 'no ring' }; const q = g.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, e = document.elementFromPoint(x, y), in_ = q.left > -6 && q.top > -6 && q.right < innerWidth + 6 && q.bottom < innerHeight + 6;
        const o = n?.getBoundingClientRect(); return { t: (e?.closest('button, #lock-badge, #statusbar, .set-tab')?.textContent || e?.closest('button')?.id || '').trim(), id: e?.closest('[id]')?.id, in_, note: n?.textContent || '', nIn: !o || (o.left >= 0 && o.right <= innerWidth && o.top >= 0 && o.bottom <= innerHeight), help: document.querySelector('#help').open, view: QuickPDF.ORG.on || QuickPDF.FORM.on, dlg: [...document.querySelectorAll('dialog[open]')].map((d) => d.id).join() }; });
      const word = await p.$eval(`#help .bw[data-show=${k}]`, (e) => e.textContent.replace(/[▾⚙+]/g, '').trim()), same = r.t.includes(word) || (k === 'settings' && r.id === 'b-settings') || (k === 'save' && r.id === 'b-save');
      if (!r.in_ || !r.nIn || r.help || r.view || !(same || r.note)) bad.push(k + ' ' + JSON.stringify(r)); if (r.note) notes.push(k);
      if (/^dlg/.test(r.dlg) && r.dlg !== 'dlg-settings') bad.push(k + ' opened ' + r.dlg);
      await p.keyboard.press('Escape'); await p.waitForTimeout(300); if (await p.$('#showring')) bad.push(k + ': ring stays'); if (await p.evaluate(() => document.querySelector('#help').open)) bad.push(k + ': Esc, and Help still came back'); await p.mouse.click(5, 755);
    }
    check(!bad.length && keys.length >= 25, `${width} wide, ${pdf ? 'a PDF open' : 'nothing open'}: all ${keys.length} names point to the right thing`, bad.join(' || ')); console.log('       with a note: ' + notes.join(', '));
    if (pdf) check(notes.sort().join() === 'extract,findfields,insert,remove', 'only the ones inside Pages and Make form need a note', notes.join());
    return p;
  };
  const [p, ...rest] = await Promise.all([run(1366, true), run(1366, false), run(640, true), run(900, true)]); for (const q of rest) await q.close();
  // hover, and pointing at the real thing while its view is open
  await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.click('#b-help'); await p.click('#help .set-tab[data-pane=how]'); await p.hover('#help .bw[data-show=redacted]'); await p.waitForTimeout(350);
  check(await p.isVisible('#bcard') && /Hide.*→.*Save redacted copy.*menu under Hide/.test(await p.textContent('#bcard')), 'hover: a picture of the button and where it is', await p.textContent('#bcard'));
  await p.keyboard.press('Escape'); await p.click('#b-pages'); await p.waitForTimeout(400); await p.click('#b-help'); await p.click('#help .bw[data-show=remove]'); await p.waitForSelector('#showring'); await p.waitForTimeout(80);
  check(await p.evaluate(() => { const a = document.querySelector('#showring').getBoundingClientRect(), z = document.querySelector('#org-del').getBoundingClientRect(); return Math.abs(a.left + 4 - z.left) < 2 && !document.querySelector('#shownote') && QuickPDF.ORG.on; }), 'Pages already open: the button itself');
  await p.mouse.click(5, 755); await p.click('#org-cancel'); await p.click('#b-help'); await p.click('#help .bw[data-show=hide]'); await p.waitForSelector('#showring'); await p.click('#b-hide'); check(!(await p.$('#showring')) && await p.isVisible('#hide-menu.open'), 'clicking the real button works and the ring goes');
  await p.waitForTimeout(3200); check(!(await p.evaluate(() => document.querySelector('#help').open)), 'and Help stays away, since you got to work'); await p.keyboard.press('Escape');
  // left alone, Help comes back where it was: from a button, a menu and Settings
  for (const [k, left] of [['compare', () => !document.querySelector('#more-menu.open')], ['restore', () => !document.querySelector('#dlg-settings').open], ['ocr', () => true]]) {
    await p.evaluate(() => { const h = document.querySelector('#help'); if (!h.open) h.showModal(); }); await p.locator(`#help .bw[data-show=${k}]`).scrollIntoViewIfNeeded(); const at = await p.evaluate(() => document.querySelector('#help .set-main').scrollTop);
    await p.click(`#help .bw[data-show=${k}]`); await p.waitForSelector('#showring'); const away = await p.evaluate(() => !document.querySelector('#help').open); await p.mouse.move(640, 600);
    await p.waitForFunction(() => document.querySelector('#help').open, null, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(450);
    check(away && at > 0 && await p.evaluate(([at]) => document.querySelector('#help').open && Math.abs(document.querySelector('#help .set-main').scrollTop - at) < 2 && !document.querySelector('#showring'), [at]) && await p.evaluate(left), `${k}: Help goes, comes back to the same place, and tidies up`, at); }
  await p.keyboard.press('Escape'); await p.click('#b-help'); await p.click('#help .bw[data-show=hide]'); await p.waitForSelector('#showring'); await p.hover('#b-hide'); await p.waitForTimeout(3300); const wait = await p.evaluate(() => !document.querySelector('#help').open); await p.mouse.move(400, 500); await p.waitForTimeout(900);
  check(wait && await p.evaluate(() => document.querySelector('#help').open), 'the mouse on the glowing button: it waits');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

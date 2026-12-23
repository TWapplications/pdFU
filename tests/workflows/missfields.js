// "Missing one? Click it" in Make form: (1) the closer look alone, with the usual search's finds held back, gets every
// field of the test forms and scans from one click; (2) used by hand on a form the usual search can't read.
const { chromium } = require('playwright'), fs = require('fs'), F = __dirname + '/fixtures/';
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [], M = JSON.parse(fs.readFileSync(F + 'miss.json')), all = { ...JSON.parse(fs.readFileSync(F + 'ad_truth.json')), miss: M, scan_miss: M };
  const open = async (file, theme = 'light') => {
    const c = await b.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 }); await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', F + file + '.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(600);
    await p.click('#b-form'); await p.waitForSelector('#fp-miss'); return p;
  };
  const one = async ([k, T]) => {
    const p = await open(k); await p.click('#fp-miss');
    const bad = await p.evaluate(async (T) => { const pg = QuickPDF.S.pages[0], m = await missMap(pg); m.cands = [];
      return T.filter((t) => { const c = missLook(pg, m, t.x + t.w / 2, t.y + t.h * 0.6), o = c.guess ? 0 : adOverlap(t, c);
        return !(o > 0.5 * Math.min(t.w * t.h, c.w * c.h) && o > 0.3 * Math.max(t.w * t.h, c.w * c.h) && (c.type === t.type || ['date', 'signature'].includes(t.type))); }).map((t) => t.name || JSON.stringify(t)); }, T);
    check(!bad.filter((n) => !(k === 'scan_miss' && n === 'Part number')).length, `${k}: one click each gets ${T.length - bad.length} of ${T.length}`, bad.join());     // (print on a scan can't be read)
    await p.context().close();
  };
  const jobs = Object.entries(all); await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift());) await one(j); }));
  for (const theme of ['light', 'dark']) {
    const p = await open('miss', theme), g = await p.locator('.page').first().boundingBox(), z = await p.evaluate(() => QuickPDF.S.zoom), t = (n) => M.find((q) => q.name === n);
    const at = (n) => [g.x + (t(n).x + t(n).w / 2) * z, g.y + (t(n).y + t(n).h * 0.6) * z], fields = () => p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'field').map((i) => ({ n: i.name, t: i.ftype, o: i.opt, v: i.value, h: i.h })));
    const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/mf_${theme}_${n}.png` }); }, hit = async (n) => { const k = (await fields()).length; await p.mouse.click(...at(n)); await p.waitForFunction((k) => QuickPDF.S.items.length > k, k); await p.waitForTimeout(60); };
    await shot('panel'); await p.click('#fp-miss'); await p.mouse.move(...at('Contact')); await p.waitForSelector('.miss-ghost'); check(/Text/.test(await p.locator('.miss-ghost').textContent()) && !(await fields()).length, `${theme}: a preview first, nothing added`); await shot('preview');
    await hit('Contact'); let f = await fields(); check(f.length === 1 && f[0].n === 'Contact' && f[0].t === 'text', `${theme}: a shaded box, named from its label`, JSON.stringify(f));
    check(/Add 2 more like it/.test(await p.locator('#fp-missbar').innerText()), `${theme}: the two like it are offered`); await shot('added');
    await p.click('#fp-like'); await p.waitForTimeout(200); f = await fields(); check(f.map((q) => q.n).sort().join() === 'Contact,Customer,Purchase order', `${theme}: and added in one go`, JSON.stringify(f));
    await p.focus('#viewer'); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); check((await fields()).length === 1, `${theme}: Ctrl+Z takes those two away`);
    await hit('Pickup'); await p.click('#fp-like'); await p.waitForTimeout(200); f = (await fields()).filter((q) => q.t === 'radio'); check(f.length === 3 && new Set(f.map((q) => q.n)).size === 1 && f.map((q) => q.o).sort().join() === 'Courier,Mail,Pickup', `${theme}: round buttons are one group`, JSON.stringify(f));
    await hit('Approval signature'); await hit('Part number'); f = await fields(); check(f.at(-2).t === 'signature' && f.at(-2).h > 24 && f.at(-1).v === 'AX-20418' && f.at(-1).n === 'Part number', `${theme}: a signature line; a printed value is kept`, JSON.stringify(f.slice(-2)));
    const n = f.length; await p.mouse.click(...at('Part number')); await p.waitForTimeout(150); check((await fields()).length === n, `${theme}: clicking an existing field adds nothing`);
    await p.mouse.click(g.x + 300 * z, g.y + 700 * z > 860 ? 800 : g.y + 700 * z); await p.waitForTimeout(250); check((await fields()).length === n + 1, `${theme}: on empty paper: a field of the usual size`);
    await p.focus('#viewer'); await p.keyboard.press('Escape'); check(await p.locator('#fp-missbar').count() === 0 && !(await p.evaluate(() => document.body.classList.contains('form-miss'))), `${theme}: Esc ends it`);
    await p.context().close();
  }
  check(!errs.length, 'no errors or messages', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

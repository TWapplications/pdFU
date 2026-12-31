// Date fields refuse dates that don't exist (13/05/2027, 02/30/2027) instead of rolling them into another
// month or year: the box keeps the typing to fix, the saved PDF keeps the last real date, Esc puts it back.
// Runs with the form's scripts on and off. Also: Settings → Dates sets the format of new date fields. Uses ad_boxes.pdf from make_autodetect.py.
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const OUT = process.env.QP_OUT || __dirname + '/out/';
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch();
  for (const scripts of [true, false]) {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    if (!scripts) await p.evaluate(() => { localStorage.setItem('quickpdf.formScripts.v1', 'false'); });
    await p.setInputFiles('#file-input', SP + 'ad_boxes.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length);
    await p.click('#b-form'); await p.waitForSelector('#fp-auto'); await p.click('#fp-auto'); await p.waitForTimeout(2500);
    await p.click('#fb-done'); await p.waitForFunction(() => QuickPDF.S.fieldById?.size > 0); await p.waitForTimeout(800);
    const id = await p.evaluate(() => [...QuickPDF.S.fieldById.values()].find((w) => w.dateFmt)?.id);
    const tag = scripts ? 'scripts on' : 'scripts off';
    check(!!id, `${tag}: a date field has its format`);
    if (!id) continue;
    const sel = `.qp-field[data-fid="${id}"]`, box = () => p.$eval(sel, (e) => e.value);
    const name = await p.evaluate((id) => QuickPDF.S.fieldById.get(id).name, id);
    const saved = async () => { const bytes = await p.evaluate(async () => Array.from(await QuickPDF.currentBytes()));
      fs.mkdirSync(OUT, { recursive: true }); const f = OUT + 'dates.pdf'; fs.writeFileSync(f, Buffer.from(bytes));
      return execFileSync('python3', ['-c', 'import sys,pypdf; print(pypdf.PdfReader(sys.argv[1]).get_fields()[sys.argv[2]].get("/V") or "")', f, name]).toString().trim(); };
    const type = async (t, key) => { await p.click(sel); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace'); await p.keyboard.type(t); await p.keyboard.press(key); await p.waitForTimeout(700); };
    await type('12/19/2026', 'Tab');
    check(await box() === '12/19/2026', `${tag}: a real date is kept`);
    await type('13/05/2027', 'Tab');
    check(await box() === '13/05/2027' && await p.evaluate((s) => document.activeElement === document.querySelector(s), sel), `${tag}: month 13 is refused and the box stays to fix it`);
    check(/isn't a real date/.test(await p.$eval('#toast', (e) => e.innerText)), `${tag}: a message says why`);
    const v = await saved(); check(v === '12/19/2026', `${tag}: the saved PDF keeps the last real date (${v})`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    check(await box() === '12/19/2026', `${tag}: Esc puts the last real date back`);
    await type('02/30/2027', 'Enter');
    check(await box() === '02/30/2027', `${tag}: 30 February is refused`);
    await p.keyboard.press('Escape'); await type('02/29/2028', 'Tab');
    check(await box() === '02/29/2028', `${tag}: 29 February in a leap year is kept`);
    check(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await p.context().close();
  }
  { // Settings → Dates: new date fields take the chosen format
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.click('#b-settings'); await p.click('#dlg-settings .set-tab[data-pane="forms"]'); await p.selectOption('#set-datefmt', 'dd/mm/yyyy'); await p.click('#set-close');
    await p.click('#b-settings'); await p.waitForTimeout(200);
    check(await p.isVisible('#set-datefmt') && !(await p.isVisible('#set-theme')), 'Settings opens on the page you used last (Forms & signing)');
    await p.click('#set-close');
    await p.setInputFiles('#file-input', SP + 'ad_boxes.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length);
    await p.click('#b-form'); await p.waitForSelector('#fp-auto'); await p.click('#fp-auto'); await p.waitForTimeout(2500);
    const fmts = await p.evaluate(() => QuickPDF.S.items.filter((i) => i.ftype === 'date').map((i) => i.dateFmt));
    check(fmts.length > 0 && fmts.every((f) => f === 'dd/mm/yyyy'), `Settings → Dates dd/mm/yyyy: new date fields use it (${fmts})`);
    await p.click('#fb-done'); await p.waitForTimeout(1500);
    const id = await p.evaluate(() => [...QuickPDF.S.fieldById.values()].find((w) => w.dateFmt)?.id);
    await p.click(`.qp-field[data-fid="${id}"]`); await p.keyboard.type('19/12/2026'); await p.keyboard.press('Tab'); await p.waitForTimeout(600);
    check(!/isn't a real date/.test(await p.$eval('#toast', (e) => (e.classList.contains('on') ? e.innerText : ''))), 'dd/mm/yyyy: 19/12/2026 is accepted');
    await p.context().close();
  }
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

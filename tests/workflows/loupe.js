// The magnifier keeps up with forms: text typed and boxes ticked under the lens show in it straight away,
// without moving the mouse. The mouse wheel scrolls the page with the lens on, and + / − set the lens's power. Uses ad_boxes.pdf from make_autodetect.py (Find the fields for me makes the fields).
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'ad_boxes.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length);
  await p.click('#b-form'); await p.waitForSelector('#fp-auto'); await p.click('#fp-auto'); await p.waitForTimeout(2500);
  await p.click('#fb-done'); await p.waitForFunction(() => document.querySelector('.qp-field.f-text')); await p.waitForTimeout(800);
  // dark pixels in the middle of the lens's sharp layer
  const ink = () => p.evaluate(() => { const c = document.querySelector('#loupe canvas.tile'); if (!c || !c.width) return -1;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) n++; return n; });
  const lensOver = async (el) => { const r = await el.boundingBox(); await p.click('#b-loupe').catch(() => {}); await p.mouse.move(r.x + 30, r.y + r.height / 2); await p.waitForTimeout(200);
    await p.mouse.move(r.x + 32, r.y + r.height / 2 + 1); await p.waitForTimeout(1200); return r; };
  const text = (await p.$$('.qp-field.f-text'))[0];
  const r = await lensOver(text); const before = await ink();
  await p.mouse.click(r.x + 32, r.y + r.height / 2 + 1); await p.keyboard.type('WWWWWWWW MMMMMMMM'); await p.waitForTimeout(1500);
  const typed = await ink();
  check(before >= 0 && typed > before * 1.05, `typing under the lens shows in it (${before} → ${typed} dark pixels)`);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);   // the lens off
  const box = (await p.$$('.qp-field.f-checkbox'))[0];
  const c = await lensOver(box); const unticked = await ink();
  await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2); await p.waitForTimeout(1500);
  const ticked = await ink();
  check(unticked >= 0 && ticked > unticked, `a tick under the lens shows in it (${unticked} → ${ticked})`);
  // the wheel scrolls the page with the lens on; + and − change the power instead
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(800);
  await p.mouse.move(683, 400);
  if (!(await p.evaluate(() => document.body.classList.contains('loupe-on')))) await p.keyboard.press('q');
  await p.mouse.move(690, 410); await p.waitForTimeout(500);
  const lensOn = () => p.evaluate(() => getComputedStyle(document.querySelector('#loupe')).display !== 'none');
  const pow = () => p.evaluate(() => document.querySelector('#loupe .pow').textContent);
  const top0 = await p.evaluate(() => document.querySelector('#viewer').scrollTop), pow0 = await pow();
  await p.mouse.wheel(0, 400); await p.waitForTimeout(600);
  const top1 = await p.evaluate(() => document.querySelector('#viewer').scrollTop);
  check(await lensOn(), 'the lens is on');
  check(top1 > top0 + 100 && (await pow()) === pow0, `the wheel scrolls the page (${top0} → ${top1}) and leaves the power at ${pow0}`);
  await p.keyboard.press('+'); await p.keyboard.press('+'); await p.waitForTimeout(300); const up = await pow();
  await p.keyboard.press('-'); await p.waitForTimeout(300); const down = await pow();
  check(parseFloat(up) === parseFloat(pow0) + 1 && parseFloat(down) === parseFloat(pow0) + 0.5, `+ and − change the power (${pow0} → ${up} → ${down})`);
  await p.click('#lb-in'); await p.click('#lb-in'); const pill = await p.textContent('#lb-pow');
  check(pill === parseFloat(down) + 1 + '×', `the pill's + raises the power too (${down} → ${pill})`);
  await p.click('#lb-close'); await p.waitForTimeout(200);
  check(!(await p.evaluate(() => document.body.classList.contains('loupe-on'))) && !(await p.isVisible('#loupebar')), "the pill's × turns the lens off and hides the pill");
  const zoom = await p.evaluate(() => QuickPDF.S.zoom);
  await p.keyboard.press('+'); await p.waitForTimeout(300);
  check(await p.evaluate((z) => QuickPDF.S.zoom === z, zoom), 'with the lens off, + does nothing to the page zoom');
  check(!errs.length, `no page errors ${errs.join(' | ')}`);
  await b.close();
  console.log(fails.length ? `\n${fails.length} FAILED` : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

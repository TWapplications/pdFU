// Turning a signature with the round handle: nothing else moves. The window keeps its size and place, the sample line its scale
const { chromium } = require('playwright'); const path = require('path');
const U = process.env.QP_URL || 'http://127.0.0.1:8125';
let bad = 0; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : ' FAIL  ') + what + (ok || d === '' ? '' : '  → ' + JSON.stringify(d))); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all([[1366, 768, 1], [1093, 614, 1.25], [1920, 1000, 1], [700, 560, 1.5]].map(async ([w, h, dpr]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(U + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(700);
    const turn = async (host, dlg, name) => {
      await p.locator(host).scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
      const mid = async (s) => { const r = await p.locator(`${host} ${s}`).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
      const look = () => p.evaluate(([h, d]) => { const r = (e) => { const q = e.getBoundingClientRect(); return [q.x, q.y, q.width, q.height].map((v) => +v.toFixed(2)).join(); }, D = document.querySelector(d), H = document.querySelector(h); return { dialog: r(D), box: r(H), print: H.querySelector('svg text').getAttribute('font-size'), page: r(document.querySelector('.page')), scroll: D.scrollHeight - D.clientHeight }; }, [host, dlg]);
      const H = await mid('.sf-r'), M = await mid('.sf-body'), R = Math.hypot(H[0] - M[0], H[1] - M[1]) + 12, first = await look(), off = new Set();
      await p.mouse.move(...H); await p.mouse.down();
      for (let a = 0; a <= 360; a += 6) { const t = a * Math.PI / 180; await p.mouse.move(M[0] + R * Math.sin(t), M[1] - R * Math.cos(t)); const n = await look(); for (const k in n) if (n[k] !== first[k]) off.add(`${k}: ${first[k]} → ${n[k]}`); }
      await p.mouse.move(M[0] + R * 0.5, M[1] - R * 0.87); await p.mouse.up(); await p.waitForTimeout(150);
      check(!off.size, `${w}×${h}, ${name}: all steady through a whole turn`, [off.size, ...[...off].slice(0, 4)]);
      const z = await look(); check(z.dialog === first.dialog && z.page === first.page, `${w}×${h}, ${name}: and after letting go`, [first, z]);
    };
    await p.click('#b-sign'); await p.click('#sig-menu [data-act=new]'); await p.click('#sig-tabs [data-mode=type]'); await p.fill('#sig-text', 'Jordan Ellis'); await p.waitForSelector('#sig-fit .sf-r'); await p.waitForTimeout(400);
    await turn('#sig-fit', '#dlg-sig', 'new'); await p.click('#sig-ok'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
    await p.evaluate(() => document.querySelector('#set-sig-manage').onclick()); await p.waitForSelector('#sigs-fit .sf-r'); await p.waitForTimeout(300); await turn('#sigs-fit', '#dlg-sigs', 'list');
    await c.close();
  }));
  check(!errs.length, 'no page errors', errs); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();

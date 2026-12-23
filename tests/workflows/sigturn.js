// The signature editor's round handle: turn a crooked signature straight; size and line stay right on the page and in the file
const { chromium } = require('playwright');
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', U = process.env.QP_URL || 'http://127.0.0.1:8125', SHOT = process.env.SHOT;
let bad = 0; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : ' FAIL  ') + what + (ok || d === '' ? '' : '  → ' + JSON.stringify(d))); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  await Promise.all(['light', 'dark'].map(async (theme) => {
    const c = await b.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: theme }), p = await c.newPage(); p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
    await p.goto(U + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(700);
    const say = (n) => check(true, n);
    // a photo of a bar drawn 10 degrees crooked (going down to the right), 600 x 60 before turning
    const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 800, 400); g.translate(400, 200); g.rotate(10 * Math.PI / 180); g.fillStyle = '#123'; g.fillRect(-300, -30, 600, 60); return c.toDataURL('image/png').split(',')[1]; });
    await p.click('#b-sign'); await p.click('#sig-menu [data-act=new]'); await p.click('#sig-tabs [data-mode=upload]');
    await p.setInputFiles('#sig-file', { name: 's.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.waitForSelector('#sig-fit .sf-r'); await p.waitForTimeout(300);
    const mid = async (sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const turn = async (host, deg, shift) => {           // take the round handle to an angle about the middle
      const h = await mid(`${host} .sf-r`), m = await mid(`${host} .sf-body`), R = Math.hypot(h[0] - m[0], h[1] - m[1]) + 15, a = deg * Math.PI / 180;
      await p.mouse.move(...h); await p.mouse.down(); if (shift) await p.keyboard.down('Shift'); await p.mouse.move(m[0] + R * Math.sin(a), m[1] - R * Math.cos(a), { steps: 8 }); if (shift) await p.keyboard.up('Shift'); await p.mouse.up(); await p.waitForTimeout(250);
    };
    const inside = (host) => p.evaluate((h) => { const o = document.querySelector(h + ' svg').getBoundingClientRect(); return [...document.querySelectorAll(h + ' .sf-c, ' + h + ' .sf-r')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= o.left - 6 && r.right <= o.right + 6 && r.top >= o.top - 3 && r.bottom <= o.bottom + 3; }); }, host);
    for (const d of [45, 90, 135, 180, -100]) { await turn('#sig-fit', d); check(await inside('#sig-fit'), `${theme}: turned ${d}°, all of it and its handles are in view`); if (SHOT && d === 45) await p.screenshot({ path: `${SHOT}/turn45_${theme}.png` }); }
    await turn('#sig-fit', 32, true); check((await p.textContent('#sig-fit .sf-cap b')).includes('turned 30° right'), `${theme}: Shift goes in steps of 15°`, await p.textContent('#sig-fit .sf-cap b'));
    await turn('#sig-fit', 0.6); check(!(await p.textContent('#sig-fit .sf-cap b')).includes('turned'), `${theme}: close to upright snaps upright`);
    await p.focus('#sig-fit'); await p.keyboard.press('['); check((await p.textContent('#sig-fit .sf-cap b')).includes('1° left'), `${theme}: [ turns by 1°`);
    await turn('#sig-fit', -10); check((await p.textContent('#sig-fit .sf-cap b')).includes('10° left'), `${theme}: straightened by hand`, await p.textContent('#sig-fit .sf-cap b'));
    const cap = parseFloat(await p.textContent('#sig-fit .sf-cap b')); if (SHOT) await p.screenshot({ path: `${SHOT}/straight_${theme}.png` });
    await p.click('#sig-ok'); await p.waitForTimeout(300);
    const sig = () => p.evaluate(async () => { const s = QuickPDF.S.sigs.items.at(-1), i = new Image(); i.src = s.img; await i.decode(); return { a: s.aspect, w: s.w, l: s.line, pa: i.naturalWidth / i.naturalHeight, key: s.imgKey }; });
    let s = await sig(); check(Math.abs(s.a - 10) < 0.9 && Math.abs(s.a - s.pa) < 0.05, `${theme}: the crooked bar is straight (10 times as wide as high)`, s);
    check(s.w / 72 <= cap + 0.02 && s.w / 72 > cap * 0.9, `${theme}: the size shown is the size kept`, [s.w / 72, cap]);
    const r = await p.locator('.page').first().boundingBox(); await p.mouse.click(r.x + 300, r.y + 300); await p.waitForTimeout(300);
    const it = () => p.evaluate(() => { const i = QuickPDF.S.items.at(-1); return { a: i.w / i.h, w: i.w, img: i.img }; });
    const placed = await it(); check(Math.abs(placed.a - s.a) < 0.05 && Math.abs(placed.w - s.w) < 0.1, `${theme}: placed on the page like that`, placed);
    // in the list: turn, look at the preview, turn back: exactly as before, and the placed one is untouched
    await p.click('#b-sign'); await p.click('#sig-menu [data-act=manage]'); await p.waitForSelector('#sigs-fit .sf-r'); await p.waitForTimeout(200);
    const s0 = await sig(); await turn('#sigs-fit', 90, true); const s1 = await sig(); check(Math.abs(s1.a - 1 / s0.a) < 0.02 && s1.key !== s0.key, `${theme}: one in the list turns too`, s1);
    check((await it()).img === placed.img, `${theme}: one already on a page stays as it is`); if (SHOT) await p.screenshot({ path: `${SHOT}/manage_${theme}.png` });
    for (const d of [70, 40, 20]) await turn('#sigs-fit', d); await turn('#sigs-fit', 0); const s2 = await sig(); check(Math.abs(s2.a - s0.a) < 1e-6 && Math.abs(s2.w - s0.w) < 0.1 && Math.abs(s2.l - s0.l) < 0.01, `${theme}: turned back, it is exactly as it was`, [s0, s2]);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    // a drawn one keeps sharp lines
    await p.click('#b-sign'); await p.click('#sig-menu [data-act=new]'); const q = await p.locator('#sig-pad').boundingBox();
    await p.mouse.move(q.x + 100, q.y + 60); await p.mouse.down(); await p.mouse.move(q.x + 400, q.y + 130, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(200);
    await turn('#sig-fit', -13); await p.click('#sig-ok'); await p.waitForTimeout(200);
    const d = await p.evaluate(() => { const s = QuickPDF.S.sigs.items.at(-1); return { a: s.aspect, n: s.strokes?.flat().length, in: s.strokes.flat().every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1) }; });
    check(d.a > 20 && d.n > 5 && d.in, `${theme}: a drawn one is turned as lines, not as a picture`, d);
    await c.close();
  }));
  check(!errs.length, 'no page errors', errs); await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();

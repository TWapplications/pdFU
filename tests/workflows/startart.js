// The little page in the corner of the start screen: clear of the card, waves when clicked, gone once a file is open.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 860 }, locale: 'en-US' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(300);
  const look = () => p.evaluate(() => {
    const box = (s) => { const r = document.querySelector('#empty ' + s).getBoundingClientRect(); return r.width ? r : null; }, c = box('.card'), e = document.querySelector('#empty').getBoundingClientRect(), i = document.querySelector('#empty .em-in'), k = box('.pal-box');
    return { peek: !!k, clear: !k || k.right <= c.left || k.top + 20 >= c.bottom, low: !k || (Math.abs(k.bottom - e.bottom) < 2 && k.left >= e.left), scroll: i.scrollHeight > i.clientHeight || i.scrollWidth > i.clientWidth };
  });
  for (const [w, h, peek] of [[1440, 860, true], [2560, 1400, true], [900, 700, true], [1366, 560, true], [700, 800, true], [700, 420, false]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
    const o = await look(); check(o.peek === peek && o.clear && o.low && (h < 500 || !o.scroll), `${w} x ${h}: page ${peek ? 'in the corner' : 'hidden'}`, JSON.stringify(o));
  }
  // the bar at the bottom: he says what to do, beside him and clear of the card; where he is hidden nothing pops up
  for (const [w, h, there] of [[1440, 860, true], [900, 700, true], [1366, 560, true], [700, 800, true], [700, 420, false]]) {
    await p.setViewportSize({ width: w, height: h }); await p.mouse.move(w / 2, 200); await p.waitForTimeout(400); await p.mouse.move(w / 2, h - 10); await p.waitForTimeout(500);
    const o = await p.evaluate(() => { const r = ttip.getBoundingClientRect(), c = document.querySelector('#empty .card').getBoundingClientRect(), k = document.querySelector('#empty .peek .rh').getBoundingClientRect(); return { on: ttip.classList.contains('said'), any: ttip.classList.contains('on'), clear: r.right <= c.left || r.top >= c.bottom || r.bottom <= c.top, by: Math.abs(r.left - k.left) < 20 && r.bottom <= k.top && r.right < innerWidth }; });
    check(there ? o.on && o.clear && o.by : !o.any, `${w} x ${h}: ${there ? 'he says how to open a PDF' : 'no card over the bottom bar'}`, JSON.stringify(o));
  }
  await p.mouse.move(400, 200); await p.waitForTimeout(400); check(await p.evaluate(() => !ttip.classList.contains('on') && !document.querySelector('#empty').classList.contains('say')), 'and is quiet again');
  await p.setViewportSize({ width: 1440, height: 860 }); await p.waitForTimeout(150);
  // light paper in the light theme, dark in the dark one (themes.py turns greys around unless the rule names its theme)
  for (const t of ['light', 'dark']) { const l = await p.evaluate((t) => { const h = document.documentElement; const was = h.className; h.classList.remove('light', 'dark'); h.classList.add(t); const v = getComputedStyle(document.querySelector('#empty .peek .f')).fill.match(/\d+/g).map(Number); h.className = was; return v[0]; }, t); check(t === 'light' ? l > 200 : l < 110, `the page in the ${t} theme`, String(l)); }
  // the rest of the start screen works as before
  await p.click('#hint-help'); check(await p.isVisible('#help'), 'the ? on the card still opens Help'); await p.keyboard.press('Escape');
  // clicked, the page waves and goes back down; nothing opens
  { const st = () => p.evaluate(() => { const q = (x) => document.querySelector('#empty ' + x), r = q('.pal').getBoundingClientRect(), a = q('.arm').getBoundingClientRect(), e = q('.em-in').getBoundingClientRect(); return { arm: getComputedStyle(q('.arm')).visibility === 'visible', top: r.top, inside: r.top >= e.top && a.top >= e.top, dlg: !!document.querySelector('dialog[open]'), scroll: q('.em-in').scrollHeight > q('.em-in').clientHeight }; });
    const a = await st(); await p.click('#empty .pal > .f', { position: { x: 30, y: 14 } }); await p.waitForTimeout(900); const m = await st(); await p.waitForTimeout(2200); const z = await st();
    check(!a.arm && m.arm && m.top < a.top - 15 && m.inside && !m.dlg && !m.scroll, 'clicked: he waves', JSON.stringify([a, m])); check(!z.arm && Math.abs(z.top - a.top) < 1, 'and goes back down', JSON.stringify(z)); }
  // a blank document: the start screen and its drawing are gone
  { const f = await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(); d.addPage([400, 500]); return [...await d.save()]; }); await p.setInputFiles('#file-input', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(f) }); } await p.waitForSelector('.page canvas'); await p.waitForTimeout(300);
  check(!(await p.isVisible('#empty .peek')), 'gone once a file is open');
  check(!errs.length, 'no page errors', errs.join(' | '));
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})();

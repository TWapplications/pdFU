// The start screen's drawing: a desk along the bottom that never touches the card, a page looking over the top of the
// card where there is room, nothing that catches a click, and gone with the start screen itself.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 860 }, locale: 'en-US' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(300);
  const look = () => p.evaluate(() => {
    const q = (s) => document.querySelector('#empty ' + s), box = (s) => { const r = q(s).getBoundingClientRect(); return r.width ? r : null; }, c = box('.card'), e = document.querySelector('#empty').getBoundingClientRect(), i = q('.em-in');
    const l = box('.dl'), r = box('.dr'), k = box('.peek');
    return { desk: !!l, peek: !!k, clear: !l || (l.right <= c.left && r.left >= c.right && l.left >= e.left && r.right <= e.right), over: !k || (k.top >= e.top && k.top < c.top - 60), scroll: i.scrollHeight > i.clientHeight || i.scrollWidth > i.clientWidth };
  });
  for (const [w, h, desk, peek] of [[1440, 860, true, true], [2560, 1400, true, true], [1100, 700, true, true], [900, 700, false, true], [1366, 560, true, false], [700, 420, false, false]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(150);
    const o = await look(); check(o.desk === desk && o.peek === peek && o.clear && o.over && (h < 500 || !o.scroll), `${w} x ${h}: desk ${desk ? 'there' : 'hidden'}, page ${peek ? 'there' : 'hidden'}`, JSON.stringify(o));
  }
  await p.setViewportSize({ width: 1440, height: 860 }); await p.waitForTimeout(150);
  // a taller card (recent files): the page moves up with it, or goes when there is no room left
  await p.evaluate(() => { const d = document.createElement('div'); d.id = 'tall'; d.style.height = '180px'; document.querySelector('#recent').after(d); }); await p.waitForTimeout(150);
  let o = await look(); check(o.peek && o.over && !o.scroll, 'a taller card: still on top of it', JSON.stringify(o));
  await p.evaluate(() => { document.querySelector('#tall').style.height = '330px'; }); await p.waitForTimeout(150);
  o = await look(); check(!o.peek && !o.scroll, 'a very tall card: the page is hidden', JSON.stringify(o));
  await p.evaluate(() => document.querySelector('#tall').remove()); await p.waitForTimeout(150);
  // light paper in the light theme, dark in the dark one (themes.py turns greys around unless the rule names its theme)
  for (const t of ['light', 'dark']) { const l = await p.evaluate((t) => { const h = document.documentElement; const was = h.className; h.classList.remove('light', 'dark'); h.classList.add(t); const v = getComputedStyle(document.querySelector('#empty .peek .f')).fill.match(/\d+/g).map(Number); h.className = was; return v[0]; }, t); check(t === 'light' ? l > 200 : l < 110, `the page in the ${t} theme`, String(l)); }
  // the buttons on the card work, also the part of the card under the hands
  check(await p.evaluate(() => { const h = document.querySelector('#empty .hands').getBoundingClientRect(), x = document.elementFromPoint(h.left + 38, h.bottom - 20); return !x.closest('svg'); }), 'a click goes through the drawing');
  await p.click('#hint-help'); check(await p.isVisible('#help'), 'the ? on the card still opens Help'); await p.keyboard.press('Escape');
  // clicked, the page waves and goes back down; nothing opens
  { const st = () => p.evaluate(() => { const q = (x) => document.querySelector('#empty ' + x), r = q('.pal').getBoundingClientRect(), a = q('.arm').getBoundingClientRect(), e = q('.em-in').getBoundingClientRect(); return { arm: getComputedStyle(q('.arm')).visibility === 'visible', top: r.top, inside: r.top >= e.top && a.top >= e.top, dlg: !!document.querySelector('dialog[open]'), scroll: q('.em-in').scrollHeight > q('.em-in').clientHeight }; });
    const a = await st(); await p.click('#empty .pal .f', { position: { x: 30, y: 14 } }); await p.waitForTimeout(600); const m = await st(); await p.waitForTimeout(1800); const z = await st();
    check(!a.arm && m.arm && m.top <= a.top && m.inside && !m.dlg && !m.scroll, 'clicked: he waves', JSON.stringify([a, m])); check(!z.arm && Math.abs(z.top - a.top) < 1, 'and goes back down', JSON.stringify(z)); }
  // the mug: clicked, it falls over, he glares, and it stays down until a file is opened
  { const st = () => p.evaluate(() => { const q = (x) => document.querySelector('#empty ' + x), g = (x) => getComputedStyle(q(x)); return { down: g('.tip').rotate === '90deg', wet: +g('.pud').opacity > .9, mad: g('.fm').visibility === 'visible' && g('.fn').visibility === 'hidden', dlg: !!document.querySelector('dialog[open]') }; });
    const a = await st(), m = await p.locator('#empty .cof .tip').boundingBox(); await p.mouse.click(m.x + m.width / 2, m.y - 60); await p.waitForTimeout(100); const n = await st(); check(!a.down && !a.wet && !a.mad && !n.down, 'a click next to the mug does nothing', JSON.stringify([a, n]));
    await p.mouse.click(m.x + m.width * .6, m.y + m.height / 2); await p.waitForTimeout(1500); const s = await st(); check(s.down && s.wet && s.mad && !s.dlg, 'the mug falls over and he is annoyed', JSON.stringify(s)); await p.waitForTimeout(3400); const z = await st(); check(z.down && z.wet && !z.mad, 'he calms down, the mug stays down', JSON.stringify(z)); }
  // a blank document: the start screen and its drawing are gone
  { const f = await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(); d.addPage([400, 500]); return [...await d.save()]; }); await p.setInputFiles('#file-input', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(f) }); } await p.waitForSelector('.page canvas'); await p.waitForTimeout(300);
  check(!(await p.isVisible('#empty .desk')) && !(await p.isVisible('#empty .peek')), 'gone once a file is open'); check(await p.evaluate(() => !document.querySelector('#empty').matches('.spill, .cross, .hi')), 'and the mug is up again for next time');
  check(!errs.length, 'no page errors', errs.join(' | '));
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})();

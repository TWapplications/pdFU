// Whatever is chosen turns blue with white words and a white icon, in light and dark: tools, menus, bookmarks, Pages,
// Make form, Settings and Help. (In light, the icon once stayed black.)
const { chromium } = require('playwright'); const path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  for (const theme of ['light', 'dark']) {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 850 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForSelector('.tab'); await p.waitForTimeout(800);
    let n = 0;
    const scan = async (what) => {
      await p.waitForTimeout(250);
      const r = await p.evaluate(() => {
        const rgb = (s) => s.match(/[\d.]+/g).map(Number), bad = new Set(); let seen = 0;
        for (const e of document.querySelectorAll('svg, button, span, b, i, kbd')) {
          if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.closest('.swatch, .page, #toast')) continue;
          let q = e, bg = null;
          while (q && !bg) { const c = getComputedStyle(q).backgroundColor, v = rgb(c); if ((v[3] ?? 1) > 0.9) bg = v.slice(0, 3).join(); q = q.parentElement; }
          if (!['79,140,255', '37,99,235'].includes(bg) || (e.tagName !== 'svg' && ![...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()))) continue;
          seen++; if (Math.min(...rgb(getComputedStyle(e).color).slice(0, 3)) < 190) bad.add((e.closest('[id]')?.id || '') + ' ' + (e.getAttribute('class') || e.tagName) + ' ' + getComputedStyle(e).color);
        }
        return { seen, bad: [...bad] };
      });
      n += r.seen; check(!r.bad.length, `${theme}: ${what}`, r.bad.join('; '));
    };
    for (const t of ['select', 'rect', 'highlight', 'stamp', 'signature', 'redact', 'note']) { await p.evaluate((x) => QuickPDF.setTool(x), t); await scan(t); }
    for (const [t, btn] of [['rect', '#b-shapes'], ['highlight', '#b-hl'], ['redact', '#b-hide']]) if (await p.$(btn)) { await p.evaluate((x) => QuickPDF.setTool(x), t); await p.click(btn); await scan(btn + ' menu'); await p.keyboard.press('Escape'); }
    await p.evaluate(() => QuickPDF.setTool('text')); await p.click('#i-font'); await scan('font list'); await p.keyboard.press('Escape');
    await p.evaluate(() => { QuickPDF.setTool('select'); QuickPDF.addBookmark(); }); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.evaluate(() => document.querySelector('.bm-row')?.click()); await scan('a bookmark');
    await p.click('#b-form'); await scan('Make form'); await p.click('#fb-cancel'); await p.click('#b-pages'); await scan('Pages'); await p.click('#b-pages');
    for (const d of ['#b-settings', '#b-help']) { await p.click(d); await scan(d); await p.keyboard.press('Escape'); }
    check(n > 40 && !errs.length, `${theme}: it looked at real buttons, no page errors`, n + ' ' + errs.join('; '));
    await p.context().close();
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

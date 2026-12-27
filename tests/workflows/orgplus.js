// Pages: the + in the gap between two pages (and before the first, after the last) adds a blank page or pages
// from other PDFs right there, without dragging them into place.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(400);
  await p.click('#b-pages'); await p.waitForTimeout(800);
  const plus = await p.$$eval('#org-grid .org-ins', (bs) => bs.map((x) => x.dataset.ins).join(','));
  check(plus === '0,1,2,3,4,5', 'a + before each page and after the last', plus);
  // the number is in the middle under its page, whatever the page size, and the buttons never widen the tile
  const under = await p.evaluate(() => { const was = ORG.size, out = [220, 140, 180].map((z) => { ORG.size = z; renderOrg(); const c = document.querySelector('.org-card'), r = (q) => c.querySelector(q).getBoundingClientRect(), n = r('.org-n'), v = r('.org-pv'); return [Math.abs(n.left + n.width / 2 - v.left - v.width / 2) < 1, r('.org-foot').width <= v.width, [...c.querySelector('.org-foot').children].map((e) => e.dataset.a || '#').join(' ') === 'rl rr # dup del'].join(); }); ORG.size = was; renderOrg(); return out.join(' | '); });
  check(!under.includes('false'), 'turn, turn, number in the middle, duplicate, remove: at every page size', under);
  const order = () => p.evaluate(() => [...document.querySelectorAll('#org-grid .org-card')].map((c) => (c.querySelector('.org-tag')?.textContent || 'p')).join(' '));
  // between pages 2 and 3: a blank page
  await p.hover('#org-grid .org-card >> nth=2'); await p.click('#org-grid [data-ins="2"]'); await p.waitForTimeout(200);
  check(await p.isVisible('#org-ins-menu.open'), 'clicking it opens the little menu');
  const line = await p.evaluate(() => { const b = document.querySelector('.org-ins.open'), m = document.querySelector('#org-ins-menu').getBoundingClientRect(), r = b.getBoundingClientRect(), v = b.closest('.org-card').querySelector('.org-pv').getBoundingClientRect(), [t, z] = ['::before', '::after'].map((k) => getComputedStyle(b, k)), h = (parseFloat(t.height) * 2 + 34) * 1.12; return { on: t.opacity + z.opacity, tall: Math.abs(h - v.height) < 2, clear: m.left > r.right || m.right < r.left, bar: m.top >= document.querySelector('#org-scroll').getBoundingClientRect().top }; });
  await p.waitForTimeout(200); check(await p.evaluate(() => getComputedStyle(document.querySelector('.org-ins.open'), '::before').opacity === '1' && getComputedStyle(document.querySelector('.org-ins:not(.open)'), '::before').opacity === '0') && line.tall && line.clear && line.bar, 'a line down that gap, as tall as the page, with the menu beside it', JSON.stringify(line));
  await p.screenshot({ path: process.env.QP_SHOT || '/dev/null' }).catch(() => {});
  await p.click('#org-ins-menu [data-k="blank"]'); await p.waitForTimeout(300);
  check(await order() === 'p p Blank p p p', 'Blank page lands between pages 2 and 3', await order());
  // after the last page
  await p.click('#org-grid [data-ins="6"]'); await p.click('#org-ins-menu [data-k="blank"]'); await p.waitForTimeout(300);
  check(await order() === 'p p Blank p p p Blank', 'the last + adds after the last page', await order());
  // pages from a PDF, before page 1 (no file picker in the test: the input path)
  await p.evaluate(() => { delete window.showOpenFilePicker; });
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), (async () => { await p.click('#org-grid [data-ins="0"]'); await p.click('#org-ins-menu [data-k="pdf"]'); })()]);
  await fc.setFiles(SP + 'v1.pdf'); await p.waitForTimeout(1500);
  const o = await order();
  check(/^\+ v1( \+ v1)* p p Blank/.test(o), 'A PDF from this computer lands before page 1', o);
  // Esc closes the menu, not the Pages view
  await p.click('#org-grid [data-ins="1"]'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  check(!(await p.isVisible('#org-ins-menu.open')) && (await p.evaluate(() => QuickPDF.S && document.body.classList.contains('org-mode') || !!document.querySelector('#org-grid .org-card'))), 'Esc closes the menu and stays in Pages');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

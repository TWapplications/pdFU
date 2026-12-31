// OCR of light words on dark panels and words on shaded rows: the clean-up that takes out lines and solid bars must not take
// the panel with its words. fixtures/ocr_shade.pdf: a picture of a page with one made-up sentence on each kind of ground.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1300, height: 900 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', __dirname + '/fixtures/ocr_shade.pdf'); await p.waitForFunction(() => S.pages[0]?.base);
  const t = await p.evaluate(async () => { await ocrWorker(); return (await ocrPage(0)).lines.map((l) => l.words.map((w) => w.t).join(' ')).join('\n'); });
  for (const [what, words] of [['a big heading on black', 'Harbour schedule for morning 482'], ['a dark table row', 'Quantity ordered shipped weight 7315'], ['a light grey row', 'Delivery terms include freight 6204'], ['a grey row', 'Payment within thirty days 8851'],
    ['white on blue', 'Approved vendor numbers below 3390'], ['a dark panel', 'Evening ferry leaves from pier 9126'], ['a white label inside it', 'White label with dark words 5578'], ['grey words on dark', 'Grey words on dark 4417'],
    ['yellow marker', 'Yellow marker behind words 2093'], ['plain paper', 'Plain sentence on white paper 1746'], ['beside a black bar', 'after the black bar 9604']]) check(t.includes(words), what, t.includes(words) ? '' : t.replace(/\n/g, ' / '));
  check(!errs.length, 'no errors on the page', errs.join('; ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL OK'); process.exit(fails.length ? 1 : 0);
})();

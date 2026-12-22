// OCR in tables: the sides of short cells are not read as [ | or 1 ("148.00" must not come out as "1148.00"), letters
// that nearly fill their cell are not painted out with them, and real [ ] and | in the text stay.
// The fixture's pages: separate boxed rows, thick borders, big text and small text filling the cells, a tilted scan,
// a page with real brackets and bars, and one with weights: lb looks like Ib to the reader.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'ocr_tables.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 7 && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(800);
  await p.click('#b-ocr'); await p.waitForTimeout(500); await p.check('#dlg-ocr input[value="all"]'); await p.click('#ocr-ok');
  await p.waitForFunction(() => !document.querySelector('#dlg-ocr').open, null, { timeout: 240000 }); await p.waitForTimeout(1200);
  const pages = await p.evaluate(async () => Promise.all(QuickPDF.S.pages.map(async (g) => (await g.proxy.getTextContent()).items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join(''))));
  const NUMS = ['94', '113', '0481', '817', '2.375', '4140', '12.5', '148.00', '1144', '711', 'INV-1187', '959.00'], WORDS = ['Yield', 'Tensile', 'Heat', 'Grade', 'Hours', 'Hill', 'Total', 'Weight', 'Length'];
  ['separate rows', 'thick borders', 'big text in tight cells', 'text filling its cells', 'tilted scan'].forEach((name, i) => {
    const w = pages[i].split(/\s+/).filter(Boolean), noN = NUMS.filter((n) => !w.includes(n)), noW = WORDS.filter((n) => !w.includes(n)), marks = w.filter((t) => /[[\]{}]|\|\w{2}/.test(t));
    const grown = NUMS.filter((n) => w.some((t) => t.length > n.length && t.endsWith(n)));       // 1148.00, |817, [94
    check(!grown.length, name + ': no border read as part of a number', grown.join(' '));
    check(noN.length <= 1, name + ': the numbers are right (the reader itself may slip on one)', noN.join(' '));
    check(!noW.length, name + ': the words are whole', noW.join(' '));
    check(!marks.length, name + ': no brackets or bars from the borders', marks.join(' '));
  });
  const real = pages[5];
  check(/\[4\]/.test(real) && /\[see drawing A-12\]/.test(real) && /\[0, 10\]/.test(real), 'real brackets in the text stay');
  check(/LOT \| HEAT \| GRADE/.test(real), 'real | between words stay');
  const lb = pages[6];
  check(/40 lb and motor 12\.5 lbs/.test(lb) && /1,250 lb/.test(lb) && /90 lb\/ft/.test(lb) && /35 ft-lb/.test(lb) && /18 in-lb/.test(lb), 'weights and torques read lb, not Ib', lb.split('\n').slice(0, 3).join(' / '));
  check(/Section 1b and note 1b/.test(lb) && /Ibsen/.test(lb), '"Section 1b" and "Ibsen" are left alone');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

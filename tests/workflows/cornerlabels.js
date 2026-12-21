// "Find the fields for me" on boxes with a tiny label in their corner (the signature strip of a bill of lading:
// SHIPPER SIGNATURE, PICKUP DRIVER, UNIT, PRINT NAME PER, DATE, TIME): a field beside each label, the box's full
// height (a big section number printed in a box is not part of its label); a label under another label is not
// taken for a filled-in value.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 950 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'corner_labels.pdf'); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  const c = await p.evaluate(async () => (await QuickPDF.detectPageFields(QuickPDF.S.pages[0])).map((c) => ({ l: c.label, t: c.type, src: c.src, v: c.value, x: c.x, w: c.w, h: c.h })));
  const names = c.map((f) => f.l).sort();
  const want = ['Date', 'Date', 'Delivery driver', 'Consignee signature', 'Pickup driver', 'Print name per', 'Print name per', 'Shipper signature', 'Time', 'Time', 'Unit', 'Unit'].sort();
  check(JSON.stringify(names) === JSON.stringify(want), 'a field for each of the 12 boxes', names.join(', '));
  check(c.filter((f) => /signature/i.test(f.l)).every((f) => f.t === 'signature') && c.filter((f) => f.l === 'Date').every((f) => f.t === 'date'), 'signature and date boxes get those kinds');
  check(c.every((f) => f.h >= 12), 'beside the label, the box\'s full height (not a sliver under it)', c.map((f) => f.h.toFixed(0)).join(' '));
  check(!c.some((f) => f.src === 4), 'a label under a label is not a filled-in value', c.filter((f) => f.src === 4).map((f) => f.l + '=' + f.v).join(', '));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

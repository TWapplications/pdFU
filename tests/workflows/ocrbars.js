// OCR next to a Redact box: the reader used to take a black bar for a picture and drop the text on the same row
// (a code in the next table cell). Bars and table lines are painted out of the picture the reader sees, so it reads it.
const { chromium } = require('playwright'); const fs = require('fs'); const os = require('os');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'redact_row.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(800);
  const bytes = await p.evaluate(async () => { QuickPDF.S.items.push({ id: 'rx1', kind: 'redact', page: 0, x: 108, y: 266, w: 300, h: 12, color: '#000' }); return [...await QuickPDF.buildPdf({ redacted: true })]; });
  const tmp = os.tmpdir() + '/qp_redact_row_out.pdf'; fs.writeFileSync(tmp, Buffer.from(bytes));
  await p.evaluate(async () => { while (QuickPDF.S.list.length) await QuickPDF.closeListFile(0); });
  await p.setInputFiles('#file-input', tmp); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(800);
  const before = await p.evaluate(async () => (await QuickPDF.S.pages[0].proxy.getTextContent()).items.length);
  check(before === 0, 'the redacted page is a picture: no text left in it');
  await p.click('#b-ocr'); await p.waitForTimeout(500); await p.check('#dlg-ocr input[value="all"]').catch(() => {}); await p.click('#ocr-ok');
  await p.waitForFunction(() => !document.querySelector('#dlg-ocr').open, null, { timeout: 240000 }); await p.waitForTimeout(1200);
  const txt = await p.evaluate(async () => (await QuickPDF.S.pages[0].proxy.getTextContent()).items.map((i) => i.str).join(' '));
  check(/LWD/.test(txt) && /51670N/.test(txt), 'OCR reads the codes in the cells beside the black bar', txt.replace(/\s+/g, ' '));
  check(!/PIPE|SMLS|LENGTH/.test(txt), 'and nothing from under the bar comes back');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); fs.unlinkSync(tmp);
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

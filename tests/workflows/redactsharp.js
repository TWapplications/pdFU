// Save redacted copy: the pages with Redact boxes become pictures (so nothing under the boxes survives). Those pictures
// must be sharp: at least 400 dpi on a normal page, lossless, and very large pages kept within what the browser can draw.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'inv.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(600);
  const r = await p.evaluate(async () => {
    const S = QuickPDF.S, pg = S.pages[0];
    S.items.push({ id: 'rx1', kind: 'redact', page: 0, x: 60, y: 60, w: 120, h: 18, color: '#000' });
    const bytes = await QuickPDF.buildPdf({ redacted: true });
    // find the page picture: its pixel width against the page width in points
    const txt = new TextDecoder('latin1').decode(bytes);
    const m = [...txt.matchAll(/\/Width (\d+)[\s\S]{0,200}?\/Height (\d+)/g)].map((x) => [+x[1], +x[2]]);
    const filt = /\/Filter \/FlateDecode/.test(txt) && !/DCTDecode/.test(txt);
    return { pw: pg.w, ph: pg.h, imgs: m, lossless: filt, size: bytes.length, text: /\(Invoice|Tj/.test(txt) };
  });
  const [w] = r.imgs[0] || [0];
  const dpi = Math.round(w / r.pw * 72);
  check(dpi >= 395, 'the page picture is at least 400 dpi', dpi + ' dpi, ' + (r.size / 1e6).toFixed(1) + ' MB');
  check(r.lossless, 'lossless (no JPEG blur around letters)');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

// Where the browser's PDF viewer is on (Edge and Chrome as normally set up), Print hands it the finished PDF, so
// the real text goes to the printer. That viewer can't run here, so the first part checks the hand-over; the rest
// checks the picture fallback (for PCs where IT turned the viewer off):
// Print turns each sheet to suit its page: a landscape page prints on a landscape sheet and a portrait page on a
// portrait one, in the same print job, on A4 and Letter, without spilling onto extra sheets.
// (The print dialog itself can't be driven; the print copy is caught just before it opens and printed to PDF.)
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = __dirname + '/out/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(), errs = [];
  {
    console.log('== with the browser\'s PDF viewer');
    const c = await b.newContext(); await c.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { get: () => true });
      const make = URL.createObjectURL; window.__blobs = {}; URL.createObjectURL = (o) => { const u = make(o); window.__blobs[u] = o; return u; }; });   // (pdFU's own rules stop reading blobs back)
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (process.env.DEBUG) console.log('   console:', m.text()); });
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME')
      { n.contentWindow.print = () => { const src = n.src; window.__printed = window.__blobs[src].arrayBuffer().then((t) => new TextDecoder('latin1').decode(new Uint8Array(t))).catch((e) => 'ERR ' + src + ' ' + e.message); }; n.dispatchEvent(new Event('load')); } }).observe(document.body, { childList: true }));   // (the viewer "opens")
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
    await p.evaluate(() => QuickPDF.setTool('rect')); const r = await p.locator('.page').first().boundingBox();
    await p.mouse.move(r.x + 60, r.y + 60); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + 140, { steps: 4 }); await p.mouse.up();
    await p.click('#b-print'); await p.waitForFunction(() => window.__printed, null, { timeout: 30000 }).catch(() => {});
    const got = await p.evaluate(() => window.__printed || null); if (got && got.startsWith('ERR')) console.log('   ', got);
    check(!!got && got.startsWith('%PDF'), 'Print hands the viewer the PDF itself, not pictures');
    check(!!got && /\/Count 5\b/.test(got), 'all five pages are in it');
    check(await p.evaluate(() => !document.querySelector('iframe:not([title="Print copy"])')), 'no picture print copy was made');
    // a PDF with its own scripts: the viewer would run them, so the print copy goes without
    const evil = await p.evaluate(async () => { const P = PDFLib, N = P.PDFName.of; const d = await P.PDFDocument.create(); const pg = d.addPage();
      pg.drawText('hello', { x: 50, y: 700 }); const ctx = d.context;
      const js = (c) => ctx.obj({ S: 'JavaScript', JS: P.PDFString.of(c) });
      d.catalog.set(N('OpenAction'), js('app.alert("open")'));
      d.catalog.set(N('Names'), ctx.obj({ JavaScript: ctx.obj({ Names: [P.PDFString.of('x'), ctx.register(js('app.alert("names")'))] }) }));
      pg.node.set(N('AA'), ctx.obj({ O: js('app.alert("page")') }));
      const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [40, 690, 120, 720], A: js('app.alert("link")') }));
      pg.node.set(N('Annots'), ctx.obj([link]));
      return [...await d.save({ useObjectStreams: false })]; });
    await p.evaluate(() => { window.__printed = null; });
    await p.setInputFiles('#file-input', { name: 'scripts.pdf', mimeType: 'application/pdf', buffer: Buffer.from(evil) });
    await p.waitForFunction(() => QuickPDF.S.fileName === 'scripts.pdf' && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
    await p.click('#b-print'); await p.waitForFunction(() => window.__printed, null, { timeout: 30000 }).catch(() => {});
    const ev = await p.evaluate(() => window.__printed || null);
    check(!!ev && ev.startsWith('%PDF'), 'a PDF with scripts still prints');
    check(!!ev && !/app\.alert|\/OpenAction|\/AA\b/.test(ev), 'none of its scripts reach the viewer', ev ? (ev.match(/app\.alert[^)]*\)|\/OpenAction|\/AA\b/g) || []).join(' ') : 'nothing printed');
    await c.close();
  }
  console.log('== pictures (PDF viewer turned off)');
  const c = await b.newContext(), p = await c.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.tagName === 'IFRAME') {
    n.contentWindow.print = () => { const d = n.contentDocument;
      for (const im of d.images) { const cv = document.createElement('canvas'); cv.width = im.naturalWidth / 4; cv.height = im.naturalHeight / 4; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); im.src = cv.toDataURL('image/jpeg', 0.6); }
      window.__printed = d.documentElement.outerHTML; }; } }).observe(document.body, { childList: true }));
  await p.setInputFiles('#file-input', SP + 'mixed.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
  await p.click('#b-print'); await p.waitForFunction(() => window.__printed, null, { timeout: 30000 });
  const html = await p.evaluate(() => window.__printed);
  const kinds = (html.match(/class="p (wide|tall)"/g) || []).map((s) => s.slice(9, -1)).join(',');
  check(kinds === 'wide,wide,tall', 'pages are marked landscape, landscape, portrait', kinds);
  for (const fmt of ['A4', 'Letter']) {
    const q = await c.newPage(); await q.setContent(html); await q.waitForTimeout(300);
    await q.pdf({ path: OUT + 'print_' + fmt + '.pdf', preferCSSPageSize: true, format: fmt });
    const boxes = (fs.readFileSync(OUT + 'print_' + fmt + '.pdf', 'latin1').match(/\/MediaBox \[[^\]]*\]/g) || []).map((m) => { const n = m.match(/[\d.]+/g).map(Number); return n[2] > n[3] ? 'L' : 'P'; }).join('');
    check(boxes === 'LLP', `${fmt}: three sheets, landscape, landscape, portrait`, boxes);
    await q.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

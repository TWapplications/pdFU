// Several files opened from Windows at once can make the browser stop reading pdFU's page part way. Cut in the
// libraries, in the app or near the very top, pdFU still starts and every file handed over opens as a tab.
const fs = require('fs'), path = require('path');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const whole = await (await fetch(URL)).text(), rest = whole.lastIndexOf('<!--page-rest-->');
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf')).toString('base64');
  const { b, p } = await require('./profile')({ viewport: { width: 1400, height: 850 }, serviceWorkers: 'block' });
  const errs = []; p.on('pageerror', (e) => { if (!/\(reading 'waiting'\)/.test(e.message)) errs.push(e.message); });   // (the update helper is switched off here)
  p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
  let cut = 0, gone = 0;
  await p.route(URL, (r) => {
    if (r.request().isNavigationRequest() && cut) return r.fulfill({ contentType: 'text/html', body: whole.slice(0, cut) });
    if (gone > 0) { gone--; return r.abort(); }           // the next file cuts the second try short too
    return r.continue();
  });
  await p.addInitScript((b64) => {                        // the browser's launch queue: three files, as soon as anyone listens
    const kept = (async () => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), dir = await navigator.storage.getDirectory(), hs = [];
      for (const n of ['A', 'B', 'C']) { const h = await dir.getFileHandle(n + '.pdf', { create: true }); const w = await h.createWritable(); await w.write(bytes); await w.close(); hs.push(h); }
      return hs;
    })();
    let to = null, sent = false;
    Object.defineProperty(window, 'launchQueue', { value: { setConsumer(f) { to = f; if (!sent) { sent = true; kept.then((hs) => hs.forEach((h) => to({ files: [h] }))); } } } });
  }, pdf);
  const at = whole.indexOf('window.QuickPDF = {');
  for (const [what, n] of [['whole page', 0], ['cut in the libraries', rest + 700000], ['cut before the libraries', rest], ['cut inside the app', at - 90000], ['cut near the top', whole.indexOf('</head>') - 2000]]) {
    cut = n; gone = n ? 2 : 0;
    await p.goto(URL);
    await p.waitForFunction(() => document.querySelectorAll('.tab').length === 3 && !!window.QuickPDF?.S.pdf, null, { timeout: 12000 }).catch(() => {});
    const r = await p.evaluate(() => ({ tabs: [...document.querySelectorAll('.tab')].map((t) => t.title).join(' '), pages: window.QuickPDF?.S.pdf?.numPages, parts: document.querySelectorAll('script[data-res]').length, busy: document.querySelector('#busy')?.classList.contains('on') }));
    check(/A.*B.*C/.test(r.tabs) && r.pages === 5 && r.parts > 150 && !r.busy, `${what}: starts, three files in tabs`, JSON.stringify(r));
  }
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

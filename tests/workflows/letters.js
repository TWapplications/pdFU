// Letters the PDF's own fonts don't have (Ł Ω ≤ ✓ 日 and right-to-left text) used to be saved as "?" (or left out of
// stamps and watermarks). Saved now as real text where the built-in Liberation Sans has them, else as the screen draws
// them. Text boxes (three fonts, mixed styles), bubbles, stamps, header and watermark; ordinary text is unchanged.
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1100, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(500);
  // save the items, then read the file back with pdf.js: its words, how many pictures it draws, and how far it is from
  // the same page drawn from the screen's own markup (share of dark dots in one with no dark dot near it in the other)
  const run = (items, extra = {}) => p.evaluate(async ([items, extra]) => {
    const S = QuickPDF.S; S.items = items; S.hf = extra.hf || null; S.wm = extra.wm || null; QuickPDF.changed();
    await new Promise((r) => setTimeout(r, 300));
    const bytes = await QuickPDF.buildPdf(), doc = await S.pdfjs.getDocument(QuickPDF.docParams(bytes.slice())).promise, pg = await doc.getPage(1);
    const ol = await pg.getOperatorList(), pics = ol.fnArray.filter((f) => f === S.pdfjs.OPS.paintImageXObject).length;
    const text = (await pg.getTextContent()).items.map((i) => i.str).join('');
    const k = 2, vp = pg.getViewport({ scale: k }), mk = () => { const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };
    const [c1, g1] = mk(); await pg.render({ canvasContext: g1, viewport: vp }).promise;
    const [c2, g2] = mk(); await S.pages[0].proxy.render({ canvasContext: g2, viewport: vp }).promise;
    const svgEl = [...document.querySelectorAll('.page svg')].filter((e) => e.querySelector('text')).sort((x, y) => y.innerHTML.length - x.innerHTML.length)[0];
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${c2.width}" height="${c2.height}" viewBox="0 0 ${S.pages[0].w} ${S.pages[0].h}">${new XMLSerializer().serializeToString(svgEl).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</svg>`);
    let off = -1; try { await im.decode(); g2.drawImage(im, 0, 0);
      const W = c1.width, H = c1.height, dk = (g) => { const d = g.getImageData(0, 0, W, H).data, o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 520 ? 1 : 0; return o; };
      const A = dk(g1), B = dk(g2), R = 5; const miss = (X, Y) => { let n = 0, m = 0; for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) if (X[y * W + x]) { n++; let hit = 0; for (let v = -R; v <= R && !hit; v++) for (let u = -R; u <= R; u++) if (Y[(y + v) * W + x + u]) { hit = 1; break; } if (!hit) m++; } return n ? m / n : 0; };
      off = Math.max(miss(A, B), miss(B, A)); } catch (e) { off = -1; }
    return { text, pics, off, png: c1.toDataURL(), scr: c2.toDataURL(), size: bytes.length, bytes: extra.keep ? [...bytes] : null };
  }, [items, extra]);
  const T = (y, text, more = {}) => ({ id: 't' + y, kind: 'text', page: 0, x: 60, y, text, size: 18, color: '#c62828', ...more });
  const std = (n, css, bold = false, italic = false) => ({ fam: 'std:' + n, name: n, std: n, bold, italic, css, exact: true });
  const TIMES = "'Times New Roman', Times, 'Liberation Serif', serif", HELV = 'Helvetica, Arial, sans-serif';
  const out = (r, n) => { if (process.env.QP_SHOTS) for (const [k, u] of [['saved', r.png], ['screen', r.scr]]) fs.writeFileSync(`${process.env.QP_SHOTS}/letters_${n}_${k}.png`, Buffer.from(u.split(',')[1], 'base64')); };
  const near = (r) => r.off >= 0 && r.off < 0.03, pct = (r) => `${(r.off * 100).toFixed(1)}% off`;

  let r = await run([T(300, 'Plain text, 5% €')]); const plain = r;
  check(r.text.includes('Plain text, 5% €') && !r.pics, 'ordinary text is still plain text, no pictures', String(r.size)); check(near(r), 'and looks like the screen', pct(r));
  r = await run([T(300, 'Łódź Ω ≤ 5 Жук'), T(340, 'ŁΩ bold', { font: std('Helvetica', HELV, true) }), T(380, 'Mix Łuk end', { runs: [{ t: 'Mix ', b: false, i: false }, { t: 'Łuk', b: true, i: true }, { t: ' end', b: false, i: false }] })]); out(r, 'sans');
  check(['Łódź Ω ≤ 5 Жук', 'ŁΩ bold', 'Mix Łuk end'].every((t) => r.text.includes(t)), 'Polish, Greek, Cyrillic and ≤ are saved as real text', r.text.slice(-60)); check(!r.pics, 'without pictures'); check(near(r), 'and look like the screen', pct(r));
  r = await run([T(300, 'OK ✓ done ☐ 日本 語 end 😀'), T(350, 'שלום 123 abc'), T(400, 'Tab\there\u00a0now')]); out(r, 'pics');
  check(!r.text.includes('?') && r.pics >= 4 && /OK/.test(r.text) && /done/.test(r.text), 'ticks, Asian, Hebrew and emoji are drawn, not "?"', `${r.pics} pictures`); check(/Tab here now/.test(r.text), 'a pasted tab is a space'); check(near(r), 'and look like the screen', pct(r));
  r = await run([T(300, 'Łukasz ≤ 5', { font: std('Times', TIMES) }), T(350, 'Żółw', { font: std('Times', TIMES, true, true) })]); out(r, 'serif');
  check(r.text.replace(/\s/g, '').includes('Łukasz≤5') && r.text.includes('Żółw'), 'Times: still found and copied as text', r.text.slice(-24)); check(near(r), 'and look like the screen', pct(r));
  r = await run([{ id: 'b', kind: 'bubble', page: 0, x: 60, y: 300, w: 240, h: 80, tx: 40, ty: 420, text: 'Łódź ≤ ✓ ok', size: 16, color: '#1e88e5', width: 2 }]); out(r, 'bubble');
  check(/Łódź ≤/.test(r.text) && r.pics === 1 && !r.text.includes('?'), 'speech bubble'); check(near(r), 'looks like the screen', pct(r));
  r = await run([T(300, 'x')], { hf: { hl: '', hc: 'Łódź ≤ ✓', hr: '', fl: '', fc: 'Page {page}', fr: '', apply: 'all', range: '', start: 1, dateMode: 'fixed', date: '2026-12-22', dateFmt: 'MMM D, YYYY', pics: {}, font: 'sans', bold: true, size: 14, color: '#000000', margin: 36 },
    wm: { kind: 'text', text: 'ŁÓDŹ ✓', img: null, ar: 1, color: '#808080', font: 'sans', opacity: 1, angle: 'diag', size: 60, pos: 'c', apply: 'all', range: '' } }); out(r, 'hfwm');
  check(/Łódź ≤/.test(r.text) && r.pics === 2 && !r.text.includes('?'), 'header and watermark', `${r.pics} pictures`);
  // a stamp through the app's own menu data
  const stamp = await p.evaluate(() => { const it = { id: 'st', kind: 'stamp', page: 0, x: 80, y: 300, w: 260, h: 60, color: '#d32f2f', text: 'PRZYJĘTO ✓', label: 'PRZYJĘTO ✓' }; const L = QuickPDF.stampLayout(it); it.w = it.h * L.wu / L.hu; return it; });
  r = await run([stamp]); out(r, 'stamp');
  check(r.pics === 1, 'stamp: the whole line is there, nothing left out'); check(near(r), 'looks like the screen', pct(r));
  // saved, opened again and saved again: still editable, and the letters are not there twice
  r = await run([T(300, 'Łódź ✓')], { keep: true });
  await p.evaluate(async () => { while (QuickPDF.S.list.length) await QuickPDF.closeListFile(0); });
  await p.setInputFiles('#file-input', { name: 'again.pdf', mimeType: 'application/pdf', buffer: Buffer.from(r.bytes) }); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0]?.base); await p.waitForTimeout(600);
  const again = await p.evaluate(async () => { const S = QuickPDF.S, t = S.items.map((i) => i.text), d = await S.pdfjs.getDocument(QuickPDF.docParams(await QuickPDF.buildPdf())).promise, pg = await d.getPage(1); return { t, n: (await pg.getTextContent()).items.map((i) => i.str).join('').split('Łódź').length - 1, pics: (await pg.getOperatorList()).fnArray.filter((f) => f === S.pdfjs.OPS.paintImageXObject).length }; });
  check(again.t[0] === 'Łódź ✓' && again.n === 1 && again.pics === 1, 'opened and saved again: still editable, once in the file', JSON.stringify(again));
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

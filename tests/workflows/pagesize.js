// Page size and Crop (Pages → Size ▾) and the size of a new blank PDF. Pages of every sort (turned, cropped before, big user
// units, patterns, form fields, pictures of the old page compared with the new one pixel by pixel), markups that move and
// scale along, trimming the empty edges, undo, what another program reads in the saved file, and the dialogs themselves.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1366, height: 768 }, locale: 'en-US', acceptDownloads: true, ...o }); await c.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); return p; };
  const dims = (p) => p.evaluate(() => QuickPDF.S.pages.map((g) => `${Math.round(g.w)}x${Math.round(g.h)}`).join(' '));
  const done = async (p) => { await p.click('#org-done'); await p.waitForFunction(() => !QuickPDF.ORG.on); await p.waitForTimeout(400); };
  const save = async (p, name) => { const dl = p.waitForEvent('download', { timeout: 60000 }); await p.keyboard.press('Control+Shift+s'); const f = OUT + name; await (await dl).saveAs(f); return f; };
  const boxes = (f) => JSON.parse(execFileSync('python3', ['-c', 'import sys,json,pypdf;r=pypdf.PdfReader(sys.argv[1]);print(json.dumps([[[round(float(v),1) for v in p.mediabox],[round(float(v),1) for v in p.cropbox],"/CropBox" in p,p.extract_text()] for p in r.pages]))', f]).toString());

  console.log('== every sort of page: the new page against a picture of the old one');
  { const p = await open();
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5);
    const bytes = await p.evaluate(async () => {
      const P = PDFLib, N = (n) => P.PDFName.of(n), d = await P.PDFDocument.create(), font = await d.embedFont('Helvetica'), form = d.getForm();
      [0, 90, 180, 270].forEach((rot, k) => {
        const g = d.addPage([500, 700]), ctx = d.context;
        g.drawRectangle({ x: 60, y: 80, width: 150, height: 90, color: P.rgb(0.9, 0.2, 0.1) }); g.drawCircle({ x: 380, y: 560, size: 55, color: P.rgb(0.1, 0.4, 0.8) });
        g.drawText('Top of the page ' + rot, { x: 70, y: 620, size: 24, font }); g.drawText('HIDDEN', { x: 6, y: 690, size: 9, font });
        const tile = ctx.register(ctx.stream('0 0.6 0.2 rg 0 0 9 9 re f', { Type: 'Pattern', PatternType: 1, PaintType: 1, TilingType: 1, BBox: [0, 0, 24, 24], XStep: 24, YStep: 24, Resources: {}, Matrix: [1, 0, 0, 1, 5, 7] }));
        const sh = ctx.register(ctx.obj({ Type: 'Pattern', PatternType: 2, Shading: { ShadingType: 2, ColorSpace: 'DeviceRGB', Coords: [250, 0, 450, 0], Extend: [true, true], Function: { FunctionType: 2, Domain: [0, 1], C0: [1, 0.8, 0], C1: [0.4, 0, 0.6], N: 1 } } }));
        g.node.Resources().set(N('Pattern'), ctx.obj({ T: tile, S: sh }));
        g.node.addContentStream(ctx.register(ctx.stream('q /Pattern cs /T scn 60 250 160 160 re f /S scn 250 250 200 160 re f Q')));
        const t = form.createTextField('name' + k); t.setText('Field ' + k); t.addToPage(g, { x: 250, y: 110, width: 160, height: 26, font, borderWidth: 2 }); t.setFontSize(14);
        if (rot) g.setRotation(P.degrees(rot));
        if (k % 2) { g.setMediaBox(-20, -10, 540, 730); g.setCropBox(30, 40, 440, 640); }
        if (k === 2) g.node.set(N('UserUnit'), P.PDFNumber.of(1.5));
      });
      return Array.from(await d.save());
    });
    fs.writeFileSync(OUT + 'sizes_in.pdf', Buffer.from(bytes)); await p.close();
    const run = async (name, steps) => {
      const p = await open(); await p.setInputFiles('#file-input', OUT + 'sizes_in.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 4 && QuickPDF.S.fields.size); await p.waitForTimeout(500);
      const r = await p.evaluate(async (steps) => {
        const Q = QuickPDF, K = 1.5, pic = async (g) => { const vp = g.proxy.getViewport({ scale: K }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); await g.proxy.render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: 1 }).promise; return c; };
        const old = []; for (const g of Q.S.pages) old.push(await pic(g));
        let list = Q.S.pages.map((g, i) => ({ id: 900 + i, src: 'doc', i, w: g.w, h: g.h }));
        for (const [k, ...a] of steps) list = list.map((e) => (k === 'size' ? Q.sizedEntry(e, ...a) : k === 'crop' ? Q.croppedEntry(e, [...a[0]]) : { ...e, rot: ((e.rot || 0) + 1) % 4, w: e.h, h: e.w }));
        const want = list.map((e, i) => { const c = document.createElement('canvas'), f = e.fit, q = e.rot || 0; c.width = Math.round(e.w * K); c.height = Math.round(e.h * K); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          g.scale(K, K); for (const m of [[[1, 0, 0, 1, 0, 0], [0, 1, -1, 0, f.h, 0], [-1, 0, 0, -1, f.w, f.h], [0, -1, 1, 0, 0, f.w]][q]]) g.transform(...m); g.translate(f.x, f.y); g.scale(f.s, f.s); g.beginPath(); g.rect(f.v[0], f.v[1], f.v[2] - f.v[0], f.v[3] - f.v[1]); g.clip(); g.scale(1 / K, 1 / K); g.drawImage(old[i], 0, 0); return c; });
        await Q.rebuildPages(list, 0); const got = []; for (const g of Q.S.pages) got.push(await pic(g));
        const small = (c, i) => { const s = document.createElement('canvas'); s.width = Math.round(want[i].width / 5); s.height = Math.round(want[i].height / 5); const g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height); return g.getImageData(0, 0, s.width, s.height).data; };
        return list.map((e, i) => { if (Math.abs(want[i].width - got[i].width) > 1 || Math.abs(want[i].height - got[i].height) > 1) return `size ${want[i].width}x${want[i].height} ${got[i].width}x${got[i].height}`; const a = small(want[i], i), z = small(got[i], i); let bad = 0; for (let k = 0; k < a.length; k += 4) if (Math.max(Math.abs(a[k] - z[k]), Math.abs(a[k + 1] - z[k + 1]), Math.abs(a[k + 2] - z[k + 2])) > 90) bad++; return +(100 * bad / (a.length / 4)).toFixed(2); });
      }, steps);
      check(r.every((v) => v < 0.6), name + ': turned 0, 90, 180, 270', r.join(', ') + ' % differ'); await p.context().close();
    };
    await Promise.all([run('Letter, scaled', [['size', 612, 792, false]]), run('landscape Tabloid, scaled', [['size', 1224, 792, false]]), run('A3, own size in the middle', [['size', 841.89, 1190.55, true]]), run('smaller paper, own size', [['size', 400, 500, true]])]);
    await Promise.all([run('cropped', [['crop', [40, 60, 25, 90]]]), run('cropped, then on Letter', [['crop', [90, 60, 40, 150]], ['size', 612, 792, true]]), run('turned, resized, cropped, turned again', [['turn'], ['size', 612, 792, false], ['crop', [50, 20, 30, 70]], ['turn']]), run('sized twice, cropped twice', [['size', 300, 400, false], ['crop', [10, 20, 30, 5]], ['size', 792, 1224, false], ['crop', [100, 0, 0, 200]]])]);
  }

  console.log('== the Page size window, with markups');
  { const p = await open(); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(500);
    const start = await dims(p); await p.evaluate(() => QuickPDF.setTool('rect')); const g = await p.locator('.page').first().boundingBox(); await p.mouse.move(g.x + 100, g.y + 100); await p.mouse.down(); await p.mouse.move(g.x + 260, g.y + 200); await p.mouse.up(); await p.evaluate(() => QuickPDF.setTool('select'));
    const it0 = await p.evaluate(() => { const i = QuickPDF.S.items[0], g = QuickPDF.S.pages[0]; return [i.x / g.w, i.w / g.w, i.width / g.w]; });
    await p.click('#b-pages'); await p.waitForTimeout(500); await p.click('#org-fit'); check(await p.isVisible('#org-ins-menu [data-k=size]') && await p.isVisible('#org-ins-menu [data-k=crop]'), 'Size ▾ has Page size and Crop');
    await p.click('#org-ins-menu [data-k=size]'); check(/Letter|All 5/.test(await p.textContent('#ps-now')), 'it says what the pages are now', await p.textContent('#ps-now'));
    await p.selectOption('#ps-size', 'Tabloid'); await p.waitForTimeout(500); check(await p.evaluate(() => document.querySelectorAll('#ps-pv canvas').length === 2 && document.querySelectorAll('#ps-pv .pg-pv svg').length === 2), 'before and after, with the markups');
    if (process.env.QP_SHOT) await p.screenshot({ path: process.env.QP_SHOT + 'size.png' });
    await p.click('#ps-ok'); await p.waitForTimeout(500); await p.click('#org-undo'); check(await p.evaluate(() => !QuickPDF.ORG.list.some((e) => e.fit)), 'Undo in Pages takes it back'); await p.click('#org-redo');
    await done(p); check(await dims(p) === Array(5).fill('792x1224').join(' '), 'Done: all five are Tabloid', await dims(p));
    const it1 = await p.evaluate(() => { const i = QuickPDF.S.items[0], g = QuickPDF.S.pages[0]; return [i.x / g.w, i.w / g.w, i.width / g.w]; }); check(it0.every((v, k) => Math.abs(v - it1[k]) < 0.003), 'the box moved and grew with its page', it1.map((v) => v.toFixed(3)).join());
    let f = await save(p, 'size_tabloid.pdf'), q = boxes(f); check(q.every(([m]) => m.join() === '0,0,792,1224' || (m[2] - m[0] === 792 && m[3] - m[1] === 1224)), 'another program reads Tabloid too', JSON.stringify(q[0].slice(0, 2)));
    await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.list.length === 2 && QuickPDF.S.pages.length === 5); await p.waitForTimeout(700); check(await p.evaluate(() => QuickPDF.S.items.length === 1 && QuickPDF.S.items[0].kind === 'rect'), 'opened again: the box can still be changed');
    await p.click('#tablist .tab >> nth=0'); await p.waitForTimeout(1200); check(await dims(p) === Array(5).fill('792x1224').join(' '), 'back on the first tab: the pages as they were saved', await dims(p));
    await p.close(); }
  { const p = await open(); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(500); const start = await dims(p);
    await p.click('#b-pages'); await p.waitForTimeout(500); await p.click('#org-fit'); await p.click('#org-ins-menu [data-k=size]'); await p.selectOption('#ps-size', 'Tabloid'); await p.waitForTimeout(500); await p.click('#ps-ok'); await p.waitForTimeout(500); await done(p); await save(p, 'size_undo.pdf');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(900); check(await dims(p) === start, 'Ctrl+Z puts the pages back, after saving too', await dims(p));
    // only the selected ones, landscape, custom
    await p.click('#b-pages'); await p.waitForTimeout(400); const card = (n) => p.locator('#org-grid .org-card').nth(n).locator('.org-pv'); await card(1).click(); await card(3).click({ modifiers: ['Control'] });
    await p.click('#org-fit'); await p.click('#org-ins-menu [data-k=size]'); check(await p.isChecked('#ps-sel'), 'two selected: it starts with those'); await p.selectOption('#ps-size', 'Custom'); await p.fill('#ps-own input >> nth=0', '5'); await p.fill('#ps-own input >> nth=1', '7'); await p.click('#dlg-psize .seg label >> nth=2');
    await p.fill('#ps-own input >> nth=0', 'x'); check(await p.isDisabled('#ps-ok'), 'nonsense typed: the button waits'); await p.fill('#ps-own input >> nth=0', '5'); await p.click('#ps-ok'); await done(p);
    const [w0] = start.split(' '); check(await dims(p) === `${w0} 504x360 ${w0} 504x360 ${w0}`, 'pages 2 and 4 are 5 × 7, landscape', await dims(p)); await p.context().close(); }

  console.log('== Crop');
  { const p = await open(); await p.setInputFiles('#file-input', SP + 'forms_src.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(500);
    const [W, H] = (await dims(p)).split(' ')[0].split('x').map(Number), n = await p.evaluate(() => QuickPDF.S.pages.length);
    await p.click('#b-pages'); await p.waitForTimeout(400); await p.click('#org-fit'); await p.click('#org-ins-menu [data-k=crop]'); await p.waitForTimeout(500); check(await p.isDisabled('#cr-ok'), 'nothing to crop yet');
    const box = async () => p.locator('#cr-box').boundingBox(), drag = async (h, dx, dy) => { const r = await p.locator(`#cr-box [data-h=${h}]`).boundingBox(); await p.mouse.move(r.x + 6.5, r.y + 6.5); await p.mouse.down(); await p.mouse.move(r.x + 6.5 + dx, r.y + 6.5 + dy, { steps: 4 }); await p.mouse.up(); };
    const k = await p.evaluate(() => QuickPDF.CROP.k); await drag('nw', 72 * k, 36 * k); await drag('e', -36 * k, 0);
    let m = await p.evaluate(() => QuickPDF.CROP.m); check([72, 36, 36, 0].every((v, i) => Math.abs(v - m[i]) < 1.5), 'the corner and the side come in', m.map(Math.round).join());
    { const r = await box(); await p.mouse.move(r.x + 100, r.y + 200); await p.mouse.down(); await p.mouse.move(r.x + 100, r.y + 200 - 500, { steps: 4 }); await p.mouse.up(); m = await p.evaluate(() => QuickPDF.CROP.m); check(m[1] === 0 && Math.abs(m[3] - 36) < 1.5, 'dragging inside moves it, and it stays on the page', m.map(Math.round).join()); }
    if (process.env.QP_SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: process.env.QP_SHOT + 'crop.png' }); }
    await p.keyboard.press('Escape'); check(await p.evaluate(() => QuickPDF.ORG.on && !QuickPDF.CROP.on), 'Esc leaves the crop, not Pages');
    await p.click('#org-fit'); await p.click('#org-ins-menu [data-k=crop]'); await p.waitForTimeout(300); await p.click('#cr-trim'); await p.waitForFunction(() => !document.querySelector('#cr-trim').disabled && !document.querySelector('#cr-ok').disabled, null, { timeout: 20000 });
    m = await p.evaluate(() => QuickPDF.CROP.m); await p.click('#b-save'); check(await p.evaluate(() => QuickPDF.CROP.on), 'Save waits until you choose');
    const before = await p.evaluate(async () => (await QuickPDF.S.pages[0].proxy.getTextContent()).items.length); await p.click('#cr-ok'); await p.waitForTimeout(300); await done(p);
    const d = (await dims(p)).split(' '); check(d.length === n && Math.abs(+d[0].split('x')[0] - (W - m[0] - m[2])) < 1.5, 'Trim the white edges: smaller pages', `${W}x${H} → ${d[0]}`);
    const inside = await p.evaluate(async () => { const out = []; for (const g of QuickPDF.S.pages) { const [a, b, c, d] = g.proxy.view; for (const t of (await g.proxy.getTextContent()).items) if (t.str.trim()) { const [, , , , x, y] = t.transform; if (x < a || y < b || x + t.width > c + 0.5 || y > d) out.push(t.str); } } return out; }); check(!inside.length, 'and no words were cut off', inside.slice(0, 3).join('; '));
    const f = await save(p, 'cropped.pdf'), q = boxes(f); check(q[0][2] && Math.abs(q[0][1][2] - q[0][1][0] - (W - m[0] - m[2])) < 1 && q[0][0][2] - q[0][0][0] >= W - 1, 'in the file: a crop box, the rest still there', JSON.stringify(q[0].slice(0, 2)));
    await p.keyboard.press('Control+z'); await p.waitForTimeout(800); check((await dims(p)).startsWith(`${W}x${H}`), 'Ctrl+Z puts the edges back', await dims(p));
    // search: words that were cropped off aren't found
    await p.context().close(); const p2 = await open(); await p2.setInputFiles('#file-input', SP + 'five.pdf'); await p2.waitForFunction(() => QuickPDF.S.pages.length === 5); await p2.waitForTimeout(400);
    const hits = async () => { await p2.keyboard.press('Control+f'); await p2.fill('#find-input', 'page'); await p2.waitForTimeout(900); const r = await p2.evaluate(() => QuickPDF.FIND.hits.length); await p2.keyboard.press('Escape'); return r; };
    const a = await hits(); await p2.evaluate(async () => { const Q = QuickPDF, g = Q.S.pages[0], t = (await g.proxy.getTextContent()).items.find((i) => /page/i.test(i.str)), y = g.h - t.transform[5]; const top = y > g.h / 2; await Q.rebuildPages(Q.S.pages.map((g, i) => { const e = { id: i, src: 'doc', i, w: g.w, h: g.h }; return i ? e : Q.croppedEntry(e, top ? [0, 0, 0, g.h - y + 60] : [0, y + 60, 0, 0]); }), 0); });
    const z = await hits(); check(a > z && z > 0, 'Find skips words that were cropped off', `${a} → ${z}`); await p2.context().close(); }

  console.log('== New blank PDF');
  { const p = await open(); const blank = async () => { await p.click('#b-file'); await p.click('#b-blank'); await p.waitForSelector('#dlg-blank[open]'); }, made = async (k) => { await p.waitForFunction((k) => QuickPDF.S.list.length === k && QuickPDF.S.pages.length === 1, k); await p.waitForTimeout(400); return dims(p); };
    await blank(); check(await p.evaluate(() => document.querySelector('[name=bl-size]:checked').value) === 'Letter', 'North America: Letter first'); await p.keyboard.press('Enter'); check(await made(1) === '612x792', 'Enter makes it');
    await blank(); await p.click('#bl-sizes label >> nth=2'); await p.click('#bl-dir label >> nth=1'); if (process.env.QP_SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: process.env.QP_SHOT + 'blank.png' }); } await p.click('#bl-ok'); check(await made(2) === '1224x792', 'Tabloid, landscape', await dims(p));
    await blank(); check(await p.evaluate(() => document.querySelector('[name=bl-size]:checked').value === 'Tabloid' && document.querySelector('#bl-land').checked), 'the last pick is remembered');
    await p.click('#bl-sizes label >> nth=5'); await p.fill('#bl-own input >> nth=0', '4'); await p.fill('#bl-own input >> nth=1', '0.1'); check(await p.isDisabled('#bl-ok'), 'too small: the button waits'); await p.fill('#bl-own input >> nth=1', '6'); await p.click('#bl-ok'); check(await made(3) === '288x432', 'your own: 4 × 6 inches', await dims(p));
    await blank(); check(await p.inputValue('#bl-own input >> nth=1') === '6', 'that is remembered too'); await p.selectOption('#bl-own select', 'mm'); check(await p.inputValue('#bl-own input >> nth=0') === '102', 'in mm', await p.inputValue('#bl-own input >> nth=0')); await p.keyboard.press('Escape'); await p.context().close();
    const e = await open({ locale: 'de-DE' }); await e.click('#b-file'); await e.click('#b-blank'); await e.click('#bl-ok'); await e.waitForFunction(() => QuickPDF.S.pages.length === 1); check(await dims(e) === '595x842', 'elsewhere: A4', await dims(e)); await e.context().close(); }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? '\nFAILED: ' + fails.join('; ') : '\nALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

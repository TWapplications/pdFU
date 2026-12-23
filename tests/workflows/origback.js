// Edit the PDF's text -> save -> reopen -> "Put the original text back": the original words come back, in the page's own
// font, in new files; in files saved before pdFU kept them in the page, the words are written back in their place
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', C = process.env.QP_OUT || __dirname + '/out/', U = process.env.QP_URL || 'http://127.0.0.1:8125';
const text = (f) => execFileSync('pdftotext', ['-layout', f, '-']).toString();
let bad = 0; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : ' FAIL  ') + what + (ok || !d ? '' : '  → ' + d)); if (!ok) bad++; };
(async () => {
  fs.mkdirSync(C, { recursive: true });
  const b = await chromium.launch(), errs = [];
  const run = async (name, old, turn) => {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 1000 }, acceptDownloads: true });
    await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('dialog', (d) => d.accept());
    const open = async (f) => { await p.goto(U + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length && document.querySelector('.page canvas')); await p.waitForTimeout(700); await p.evaluate(() => QuickPDF.setZoom(1)); await p.waitForTimeout(500); };
    const at = async (x, y) => { const r = await p.locator('.page').first().boundingBox(); return [r.x + x, r.y + y]; };
    const save = async (n) => { const f = C + `origback_${name}_${n}.pdf`; const d = p.waitForEvent('download', { timeout: 40000 }); await p.click('#b-file'); await p.click('#b-saveas'); await (await d).saveAs(f); await p.waitForTimeout(300); return f; };
    const pic = async () => { await p.evaluate(() => { QuickPDF.S.selected.clear(); QuickPDF.setTool('select'); }); await p.mouse.move(5, 500); await p.waitForTimeout(900); const r = await p.locator('.page').first().boundingBox(); return (await p.screenshot({ clip: { x: r.x, y: r.y + 60, width: 590, height: old ? 120 : 200 } })).toString('base64'); };
    const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }; const a = await px(x), b = await px(y); let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 60) n++; return n; }, [x, y]);
    const edit = async (x, y, from, to) => { await p.keyboard.press('d'); await p.mouse.move(...(await at(x, y))); await p.waitForTimeout(200); await p.mouse.click(...(await at(x, y))); await p.waitForSelector('.editor'); await p.waitForTimeout(200); const ta = p.locator('.editor'), v = await ta.evaluate((e) => e.value ?? e.textContent); await ta.fill(v.replace(from, to)); await p.keyboard.press('Escape'); await p.waitForTimeout(200); };
    const menuBack = async (i) => { await p.evaluate(() => { QuickPDF.setTool('select'); QuickPDF.S.selected.clear(); }); const [x, y] = await p.evaluate((i) => { const t = QuickPDF.S.items[i]; return [t.x + 12, t.y + t.size * 0.6]; }, i); await p.mouse.click(...(await at(x, y))); await p.waitForTimeout(200); await p.click('.item-dots'); const l = await p.textContent('#ctx-menu [data-a=del]'); await p.click('#ctx-menu [data-a=del]'); await p.waitForTimeout(400); return l; };
    await open(SP + 'edittest.pdf'); const before = await pic(), words0 = text(SP + 'edittest.pdf');
    await edit(100, 96, '1,250.00', '1,375.50'); await edit(100, 225, 'Jordan Smith', 'Taylor Quinn');
    let f = await save('1'); const t1 = text(f);
    check(t1.includes('Taylor Quinn') && !t1.includes('Jordan Smith'), `${name}: the saved file has the new words only`);
    if (old) {                                      // as pdFU saved it before: no note of what was taken out, nor how it looked
      const out = await p.evaluate(async (s) => { const P = PDFLib, d = await P.PDFDocument.load(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), { updateMetadata: false }), i = d.getInfoDict(), k = P.PDFName.of('QuickPDF'), m = JSON.parse(i.lookup(k).decodeText()); delete m.cut; m.items.forEach((t) => delete t.look); i.set(k, P.PDFHexString.fromText(JSON.stringify(m))); return P.PDFDocument ? await d.saveAsBase64({ useObjectStreams: false }) : ''; }, fs.readFileSync(f).toString('base64'));
      fs.writeFileSync(f, Buffer.from(out, 'base64'));
    }
    if (turn) { await open(f); f = await save('1b'); }        // opened and saved once more in between
    await open(f); check(await p.evaluate(() => QuickPDF.S.items.length === 2), `${name}: both edits can still be changed after reopening`);
    const l = await menuBack(1); check(l.startsWith('Put the original text back'), `${name}: the menu offers the original`, l);
    const st = await p.evaluate(() => QuickPDF.S.items.map((i) => i.text));
    if (old) {
      check(st.length === 2 && st[1].includes('Jordan Smith'), `${name}: the original words are written back, not left blank`, JSON.stringify(st));
      // place and size of the first line's ink (not pixel by pixel: each machine has its own stand-in for Arial)
      const ink = (x) => p.evaluate(async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = 50; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, 50).data, o = [1e9, 1e9, -1, -1]; for (let k = 0; k < d.length; k += 4) if (d[k] < 140) { const X = (k / 4) % c.width, Y = Math.floor(k / 4 / c.width); o[0] = Math.min(o[0], X); o[1] = Math.min(o[1], Y); o[2] = Math.max(o[2], X); o[3] = Math.max(o[3], Y); } return o; }, x);
      await menuBack(0); const i0 = await ink(before), i1 = await ink(await pic()); check(i0[2] > 0 && i0.every((v, k) => Math.abs(v - i1[k]) <= (k === 2 ? 4 : 1.5)), `${name}: and stand where they did, at the same size`, i0 + ' / ' + i1);
      const g = text(await save('2')); check(g.includes('Jordan Smith') && g.includes('1,250.00') && !g.includes('Taylor Quinn'), `${name}: saved again, the original words are in the file`);
      const l3 = await menuBack(1); check(l3.startsWith('Delete'), `${name}: then Delete takes the line away`, l3);
      const l4 = await menuBack(1); check(l4.startsWith('Put the original') && (await p.evaluate(() => QuickPDF.S.items[1].text)).includes('Jordan Smith'), `${name}: and it can still be put back`, l4);
      await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); check(await p.evaluate(() => QuickPDF.S.items[1].text.includes('Jordan Smith')), `${name}: Ctrl+Z`);
    } else {
      check(st.length === 1, `${name}: the edit is gone`, JSON.stringify(st)); await p.evaluate(() => { const S = QuickPDF.S; S.selected = new Set(S.items.map((i) => i.id)); }); await p.keyboard.press('Delete'); await p.waitForTimeout(400);
      check(await p.evaluate(() => QuickPDF.S.items.length === 0), `${name}: Del does the same`);
      const n = await diff(before, await pic()); check(n === 0, `${name}: the page looks exactly as before the edits`, n + ' pixels');
      check(text(await save('2')) === words0, `${name}: saved again, the words are exactly the original ones`);
    }
    await ctx.close();
  };
  await Promise.all([run('new', false, false), run('twice', false, true), run('older', true, false)]);
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();

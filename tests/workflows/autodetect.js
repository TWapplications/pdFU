// "Find the fields for me": runs it on test forms with known fields and scores what it finds.
// Forms made on a computer must come out exactly (every field, the right kind, nothing extra);
// scanned copies must find at least 80%, with no more than 2 extra. Also: Ctrl+Z takes them all away,
// a drawing and an ordinary letter get no fields, and a row of letter boxes becomes one comb field.
const { chromium } = require('playwright'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const truth = JSON.parse(fs.readFileSync(SP + 'ad_truth.json'));
const fails = [];
const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const match = (t, g) => { const o = ov(t, g); return o > 0.5 * Math.min(t.w * t.h, g.w * g.h) && o > 0.3 * Math.max(t.w * t.h, g.w * g.h); };
(async () => {
  const b = await chromium.launch();
  const open = async (file) => {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('dialog', (d) => { p.msg = d.message(); d.accept(); });
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', SP + file); await p.waitForFunction(() => QuickPDF.S.pages.length, null, { timeout: 60000 }); await p.waitForTimeout(400);
    await p.click('#b-form'); await p.waitForSelector('#fp-auto'); await p.click('#fp-auto');
    await p.waitForFunction(() => !document.querySelector('#busy.on, .busy.on'), null, { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(800);
    p.fields = await p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'field').map((i) => ({ x: i.x, y: i.y, w: i.w, h: i.h, type: i.ftype, name: i.name, comb: i.comb, maxLen: i.maxLen })));
    return p;
  };
  for (const [key, T] of Object.entries(truth)) {
    const p = await open(key + '.pdf'), got = p.fields, used = new Set();
    let hit = 0, typeOk = 0;
    for (const t of T) { const i = got.findIndex((g, i) => !used.has(i) && match(t, g)); if (i >= 0) { used.add(i); hit++; if (got[i].type === t.type) typeOk++; } }
    const extra = got.length - used.size, scan = /^scan_/.test(key), ocr = /^ocr_/.test(key);
    const ok = scan || ocr ? hit >= 0.8 * T.length && extra <= 2 && (!ocr || typeOk >= 0.8 * T.length) : hit === T.length && typeOk === T.length && extra === 0;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${key}: found ${hit}/${T.length}, right kind ${typeOk}, extra ${extra}`);
    if (!ok) fails.push(key);
    if (p.errs.length) fails.push(key + ': ' + p.errs.join('; '));
    if (key === 'ad_boxes') {
      const names = got.map((g) => g.name);
      for (const n of ['Site name', 'Inspection date', 'Item checked 1', 'Result 5', 'Pass', 'Comments', 'Signature of inspector']) if (!names.includes(n)) fails.push(`ad_boxes: no field named "${n}"`);
      await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
      if (await p.evaluate(() => QuickPDF.S.items.some((i) => i.kind === 'field'))) fails.push('Ctrl+Z did not take the found fields away');
    }
    await p.context().close();
  }
  // not forms: nothing added, and a plain message
  for (const f of ['five.pdf', 'inv.pdf']) {
    const p = await open(f);
    if (p.fields.length) fails.push(`${f}: ${p.fields.length} fields added to a document that isn't a form`);
    else console.log(`ok   ${f}: no fields, message "${(p.msg || '').slice(0, 50)}…"`);
    await p.context().close();
  }
  // a row of 10 letter boxes: one field, 10 characters, one letter per box
  const comb = SP + 'ad_comb.pdf';
  if (!fs.existsSync(comb)) {
    const { execFileSync } = require('child_process');
    execFileSync('python3', ['-c', `from reportlab.pdfgen import canvas\nc=canvas.Canvas('${comb}',pagesize=(612,792))\nc.setFont('Helvetica',10)\nc.drawString(72,700,'Account number')\nfor i in range(10): c.rect(170+i*16,696,16,18)\nc.save()`]);
  }
  const p = await open('ad_comb.pdf');
  const c = p.fields[0];
  if (p.fields.length !== 1 || !c.comb || c.maxLen !== 10) fails.push('letter boxes: ' + JSON.stringify(p.fields));
  else console.log(`ok   letter boxes: one field "${c.name}", ${c.maxLen} letters, one per box`);
  await b.close();
  console.log(fails.length ? 'FAILED:\n  ' + fails.join('\n  ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

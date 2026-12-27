// "Only these pages" (like 1-3, 5) in Header & footer, Watermark, Export and stamps; and messages one after another.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), errs = []; p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5 && QuickPDF.S.pages[0].base); await p.waitForTimeout(400);
  const menu = async (a) => { await p.click('#b-more'); await p.click(`#more-menu [data-act="${a}"]`); };
  const words = (w) => p.evaluate(async (w) => { const d = await QuickPDF.S.pdfjs.getDocument(QuickPDF.docParams(await QuickPDF.buildPdf())).promise, on = [];
    for (let i = 1; i <= d.numPages; i++) if ((await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).join('').includes(w)) on.push(i); return on.join(); }, w);
  const step = async (name, f) => { try { await f(); } catch (e) { check(false, name, e.message.split('\n')[0]); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); } };
  await step('Header', async () => { await menu('hf'); await p.selectOption('#hf-apply', 'list'); await p.fill('#hf-range', '2-3, 5'); await p.click('#hf-ok'); await p.waitForTimeout(300); const g = await words('Page '); check(g === '2,3,5', 'Header & footer on 2-3, 5', g); });
  await step('Watermark', async () => { await menu('wm'); await p.selectOption('#wm-apply', 'list'); await p.fill('#wm-range', '1, 4'); await p.click('#wm-ok'); await p.waitForTimeout(300); const g = await words('DRAFT'); check(g === '1,4', 'Watermark on 1, 4', g); });
  await step('Even, odd, all but the first', async () => { for (const [id, w, btn] of [['hf', 'Page ', '#hf-ok'], ['wm', 'DRAFT', '#wm-ok']]) for (const [v, want] of [['even', '2,4'], ['odd', '1,3,5'], ['skip', '2,3,4,5'], ['all', '1,2,3,4,5']]) { await menu(id); await p.selectOption(`#${id}-apply`, v); await p.click(btn); await p.waitForTimeout(250); const g = await words(w); check(g === want, `${id}: ${v}`, g); }
    await menu('bg'); await p.selectOption('#bg-apply', 'odd'); await p.click('#bg-ok'); await p.waitForTimeout(250); const g = await p.evaluate(() => QuickPDF.S.pages.map((x, i) => bgOn(QuickPDF.S.bg, i, 5) ? i + 1 : 0).filter(Boolean).join()); check(g === '1,3,5', 'bg: odd', g);
    await menu('bg'); await p.selectOption('#bg-apply', 'list'); check(await p.evaluate(() => document.activeElement.id === 'bg-range' && document.querySelector('#bg-err').classList.contains('soft') && document.querySelector('#bg-ok').disabled), 'Choose pages: ready to type, not a mistake yet'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/pages.png' }); await p.click('#bg-cancel');
    await menu('hf'); await p.selectOption('#hf-apply', 'list'); await p.fill('#hf-range', '2-3, 5'); await p.click('#hf-ok'); });
  await step('Export', async () => { await menu('export'); await p.check('input[name="ex-kind"][value="text"]'); await p.fill('#ex-list', '4-5'); await p.evaluate(() => { delete window.showSaveFilePicker; }); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#ex-save')]);
    const t = require('fs').readFileSync(await d.path(), 'utf8'); check(/Page 4/.test(t) && /Page 5/.test(t) && !/Page 3/.test(t), 'Export of 4-5'); });
  await step('Stamp', async () => { await p.evaluate(() => { const S = QuickPDF.S, it = { id: S.nextId++, kind: 'stamp', page: 0, x: 80, y: 80, w: 100, h: 30, color: '#d32f2f', label: 'PAID', text: 'PAID' }; const L = QuickPDF.stampLayout(it); it.w = it.h * L.wu / L.hu; S.items.push(it); QuickPDF.changed(); QuickPDF.setTool('select'); });
    const xy = await p.evaluate(() => { const S = QuickPDF.S, r = document.querySelector('.page svg').getBoundingClientRect(), z = r.width / S.pages[0].w, it = S.items.at(-1); return [r.left + (it.x + it.w / 2) * z, r.top + (it.y + it.h / 2) * z]; });
    await p.mouse.dblclick(...xy); await p.waitForSelector('#dlg-stamp[open]'); await p.check('input[name="st-scope"][value="some"]'); await p.fill('#st-list', '1, 3-4'); await p.click('#dlg-stamp button.primary'); await p.waitForTimeout(300);
    const g = await p.evaluate(() => QuickPDF.S.items.filter((i) => i.kind === 'stamp').map((i) => i.page + 1).sort().join()); check(g === '1,3,4', 'Stamp on 1, 3-4', g); });
  await step('Wrong pages', async () => { await menu('hf'); await p.selectOption('#hf-apply', 'list'); await p.fill('#hf-range', '9'); const t = await p.textContent('#hf-err'); check(/pages 1 to 5/.test(t) && await p.isDisabled('#hf-ok'), 'a page that is not there: says so', t); await p.keyboard.press('Escape'); await p.waitForTimeout(200); });
  // the close signal of one message comes late; it must not close the next one
  let kept = 0;
  for (let i = 0; i < 6; i++) { await p.evaluate(() => { alert('First message'); alert('Second message'); }); await p.waitForSelector('#dlg-msg[open]'); await p.click('#msg-ok'); await p.waitForTimeout(150);
    if (await p.evaluate(() => document.querySelector('#dlg-msg').open && document.querySelector('#msg-title').textContent === 'Second message')) { kept++; await p.click('#msg-ok'); await p.waitForTimeout(80); } }
  check(kept === 6, 'the second of two messages stays open', kept + ' of 6');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

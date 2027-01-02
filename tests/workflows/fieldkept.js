// Form fields panel: the field picked stays picked while another tool is used, and from Fill in to Edit fields and back.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', FX = __dirname + '/fixtures/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1360, height: 800 } }); p.setDefaultTimeout(9000); p.on('pageerror', (e) => check(false, 'page error', e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
  await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(), g = d.addPage([612, 792]), f = d.getForm(); ['Name', 'Order', 'City', 'Phone'].forEach((n, i) => f.createTextField(n).addToPage(g, { x: 60, y: 700 - i * 50, width: 200, height: 20 })); g.drawText('Some words to change', { x: 60, y: 400, size: 14 }); const dt = new DataTransfer(); dt.items.add(new File([await d.save()], 'kept.pdf', { type: 'application/pdf' })); const i = document.querySelector('#file-input'); i.files = dt.files; i.dispatchEvent(new Event('change')); });
  await p.waitForFunction(() => S.pages[0]?.base && S.fieldById.size === 4); await p.waitForTimeout(400); await p.click('#side-tabs [data-side=fields]');
  const on = () => p.$$eval('#ff-list .ff.on', (l) => l.map((e) => (e.querySelector('input')?.value ?? e.querySelector('b').textContent)).join()), foc = () => p.evaluate(() => S.fieldById.get(document.activeElement?.dataset.fid)?.name || ''), row = (t) => p.locator(`#ff-list .ff:has(b:text-is("${t}"))`), wait = (n = 200) => p.waitForTimeout(n);
  await row('Order').click(); await wait(); check(await on() === 'Order' && await foc() === 'Order', 'a click in the list picks it', await on());
  await p.keyboard.type('PO 55'); await p.click('#tools [data-tool=edittext]'); await wait(300); check(await p.evaluate(() => S.tool) === 'edittext' && await on() === 'Order', 'Edit text: it stays picked', await on()); check(await p.$$eval('.qp-field.kept', (l) => l.length) === 1, 'and is outlined on the page'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/fieldkept.png' });
  await p.mouse.click(700, 640); await wait(); check(await on() === 'Order', 'a click on the page with that tool: still picked', await on());
  await p.click('#tools [data-tool=highlight], #b-hl'); await p.keyboard.press('Escape'); await wait(); check(await on() === 'Order', 'another tool, and Esc out of it: still picked', await on());
  await p.click('#tools [data-tool=edittext]'); await p.click('#tools [data-tool=select]'); await wait(); check(await foc() === 'Order' && await on() === 'Order', 'back to Select: ready to type in it again', await foc());
  await p.click('label:has(#ff-edit)'); await p.waitForFunction(() => FORM.on); await wait(400); check(await on() === 'Order', 'Edit fields: the same one is picked', await on());
  await p.locator('#ff-list .ff:has(input[value="City"]) .ff-go').click(); await wait(); await p.click('label:has(#ff-fill)'); await p.waitForFunction(() => !FORM.on); await wait(500); check(await on() === 'City', 'back to Fill in: the one that was open there is picked', await on());
  await row('Name').click(); await wait(); check(await on() === 'Name', 'another one: only that one', await on());
  const v = await p.evaluate(() => { const r = S.pages[0].el.getBoundingClientRect(); return [r.left + r.width * 0.7, r.top + r.height * 0.3]; }); await p.mouse.click(...v); await wait(); check(await on() === '' && !(await p.$('.qp-field.kept')), 'a click beside it: nothing is picked', await on());
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

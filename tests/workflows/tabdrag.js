// Tabs are dragged along the row to put them in order: the others make way, the open file stays open, unsaved work goes with
// its tab, Esc puts it back, a plain click still opens, a long row moves along, and Ctrl+Shift+PgUp / PgDn does it by key.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125/', buf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf'));
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (names, w = 1366) => { const p = await (await b.newContext({ viewport: { width: w, height: 700 } })).newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await require('./qpmsg')(p); await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', names.map((n) => ({ name: n + '.pdf', mimeType: 'application/pdf', buffer: buf }))); await p.waitForFunction((n) => QuickPDF.S.list.length === n && QuickPDF.S.pages.length, names.length); await p.waitForTimeout(1200); return p; };
  const row = (p) => p.evaluate(() => { const S = QuickPDF.S, t = [...document.querySelectorAll('#tablist .tab')]; return { names: t.map((x) => (x.classList.contains('cur') ? '*' : '') + x.querySelector('.nm').textContent + (x.querySelector('.dot') ? '!' : '')).join(' '), same: t.every((x, i) => S.list[i].name === x.querySelector('.nm').textContent + '.pdf') && S.list[S.listIdx].name === S.fileName, left: t.some((x) => x.style.transform) }; });
  const mid = async (p, name) => { const r = await p.locator('#tablist .tab', { hasText: name }).boundingBox(); return [r.x + r.width / 2 - 8, r.y + r.height / 2, r.width]; };
  const drag = async (p, a, z, side = 0, drop = true) => { const [x, y] = await mid(p, a), [x2, , w] = await mid(p, z); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x2 + side * w * 0.3, y + 3, { steps: 8 }); if (drop) { await p.mouse.up(); await p.waitForTimeout(150); } };
  let p = await open(['Alpha', 'Bravo', 'Charlie', 'Delta']), r = await row(p);
  check(r.names === '*Alpha Bravo Charlie Delta', 'four tabs', r.names);
  await p.evaluate(() => QuickPDF.setTool('rect')); { const g = await p.locator('.page').first().boundingBox(); await p.mouse.move(g.x + 60, g.y + 90); await p.mouse.down(); await p.mouse.move(g.x + 200, g.y + 160); await p.mouse.up(); }
  await p.evaluate(() => QuickPDF.setTool('select')); await p.waitForTimeout(200);
  await drag(p, 'Alpha', 'Charlie', 1, false); check(await p.evaluate(() => { const t = [...document.querySelectorAll('#tablist .tab')]; return t[0].classList.contains('held') && t[1].style.transform.includes('-') && t[2].style.transform.includes('-') && t[3].style.transform === 'translateX(0px)'; }), 'while it is dragged the others make way');
  await p.mouse.up(); await p.waitForTimeout(150); r = await row(p);
  check(r.names === 'Bravo Charlie *Alpha! Delta' && r.same && !r.left, 'the open one, moved two along: still open, still unsaved', JSON.stringify(r));
  await drag(p, 'Delta', 'Bravo', -1); r = await row(p); check(r.names === 'Delta Bravo Charlie *Alpha!' && r.same, 'another one to the front: it isn\'t opened by that', JSON.stringify(r));
  await drag(p, 'Bravo', 'Alpha', 1, false); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(150); r = await row(p); check(r.names === 'Delta Bravo Charlie *Alpha!' && !r.left, 'Esc puts it back', JSON.stringify(r));
  { const [x, y] = await mid(p, 'Charlie'); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 3, y); await p.mouse.up(); await p.waitForTimeout(1300); } r = await row(p); check(r.names === 'Delta Bravo *Charlie Alpha!' && r.same, 'a click with a small shake still opens it', JSON.stringify(r));
  await drag(p, 'Alpha', 'Delta', -1); await (async () => { const [x, y] = await mid(p, 'Alpha'); await p.mouse.click(x, y); await p.waitForTimeout(1300); })(); r = await row(p);
  check(r.names === '*Alpha! Delta Bravo Charlie' && r.same && await p.evaluate(() => QuickPDF.S.items.length === 1), 'its unsaved work went with it', JSON.stringify(r));
  await p.keyboard.press('Control+Shift+PageDown'); await p.waitForTimeout(150); r = await row(p); check(r.names === 'Delta *Alpha! Bravo Charlie' && r.same, 'Ctrl+Shift+PgDn moves the open one along', JSON.stringify(r));
  await p.keyboard.press('Control+Shift+PageUp'); await p.keyboard.press('Control+Shift+PageUp'); await p.waitForTimeout(150); r = await row(p); check(r.names === '*Alpha! Delta Bravo Charlie', 'PgUp back, and it stops at the end', r.names);
  await p.keyboard.press('Control+PageDown'); await p.waitForTimeout(1300); r = await row(p); check(r.names === 'Alpha! *Delta Bravo Charlie' && r.same, 'Ctrl+PgDn follows the new order', JSON.stringify(r));
  await p.locator('#tablist .tab', { hasText: 'Bravo' }).locator('.x').click(); await p.waitForTimeout(300); r = await row(p); check(r.names === 'Alpha! *Delta Charlie' && r.same, 'and × closes the right one', JSON.stringify(r));
  { const [x, y] = await mid(p, 'Charlie'); await p.evaluate(() => { document.querySelector('#tablist .tab').click(); }); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 300, y, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(2000); r = await row(p); check(r.same && !r.left && r.names.includes('*Alpha'), 'dragged while another is opening: nothing gets mixed up', JSON.stringify(r)); }
  await p.context().close();
  p = await open(Array.from({ length: 20 }, (_, i) => 'Order ' + (100 + i)), 1000);
  { const [x, y] = await mid(p, 'Order 100'), l = await p.locator('#tablist').boundingBox(); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(l.x + l.width - 8, y, { steps: 6 }); await p.waitForFunction(() => { const t = document.querySelector('#tablist'); return t.scrollLeft + t.clientWidth >= t.scrollWidth - 2; }, null, { timeout: 15000 }); await p.waitForTimeout(200); await p.mouse.up(); await p.waitForTimeout(200); }
  r = await row(p); check(/Order 119 \*Order 100$/.test(r.names) && r.same, 'held at the edge of a long row it moves along, right to the end', r.names);
  await p.context().close();
  check(!errs.length, 'no page errors', errs.join('; ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

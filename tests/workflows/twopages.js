// Two pages side by side (zoom menu, Ctrl+3): laid out in pairs, sharp, stepping by two, the clicked page is the current one, remembered, and back to the old zoom.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', SH = process.env.QP_SHOTS;
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const { chromium } = require('playwright'), b = await chromium.launch(), errs = [];
  for (const [w, h, dpr] of [[1366, 800, 1], [1280, 720, 1.5]]) {
    const cx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), p = await cx.newPage(), at = `${w}×${h} @${dpr}: `;
    p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib);
    const five = async () => { await p.evaluate(() => { S.dirty = false; }); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => S.fileName === 'five.pdf' && S.pages.length === 5 && S.pages[0].base); await p.waitForTimeout(500); };
    await five(); const box = () => p.evaluate(() => S.pages.map((g) => { const r = g.el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, r: r.right }; }));
    const nav = () => p.evaluate(() => [currentPage() + 1, $('#nav-input').value, $('#nav-prev').disabled, $('#nav-next').disabled].join()), z0 = await p.evaluate(() => S.zoom);
    await p.click('#zoom-label'); if (SH && dpr === 1) await p.screenshot({ path: SH + '/two_menu.png' }); await p.click('#zoom-menu [data-fit="2"]'); await p.waitForTimeout(700);
    let r = await box(); const fit = await p.evaluate(() => viewer.scrollWidth <= viewer.clientWidth);
    check(r[0].y === r[1].y && r[2].y === r[3].y && r[2].y > r[0].y && r[1].x - r[0].r >= 13 && r[1].x - r[0].r < 17 && fit, at + 'pairs side by side, both in view', JSON.stringify(r.slice(0, 2)));
    const mid = await p.evaluate(() => { const v = viewer.getBoundingClientRect(), a = S.pages[0].el.getBoundingClientRect(), z = S.pages[1].el.getBoundingClientRect(); return Math.abs((a.left - v.left) - (v.left + viewer.clientWidth - z.right)); }); check(mid < 3, at + 'in the middle', mid + '');
    check(await p.evaluate(() => S.pages.slice(0, 2).every((g) => g.base && g.base.width === g.devW)), at + 'both drawn sharp'); if (dpr === 1) check(r[0].x % 1 === 0 && r[1].x % 1 === 0, 'on whole pixels', r[0].x + ' ' + r[1].x);
    if (SH) await p.screenshot({ path: `${SH}/two_${dpr}.png` });
    check(await nav() === '1,1,true,false', at + 'starts at page 1', await nav()); await p.click('#nav-next'); await p.waitForTimeout(200); check(/^3,3,false/.test(await nav()), at + 'next: 3 and 4', await nav()); await p.keyboard.press('PageDown'); await p.waitForTimeout(200); check(/^5,5,false,true/.test(await nav()), at + 'Page Down: 5', await nav()); await p.keyboard.press('PageUp'); await p.waitForTimeout(200);
    await p.evaluate(() => setTool('select')); const q = (await box())[3]; await p.mouse.click(q.x + 40, Math.max(q.y + 60, 260)); check(/^4,4/.test(await nav()), at + 'a click makes page 4 the current one', await nav());
    await p.fill('#nav-input', '2'); await p.press('#nav-input', 'Enter'); await p.waitForTimeout(200); check(/^2,2/.test(await nav()), at + 'typed: page 2', await nav());
    await p.evaluate(() => { setTool('rect'); }); r = await box(); await p.mouse.move(r[1].x + 60, r[1].y + 120); await p.mouse.down(); await p.mouse.move(r[1].x + 160, r[1].y + 190, { steps: 4 }); await p.mouse.up(); const it = await p.evaluate(() => S.items.map((i) => [i.page, Math.round(i.x * S.zoom), Math.round(i.w * S.zoom)].join())); check(it.length === 1 && /^1,(59|60|61),(99|100|101)$/.test(it[0]), at + 'drawing on the right one lands there', it.join());
    await p.keyboard.press('Control+z'); await p.keyboard.press('Control+2'); await p.waitForTimeout(400); check(await p.evaluate(() => { const v = viewer.getBoundingClientRect(); return [0, 1].every((i) => { const r = S.pages[i].el.getBoundingClientRect(); return r.top >= v.top - 1 && r.bottom <= v.bottom + 1 && r.left >= v.left && r.right <= v.right; }); }), at + 'Fit page: both whole');
    await five(); r = await box(); check(r[0].y === r[1].y, at + 'the next file opens the same way');
    await p.keyboard.press('Control+3'); await p.waitForTimeout(500); r = await box(); const z1 = await p.evaluate(() => S.zoom); check(r[1].y > r[0].y && Math.abs(z1 - z0) < 0.02, at + 'Ctrl+3: one page again, at the size it was', z0 + ' ' + z1);
    if (dpr === 1) { await p.keyboard.press('Control+3'); await p.evaluate(async () => { const d = await PDFLib.PDFDocument.create(); for (const s of [[612, 792], [792, 612], [300, 400]]) d.addPage(s); S.dirty = false; await openFile(new File([await d.save()], 'mix.pdf', { type: 'application/pdf' })); }); await p.waitForTimeout(700); r = await box(); check(r[1].x - r[0].r >= 13 && r[1].x - r[0].r < 17 && Math.abs(r[2].r - r[0].r) < 1.1, 'different sizes meet in the middle', JSON.stringify(r)); if (SH) await p.screenshot({ path: SH + '/two_mix.png' });
      await p.setInputFiles('#file-input', SP + 'ad_boxes.pdf'); await p.waitForFunction(() => S.fileName === 'ad_boxes.pdf' && S.pages[0]?.base); await p.click('#zoom-label'); check(await p.isDisabled('#zoom-menu [data-fit="2"]') && await p.evaluate(() => !document.querySelector('#pages').classList.contains('two')), 'one page only: as always, and the choice is off'); }
    await cx.close();
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

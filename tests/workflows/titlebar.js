// The strip at the top: Open, Save, Print, Undo, Redo and the file tabs. In the installed app (Window Controls Overlay)
// it is the window's title bar, with an empty stretch to drag the window by; in a browser tab it is just the top row.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const wco of [false, true]) {
    console.log(wco ? '== installed app with the title bar overlay' : '== browser tab');
    const ctx = await b.newContext({ viewport: { width: 1366, height: 800 } });
    if (wco) await ctx.addInitScript(() => { Object.defineProperty(navigator, 'windowControlsOverlay', { value: { visible: true, addEventListener() {}, getTitlebarAreaRect: () => new DOMRect(0, 0, innerWidth - 140, 33) } }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(600);
    const w = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), t = r('#titlebar'), ids = ['#b-open', '#b-save', '#b-saveas2', '#b-print', '#b-undo', '#b-redo', '#tabs'];
      return { top: t.top, order: ids.every((s, i) => !i || r(s).left >= r(ids[i - 1]).right), inside: ids.every((s) => r(s).top >= t.top && r(s).bottom <= t.bottom + 1 && r(s).width > 0), bar: r('#bar1').top >= t.bottom - 1,
        drag: getComputedStyle(document.querySelector('#titlebar')).webkitAppRegion, btn: getComputedStyle(document.querySelector('#b-save')).webkitAppRegion, tabs: getComputedStyle(document.querySelector('#tabs')).webkitAppRegion, free: t.right - r('#tabs').right, logo: r('#tb-logo').width > 0 }; });
    check(w.top === 0 && w.order && w.inside && w.bar, 'Open, Save, Save as, Print, Undo, Redo and the tabs are in the strip at the top', JSON.stringify(w));
    if (wco) check(w.drag === 'drag' && w.btn === 'no-drag' && w.tabs === 'no-drag' && w.free >= 40 && w.logo, 'it moves the window, its buttons and tabs still click', JSON.stringify(w));
    else check(w.drag !== 'drag' && !w.logo, 'a plain row in a browser tab');
    { await p.evaluate(() => { window.was = window.showSaveFilePicker; window.showSaveFilePicker = async (o) => { window.askedFor = o.suggestedName; throw new DOMException('', 'AbortError'); }; }); await p.click('#b-saveas2'); await p.waitForTimeout(400); check(await p.evaluate(() => { window.showSaveFilePicker = window.was; return window.askedFor; }) === 'five.pdf', 'the Save as button asks where to save'); }
    await p.click('#nav-find'); await p.waitForTimeout(200);
    check(await p.isVisible('#find-input') && await p.evaluate(() => document.activeElement.id === 'find-input' && !!document.querySelector('#nav-find').closest('#corner')), 'the search button at the top right opens the search box, ready to type'); await p.keyboard.press('Escape');
    await p.click('#b-file');
    const items = await p.evaluate(() => [...document.querySelectorAll('#file-menu button')].filter((b) => b.offsetWidth).map((b) => b.querySelector('.name').firstChild.textContent + (b.disabled ? '!' : '')).join());
    check(items === 'Open…,New blank PDF,Easy forms,Save,Save as…,Redacted copy…,Non-editable copy…,Compress…,Document properties…,Print…', 'File ▾ has all ten', items);
    const said = async (b) => { if (!(await p.isVisible('#file-menu'))) await p.click('#b-file'); const d = p.waitForEvent('dialog', { timeout: 8000 }); await p.click(b); const m = await d; await m.dismiss(); await p.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 8000 }); return m.message(); };
    const none = await said('#file-menu [data-go=b-redacted]'); check(/Nothing is covered yet/.test(none), 'Redacted copy without anything covered says what to do first', none.slice(0, 60));
    const fixed = await said('#b-noedit'); check(/Save a non-editable copy/.test(fixed), 'Non-editable copy opens its window', fixed.slice(0, 60));
    await p.evaluate(() => { QuickPDF.S.items.push({ id: 'zr', kind: 'redact', page: 0, x: 80, y: 80, w: 60, h: 20 }); }); const red = await said('#file-menu [data-go=b-redacted]'); check(/Save redacted copy/.test(red), 'and Redacted copy opens its window once something is covered', red.slice(0, 60));
    await p.evaluate(() => { QuickPDF.S.items = QuickPDF.S.items.filter((i) => i.id !== 'zr'); }); await p.click('#b-file');
    await p.keyboard.press('Escape'); check(!(await p.isVisible('#file-menu')), 'Esc closes it');
    await p.evaluate(() => QuickPDF.setTool('rect'));
    const r = await p.locator('.page').first().boundingBox();
    await p.mouse.move(r.x + 50, r.y + 50); await p.mouse.down(); await p.mouse.move(r.x + 150, r.y + 120); await p.mouse.up(); await p.waitForTimeout(200);
    check(await p.evaluate(() => document.querySelector('#b-save').classList.contains('dirty') && !!document.querySelector('.tab.cur .dot')), 'Save and the tab show a dot when unsaved');
    await p.click('#b-undo'); await p.waitForTimeout(200);
    check(await p.evaluate(() => QuickPDF.S.items.length) === 0, 'Undo takes the box away');
    await p.click('#b-redo'); await p.waitForTimeout(200);
    check(await p.evaluate(() => QuickPDF.S.items.length) === 1, 'Redo brings it back');
    await ctx.close();
  }
  console.log('== installed: somewhere to take hold of the window, however many tabs are open');
  { const ctx = await b.newContext({ viewport: { width: 1366, height: 700 } });
    await ctx.addInitScript(() => Object.defineProperty(navigator, 'windowControlsOverlay', { value: { visible: true, addEventListener() {}, getTitlebarAreaRect: () => new DOMRect(0, 0, innerWidth, 33) } }));
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    const buf = require('fs').readFileSync(SP + 'five.pdf'); await p.setInputFiles('#file-input', Array.from({ length: 22 }, (_, i) => ({ name: `Purchase order ${4400 + i}.pdf`, mimeType: 'application/pdf', buffer: buf })));
    await p.waitForFunction(() => QuickPDF.S.list.length === 22 && QuickPDF.S.pages.length); await p.waitForTimeout(700);
    // what the browser makes of it: the boxes in the page's order, each adding to or cutting from the part that drags. Boxes inside
    // take it over from the one around them, and they count where they lie even if they are scrolled out of sight
    const drags = (x, y) => p.evaluate(([x, y]) => { let on = false; for (const e of document.querySelectorAll('body *')) { const v = getComputedStyle(e).webkitAppRegion; if (v !== 'drag' && v !== 'no-drag') continue; const r = e.getBoundingClientRect(); if (r.width && x >= r.left && x < r.right && y >= r.top && y < r.bottom) on = v === 'drag'; } return on; }, [x, y]);
    const mid = (sel) => p.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    for (const w of [1920, 1366, 900, 600]) {
      await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(350);
      const free = await p.evaluate(() => innerWidth - document.querySelector('#tabs').getBoundingClientRect().right), gap = await p.evaluate(() => { const a = document.querySelector('.grp.tools').getBoundingClientRect(), c = document.querySelector('#corner').getBoundingClientRect(); return [(a.right + c.left) / 2, (c.top + c.bottom) / 2, c.left - a.right]; });
      check(free >= (w < 700 ? 60 : 70) && await drags(w - 20, 20), `${w}: 22 tabs, and the end of the strip is still free`, Math.round(free) + ' px');
      for (const end of [0, 1e6]) { await p.evaluate((x) => { document.querySelector('#tablist').scrollLeft = x; }, end); const bad = []; for (let x = w - Math.round(free) + 4; x < w - 4; x += 12) if (!(await drags(x, 20))) bad.push(x); check(!bad.length, `${w}: all of it moves the window, tabs ${end ? 'on their last' : 'on their first'}`, bad.join()); }
      await p.evaluate(() => document.querySelector('.tab.cur').scrollIntoView({ inline: 'center' }));
      if (gap[2] > 4) check(await drags(gap[0], gap[1]), `${w}: so is the empty part of the toolbar`, Math.round(gap[2]) + ' px');
      for (const s of ['#b-file', '#nav-find', '#b-save', '#tab-add', '.tab.cur']) if (await drags(...await mid(s))) check(false, `${w}: ${s} still clicks`);
    }
    await p.setViewportSize({ width: 430, height: 700 }); await p.waitForTimeout(350); check(await p.evaluate(() => document.querySelector('#bar1').offsetHeight < 60), '430: one row', JSON.stringify(await p.evaluate(() => [document.querySelector('#bar1').className, document.querySelector('#bar1').offsetHeight])));
    await p.setViewportSize({ width: 360, height: 700 }); await p.waitForTimeout(350); check(await p.evaluate(() => { const y = (q) => document.querySelector(q).getBoundingClientRect().top, seen = (q) => !!document.querySelector(q).offsetWidth; return y('#nav-find') < y('.grp.tools') && Math.abs(y('#nav-find') - y('#b-file')) < 8 && ['[data-tool=hand]', '[data-tool=pen]', '#b-pages', '#b-form'].every(seen); }), '360: the tools have the second row, all of them; Find and the magnifier sit beside File');
    for (const w of [900, 480, 300]) { await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(350); const n = await p.evaluate(() => { const t = document.querySelector('.tab.cur').getBoundingClientRect(), l = document.querySelector('#tablist').getBoundingClientRect(), u = document.querySelector('#b-redo').getBoundingClientRect(), e = document.querySelector('#tb-edit').getBoundingClientRect(); return [Math.round(Math.min(t.right, l.right) - Math.max(t.left, l.left)), u.bottom <= e.bottom + 1]; }); check(n[0] >= 80 && (w < 700 || n[1]), `${w}: the tab you're in still shows` + (w < 700 ? '' : ', and so do Undo and Redo'), n.join()); }
    await p.setViewportSize({ width: 1366, height: 700 }); await p.waitForTimeout(300);
    await p.click('#b-settings'); await p.waitForTimeout(200); await p.setViewportSize({ width: 1000, height: 360 }); await p.waitForTimeout(200); check(!(await drags(...await mid('#dlg-settings .dlg-x'))), 'a window that reaches up there still takes clicks'); await p.click('#dlg-settings .dlg-x'); await p.setViewportSize({ width: 1366, height: 700 });
    await p.click('#b-more'); await p.click('#more-menu [data-act=compare]'); await p.click('#cmp-files button >> nth=0'); await p.waitForSelector('#cmp.on'); await p.waitForTimeout(1500);
    const bs = await p.evaluate(() => [...document.querySelectorAll('#cmp-bar button, #cmp-bar label')].filter((e) => e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })); let ok = bs.length > 2; for (const q of bs) if (await drags(...q)) ok = false;
    check(ok, 'Compare: its buttons take clicks', bs.length + ' buttons'); check(await p.evaluate(() => { const r = document.querySelector('#cmp-bar .grow').getBoundingClientRect(); return r.width > 20 ? [r.left + 10, 20] : null; }).then((q) => !q || drags(...q)), 'and the empty part of its bar moves the window');
    await ctx.close(); }
  console.log('== the tip about the title bar');
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 700 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await ctx.addInitScript((t) => {
      localStorage.setItem('quickpdf-theme', t);
      const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: standalone/.test(q) && !window.name ? { matches: true, addEventListener() {} } : mm(q));
      const w = { visible: false, addEventListener(n, f) { const g = window.barMoved; window.barMoved = () => { g?.(); f(); }; }, getTitlebarAreaRect: () => new DOMRect(0, 0, innerWidth - 140, 33) };
      Object.defineProperty(navigator, 'windowControlsOverlay', { value: w });
    }, theme);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p);
    const on = () => p.evaluate(() => getComputedStyle(document.querySelector('#tb-tip')).visibility === 'visible');
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForTimeout(3600);
    check(await on(), `${theme}: installed with the browser's title bar: the tip shows`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/tip_${theme}.png`, clip: { x: 566, y: 0, width: 800, height: 170 } });
    if (theme === 'light') await p.click('#tb-tip button'); else await p.evaluate(() => { navigator.windowControlsOverlay.visible = true; barMoved(); });
    await p.waitForTimeout(400); check(!(await on()), theme === 'light' ? 'Got it puts it away' : 'so does clicking the arrow');
    await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(3300); check(!(await on()), 'and it never comes back');
    await ctx.close();
  }
  // installed while the page is open: Chrome moves it into the app's window without loading it again
  { const ctx = await b.newContext(); await ctx.addInitScript(() => {
      const mm = window.matchMedia.bind(window); window.moved = []; window.app = sessionStorage.app === '1'; window.matchMedia = (q) => (/^\(display-mode: standalone\)$/.test(q) ? { get matches() { return window.app; }, addEventListener(n, f) { window.moved.push(f); } } : mm(q));
      Object.defineProperty(navigator, 'windowControlsOverlay', { value: { visible: false, addEventListener() {}, getTitlebarAreaRect: () => new DOMRect() } });
      if (!sessionStorage.app) localStorage.setItem('quickpdf.titleBarTip.v1', 'true'); });       // (seen in an earlier installation)
    const p = await ctx.newPage(), on = () => p.evaluate(() => getComputedStyle(document.querySelector('#tb-tip')).visibility === 'visible'); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(3000); const a = await on();
    await p.evaluate(() => { sessionStorage.app = '1'; window.dispatchEvent(new Event('appinstalled')); window.app = true; window.moved.forEach((f) => f()); }); await p.waitForTimeout(3000); check(!a && await on(), 'just installed: the tip shows without a restart');
    const more = []; for (let i = 0; i < 3; i++) { await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(3000); more.push(await on()); } check(more.join() === 'true,true,false', 'not answered: again at the next starts, three times in all', more.join());
    await ctx.close(); }
  { const ctx = await b.newContext(), p = await ctx.newPage(); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(3300);
    check(await p.evaluate(() => getComputedStyle(document.querySelector('#tb-tip')).visibility) === 'hidden', 'no tip in a browser tab'); await ctx.close(); }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

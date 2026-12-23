// New signature: sized and sat on a sample line by hand (picture, typed, drawn). The line goes with it: a click on the
// page puts it on the line there, stamps use it, and My signatures can change it later.
const path = require('path'), { chromium } = require('playwright');
const URL = (process.env.QP_URL || 'http://127.0.0.1:8125').replace(/\/$/, '') + '/';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const theme of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: 1300, height: 760 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await c.addInitScript((t) => localStorage.setItem('quickpdf-theme', t), theme);
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
    const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/sf_${theme}_${n}.png` }); };
    await p.goto(URL); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForSelector('.tab'); await p.waitForTimeout(700);
    // a photo of a signature: 400 wide, the writing sits at 100, a tail hangs down to 180
    const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 500; c.height = 260; const g = c.getContext('2d'); g.fillStyle = '#f4f2ec'; g.fillRect(0, 0, 500, 260); g.strokeStyle = '#1b2a7a'; g.lineWidth = 6; g.beginPath(); g.moveTo(50, 120); for (let x = 50; x <= 450; x += 4) g.lineTo(x, 85 + 35 * Math.sin(x / 14)); g.moveTo(300, 110); g.bezierCurveTo(320, 260, 220, 220, 260, 120); g.stroke(); return c.toDataURL().split(',')[1]; });
    const open = async () => { await p.click('#b-sign'); await p.click('#sig-menu [data-act="new"]'); await p.waitForSelector('#dlg-sig[open]'); };
    const box = (s) => p.locator(s).first().boundingBox();
    const drag = async (x, y, dx, dy) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(60); };
    const last = () => p.evaluate(() => { const s = QuickPDF.S.sigs.items.at(-1); return { w: s.w, line: s.line, aspect: s.aspect }; });
    const cap = (s) => p.locator(`${s} .sf-cap b`).textContent();
    await open(); check(!(await p.locator('#dlg-sig input[type=range]').count()), `${theme}: no size slider any more`);
    await p.click('#sig-tabs [data-mode=upload]'); check(await p.isVisible('#sig-pad') && !(await p.isVisible('#sig-fit')), `${theme}: no picture yet: one box to drop it on`); await shot('empty');
    await p.setInputFiles('#sig-file', { name: 'sig.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await p.waitForSelector('#sig-fit image');
    const line = async (s) => { const r = await box(`${s} svg`); return r.y + r.height * 112 / 176; };
    let r = await box('#sig-fit .sf-body'), L = await line('#sig-fit');
    check(!(await p.isVisible('#sig-pad')) && Math.abs((L - r.y) / r.height - 0.87) < 0.02, `${theme}: a picture shows on the sample line`);
    await drag(r.x + r.width / 2, r.y + r.height / 2, 30, 14); const r2 = await box('#sig-fit .sf-body');      // (it is redrawn to fit)
    const l1 = (L - r2.y) / r2.height; check(l1 < 0.75 && Math.abs(r2.x + r2.width / 2 - r.x - r.width / 2) < 1.5, `${theme}: dragged down, it hangs lower on the line`, String(l1));
    const before = await cap('#sig-fit'); r = r2; await drag(r.x + r.width, r.y, 40, -10); const r3 = await box('#sig-fit .sf-body');
    check(parseFloat(await cap('#sig-fit')) > parseFloat(before) + 0.2 && Math.abs((L - r3.y) / r3.height - l1) < 0.02, `${theme}: a corner makes it bigger, still on the line`, `${before} → ${await cap('#sig-fit')}`);
    await p.focus('#sig-fit'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowUp'); await shot('picture');
    const dlg = await box('#dlg-sig'); check(dlg.y >= 0 && dlg.y + dlg.height <= 760, `${theme}: the window fits the screen`, JSON.stringify(dlg));
    await p.click('#sig-ok'); await p.waitForTimeout(200); let s = await last();
    check(Math.abs(s.line - l1) < 0.03 && s.w > 140, `${theme}: size and line are kept`, JSON.stringify(s));
    // on the page: the click is the line
    const g = await box('.page'); await p.mouse.move(g.x + 300, g.y + 300); await p.waitForTimeout(100);
    const gh = await p.evaluate(() => { const i = document.querySelector('.page image').getBoundingClientRect(); return [i.y, i.height]; });
    await p.mouse.click(g.x + 300, g.y + 300); await p.waitForTimeout(200);
    const it = await p.evaluate(() => { const i = QuickPDF.S.items.at(-1); return { y: i.y, h: i.h, w: i.w, z: QuickPDF.S.zoom, k: i.kind }; });
    check(it.k === 'signature' && Math.abs(it.w - s.w) < 0.5 && Math.abs((it.y + it.h * s.line) * it.z - 300) < 1.5 && Math.abs(gh[0] + gh[1] * s.line - g.y - 300) < 1.5, `${theme}: a click puts its line where you click, as the preview showed`, JSON.stringify([it, gh]));
    // stamps
    const st = await p.evaluate(() => { const S = QuickPDF.S, sig = S.sigs.items.at(-1), out = []; for (const line of [undefined, 1.2, sig.line, 0.4]) { sig.line = line; const d = { id: 't', main: 'RECEIVED', date: 'MMM D/YY', sigLine: true, withSig: true, sigId: sig.id, lineStyle: 'line' }, i = { kind: 'stamp', x: 0, y: 0, h: 100, ...stampFromDesign(d) }; i.w = 100 * stampAspect(i); const q = stampParts(i); out.push({ line, at: (q.rule.y - q.sig.y) / q.sig.h, bottom: q.sig.y + q.sig.h, top: q.sig.y, w: q.sig.w }); } sig.line = out[2].line; return out; });
    check(st.slice(1).every((q) => Math.abs(q.at - q.line) < 0.01 && q.bottom <= 100 && q.w > 15) && Math.abs(st[0].at - 0.87) < 0.06, `${theme}: stamps put it on their line, inside the border; old signatures as before`, JSON.stringify(st));
    // My signatures: change it later; a hand-made correction in a stamp goes when the line does
    await p.evaluate(() => { const S = QuickPDF.S; S.stamps.push({ id: 'tt', main: 'OK', sigLine: true, withSig: true, sigId: S.sigs.items.at(-1).id, sigDy: 0.2, sigDx: 0.1 }); });
    await p.click('#b-sign'); await p.click('#sig-menu [data-act="manage"]'); await p.waitForSelector('#sigs-fit .sf-body'); await p.waitForTimeout(300); r = await box('#sigs-fit .sf-body');
    await drag(r.x, r.y + r.height, 25, 0); const w2 = (await last()).w; let tt = await p.evaluate(() => QuickPDF.S.stamps.at(-1));
    check(w2 < s.w - 10 && tt.sigDy === 0.2, `${theme}: My signatures: smaller by a corner`, `${s.w} → ${w2}`);
    await p.waitForTimeout(200); r = await box('#sigs-fit .sf-body'); await drag(r.x + r.width / 2, r.y + r.height / 2, 0, -8); tt = await p.evaluate(() => QuickPDF.S.stamps.at(-1));
    const kept = await p.evaluate(() => JSON.parse(localStorage.getItem('quickpdf.signatures.v1')).items.at(-1).line); check(kept > s.line + 0.05 && !tt.sigDy && tt.sigDx === 0.1, `${theme}: and moved on the line; kept`, `${s.line} → ${kept}`);
    await shot('manage'); await p.click('#sigs-close');
    // typed: on the letters' baseline by itself; drawn: where it was drawn on the pad's line
    await p.click('#b-more'); check(await p.isHidden('#mm-email') && await p.isVisible('#more-menu [data-act=shrink]'), `${theme}: Email is only in the Windows app's menu`); await p.click('#b-more');
    await open(); await p.click('#sig-tabs [data-mode=type]'); await p.fill('#sig-text', 'Gary Page'); await p.waitForSelector('#sig-fit image'); await p.waitForTimeout(400); await shot('typed');
    check(await p.$$eval('#sig-fonts button', (l) => l.length === 4 && l.every((b) => getComputedStyle(b).backgroundColor === 'rgb(255, 255, 255)')), `${theme}: the handwriting choices are on white paper`);
    await p.click('#sig-ok'); await p.waitForTimeout(150); s = await last(); check(s.line > 0.4 && s.line < 0.85, `${theme}: a typed name sits on its baseline`, String(s.line));
    await open(); let q = await box('#sig-pad'); await p.mouse.move(q.x + 100, q.y + 90); await p.mouse.down(); await p.mouse.move(q.x + 200, q.y + 150, { steps: 4 }); await p.mouse.move(q.x + 300, q.y + 170, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(100); await shot('drawn');
    check(await p.isVisible('#sig-pad') && await p.locator('#sig-fit path[stroke-linecap]').count() === 1, `${theme}: a drawn one shows below as you draw`);
    const d2 = await box('#dlg-sig'); check(d2.y >= 0 && d2.y + d2.height <= 760, `${theme}: that window fits too`, JSON.stringify(d2));
    await p.click('#sig-ok'); await p.waitForTimeout(150); s = await last(); check(Math.abs(s.line - 0.75) < 0.06 && s.w === 130, `${theme}: and keeps the pad's line`, JSON.stringify(s));
    // S: the signature used last, also after Space (the favourite) without placing it, and after a restart
    const active = () => p.evaluate(() => { const S = QuickPDF.S; return [S.tool, S.sigs.items.findIndex((i) => i.id === currentSig()?.id), S.sigs.items.length, S.sigs.items.findIndex((i) => i.id === S.sigs.fav)].join(); });
    await p.keyboard.press('Escape'); await p.keyboard.press('s'); check(await active() === 'signature,2,3,0', `${theme}: S: the last one`, await active());
    await p.click('#b-sign'); await p.click('#sig-menu [data-sig] >> nth=1'); await p.mouse.click(g.x + 250, g.y + 200); await p.keyboard.press('Escape'); await p.keyboard.press('Space'); const fav = await active(); await p.keyboard.press('Escape'); await p.keyboard.press('s');
    check(fav === 'signature,0,3,0' && await active() === 'signature,1,3,0', `${theme}: Space is the favourite, S still the last one placed`, fav + ' ' + await active());
    await p.evaluate(() => { QuickPDF.S.dirty = false; }); await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(900); if (await p.isVisible('#rec-later')) await p.click('#rec-later'); await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await p.waitForSelector('.tab'); await p.waitForTimeout(600); await p.keyboard.press('s');
    check(await active() === 'signature,1,3,0', `${theme}: and after a restart`, await active());
    // the small storage full (signature pictures do that): S still knows the last one, also after a restart
    { const two = await p.evaluate(() => { const S = QuickPDF.S, a = S.sigs.items[0]; const id = 'zz2'; S.sigs.items.push({ ...a, id, name: 'Second' }); localStorage.setItem('quickpdf.signatures.v1', JSON.stringify(S.sigs)); for (let n = 1 << 20; n; n >>= 1) for (;;) try { localStorage['fill' + n] = (localStorage['fill' + n] || '') + 'x'.repeat(n); } catch (e) { break; } QuickPDF.refreshSigs(); return id; });
      await p.keyboard.press('Escape'); await p.click('#b-sign'); await p.click(`#sig-menu [data-sig=${two}]`); await p.keyboard.press('Escape'); await p.keyboard.press(' '); await p.keyboard.press('Escape'); await p.keyboard.press('s');
      check(await p.evaluate(() => QuickPDF.S.activeSig) === two, `${theme}: S with the storage full`, await p.evaluate(() => QuickPDF.S.activeSig));
      const q = await c.newPage(); await q.goto(URL); await q.waitForFunction(() => window.QuickPDF); await q.setInputFiles('#file-input', path.join(__dirname, 'fixtures', 'five.pdf')); await q.waitForFunction(() => QuickPDF.S.pages.length); await q.waitForTimeout(900); if (await q.isVisible('#rec-later')) await q.click('#rec-later'); await q.waitForTimeout(200); await q.keyboard.press('s');
      check(await q.evaluate(() => QuickPDF.S.activeSig) === two, `${theme}: and in a fresh window`, JSON.stringify(await q.evaluate(async () => [QuickPDF.S.tool, QuickPDF.S.activeSig, QuickPDF.S.sigs.items.map((i) => i.id), document.activeElement.id, [...document.querySelectorAll('dialog[open]')].map((d) => d.id), await indexedDB.databases()]))); await q.close();
      await p.evaluate((id) => { for (const k of Object.keys(localStorage)) if (k.startsWith('fill')) localStorage.removeItem(k); const S = QuickPDF.S; S.sigs.items = S.sigs.items.filter((x) => x.id !== id); localStorage.setItem('quickpdf.signatures.v1', JSON.stringify(S.sigs)); }, two); }
    // S never comes up empty: no last one and no favourite on record (or ones that are gone) gives the first signature, like Space
    for (const [n, fav] of [['no favourite', null], ['a favourite that is gone', 'gone']]) for (const [kn, key] of [['S', 's'], ['Space', ' ']]) {
      await p.keyboard.press('Escape'); await p.evaluate((f) => { QuickPDF.forgetLastSig(); const S = QuickPDF.S; S.keepFav ??= S.sigs.fav; S.sigs.fav = f; S.activeSig = f; }, fav);
      await p.mouse.move(600, 400); await p.keyboard.press(key); await p.waitForTimeout(150);
      const got = await p.evaluate(() => [QuickPDF.S.tool, QuickPDF.S.activeSig === QuickPDF.S.sigs.items[0].id, QuickPDF.S.pages.some((q) => q.ghost)].join());
      check(got === 'signature,true,true', `${theme}: ${kn} with ${n} brings up the first signature`, got);
    }
    await p.evaluate(() => { QuickPDF.S.sigs.fav = QuickPDF.S.keepFav; });
    // S also right after using a number box, a colour or a tick box, which keep the keyboard
    for (const [n, sel, k] of [['thickness', '#i-width', 'r'], ['any colour', '#cur-color', 'p'], ['a tick box', '#ed-mark', 'v']]) {
      await p.keyboard.press('Escape'); await p.keyboard.press(k); await p.evaluate((q) => { if (q === '#ed-mark') { setThumbsShown(true); setSideTab('edits'); } }, sel); await p.focus(sel); if (sel === '#i-width') { await p.keyboard.press('Control+a'); await p.keyboard.type('3'); }
      await p.keyboard.press('s'); check((await active()).startsWith('signature'), `${theme}: S works right after ${n}`, await active());
    }
    await c.close();
  }
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

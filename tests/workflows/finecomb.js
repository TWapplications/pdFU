// Small things that were wrong once: an edits count that included comments already in the file, one huge page that made
// all the others open tiny, side tabs that didn't fit, a signature window that changed width, no way out of reading a
// redacted copy, long comments that opened at their end, and windows that didn't fit a small screen.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const F = OUT + 'finecomb.pdf';
execFileSync('python3', ['-c', `
import pymupdf as fitz
d=fitz.open()
for i,(w,h) in enumerate([(612,792),(612,792),(2384,3370)]):
    p=d.new_page(width=w,height=h)
    for k in range(30): p.insert_text((60,80+k*20),f'Line {k} of the words on page {i+1}, second floor',fontsize=12)
for k in range(12):
    a=d[0].add_text_annot((60+k*30,740),'A long comment that goes on. '*30 if k==0 else 'https://example.com/'+'verylongaddress'*20 if k==1 else 'ok'); a.set_info(title='Someone Else'); a.update()
d.set_toc([[1,f'Chapter {i}',1+i%3] for i in range(32)])
d.save('${F}')`]);
(async () => {
  const b = await chromium.launch(), errs = [];
  const start = async (w, h, dark) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', acceptDownloads: true });
    await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await require('./qpmsg')(p);
    await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', F); await p.waitForFunction(() => QuickPDF.S.pages.length === 3); await p.waitForTimeout(500); return p;
  };
  let p = await start(1366, 800);
  const n = () => p.evaluate(() => [$('#b-edits').hidden, $('#b-edits .n').textContent].join());
  check(await n() === 'true,0', 'comments that came with the file are not edits', await n());
  const z = await p.evaluate(() => { const r = S.pages[0].el.getBoundingClientRect(), v = $('#viewer').getBoundingClientRect(); return [S.zoom, r.left - v.left, v.left + $('#viewer').clientWidth - r.right].map((x) => +x.toFixed(2)); });
  check(z[0] > 1.2 && z[1] > 0 && Math.abs(z[1] - z[2]) < 20, 'a huge page doesn\'t make the others tiny, and page 1 is in the middle', z.join());
  await p.evaluate(() => { const it = S.items.find((i) => i.kind === 'note'); it.text += '!'; renderEdits(); });
  check(await n() === 'false,1', 'a comment you changed is an edit', await n());
  const strip = () => p.evaluate(() => { const box = $('#rail').getBoundingClientRect(), bs = [...document.querySelectorAll('#rail button:not([hidden])')].map((e) => e.getBoundingClientRect()), step = bs.slice(1, 5).map((r, i) => Math.round(r.top - bs[i].top));
    return (bs.every((r, i) => r.left >= box.left && r.right <= box.right && r.bottom <= box.bottom && (!i || r.top >= bs[i - 1].bottom)) && new Set(step).size === 1) + ' ' + step.join(); });
  for (const t of ['pages', 'notes', 'bm', 'edits', 'att']) { await p.evaluate((t) => { setSideTab(t); setThumbsShown(true); }, t); await p.waitForTimeout(120); const r = await strip(); check(r.startsWith('true'), `the strip's icons are evenly spaced with ${t} open`, r); }
  await p.evaluate(() => openNotePop(S.items.find((i) => i.kind === 'note'))).catch(() => {});
  const top = await p.evaluate(() => $('#note-pop textarea')?.scrollTop ?? -1); check(top === 0, 'a long comment opens at its start', top);
  await p.keyboard.press('Escape');
  await p.click('#b-sign'); await p.click('#sig-menu [data-act=new]'); const w = () => p.evaluate(() => Math.round($('#dlg-sig').getBoundingClientRect().width)), w1 = await w();
  await p.click('#sig-tabs [data-mode=type]'); await p.fill('#sig-text', 'Alexandria Montgomery-Konstantinopoulos the Third'); await p.waitForTimeout(300); const w2 = await w();
  check(w1 === w2, 'the signature window keeps its width', w1 + ' ' + w2); await p.keyboard.press('Escape');
  // out of reading a redacted copy: the copy is still made, only without searchable words on that page
  await p.evaluate(() => { $('#dlg-sig').close?.(); S.items.push({ id: S.nextId++, kind: 'redact', page: 1, x: 60, y: 60, w: 300, h: 50, color: '#000000' }); renderAllAnnots(); });
  await p.evaluate(() => { new MutationObserver(() => { if (!$('#busy-stop').hidden) { window.sawStop = $('#busy-stop').textContent; $('#busy-stop').click(); } }).observe($('#busy-stop'), { attributes: true }); });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.evaluate(() => { $('#b-redacted').click(); })]); await dl.saveAs(OUT + 'finecomb_red.pdf');
  const words = execFileSync('python3', ['-c', `import pymupdf as fitz;d=fitz.open('${OUT}finecomb_red.pdf');print([len(p.get_text().split())>20 for p in d], len(d))`]).toString().trim();
  check(await p.evaluate(() => window.sawStop) === 'Skip reading' && words === '[True, False, True] 3', 'Skip reading still saves the redacted copy', words);
  await p.waitForTimeout(300); check(await p.evaluate(() => !$('#busy').classList.contains('on') && !OCR.running), 'and the window is free again');
  await p.context().close();
  p = await start(640, 540, true);
  const inside = (s) => p.evaluate((s) => { const r = $(s).getBoundingClientRect(), side = $('#side')?.getBoundingClientRect().left || innerWidth; return r.left >= 0 && r.right <= side + 1; }, s);
  await p.keyboard.press('Control+f'); await p.fill('#find input', 'words'); await p.waitForTimeout(500); check(await inside('#find'), 'small window: the find bar fits beside the pages'); await p.keyboard.press('Escape');
  await p.evaluate(() => { openProtect(); }); await p.waitForTimeout(200); check(await p.evaluate(() => $('#dlg-protect').scrollTop) === 0, 'small window: password settings open at the top'); await p.click('#pr-cancel');
  for (const [act, d, side, body] of [['hf', '#dlg-hf', '.hf-side', '.hf-body'], ['wm', '#dlg-wm', '.wm-side', '.wm-body']]) {
    await p.click('#b-more'); await p.click(`#more-menu [data-act="${act}"]`); await p.waitForTimeout(300);
    const r = await p.evaluate(([d, s, bd]) => { const box = $(d + ' ' + s).getBoundingClientRect(), o = [...$(d + ' ' + bd).querySelectorAll('input, select, button')].filter((e) => !e.closest(s) && e.offsetWidth).map((e) => e.getBoundingClientRect()); return o.length && o.every((r) => r.bottom <= box.top + 1 || r.right <= box.left + 1) && $(d).scrollWidth <= $(d).clientWidth + 1; }, [d, side, body]);
    check(r, `small window: ${act} keeps its preview clear of the controls`); await p.keyboard.press('Escape'); await p.waitForTimeout(150); }
  await p.setViewportSize({ width: 1100, height: 750 }); await p.click('#b-settings');
  for (const [t, k] of [['dark', 'night'], ['light', 'day']]) {
    const on = () => p.evaluate((k) => $(`.egg.${k}`).classList.contains('go'), k);
    await p.click(`#set-theme [data-theme=${t}]`); await p.waitForTimeout(600); const one = await on(); await p.dblclick(`#set-theme [data-theme=${t}]`); const two = await on();
    await p.waitForTimeout(3900); check(!one && two && !await on(), `${t}: he drops by on a double click only, and leaves again`); }
  // every one-out-of-a-few choice is the same switch: a track that shows against its window, the chosen one in colour, all alike
  { const odd = await p.evaluate(() => { const was = document.documentElement.className, bad = []; for (const th of ['light', 'dark']) { document.documentElement.className = th; const seen = new Set(); for (const g of document.querySelectorAll('.seg')) { const c = getComputedStyle(g), on = g.querySelector('button.on, input:checked + span'); if (c.backgroundColor === 'rgba(0, 0, 0, 0)') bad.push(th + ' no track ' + (g.id || g.textContent)); seen.add(c.backgroundColor + c.borderRadius); if (on && !on.closest('#ed-bar') && getComputedStyle(on).color !== 'rgb(255, 255, 255)') bad.push(th + ' chosen ' + on.textContent); } if (seen.size !== 1) bad.push(th + ' ' + [...seen].join(' / ')); } document.documentElement.className = was; const loose = [...document.querySelectorAll('#set-theme, #st-sizes, #sig-tabs, .lk-kind, #sn-panes, #bl-dir')].filter((e) => !e.matches('.seg')); return [...bad, ...loose.map((e) => 'not a switch: ' + e.id)].join('; '); }); check(!odd, 'every pick-one choice is the same switch', odd); }
  check(!errs.length, 'no errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

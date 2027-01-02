// The ? window: How to, Features and Shortcuts down the left (like Settings); the search box looks through everything (helpsearch.js);
// features open with a click; X, Esc and the ? key work.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 760 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.click('#b-help'); await p.waitForTimeout(300);
  check(await p.isVisible('#help .set-pane[data-pane="how"]') && await p.evaluate(() => document.activeElement.id === 'help-q'), 'opens on How to, ready to type');
  check(await p.evaluate(() => document.querySelector('#help .set-tab.on').textContent.trim() === 'How to' && [...document.querySelectorAll('#help .set-tab')].map((t) => t.textContent.trim()).join() === 'How to,Easy forms,Features,Shortcuts,About'), 'How to, Easy forms, Features, Shortcuts, About');
  const tiles = () => p.$$eval('#help .set-pane[data-pane=how] .h-t', (l) => l.filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.left), Math.round(r.top)]; }));
  const t0 = await tiles(); check(t0.length === 12, 'twelve titles', t0.length);
  await p.click('#help .h-t >> text=Sign a PDF'); await p.waitForTimeout(100); const t1 = await tiles(), steps = await p.evaluate(() => { const o = [...document.querySelectorAll('#help .h-how ol')].filter((e) => e.getClientRects().length), r = o[0].getBoundingClientRect(), g = document.querySelector('#help .h-hows').getBoundingClientRect(); return [o.length, Math.abs(r.width - g.width) < 2, Math.round(r.top)]; });
  check(steps[0] === 1 && steps[1] && t0.every((t, i) => t[1] === t1[i][1]) && t1[0][2] === t1[1][2] && t1[1][2] < steps[2] && steps[2] < t1[2][2], 'a click opens the steps right across, under that row; no title changes places', JSON.stringify(steps));
  await p.click('#help .h-t >> text=Fill in a form'); check(await p.$$eval('#help .h-how.on', (l) => l.map((e) => e.querySelector('.h-t').textContent).join()) === 'Fill in a form', 'one open at a time');
  await p.click('#help .h-t >> text=Fill in a form'); check(await p.$$eval('#help .h-how.on', (l) => l.length) === 0, 'clicked again: closed');
  const n = +(await p.textContent('#h-all')).match(/\d+/)[0]; await p.click('#h-all'); const cats = await p.$$eval('#help .h-cat button', (l) => l.map((b) => [b.getAttribute('aria-expanded'), +b.querySelector('em').textContent, b.getClientRects().length]));
  check(cats.length === 8 && cats.every((c) => c[0] === 'false' && c[2]) && cats.reduce((a, c) => a + c[1], 0) === n && n > 40 && !(await tiles()).length, 'Browse all: the categories, closed, with how many are in each', JSON.stringify(cats));
  await p.click('#help .h-cat button >> text=Drawings'); await p.click('#help .h-cat button >> text=Pages'); check((await tiles()).length === cats[2][1] + cats[3][1], 'two open at a time'); await p.click('#help .h-t >> text=Measure a drawing'); await p.click('#help .h-cat button >> text=Drawings'); check((await tiles()).length === cats[2][1] && !(await p.$('#help .h-hows .h-how.on')), 'closing one takes its open steps along');
  for (const b of await p.$$('#help .h-cat button[aria-expanded=false]')) await b.click(); check((await tiles()).length === n, 'all opened: every title', n); await p.click('#h-all'); check((await tiles()).length === 12, 'back to the twelve');
  await p.click('#help .set-tab[data-pane="keys"]'); await p.waitForTimeout(100);
  const keys = await p.$$eval('#help #keys-view .h-key', (r) => r.length);
  check(keys > 40, 'every shortcut listed', keys);
  await p.click('#help .set-tab[data-pane="feat"]'); await p.waitForTimeout(150);
  const f = p.locator('#help .h-feat', { hasText: 'Compare' }).first();
  check(!(await f.evaluate((d) => d.open)), 'Features start folded');
  await f.locator('summary').click(); await p.waitForTimeout(150);
  check(await f.evaluate((d) => d.open) && (await f.textContent()).includes('side by side'), 'a click opens one');
  // the collage under the tabs: down to the bottom, About on top of it, no scrolling because of it, hidden in a low window
  for (const [h, there] of [[760, true], [560, true], [440, false]]) { await p.setViewportSize({ width: 1280, height: h }); await p.waitForTimeout(100); const o = await p.evaluate(() => { const n = document.querySelector('#help .set-nav'), a = document.querySelector('#hp-art'), r = a.getBoundingClientRect(), tabs = [...n.querySelectorAll('.set-tab')], ab = tabs.at(-1).getBoundingClientRect(); return { there: getComputedStyle(a).visibility === 'visible', ok: [n.scrollHeight <= n.clientHeight, Math.abs(r.bottom - n.getBoundingClientRect().bottom) < 4, r.top >= tabs.at(-2).getBoundingClientRect().bottom, ab.width < 120, tabs.at(-1).contains(document.elementFromPoint(ab.left + ab.width / 2, ab.top + ab.height / 2))].join() }; }); check(o.there === there && o.ok === 'true,true,true,true,true', `the collage, window ${h} high`, JSON.stringify(o)); }
  await p.setViewportSize({ width: 1280, height: 760 });
  // the Easy forms page: every title, in groups, one open at a time; the ? in Easy forms opens it
  await p.click('#help .set-tab[data-pane="easy"]'); await p.waitForTimeout(150); const ef = await p.$$eval('#h-ef .h-t', (l) => l.filter((e) => e.getClientRects().length).length); check(ef > 30 && await p.$$eval('#h-ef h4.h-cat', (l) => l.length) === 4, 'Easy forms has its own page', ef);
  await p.click('#h-ef .h-t >> text=Make a choice open more boxes'); check(await p.$$eval('#h-ef ol', (l) => l.filter((e) => e.getClientRects().length).map((e) => /3rd party/.test(e.textContent)).join()) === 'true', 'a click opens its steps'); await p.click('#help-close');
  await p.click('#b-easy'); await p.waitForSelector('#ef [data-a=help]'); await p.click('#help .set-tab[data-pane="keys"]', { force: true, timeout: 500 }).catch(() => {}); await p.click('#ef [data-a=help]'); await p.waitForTimeout(150); check(await p.isVisible('#h-ef'), 'the ? in Easy forms opens it'); await p.fill('#help-q', 'third party charges'); await p.waitForTimeout(200); check(/^Easy forms: Make a choice/.test(await p.textContent('#h-res .h-how.on .h-t')), 'the search finds them too', await p.textContent('#h-res .h-how.on .h-t')); await p.fill('#help-q', ''); await p.click('#help-close'); await p.click('#ef [data-a=close]'); await p.click('#b-help');
  // search across all three
  await p.fill('#help-q', 'redact'); await p.waitForTimeout(200);
  const vis = await p.evaluate(() => [...document.querySelectorAll('#help .h-item')].filter((e) => e.getClientRects().length || e.firstElementChild.getClientRects().length).map((e) => e.className.split(' ')[0]));
  check(vis[0] === 'h-how' && ['h-key', 'h-feat', 'h-btn'].every((k) => vis.includes(k)) && vis.length < 16, 'search: the how-to first, then features, buttons and shortcuts', vis.join(','));
  check(await p.evaluate(() => document.querySelectorAll('#h-res .h-how.on').length === 1 && document.querySelector('#h-res .h-how.on ol').getClientRects().length === 1), 'the best how-to with its steps open');
  await p.fill('#help-q', 'zzqx'); await p.waitForTimeout(200);
  check(await p.isVisible('#help .h-none') && await p.isVisible('#help .h-puz'), 'nothing found says so, with the puzzled page');
  await p.click('#help .h-try button >> text=Combine PDFs'); check(await p.isVisible('#h-res ol >> text=Add pages'), 'and its suggestions work');
  await p.click('#help .set-tab[data-pane="keys"]'); await p.waitForTimeout(150);
  check(await p.inputValue('#help-q') === '' && await p.isVisible('#help .set-pane[data-pane="keys"]'), 'clicking a page clears the search');
  await p.click('#help .set-tab[data-pane="about"]'); await p.waitForTimeout(150);
  check(await p.isVisible('#help .set-abt >> text=Version'), 'About: the version, as in Settings');
  await p.click('#help-close'); await p.waitForTimeout(150);
  check(!(await p.evaluate(() => document.querySelector('#help').open)), 'the X closes it');
  await p.keyboard.press('?'); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.querySelector('#help').open), 'the ? key opens it');
  await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  check(!(await p.evaluate(() => document.querySelector('#help').open)), 'Esc closes it');
  // the mug on both About pages: clicked, it falls over and he glares; up again next time
  for (const d of ['help', 'dlg-settings']) {
    const show = () => p.evaluate((d) => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); if (d === 'help') document.querySelector('#help').showModal(); else openSettings(); document.querySelector(`#${d} .set-tab-about`).click(); }, d), st = () => p.evaluate((d) => { const g = (x) => getComputedStyle(document.querySelector(`#${d} .ab-art ${x}`)); return [g('.tip').rotate === '90deg', +g('.pud').opacity > .9, g('.fm').visibility === 'visible' && g('.fn').visibility === 'hidden'].join(); }, d);
    await p.setViewportSize({ width: 1280, height: 760 }); await show(); await p.waitForTimeout(200); const a = await st(); await p.click(`#${d} .ab-art .fade .tip`, { position: { x: 45, y: 30 } }); await p.waitForTimeout(1300); const m = await st(); await p.waitForTimeout(3300); const z = await st(); await show(); await p.waitForTimeout(500); const n = await st();
    check([a, m, z, n].join(' ') === 'false,false,false true,true,true true,true,false false,false,false', `${d}: the mug falls over, he is annoyed, and it is up again next time`, [a, m, z, n].join(' '));
  }
  // the drawing on both About pages: along the bottom, clear of the words, no scrolling because of it
  for (const [d, h] of [['help', 760], ['help', 540], ['dlg-settings', 760], ['dlg-settings', 540]]) { await p.setViewportSize({ width: 1280, height: h }); const o = await p.evaluate((d) => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); if (d === 'help') document.querySelector('#help').showModal(); else openSettings(); document.querySelector(`#${d} .set-tab-about`).click(); const m = document.querySelector(`#${d} .set-main`), r = m.querySelector('.ab-art').getBoundingClientRect(), c = m.querySelector('.set-abt-copy').getBoundingClientRect(); return [r.top >= c.bottom, Math.abs(r.bottom - m.getBoundingClientRect().bottom) < 2, m.scrollHeight <= m.clientHeight, m.querySelectorAll('.ab-art svg path').length > 40].join(); }, d); check(o === 'true,true,true,true', `the drawing on About, ${d} in a window ${h} high`, o); }
  await p.setViewportSize({ width: 1280, height: 760 });
  // Settings has one too
  await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); openSettings(); }); await p.waitForTimeout(100);
  check(await p.evaluate(() => { const n = document.querySelector('#dlg-settings .set-nav'), r = document.querySelector('#st-art').getBoundingClientRect(), tabs = [...n.querySelectorAll('.set-tab')], ab = tabs.at(-1).getBoundingClientRect(); return n.scrollHeight <= n.clientHeight && Math.abs(r.bottom - n.getBoundingClientRect().bottom) < 4 && r.top >= tabs.at(-2).getBoundingClientRect().bottom && tabs.at(-1).contains(document.elementFromPoint(ab.left + ab.width / 2, ab.top + ab.height / 2)); }), 'the collage in Settings');
  // after a restart both open on their first page; before that they stay where they were
  { const on = () => p.evaluate(() => ['help', 'dlg-settings'].map((d) => { const t = [...document.querySelectorAll(`#${d} .set-tab`)]; return t.findIndex((x) => x.classList.contains('on')); }).join());
    await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((x) => x.close()); for (const d of ['help', 'dlg-settings']) document.querySelectorAll(`#${d} .set-tab`)[2].click(); });
    const a = await on(); await p.reload(); await p.waitForFunction(() => window.QuickPDF); const z = await on(); check(a === '2,2' && z === '0,0', 'after a restart, Help and Settings start on their first page', a + ' ' + z); }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

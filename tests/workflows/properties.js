// Properties (bottom bar, File menu) and the Attached tab: what they show, changing and clearing the details, attaching,
// saving a copy, taking out, undo, page changes, saving and reopening, and a redacted copy that keeps none of it.
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'); const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; }; const FX = (n) => path.join(__dirname, 'fixtures', n);
(async () => { const b = await chromium.launch();
  await Promise.all(['light', 'dark'].map(async (theme) => {
    const c = await b.newContext({ viewport: { width: 1300, height: 860 }, acceptDownloads: true }), p = await c.newPage(); p.on('pageerror', (e) => check(false, 'page error', e.message)); await c.addInitScript((t) => { localStorage.setItem('quickpdf-theme', t); delete window.showSaveFilePicker; delete Window.prototype.showSaveFilePicker; }, theme);
    const shot = (n) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/pp_${theme}_${n}.png` }) : null), T = (n) => `${theme}: ${n}`;
    const open = async (f) => { await p.evaluate(async () => { clearTimeout(DRAFT.timer); S.dirty = false; await dropDraft(); }).catch(() => {}); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(600); };
    const build = async (o) => Buffer.from(await p.evaluate(async (o) => { const u = await buildPdf(o); let s = ''; for (let i = 0; i < u.length; i += 30000) s += String.fromCharCode(...u.subarray(i, i + 30000)); return btoa(s); }, o || {}), 'base64');
    const at = path.join(process.env.QP_OUT || path.join(__dirname, 'out'), `props-${theme}.pdf`); fs.mkdirSync(path.dirname(at), { recursive: true });
    const idle = () => p.waitForFunction(() => !document.querySelector('#busy').classList.contains('on')).then(() => p.waitForTimeout(250)), names = () => p.evaluate(async () => [...((await S.pdf.getAttachments()) || new Map()).values()].map((v) => v.filename).join());
    await open(FX('five.pdf')); await p.evaluate(() => { snapshot(); for (const k of ['rect', 'rect', 'ellipse']) S.items.push({ id: S.nextId++, kind: k, page: 0, x: 80, y: 80, w: 60, h: 40, color: '#e53935', width: 2 }); changed(); });
    await p.click('#b-props'); await p.waitForSelector('#dlg-props[open]');
    check(/5 · .*, portrait/.test(await p.innerText('#pp-file')) && /^3 edits: 2 \w+, 1 \w+ · 3 not saved yet$/.test(await p.innerText('#pp-edits')) && await p.isDisabled('#pp-ok') && await p.isHidden('#pp-where'), T('it says what the file is, and what was added'), (await p.innerText('#pp-file') + ' | ' + await p.innerText('#pp-edits')).replace(/\n/g, ' '));
    await p.fill('#pp-title', 'Łódź caliper "check"'); await p.fill('#pp-author', 'Sam Lee'); await p.fill('#pp-keys', 'a, b'); await shot('props'); await p.click('#pp-ok'); await idle();
    // attach a spreadsheet twice (one name), and a PDF
    await p.click('#side-tabs [data-side=att]'); await p.waitForTimeout(200); await shot('none'); const data = Buffer.from('1,2,3\n'.repeat(400));
    const put = async (l) => { await p.setInputFiles('#att-file', l); await p.waitForTimeout(100); await idle(); };
    await put([{ name: 'Measurements.xlsx', mimeType: 'application/vnd.ms-excel', buffer: data }, { name: 'Drawing.pdf', mimeType: 'application/pdf', buffer: fs.readFileSync(FX('five.pdf')) }]); await put([{ name: 'Measurements.xlsx', mimeType: '', buffer: Buffer.from('other') }]); await p.waitForTimeout(300); await shot('att');
    check(await names() === 'Drawing.pdf,Measurements (2).xlsx,Measurements.xlsx' && await p.innerText('#att-count') === '3' && /2 KB/.test(await p.innerText('#att-list')), T('three files attached'), await names());
    check(await p.evaluate(() => S.items.length) === 3, T('the markups are still there'));
    // dropped on the panel: attached, also a PDF, and no new tab. Dropped on the page it still opens
    const drag = (sel, types, name) => p.evaluate(async ([sel, types, name]) => { const d = new DataTransfer(); d.items.add(new File([await (await fetch(location.href)).arrayBuffer().then(() => S.baseBytes)], name, { type: 'application/pdf' })); for (const t of types) document.querySelector(sel).dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: d })); }, [sel, types, name]);
    await drag('#att-drop', ['dragenter', 'dragover'], 'Dropped.pdf'); await shot('drag'); check(await p.evaluate(() => document.body.classList.contains('att-over')), T('dragging over the panel: it lights up'));
    await drag('#att-drop', ['drop'], 'Dropped.pdf'); await p.waitForTimeout(150); await idle(); check((await names()).includes('Dropped.pdf') && await p.locator('.tab').count() === 1 && !(await p.evaluate(() => document.body.matches('.att-over, .dragover'))), T('dropped there: attached, no new tab'), await names());
    await p.keyboard.press('Control+z'); await p.waitForTimeout(150); await idle(); check(!(await names()).includes('Dropped'), T('Ctrl+Z takes it out'), await names());
    let f = await build(); fs.writeFileSync(at, f); await open(at);
    check(await names() === 'Drawing.pdf,Measurements (2).xlsx,Measurements.xlsx' && await p.innerText('#att-count') === '3', T('saved and reopened: still attached'), await names());
    await p.click('#b-file'); await p.click('#b-props2'); await p.waitForSelector('#dlg-props[open]'); check(await p.inputValue('#pp-title') === 'Łódź caliper "check"' && await p.inputValue('#pp-author') === 'Sam Lee', T('and the details, from the File menu'), await p.inputValue('#pp-title')); await p.keyboard.press('Escape');
    // a copy of one, as it was; a PDF opens in a tab
    await p.evaluate(() => { setSideTab('att'); setThumbsShown(true); }); await p.waitForTimeout(200); const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('.att', { hasText: 'Measurements.xlsx' }).locator('.att-go').click()]); check(dl.suggestedFilename() === 'Measurements.xlsx' && fs.readFileSync(await dl.path()).equals(data), T('a saved copy is the same file'));
    // pages arranged: they stay. Taken out: gone from the file, and Ctrl+Z
    await p.evaluate(() => rebuildPages([1, 0, 2].map((i) => ({ src: 'doc', i, rot: 0 })), 0)); await idle(); check((await names()).split(',').length === 3, T('they stay when pages are arranged'), await names());
    await p.evaluate(() => { setSideTab('att'); setThumbsShown(true); }); await p.locator('.att', { hasText: 'Measurements.xlsx' }).locator('[data-do=del]').click(); await idle(); check(await names() === 'Drawing.pdf,Measurements (2).xlsx' && !(await p.evaluate((n) => new TextDecoder('latin1').decode(S.baseBytes).includes(`/Size ${n} `), data.length)), T('taken out'), await names());
    await p.keyboard.press('Control+z'); await idle(); check((await names()).split(',').length === 3, T('Ctrl+Z puts it back'), await names());
    // a redacted copy: no attached files, no details
    fs.writeFileSync(at, await build({ redacted: true })); const red = await p.evaluate(async (b64) => { const d = await S.pdfjs.getDocument(docParams(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0)))).promise; return [await d.getAttachments(), (await d.getMetadata()).info.Author || null]; }, fs.readFileSync(at).toString('base64')); check(JSON.stringify(red) === '[null,null]', T('a redacted copy keeps none of it'), JSON.stringify(red));
    await p.locator('.att', { hasText: 'Drawing.pdf' }).locator('.att-go').click(); await p.waitForFunction(() => S.fileName === 'Drawing.pdf' && S.pages.length === 5, null, { timeout: 8000 }).catch(() => {}); check(await p.evaluate(() => S.fileName + S.list.length) === 'Drawing.pdf2', T('an attached PDF opens in a tab'));
    // clear them all
    await p.click('#b-props'); await p.fill('#pp-title', 'x'); await p.click('#pp-clear'); check(await p.inputValue('#pp-title') === '', T('Clear them all')); await p.click('#pp-pass'); await p.waitForSelector('#dlg-protect[open]'); check(true, T('Add password opens its window'));
    await c.close(); }));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0); })();

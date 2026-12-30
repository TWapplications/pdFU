// More > Tables to Excel: the tables on the pages, as an Excel file. fixtures/tables.pdf and tables.json come from tables_fixture.py
const { chromium } = require('playwright'); const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const truth = JSON.parse(fs.readFileSync(SP + 'tables.json', 'utf8'));
// the file as Excel reads it: sheet names, and each cell's kind, value and number format
const PY = `import sys, json, zipfile, xml.etree.ElementTree as E
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
n = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}; [E.fromstring(z.read(f)) for f in z.namelist()]
st = E.fromstring(z.read('xl/styles.xml')); f = {q.get('numFmtId'): q.get('formatCode') for q in st.iterfind('.//m:numFmt', n)}; xf = [f.get(q.get('numFmtId'), '') for q in st.find('m:cellXfs', n)]
out = []
for i, s in enumerate(E.fromstring(z.read('xl/workbook.xml')).iterfind('.//m:sheet', n)):
    d = E.fromstring(z.read('xl/worksheets/sheet%d.xml' % (i + 1))); c = {}
    for q in d.iterfind('.//m:c', n):
        t, v = q.find('.//m:t', n), q.find('m:v', n); c[q.get('r')] = [t.text if t is not None else float(v.text) if v is not None else None, xf[int(q.get('s', 0))]]
    out.append([s.get('name'), c, [m.get('ref') for m in d.iterfind('.//m:mergeCell', n)]])
print(json.dumps(out))`;
const read = (f) => JSON.parse(execFileSync('python3', ['-c', PY, f]).toString());
(async () => {
  const b = await chromium.launch(), errs = [], cx = await b.newContext({ viewport: { width: 1200, height: 800 }, acceptDownloads: true }); await cx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const p = await cx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }));
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const open = async (f, n) => { await p.setInputFiles('#file-input', f); await p.waitForFunction((n) => S.pages.length === n && S.pages[0].base, n); await p.waitForTimeout(300); };
  await open(SP + 'tables.pdf', 12);
  const got = await p.evaluate(async () => { const o = []; for (const pg of S.pages) o.push((await pageTables(pg)).map((t) => t.rows.map((r) => r.map((c) => c && c.t)))); return o; });
  truth.forEach((t, i) => { const w = JSON.stringify(t.map((x) => x.rows)), g = JSON.stringify(got[i]); check(w === g, `page ${i + 1}: ${t.length ? t.length + ' table' + (t.length > 1 ? 's' : '') : 'no table'}`, w === g ? '' : g.slice(0, 500)); });

  const rows = () => p.$$eval('.tb-row b', (l) => l.map((x) => x.textContent).join()), ready = (n) => p.waitForFunction((n) => !TB.busy && TB.list.length === n, n, { timeout: 60000 });
  const save = async (f) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#tb-ok')]); await d.saveAs(OUT + f); return read(OUT + f); };
  await p.click('#b-more'); await p.click('#more-menu [data-act=tables]'); await ready(1); check(await rows() === 'Page 1' && await p.isHidden('#tb-one'), 'this page', await rows());
  await p.click('#tb-pages [value=all]'); await ready(11); check(await rows() === 'Page 1,Page 2,Page 3,Page 4,Pages 6-7,Page 8,Page 9,Page 10,Page 11,Page 11,Page 12', 'all pages; the one that goes on over the page is one table', await rows());
  let x = await save('tables.xlsx'); const at = (n, c) => (x.find((s) => s[0] === n) || [0, {}])[1][c] || [];
  check(x.length === 11 && x[8][0] === 'Page 11' && x[9][0] === 'Page 11 (2)', 'a sheet for each', x.map((s) => s[0]).join());
  check(at('Page 1', 'D3').join('|') === '1250|#,##0.00' && at('Page 1', 'A5')[0] === '00123' && x[0][2].join() === 'A1:D1', 'numbers, a code with zeros as it is, the title across', JSON.stringify([at('Page 1', 'D3'), at('Page 1', 'A5'), x[0][2]]));
  check(at('Pages 6-7', 'B2').join('|') === '46082|yyyy-mm-dd' && at('Pages 6-7', 'D51')[0] === 701.25 && !at('Pages 6-7', 'A52').length, 'dates, amounts, the heading once', JSON.stringify([at('Pages 6-7', 'B2'), at('Pages 6-7', 'D51')]));
  check([at('Page 12', 'B2')[0], at('Page 12', 'B3')[0], at('Page 12', 'B4')[0], at('Page 12', 'C2')[0], at('Page 12', 'D2')[0], at('Page 3', 'B6')[0]].join() === '-1204.5,-330,-45.1,0.125,1250,-640000' && at('Page 12', 'A4')[0] === 'Card 4111 1111 1111 1111', 'minus, brackets, percent, euros');
  const nums = await p.evaluate(() => ['1,234', '1,23', '3-4', '1/2', '03/04/2026', 'March 3, 2026', '2026-13-01', '$ (5.00)', '-', '.5', '555-1234', '1.2.3', '12345678901234567', '(3)', '5 lb'].map((t) => { const n = cellNumber(t); return n ? n.v : '~'; }).join());
  check(nums === '1234,~,~,~,~,46084,~,-5,~,0.5,~,~,~,-3,~', 'only sure numbers and dates', nums);

  await p.evaluate(() => openTables()); await ready(1); await p.click('#tb-pages [value=all]'); await ready(11); await p.click('.tb-row:nth-child(1) input'); await p.click('#tb-one span:text("All on one sheet")');
  check(await p.textContent('#tb-ok') === 'Save 10 tables…', 'one left out', await p.textContent('#tb-ok')); x = await save('tables1.xlsx'); check(x.length === 1 && x[0][1].A1[0] === 'Qty' && x[0][1].B8[0] === 2026, 'all on one sheet, an empty row between', JSON.stringify([x.length, x[0][1].A1, x[0][1].B8]));

  // words added, changed and hidden on the page; copy
  await p.evaluate(() => { const f = (o) => S.items.push({ id: S.nextId++, page: 7, color: '#000000', ...o }); f({ kind: 'text', x: 470, y: 101, text: '77', size: 9, w: 0 }); f({ kind: 'redact', x: 62, y: 118, w: 60, h: 14 }); changed(); goToPage(7); }); await p.waitForTimeout(300);
  await p.evaluate(() => openTables()); await ready(1); const v = await p.$$eval('#tb-view tr', (l) => l.slice(1, 3).map((r) => [...r.cells].map((c) => c.textContent).join('|')).join('/')); check(v === 'Belt 40|OK|12|77/|Low|1|20', 'words added count, hidden ones are left out', v);
  await p.click('#tb-copy'); await p.waitForTimeout(200); const clip = await p.evaluate(() => navigator.clipboard.readText()); check(clip.replace(/\r/g, '').startsWith('Part\tStatus\tOn hand\tOrdered\nBelt 40\tOK\t12\t77\n'), 'copy, for a sheet that is open', JSON.stringify(clip.slice(0, 60)));

  // a box round something that isn't found by itself
  const drag = async (i, a, c) => { const r = await p.evaluate((i) => { const q = S.pages[i].el.getBoundingClientRect(); return [q.left, q.top, S.zoom]; }, i), P = (x, y) => [r[0] + x * r[2], r[1] + y * r[2]]; await p.mouse.move(...P(...a)); await p.mouse.down(); await p.mouse.move(...P((a[0] + c[0]) / 2, c[1]), { steps: 3 }); await p.mouse.move(...P(...c), { steps: 3 }); await p.mouse.up(); };
  await p.evaluate(() => goToPage(4)); await p.waitForTimeout(400); await p.evaluate(() => openTables()); await p.waitForFunction(() => !TB.busy); check(/No table found/.test(await p.textContent('#tb-msg')) && await p.isDisabled('#tb-ok') && await p.isHidden('#tb-read'), 'no table: says so');
  await p.click('#tb-draw'); await p.keyboard.press('Escape'); check(await p.isVisible('#dlg-tables') && !(await p.evaluate(() => TB.pick)), 'Esc goes back');
  await p.click('#tb-draw'); await drag(4, [62, 298], [500, 360]); await ready(1); check(await p.evaluate(() => TB.list[0].rows.map((r) => r.map((c) => c.t).join('|'))[1]) === '2.|Call the dispatcher|Gate 4', 'a box round it takes it');
  check(!(await p.evaluate(() => S.pages.some((g) => g.preview))), 'the box is gone from the page'); await p.click('#tb-cancel');

  // a scan is read in the window; the PDF stays as it is
  const png = execFileSync('pdftoppm', ['-r', 200, '-f', 1, '-l', 1, '-png', SP + 'tables.pdf']); fs.writeFileSync(OUT + 'tablescan.png', png);
  await p.setInputFiles('#file-input', OUT + 'tablescan.png'); await p.waitForFunction(() => S.pages.length === 1 && S.pages[0].base); await p.waitForTimeout(500); const undo = await p.evaluate(() => S.undo.length);
  await p.evaluate(() => openTables()); await p.waitForFunction(() => !TB.busy); check(/scan/.test(await p.textContent('#tb-msg')), 'a scan: says so', await p.textContent('#tb-msg')); await p.click('#tb-read'); await p.waitForFunction(() => /Reading page 1/.test(document.querySelector('#tb-busy').textContent), null, { timeout: 30000 }); check(await p.isVisible('#tb-busy') && await p.isHidden('#tb-this'), 'says what it is doing, no page choice for one page'); await ready(1);
  const s = await p.evaluate(() => TB.list[0].rows.map((r) => r.map((c) => c && c.t))); check(JSON.stringify(s.slice(0, 2)) === JSON.stringify(truth[0][0].rows.slice(0, 2)) && s.length === 6 && s[2][3] === '1,250.00', 'its table is read', JSON.stringify(s).slice(0, 300)); check(await p.evaluate(() => S.undo.length) === undo, 'the PDF is as it was');
  if (process.env.QP_SHOTS) for (const [w, h] of [[1200, 800], [560, 700], [1100, 480]]) for (const t of ['light', 'dark']) { await p.setViewportSize({ width: w, height: h }); await p.evaluate((t) => { document.documentElement.classList.remove('light', 'dark'); document.documentElement.classList.add(t); }, t); await p.screenshot({ path: `${process.env.QP_SHOTS}/tables-${w}-${t}.png` }); }
  // tick boxes: drawn squares, a form's own, on a page and in a picture of it
  for (const f of ['ticks.pdf', 'ticks_scan.pdf']) {
    await open(SP + f, 1); const g = await p.evaluate(async (scan) => { if (scan) await readScans([0], () => {}); const t = (l) => l.map((x) => x.rows.map((r) => r.map((c) => c?.t).join('|')).join('/')); return [t(await pageTables(S.pages[0])), t(await pageTables(S.pages[0], { x: 55, y: 232, w: 400, h: 24 }))]; }, f.includes('scan'));
    check(g[0][0] === 'Code|Check|Yes|No/1|Mill test reports included|☑|☐/2|Welds looked at|☐|☑/3|Paint|☑|☐/4|Labels|☐|☐' && g[0][1] === 'Part|Checked|Weight/Beam|☑|120/Plate|☐|45/Bolt|☑|2' && /yes ☐ no ☑$/.test(g[1][0]), `${f}: tick boxes, ticked or not`, JSON.stringify(g));
    if (!f.includes('scan')) { check(g[0][2] === 'Item|Received|Count/Gloves|☑|6/Helmets|☐|2/Vests|☑|9' && g[0].length === 3, 'a form\'s tick boxes', g[0][2]);
      check(await p.evaluate(async () => { S.items.push({ id: 900, page: 0, kind: 'check', x: 200, y: 336, w: 12, h: 12, color: '#000000', width: 2 }); const t = (await pageTables(S.pages[0]))[1].rows[2].map((c) => c.t).join('|'); S.items.pop(); return t; }) === 'Plate|☑|45', 'and one ticked here with a check mark'); }
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.message.slice(0, 600)); process.exit(1); });

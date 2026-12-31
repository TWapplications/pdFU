// Ctrl+B / I / U work like a word processor in a text box: with nothing selected they set the style of the next
// words typed, with words selected they change just those words. A selected (not open) text box changes as a whole.
// The mixed styles show on the page, save into the PDF (real bold / italic fonts) and come back on reopening.
// With no text box in play, Ctrl+B still adds a bookmark.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/';
fs.mkdirSync(OUT, { recursive: true });
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
const py = (code, f) => execFileSync('python3', ['-c', code, f]).toString();
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const open = async (f) => { await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(800); };
  await open(SP + 'five.pdf');
  const item = () => p.evaluate(() => { const i = QuickPDF.S.items.find((x) => x.kind === 'text'); return i && { text: i.text, runs: i.runs || null, b: !!i.font?.bold }; });
  const fmt = (runs) => (runs || []).map((r) => (r.b ? 'B' : '') + (r.i ? 'I' : '') + (r.u ? 'U' : '') + ':' + JSON.stringify(r.t)).join(' ');
  const bms = () => p.evaluate(() => JSON.stringify(QuickPDF.S.bm || []).split('"id"').length - 1);
  const on = (k) => p.evaluate((k) => document.getElementById('f-' + k).classList.contains('on'), k);
  const bm0 = await bms();
  const r = await p.locator('.page').first().boundingBox();

  console.log('== the next words typed');
  await p.evaluate(() => QuickPDF.setTool('text'));
  await p.mouse.click(r.x + 120, r.y + 120);
  await p.keyboard.type('Hello ');
  await p.keyboard.press('Control+b'); await p.waitForTimeout(100);
  check(await on('bold'), 'Ctrl+B lights up B');
  await p.keyboard.type('bold');
  await p.keyboard.press('Control+b'); await p.keyboard.type(' plain');
  await p.keyboard.press('Enter'); await p.keyboard.type('second ');
  await p.keyboard.press('Control+i'); await p.keyboard.type('line');
  check(await p.evaluate(() => document.activeElement === QuickPDF.S.editor?.ta), 'the text box keeps focus');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  let it = await item();
  check(it?.text === 'Hello bold plain\nsecond line', 'the words are all there, on two lines, with no stray letters', JSON.stringify(it?.text));
  check(fmt(it?.runs) === ':"Hello " B:"bold" :" plain\\nsecond " I:"line"', 'only "bold" is bold and only "line" is italic', fmt(it?.runs));
  check(await bms() === bm0, 'Ctrl+B while typing adds no bookmark');
  const svg = await p.evaluate(() => [...document.querySelectorAll('.page svg')].map((s) => s.innerHTML).join(''));
  check(/<tspan font-weight="bold">bold<\/tspan>/.test(svg) && /<tspan>Hello <\/tspan>/.test(svg), 'the page shows just that word in bold', (svg.match(/<text[^]*?<\/text>/) || [''])[0].slice(0, 300));

  console.log('== selected words');
  await p.evaluate(() => QuickPDF.setTool('select'));
  const xy = await p.evaluate(() => { const pg = QuickPDF.S.pages[0], i = QuickPDF.S.items.find((x) => x.kind === 'text'), rc = pg.el.getBoundingClientRect(), s = rc.width / pg.w; return [rc.left + (i.x + 4) * s, rc.top + (i.y + i.size * 0.6) * s]; });
  await p.mouse.dblclick(...xy); await p.waitForTimeout(300);
  check(await p.evaluate(() => !!QuickPDF.S.editor), 'double-click opens the box again');
  await p.keyboard.press('Control+Home'); await p.keyboard.press('Shift+End'); await p.waitForTimeout(100);
  await p.keyboard.press('Control+u'); await p.waitForTimeout(100);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  it = await item();
  check(fmt(it?.runs) === 'U:"Hello " BU:"bold" U:" plain" :"\\nsecond " I:"line"', 'Ctrl+U on the selected first line underlines just that line', fmt(it?.runs));
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
  it = await item();
  check(fmt(it?.runs) === ':"Hello " B:"bold" :" plain\\nsecond " I:"line"', 'Undo takes the underline off again', fmt(it?.runs));

  console.log('== saved and reopened');
  await p.evaluate(() => { QuickPDF.S.selected.clear(); });
  const dl = p.waitForEvent('download'); await p.keyboard.press('Control+s'); const f = OUT + 'fmtkeys.pdf'; await (await dl).saveAs(f);
  const fonts = py('import sys,pypdf;r=pypdf.PdfReader(sys.argv[1]);f=r.pages[0]["/Resources"]["/Font"];print(" ".join(sorted(str(f[k].get_object()["/BaseFont"]) for k in f)))', f);
  check(/Helvetica-Bold/.test(fonts) && /Helvetica-Oblique/.test(fonts) && /\/Helvetica\b/.test(fonts), 'the PDF uses Helvetica, Helvetica-Bold and Helvetica-Oblique', fonts.trim());
  const txt = py('import sys,pypdf;print(pypdf.PdfReader(sys.argv[1]).pages[0].extract_text())', f);
  check(/Hello\s*bold\s*plain/.test(txt) && /second\s*line/.test(txt), 'the saved words read in order', txt.replace(/\s+/g, ' ').slice(0, 80));
  await open(f);
  it = await item();
  check(fmt(it?.runs) === ':"Hello " B:"bold" :" plain\\nsecond " I:"line"', 'reopened: the mixed styles are still there', fmt(it?.runs));

  console.log('== a selected text box changes as a whole');
  await p.evaluate(() => { QuickPDF.setTool('select'); const i = QuickPDF.S.items.find((x) => x.kind === 'text'); QuickPDF.S.selected = new Set([i.id]); });
  await p.locator('#viewer').focus();
  await p.keyboard.press('Control+b'); await p.waitForTimeout(300);
  it = await item();
  check(it.runs.every((r) => r.b), 'Ctrl+B on a selected box makes all of it bold', fmt(it.runs));
  await p.keyboard.press('Control+b'); await p.waitForTimeout(300);
  it = await item();
  check(it.runs.every((r) => !r.b) && it.runs.some((r) => r.i), 'again: none of it bold, the italic word kept', fmt(it.runs));
  check(await bms() === bm0, 'no bookmark while a text box is selected');

  console.log('== nothing selected');
  await p.evaluate(() => { QuickPDF.S.selected.clear(); });
  await p.keyboard.press('Control+b'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check(await bms() === bm0 + 1, 'Ctrl+B adds a bookmark when no text box is in play');

  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

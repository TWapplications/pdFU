// File ▾ → New blank PDF: one empty page to paste pictures on (one, or several files copied in Explorer), arrange and
// save. With a file open and unsaved it is one more tab. The saved PDF has the page and the pictures.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process'); const fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const OUT = (process.env.QP_OUT || __dirname) + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = []; const check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d && !ok ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [];
  const ctx = await b.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true, locale: 'en-US' });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p);
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  const paste = (list) => p.evaluate(async (list) => {
    const dt = new DataTransfer();
    for (const [name, colour, w, h] of list) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, w, h);
      dt.items.add(new File([await new Promise((ok) => c.toBlob(ok, 'image/png'))], name, { type: 'image/png' }));
    }
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, list);
  const items = () => p.evaluate(() => QuickPDF.S.items.map((i) => [Math.round(i.x), Math.round(i.y), Math.round(i.w), Math.round(i.h)]));
  await p.click('#b-file'); await p.click('#b-blank'); await p.click('#bl-ok'); await p.waitForFunction(() => QuickPDF.S.pages.length === 1 && QuickPDF.S.fileName, null, { timeout: 15000 });
  const pg = await p.evaluate(() => ({ n: QuickPDF.S.fileName, w: QuickPDF.S.pages[0].w, h: QuickPDF.S.pages[0].h, dirty: QuickPDF.S.dirty, tab: document.querySelector('.tab.cur .nm').textContent }));
  check(pg.n === 'New document.pdf' && pg.w === 612 && pg.h === 792 && !pg.dirty && pg.tab === 'New document', 'from the start screen: one empty Letter page, nothing unsaved', JSON.stringify(pg));
  await p.waitForTimeout(2500); check(!(await p.evaluate(() => document.querySelector('#toast').classList.contains('on') && /scan/.test(document.querySelector('#toast').textContent))), 'nothing about it being a scan');
  await paste([['one.png', '#e53935', 200, 120]]); await p.waitForFunction(() => QuickPDF.S.items.length === 1);
  await paste([['two.png', '#1e88e5', 160, 160], ['three.png', '#43a047', 240, 100]]); await p.waitForFunction(() => QuickPDF.S.items.length === 3); await p.waitForTimeout(300);
  const at = await items();
  check(new Set(at.map(String)).size === 3 && await p.evaluate(() => QuickPDF.S.selected.size) === 2, 'one picture, then two at once: all on the page, the new ones picked', JSON.stringify(at));
  check(!(await p.isVisible('#g-style')), 'no colours offered for pictures');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(150); check((await items()).length === 1, 'one Ctrl+Z takes both back'); await p.keyboard.press('Control+y'); await p.waitForTimeout(150);
  await p.keyboard.press('Escape');
  const box = await p.locator('.page').first().boundingBox(), sc = box.width / 612, i = (await items())[2];
  await p.mouse.move(box.x + (i[0] + i[2] - 12) * sc, box.y + (i[1] + 12) * sc); await p.mouse.down(); await p.mouse.move(box.x + 480 * sc, box.y + 60 * sc, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
  const moved = await items(); check(moved[2][1] < i[1] - 50 && String(moved[1]) === String(at[1]), 'dragging moves just that one', JSON.stringify([at, moved]));
  const dl = p.waitForEvent('download', { timeout: 30000 }); await p.keyboard.press('Control+s'); const d = await dl, f = OUT + 'blank.pdf'; await d.saveAs(f);
  const r = execFileSync('python3', ['-c', 'import sys,pypdf;r=pypdf.PdfReader(sys.argv[1]);print(len(r.pages),len(r.pages[0].images))', f]).toString().trim();
  check(d.suggestedFilename().startsWith('New document') && r === '1 3', 'Ctrl+S asks for a name; the PDF has the page and all three pictures', d.suggestedFilename() + ' ' + r);
  await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.fileName === 'five.pdf'); await p.waitForTimeout(500);
  await paste([['four.png', '#fb8c00', 100, 100]]); await p.waitForFunction(() => QuickPDF.S.items.length === 1);
  await p.click('#b-file'); await p.click('#b-blank'); await p.click('#bl-ok'); await p.waitForFunction(() => /^New document/.test(QuickPDF.S.fileName)); await p.waitForTimeout(400);
  check(await p.evaluate(() => QuickPDF.S.list.length === 3 && !!QuickPDF.S.list[1].stash), 'with unsaved work open: a tab of its own, the work is kept');
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

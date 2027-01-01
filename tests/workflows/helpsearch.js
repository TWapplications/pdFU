// Help's search: everyday words find the right answer first, and every "Show me" points at the real button or setting.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/';
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const ASK = { rotate: 'Rotate or delete pages', 'how do i remove a page': 'Rotate or delete pages', 'how can I get rid of a page': 'Rotate or delete pages', merge: 'Combine PDFs', flatten: 'Send a copy nobody can change', 'black out': 'Hide private information for good', 'remove confidential information': 'Hide private information for good',
  'put my signature on a document': 'Sign a PDF', esign: 'Sign a PDF', 'sign a form': 'Sign a PDF', 'make this PDF smaller': 'Reduce the file size', unlock: 'Add or remove a password', pasword: 'Add or remove a password', 'edit text': 'Change text in a PDF', 'change text': 'Change text in a PDF', typo: 'Change text in a PDF',
  'change the order of pages': 'Change the order of pages', balloon: 'Number a drawing', measure: 'Measure a drawing', excel: 'Get a table into Excel', 'dark mode': 'Switch between light and dark', 'night mode': 'Switch between light and dark', 'insert image': 'Paste a picture or a screenshot', scan: 'Make a scan searchable', 'stop asking to save': 'Save without the "Save changes?" question',
  undo: 'Undo', crop: 'Crop or change the page size', 'page numbers': 'Add page numbers, a header or a footer', watermark: 'Add a watermark, like DRAFT or a logo', stamp: 'Add a stamp', comment: 'Leave a comment', 'sticky note': 'Leave a comment', email: 'Email a PDF', 'blank page': 'Add a blank page', screenshot: 'Paste a picture or a screenshot', 'my file crashed before saving': 'Get back work you did not save', 'export to jpg': 'Turn pages into pictures or text', arrow: 'Draw boxes, arrows and circles', 'print page 3': 'Print only some pages', 'find a word': 'Find a word', 'add up numbers': 'Add up totals in a form', mm: 'Measure a drawing', 'printer border': 'Print margins', 'black out a name': 'Hide private information for good', 'hide an address': 'Hide private information for good', 'remove phone number': 'Hide private information for good', 'fill in my name': 'Have your name and address filled in', 'my address': 'Have your name and address filled in', printer: 'Print only some pages', 'split a pdf': 'Split a PDF into multiple files', compare: 'Compare two versions', 'digital signature': 'Signed PDFs', certificate: 'Signed PDFs', highlight: 'Highlight, underline or cross out text', 'save as': 'Save as…' };
(async () => {
  const b = await chromium.launch(), errs = [];
  const go = async (width, pdf) => { const p = await b.newPage({ viewport: { width, height: 800 } }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF && window.PDFLib); if (pdf) { await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length === 5); await p.waitForTimeout(500); } return p; };
  const words = async () => {
    const p = await go(1280, false); await p.click('#b-help'); const bad = [];
    for (const [q, want] of Object.entries(ASK)) { await p.fill('#help-q', q); const got = await p.evaluate(() => { const e = document.querySelector('#h-res .h-item'); return e ? (e.querySelector('.h-t, summary, b') || e.lastElementChild).textContent : 'nothing'; }); if (got !== want) bad.push(`${q}: ${got}`); }
    check(!bad.length, `${Object.keys(ASK).length} everyday searches: the right answer on top`, bad.join(' | '));
    await p.keyboard.press('Escape'); check(await p.evaluate(() => $('#help').open && !$('#help-q').value && !$('#help').classList.contains('searching')), 'Esc empties the box'); await p.keyboard.press('Escape'); await p.waitForTimeout(100); check(!(await p.evaluate(() => $('#help').open)), 'and again closes Help');
    await p.keyboard.press('?'); check(await p.inputValue('#help-q') === '', 'the ? key opens it with nothing typed'); await p.close();
  };
  const bad = [], N = 7; let count = 0;
  const show = async (width, part) => {
    const p = await go(width, true), keys = await p.evaluate(() => helpButtons().map((b) => b.key)); count = keys.length;
    for (const k of keys.filter((_, i) => i % N === part)) {
      const tool = await p.evaluate(() => S.tool); let r;
      for (let n = 0; n < 2 && !r?.ok; n++) {         // (a busy computer can miss the ring, which goes by itself)
        if (n) await p.waitForTimeout(1500);
        await p.evaluate((k) => { const h = $('#help'); if (!h.open) h.showModal(); $('#h-res').replaceChildren(helpButtonRow({ name: 'x', where: 'x', key: k })); $('#h-res .h-show').click(); }, k);
        await p.waitForSelector('.showring.last', { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(80);
        r = await p.evaluate((k) => { const g = $('.showring.last')?.getBoundingClientRect(), t = $(SHOW[k].at)?.getBoundingClientRect(); return { ok: !!g && !!t && Math.abs(g.left + 4 - t.left) < 2 && Math.abs(g.top + 4 - t.top) < 2 && t.width > 0 && t.top >= 0 && t.bottom <= innerHeight, note: $('#shownote')?.textContent || '' }; }, k);
        await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.showring'), null, { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(300);
      }
      const after = await p.evaluate(() => [S.tool, ORG.on, !!$('dialog[open]')].join()); if (!r.ok || r.note) bad.push(width + ' ' + k + ' ' + r.note); if (after !== tool + ',false,false') bad.push(width + ' ' + k + ' left ' + after);
    }
    await p.close();
  };
  await Promise.all([words(), ...Array.from({ length: N }, (_, i) => show(i === 3 ? 700 : 1366, i))]);
  check(!bad.length && count > 95, `all ${count} buttons and settings: Show me rings the real one, and nothing stays open or changed`, bad.join(' | '));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });

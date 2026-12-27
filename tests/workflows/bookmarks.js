// Bookmarks go where you put them: at the words you selected, or the view as it was, also at the end of a page
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'marks.pdf'), g = path.join(OUT, 'marks-out.pdf');
  execFileSync('python3', ['-c', `
import fitz
d=fitz.open()
for i in range(4):
    p=d.new_page(); p.insert_text((72,80),f'Top of {i+1}',fontsize=20); p.insert_text((72,420),f'Middle of {i+1}',fontsize=20); p.insert_text((72,760),f'Bottom of {i+1}',fontsize=20)
d[2].set_rotation(90)
d.save(r'${f}')`]);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages?.length === 4 && document.querySelector('.textLayer span')); await p.waitForTimeout(500);
  const marks = () => p.evaluate(() => QuickPDF.S.bm.map((x) => `${x.title}|${x.page + 1}`).join(', '));
  const y = (t) => p.evaluate((t) => { const e = [...document.querySelectorAll('.textLayer span')].find((x) => x.textContent === t); return e ? Math.round(e.getBoundingClientRect().top - document.querySelector('#viewer').getBoundingClientRect().top) : null; }, t);
  const to = async (t, at) => { await p.evaluate(([t, at]) => { const i = +t.slice(-1) - 1, v = document.querySelector('#viewer'), e = document.querySelectorAll('.page')[i].getBoundingClientRect(), k = { T: 60, M: 400, B: 740 }[t[0]] / 842; v.scrollTop += e.top + e.height * k - v.getBoundingClientRect().top - at; }, [t, at]); await p.waitForFunction((t) => [...document.querySelectorAll('.textLayer span')].some((x) => x.textContent === t), t); await p.waitForTimeout(150); };
  const pick = (t) => p.evaluate((t) => { const e = [...document.querySelectorAll('.textLayer span')].find((x) => x.textContent === t), r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, t);
  // the end of page 1, with most of the window showing page 2
  await to('Bottom of 1', 200); await pick('Bottom of 1'); await p.keyboard.press('Control+b'); await p.waitForTimeout(200); check(await marks() === 'Bottom of 1|1', 'selected words near the end of page 1: page 1', await marks());
  await to('Middle of 4', 100); await p.click('#bm-tree .bm-row >> nth=0'); await p.waitForTimeout(200); const a = await y('Bottom of 1'); check(a >= 0 && a < 60, 'a click brings those words to the top', a + ' px');
  // nothing selected: the same view comes back
  await p.keyboard.press('Escape'); await p.evaluate(() => getSelection().removeAllRanges()); await to('Bottom of 2', 180); const was = await y('Bottom of 2'); await p.click('#bm-add'); await p.keyboard.type('Here'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  check(/Here\|2/.test(await marks()), 'nothing selected, near the end of page 2: page 2', await marks()); await to('Top of 1', 0); await p.click('#bm-tree .bm-row:has-text("Here")'); await p.waitForTimeout(200); check(Math.abs(await y('Bottom of 2') - was) < 12, 'the view comes back as it was', `${was} → ${await y('Bottom of 2')}`);
  check(await p.evaluate(() => document.querySelector('.bm-row.cur')?.textContent.includes('Here')), 'and it is the marked one');
  await to('Top of 4', 100); await p.waitForTimeout(200); await p.click('#bm-add'); await p.keyboard.press('Enter'); await p.waitForTimeout(100); check(/Page 4\|4/.test(await marks()), 'only a strip of the page before: the next page', await marks());
  await to('Middle of 1', 0); await p.waitForTimeout(300); await to('Middle of 2', 0); await p.waitForTimeout(300); check(await p.evaluate(() => document.querySelector('.bm-row.cur')?.textContent.includes('Bottom of 1')), 'scrolling marks the section you are in');
  await p.evaluate(async () => { const b = await buildPdf({}); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }).then((s) => fs.writeFileSync(g, Buffer.from(s, 'base64')));
  const o = execFileSync('python3', ['-c', `import fitz; print([(t,p) for l,t,p in fitz.open(r'${g}').get_toc()])`]).toString().trim(); check(o === "[('Bottom of 1', 1), ('Here', 2), ('Page 4', 4)]", 'saved, other readers go to the same pages', o);
  // the how-to: its blue names lead there, also with the side panel hidden
  for (const hidden of [false, true]) {
    if (hidden) await p.evaluate(() => { document.querySelector('#side-tabs [data-side=pages]').click(); document.querySelector('#nav-thumbs').click(); });
    await p.evaluate(() => { document.querySelector('#help').showModal(); document.querySelector('#help .set-tab[data-pane=how]').click(); document.querySelector('#help .bw[data-show=bmadd]').click(); });
    const ok = await p.waitForFunction(() => { const r = document.querySelector('.showring.last')?.getBoundingClientRect(), a = document.querySelector('#bm-add').getBoundingClientRect(); return r && a.width && Math.abs(r.left - a.left) < 8 && Math.abs(r.top - a.top) < 8; }, null, { timeout: 9000 }).then(() => true, () => false);
    check(ok, 'Help shows + Add' + (hidden ? ', with the side panel hidden' : '')); await p.waitForFunction(() => document.querySelector('#help').open, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('#help').close());
    if (hidden) check(await p.evaluate(() => !document.body.classList.contains('thumbs-on')), 'and puts the panel away again');
  }
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

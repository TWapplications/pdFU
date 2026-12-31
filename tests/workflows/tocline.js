// A line of a contents page (title, dots, page number), edited or moved: grey dots stay grey, the page number stays at the right edge
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium } = require('playwright'), OUT = process.env.QP_OUT || path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, n, d = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${d !== '' ? '  [' + d + ']' : ''}`); if (!ok) fails++; };
(async () => {
  const f = path.join(OUT, 'toc.pdf'), g = path.join(OUT, 'toc-out.pdf');
  execFileSync('python3', ['-c', `
import pymupdf
d=pymupdf.open()
for i in range(12): d.new_page(width=612,height=792).insert_text((72,80),f'Part {i+1}',fontsize=20)
d.set_toc([[1,'Ordering',1],[2,'How to order',2],[2,'Delivery times and what they depend on',4],[1,'Receiving',7],[2,'Checking the goods',10],[2,'Returns',12]])
p=d.new_page(width=612,height=792); t=lambda s: pymupdf.get_text_length(s,fontsize=12)
for i,(a,n) in enumerate([('Coffee Inc.','3'),('Tea','14')]):
    k=int((400-t(a)-t(n))/t('.')); p.insert_text((72,100+20*i),a+'.'*k+n,fontsize=12)
p.insert_text((72,200),'And so on... just a sentence',fontsize=12); d.save(r'${f}')`]);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(9000);
  const shot = async (n) => { if (process.env.QP_SHOTS) await p.screenshot({ path: `${process.env.QP_SHOTS}/toc_${n}.png` }); };
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => S.pages?.length === 13 && document.querySelector('.textLayer span')); await p.waitForTimeout(400);
  await p.evaluate(() => openToc()); await p.waitForSelector('#dlg-toc[open]'); await p.click('#toc-levels [data-k=all]'); await p.click('#toc-ok');
  await p.waitForFunction(() => S.pages?.length === 14 && S.pages[0].base && document.querySelector('.textLayer span')); await p.waitForTimeout(700); await p.evaluate(() => setTool('edittext'));
  const lines = await p.evaluate(async () => tocLines(await pageRuns(S.pages[0])).map((r) => ({ t: r.text.replace(/( \\.)+/g, '~'), x: r.x, base: r.base, right: +(r.x + r.w).toFixed(1), toc: !!r.toc })));
  check(lines.filter((l) => l.toc).length === 6 && new Set(lines.filter((l) => l.toc).map((l) => l.right)).size === 1, 'each line of the contents page is one piece, bold ones too', JSON.stringify(lines.map((l) => [l.t, l.right, l.toc])));
  const L = lines.filter((l) => l.toc), at = (x, y) => p.evaluate(([x, y]) => { const r = S.pages[0].el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [x, y]);
  // typing: opens as it looked
  await p.mouse.move(5, 400); await shot('a'); await p.mouse.click(...await at(L[1].x + 8, L[1].base - 4)); await p.waitForSelector('.editor .toc-dots'); await p.waitForTimeout(150); await shot('b');
  const ed = await p.evaluate(() => { const e = document.querySelector('.editor'), d = e.querySelector('.toc-dots'), r = S.pages[0].el.getBoundingClientRect(), n = e.lastElementChild.getBoundingClientRect(); return { right: (n.right - r.left) / S.zoom, color: d.style.color, dots: d.textContent.length }; });
  check(Math.abs(ed.right - L[1].right) < 0.6 && ed.dots > 40 && ed.color !== 'rgb(0, 0, 0)', 'opened: the number at the edge, the dots grey', JSON.stringify(ed));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100); check(await p.evaluate(() => !S.items.length), 'only looked at: nothing changed');
  await p.mouse.click(...await at(L[1].x + 8, L[1].base - 4)); await p.waitForSelector('.editor .toc-dots'); await p.keyboard.press('Home'); await p.keyboard.type('Learn '); await p.waitForTimeout(100); await shot('c');
  const ed2 = await p.evaluate(() => { const e = document.querySelector('.editor'), r = S.pages[0].el.getBoundingClientRect(), n = e.lastElementChild.getBoundingClientRect(); return { right: (n.right - r.left) / S.zoom, dots: e.querySelector('.toc-dots').textContent.length }; }); check(Math.abs(ed2.right - L[1].right) < 0.6 && ed2.dots < ed.dots, 'a longer title: fewer dots, the number stays', JSON.stringify(ed2)); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  // moved: three together, one bold, straight down
  const ctrl = async (l) => { await p.keyboard.down('Control'); await p.mouse.click(...await at(l.x + 8, l.base - 4)); await p.keyboard.up('Control'); await p.waitForTimeout(250); };
  await ctrl(L[3]); await ctrl(L[4]); await ctrl(L[5]); for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowDown'); await p.waitForTimeout(150); await p.keyboard.press('Escape'); await p.mouse.move(5, 400); await p.waitForTimeout(100); await shot('d');
  const at2 = await p.evaluate(() => S.items.map((i) => { const l = textLayout(i, screenWidth(i))[0]; return { t: i.text.slice(0, 14), right: +(l.x ?? i.x + l.w).toFixed(1), n: l.segs.length, c: l.segs.at(-2).color, main: i.color, first: +l.segs.at(-2).x.toFixed(2), end: +(l.segs.at(-2).x + l.segs.at(-2).w).toFixed(2) }; }));
  check(at2.length === 4 && at2.every((i) => Math.abs(i.right - L[0].right) < 0.3 && i.c !== i.main && i.c !== '#000000') && at2.some((i) => /Receiving/.test(i.t)), 'moved: the numbers line up, the dots grey', JSON.stringify(at2));
  await p.evaluate(async () => { const b = await buildPdf({}); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }).then((s) => fs.writeFileSync(g, Buffer.from(s, 'base64')));
  const o = JSON.parse(execFileSync('python3', ['-c', `
import pymupdf,json,re
p=pymupdf.open(r'${g}')[0]; rows={}
for k in p.get_text('dict')['blocks']:
    for l in k.get('lines',[]):
        for s in l['spans']: rows.setdefault(round(s['origin'][1]),[]).append(s)
out=[]
for y,l in sorted(rows.items()):
    l=sorted(l,key=lambda s:s['origin'][0]); d=[s for s in l if re.fullmatch(r'[ .]{6,}',s['text'])]
    if d: out.append([y,''.join(s['text'] for s in l if s not in d)[:20],round(max(s['bbox'][2] for s in l if s['text'].strip()),1),d[0]['color'],round(d[-1]['bbox'][2]-(len(d[-1]['text'])-len(d[-1]['text'].rstrip()))*d[-1]['size']*0.278,1)])
print(json.dumps(out))`]).toString());
  check(o.length === 6 && o.every((r) => Math.abs(r[2] - L[0].right) < 0.5 && r[3] !== 0), 'saved: the same, dots grey, numbers at the edge', JSON.stringify(o));
  // dots without spaces, as Word makes them; a sentence with ... is no such line
  const w = await p.evaluate(async () => { const pg = S.pages[13]; pg.el.scrollIntoView(); for (let i = 0; i < 40 && !pg.base; i++) await new Promise((r) => setTimeout(r, 100)); const r = tocLines(await pageRuns(pg)); return Promise.all(r.map(async (q) => { const i = await lineItem(pg, q), l = textLayout(i, screenWidth(i))[0]; return { toc: !!q.toc, right: +(q.x + q.w).toFixed(1), now: +(i.x + l.w).toFixed(1), first: l.segs[0].t, n: l.segs.length }; })); });
  check(w.length === 3 && w[0].toc && w[1].toc && !w[2].toc && w.every((q) => q.toc ? Math.abs(q.right - q.now) < 0.2 && q.n === 3 : true), 'dots without spaces; not a sentence', JSON.stringify(w));
  check(!errs.length, 'no page errors', errs.join(' | ')); await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('  FAIL stopped: ' + e.message); process.exit(1); });

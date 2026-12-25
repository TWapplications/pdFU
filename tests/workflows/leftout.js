// A page that is redacted, deleted or not picked must not stay in the new file unseen: not through a link to it, a form
// field with a part on it, or a list of pictures the pages share. Looked for with qpdf in every object of the saved file.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (cmd, f) => JSON.parse(execFileSync('python3', [__dirname + '/leftout.py', cmd, f]).toString());
(async () => {
  const src = OUT + 'leftout.pdf', made = py('make', src), errs = [];
  check(made.leaks.length >= 8 && made.links.join() === '1,1,2' && !made.problems.length, 'the test file has the secret in many places', made.leaks.length + '');
  const b = await chromium.launch(); let p;
  const fresh = async () => {                                      // a clean window each time: no unsaved work to offer back
    if (p) await p.context().close();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); p.on('dialog', (d) => d.accept());
  };
  const open = async (f) => { await fresh(); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', f); await p.waitForFunction(() => QuickPDF.S.pages.length && QuickPDF.S.pages[0].base); await p.waitForTimeout(400); };
  const keep = (name, arr) => { const f = OUT + `leftout_${name}.pdf`; fs.writeFileSync(f, Buffer.from(arr)); return f; };
  const look = async (f) => { await open(f); return p.evaluate(async () => { const pg = QuickPDF.S.pages[0], c = document.createElement('canvas'); c.width = 612; c.height = 792; const g = c.getContext('2d', { willReadFrequently: true });
    await pg.proxy.render({ canvasContext: g, viewport: pg.proxy.getViewport({ scale: 1 }) }).promise; const at = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).join(); return [at(100, 450), at(220, 470), at(285, 470)].join(' '); }); };
  const PICS = 'KEPT deep,KEPT in a form without a list,KEPT picture', SEEN = '255,0,0 0,0,255 9,9,9';

  await open(src);
  let r = py('scan', keep('redacted', await p.evaluate(async () => { const S = QuickPDF.S; S.items.push({ id: S.nextId++, kind: 'redact', page: 1, x: 60, y: 60, w: 300, h: 50, color: '#000' }); return [...await QuickPDF.buildPdf({ redacted: true })]; })));
  check(!r.leaks.length && r.pages === 3 && !r.problems.length, 'redacted copy: nothing of the covered page is left in the file', JSON.stringify(r));
  check(r.links.join() === '1,1,2', 'redacted copy: links go to the new pages', r.links.join());
  check(r.pictures.join() === PICS, 'redacted copy: the pictures of the other pages are kept', r.pictures.join());
  let s = await look(OUT + 'leftout_redacted.pdf'); check(s === SEEN, 'redacted copy: they still show', s);

  await open(src);
  await p.evaluate(async () => { const S = QuickPDF.S; await rebuildPages([0, 2].map((i) => ({ src: 'doc', i, rot: 0, w: S.pages[i].w, h: S.pages[i].h })), 0); });
  r = py('scan', keep('deleted', await p.evaluate(async () => [...await QuickPDF.buildPdf()])));
  const picsOnly = r.leaks.length;                                  // the shared list of pictures stays as it was here: only pages are dropped
  check(r.pages === 2 && r.links.join() === ',,1' && !r.problems.length, 'deleted page: links to it go nowhere, the others still work', JSON.stringify(r));
  const words = (f) => execFileSync('python3', ['-c', 'import sys,pikepdf\nq=pikepdf.open(sys.argv[1])\nprint(sum(1 for o in q.objects if (isinstance(o,pikepdf.Stream) and b"4417" in o.read_bytes()) or (isinstance(o,pikepdf.Dictionary) and "SECRETWORD answer" in str(o.get("/V","")))))', f]).toString().trim();
  check(words(src) === '2' && words(OUT + 'leftout_deleted.pdf') === '0', 'deleted page: its words and form answers are gone from the file', words(OUT + 'leftout_deleted.pdf') + ', other mentions ' + picsOnly);
  await p.evaluate(() => undo()); await p.waitForFunction(() => QuickPDF.S.pages.length === 3); await p.waitForTimeout(500);
  const back = keep('undone', await p.evaluate(async () => [...await QuickPDF.buildPdf()])); r = py('scan', back);
  check(r.pages === 3 && r.links.join() === '1,1,2' && words(back) === '2', 'undo brings the page back whole', JSON.stringify(r.links));

  await open(src); await p.click('#b-pages'); await p.waitForFunction(() => ORG.on && ORG.list.length === 3); await p.waitForTimeout(400);
  const dl = p.waitForEvent('download', { timeout: 20000 });
  await p.evaluate(() => { ORG.sel = new Set([ORG.list[0].id]); orgSaveSelected(); }); await (await dl).saveAs(OUT + 'leftout_picked.pdf');
  r = py('scan', OUT + 'leftout_picked.pdf');
  check(r.pages === 1 && r.links.join() === ',,' && words(OUT + 'leftout_picked.pdf') === '0' && !r.problems.length, 'picked pages as a new PDF: the other pages are not in it', JSON.stringify(r));
  await open(src); await p.evaluate(async () => { const S = QuickPDF.S; await rebuildPages([2, 1, 0].map((i) => ({ src: 'doc', i, rot: 0, w: S.pages[i].w, h: S.pages[i].h })), 0); });
  r = py('scan', keep('turned', await p.evaluate(async () => [...await QuickPDF.buildPdf()])));
  check(r.links.join() === '1,1,0' && !r.problems.length, 'pages in another order: links still go to the right page', r.links.join());
  s = await look(OUT + 'leftout_picked.pdf'); check(s === SEEN, 'and the picked page looks the same', s);
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

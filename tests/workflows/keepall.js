// Turning, arranging, combining, taking pages out and a redacted copy keep what belongs to the file: hidden layers stay
// hidden, attachments stay, two filled copies of one form stay two, a password stays, and form fields go on working.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const py = (...a) => execFileSync('python3', [__dirname + '/keepall.py', ...a]).toString(), look = (f, pw = '') => JSON.parse(py('look', OUT + f + '.pdf', pw));
(async () => {
  py('layers', OUT + 'ka_layers.pdf'); py('filled', OUT + 'ka_ann.pdf', 'Ann'); py('filled2', OUT + 'ka_bob.pdf', 'Bob'); py('mixed', OUT + 'ka_mixed.pdf');
  const b = await chromium.launch(), errs = []; let p;
  const open = async (f) => {
    if (p) await p.context().close();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; delete window.showDirectoryPicker; });
    p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', OUT + f + '.pdf'); await p.waitForFunction(() => S.pages.length && S.pages[0].base); await p.waitForTimeout(400);
  };
  const save = async (name, opt) => { fs.writeFileSync(OUT + name + '.pdf', Buffer.from(await p.evaluate(async (o) => [...await buildPdf(o)], opt))); return look(name); };
  const dots = () => p.evaluate(async () => { const pg = S.pages[0], c = document.createElement('canvas'); c.width = 612; c.height = 792; const g = c.getContext('2d', { willReadFrequently: true });
    await pg.proxy.render({ canvasContext: g, viewport: S.pages[0].proxy.getViewport({ scale: 1, rotation: 0 }) }).promise; return [[130, 262], [230, 262]].map(([x, y]) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).join()).join(' '); });
  const arrange = (list) => p.evaluate(async (l) => rebuildPages(l.map((e) => (e.i == null ? { src: 'blank', w: 612, h: 792, rot: 0 } : { src: 'doc', i: e.i, rot: e.rot || 0, w: S.pages[e.i].w, h: S.pages[e.i].h })), 0), list);

  await open('ka_layers'); const was = await dots(); check(was === '0,0,255 255,255,255', 'the test drawing has a hidden layer', was);
  await arrange([{ i: 0, rot: 1 }, { i: 1 }, { i: 2 }]);
  let r = await save('ka_turned'); check(await dots() === was && r.off.join() === 'HiddenPipes' && r.layers.length === 3, 'a page turned: the hidden layer stays hidden', JSON.stringify([r.layers, r.off]));
  check(r.rotate.join() === '90,0,0' && r.attached.join() === 'notes.txt' && r.lang === 'en-CA' && r.labels && !r.problems.length, 'a page turned: attachments, language and page numbering stay', JSON.stringify([r.rotate, r.attached, r.lang, r.labels, r.problems]));
  await arrange([{ i: 1 }, { i: null }, { i: 0 }, { i: 1, rot: 1 }]);
  r = await save('ka_moved'); check(await dots() === was && r.pages === 4 && r.off.join() === 'HiddenPipes' && r.attached.length === 1 && !r.problems.length && r.rotate.join() === '0,0,90,90', 'pages moved, copied, added and removed: the same', JSON.stringify([r.pages, r.rotate, r.off, r.problems]));
  await p.evaluate(() => undo()); await p.waitForFunction(() => S.pages.length === 3); await p.waitForTimeout(500); r = await save('ka_undone'); check(r.pages === 3 && r.off.length === 1 && r.labels, 'and undo brings them back');
  await p.click('#b-pages'); await p.waitForFunction(() => ORG.on && ORG.list.length === 3); await p.waitForTimeout(300);
  const take = async (name) => { const dl = p.waitForEvent('download', { timeout: 20000 }); await p.evaluate(() => { ORG.sel = new Set([ORG.list[0].id]); orgSaveSelected(); }); await (await dl).saveAs(OUT + name + '.pdf'); return look(name); };
  r = await take('ka_taken'); check(r.pages === 1 && r.layers.join() === 'Walls,HiddenPipes' && r.off.join() === 'HiddenPipes' && !r.attached.length, 'pages taken out: hidden stays hidden, and only the layers they use go along', JSON.stringify([r.layers, r.off]));
  await open('ka_layers'); await p.evaluate(() => { S.items.push({ id: S.nextId++, kind: 'redact', page: 1, x: 60, y: 60, w: 300, h: 50, color: '#000' }); changed(); });
  r = await save('ka_redlayers', { redacted: true }); check(r.off.join() === 'HiddenPipes' && r.layers.length === 3, 'redacted copy: hidden stays hidden', JSON.stringify([r.layers, r.off]));

  await open('ka_ann'); await p.click('#b-pages'); await p.waitForFunction(() => ORG.on); await p.evaluate(async () => { await 0; });
  await p.evaluate(async (a) => orgInsertFiles([new File([new Uint8Array(a)], 'bob.pdf', { type: 'application/pdf' })], 2), [...fs.readFileSync(OUT + 'ka_bob.pdf')]);
  await p.waitForFunction(() => ORG.list.length === 4); await p.click('#org-done'); await p.waitForFunction(() => !ORG.on && S.pages.length === 4 && S.fields.size >= 0 && !document.querySelector('#busy').classList.contains('on')); await p.waitForTimeout(800);
  r = await save('ka_both'); const f = Object.fromEntries(r.fields.map((x) => [x[0], x])); console.log('   ', JSON.stringify(r.fields), r.co.join(), r.fonts.join());
  check(f.name?.[1] === 'Ann' && f.name_2?.[1] === 'Bob' && r.fields.length === 8 && r.widgets === 8 && !r.problems.length, 'two filled copies of a form combined: each keeps its answers', r.fields.length + '');
  check(f.sum_2?.[2].includes('"a_2", "b_2"') && f.sum?.[2].includes('"a", "b"') && r.co.join() === 'sum,sum_2', "the second one's sum adds its own fields", f.sum_2?.[2]);
  check(r.fonts.join() === '/Helv,/Helv_2', 'and its own font comes along', r.fonts.join());
  const names = await p.evaluate(() => [...new Set([...S.fieldById.values()].map((x) => x.name || x.fieldName))].sort().join()); check(names.includes('name_2'), 'they are two fields in pdFU as well', names);
  await arrange([{ i: 0 }, { i: 0 }]); r = await save('ka_twice'); check(r.fields.map((x) => x[0]).sort().join() === 'a,a_2,b,b_2,name,name_2,sum,sum_2' && r.widgets === 8, 'a page copied: its fields can be filled in apart', r.fields.map((x) => x[0]).join());

  // Make form on a form whose fields have no stored picture
  await open('ka_ann'); await p.click('#b-form'); await p.waitForFunction(() => FORM.on); await p.keyboard.press('Control+a'); await p.keyboard.press('ArrowRight'); await p.click('#fb-done'); await p.waitForFunction(() => !FORM.on, null, { timeout: 8000 }).catch(() => {});
  r = await save('ka_formed'); check(!(await p.evaluate(() => FORM.on)) && r.fields.length === 4 && r.widgets === 4 && r.fields.some((x) => x[1] === 'Ann') && !r.problems.length, 'Make form: fields from another program can be moved', JSON.stringify(r.fields.map((x) => x.slice(0, 2))));

  // redacted copy: the other pages' fields work; markups, comments and bookmarks as chosen
  await open('ka_mixed'); await p.evaluate(() => { const add = (o) => S.items.push({ id: S.nextId++, color: '#e53935', width: 2, ...o });
    add({ kind: 'redact', page: 0, x: 60, y: 60, w: 300, h: 50, color: '#000' }); add({ kind: 'redact', page: 0, x: 60, y: 165, w: 300, h: 30, color: '#000' }); add({ kind: 'rect', page: 0, x: 60, y: 300, w: 90, h: 50 }); add({ kind: 'rect', page: 1, x: 60, y: 300, w: 90, h: 50 });
    add({ kind: 'note', page: 1, x: 400, y: 300, w: 22, h: 22, text: 'Check the spelling', author: 'T', replies: [] }); add({ kind: 'note', page: 1, x: 400, y: 400, w: 22, h: 22, text: 'was zebra77 before', author: 'T', replies: [] }); S.hf = { ...hfDefaults(), hl: 'Draft' }; changed(); });
  r = await save('ka_locked', { redacted: true }); check(!r.secret && r.fields.map((x) => x.slice(0, 2).join('=')).join() === 'name=Ann' && r.need && !r.comments.length && !r.marks.length && !r.problems.length, "redacted copy: the other page's field still works, the covered one is gone", JSON.stringify([r.secret, r.fields, r.marks]));
  r = await save('ka_open', { redacted: true, editable: true }); check(!r.secret && r.comments.join() === 'Check the spelling' && r.marks.join() === 'Details,Terms' && r.fields.length === 1 && !r.problems.length, 'kept editable: comments and bookmarks stay, except those that repeat a covered word', JSON.stringify([r.secret, r.comments, r.marks]));
  await open('ka_open'); const got = await p.evaluate(() => [S.items.map((i) => i.kind + i.page).sort().join(), S.hf?.hl, S.hf?.skip?.join(), hfLayout(S.hf, 0, 3, 612, 792).texts.length, hfLayout(S.hf, 1, 3, 612, 792).texts.length > 0].join('|')); check(got === 'note1,rect1|Draft|0|0|true', 'opened again: the markups on the other pages can be changed, the flat page is left alone', got);

  // a protected file: pages taken out keep the password, and a saved one opens with its markups
  await open('ka_layers'); await p.evaluate(() => { S.lock = { user: 'pw1', plain: S.baseBytes }; S.items.push({ id: S.nextId++, kind: 'rect', page: 0, x: 60, y: 300, w: 90, h: 50, color: '#e53935', width: 2 }); changed(); });
  await p.click('#b-pages'); await p.waitForFunction(() => ORG.on && ORG.list.length === 3); await p.waitForTimeout(300);
  r = await take('ka_pw'); check(r.locked && look('ka_pw', 'pw1').pages === 1, 'pages taken from a protected file: the same password');
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.stack); process.exit(1); });

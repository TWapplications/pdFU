// Edit, by paragraph: a click takes the whole block (columns, bullets, tables and headings kept apart), the lines break where they
// did, words wrap while typing and nothing below moves; the saved file reads and breaks the same, also opened again, undone, put back,
// with bold words, justified, turned, redacted, searched and exported; and Line works as before. fixtures/para.pdf: para_fixture.py
const { chromium } = require('playwright'); const fs = require('fs'), { execFileSync } = require('child_process');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const words = (f, page = 1) => execFileSync('pdftotext', ['-f', page, '-l', page, '-raw', f, '-']).toString().replace(/\s+/g, ' ');
(async () => {
  const b = await chromium.launch(), errs = [], ctx = await b.newContext({ viewport: { width: 1300, height: 1000 } });
  const start = async (file, tool = true) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await require('./qpmsg')(p); await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
    await p.setInputFiles('#file-input', file); await p.waitForFunction(() => QuickPDF.S.pages[0]?.base); await p.evaluate(() => pageRuns(QuickPDF.S.pages[0]));
    if (tool) { await p.evaluate(() => QuickPDF.setTool('edittext')); await p.click('#p-para'); }
    p.at = (x, y) => p.evaluate(([x, y]) => { const pg = S.pages[0], r = pg.el.getBoundingClientRect(); return [r.left + x * S.zoom, r.top + y * S.zoom]; }, [x, y]);
    p.edit = async (x, y) => { await p.mouse.click(...await p.at(x, y)); await p.waitForFunction(() => S.editor, null, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(80); return p.evaluate(() => S.editor?.ta.textContent ?? null); };
    p.done = async () => { await p.keyboard.press('Escape'); await p.waitForFunction(() => !S.editor); await p.waitForTimeout(60); };
    p.save = async (name) => { fs.writeFileSync(OUT + name, Buffer.from(await p.evaluate(async () => [...await QuickPDF.buildPdf()]))); return OUT + name; };
    p.lines = (i) => p.evaluate((i) => textLayout(S.items.at(i), screenWidth(S.items.at(i))).map((l) => l.segs.map((s) => s.t).join('').trim()), i);
    return p;
  };
  const src = SP + 'para.pdf'; let p = await start(src);
  // 1. the blocks, and each opened: its lines still end where they did, in the box and as laid out
  const all = await p.evaluate(async () => {
    const pg = S.pages[0], out = [];
    for (const b of pageBlocks(await pageRuns(pg))) {
      await editPara(pg, b.lines, b.al); const it = S.editor.item, L = textLayout(paraFlow(it), screenWidth(it));
      out.push({ t: b.lines.map((l) => l.text), al: it.para.al, same: L.length === b.lines.length && L.every((l, i) => Math.abs(l.x - b.lines[i].x) < 0.6 && Math.abs(l.x + l.w - b.lines[i].right) < 3.5 && Math.abs(l.y - b.lines[i].base) < 0.6), rows: Math.round(S.editor.ta.offsetHeight / (it.para.lh * it.size * S.zoom)), n: b.lines.length, warn: S.editor.ta.classList.contains('over') });
      commitEditor();
    }
    return { out, left: S.items.length };
  });
  const by = (w) => all.out.find((o) => o.t[0].startsWith(w));
  check(by('Terms').n === 1 && all.out.filter((o) => o.t[0].startsWith('The carrier')).map((o) => o.n + o.al).join() === '3l,3j' && by('This notice').al === 'c' && by('This notice').n === 2, 'heading, plain, justified and centred paragraphs, each on its own');
  check(by('Keep').n === 2 && by('Call').n === 1 && by('1. A').n === 2 && by('Acme').n === 4, 'each bullet and number on its own, an address in one piece');
  check(by('Plywood').n === 1 && by('Left').n === 5 && by('Right').n === 6 && by('A second').n === 2, 'cells of a table and columns kept apart');
  check(all.out.every((o) => o.same && o.rows === o.n), 'every line ends where it did', all.out.filter((o) => !o.same || o.rows !== o.n).map((o) => o.t[0]).join());
  check(all.out.every((o) => !o.warn) && all.left === 0, 'only looked at: no warning, and nothing changed');
  check(await p.evaluate(async () => { const pg = S.pages[0], b = pageBlocks(await pageRuns(pg)).find((b) => b.lines[0].text.startsWith('The yard')); await editPara(pg, b.lines, b.al); const t = S.editor.item.text; commitEditor(); return b.lines.length === 2 && t.includes('125 m\u00b2 of floor') && t.includes('all times\u00b9 for'); }), 'small raised numbers stay in their place');
  // 2. pointing shows the block, typing wraps, the words below stay
  await p.mouse.move(...await p.at(200, 205)); await p.waitForTimeout(100); await p.mouse.move(...await p.at(210, 208)); await p.waitForTimeout(150);
  check(await p.evaluate(() => +S.pages[0].preview.match(/height="([\d.]+)"/)?.[1] > 35), 'pointing at it outlines the whole paragraph');
  check((await p.edit(200, 203)).endsWith('within nine days.'), 'a click between two lines counts too');
  await p.keyboard.press('Control+End'); await p.keyboard.type(' And here is a new sentence that makes it a line longer than before.'); check(!await p.isVisible('.para-tip'), 'a line longer with room for it: no warning');
  const dom = await p.evaluate(() => { const c = S.editor.item, r = richRead(S.editor.ta), it = { ...JSON.parse(JSON.stringify(c)) }; setRuns(it, r.runs); paraFlow(it); return [Math.round(S.editor.ta.offsetHeight / (it.para.lh * it.size * S.zoom)), textLayout(it, screenWidth(it)).length]; }); check(dom[0] === 4 && dom[1] === 4, 'the box and the page agree on the lines', dom.join());
  await p.keyboard.type(' Then more words follow, on and on, until the text runs into the centred notice below it, which must not move. '.repeat(2)); await p.waitForTimeout(80);
  check(await p.isVisible('.para-tip') && await p.evaluate(() => S.editor.ta.classList.contains('over')), 'running into the text below: orange, with a word about it'); if (process.env.QP_SHOTS) await p.screenshot({ path: process.env.QP_SHOTS + '/para_over.png' });
  await p.keyboard.press('Control+z'); for (let i = 0; i < 240; i++) if (await p.evaluate(() => S.editor.ta.textContent.length > 330)) await p.keyboard.press('Control+Backspace'); else break;
  check(!await p.isVisible('.para-tip'), 'shorter again: the warning goes'); await p.done();
  const l1 = await p.lines(-1); check(l1.length >= 3 && l1[0].startsWith('The carrier') && l1[0].endsWith('to the'), 'wrapped on the page', l1.length);
  // 3. bold and italic words stay, and wrap along
  await p.edit(200, 125); await p.keyboard.press('Control+Home'); await p.keyboard.type('Unless agreed otherwise in writing, '); await p.done();
  const l2 = await p.lines(-1); check(l2.length === 3 && await p.evaluate(() => S.items.at(-1).runs.filter((r) => r.b).map((r) => r.t).join() + '|' + S.items.at(-1).runs.filter((r) => r.i).map((r) => r.t).join()) === 'signed copy|both parties', 'bold and italic kept', await p.evaluate(() => JSON.stringify(S.items.at(-1).runs)));
  // 4. the width pulled, a size chosen, a box dragged round two lines
  await p.edit(200, 125); const h = await p.locator('.editor-w').boundingBox(); await p.mouse.move(h.x + 5, h.y + 12); await p.mouse.down(); await p.mouse.move(h.x - 150, h.y + 12, { steps: 5 }); await p.mouse.up(); await p.done(); check((await p.lines(-1)).length > 3, 'pulled narrower: more lines');
  await p.keyboard.press('Control+z'); check((await p.lines(-1)).join() === l2.join(), 'undone: as before');
  await p.mouse.move(...await p.at(60, 516)); await p.mouse.down(); await p.mouse.move(...await p.at(200, 545), { steps: 5 }); check(await p.evaluate(() => S.pages[0].preview.includes('para-pick')), 'dragging draws a box'); await p.mouse.up(); await p.waitForFunction(() => S.editor);
  check(await p.evaluate(() => S.editor.ta.textContent.startsWith('Left column') && S.editor.item.cover.r.length === 2), 'a dragged box takes the lines in it, of its own column only', await p.evaluate(() => S.editor.item.cover.r.length)); await p.keyboard.press('Control+End'); await p.keyboard.type(' x'); await p.done();
  // 5. saved: the words, their places, and nothing left of the old ones
  const f = await p.save('para_saved.pdf'), t = words(f); check(l1.every((l) => t.includes(l)) && l2.every((l) => t.includes(l)) && t.includes('This notice is centred on the page and is long enough that it needs to go on to a second line'), 'saved: the same lines, the rest untouched', [...l1, ...l2].filter((l) => !t.includes(l)).join('|'));
  check((t.match(/The carrier agrees/g) || []).length === (words(src).match(/The carrier agrees/g) || []).length, 'the old words are out of the file');
  const q = await start(f); check(JSON.stringify([await q.evaluate(() => S.items.length), (await q.lines(0)).join(), (await q.lines(1)).join()]) === JSON.stringify([3, l1.join(), l2.join()]), 'opened again: still paragraphs, the same lines');
  await q.edit(200, 125); check(await q.evaluate(() => S.editor?.item === S.items[1] && !document.querySelector('.para-tip.on')), 'and one click opens it again'); await q.keyboard.press('Control+End'); await q.keyboard.type(' Again.'); await q.done(); const f2 = await q.save('para_saved2.pdf'); check(words(f2).includes('at any time. Again.') && (words(f2).match(/signed copy/g) || []).length === 1, 'changed and saved a second time');
  await q.evaluate(() => { writeOrig(S.items[1]); changed(); }); check((await q.lines(1)).length === 3 && await q.evaluate(() => S.items[1].text.startsWith('The carrier') && S.items[1].runs.some((r) => r.b && r.t.trim() === 'signed copy')), 'the original written again where the file has it no more: lines and bold words too'); await q.keyboard.press('Control+z');
  await q.evaluate(() => { S.selected = new Set([S.items[1].id]); deleteSelected(); }); await q.waitForFunction(() => S.items.length === 2); const f3 = await q.save('para_back.pdf'); check(!words(f3).includes('Unless') && words(f3).includes('A signed copy of this agreement is kept by both parties'), 'deleted: the original is back'); await q.close();
  // 6. search, text export, a redaction box, a duplicate, the recovery copy, a turned page
  check(await p.evaluate(() => { const h = addedText(0).flatMap((a) => a.lines.map((l) => l.box(0, 5))); return h.every((c) => c.flat().every(Number.isFinite)); }) && await p.evaluate(() => findAdded(0, 'unless agreed').length) === 1, 'found by search');
  const txt = await p.evaluate(async () => { let t = ''; navigator.clipboard.writeText = async (v) => { t = v; }; await exportText([0], true); return t; }); check((txt.match(/signed copy/g) || []).length === 1 && txt.includes('Unless agreed otherwise') && !/may be asked for at any time\.[\s\S]*may be asked for at any time\./.test(txt), 'text export has it once');
  await p.evaluate(() => { S.selected = new Set([S.items[1].id]); duplicateSelected(); }); await p.evaluate(() => openEditor(S.pages[0], S.items.at(-1))); check(await p.isVisible('.editor.para'), 'a duplicate opens as well'); await p.keyboard.type(' typing'); check(await p.evaluate(() => typing().at(-1).text.includes(' typing') && typing().at(-1).para.br.length > 1), 'the recovery copy has what is being typed'); await p.done(); await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z');
  const turned = await start(src); await turned.edit(200, 125); await turned.keyboard.press('Control+Home'); await turned.keyboard.type('Unless '); await turned.done(); await turned.evaluate(async () => { await rebuildPages(S.pages.map((g, i) => ({ src: 'doc', i, rot: i ? 0 : 90, w: g.w, h: g.h })), 0); });
  const ft = await turned.save('para_turned.pdf'), tt = words(ft); check((tt.match(/signed/g) || []).length === 1 && tt.includes('Unless The'), 'on a page turned afterwards: the old words still leave the file', (tt.match(/signed/g) || []).length); await turned.close();
  // 7. a line changed first goes into the paragraph; a paragraph's words are not offered as lines
  const m = await start(src); await m.click('#p-line'); await m.edit(100, 135); await m.keyboard.press('Control+Home'); await m.keyboard.type('really '); await m.done(); check(await m.evaluate(() => S.items.length === 1 && !S.items[0].para), 'Line: one line, as before');
  await m.click('#p-para'); const merged = await m.edit(200, 150); check(merged.includes('really in good order') && merged.endsWith('any time.') && merged.startsWith('The carrier'), 'a line changed before is part of the paragraph', merged.slice(80, 130)); await m.done(); check(await m.evaluate(() => S.items.length === 1 && !S.items[0].para), 'only looked at: the changed line stays as it is');
  await m.edit(200, 150); await m.keyboard.press('Control+End'); await m.keyboard.type(' So.'); await m.done(); check(await m.evaluate(() => S.items.length === 1 && !!S.items[0].para), 'changed: one paragraph instead'); await m.keyboard.press('Control+z'); check(await m.evaluate(() => S.items.length === 1 && !S.items[0].para), 'undone: the line again');
  // 8. the switch: starts on Line, words lying down, icons standing up
  const n = await start(src, false); await n.evaluate(() => QuickPDF.setTool('edittext')); check(await n.evaluate(() => !PARA.on && document.querySelector('#p-line').classList.contains('on')) && await n.isVisible('#p-para b') && !await n.isVisible('#p-para svg'), 'starts on Line');
  await n.evaluate(() => { document.querySelector('#g-style').classList.add('side'); }); check(await n.isVisible('#p-para svg') && !await n.isVisible('#p-para b') && await n.evaluate(() => { const a = document.querySelector('#p-line').getBoundingClientRect(), c = document.querySelector('#p-para').getBoundingClientRect(); return a.left === c.left && c.top >= a.bottom; }), 'standing up: icons, one above the other');
  await n.evaluate(() => QuickPDF.setTool('text')); check(!await n.isVisible('#sty-para'), 'only with Edit');
  // 9. a font from this computer cut down to the letters used: also letters of an odd length keep their shape
  check(await n.evaluate(async () => {
    await loadFontkit(); const bytes = new Uint8Array(await resource('fonts/LiberationSans-Regular.ttf')), open = () => fontkit.create(bytes), f = open(), was = open(), ids = [...'Handgloves'].map((c) => was.glyphForCodePoint(c.codePointAt(0)).id);
    const off = Array.from({ length: was.loca.offsets.length }, (v, i) => was.loca.offsets[i]); for (const id of ids) if (!ids.includes(id + 1)) off[id + 1]++;      // (one byte more, as in fonts that don't fill up their letters)
    f.loca.offsets = off; const sub = f.createSubset(), at = ids.map((id) => sub.includeGlyph(id));
    const parts = []; await new Promise((ok, no) => sub.encodeStream().on('data', (d) => parts.push(...d)).on('end', ok).on('error', no)); const cut = fontkit.create(new Uint8Array(parts));
    return ids.every((id, i) => cut.getGlyph(at[i]).path.toSVG() === was.getGlyph(id).path.toSVG());
  }), 'no letters lost from a font on this computer');
  check(!errs.length, 'no page errors', errs.join(' | ')); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); await b.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.log('  FAIL ' + e.message.slice(0, 600)); process.exit(1); });

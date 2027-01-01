// Help → Shortcuts → Customize: one-key shortcuts can be changed, turned off one by one or all together, and are
// remembered. Everything that names a key follows: no old letter is left anywhere, and a turned-off key shows nowhere.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', OUT = __dirname + '/out/'; fs.mkdirSync(OUT, { recursive: true });
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d !== '' ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), errs = [], ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; });
  const go = async (p) => { await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', path.join(__dirname, 'fixtures', fs.readdirSync(__dirname + '/fixtures').filter((f) => f.endsWith('.pdf')).sort()[0])); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(300); };
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await require('./qpmsg')(p); await go(p);
  const tool = () => p.evaluate(() => S.tool), press = async (k) => { await p.evaluate(() => { document.activeElement?.blur(); if (LOUPE.on) setLoupe(false); setTool('select'); }); await p.keyboard.press(k); await p.waitForTimeout(40); return (await p.evaluate(() => LOUPE.on)) ? 'loupe' : tool(); };
  // every place a key is named: { id: letters seen there }, from the parts paintKeys fills, and the whole text for strays
  const said = () => p.evaluate(() => { const out = {}; for (const el of document.querySelectorAll('[data-key]')) (out[el.dataset.key] ||= new Set()).add(el.hidden ? '' : el.textContent); return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].join('|')])); });
  const strays = (letter) => p.evaluate((L) => { const re = new RegExp(`\\(${L}\\)|(?<!\\+)\\b${L} (=|or|draws|brings|highlights)|[Pp]ress ${L}\\b`), bad = [];
    for (const el of document.querySelectorAll('[title]')) if (re.test(el.title)) bad.push(el.id + ': ' + el.title.slice(0, 80));
    for (const el of document.querySelectorAll('#help li, #help p, #dlg-sigs p, #dlg-settings p')) { const t = [...el.childNodes].map(function txt(n) { return n.nodeType === 3 ? n.data : n.hidden ? '' : [...n.childNodes].map(txt).join(''); }).join(''); if (re.test(t)) bad.push(t.slice(0, 80)); }
    for (const k of document.querySelectorAll('#help kbd, .key, .btn .k')) if (k.textContent === L && !k.hidden && !k.closest('#keys-custom') && !/Ctrl|Alt|Win/.test(k.parentElement.textContent)) bad.push('kbd ' + k.parentElement.parentElement.textContent.slice(0, 40)); return bad; }, letter);
  const row = (id) => `#keys-rows [data-id="${id}"]`;

  const defs = await p.evaluate(() => SOLO.map((o) => [o.id, o.def])); let bad = [];
  check(defs.length === 30 && new Set(defs.map((d) => d[1])).size === 30, 'thirty of them, each with a key of its own');
  for (const [id, k] of defs) if (!['fav', 'signature', 'quicksign'].includes(id) && await press(k.toLowerCase()) !== id) bad.push(id);
  check(!bad.length, 'every key picks its tool', bad.join());
  // by hand: Settings → Manage shortcuts
  await p.evaluate(() => setTool('select')); await p.click('#b-settings'); await p.click('#dlg-settings .set-tab[data-pane=general]'); await p.click('#set-keys');
  check(await p.evaluate(() => $('#help').open && !$('#dlg-settings').open && !$('#keys-custom').hidden && $('#keys-view').hidden), 'Manage shortcuts closes Settings and opens Help at the switches');
  await p.click(row('pen') + ' .ke-key'); await p.keyboard.press('8');
  check(await p.evaluate(() => soloKey('pen')) === '8' && await p.textContent(row('pen') + ' .ke-key') === '8', 'a new key for Pen');
  await p.click(row('text') + ' .ke-key'); await p.keyboard.press('/'); check(/letter or a number/.test(await p.textContent(row('text'))), 'a key with another job is refused, with a word why');
  await p.keyboard.press('Control+s'); check(/letter or a number/.test(await p.textContent(row('text'))), 'so is a Ctrl shortcut');
  await p.keyboard.press('Escape'); check(await p.evaluate(() => $('#help').open && soloKey('text') === 'T' && !KEYEDIT.listen), 'Esc leaves the key as it was, and Help open');
  await p.click(row('text') + ' .ke-key'); await p.keyboard.press('h'); check(/H is Hand/.test(await p.textContent(row('text'))) && await p.evaluate(() => soloKey('text')) === 'T', 'a key that is taken says whose it is');
  await p.keyboard.press('Escape'); check(await p.evaluate(() => $('#help').open && soloKey('hand') === 'H' && !KEYEDIT.clash), 'Esc there changes nothing');
  await p.click(row('text') + ' .ke-key'); await p.keyboard.press('h'); await p.keyboard.press('Enter'); check(await p.evaluate(() => soloKey('text') + soloKey('hand')) === 'HT', 'Swap trades the two keys');
  await p.click(row('highlight') + ' .ke-key'); await p.keyboard.press('5'); await p.click(row('loupe') + ' .ke-key'); await p.keyboard.press('g');
  await p.click(row('stamp') + ' .ke-key'); await p.click('#keys-all', { force: true }); await p.click('#keys-all', { force: true }); check(await p.evaluate(() => !KEYEDIT.listen && soloKey('stamp')) === 'C', 'going elsewhere while it waits changes nothing');
  await p.click(row('redact') + ' .switch'); await p.click(row('fav') + ' .switch'); await p.click(row('signature') + ' .switch');
  await p.click('#keys-edit'); check(await p.evaluate(() => $('#keys-custom').hidden && !$('#keys-view').hidden && $('#keys-edit').textContent === 'Customize'), 'Done goes back to the plain list');
  const list = await p.evaluate(() => [...document.querySelectorAll('#keys-tools .h-key')].map((e) => e.textContent)); check(list.includes('8Pen') && list.includes('HAdd text') && list.includes('GMagnifier (+ / − stronger, weaker)') && list.includes('OffRedact: box'), 'the list shows it as it is now', list.slice(0, 6).join());
  await p.keyboard.press('Escape');
  const now = await said(); check(now.pen === '8' && now.text === 'H' && now.hand === 'T' && now.highlight === '5' && now.redact === '' && now.fav === '' && now.signature === '', 'menus, buttons and Help all say the new keys', JSON.stringify(now));
  for (const L of ['P', 'Q', 'X', 'Space', 'S']) { const s = await strays(L); check(!s.length, `${L} is named nowhere any more`, s.join(' ; ')); }
  const t = await p.evaluate(() => [$('#b-loupe').title, $('#b-hl').title, $('#b-sign').title, drawName('highlightsel'), drawName('redactsel')].map((x) => x.slice(0, 64)));
  check(/^Magnifier \(G\):/.test(t[0]) && /box \(5\),/.test(t[1]) && !/\(/.test(t[2]) && t[3] === 'Highlight – Box (5)' && t[4] === 'Redact – Draw', 'hover cards and hints too', t.join(' | '));
  const hits = []; for (const [k, want] of [['8', 'pen'], ['p', 'select'], ['h', 'text'], ['t', 'hand'], ['5', 'highlight'], ['g', 'loupe'], ['q', 'select'], ['x', 'select'], [' ', 'select'], ['s', 'select'], ['z', 'redactsel']]) { const got = await press(k); if (got !== want) hits.push(`${k}: ${got}`); }
  check(!hits.length, 'the new keys work, the old and the turned-off ones do nothing', hits.join());
  // typing is never a shortcut
  await p.evaluate(() => { setTool('rect'); [...document.querySelectorAll('#g-style input[type=number]')].find((x) => x.offsetWidth).focus(); }); await p.keyboard.press('5'); check(await tool() === 'rect' && await p.evaluate(() => document.activeElement.type === 'number' && /5/.test(document.activeElement.value)), 'a number typed in a box is only typed');
  await p.keyboard.press('h'); check(await tool() === 'text', 'a letter there still picks its tool');
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+f'); await p.keyboard.type('jh5'); check(await tool() === 'select' && await p.inputValue('#find-input') === 'jh5', 'letters typed in the search box too'); await p.keyboard.press('Escape');
  // Print Screen is Win+Shift+S to Windows: an S that is only seen when let go, with those near it, is not "last signature"
  { const cdp = await ctx.newCDPSession(p), up = (key, code, vk, modifiers = 0) => cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }), down = (key, code, vk, modifiers = 0) => cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers });
    const sKey = await p.evaluate(() => soloKey('pen').toLowerCase()), code = /\d/.test(sKey) ? 'Digit' + sKey : 'Key' + sKey.toUpperCase(), vk = sKey.toUpperCase().charCodeAt(0), calm = () => p.waitForTimeout(1100), on = async () => { await p.waitForTimeout(350); const t = await tool(); await p.evaluate(() => setTool('select')); return t; };
    await p.evaluate(() => { document.activeElement?.blur?.(); setTool('select'); }); await calm(); await up(sKey, code, vk); const alone = await on(); check(alone !== 'select', 'a key an extension took on its way down still works', alone);
    await calm(); await down('Meta', 'MetaLeft', 91, 4); await down('Shift', 'ShiftLeft', 16, 12); await up('Meta', 'MetaLeft', 91, 8); await up('Shift', 'ShiftLeft', 16); await up(sKey, code, vk); check(await on() === 'select', 'let go after Win and Shift: nothing');
 await calm(); await down(sKey, code, vk, 8); await up(sKey, code, vk, 8); check(await on() === 'select', 'with Shift: nothing'); await calm();
    const b0 = await p.evaluate(() => { KEYS.back = { was: 'select', now: 'pen', t: performance.now() }; setTool('pen'); window.dispatchEvent(new Event('blur')); const t = S.tool; window.dispatchEvent(new Event('focus')); return t; }); check(b0 === 'select', 'another window comes in front right after such an S: taken back', b0); await calm(); }
  // all off keeps each one as it was
  await p.keyboard.press('?'); await p.waitForTimeout(100); await p.click('#keys-edit'); await p.click('#keys-all'); check(await p.evaluate(() => $('#keys-rows .ke-key').disabled && soloKey('pen') === ''), 'all off');
  await p.click('#keys-edit'); check(await p.isVisible('#keys-off'), 'the plain list says so'); await p.keyboard.press('Escape');
  const off = []; for (const k of ['8', 'h', 'z', '5', 'g']) if (await press(k) !== 'select') off.push(k); check(!off.length, 'no single key does anything', off.join());
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errs.push(e.message)); await go(p2); check(await p2.evaluate(() => !SOLOS.on && SOLOS.keys.pen === '8' && SOLOS.off.has('redact')), 'remembered the next time');
  await p2.keyboard.press('?'); await p2.click('#help .set-tab[data-pane=keys]'); await p2.click('#keys-turnon'); await p2.waitForTimeout(200); check(await p.evaluate(() => soloKey('pen') === '8' && soloKey('redact') === ''), 'Turn on brings back each as it was, in the other window too');
  await p2.click('#keys-edit'); await p2.click('#keys-reset'); check(await p2.evaluate(() => SOLO.every((o) => soloKey(o.id) === o.def) && localStorage.getItem('quickpdf.keys.v1') === null && $('#keys-reset').disabled), 'Reset to defaults');
  for (const junk of ['x', '{"on":1,"off":"a","keys":{"pen":"H"}}', '{"off":["nope",4],"keys":{"pen":"<b>","fav":"K","zz":"J"}}', '[]', 'null']) { const r = await p2.evaluate((j) => { localStorage.setItem(SOLO_KEY, j); loadSolos(); return SOLO.every((o) => soloKey(o.id) === o.def); }, junk); if (!r) check(false, 'a damaged setting is left out', junk); }
  check(await p2.evaluate(() => BACKUP_KEYS.includes(SOLO_KEY)), 'they are in the backup');
  check(!errs.length, 'no errors', errs.join(' | ')); await b.close();
  console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

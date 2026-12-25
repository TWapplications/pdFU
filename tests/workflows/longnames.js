// A very long file name without spaces stays inside every window that shows one: it goes on to the next line (or ends
// in …), so nothing pokes out of the side and no scroll bar appears along the bottom.
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125', SP = process.env.QP_FIXTURES || __dirname + '/fixtures/', SHOT = process.env.QP_SHOT;
const fails = [], check = (ok, what, d = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (d ? '  [' + d + ']' : '')); if (!ok) fails.push(what); };
const LONG = 'Paystub_DD_13138_from_Some_Machine__Supply_Inc._5457288_' + 'abcdefghij_'.repeat(9) + '(002)';
(async () => {
  const { b, p } = await require('./profile')({ viewport: { width: 1200, height: 800 } }), errs = []; p.setDefaultTimeout(15000); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF); await p.setInputFiles('#file-input', SP + 'five.pdf'); await p.waitForFunction(() => QuickPDF.S.pages.length); await p.waitForTimeout(400);
  const ways = {
    'the password window': (n) => { askPassword({ title: '🔒 This PDF needs a password', text: `Type the password to open <b>${esc(n)}.pdf</b>.`, ok: 'Open' }); },
    'the password window, wrong password': (n) => { askPassword({ title: '🔒 This PDF needs a password', text: `Type the password to open <b>${esc(n)}.pdf</b>.`, ok: 'Open', err: 'That password is not right.' }); },
    'the permissions window': (n) => { askPassword({ title: '🔒 Protected', text: `The author of <b>${esc(n)}</b> doesn't allow changes.`, ok: 'OK' }); },
    'unsaved changes, one file': (n) => { askUnsaved([n + '.pdf']); },
    'unsaved changes, more files': (n) => { askUnsaved([n + '.pdf', 'b.pdf', n + '2.pdf']); },
    'a message': (n) => { alert(`Could not open ${n}.pdf\n\nThe file ${n}.pdf is damaged.`); },
    'recovered work': (n) => { document.querySelector('#dlg-recover .rec-list, #rec-list').innerHTML = `<div class="rec-item"><div class="rec-txt"><b>${n}</b><span>Changed today at 5:00 · 3 markups</span></div><button class="primary">Open</button><button>Delete</button></div>`; document.querySelector('#dlg-recover').showModal(); },
    'quick saving folders': (n) => { window.loadFolders = async () => [{ name: n, kind: 'directory' }]; openFoldersDialog(false); },
    'compare with': (n) => { document.querySelector('#cmp-files').innerHTML = `<button>${eico('page')}${n}.pdf</button><button>${eico('page')}b.pdf</button>`; document.querySelector('#dlg-cmp').showModal(); },
    'signatures': (n) => { S.sigs.items = [{ id: 'a', name: n, strokes: [[[0, 0], [20, 8], [40, 2]]], aspect: 4 }]; S.sigs.fav = 'a'; openSigManager(); },
  };
  for (const width of [1200, 640]) { await p.setViewportSize({ width, height: 800 }); let i = 0;
    for (const [what, open] of Object.entries(ways)) {
      await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.waitForTimeout(60);
      await p.evaluate(open, LONG); await p.waitForTimeout(160);
      const r = await p.evaluate((n) => {
        const d = [...document.querySelectorAll('dialog[open]')].at(-1); if (!d) return { none: true };
        const box = d.getBoundingClientRect(), pad = parseFloat(getComputedStyle(d).paddingRight), out = [];
        const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
        for (let t; (t = w.nextNode());) { if (!t.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(t); const cut = getComputedStyle(t.parentNode).textOverflow === 'ellipsis'; if (!cut) for (const q of g.getClientRects()) if (q.width && q.right > box.right - Math.min(pad, 12) + .5) out.push(t.data.slice(0, 20)); }
        for (const i of d.querySelectorAll('.ei')) if (i.getClientRects().length && i.getBoundingClientRect().width < 10) out.push('squashed icon');
        const btns = [...d.querySelectorAll('button')].filter((x) => x.offsetWidth && x.getBoundingClientRect().right > box.right - 4);
        const wide = [d, ...d.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth);
        return { id: d.id, w: Math.round(box.width), shown: d.textContent.includes(n.slice(0, 30)), out, wide: wide.map((e) => e.id || e.className), btns: btns.length };
      }, LONG);
      if (SHOT) await p.screenshot({ path: `${SHOT}${width}-${i++}.png` });
      check(!r.none && r.shown && !r.out.length && !r.wide.length && !r.btns && r.w <= 680, `${width}: ${what}`, JSON.stringify(r));
    } }
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close(); console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
})();

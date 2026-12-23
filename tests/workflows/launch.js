// PDFs opened from Windows (Explorer) arrive one launch at a time, moments apart. They all become tabs in the one
// window, in order, with the first showing; a file already open shows its own tab; and nothing takes over while a
// window, the Pages view or Make form is open. The browser's launch queue is played by the test.
const fs = require('fs'), path = require('path');
const URL = process.env.QP_URL || 'http://127.0.0.1:8125';
let fails = 0; const check = (ok, n, d = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${n}${ok || !d ? '' : '  → ' + d}`); if (!ok) fails++; };
(async () => {
  const { b, p } = await require('./profile')({ viewport: { width: 1400, height: 850 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push(d.message()); d.accept(); });
  await p.addInitScript(() => { Object.defineProperty(window, 'launchQueue', { value: { setConsumer(f) { window.sendLaunch = (files) => f({ files }); } } }); });
  await p.goto(URL + '/'); await p.waitForFunction(() => window.sendLaunch);
  const pdf = fs.readFileSync(path.join(__dirname, 'fixtures', 'five.pdf')).toString('base64');
  await p.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), dir = await navigator.storage.getDirectory();
    window.file = async (n) => { const h = await dir.getFileHandle(n + '.pdf', { create: true }); const w = await h.createWritable(); await w.write(bytes); await w.close(); return h; };
    window.hs = []; for (let i = 1; i <= 16; i++) hs.push(await file('R' + i));
  }, pdf);
  const tabs = () => p.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.title.replace(/\.pdf/, '') + (t.classList.contains('cur') ? '*' : '')).join(' '));
  await p.evaluate(async () => { for (let i = 0; i < 10; i++) { sendLaunch([hs[i]]); await new Promise((r) => setTimeout(r, 40)); } });
  await p.waitForTimeout(3500);
  check(await tabs() === 'R1* R2 R3 R4 R5 R6 R7 R8 R9 R10', 'ten files, ten launches: ten tabs, the first showing', await tabs());
  await p.evaluate(() => sendLaunch([hs[6]])); await p.waitForTimeout(2000);
  check(await tabs() === 'R1 R2 R3 R4 R5 R6 R7* R8 R9 R10', 'a file already open: its own tab, no second copy', await tabs());
  await p.waitForTimeout(6500);                     // a new lot, the repeats seconds apart
  await p.evaluate(async () => { for (let i = 0; i < 4; i++) sendLaunch([hs[10]]); await new Promise((r) => setTimeout(r, 3000)); sendLaunch([hs[10]]); }); await p.waitForTimeout(2500);
  check(await tabs() === 'R1 R2 R3 R4 R5 R6 R7 R8 R9 R10 R11*', 'the same file sent five times: one tab, showing', await tabs());
  check(/same file 5 times/.test(await p.textContent('#toast')), 'and it says the others never arrived', await p.textContent('#toast'));
  await p.evaluate(() => { window.showOpenFilePicker = async (o) => { window.asked = o.startIn?.name || ''; return [hs[10], hs[0], hs[1]]; }; });
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/rest.png', clip: { x: 0, y: 0, width: 1400, height: 260 } });
  await p.click('#toast-rest'); await p.waitForTimeout(900);
  check(await p.evaluate(() => window.asked) === 'R11.pdf' && !(await p.evaluate(() => /same file/.test(document.querySelector('#toast.on')?.textContent || ''))), 'its button opens that folder for the rest');
  const during = async (what, open, close, i) => {
    await open(); await p.waitForTimeout(700); const before = (await tabs()).match(/R\d+\*/)[0];
    await p.evaluate((k) => sendLaunch([hs[k]]), i); await p.waitForTimeout(1500);
    const t = await tabs(); check(t.includes(before) && t.endsWith(' R' + (i + 1)), `${what} open: the file waits in a tab`, t);
    await close(); await p.waitForTimeout(500);
  };
  await during('Password window', () => p.click('#lock-badge'), () => p.keyboard.press('Escape'), 11);
  await during('Pages view', () => p.click('#b-pages'), () => p.click('#b-pages'), 12);
  await during('Make form', () => p.click('#b-form'), () => p.click('#fb-cancel'), 13);
  await p.evaluate(() => sendLaunch([hs[14]])); await p.waitForTimeout(2000);
  check((await tabs()).endsWith('R15*'), 'afterwards files show straight away again', await tabs());
  await p.evaluate(() => { window.showOpenFilePicker = async (o) => { window.asked = o.startIn?.name || ''; return [hs[15]]; }; });
  await p.click('#tab-add'); await p.waitForTimeout(1500);
  check(await p.evaluate(() => window.asked) === 'R15.pdf' && (await tabs()).endsWith('R16*'), '+ starts in the folder of the file showing', await p.evaluate(() => window.asked));
  await p.evaluate(() => sendLaunch([])); await p.click('#b-settings'); await p.click('#dlg-settings [data-pane="about"]'); await p.waitForTimeout(300);
  const log = await p.locator('#dlg-settings .set-abt-win').innerText();
  check(/^Opened from Windows, 21 times:/.test(log) && /R15\.pdf/.test(log) && /no file$/.test(log), 'About lists what the browser handed over', log);
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/log.png' });
  await p.keyboard.press('Escape');
  // Chrome and Edge keep an installed app's allowed files and folders for good, but only if the address's own front page
  // is inside the app (they look the app up by it). pdFU lives at /pdFU/, so its scope is one level up
  const m = await p.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()));
  check(new globalThis.URL(m.scope, 'https://x.io/pdFU/').pathname === '/' && new globalThis.URL(m.start_url, 'https://x.io/pdFU/').pathname === '/pdFU/', 'allowed folders stay allowed after a restart (scope)', m.scope);
  check(!errs.length, 'no page errors', errs.join('; '));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();

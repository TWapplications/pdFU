// Recent files, in every place and after every kind of start
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const exe = process.argv[2], live = process.argv[3] === 'live', out = process.argv[4];
const ps = (c) => spawnSync('powershell', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).stdout.trim();
const desk = ps("[Environment]::GetFolderPath('Desktop')"), docs = ps("[Environment]::GetFolderPath('MyDocuments')"), dl = path.join(process.env.USERPROFILE, 'Downloads');
const src = 'tests/workflows/fixtures/five.pdf', sl = (t) => new Promise((r) => setTimeout(r, t));
const where = { 'desktop.pdf': desk, 'in folder.pdf': path.join(desk, 'a folder'), 'documents.pdf': docs, 'downloads.pdf': dl, 'network.pdf': '\\\\localhost\\c$\\share test', 'hash #1 & 50%.pdf': docs, 'upper.PDF': docs };
const files = Object.entries(where).map(([n, d]) => { fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(src, path.join(d, n)); return path.join(d, n); });
const env = { ...process.env, PDFU_TEST_DATA: path.join(process.env.TEMP, 'pdfu-recent-' + (live ? 'live' : 'local')), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9333' };
if (live) delete env.PDFU_TEST_PAGE; else env.PDFU_TEST_PAGE = 'http://127.0.0.1:8125/';
let b, p; const logs = [];
const start = async (args = []) => {
  spawn(exe, args, { env, detached: true, stdio: 'ignore' });
  b = null; for (let i = 0; i < 40 && !b; i++) { b = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null); if (!b) await sl(500); }
  p = null; for (let i = 0; i < 60 && !p; i++) { p = b.contexts().flatMap((c) => c.pages()).find((q) => /127\.0\.0\.1:8125|github\.io/.test(q.url())); if (!p) await sl(300); }
  p.on('console', (m) => { if (m.type() !== 'log') logs.push(m.text().slice(0, 200)); }); p.on('dialog', (d) => { logs.push('dialog ' + d.message()); d.dismiss(); });
  await p.waitForFunction(() => window.QuickPDF && window.pdfuShell, null, { timeout: 40000 });
};
const stop = async () => { await p.evaluate(() => pdfuShell.call('close')).catch(() => {}); await b.close().catch(() => {}); await sl(2500); spawnSync('taskkill', ['/im', 'pdFU.exe', '/f']); await sl(1000); };
const tabs = () => p.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()).join(', ') + ' now ' + QuickPDF.S.fileName);
const wins = () => ps(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $r=[Windows.Automation.AutomationElement]::RootElement; foreach($w in $r.FindAll('Children',[Windows.Automation.Condition]::TrueCondition)){ if((Get-Process -Id $w.Current.ProcessId).Name -eq 'pdFU'){ 'WINDOW ' + $w.Current.Name; foreach($t in $w.FindAll('Descendants',(New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty),([Windows.Automation.ControlType]::Text)))){ if($t.Current.FrameworkId -ne 'Chrome'){ $t.Current.Name } } } }`).replace(/\s+/g, ' ').slice(0, 600);
const wait = (f, a, t = 9000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
const closeAll = async () => { for (let i = 0; i < 12 && await p.evaluate(() => !!QuickPDF.S.pdf); i++) { await p.evaluate(() => { closeTabAt(S.listIdx); }); await sl(500); } await p.keyboard.press('Escape'); await sl(500); };
const each = async (when) => {
  await p.waitForSelector('.rc-row', { timeout: 8000 }).catch(() => {});
  const names = await p.$$eval('.rc-row .rc-name', (l) => l.map((x) => x.textContent)); console.log(when, 'listed:', names.join(' | '));
  for (const n of names) {
    logs.length = 0; const t0 = Date.now();
    const before = await p.evaluate(async (n) => { const r = (await recentList()).find((x) => x.name.replace(/\.pdf$/i, '') === n); return r ? 'found' : 'missing'; }, n).catch((e) => e.message);
    await p.locator('.rc-row', { has: p.locator('.rc-name', { hasText: n }) }).first().click({ timeout: 4000 }).catch((e) => logs.push(e.message.slice(0, 200)));
    const ok = await wait((n) => QuickPDF.S.pdf && QuickPDF.S.fileName.replace(/\.pdf$/i, '') === n, n);
    console.log(ok ? 'ok  ' : 'FAIL', when, n, Date.now() - t0 + 'ms', before, ok ? '' : logs.join(' / ') + ' ' + await p.evaluate(() => (document.querySelector('dialog[open]')?.innerText || '') + document.querySelector('#toast')?.innerText));
    if (!ok) { console.log('   ', await p.evaluate(async (n) => { const o = [], r = (await recentList()).find((x) => x.name.replace(/\.pdf$/i, '') === n); const t = (q) => Promise.race([q, new Promise((_, f) => setTimeout(() => f(Error('no answer')), 4000))]); try { o.push('query ' + await t(r.handle.queryPermission({ mode: 'read' }))); o.push('request ' + await t(r.handle.requestPermission({ mode: 'read' }))); o.push('size ' + (await t(r.handle.getFile())).size); } catch (e) { o.push(e.name + ' ' + e.message); } return o.join(', '); }, n)); await p.keyboard.press('Escape'); }
    await closeAll();
  }
};
(async () => {
  await start(files.slice(0, 3)); console.log(live ? 'LIVE PAGE' : 'LOCAL PAGE', await p.evaluate(() => navigator.userAgent)); await wait(() => document.querySelectorAll('.tab').length >= 3); await sl(1500);
  for (const f of files.slice(3)) { spawn(exe, [f], { env, detached: true, stdio: 'ignore' }); await sl(3000); console.log('opened', f, '->', await tabs(), '|', wins()); }
  await closeAll(); await each('same window');
  await stop(); await start(); await each('after closing');
  await stop(); await start(); await each('third start');
  await stop(); await start([files[0]]); await sl(2500); await closeAll(); await each('started by a file');
  spawnSync('taskkill', ['/im', 'pdFU.exe', '/f']); await sl(2500); await start(); await each('after a crash');
  await stop();
})().catch((e) => { console.log('FAIL', e.message, logs.join(' / ')); }).finally(() => { spawnSync('taskkill', ['/im', 'pdFU.exe', '/f']); process.exit(0); });

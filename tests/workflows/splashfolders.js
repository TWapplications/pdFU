// Settings → Quick saving folders → "Show them on the start screen": off by default (the start screen shows no
// folders); on, it shows the folders ticked below it; unticking one hides it.
const { chromium } = require('playwright');
const BASE = process.env.QP_URL || 'http://127.0.0.1:8125';
const fails = [];
const check = (ok, what, detail = '') => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (detail ? '  [' + detail + ']' : '')); if (!ok) fails.push(what); };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 900 } }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/'); await p.waitForFunction(() => window.QuickPDF);
  await p.evaluate(async () => { const root = await navigator.storage.getDirectory(); for (const n of ['Job files', 'Reports']) await QuickPDF.addFolder(await root.getDirectoryHandle(n, { create: true })); });
  await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  const shown = () => p.$$eval('#recent .rc-folder', (r) => r.map((x) => x.textContent.replace('📁', '').trim()).join(', '));
  check(await shown() === '', 'off by default: no folders on the start screen', await shown());
  await p.click('#b-settings'); await p.waitForTimeout(400);
  check(await p.isDisabled('#set-splash [data-splash="Reports"]'), 'the folder tick boxes wait for the main one');
  await p.check('#set-splash-on'); await p.waitForTimeout(300);
  await p.screenshot({ path: process.env.QP_SHOT || '/dev/null' }).catch(() => {});
  await p.uncheck('#set-splash [data-splash="Job files"]'); await p.waitForTimeout(300);
  await p.click('#set-close'); await p.waitForTimeout(300);
  check(await shown() === 'Reports', 'on: the ticked folders show, unticked ones don\'t', await shown());
  await p.reload(); await p.waitForFunction(() => window.QuickPDF); await p.waitForTimeout(800);
  check(await shown() === 'Reports', 'remembered after a restart', await shown());
  check(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails.length ? 'FAILED: ' + fails.join('; ') : 'ALL PASSED');
  process.exit(fails.length ? 1 : 0);
})();

// A page in a normal (not private) browser window with an empty profile of its own. For tests where pdFU remembers a
// file or folder: Chromium 153 crashes when a private window stores one, and Playwright's usual windows are private.
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
module.exports = async (options) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfu-test-'));
  const b = await chromium.launchPersistentContext(dir, options);
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  return { b, p: b.pages()[0] || await b.newPage() };
};

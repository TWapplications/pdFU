// Loaded before each test by run_all.sh: use the full Chromium, as Edge and Chrome are, not Playwright's cut-down
// "headless shell", which crashes when a page remembers a file (recent files, quick saving folders).
const { chromium } = require('playwright');
const launch = chromium.launch.bind(chromium);
chromium.launch = (o = {}) => launch({ channel: 'chromium', ...o });

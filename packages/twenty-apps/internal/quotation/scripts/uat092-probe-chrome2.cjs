const { chromium } = require('playwright');
const URL = 'http://glorious-aqua-whale.localhost:3002/healthz';
const variants = [['ipv6-off-only', ['--disable-ipv6']], ['ipv6-off-noquic', ['--disable-ipv6', '--disable-quic']], ['prefer-ipv4', ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']]];
(async () => {
  for (const [name, args] of variants) {
    const browser = await chromium.launch({ headless: true, channel: 'chrome', args });
    const page = await browser.newPage();
    try { const r = await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 12000 }); console.log(name, '=>', r && r.status()); }
    catch (e) { console.log(name, '=> FAIL', String(e).split('\n')[0].slice(0, 100)); }
    await browser.close();
  }
})();

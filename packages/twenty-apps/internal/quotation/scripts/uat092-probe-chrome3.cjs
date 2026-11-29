const { chromium } = require('playwright');
const URL = 'http://glorious-aqua-whale.localhost:3002/healthz';
const variants = [
  ['no-proxy', ['--no-proxy-server']],
  ['exact-map', ['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1']],
  ['exact-map-noquic-noproxy', ['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1', '--no-proxy-server', '--disable-quic', '--disable-features=UseDnsHttpsSvcbAlpn']],
];
(async () => {
  for (const [name, args] of variants) {
    const browser = await chromium.launch({ headless: true, channel: 'chrome', args });
    const page = await browser.newPage();
    try { const r = await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 12000 }); console.log(name, '=>', r && r.status()); }
    catch (e) { console.log(name, '=> FAIL', String(e).split('\n')[0].slice(0, 90)); }
    await browser.close();
  }
})();

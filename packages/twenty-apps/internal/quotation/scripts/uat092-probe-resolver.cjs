const { chromium } = require('playwright');
const variants = [
  { name: 'native', args: [] },
  { name: 'map-specific', args: ['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1'] },
  { name: 'map-all', args: ['--host-resolver-rules=MAP * 127.0.0.1'] },
  { name: 'ipv4-explicit', args: ['--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1', '--disable-ipv6'] },
];
(async () => {
  for (const variant of variants) {
    const browser = await chromium.launch({ headless: true, channel: 'chrome', args: variant.args });
    const page = await browser.newPage();
    try {
      const response = await page.goto('http://glorious-aqua-whale.localhost:3002/healthz', { waitUntil: 'domcontentloaded', timeout: 20000 });
      console.log(variant.name, '=>', response && response.status(), page.url());
    } catch (e) {
      console.log(variant.name, '=> FAIL', String(e).split('\n')[0]);
    }
    await browser.close();
  }
})();

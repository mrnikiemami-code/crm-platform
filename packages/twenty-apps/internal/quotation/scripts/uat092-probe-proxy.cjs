const { chromium } = require('playwright');
const variants = [
  { name: 'no-proxy', args: ['--no-proxy-server'] },
  { name: 'bypass', args: ['--proxy-bypass-list=*'] },
  { name: 'direct-resolver', args: ['--no-proxy-server', '--host-resolver-rules=MAP glorious-aqua-whale.localhost 127.0.0.1'] },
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

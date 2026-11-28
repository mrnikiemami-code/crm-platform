const { chromium } = require('playwright');
const variants = [
  { name: 'direct-scheme', args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] },
  { name: 'no-proxy-server', args: ['--no-proxy-server', '--disable-features=NetworkServiceSandbox'] },
  { name: 'edge-direct', channel: 'msedge', args: ['--proxy-server=direct://', '--proxy-bypass-list=*'] },
];
(async () => {
  for (const variant of variants) {
    const browser = await chromium.launch({ headless: true, channel: variant.channel ?? 'chrome', args: variant.args });
    const page = await browser.newPage();
    try {
      const response = await page.goto('http://glorious-aqua-whale.localhost:3002/healthz', { waitUntil: 'domcontentloaded', timeout: 15000 });
      console.log(variant.name, '=>', response && response.status(), (await page.locator('body').innerText()).slice(0,80));
    } catch (e) { console.log(variant.name, '=> FAIL', String(e).split('\n')[0]); }
    await browser.close();
  }
})();

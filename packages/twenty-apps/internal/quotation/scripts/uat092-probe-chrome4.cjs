const { chromium } = require('playwright');
const targets = ['http://glorious-aqua-whale.localhost:3999/', 'http://glorious-aqua-whale.localhost:3002/healthz', 'http://127.0.0.1:3002/healthz', 'http://localhost:3002/healthz'];
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  for (const url of targets) {
    const page = await browser.newPage();
    try { const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 }); console.log(url, '=>', r && r.status()); }
    catch (e) { console.log(url, '=> FAIL', String(e).split('\n')[0].match(/net::[A-Z_]+/)?.[0] || 'ERR'); }
    await page.close();
  }
  await browser.close();
})();

const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    url.hostname = '127.0.0.1';
    await route.continue({ url: url.toString(), headers: { ...request.headers(), host: 'glorious-aqua-whale.localhost:3002' } });
  });
  try {
    const response = await page.goto('http://glorious-aqua-whale.localhost:3002/healthz', { waitUntil: 'domcontentloaded', timeout: 20000 });
    console.log('route rewrite =>', response && response.status());
  } catch (e) { console.log('route rewrite FAIL', String(e).split('\n')[0]); }
  await browser.close();
})();

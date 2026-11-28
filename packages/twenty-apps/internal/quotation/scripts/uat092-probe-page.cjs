const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0,200)));
  page.on('requestfailed', (r) => { if (!r.url().includes('localhost:3002')) console.log('[failed]', r.url().slice(0,140), r.failure()?.errorText); });
  await page.goto('http://localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(8000);
  console.log('URL:', page.url());
  console.log('root children:', await page.evaluate(() => document.getElementById('root')?.children.length ?? -1));
  console.log('body:', (await page.locator('body').innerText()).slice(0,800).replace(/\n+/g,' | '));
  await browser.close();
})().catch((e)=>{console.error('FAIL',e);process.exit(1)});

const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();
  const seen = [];
  page.on('request', (r) => { const u = r.url(); if (!seen.includes(u)) { seen.push(u); if (!u.includes('localhost:3002/assets')) console.log('REQ', r.method(), u.slice(0,160)); } });
  page.on('requestfailed', (r) => console.log('FAILED', r.url().slice(0,160), r.failure()?.errorText));
  await page.goto('http://localhost:3002/welcome', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(12000);
  console.log('cookies:', (await context.cookies()).map(c=>c.name+'@'+c.domain).join(', '));
  console.log('URL:', page.url());
  await browser.close();
})().catch((e)=>{console.error('FAIL',e);process.exit(1)});

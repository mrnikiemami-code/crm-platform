const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  for (const route of ['/objects/quotations', '/objects/quotation', '/objects/opportunities']) {
    try {
      await page.goto('http://glorious-aqua-whale.localhost:3002' + route, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(9000);
      const info = await page.evaluate(() => ({
        url: location.pathname,
        tables: document.querySelectorAll('[role="table"]').length,
        rows: document.querySelectorAll('[role="row"]').length,
        grids: document.querySelectorAll('[class*="table"], [class*="record-table"]').length,
        text: document.body.innerText.replace(/\n+/g, ' ').slice(0, 110),
      }));
      console.log(route, '=>', JSON.stringify(info));
    } catch (e) { console.log(route, '=> FAIL', String(e).split('\n')[0].slice(0, 80)); }
  }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

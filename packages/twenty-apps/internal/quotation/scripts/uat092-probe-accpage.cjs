const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const BASE = 'http://glorious-aqua-whale.localhost:3002';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  for (const id of ['20c28688-fc16-42f8-a231-9d5735d1b2c2','1d8e1714-90d9-4c1b-a5fa-34e6c0c47b50']) {
    await page.goto(`${BASE}/page/${id}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(9000);
    const info = await page.evaluate(() => ({
      url: location.pathname,
      tabs: Array.from(document.querySelectorAll('[role="tab"]')).map((n) => n.textContent.trim().slice(0, 20)),
      selects: document.querySelectorAll('select').length,
      text: document.body.innerText.replace(/\n+/g, ' | ').slice(0, 200),
    }));
    console.log(id, '=>', JSON.stringify(info, null, 1));
  }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

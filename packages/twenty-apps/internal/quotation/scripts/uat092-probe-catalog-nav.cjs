const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const BASE = 'http://glorious-aqua-whale.localhost:3002';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(BASE + '/settings', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(8000);
  const tabs = await page.evaluate(() => Array.from(document.querySelectorAll('nav a, [role="tab"], button')).map((n) => (n.textContent || '').trim().slice(0, 26)).filter((t) => t.length > 1).slice(0, 40));
  console.log('SETTINGS_TABS', JSON.stringify(tabs));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

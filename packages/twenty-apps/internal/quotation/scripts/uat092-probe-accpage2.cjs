const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);
  const info = await page.evaluate(() => ({
    navItems: Array.from(document.querySelectorAll('button, a, [role="tab"]')).map((n) => (n.textContent || '').trim()).filter((t) => t.length > 2 && t.length < 30).slice(0, 25),
    selects: document.querySelectorAll('select').length,
    checkboxes: document.querySelectorAll('input[type=checkbox]').length,
    text: document.body.innerText.replace(/\n+/g, ' | ').slice(0, 400),
  }));
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

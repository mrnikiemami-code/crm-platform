const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const roots = Array.from(document.querySelectorAll('[class*="tax-root"], [dir]')).slice(0, 8).map((el) => ({ cls: String(el.className).slice(0, 30), dir: el.getAttribute('dir'), tag: el.tagName }));
    return { roots, htmlDir: document.documentElement.getAttribute('dir'), bodyDir: document.body.getAttribute('dir'), htmlLang: document.documentElement.getAttribute('lang') };
  }), null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const trigger = page.locator('button[aria-label^="عملیات "]').first();
  const info = await trigger.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    const style = getComputedStyle(node);
    return { rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, top: top ? top.tagName + '.' + top.className + ' aria=' + top.getAttribute('aria-label') : null, display: style.display, visibility: style.visibility, pointerEvents: style.pointerEvents, disabled: node.disabled };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

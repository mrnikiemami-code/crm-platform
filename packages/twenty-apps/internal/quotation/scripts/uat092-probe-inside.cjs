const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const clickCenter = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  const openCreate = async () => {
    await clickCenter(page.getByRole('tab', { name: /واحد/ }).first());
    await page.waitForTimeout(2000);
    await clickCenter(page.getByRole('button', { name: 'واحد جدید' }).first());
    await page.waitForTimeout(1200);
  };
  await openCreate();
  console.log('title click ->', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  const tb = await page.locator('[role="dialog"] h3').first().evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(tb.x, tb.y);
  await page.waitForTimeout(900);
  console.log('after clicking the dialog TITLE, dialogs =', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  await openCreate();
  const lb = await page.locator('[role="dialog"] label').first().evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + 5, y: r.y + 5 }; });
  await page.mouse.click(lb.x, lb.y);
  await page.waitForTimeout(900);
  console.log('after clicking a LABEL, dialogs =', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

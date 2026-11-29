const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const PAGE_PATH = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE_PATH = process.env.CRM_STATE ?? path.join(os.tmpdir(), 'crm129-origin-auth-msedge.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1660, height: 1000 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE_PATH}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(12000);

  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height, tag: node.tagName, id: node.id };
    });
    console.log('PRESS_BOX', JSON.stringify(box));
    await page.mouse.click(box.x, box.y);
  };

  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(3000);
  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1500);

  const active0 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, id: document.activeElement?.id, cls: document.activeElement?.className }));
  console.log('ACTIVE_BEFORE', JSON.stringify(active0));

  await press(page.locator('#unit-name'));
  const active1 = await page.evaluate(() => ({ tag: document.activeElement?.tagName, id: document.activeElement?.id, cls: document.activeElement?.className }));
  console.log('ACTIVE_AFTER', JSON.stringify(active1));

  await page.keyboard.type('TESTNAME', { delay: 25 });
  await page.waitForTimeout(600);
  console.log('VALUE_TYPED', JSON.stringify(await page.locator('#unit-name').inputValue()));

  await page.locator('#unit-name').fill('FILLNAME');
  await page.waitForTimeout(600);
  console.log('VALUE_FILLED', JSON.stringify(await page.locator('#unit-name').inputValue()));

  console.log('DIALOG_TEXT', (await page.locator('[role="dialog"]').innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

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
  await page.waitForTimeout(11000);

  const press = async (locator) => {
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const dumpSurface = async (label) => {
    console.log(`\n===== ${label} =====`);
    console.log('TABS', JSON.stringify(await page.getByRole('tab').evaluateAll((n) => n.map((x) => (x.innerText || '').trim())), null, 1));
    console.log('BUTTONS', JSON.stringify(await page.locator('[role="dialog"], .tl-root, .rl-root, .ul-root, .cur-root, [class*="register"]').first().locator('button').evaluateAll((n) => n.map((x) => ({ t: (x.innerText || '').trim().slice(0, 22), aria: x.getAttribute('aria-label'), cls: x.className }))), null, 1));
  };

  await press(page.getByRole('tab', { name: /مالیات و عوارض/ }).first());
  await page.waitForTimeout(3000);
  await dumpSurface('taxes');
  console.log('TAX_ROWS', JSON.stringify(await page.locator('.tl-row').evaluateAll((n) => n.map((x) => (x.innerText || '').replace(/\s+/g, ' ').slice(0, 90))), null, 1));

  await press(page.getByRole('tab', { name: /ارزها/ }).first());
  await page.waitForTimeout(3000);
  await dumpSurface('currencies');
  console.log('CUR_ROWS', JSON.stringify(await page.locator('.cr-row, .cur-row, .cl-row, .tl-row, .ul-row').evaluateAll((n) => n.map((x) => ({ cls: x.className, t: (x.innerText || '').replace(/\s+/g, ' ').slice(0, 90) }))), null, 1));

  await press(page.getByRole('tab', { name: /قواعد رُند/ }).first());
  await page.waitForTimeout(3000);
  await dumpSurface('rounding');
  console.log('ROUND_ROWS', JSON.stringify(await page.locator('.rl-row, .rr-row').evaluateAll((n) => n.map((x) => ({ cls: x.className, t: (x.innerText || '').replace(/\s+/g, ' ').slice(0, 90) }))), null, 1));
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

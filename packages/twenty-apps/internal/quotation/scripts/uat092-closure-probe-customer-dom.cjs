// Read-only probe of the customer tab DOM under the campaign connection.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const cc = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(9000);
  const rail = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter((text) => /مشتری|کالا|اتصال|پیش‌نیاز/.test(text)));
  console.log('RAIL', JSON.stringify(rail.slice(0, 12)));
  const target = page.getByRole('button', { name: /مشتریان/ }).first();
  console.log('CUSTOMER_TAB_COUNT', await target.count());
  await cc(target);
  await page.waitForTimeout(6000);

  const state = await page.evaluate(() => ({
    transferButtons: Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter((text) => /انتقال/.test(text)),
    checkboxes: Array.from(document.querySelectorAll('input[type=checkbox]')).map((node) => ({ label: node.getAttribute('aria-label'), checked: node.checked })).slice(0, 6),
    checkboxCount: document.querySelectorAll('input[type=checkbox]').length,
    rowCount: document.querySelectorAll('[role="row"]').length,
    alertText: Array.from(document.querySelectorAll('[role="alert"], .tl-err')).map((node) => (node.textContent || '').trim().slice(0, 80)),
    bodySlice: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  }));
  console.log('STATE', JSON.stringify(state, null, 1).slice(0, 1800));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

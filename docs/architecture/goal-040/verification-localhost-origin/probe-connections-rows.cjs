// List the rows on the connections tab exactly as the table renders them.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);
  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  await press(page.getByRole('button', { name: /^اتصال‌ها/ }).first());
  await page.waitForTimeout(4000);

  const dump = await page.evaluate(() => {
    const tables = [...document.querySelectorAll('table')].map((table) => ({
      rows: [...table.querySelectorAll('tr')].map((row) =>
        [...row.children].map((cell) => (cell.innerText || '').replace(/\s+/g, ' ').trim()),
      ),
    }));
    return { tables, text: (document.body.innerText || '').slice(0, 1600) };
  });
  console.log(JSON.stringify(dump, null, 2));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

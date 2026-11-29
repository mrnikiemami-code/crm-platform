// Visual evidence for the unit/tax ledger and the selected-tab pill.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);
const OUT = path.resolve(
  'docs/architecture/goal-040/verification-localhost-origin/screenshots',
);

(async () => {
  const fs = require('node:fs');
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };

  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);
  await page.screenshot({ path: path.join(OUT, 'tabs-active-tax.png') });

  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(OUT, 'tabs-active-units.png') });

  await press(page.getByRole('tab', { name: /مالیات و عوارض/ }).first());
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'tabs-active-tax-ledger.png') });

  console.log('SHOTS', fs.readdirSync(OUT).join(', '));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

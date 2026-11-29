// Reproduce the click on a visible row menu trigger and capture the result, then
// capture again with every outline suppressed, for a direct visual comparison.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);
const OUT = path.resolve('docs/architecture/goal-040/verification-localhost-origin/screenshots');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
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
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
    return box;
  };
  await press(page.getByRole('button', { name: /^اتصال‌ها/ }).first());
  await page.waitForTimeout(3500);

  const trigger = page.locator('[data-connection-id] button.fs-menu-trigger').first();
  const box = await press(trigger);
  await page.waitForTimeout(700);
  console.log('BOX', JSON.stringify(box));

  const shotBefore = path.join(OUT, 'ring-before-full.png');
  const shotAfter = path.join(OUT, 'ring-after-full.png');
  await page.screenshot({ path: shotBefore });
  await page.addStyleTag({ content: '* { outline: none !important; }' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotAfter });

  const left = Math.max(0, Math.round(box.x) - 45);
  const top = Math.max(0, Math.round(box.y) - 45);
  const region = {
    left,
    top,
    width: Math.min(120, 1660 - left),
    height: Math.min(120, 1000 - top),
  };
  await sharp(shotBefore).extract(region).resize({ width: 480, kernel: 'nearest' }).toFile(
    path.join(OUT, 'ring-before.png'),
  );
  await sharp(shotAfter).extract(region).resize({ width: 480, kernel: 'nearest' }).toFile(
    path.join(OUT, 'ring-after.png'),
  );
  console.log('REGION', JSON.stringify(region));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

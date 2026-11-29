// Final visual proof: click the row menu, then photograph the button's box plus a
// 8px margin, computed at the moment of the screenshot so scroll cannot skew it.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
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
  };
  await press(page.getByRole('button', { name: /^اتصال‌ها/ }).first());
  await page.waitForTimeout(3000);
  const trigger = page.locator('[data-connection-id] button.fs-menu-trigger').first();
  await press(trigger);
  await page.waitForTimeout(900);

  const shot = await page.evaluate(() => {
    const node = document.querySelector('[data-connection-id] button.fs-menu-trigger');
    const rect = node.getBoundingClientRect();
    const computed = getComputedStyle(node);
    return {
      clip: {
        x: Math.max(0, Math.round(rect.x) - 8),
        y: Math.max(0, Math.round(rect.y) - 8),
        width: Math.round(rect.width) + 16,
        height: Math.round(rect.height) + 16,
      },
      outlineStyle: computed.outlineStyle,
      outlineWidth: computed.outlineWidth,
      boxShadow: computed.boxShadow,
      border: `${computed.borderWidth} ${computed.borderStyle}`,
      expanded: node.getAttribute('aria-expanded'),
    };
  });
  const file = path.join(OUT, `ring-final-${CHANNEL}.png`);
  await page.screenshot({ path: file, clip: shot.clip });
  console.log(JSON.stringify({ channel: CHANNEL, ...shot, file }, null, 2));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

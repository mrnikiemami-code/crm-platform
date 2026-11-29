// Open a connection's edit form through its row menu and dump every field label
// with its box, so a misaligned label is measured rather than guessed.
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
    await page.waitForTimeout(150);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };

  await press(page.getByRole('button', { name: /^اتصال‌ها/ }).first());
  await page.waitForTimeout(3500);

  const menuButton = page.locator('[data-connection-id] button').last();
  await press(menuButton);
  await page.waitForTimeout(1200);
  await press(page.getByRole('menuitem', { name: 'ویرایش' }).first());
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(OUT, 'connection-form.png'), fullPage: true });

  const dump = await page.evaluate(() => {
    const leaves = [...document.querySelectorAll('*')].filter(
      (node) => node.children.length === 0 && (node.textContent ?? '').trim().length > 0,
    );
    const interesting = leaves.filter((node) =>
      /^[۰-۹\d]?\s*(نام اتصال|نرم‌افزار حسابداری|شماره حسابدار|نوع اتصال|حالت آزمایشی|آدرس سرویس|نام کاربری|رمز)/.test(
        (node.textContent ?? '').trim(),
      ),
    );
    return interesting.map((node) => {
      const rect = node.getBoundingClientRect();
      const field = node.parentElement;
      const fieldRect = field.getBoundingClientRect();
      const control = field.querySelector('input, select, textarea');
      const controlRect = control ? control.getBoundingClientRect() : null;
      return {
        text: (node.textContent ?? '').trim().slice(0, 40),
        labelY: Math.round(rect.y),
        labelX: Math.round(rect.x),
        field: {
          x: Math.round(fieldRect.x),
          y: Math.round(fieldRect.y),
          w: Math.round(fieldRect.width),
          h: Math.round(fieldRect.height),
        },
        fieldDisplay: getComputedStyle(field).display,
        control: controlRect
          ? { x: Math.round(controlRect.x), y: Math.round(controlRect.y), w: Math.round(controlRect.width) }
          : null,
      };
    });
  });
  console.log('FIELDS', JSON.stringify(dump, null, 2));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

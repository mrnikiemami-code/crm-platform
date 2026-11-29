// Read-only probe: poll the mapped row for 25s to see whether its checkbox flips back.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const ITEM = 'لایسنس آنتی‌ویروس یک‌ساله';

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
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4000);

  const rowState = () =>
    page.evaluate((name) => {
      const row = Array.from(document.querySelectorAll('[role="row"]')).find((node) => (node.innerText || '').includes(name));
      if (!row) return { found: false };
      const box = row.querySelector('input[type=checkbox]');
      return {
        found: true,
        disabled: box ? box.disabled : null,
        text: row.innerText.replace(/\s+/g, ' ').slice(0, 120),
      };
    }, ITEM);

  const trigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  await cc(trigger);
  await page.waitForTimeout(1800);
  const dialog = page.locator('[role="dialog"]').last();
  const input = dialog.locator('input').first();
  await cc(input);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('001', { delay: 20 });
  await page.waitForTimeout(1300);
  await cc(page.locator('[role="option"]').first());
  await page.waitForTimeout(800);
  await cc(dialog.getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(800);
  await cc(dialog.getByRole('button', { name: 'انجام شد' }).first());

  for (let tick = 1; tick <= 25; tick += 1) {
    await page.waitForTimeout(1000);
    if (tick % 2 === 0) console.log(`T+${tick}s`, JSON.stringify(await rowState()));
  }
  const buttons = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter((text) => /انتقال/.test(text)));
  console.log('BUTTONS', JSON.stringify(buttons));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

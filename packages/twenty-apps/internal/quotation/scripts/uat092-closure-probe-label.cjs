// Read-only probe: after mapping 2001, does the aria-label selector resolve, and why not?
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

  const trigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  await cc(trigger);
  await page.waitForTimeout(1800);
  const dialog = page.locator('[role="dialog"]').last();
  await cc(dialog.locator('input').first());
  await page.keyboard.press('Control+A');
  await page.keyboard.type('001', { delay: 20 });
  await page.waitForTimeout(1300);
  await cc(page.locator('[role="option"]').first());
  await page.waitForTimeout(800);
  await cc(dialog.getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(800);
  await cc(dialog.getByRole('button', { name: 'انجام شد' }).first());
  await page.waitForTimeout(3000);

  console.log('SELECTOR_COUNT', await page.locator(`input[type=checkbox][aria-label="انتخاب ${ITEM}"]`).count());
  const labels = await page.evaluate(() => Array.from(document.querySelectorAll('input[type=checkbox]')).map((node) => JSON.stringify(node.getAttribute('aria-label'))));
  console.log('LABELS_MATCHING', JSON.stringify(labels.filter((label) => /آنتی/.test(label))));
  console.log('TARGET_LABEL_JSON', JSON.stringify(`انتخاب ${ITEM}`));
  console.log('LABEL_COUNT_TOTAL', labels.length);

  const box = page.locator(`input[type=checkbox][aria-label="انتخاب ${ITEM}"]`).first();
  if ((await box.count()) > 0) {
    console.log('BOX_DISABLED', await box.isDisabled());
    await cc(box);
    await page.waitForTimeout(1500);
    console.log('BOX_CHECKED', await box.isChecked());
    console.log('TRANSFER_BUTTONS', JSON.stringify(await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter((text) => /انتقال/.test(text)))));
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

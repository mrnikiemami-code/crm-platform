// Read-only probe of catalog row checkbox state after a mapping.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const ITEM = 'خدمات طراحی شبکه';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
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

  const dump = async (label) => {
    const state = await page.evaluate(() =>
      Array.from(document.querySelectorAll('input[type=checkbox]')).map((node) => {
        const row = node.closest('[role="row"], tr');
        return {
          label: node.getAttribute('aria-label'),
          disabled: node.disabled,
          row: row ? row.innerText.replace(/\s+/g, ' ').slice(0, 60) : null,
        };
      }),
    );
    console.log(label, JSON.stringify(state.filter((entry) => entry.label && /تنظیم|انتخاب/.test(entry.label)).slice(0, 8), null, 0));
  };
  await dump('BEFORE');

  const trigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'ویرایش نگاشت' }).first();
  const newTrigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  console.log('EDIT_TRIGGER', await trigger.count(), 'NEW_TRIGGER', await newTrigger.count());
  if (await newTrigger.count()) {
    await cc(newTrigger);
    await page.waitForTimeout(1500);
    const input = page.locator('[role="dialog"] input').first();
    await cc(input);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('001', { delay: 20 });
    await page.waitForTimeout(1200);
    const optionText = await page.locator('[role="option"]').first().innerText().catch(() => 'NONE');
    console.log('OPTION', JSON.stringify(optionText));
    await cc(page.locator('[role="option"]').first());
    await page.waitForTimeout(600);
    await cc(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
    await page.waitForTimeout(600);
    await cc(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(2500);
  }
  await dump('AFTER');
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

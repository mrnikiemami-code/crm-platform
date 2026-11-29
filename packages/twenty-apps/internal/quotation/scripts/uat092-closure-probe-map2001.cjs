// Read-only probe of the 2001 row after mapping.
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

  const report = async (label) =>
    console.log(label, JSON.stringify(await page.evaluate((name) => {
      const rows = Array.from(document.querySelectorAll('[role="row"]'));
      const row = rows.find((node) => (node.innerText || '').includes(name));
      const boxes = Array.from(document.querySelectorAll('input[type=checkbox]'));
      return {
        rowCount: rows.length,
        found: Boolean(row),
        text: row ? row.innerText.replace(/\s+/g, ' ').slice(0, 220) : null,
        checkbox: row ? (() => { const box = row.querySelector('input[type=checkbox]'); return box ? { disabled: box.disabled, label: box.getAttribute('aria-label') } : null; })() : null,
        totalBoxes: boxes.length,
        pageText: (document.body.innerText.match(/نمایش|صفحه[^\n]{0,40}/g) || []).slice(0, 3),
      };
    }, ITEM)));

  await report('BEFORE');
  const trigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  console.log('TRIGGER_COUNT', await trigger.count());
  await cc(trigger);
  await page.waitForTimeout(1600);
  console.log('DIALOG_INPUTS', await page.locator('[role="dialog"] input').count(), 'KINDS', JSON.stringify(await page.locator('[role="dialog"]').innerText().then((text) => text.replace(/\s+/g, ' ').slice(0, 200))));
  const input = page.locator('[role="dialog"] input').first();
  await cc(input);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('001', { delay: 20 });
  await page.waitForTimeout(1200);
  console.log('OPTIONS', JSON.stringify((await page.locator('[role="option"]').allInnerTexts()).slice(0, 3)));
  await cc(page.locator('[role="option"]').first());
  await page.waitForTimeout(700);
  await cc(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(700);
  await cc(page.getByRole('button', { name: 'انجام شد' }).first());
  await page.waitForTimeout(3500);
  await report('AFTER');
  const buttons = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter((t) => /انتقال|نگاشت/.test(t)));
  console.log('BUTTONS', JSON.stringify(buttons.slice(0, 8)));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

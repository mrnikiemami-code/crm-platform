// Read-only probe: map item 1024 and report the row state and checkbox enablement.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const ITEM = 'آموزش کاربران (جلسه)';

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

  const report = async (label) =>
    console.log(
      label,
      JSON.stringify(
        await page.evaluate((name) => {
          const rows = Array.from(document.querySelectorAll('[role="row"]'));
          const row = rows.find((node) => (node.innerText || '').includes(name));
          if (!row) return { found: false, rowCount: rows.length };
          const box = row.querySelector('input[type=checkbox]');
          return {
            found: true,
            text: row.innerText.replace(/\s+/g, ' ').slice(0, 200),
            checkbox: box ? { disabled: box.disabled, checked: box.checked, label: box.getAttribute('aria-label') } : null,
            buttons: Array.from(row.querySelectorAll('button')).map((node) => ({ label: (node.textContent || '').trim(), disabled: node.disabled })),
          };
        }, ITEM),
      ),
    );

  await report('BEFORE');
  const newTrigger = page.locator('[role="row"]').filter({ hasText: ITEM }).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  console.log('NEW_TRIGGER_COUNT', await newTrigger.count());
  if (await newTrigger.count()) {
    await cc(newTrigger);
    await page.waitForTimeout(1500);
    const input = page.locator('[role="dialog"] input').first();
    await cc(input);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('001', { delay: 20 });
    await page.waitForTimeout(1200);
    const options = await page.locator('[role="option"]').allInnerTexts();
    console.log('OPTIONS', JSON.stringify(options.slice(0, 3)));
    await cc(page.locator('[role="option"]').first());
    await page.waitForTimeout(700);
    const finishBefore = await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('[role="dialog"] button')).find((node) => (node.textContent || '').trim() === 'انجام شد');
      return button ? button.disabled : 'none';
    });
    console.log('FINISH_DISABLED_BEFORE_KIND', finishBefore);
    await cc(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
    await page.waitForTimeout(700);
    const finishAfter = await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('[role="dialog"] button')).find((node) => (node.textContent || '').trim() === 'انجام شد');
      return button ? button.disabled : 'none';
    });
    console.log('FINISH_DISABLED_AFTER_KIND', finishAfter);
    await cc(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(3000);
    console.log('DIALOG_LEFT', await page.locator('[role="dialog"]').count());
  }
  await report('AFTER');
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

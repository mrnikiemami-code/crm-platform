// Focused probe: why does a confirmed bulk transfer write nothing? Maps two items,
// runs the bulk action, and captures every toast/alert the panel shows afterwards.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const ACCOUNTING_PAGE =
  'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();
  const messages = [];
  page.on('console', (message) => {
    const text = message.text();
    if (/خطا|error|refus|REVIEW|UNIT_|PRICE_|CONFLICT|apply/i.test(text)) {
      messages.push(`console:${text.slice(0, 220)}`);
    }
  });

  const centerClick = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(300);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const fillField = async (locator, value) => {
    await centerClick(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(value, { delay: 20 });
  };

  await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);

  for (let index = 0; index < 2; index += 1) {
    const trigger = page.getByRole('button', { name: 'تعیین واحد و نوع' }).first();
    await centerClick(trigger);
    await page.waitForTimeout(1400);
    await fillField(page.locator('[role="dialog"] input').first(), '001');
    await page.waitForTimeout(1000);
    await centerClick(page.locator('[role="option"]').first());
    await page.waitForTimeout(500);
    await centerClick(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
    await page.waitForTimeout(500);
    await centerClick(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(1500);
  }

  await centerClick(page.getByRole('button', { name: /^انتقال همه$/ }).first());
  await page.waitForTimeout(2500);
  const confirmButton = page.locator('[data-testid="confirmation-modal-confirm-button"]');
  console.log('confirm count', await confirmButton.count());
  await confirmButton.first().click();

  for (let tick = 0; tick < 12; tick += 1) {
    await page.waitForTimeout(2500);
    const toasts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="alert"], [data-sonner-toast], .snackbar, [class*="toast"]'))
        .map((node) => node.innerText.replace(/\n+/g, ' ').trim())
        .filter(Boolean),
    );
    const alerts = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[class*="fs-alert"], [class*="InlineAlert"]'))
        .map((node) => node.innerText.replace(/\n+/g, ' ').trim())
        .filter(Boolean),
    );
    if (toasts.length || alerts.length) {
      console.log(`t+${(tick + 1) * 2.5}s`, JSON.stringify({ toasts, alerts }));
    }
    const summaryLine = await page.evaluate(() =>
      Array.from(document.querySelectorAll('div, span'))
        .map((node) => node.innerText || '')
        .filter((text) => /منتقل|انتقال|ثبت شد|انجام نشد|دسته/.test(text) && text.length < 160)
        .slice(-3),
    );
    if (tick === 11) console.log('LAST_TEXT', JSON.stringify(summaryLine));
  }

  console.log('CONSOLE', JSON.stringify(messages.slice(-8), null, 1));
  await browser.close();
})();

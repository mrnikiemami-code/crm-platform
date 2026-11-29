const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const PAGE_PATH = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE_PATH = process.env.CRM_STATE ?? path.join(os.tmpdir(), 'crm129-origin-auth-msedge.json');
const STAMP = `PR${Date.now().toString(36).toUpperCase()}`;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1660, height: 1000 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text().slice(0, 200));
  });
  page.on('response', async (response) => {
    const url = response.url();
    if (response.status() >= 400) {
      const body = await response.text().catch(() => '');
      console.log('HTTP', response.status(), url.replace(BASE, ''), body.slice(0, 400));
      return;
    }
    if (url.includes('/rest/quotation/actions')) {
      const body = await response.text().catch(() => '');
      console.log('ACTIONS', response.status(), url.replace(BASE, ''), body.slice(0, 400));
    }
  });
  page.on('requestfailed', (request) => console.log('REQFAILED', request.url().replace(BASE, ''), request.failure()?.errorText));

  await page.goto(`${BASE}${PAGE_PATH}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(12000);

  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const typeInto = async (locator, text) => {
    await press(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text, { delay: 18 });
    await page.waitForTimeout(400);
    return locator.inputValue();
  };

  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(3000);
  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1500);

  const name = `کیلوگرم ${STAMP}`;
  console.log('TYPED_NAME', JSON.stringify(await typeInto(page.locator('#unit-name'), name)));
  console.log('TYPED_CODE', JSON.stringify(await typeInto(page.locator('#unit-accounting-code'), '1301')));

  const createBtn = page.getByRole('button', { name: 'ایجاد' }).first();
  console.log('CREATE_BTN', JSON.stringify(await createBtn.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, disabled: node.disabled, cls: node.className, text: node.innerText };
  })));
  await press(createBtn);
  await page.waitForTimeout(6000);

  console.log('DIALOG_COUNT', await page.locator('[role="dialog"]').count());
  console.log('TOASTS', JSON.stringify(await page.locator('[role="status"], [role="alert"], [class*="snack"], [class*="toast"]').evaluateAll((n) => n.map((x) => (x.innerText || '').replace(/\s+/g, ' ').slice(0, 120)))));
  console.log('ROWS', JSON.stringify(await page.locator('.ul-row').evaluateAll((n) => n.map((x) => (x.innerText || '').replace(/\s+/g, ' ').slice(0, 70)))));
  console.log('TYPED_NAME_FINAL', name);
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

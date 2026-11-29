const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const PAGE_PATH = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE_PATH = process.env.CRM_STATE ?? path.join(os.tmpdir(), 'crm129-origin-admin-edge.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1660, height: 1000 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  page.on('response', async (response) => {
    if (response.url().includes('/rest/quotation/actions')) {
      console.log('ACTIONS', response.status(), (await response.text().catch(() => '')).slice(0, 200));
    }
  });
  await page.goto(`${BASE}${PAGE_PATH}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(12000);

  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height };
    });
    const hit = await page.evaluate(({ x, y }) => {
      const node = document.elementFromPoint(x, y);
      return node ? { tag: node.tagName, cls: node.className, text: (node.innerText || '').slice(0, 30) } : null;
    }, box);
    console.log('PRESS', JSON.stringify(box), 'HIT', JSON.stringify(hit));
    await page.mouse.click(box.x, box.y);
  };

  await press(page.getByRole('tab', { name: /ارزها/ }).first());
  await page.waitForTimeout(3000);
  await press(page.locator('.ch-root button.ch-btn-edit').first());
  await page.waitForTimeout(1500);

  const field = page.locator('#currency-accounting-code');
  await press(field);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('NPROBE1', { delay: 25 });
  await page.waitForTimeout(600);
  console.log('FIELD_VALUE', JSON.stringify(await field.inputValue()));

  const save = page.getByRole('button', { name: 'ذخیره' }).first();
  console.log('SAVE_BTN', JSON.stringify(await save.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, disabled: node.disabled, text: node.innerText, cls: node.className };
  })));
  await press(save);
  await page.waitForTimeout(4000);
  console.log('DIALOGS', await page.locator('[role="dialog"]').count());
  console.log('DIALOG_TEXT', (await page.locator('[role="dialog"]').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 250));
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

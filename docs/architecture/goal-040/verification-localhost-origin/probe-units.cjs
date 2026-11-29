const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const PAGE_PATH = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE_PATH = process.env.CRM_STATE ?? path.join(os.tmpdir(), 'crm129-origin-auth-msedge.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1660, height: 1000 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE_PATH}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(11000);

  const press = async (locator) => {
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };

  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(2500);
  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1500);

  const dialog = page.locator('[role="dialog"]');
  console.log('DIALOG_HTML_LEN', (await dialog.innerHTML()).length);
  const fields = await dialog.locator('input, textarea, select, button').evaluateAll((nodes) =>
    nodes.map((node) => ({
      tag: node.tagName,
      type: node.getAttribute('type'),
      id: node.id,
      ph: node.getAttribute('placeholder'),
      aria: node.getAttribute('aria-label'),
      text: (node.innerText || '').trim().slice(0, 30),
      cls: node.className,
    })),
  );
  console.log('FIELDS', JSON.stringify(fields, null, 1));
  console.log('LABELS', JSON.stringify(await dialog.locator('label').evaluateAll((n) => n.map((x) => (x.innerText || '').trim())), null, 1));

  // row menu markup for later steps
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const row = page.locator('.ul-row').first();
  console.log('ROW_TEXT', (await row.innerText()).replace(/\s+/g, ' ').slice(0, 120));
  console.log('ROW_BUTTONS', JSON.stringify(await row.locator('button').evaluateAll((n) => n.map((x) => ({ t: (x.innerText || '').trim().slice(0, 20), aria: x.getAttribute('aria-label'), cls: x.className }))), null, 1));
  await press(row.locator('button').last());
  await page.waitForTimeout(1000);
  console.log('MENU_TEXT', JSON.stringify(await page.locator('[role="menu"]').evaluateAll((n) => n.map((x) => (x.innerText || '').replace(/\s+/g, ' ').slice(0, 120))), null, 1));
  console.log('MENU_ITEMS', JSON.stringify(await page.locator('[role="menuitem"]').evaluateAll((n) => n.map((x) => ({ t: (x.innerText || '').trim().slice(0, 24), cls: x.className }))), null, 1));
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

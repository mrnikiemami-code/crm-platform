// Focused probe: what does the currency tab look like immediately after a
// cancelled edit dialog? Explains the post-cancel disappearance seen in the suite.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE = process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 20000 });
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(200);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const state = async (label) => {
    const snapshot = await page.evaluate(() => ({
      hero: document.querySelectorAll('.ch-root').length,
      edit: document.querySelectorAll('.ch-root button.ch-btn-edit').length,
      dossier: document.querySelectorAll('.ch-dossier').length,
      skeleton: document.querySelectorAll('.ch-skel-note').length,
      heroError: document.querySelectorAll('.ch-err').length,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      toasts: document.querySelectorAll('[role="status"], [role="alert"]').length,
      manage: [...document.querySelectorAll('button')].some((node) => (node.innerText || '').trim() === 'مدیریت ارزها'),
      empty: document.querySelectorAll('.currency-empty').length,
      tabs: [...document.querySelectorAll('[role="tab"]')].map((node) => (node.innerText || '').trim()),
    }));
    console.log(label, JSON.stringify(snapshot));
  };

  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(12000);
  await press(page.getByRole('tab', { name: /ارز/ }).first());
  await page.waitForTimeout(3000);
  await state('after-tab');

  const edit = page.locator('.ch-root button.ch-btn-edit').first();
  await press(edit);
  await page.waitForTimeout(1500);
  await state('dialog-open');

  // Reproduce the suite exactly: an edit to a locked code is refused, then the
  // operator cancels. The probe tells us whether the hero survives that path.
  const codeField = page.locator('#currency-accounting-code');
  const codeBox = await codeField.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(codeBox.x, codeBox.y);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('NYPROBE', { delay: 15 });
  await page.waitForTimeout(400);
  await press(page.getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(3200);
  await state('after-refused-save');

  const cancel = page.getByRole('button', { name: 'انصراف' }).first();
  await press(cancel);
  for (const wait of [500, 1000, 2000, 4000, 8000]) {
    await page.waitForTimeout(wait);
    await state(`after-cancel+${wait}`);
  }

  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await state('after-escape');

  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

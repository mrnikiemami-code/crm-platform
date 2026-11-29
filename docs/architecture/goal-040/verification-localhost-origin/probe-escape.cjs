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
  const state = async (tag) => {
    const menus = await page.locator('[role="menu"]').count();
    const wrappers = await page.locator('.twenty-native-row-menu-boundary').evaluateAll((n) => n.map((x) => x.getAttribute('data-state')));
    const expanded = await page.locator('button[aria-haspopup="menu"]').evaluateAll((n) => n.map((x) => x.getAttribute('aria-expanded')));
    console.log(`${tag} menus=${menus} dataState=${JSON.stringify(wrappers)} expanded=${JSON.stringify(expanded)}`);
  };

  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(3000);

  const trigger = page.locator('.ul-row').first().locator('button.fs-menu-trigger');
  await press(trigger);
  await page.waitForTimeout(900);
  await state('after-open');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await state('after-escape-1');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await state('after-escape-2');

  // Outside press on the workspace body
  await page.mouse.click(60, 500);
  await page.waitForTimeout(1400);
  await state('after-outside-press');

  // Rows are counted to prove the host dismiss button exists
  console.log('LEDGER_DISMISS', await page.locator('button[data-ledger-menu-dismiss="true"]').count());
  console.log('ROW_DISMISS', await page.locator('button[data-row-menu-dismiss="true"]').count());
  await browser.close();
})().catch((error) => { console.error('FAIL', String(error).split('\n')[0]); process.exit(1); });

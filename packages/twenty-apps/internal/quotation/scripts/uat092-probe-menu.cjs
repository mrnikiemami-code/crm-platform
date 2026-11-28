// Diagnose the real row-menu interaction path on the authenticated Dev page.
// Playwright's actionability click times out here, so this probe isolates whether
// the DOM receives events, whether the guest rehydrates, and what closes the menu.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const state = async (page, label) => {
  const menus = await page.locator('[role="menu"]').count();
  const expanded = await page.locator('button[aria-haspopup="menu"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-expanded')));
  const dismiss = await page.locator('button[data-ledger-menu-dismiss]').count();
  const rowDismiss = await page.locator('button[data-row-menu-dismiss]').count();
  const dialogs = await page.locator('[role="dialog"]').count();
  console.log(`${label}: menus=${menus} expanded=${JSON.stringify(expanded)} ledgerDismiss=${dismiss} rowDismiss=${rowDismiss} dialogs=${dialogs}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: STATE });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('[pageerror]', String(error).slice(0, 300)));
  page.on('console', (message) => { if (message.type() === 'error') console.log('[console.error]', message.text().slice(0, 240)); });

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await state(page, 'initial');

  const trigger = page.locator('button[aria-haspopup="menu"]').first();
  const rect = await trigger.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y, w: box.width, h: box.height };
  });
  console.log('trigger rect', JSON.stringify(rect));

  await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
  await page.waitForTimeout(900);
  await state(page, 'after mouse click');

  if ((await page.locator('[role="menu"]').count()) === 0) {
    await trigger.click({ force: true, timeout: 10000 }).catch((error) => console.log('force click failed:', String(error).split('\n')[0]));
    await page.waitForTimeout(900);
    await state(page, 'after force click');
  }

  const menuItems = await page.locator('[role="menuitem"]').evaluateAll((nodes) => nodes.map((node) => ({ text: (node.textContent || '').trim(), disabled: node.disabled })));
  console.log('menu items', JSON.stringify(menuItems));

  // Outside click on the main content area (not the sidebar).
  await page.mouse.click(900, 700);
  await page.waitForTimeout(900);
  await state(page, 'after outside click');

  if ((await page.locator('[role="menu"]').count()) === 0) {
    await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    await page.waitForTimeout(800);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  await state(page, 'after Escape');

  if ((await page.locator('[role="menu"]').count()) === 0) {
    await page.mouse.click(rect.x + rect.w / 2, rect.y + rect.h / 2);
    await page.waitForTimeout(800);
  }
  const editItem = page.locator('[role="menuitem"]').first();
  console.log('first item text:', (await editItem.textContent().catch(() => '')).trim());
  const itemRect = await editItem.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return { x: box.x, y: box.y, w: box.width, h: box.height };
  }).catch(() => null);
  console.log('item rect', JSON.stringify(itemRect));
  if (itemRect) {
    await page.mouse.click(itemRect.x + itemRect.w / 2, itemRect.y + itemRect.h / 2);
    await page.waitForTimeout(1500);
  }
  await state(page, 'after item click');
  console.log('body tail:', (await page.locator('body').innerText()).slice(-500).replace(/\n+/g, ' | '));

  await browser.close();
})().catch((error) => { console.error('PROBE_FAIL', String(error).split('\n')[0]); process.exit(1); });

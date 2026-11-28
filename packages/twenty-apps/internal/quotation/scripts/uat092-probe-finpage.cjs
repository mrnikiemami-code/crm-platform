// Explore the financial settings page DOM in the authenticated real browser.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const PAGE = `${BASE}/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d`;
const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: STATE });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('[pageerror]', String(error).slice(0, 300)));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  console.log('URL:', page.url());
  console.log('body:', (await page.locator('body').innerText()).slice(0, 2500).replace(/\n+/g, ' | '));
  const buttons = await page.locator('button').evaluateAll((nodes) => nodes.map((node) => ({ text: (node.textContent || '').trim().slice(0, 40), aria: node.getAttribute('aria-label'), expanded: node.getAttribute('aria-expanded') })));
  console.log('buttons:', JSON.stringify(buttons.slice(0, 60)));
  console.log('menus:', await page.locator('[role="menu"]').count());
  console.log('rowmenu boundaries:', await page.locator('.twenty-native-row-menu-boundary').count());
  await browser.close();
})().catch((error) => { console.error('PROBE_FAIL', String(error).split('\n')[0]); process.exit(1); });

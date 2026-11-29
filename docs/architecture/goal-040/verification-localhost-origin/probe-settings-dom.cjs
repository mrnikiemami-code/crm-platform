// Dump the clickable surface of the accounting settings page so the real tab and
// row markup is known instead of assumed.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);

  const dump = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('button')].map((node) => ({
      text: (node.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      cls: node.className,
      role: node.getAttribute('role'),
      selected: node.getAttribute('aria-selected'),
    })),
    roles: [...document.querySelectorAll('[role]')].map((node) => ({
      role: node.getAttribute('role'),
      text: (node.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40),
    })),
  }));
  console.log(JSON.stringify(dump.buttons.slice(0, 40), null, 2));
  console.log('ROLES', JSON.stringify(dump.roles.slice(0, 40)));
  await page.screenshot({ path: path.resolve('tmp-settings-page.png'), fullPage: true });
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

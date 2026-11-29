// Diagnostic: dump the tab strip markup so the selection attribute is visible
// rather than guessed.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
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

  const dump = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    return tabs.map((tab) => ({
      html: tab.outerHTML.slice(0, 300),
      attrs: [...tab.attributes].map((attr) => `${attr.name}="${attr.value}"`),
      parent: tab.parentElement ? tab.parentElement.className : null,
    }));
  });
  console.log(JSON.stringify(dump, null, 2));

  const classes = await page.evaluate(
    () => [...document.querySelectorAll('[class*="fs-tab"]')].map((node) => node.className),
  );
  console.log('CLASSES', JSON.stringify(classes));

  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

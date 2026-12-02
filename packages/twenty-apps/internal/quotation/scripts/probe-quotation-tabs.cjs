// Lists the tabs the operator actually sees on a quotation record, so the host's
// store-based layout resolution can be compared with the rendered page.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/object/quotation/${process.argv[2]}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(9000);
  console.log('TABS', JSON.stringify(await page.evaluate(() => ({
    tabTestIds: [...document.querySelectorAll('[data-testid^="tab-"]')]
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        text: (element.innerText || '').trim(),
        selected: element.getAttribute('aria-selected'),
      })),
    hasTimelineWidget: [...document.querySelectorAll('[data-testid*="widget"]')]
      .some((element) => /timeline/i.test(element.getAttribute('data-testid') ?? '')),
  }))));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Checks the two paths a person can still take without the row menu: a quotation
// record by direct URL, and the accounting settings page. Also confirms that the
// status filter narrows the register, so the testable list is accurate.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const log = (...parts) => console.log(...parts);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 160));
  });

  // --- status filter effect
  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);
  const tab = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(tab.x, tab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }

  const count = () => page.evaluate(() => (document.querySelector('.ad-count')?.innerText || '').trim());
  log('all.count', await count());
  const filterResults = await page.evaluate(async () => {
    const select = document.querySelector('.ad-root .ad-toolbar .ad-select');
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    const outputs = [];
    for (const option of [...select.options].slice(1, 4)) {
      setter.call(select, option.value);
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 1600));
      outputs.push({
        status: option.textContent.trim(),
        count: (document.querySelector('.ad-count')?.innerText || '').trim(),
      });
    }
    setter.call(select, 'ALL');
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 1600));
    return outputs;
  });
  log('filters', JSON.stringify(filterResults));

  // --- quotation record by direct URL
  const recordId = process.argv[3];
  await page.goto(`${BASE}/object/quotation/${recordId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);
  log('record.url', page.url().slice(-60));
  log('record.state', JSON.stringify(await page.evaluate(() => ({
    heading: (document.querySelector('h1, [data-testid*="record-title"]')?.innerText ?? '').trim().slice(0, 60),
    tabs: [...document.querySelectorAll('[role="tab"], .tab-button')].map((element) => (element.innerText || '').trim()).filter(Boolean).slice(0, 10),
    bodyHint: document.body.innerText.replace(/\s+/g, ' ').slice(0, 200),
    notFound: document.body.innerText.includes('پیدا نشد') || document.body.innerText.includes('not found'),
  }))));
  log('record.console', JSON.stringify(consoleErrors.slice(-4)));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-quotation-record.png') });

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

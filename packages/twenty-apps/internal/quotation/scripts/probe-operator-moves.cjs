// Verifies the remaining operator moves with real presses: open a document from
// its number, sort, change page size, and page forward.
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

  const openRegister = async () => {
    await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(6000);
    const tab = await page.evaluate((label) => {
      const target = [...document.querySelectorAll('button, a, [role="tab"]')]
        .find((element) => (element.innerText || '').trim() === label);
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }, TAB_LABEL);
    if (tab) await page.mouse.click(tab.x, tab.y);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) return true;
      await page.waitForTimeout(500);
    }
    return false;
  };

  const press = async (selector, hasText) => {
    const point = await page.evaluate(({ sel, text }) => {
      const candidates = [...document.querySelectorAll(sel)]
        .filter((element) => text === null || (element.innerText || '').includes(text));
      const element = candidates[0];
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }, { sel: selector, text: hasText ?? null });
    if (point === null) return false;
    await page.mouse.click(point.x, point.y);
    return true;
  };

  const snapshot = () => page.evaluate(() => ({
    rows: document.querySelectorAll('.ad-row').length,
    count: (document.querySelector('.ad-count')?.innerText || '').trim(),
    first: (document.querySelector('.ad-row .ad-number-btn')?.innerText || '').trim(),
    panels: [...document.querySelectorAll('[data-testid*="side-panel"]')]
      .filter((element) => element.getBoundingClientRect().width > 200).length,
  }));

  log('open', await openRegister());
  log('start', JSON.stringify(await snapshot()));

  // sort by amount twice
  await press('.ad-root .ad-sort', 'مبلغ');
  await page.waitForTimeout(2500);
  log('sortOnce', JSON.stringify(await snapshot()));
  await press('.ad-root .ad-sort', 'مبلغ');
  await page.waitForTimeout(2500);
  log('sortTwice', JSON.stringify(await snapshot()));

  // page size to the largest available
  const sizeChanged = await page.evaluate(() => {
    const select = document.querySelector('.ad-root .ad-page-size .ad-select');
    if (!select) return null;
    const last = [...select.options].at(-1);
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(select, last.value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return last.value;
  });
  await page.waitForTimeout(2500);
  log('pageSize', sizeChanged, JSON.stringify(await snapshot()));

  // next page
  const paged = await press('.ad-root .ad-pagination button', 'بعدی');
  await page.waitForTimeout(2500);
  log('nextPressed', paged, JSON.stringify(await snapshot()));

  // open a document from its number
  await openRegister();
  const opened = await press('.ad-row .ad-number-btn');
  await page.waitForTimeout(4500);
  log('numberPressed', opened, JSON.stringify(await snapshot()));
  log('panelText', (await page.evaluate(() => {
    const panel = [...document.querySelectorAll('[data-testid*="side-panel"]')]
      .find((element) => element.getBoundingClientRect().width > 200);
    return (panel?.innerText ?? '').slice(0, 220).replace(/\s+/g, ' ');
  })));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-record-open.png') });

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

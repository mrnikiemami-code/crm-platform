// Confirms which register controls respond to a real press, so the answer about
// what is testable today rests on measurement rather than on the code being present.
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
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }

  const rows = () => page.evaluate(() => document.querySelectorAll('.ad-row').length);
  const count = () => page.evaluate(() => (document.querySelector('.ad-count')?.innerText || '').trim());
  const firstNumber = () => page.evaluate(() =>
    (document.querySelector('.ad-row .ad-number-btn')?.innerText || '').trim());

  log('initial.rows', await rows(), 'count', await count(), 'first', await firstNumber());

  // refresh button
  const refresh = await page.evaluate(() => {
    const button = document.querySelector('.ad-root .ad-actions .ad-btn-ghost');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(refresh.x, refresh.y);
  await page.waitForTimeout(3000);
  log('afterRefresh.rows', await rows());

  // search
  const search = page.locator('.ad-root .ad-search');
  await search.click();
  await search.fill('QT-A05-020');
  await page.waitForTimeout(2500);
  log('search.rows', await rows(), 'count', await count(), 'first', await firstNumber());
  await search.fill('');
  await page.waitForTimeout(2000);

  // status filter
  const statusSelect = page.locator('.ad-root .ad-select').first();
  const options = await statusSelect.evaluate((element) =>
    [...element.options].map((option) => ({ value: option.value, text: option.textContent.trim() })));
  log('statusOptions', JSON.stringify(options.slice(0, 6)));
  const draftOption = options.find((option) => option.text.includes('پیش‌نویس'));
  if (draftOption) {
    await statusSelect.selectOption(draftOption.value);
    await page.waitForTimeout(2500);
    log('filterDraft.rows', await rows(), 'count', await count());
    await statusSelect.selectOption('ALL');
    await page.waitForTimeout(2000);
  }

  // sort by amount
  const sortButton = page.locator('.ad-root .ad-sort', { hasText: 'مبلغ' }).first();
  if (await sortButton.count()) {
    await sortButton.click();
    await page.waitForTimeout(2500);
    const ascending = await firstNumber();
    await sortButton.click();
    await page.waitForTimeout(2500);
    log('sort.ascFirst', ascending, 'descFirst', await firstNumber());
  } else {
    log('sort.missing');
  }

  // page size
  const pageSize = page.locator('.ad-root .ad-page-size .ad-select').first();
  if (await pageSize.count()) {
    const pageSizeOptions = await pageSize.evaluate((element) =>
      [...element.options].map((option) => option.value));
    await pageSize.selectOption(pageSizeOptions.at(-1));
    await page.waitForTimeout(2500);
    log('pageSize', pageSizeOptions.at(-1), 'rows', await rows(), 'count', await count());
  }

  // pagination
  const next = page.locator('.ad-root .ad-pagination button', { hasText: 'بعدی' }).first();
  if (await next.count() && await next.isEnabled()) {
    const beforePage = await count();
    await next.click();
    await page.waitForTimeout(2500);
    log('paging.before', beforePage, 'after', await count(), 'first', await firstNumber());
  } else {
    log('paging.notOffered');
  }

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-register-controls.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

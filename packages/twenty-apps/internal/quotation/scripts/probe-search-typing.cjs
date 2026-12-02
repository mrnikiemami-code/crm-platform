// Distinguishes "control is not pressable" from "register repaints while you type".
// A repaint loop is what makes an automated click wait, and it is also what steals
// a user's caret mid-word.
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

  const requests = [];
  page.on('request', (request) => {
    if (/rest\/quotation/i.test(request.url())) requests.push(Date.now());
  });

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

  // Count DOM churn while idle: a stable register should be nearly silent.
  const churn = await page.evaluate(async () => {
    const root = document.querySelector('.ad-root');
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    observer.disconnect();
    return mutations;
  });
  log('idleMutationsOver2s', churn);

  requests.length = 0;
  // Real press on the search field, then type like a user.
  const search = await page.evaluate(() => {
    const input = document.querySelector('.ad-root .ad-search');
    const rect = input.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(search.x, search.y);
  log('focused', await page.evaluate(() => document.activeElement?.className ?? null));
  await page.keyboard.type('QT-A05-020', { delay: 60 });
  await page.waitForTimeout(2500);
  log('typedValue', await page.evaluate(() => document.querySelector('.ad-root .ad-search')?.value));
  log('caretHeld', await page.evaluate(() => document.activeElement?.className ?? null));
  log('rowsAfterSearch', await page.evaluate(() => document.querySelectorAll('.ad-row').length));
  log('countAfterSearch', await page.evaluate(() => (document.querySelector('.ad-count')?.innerText || '').trim()));
  log('requestsWhileTyping', requests.length);

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-search-typed.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

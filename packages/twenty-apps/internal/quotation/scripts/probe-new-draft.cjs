// Presses the register's primary "new quotation" control and reports the toast or
// the mounted form, so the failure is attributed to the exact host call.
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
  await page.waitForTimeout(7000);

  const tab = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(tab.x, tab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }

  const point = await page.evaluate(() => {
    const button = document.querySelector('.ad-actions .ad-btn-primary');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      reachable: button === hit || button.contains(hit),
      text: (button.innerText || '').trim(),
    };
  });
  log('button', JSON.stringify(point));

  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(6000);

  log('TOASTS', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('[role="status"], [role="alert"]')]
      .map((node) => (node.innerText || '').trim().slice(0, 200)).filter(Boolean).slice(0, 4))));

  log('FORM', JSON.stringify(await page.evaluate(() => {
    const forms = [...document.querySelectorAll('.qd-form')]
      .filter((node) => node.getBoundingClientRect().width > 0);
    const form = forms.at(-1);
    if (!form) return null;
    const selection = form.querySelector('.qd-customer-picker span');
    return {
      customer: (selection?.textContent ?? '').trim(),
      dialogs: document.querySelectorAll('[role="dialog"]').length,
    };
  })));

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

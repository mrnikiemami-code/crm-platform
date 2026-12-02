// The register's action row must be addressed inside .ad-root: the host page also
// carries an .ad-actions class, so an unscoped selector presses a host button.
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
    if (/rest\/quotation/i.test(request.url())) requests.push(request.url().slice(-40));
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

  log('BUTTONS', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('.ad-actions button')].map((button) => {
      const rect = button.getBoundingClientRect();
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      return {
        cls: String(button.className).slice(0, 40),
        label: (button.innerText || '').trim().slice(0, 24),
        insideRegister: button.closest('.ad-root') !== null,
        rect: { x: Math.round(rect.x), y: Math.round(rect.y) },
        reachable: hit === button || button.contains(hit),
        hitCls: String(hit?.className ?? '').slice(0, 30),
      };
    }))));

  const primary = await page.evaluate(() => {
    const button = document.querySelector('.ad-root .ad-actions .ad-btn-primary');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      label: (button.innerText || '').trim(),
      point: { x: cx, y: cy },
      reachable: hit === button || button.contains(hit),
      hitCls: String(hit?.className ?? '').slice(0, 30),
    };
  });
  log('PRIMARY', JSON.stringify(primary));

  requests.length = 0;
  await page.mouse.click(primary.point.x, primary.point.y);
  await page.waitForTimeout(6000);
  log('AFTER', JSON.stringify(await page.evaluate(() => ({
    rows: document.querySelectorAll('.ad-row').length,
    dialogs: document.querySelectorAll('[role="dialog"]').length,
    draftForm: document.querySelectorAll('.ad-draft, .ad-form, [data-testid*="draft"]').length,
    overlappingText: [...document.querySelectorAll('[role="dialog"], .ad-dialog, .ad-sheet')]
      .map((element) => (element.innerText || '').trim().slice(0, 70).replace(/\s+/g, ' ')),
  }))));
  log('REQUESTS', JSON.stringify(requests.slice(0, 5)));
  log('TOAST', await page.evaluate(() =>
    ['برای ساخت پیش‌فاکتور', 'عملیات انجام نشد', 'ارتباط با سرور'].filter((needle) => document.body.innerText.includes(needle))));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-new-draft-2.png') });

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

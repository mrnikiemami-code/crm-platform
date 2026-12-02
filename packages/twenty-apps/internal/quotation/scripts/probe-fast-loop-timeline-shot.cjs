// Captures the panel the register's history action opens, cropped to the panel,
// so the quotation timeline is shown as the operator sees it.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://localhost:3001';
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'fast-loop');
const TAB_LABEL = 'اسناد حسابداری';

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const email = page.locator('input[type="email"], input[autocomplete="email"]').first();
  await email.waitFor({ state: 'visible', timeout: 60000 });
  await email.fill('pilot.a@local.test');
  await page.getByRole('button', { name: 'ادامه' }).click();
  const password = page.locator('input[type="password"]').first();
  await password.waitFor({ state: 'visible', timeout: 60000 });
  await password.fill('PilotPass123!');
  await page.locator('form button[type="submit"]').last().click().catch(() => undefined);
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 120000 });
  await page.waitForTimeout(3000);

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(7000);
  const tab = await page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);
  await page.mouse.click(tab.x, tab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const ready = await page.evaluate(() =>
      [...document.querySelectorAll('.ad-row')].length > 0).catch(() => false);
    if (ready) break;
    await page.waitForTimeout(500);
  }

  const trigger = await page.evaluate(() => {
    const button = document.querySelector('.ad-row .fs-menu-trigger');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(trigger.x, trigger.y);
  await page.waitForTimeout(1200);
  const history = await page.evaluate(() => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim() === 'تاریخچه');
    if (!item) return null;
    const rect = item.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(history.x, history.y);
  await page.waitForTimeout(7000);

  const panel = await page.evaluate(() => {
    const candidates = [...document.querySelectorAll('[data-side-panel], aside, [role="dialog"]')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 300 && rect.height > 400;
      });
    const target = candidates.at(-1);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return {
      rect: {
        x: Math.max(0, Math.round(rect.x)),
        y: Math.max(0, Math.round(rect.y)),
        width: Math.min(Math.round(rect.width), 1440 - Math.max(0, Math.round(rect.x))),
        height: Math.min(Math.round(rect.height), 900 - Math.max(0, Math.round(rect.y))),
      },
      text: (target.innerText ?? '').replace(/\s+/g, ' ').slice(0, 400),
      activeTab: [...target.querySelectorAll('[data-testid^="tab-"]')]
        .filter((element) => element.getAttribute('aria-selected') === 'true' || /خط زمانی/.test(element.innerText || ''))
        .map((element) => ({
          testid: element.getAttribute('data-testid'),
          text: (element.innerText || '').trim(),
          selected: element.getAttribute('aria-selected'),
        })),
    };
  });
  console.log('PANEL', JSON.stringify(panel));
  if (panel !== null) {
    await page.screenshot({ path: path.join(OUT_DIR, 'quotation-timeline-panel.png'), clip: panel.rect });
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Logs the iframe offset and what each menu action actually produces, so the gate
// asserts a real effect instead of an assumed one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR', acceptDownloads: true });
  const page = await context.newPage();
  const failures = [];
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text().slice(0, 120));
  });

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.locator('input[type="email"]').first().fill('pilot.a@local.test');
  await page.getByRole('button', { name: 'ادامه' }).click();
  await page.locator('input[type="password"]').first().fill('PilotPass123!');
  await page.locator('form button[type="submit"]').last().click().catch(() => undefined);
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 60000 });
  await page.waitForTimeout(3000);

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);

  const tabPoint = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(tabPoint.x, tabPoint.y);
  await page.waitForTimeout(8000);

  let frame = null;
  for (const candidate of page.frames()) {
    try { if (await candidate.evaluate(() => document.querySelector('.ad-root') !== null)) { frame = candidate; break; } } catch {}
  }
  const handle = await frame.frameElement();
  const box = await handle.boundingBox();
  console.log('OFFSET', JSON.stringify(box));
  console.log('IFRAMES', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('iframe')].map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height, src: (element.src || '').slice(0, 40) };
    }))));

  const click = async (point, label) => {
    await page.mouse.click(box.x + point.x, box.y + point.y);
    console.log('CLICKED', label, JSON.stringify(point));
  };

  // History
  let trigger = await frame.evaluate(() => {
    const row = document.querySelector('.ad-row');
    const button = row?.querySelector('.fs-menu-trigger');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await click(trigger, 'menu');
  await page.waitForTimeout(1200);
  const historyPoint = await frame.evaluate(() => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim().startsWith('تاریخچه'));
    const rect = item.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const urlBefore = page.url();
  await page.mouse.click(box.x + historyPoint.x, box.y + historyPoint.y);
  await page.waitForTimeout(5000);
  console.log('HISTORY urlChanged', page.url() !== urlBefore, page.url().slice(-50));
  console.log('HISTORY overlays', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid], [role="dialog"], aside, .drawer, .panel')]
      .filter((element) => element.getBoundingClientRect().width > 200)
      .slice(0, 6)
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        role: element.getAttribute('role'),
        cls: String(element.className).slice(0, 40),
        text: (element.innerText || '').trim().slice(0, 60),
      })))));
  console.log('REGISTER_TEXT', (await frame.evaluate(() => document.body.innerText)).slice(0, 260).replace(/\n+/g, ' | '));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-probe-history.png') });
  console.log('ERRORS', JSON.stringify(failures.slice(0, 5)));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

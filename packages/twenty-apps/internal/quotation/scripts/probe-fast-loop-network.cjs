// Names the responses the HMR host rejects with 4xx/5xx while the draft editor
// opens, so a console error is either explained or fixed — never ignored.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://localhost:3001';
const TAB_LABEL = 'اسناد حسابداری';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
  });
  const page = await context.newPage();
  const bad = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      bad.push(`${response.status()} ${response.request().method()} ${response.url().slice(0, 160)}`);
    }
  });
  const warnings = [];
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'warning' || message.type() === 'error') {
      warnings.push(`${message.type()}: ${text.slice(0, 180)} @ ${JSON.stringify(message.location()).slice(0, 120)}`);
    }
  });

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
  bad.length = 0;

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
  await page.waitForTimeout(9000);

  const point = await page.evaluate(() => {
    const element = document.querySelector('.ad-root .ad-actions .ad-btn-primary');
    if (element === null) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const frame = page.frames().find((candidate) => candidate !== page.mainFrame() && candidate.url() !== 'about:blank');
  if (frame) {
    const box = await (await frame.frameElement()).boundingBox();
    if (box) await page.mouse.click(box.x + point.x, box.y + point.y);
  } else {
    await page.mouse.click(point.x, point.y);
  }
  await page.waitForTimeout(9000);

  console.log('BAD', JSON.stringify([...new Set(bad)].slice(0, 10), null, 1));
  console.log('WARN', JSON.stringify([...new Set(warnings)].slice(0, 8), null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

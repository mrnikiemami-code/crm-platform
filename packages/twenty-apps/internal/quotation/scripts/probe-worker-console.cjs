// Captures every console message (page, frames and workers) plus any toast text
// after a row action. The register's handlers run in the front-component worker,
// so a rejected host promise is only visible there or as a snackbar.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const ACTION = process.argv[3] ?? 'تاریخچه';

const log = (...parts) => console.log(...parts);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  const everything = [];
  context.on('page', (newPage) => {
    newPage.on('console', (message) => everything.push(`[page:${message.type()}] ${message.text().slice(0, 220)}`));
  });
  page.on('console', (message) => everything.push(`[main:${message.type()}] ${message.text().slice(0, 220)}`));
  page.on('pageerror', (error) => everything.push(`[pageerror] ${String(error).slice(0, 220)}`));
  page.on('worker', (worker) => {
    everything.push(`[worker-spawned] ${worker.url().slice(-60)}`);
    worker.on('console', (message) => everything.push(`[worker:${message.type()}] ${message.text().slice(0, 220)}`));
  });
  page.on('frameattached', (frame) => everything.push(`[frame] ${frame.url().slice(-50)}`));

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

  // Does the worker execution context expose the host api at all?
  log('WORKERS', JSON.stringify(page.workers().map((worker) => worker.url().slice(-48))));

  const trigger = await page.evaluate(() => {
    const button = document.querySelector('.ad-row .fs-menu-trigger');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(trigger.x, trigger.y);
  await page.waitForTimeout(900);

  const item = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim().startsWith(label));
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, ACTION);

  everything.length = 0;
  const urlBefore = page.url();
  await page.mouse.click(item.x, item.y);
  await page.waitForTimeout(6000);

  log('urlChanged', page.url() !== urlBefore);
  for (const entry of everything.slice(0, 18)) log(entry);

  log('TOASTS', JSON.stringify(await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('[role="status"], [role="alert"], .MuiSnackbar-root, [data-testid*="snackbar"]')];
    return nodes.map((node) => (node.innerText || '').trim().slice(0, 120)).filter(Boolean).slice(0, 5);
  })));

  log('BODY_HAS_ERROR_TEXT', await page.evaluate(() =>
    ['ارتباط با سرور', 'عملیات انجام نشد', 'دسترسی', 'یافت نشد'].filter((needle) => document.body.innerText.includes(needle))));

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

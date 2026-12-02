// Opens the tax table the way an administrator does (sidebar entry) and reads its
// header and rows from the live page, so the settings regression is measured on
// rendered content rather than on the API the panel calls.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const ENTRY = 'پیش‌نیازهای حسابداری';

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

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);

  const entry = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('a, button, [role="link"], [role="button"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, ENTRY);
  log('ENTRY', JSON.stringify(entry));
  if (entry === null) {
    log('BODY_HINT', await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)));
    await browser.close();
    return;
  }
  await page.mouse.click(entry.x, entry.y);

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const settled = await page.evaluate(() =>
      document.querySelector('.tl-row') !== null ||
      document.querySelector('.tl-empty') !== null ||
      document.querySelector('.tl-err') !== null ||
      document.querySelector('.tl-register') !== null).catch(() => false);
    if (settled) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(3000);

  log('TAX_TABLE', JSON.stringify(await page.evaluate(() => {
    const root = document.querySelector('.tl-register') ?? document.querySelector('.tl-empty') ?? document.querySelector('.tl-err');
    const rows = [...document.querySelectorAll('.tl-row')];
    return {
      url: location.pathname,
      register: document.querySelector('.tl-register') !== null,
      empty: document.querySelector('.tl-empty') !== null,
      error: document.querySelector('.tl-err')?.innerText?.replace(/\s+/g, ' ').slice(0, 160) ?? null,
      head: (document.querySelector('.tl-head')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
      rowCount: rows.length,
      rows: rows.slice(0, 4).map((row) => (row.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)),
      rootText: (root?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 240),
    };
  })));
  log('CONSOLE', JSON.stringify(consoleErrors.slice(-3)));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-tax-table.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

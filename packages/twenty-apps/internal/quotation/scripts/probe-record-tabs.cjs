// Lists the record page's actual tab strip so the timeline tab can be found by its
// real test id instead of a guessed selector.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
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

  log('TABBAR', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid]')]
      .filter((element) => /tab/i.test(element.getAttribute('data-testid') ?? ''))
      .slice(0, 20)
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        text: (element.innerText || '').trim().slice(0, 24),
      }))), null, 1));

  log('TIMELINE_CANDIDATES', JSON.stringify(await page.evaluate(() => {
    const all = [...document.querySelectorAll('div, button, a, li')];
    return all
      .filter((element) => /^(Timeline|تاریخچه|خط زمانی)$/.test((element.textContent || '').trim()))
      .slice(0, 8)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          cls: String(element.className).slice(0, 40),
          testid: element.getAttribute('data-testid'),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width) },
        };
      });
  }), null, 1));

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

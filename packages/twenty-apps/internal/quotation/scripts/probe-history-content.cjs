// Dumps the record page's own content area after selecting the timeline tab, and
// counts rendered timeline cards, so "history shows something" is measured and not
// inferred from the page shell.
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

  for (const [objectName, recordId] of [
    ['person', process.argv[2]],
    ['company', process.argv[3]],
  ]) {
    await page.goto(`${BASE}/object/${objectName}/${recordId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(7000);

    const point = await page.evaluate(() => {
      const tab = [...document.querySelectorAll('[data-testid^="tab-"]')]
        .find((element) => /^(خط زمانی|Timeline|تاریخچه)$/.test((element.innerText || '').trim()));
      if (!tab) return null;
      const rect = tab.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(7000);

    log(objectName, JSON.stringify(await page.evaluate(() => {
      const surface = document.querySelector('.page-layout-scroll-wrapper')
        ?? document.querySelector('[data-testid="record-show-page"]');
      const text = (surface?.innerText ?? '').replace(/\s+/g, ' ').trim();
      const cards = [...document.querySelectorAll(
        '[data-testid*="timeline"] *[class*="card"], [class*="timeline"] [class*="activity"], [data-testid*="TimelineActivity"]',
      )];
      return {
        chars: text.length,
        timelineNodes: cards.length,
        excerpt: text.slice(0, 420),
      };
    })));
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

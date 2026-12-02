// Opens the native Timeline tab on a person and a company record and reports what
// the tab actually renders. This is the native feature, independent of the app's
// register, so it answers whether record history works at all.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const log = (...parts) => console.log(...parts);

const openTimeline = async (page, objectName, recordId) => {
  await page.goto(`${BASE}/object/${objectName}/${recordId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);

  const tabs = await page.evaluate(() => [...document.querySelectorAll('[role="tab"], .tab, button')]
    .map((element) => (element.innerText || '').trim())
    .filter((label) => label.length > 0 && label.length < 30)
    .slice(0, 40));

  const target = await page.evaluate(() => {
    const candidate = [...document.querySelectorAll('[role="tab"], .tab, button')]
      .find((element) => /^(Timeline|تاریخچه|خط زمانی)$/.test((element.innerText || '').trim()));
    if (!candidate) return null;
    const rect = candidate.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });

  if (!target) return { tabs, clicked: false };

  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(6000);

  const rendered = await page.evaluate(() => {
    const text = document.body.innerText.replace(/\s+/g, ' ');
    return {
      hasTimelineText: /Timeline|تاریخچه|خط زمانی|فعالیت|Activity/.test(text),
      emptyState: /هیچ|خالی|No activity|No results/i.test(text),
      excerpt: text.slice(0, 220),
    };
  });

  return { tabs, clicked: true, rendered };
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  for (const objectName of ['person', 'company']) {
    const result = await openTimeline(page, objectName, process.argv[objectName === 'person' ? 2 : 3]);
    log(objectName, JSON.stringify(result));
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

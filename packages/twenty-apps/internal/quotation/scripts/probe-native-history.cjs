// Opens the record page's real timeline tab (data-testid="tab-<id>") and reports
// whether native timeline content renders. This is the person/company history
// deliverable, independent of the accounting register.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const log = (...parts) => console.log(...parts);

const timelineTabPoint = (page) =>
  page.evaluate(() => {
    const candidates = [...document.querySelectorAll('[data-testid^="tab-"]')];
    const tab = candidates.find((element) =>
      /^(خط زمانی|Timeline|تاریخچه)$/.test((element.innerText || '').trim()),
    );
    if (!tab) return null;
    tab.scrollIntoView({ block: 'center' });
    const rect = tab.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, label: tab.innerText.trim() };
  });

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

    const point = await timelineTabPoint(page);
    if (point === null) {
      log(objectName, 'NO_TIMELINE_TAB');
      continue;
    }

    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(6000);

    log(objectName, JSON.stringify({
      tab: point.label,
      state: await page.evaluate(() => {
        const url = location.href;
        const text = document.body.innerText.replace(/\s+/g, ' ');
        const activity = document.querySelector('[data-testid*="timeline"]');
        return {
          urlTail: url.slice(-46),
          timelineSurface: activity !== null,
          timelineMarkers: (text.match(/ایجاد شد|به‌روزرسانی|تغییر|Created|Updated|Note|یادداشت/g) ?? []).length,
          emptyState: /هیچ فعالیتی|No activity|فعالیتی وجود ندارد/.test(text),
          excerpt: text.slice(0, 160),
        };
      }),
    }));

    await page.screenshot({
      path: path.join(os.tmpdir(), `crm129-timeline-${objectName}.png`),
      fullPage: false,
    });
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Deep-links straight to the record's timeline tab and dumps the rendered widget,
// so tab selection state from a click cannot mask the result.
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

    const tabTestId = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid^="tab-"]')]
        .find((element) => /^(خط زمانی|Timeline)$/.test((element.innerText || '').trim()))
        ?.getAttribute('data-testid') ?? null);

    if (tabTestId === null) {
      log(objectName, 'NO_TIMELINE_TAB');
      continue;
    }

    await page.goto(`${BASE}/object/${objectName}/${recordId}#${tabTestId.replace('tab-', '')}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(9000);

    log(objectName, JSON.stringify(await page.evaluate(() => {
      const activeTab = document.querySelector('[data-testid^="tab-"][aria-selected="true"], [data-testid^="tab-"]');
      const widgets = [...document.querySelectorAll('[data-testid*="widget"], [class*="widget"]')];
      const timelineWidget = widgets.find((element) => /timeline|خط زمانی/i.test(element.getAttribute('data-testid') ?? '')
        || element.querySelector('[data-testid*="timeline"], [data-testid*="Timeline"]'));
      const scope = timelineWidget ?? document.querySelector('.page-layout-scroll-wrapper');
      const text = (scope?.innerText ?? '').replace(/\s+/g, ' ').trim();
      return {
        activeTabText: (activeTab?.innerText ?? '').trim(),
        urlTail: location.href.slice(-44),
        widgetText: text.slice(0, 300),
        activityCount: (text.match(/ایجاد|به‌روزرسانی|حذف|Created|Updated|Deleted/g) ?? []).length,
      };
    })));
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

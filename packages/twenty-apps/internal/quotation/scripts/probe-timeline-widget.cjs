// Locates the TIMELINE widget by its own DOM anchor and reports its geometry and
// content, so "the timeline rendered" is measured on the widget, not the page.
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

  for (const [objectName, recordId, widgetId, tabId] of [
    ['person', process.argv[2], 'a4ff26a5-5f99-46d8-b860-d52f7a8ee055', '63f8f6d9-2bf6-4c42-a879-e225fc67cd94'],
    ['company', process.argv[3], '33de3ff3-69d7-4176-b783-7830f6daf635', '056f08a3-dc43-460c-bce7-cc72ffd2ff75'],
  ]) {
    await page.goto(`${BASE}/object/${objectName}/${recordId}#${tabId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(10000);

    log(objectName, JSON.stringify(await page.evaluate((widgetId) => {
      const anchors = [...document.querySelectorAll('[data-testid], [id]')]
        .filter((element) => (element.getAttribute('data-testid') ?? element.id ?? '').includes(widgetId));
      const widget = anchors.at(-1);
      const visible = [...document.querySelectorAll('*')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 240 && rect.height > 160;
        });
      const timelineLike = visible.filter((element) =>
        /timeline/i.test(String(element.className) + (element.getAttribute('data-testid') ?? '')));
      return {
        anchorFound: widget !== undefined,
        anchorTag: widget?.tagName ?? null,
        anchorText: (widget?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 240),
        timelineLikeClasses: timelineLike.slice(0, 3).map((element) => ({
          testid: element.getAttribute('data-testid'),
          cls: String(element.className).slice(0, 46),
          text: (element.innerText ?? '').replace(/\s+/g, ' ').slice(0, 120),
        })),
      };
    }, widgetId)));
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

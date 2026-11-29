// Measure the «مشخصات اتصال» card: each field label's box relative to the
// card's content box, so a misaligned label is proven instead of eyeballed.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = process.env.CRM_PAGE ?? '/page/20c26688-fc16-42f0-a231-5d5735d1fb2c2';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);

  const report = await page.evaluate(() => {
    const wanted = /^(نام اتصال|نرم‌افزار حسابداری|شماره حسابدار|نوع اتصال|حالت آزمایشی|آدرس سرویس)$/;
    const all = [...document.querySelectorAll('*')].filter(
      (node) =>
        node.children.length === 0 && wanted.test((node.textContent ?? '').trim()),
    );
    return {
      bodyText: (document.body.innerText || '').slice(0, 1200),
      labels: all.map((node) => {
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return {
          text: (node.textContent ?? '').trim(),
          tag: node.tagName,
          parentTag: node.parentElement?.tagName,
          parentStyle: node.parentElement
            ? {
                display: getComputedStyle(node.parentElement).display,
                flex: getComputedStyle(node.parentElement).flex,
                alignItems: getComputedStyle(node.parentElement).alignItems,
              }
            : null,
          box: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width) },
          textAlign: style.textAlign,
          direction: style.direction,
        };
      }),
    };
  });

  console.log(JSON.stringify(report, null, 2));
  await page.screenshot({ path: path.resolve('tmp-connection-form.png'), fullPage: false });
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

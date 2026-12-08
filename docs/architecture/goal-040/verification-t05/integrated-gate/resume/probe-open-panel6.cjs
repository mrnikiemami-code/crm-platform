const { chromium } = require('playwright');
const path = require('path');
const os = require('os');

const OUT = __dirname;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-pilot-a-auth.json'),
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => (document.body?.innerText || '').includes('CRM129-USD'),
    null,
    { timeout: 90000 },
  );

  const usd = page.getByText('CRM129-USD-DISPLAY-LIST').first();
  const box = await usd.boundingBox();
  // Click far to the right in RTL row for selection checkbox / kebab
  for (const x of [box.x + box.width + 20, 1380, 1320, 1260, box.x - 20]) {
    await page.mouse.click(x, box.y + box.height / 2);
    await page.waitForTimeout(700);
    const state = await page.evaluate(() => ({
      hasShort: (document.body.innerText || '').includes('مدیریت قیمت'),
      selectedCount: (document.body.innerText || '').match(/انتخاب|selected|۱ انتخاب|1 selected/i)?.[0] || null,
    }));
    console.log('x', x, state);
    if (state.hasShort) break;
  }

  // Open row action menu (three dots) if present near the row
  const menuButtons = page.locator('[aria-label*="گزینه"], [aria-label*="More"], button:has(svg)');
  console.log('icon buttons near', await menuButtons.count());

  // Try clicking visible pinned command with force on all matches
  const handles = page.locator('text=مدیریت قیمت‌ها');
  const count = await handles.count();
  console.log('short labels', count);
  for (let i = 0; i < count; i++) {
    const handle = handles.nth(i);
    const visible = await handle.isVisible().catch(() => false);
    console.log('idx', i, 'visible', visible);
    if (!visible) continue;
    await handle.click({ force: true, timeout: 5000 }).catch((error) =>
      console.log('click fail', i, String(error).slice(0, 120)),
    );
    await page.waitForTimeout(2500);
    const opened = await page.evaluate(() =>
      /کاندید|اعضای فهرست|نام کالا|بارگذاری/.test(document.body.innerText || ''),
    );
    console.log('opened?', opened);
    if (opened) break;
  }

  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  const snippet = await page.evaluate(() =>
    (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
  );
  console.log('snippet', snippet);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

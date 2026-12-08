const { chromium } = require('playwright');
const path = require('path');
const os = require('os');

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
  await page.mouse.click(box.x + box.width + 20, box.y + box.height / 2);
  await page.waitForTimeout(1000);
  const handles = page.locator('text=مدیریت قیمت‌ها');
  const count = await handles.count();
  console.log('count', count);
  for (let i = 0; i < count; i++) {
    const handle = handles.nth(i);
    const visible = await handle.isVisible();
    const bounds = await handle.boundingBox();
    console.log(i, { visible, bounds });
    if (!visible || !bounds || bounds.y < 0) continue;
    await handle.click({ timeout: 5000 });
    await page.waitForTimeout(4000);
    const state = await page.evaluate(() => ({
      panel: Boolean(document.querySelector('[data-testid="price-list-members-panel"]')),
      rows: Boolean(document.querySelector('[data-testid="price-list-member-rows"]')),
      snippet: (
        document.querySelector('[data-testid="price-list-members-panel"]')?.innerText || ''
      )
        .replace(/\s+/g, ' ')
        .slice(0, 300),
    }));
    console.log('state', state);
    await page.screenshot({
      path: path.join(__dirname, 'probe-opened.png'),
      fullPage: true,
    });
    break;
  }
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

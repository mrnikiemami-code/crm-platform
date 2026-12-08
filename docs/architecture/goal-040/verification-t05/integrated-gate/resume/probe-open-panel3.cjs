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
  console.log('grid ready');
  await page.waitForTimeout(1000);

  const usd = page.getByText('CRM129-USD-DISPLAY-LIST');
  console.log('usd', await usd.count());
  const box = await usd.first().boundingBox();
  console.log('box', box);

  // Click slightly to the side for checkbox (try both directions)
  for (const delta of [-48, 48, -80, 80]) {
    await page.mouse.click(box.x + delta, box.y + box.height / 2);
    await page.waitForTimeout(800);
    const short = await page.evaluate(() =>
      (document.body.innerText || '').includes('مدیریت قیمت'),
    );
    console.log('delta', delta, 'hasShort', short);
    if (short) break;
  }

  // Also try clicking the cell itself then look for pinned toolbar
  await usd.first().click();
  await page.waitForTimeout(1000);

  const hasShort = await page.evaluate(
    () => (document.body.innerText || '').includes('مدیریت قیمت'),
  );
  console.log('after cell click', hasShort);

  await page.screenshot({
    path: path.join(OUT, 'rtl-selection-probe.png'),
    fullPage: true,
  });

  // Ctrl+K search
  await page.keyboard.press('Control+K');
  await page.waitForTimeout(800);
  await page.keyboard.type('مدیریت');
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: path.join(OUT, 'rtl-cmd-search.png'),
    fullPage: true,
  });
  const matches = await page.evaluate(() =>
    (document.body.innerText || '')
      .split(/\n/)
      .map((line) => line.trim())
      .filter((line) => line.includes('مدیریت')),
  );
  console.log('manage lines', matches);

  const clicked = await page.evaluate(() => {
    const el = [...document.querySelectorAll('div,button,span')]
      .find((node) => {
        const text = (node.textContent || '').trim();
        return (
          text === 'مدیریت قیمت‌ها' || text === 'مدیریت کالاها و قیمت‌ها'
        );
      });
    if (!el) return false;
    el.click();
    return true;
  });
  console.log('clicked', clicked);
  await page.waitForTimeout(3000);
  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  const panel = await page.evaluate(() => ({
    snippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 700),
    hasCandidates: /کاندید|نام کالا|SKU|sku/.test(document.body.innerText || ''),
  }));
  console.log(JSON.stringify(panel, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

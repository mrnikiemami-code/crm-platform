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
  await usd.click();
  await page.waitForTimeout(1500);

  // Prefer Playwright locator now that text should be present
  const short = page.getByText('مدیریت قیمت‌ها');
  const long = page.getByText('مدیریت کالاها و قیمت‌ها');
  console.log('short', await short.count(), 'long', await long.count());
  console.log(
    'includes',
    await page.evaluate(() => ({
      short: (document.body.innerText || '').includes('مدیریت قیمت'),
      long: (document.body.innerText || '').includes('مدیریت کالاها'),
      lines: (document.body.innerText || '')
        .split(/\n/)
        .map((line) => line.trim())
        .filter((line) => line.includes('مدیریت') || line.includes('سنجاق')),
    })),
  );

  await page.screenshot({
    path: path.join(OUT, 'rtl-selection-probe.png'),
    fullPage: true,
  });

  if (await short.count()) {
    await short.first().click();
  } else if (await long.count()) {
    await long.first().click();
  } else {
    // Click via evaluate on partial match
    const clicked = await page.evaluate(() => {
      const el = [...document.querySelectorAll('button,div,span,a')].find((node) =>
        (node.textContent || '').includes('مدیریت قیمت'),
      );
      if (!el) return null;
      el.click();
      return (el.textContent || '').trim().slice(0, 80);
    });
    console.log('eval click', clicked);
  }
  await page.waitForTimeout(3500);
  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  for (const width of [480, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(OUT, `rtl-membership-panel-${width}.png`),
      fullPage: true,
    });
  }
  const panel = await page.evaluate(() => ({
    snippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 900),
    hasSearch: (document.body.innerText || '').includes('جستجو'),
    hasPager: /صفحه|قبلی|بعدی/.test(document.body.innerText || ''),
  }));
  console.log(JSON.stringify(panel, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

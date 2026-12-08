const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');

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
    waitUntil: 'networkidle',
    timeout: 120000,
  });
  await page.waitForTimeout(3000);

  // Click the record avatar/chip for the default list to select it
  const target = page.locator('text=نرخ فروش پیش‌فرض').first();
  console.log('target', await target.count());
  if (await target.count()) {
    // Shift-less single click on the left checkbox column of that row
    const box = await target.boundingBox();
    if (box) {
      // In RTL, checkbox is on the right edge of the row
      await page.mouse.click(box.x + box.width + 24, box.y + box.height / 2);
      await page.waitForTimeout(500);
      await page.mouse.click(box.x - 24, box.y + box.height / 2);
      await page.waitForTimeout(500);
    }
    await target.click({ button: 'left', modifiers: [] });
    await page.waitForTimeout(1000);
  }

  // Try every checkbox
  const boxes = page.locator('input[type="checkbox"], [role="checkbox"]');
  const n = await boxes.count();
  console.log('checkboxes', n);
  for (let i = 0; i < Math.min(n, 6); i++) {
    await boxes.nth(i).click({ force: true }).catch(() => null);
    await page.waitForTimeout(700);
    const visible = await page.getByText('مدیریت قیمت‌ها').count();
    const visible2 = await page.getByText('مدیریت کالاها و قیمت‌ها').count();
    console.log('after checkbox', i, 'short', visible, 'long', visible2);
    if (visible || visible2) break;
    // unclick
    await boxes.nth(i).click({ force: true }).catch(() => null);
  }

  await page.screenshot({
    path: path.join(OUT, 'rtl-selection-probe.png'),
    fullPage: true,
  });

  const short = page.getByText('مدیریت قیمت‌ها');
  if (await short.count()) {
    await short.first().click();
    await page.waitForTimeout(3000);
  } else {
    // Open command menu and search
    await page.keyboard.press('Control+K');
    await page.waitForTimeout(800);
    await page.keyboard.type('مدیریت قیمت');
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: path.join(OUT, 'rtl-cmd-search.png'),
      fullPage: true,
    });
    const hit = page.getByText('مدیریت کالاها و قیمت‌ها');
    console.log('search hit', await hit.count());
    if (await hit.count()) {
      await hit.first().click();
      await page.waitForTimeout(3000);
    }
  }

  const body = await page.evaluate(() => ({
    snippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 800),
    hasSearch: /جستجو/.test(document.body.innerText || ''),
    hasManage: /مدیریت کالاها|مدیریت قیمت/.test(document.body.innerText || ''),
  }));
  console.log(JSON.stringify(body, null, 2));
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
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

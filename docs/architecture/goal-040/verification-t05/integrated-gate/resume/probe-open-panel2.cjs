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
    waitUntil: 'networkidle',
    timeout: 120000,
  });
  await page.waitForTimeout(3000);

  const target = page.getByText(/نرخ فروش/);
  console.log('target', await target.count());
  const usd = page.getByText(/CRM129-USD/);
  console.log('usd', await usd.count());

  // Click USD row first (latin text more reliable)
  if (await usd.count()) {
    const box = await usd.first().boundingBox();
    console.log('usd box', box);
    if (box) {
      // Try clicking left and right of the label for selection checkbox (RTL)
      for (const x of [box.x - 40, box.x + box.width + 40, box.x + box.width / 2]) {
        await page.mouse.click(x, box.y + box.height / 2);
        await page.waitForTimeout(600);
        const short = await page.getByText(/مدیریت قیمت/).count();
        console.log('click x', x, 'short', short);
        if (short) break;
      }
    }
  }

  await page.screenshot({
    path: path.join(OUT, 'rtl-selection-probe.png'),
    fullPage: true,
  });

  // Dump interactive elements near the grid
  const dump = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('button, [role="button"], [role="checkbox"], input')];
    return nodes
      .map((el) => ({
        tag: el.tagName,
        role: el.getAttribute('role'),
        type: el.getAttribute('type'),
        aria: el.getAttribute('aria-label'),
        text: (el.textContent || '').trim().slice(0, 60),
      }))
      .filter((row) => row.text || row.aria || row.role === 'checkbox' || row.type === 'checkbox')
      .slice(0, 80);
  });
  console.log(JSON.stringify(dump, null, 2));

  // Open command menu and search with latin-free term using keyboard after focusing
  await page.keyboard.press('Control+K');
  await page.waitForTimeout(500);
  // Click into search if present
  const search = page.getByPlaceholder(/جستجو|Search|Type/i);
  console.log('placeholder', await search.count());
  if (await search.count()) {
    await search.first().fill('price');
    await page.waitForTimeout(800);
  }
  await page.screenshot({
    path: path.join(OUT, 'rtl-cmd-search.png'),
    fullPage: true,
  });
  const hit = page.getByText(/مدیریت کالاها و قیمت/);
  console.log('hit', await hit.count());
  if (await hit.count()) {
    await hit.first().click();
    await page.waitForTimeout(3000);
  }
  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  console.log(
    'panel?',
    await page.evaluate(() =>
      /جستجو|کاندید|اعضا|صفحه/.test(document.body.innerText || ''),
    ),
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

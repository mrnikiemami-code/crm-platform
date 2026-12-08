const { chromium } = require('playwright');
const path = require('path');
const os = require('os');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-pilot-a-auth.json'),
    locale: 'fa-IR',
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(2000);
  const result = await page.evaluate(async () => {
    const res = await fetch('/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        query:
          'query { commandMenuItems { id label shortLabel isPinned isActive availabilityType } }',
      }),
    });
    return JSON.parse(await res.text());
  });
  const items = result?.data?.commandMenuItems || [];
  const matches = items.filter(
    (item) =>
      /قیمت|price|Price/i.test(item.label || '') ||
      /قیمت|price|Price/i.test(item.shortLabel || ''),
  );
  console.log(
    JSON.stringify(
      {
        total: items.length,
        matches,
        labels: items.map((item) => item.label),
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

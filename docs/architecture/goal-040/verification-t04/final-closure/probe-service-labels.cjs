const { chromium } = require('playwright');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const OUT = __dirname;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1500);
  const before = await page.evaluate(() =>
    [...document.querySelectorAll('label')].map((el) => (el.textContent || '').trim()),
  );
  console.log('before', before);

  const panel = page
    .locator('div')
    .filter({ hasText: 'کالا / خدمت جدید' })
    .filter({ hasText: 'قیمت پایه' })
    .last();
  await panel.locator('[aria-haspopup="true"][role="button"]').filter({ hasText: /کالا|خدمت/ }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole('option', { name: 'خدمت' }).click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'probe-service-labels.png') });
  const after = await page.evaluate(() => ({
    labels: [...document.querySelectorAll('label')].map((el) => (el.textContent || '').trim()),
    bodyHasPrice: (document.body.innerText || '').includes('قیمت پایه'),
    panelTitle: [...document.querySelectorAll('div, span')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) => /کالا \/ خدمت|خدمت جدید|بدون عنوان/.test(text))
      .slice(0, 10),
  }));
  fs.writeFileSync(path.join(OUT, 'probe-service-labels.json'), JSON.stringify({ before, after }, null, 2));
  console.log(JSON.stringify(after, null, 2));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

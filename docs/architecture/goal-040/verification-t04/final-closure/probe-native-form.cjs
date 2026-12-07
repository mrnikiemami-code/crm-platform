const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const OUT = __dirname;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/object/catalogItem/new`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  const info = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('label, [class*="Label"], span')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) => /قیمت|ارز|نام|نوع|کالا|خدمت|Base|Currency|Name|Kind/i.test(text))
      .slice(0, 40);
    const inputs = [...document.querySelectorAll('input, textarea, select, [role="combobox"]')]
      .map((el) => ({
        tag: el.tagName,
        type: el.getAttribute('type'),
        placeholder: el.getAttribute('placeholder'),
        name: el.getAttribute('name'),
        aria: el.getAttribute('aria-label'),
        value: el.value || '',
      }))
      .slice(0, 40);
    return {
      url: location.href,
      bodySlice: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
      labels,
      inputs,
    };
  });
  await page.screenshot({ path: path.join(OUT, 'probe-native-form.png'), fullPage: true });
  fs.writeFileSync(path.join(OUT, 'probe-native-form.json'), JSON.stringify(info, null, 2));
  console.log(JSON.stringify(info, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

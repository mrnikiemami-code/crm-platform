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
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  const newButton = page.getByRole('button', { name: /New|ایجاد|جدید|Add/i }).first();
  await newButton.click({ timeout: 8000 });
  await page.waitForTimeout(4500);
  const info = await page.evaluate(() => {
    const editable = [...document.querySelectorAll('[contenteditable="true"], input, textarea, [role="textbox"], [data-testid]')]
      .map((el) => ({
        tag: el.tagName,
        testid: el.getAttribute('data-testid'),
        role: el.getAttribute('role'),
        contenteditable: el.getAttribute('contenteditable'),
        placeholder: el.getAttribute('placeholder'),
        aria: el.getAttribute('aria-label'),
        className: (el.className || '').toString().slice(0, 80),
        text: (el.innerText || el.value || '').slice(0, 80),
        near: (el.closest('div')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
      }))
      .slice(0, 60);
    return {
      url: location.href,
      bodySlice: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1500),
      editable,
    };
  });
  await page.screenshot({ path: path.join(OUT, 'probe-native-form2.png'), fullPage: true });
  fs.writeFileSync(path.join(OUT, 'probe-native-form2.json'), JSON.stringify(info, null, 2));
  console.log(JSON.stringify(info, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

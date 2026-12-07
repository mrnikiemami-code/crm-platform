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

  const buttons = await page.evaluate(() =>
    [...document.querySelectorAll('button, a')]
      .map((el) => ({
        text: (el.innerText || '').trim().slice(0, 80),
        aria: el.getAttribute('aria-label'),
        href: el.getAttribute('href'),
        testid: el.getAttribute('data-testid'),
      }))
      .filter((row) => /جدید|New|ایجاد|Add|catalog/i.test(`${row.text} ${row.aria} ${row.href}`))
      .slice(0, 30),
  );
  console.log('buttons', JSON.stringify(buttons, null, 2));

  // Prefer explicit Persian new CTA
  const cta = page.getByRole('button', { name: /کالا\s*\/\s*خدمت جدید|جدید/i }).first();
  if (await cta.count()) {
    await cta.click({ timeout: 8000 });
  } else {
    await page.getByRole('button', { name: /New|ایجاد|Add/i }).first().click({ timeout: 8000 });
  }
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(OUT, 'probe-new-click.png'), fullPage: false });
  const after = await page.evaluate(() => ({
    url: location.href,
    hasUntitled: /بدون عنوان|Untitled/i.test(document.body.innerText || ''),
    hasBase: /قیمت پایه/.test(document.body.innerText || ''),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 900),
    contenteditables: [...document.querySelectorAll('[contenteditable="true"]')].length,
    textboxes: [...document.querySelectorAll('[role="textbox"]')].map((el) =>
      (el.innerText || el.getAttribute('aria-label') || '').slice(0, 60),
    ),
  }));
  fs.writeFileSync(path.join(OUT, 'probe-new-click.json'), JSON.stringify({ buttons, after }, null, 2));
  console.log(JSON.stringify(after, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

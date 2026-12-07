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
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(2000);

  const dump = await page.evaluate(() => {
    const label = [...document.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'نوع کالا / خدمت',
    );
    let root = label?.parentElement || null;
    const chain = [];
    for (let i = 0; i < 8 && root; i += 1) {
      chain.push({
        tag: root.tagName,
        role: root.getAttribute('role'),
        testid: root.getAttribute('data-testid'),
        className: (root.className || '').toString().slice(0, 80),
        text: (root.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
        childTags: [...root.children].map((child) => ({
          tag: child.tagName,
          role: child.getAttribute('role'),
          testid: child.getAttribute('data-testid'),
          text: (child.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
        })),
      });
      root = root.parentElement;
    }
    return { hasLabel: Boolean(label), chain };
  });
  fs.writeFileSync(path.join(OUT, 'probe-kind-dom.json'), JSON.stringify(dump, null, 2));
  console.log(JSON.stringify(dump, null, 2));

  // Try clicking the SELECT / current value "کالا" inside the panel only
  const panel = page.locator('text=کالا / خدمت جدید').locator('xpath=ancestor::aside|ancestor::*[@role="dialog"][1]');
  // Fallback: click second occurrence of exact کالا near the label
  await page.evaluate(() => {
    const label = [...document.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'نوع کالا / خدمت',
    );
    let root = label?.parentElement;
    for (let i = 0; i < 8 && root; i += 1) {
      const clickable = [...root.querySelectorAll('div, button, span')].find((el) => {
        const text = (el.innerText || '').trim();
        return text === 'کالا' || text === 'انتخاب' || el.getAttribute('role') === 'combobox';
      });
      if (clickable) {
        clickable.click();
        return;
      }
      root = root.parentElement;
    }
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'probe-kind-open.png') });
  const after = await page.evaluate(() => ({
    options: [...document.querySelectorAll('[role="option"], [role="menuitem"], li')]
      .map((el) => (el.innerText || '').trim())
      .filter(Boolean)
      .slice(0, 20),
    bodyHasService: (document.body.innerText || '').includes('خدمت'),
  }));
  console.log(JSON.stringify(after, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

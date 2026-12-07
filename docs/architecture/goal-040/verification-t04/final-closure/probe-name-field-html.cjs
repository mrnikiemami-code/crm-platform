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
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1500);

  const dump = await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let d = 0; d < 14 && root; d += 1) {
        if ((root.innerText || '').includes('قیمت پایه') && (root.innerText || '').includes('نام')) {
          panel = root;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
    const out = {};
    for (const label of ['نام', 'قیمت پایه', 'ارز قیمت پایه']) {
      const match = [...panel.querySelectorAll('div, span, label')].find(
        (el) => (el.textContent || '').trim() === label,
      );
      let fieldRoot = match?.parentElement || null;
      let html = null;
      for (let d = 0; d < 5 && fieldRoot; d += 1) {
        if ((fieldRoot.innerText || '').includes(label)) {
          html = fieldRoot.outerHTML.slice(0, 1800);
          break;
        }
        fieldRoot = fieldRoot.parentElement;
      }
      out[label] = {
        hasMatch: Boolean(match),
        tag: match?.tagName,
        html,
      };
    }
    return out;
  });
  fs.writeFileSync(path.join(OUT, 'probe-name-field-html.json'), JSON.stringify(dump, null, 2));
  console.log(JSON.stringify(dump, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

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
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(3000);

  const snapshot = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid^="row-id-"]')].slice(0, 3).map((row) => ({
      id: row.getAttribute('data-testid'),
      text: (row.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
      cells: [...row.querySelectorAll('[data-testid="editable-cell-display-mode"], [role="textbox"], input, [contenteditable="true"]')]
        .map((cell) => ({
          testid: cell.getAttribute('data-testid'),
          role: cell.getAttribute('role'),
          text: (cell.innerText || cell.value || '').replace(/\s+/g, ' ').slice(0, 80),
          contenteditable: cell.getAttribute('contenteditable'),
        }))
        .slice(0, 25),
    }));
    const headers = [...document.querySelectorAll('th, [role="columnheader"]')]
      .map((el) => (el.innerText || '').trim())
      .filter(Boolean)
      .slice(0, 30);
    return { headers, rows, url: location.href };
  });
  fs.writeFileSync(path.join(OUT, 'probe-inline-row.json'), JSON.stringify(snapshot, null, 2));
  await page.screenshot({ path: path.join(OUT, 'probe-inline-row.png') });
  console.log(JSON.stringify(snapshot, null, 2));

  // Try fill first textbox / first empty name cell
  const firstTextbox = page.locator('[role="textbox"]').first();
  if (await firstTextbox.count()) {
    await firstTextbox.click({ timeout: 5000 });
    await page.keyboard.type('T04-NATIVE-PROBE', { delay: 20 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2500);
  }
  const afterType = await page.evaluate(() => ({
    bodyHas: (document.body.innerText || '').includes('T04-NATIVE-PROBE'),
    firstRows: [...document.querySelectorAll('[data-testid^="row-id-"]')]
      .slice(0, 2)
      .map((row) => ({
        id: row.getAttribute('data-testid'),
        text: (row.innerText || '').replace(/\s+/g, ' ').slice(0, 180),
      })),
  }));
  fs.writeFileSync(path.join(OUT, 'probe-inline-typed.json'), JSON.stringify(afterType, null, 2));
  await page.screenshot({ path: path.join(OUT, 'probe-inline-typed.png') });
  console.log(JSON.stringify(afterType, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

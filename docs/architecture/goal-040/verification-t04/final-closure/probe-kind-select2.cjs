const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT = __dirname;
const STAMP = `T04FC-K2-${Date.now()}`;

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `t04fc-${Date.now()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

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
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1500);

  // Click the SELECT display button that currently shows کالا inside create panel.
  const kindButton = page.locator('[aria-haspopup="true"][role="button"]').filter({ hasText: /^کالا$/ }).first();
  console.log('kindButtonCount', await kindButton.count());
  await kindButton.click({ timeout: 8000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'probe-kind-select2-open.png') });
  const list = await page.evaluate(() => ({
    listboxes: [...document.querySelectorAll('[role="listbox"], [id*="select-display-options"]')].map((el) => ({
      id: el.id,
      role: el.getAttribute('role'),
      text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
      options: [...el.querySelectorAll('[role="option"]')].map((opt) => (opt.innerText || '').trim()),
    })),
    options: [...document.querySelectorAll('[role="option"]')].map((opt) => (opt.innerText || '').trim()),
  }));
  console.log(JSON.stringify(list, null, 2));
  if (list.options.includes('خدمت')) {
    await page.getByRole('option', { name: 'خدمت' }).click({ timeout: 5000 });
  } else if (list.options.length) {
    await page.getByRole('option').nth(1).click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(400);

  // Fill name/price via panel-scoped focus
  const focus = async (label) => {
    await page.evaluate((labelText) => {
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
      const match = [...panel.querySelectorAll('div, span, label')].find(
        (el) => (el.textContent || '').trim() === labelText,
      );
      let fieldRoot = match?.parentElement || null;
      for (let d = 0; d < 8 && fieldRoot; d += 1) {
        const editable = fieldRoot.querySelector(
          'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
        );
        if (editable) {
          editable.click();
          editable.focus();
          return true;
        }
        fieldRoot = fieldRoot.parentElement;
      }
      return false;
    }, label);
  };
  await focus('نام');
  await page.keyboard.type(`${STAMP}-SERVICE`, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let d = 0; d < 14 && root; d += 1) {
        if ((root.innerText || '').includes('قیمت پایه')) {
          panel = root;
          panel.scrollTop = panel.scrollHeight;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
  });
  await focus('قیمت پایه');
  await page.keyboard.type('250000.500000', { delay: 8 });
  await page.keyboard.press('Tab');
  await focus('ارز قیمت پایه');
  await page.keyboard.type('IRR', { delay: 8 });
  await page.keyboard.press('Tab');
  await page.screenshot({ path: path.join(OUT, 'probe-kind-select2-filled.png') });

  const wait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  );
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const res = await wait;
  const post = res.request().postData() || '';
  const text = await res.text();
  await page.waitForTimeout(2000);
  const db = runSql(
    `select id || '|' || name || '|' || kind::text || '|' || coalesce("basePriceExact",'<NULL>')
       from "${SCHEMA}"."_catalogItem" where name like '${STAMP}%' and "deletedAt" is null;`,
  );
  const result = { stamp: STAMP, post: post.slice(0, 500), text: text.slice(0, 400), db };
  fs.writeFileSync(path.join(OUT, 'probe-kind-select2.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  runSql(`update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where name like '${STAMP}%' and "deletedAt" is null;`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

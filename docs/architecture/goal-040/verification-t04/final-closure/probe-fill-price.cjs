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
const STAMP = `T04FC-${Date.now()}`;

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

const focusFieldByExactLabel = async (page, labelText) => {
  return page.evaluate((label) => {
    const nodes = [...document.querySelectorAll('div, span, label, p')];
    const matches = nodes.filter((el) => (el.textContent || '').trim() === label);
    for (const match of matches.reverse()) {
      let root = match.parentElement;
      for (let depth = 0; depth < 6 && root; depth += 1) {
        const editable = root.querySelector(
          'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
        );
        if (editable) {
          editable.scrollIntoView({ block: 'center' });
          editable.click();
          editable.focus();
          return {
            ok: true,
            tag: editable.tagName,
            value: editable.value || editable.innerText || '',
            near: (root.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
          };
        }
        root = root.parentElement;
      }
    }
    return { ok: false, matchCount: matches.length };
  }, labelText);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  const updates = [];
  page.on('response', async (response) => {
    try {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return;
      const post = response.request().postData() || '';
      if (!/CreateOneCatalogItem|UpdateOneCatalogItem|createCatalogItem|updateCatalogItem/i.test(post)) return;
      updates.push({
        status: response.status,
        post: post.replace(/\s+/g, ' ').slice(0, 700),
        text: (await response.text()).slice(0, 500),
      });
    } catch {
      // ignore
    }
  });

  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3500);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(2000);

  // Name
  console.log('nameFocus', await focusFieldByExactLabel(page, 'نام'));
  await page.keyboard.type(`${STAMP}-PRODUCT`, { delay: 10 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  // Scroll panel to base price fields
  await page.evaluate(() => {
    const title = [...document.querySelectorAll('div, h1, h2, span')].find((el) =>
      (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    const panel = title?.closest('aside, [role="dialog"], div');
    if (panel) panel.scrollTop = panel.scrollHeight;
  });
  await page.waitForTimeout(300);

  console.log('priceFocus', await focusFieldByExactLabel(page, 'قیمت پایه'));
  await page.keyboard.press('Control+A');
  await page.keyboard.type('12500.000000', { delay: 10 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);

  console.log('currencyFocus', await focusFieldByExactLabel(page, 'ارز قیمت پایه'));
  await page.keyboard.press('Control+A');
  await page.keyboard.type('IRR', { delay: 10 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);

  await page.screenshot({ path: path.join(OUT, 'probe-fill-price-before-create.png') });
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  await page.waitForTimeout(5000);

  let db = runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem"
      where name='${STAMP}-PRODUCT' and "deletedAt" is null;`,
  );
  console.log('dbAfterCreate', db);

  // If created without price, edit in open panel/record
  if (db && db.includes('<NULL>')) {
    const id = db.split('|')[0];
    await page.goto(`${BASE}/object/catalogItem/${id}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(4000);
    console.log('editPriceFocus', await focusFieldByExactLabel(page, 'قیمت پایه'));
    await page.keyboard.press('Control+A');
    await page.keyboard.type('12500.000000', { delay: 10 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2500);
    console.log('editCurrencyFocus', await focusFieldByExactLabel(page, 'ارز قیمت پایه'));
    await page.keyboard.press('Control+A');
    await page.keyboard.type('IRR', { delay: 10 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(OUT, 'probe-fill-price-after-edit.png') });
    db = runSql(
      `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
         from "${SCHEMA}"."_catalogItem"
        where id='${id}' and "deletedAt" is null;`,
    );
  }

  const result = { stamp: STAMP, updates, db };
  fs.writeFileSync(path.join(OUT, 'probe-fill-price.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

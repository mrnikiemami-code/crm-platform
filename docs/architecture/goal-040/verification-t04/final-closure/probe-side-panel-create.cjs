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

const fillByLabel = async (page, labelRe, value) => {
  const label = page.getByText(labelRe).first();
  await label.click({ timeout: 8000 });
  await page.waitForTimeout(300);
  const active = page.locator('[contenteditable="true"], input:focus, textarea:focus, [role="textbox"]:focus').first();
  if (await active.count()) {
    await active.fill?.('').catch(() => {});
    await page.keyboard.type(value, { delay: 15 });
    await page.keyboard.press('Tab');
    return true;
  }
  // Fallback: click nearby input in side panel
  const panelInput = page.locator('aside input, [data-testid*="side-panel"] input, [role="dialog"] input').first();
  if (await panelInput.count()) {
    await panelInput.fill(value);
    return true;
  }
  return false;
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  const gqlHits = [];
  page.on('response', async (response) => {
    try {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return;
      const post = response.request().postData() || '';
      if (!/CreateOneCatalogItem|createCatalogItem|CreateCatalogItem|UpdateOneCatalogItem|updateCatalogItem/i.test(post))
        return;
      gqlHits.push({
        status: response.status,
        post: post.replace(/\s+/g, ' ').slice(0, 500),
        text: (await response.text()).slice(0, 800),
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
  await page.screenshot({ path: path.join(OUT, 'probe-panel-open.png') });

  // Scope to the open create panel title
  const panelTitle = page.getByText('کالا / خدمت جدید').last();
  console.log('panelTitle', await panelTitle.count());

  // Fill name: click the empty name field under نام
  const nameFilled = await page.evaluate((stamp) => {
    const labels = [...document.querySelectorAll('label, span, div')].filter((el) =>
      (el.textContent || '').trim() === 'نام',
    );
    for (const label of labels) {
      const root = label.closest('div')?.parentElement || label.parentElement;
      const editable =
        root?.querySelector('[contenteditable="true"], input, textarea, [role="textbox"]') ||
        label.parentElement?.querySelector('[contenteditable="true"], input, textarea, [role="textbox"]');
      if (editable) {
        editable.focus();
        editable.click();
        return { found: true };
      }
    }
    return { found: false, labelCount: labels.length };
  }, STAMP);
  console.log('nameFilled', nameFilled);
  await page.keyboard.type(`${STAMP}-PRODUCT`, { delay: 12 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);

  // Base price
  await page.getByText('قیمت پایه', { exact: true }).last().click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.type('12500', { delay: 12 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);

  // Currency
  await page.getByText('ارز قیمت پایه', { exact: true }).last().click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.keyboard.type('IRR', { delay: 12 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);

  await page.screenshot({ path: path.join(OUT, 'probe-panel-filled.png') });

  // Click Create
  const createBtn = page.getByRole('button', { name: /ایجاد/i }).last();
  await createBtn.click({ timeout: 8000 });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(OUT, 'probe-panel-after-create.png') });

  const db = runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem"
      where name like '${STAMP}%' and "deletedAt" is null
      order by "createdAt" desc;`,
  );
  const result = { stamp: STAMP, gqlHits, db, url: page.url() };
  fs.writeFileSync(path.join(OUT, 'probe-side-panel-create.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

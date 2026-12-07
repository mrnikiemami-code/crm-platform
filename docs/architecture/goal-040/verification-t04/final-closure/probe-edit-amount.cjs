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
  // Reuse last product if still live, else create quickly via graphql session in browser later
  let id = runSql(
    `select id from "${SCHEMA}"."_catalogItem" where name like 'T04FC-ED-%-PRODUCT' and "deletedAt" is null order by "createdAt" desc limit 1;`,
  );
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();

  if (!id) {
    await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(2000);
    const created = await page.evaluate(async () => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          query: `mutation($data: CatalogItemCreateInput!){createCatalogItem(data:$data){id}}`,
          variables: {
            data: {
              name: `T04FC-ED-${Date.now()}-PRODUCT`,
              kind: 'PRODUCT',
              isActive: true,
              basePriceExact: '18000',
              basePriceCurrencyCode: 'IRR',
            },
          },
        }),
      });
      const json = await res.json();
      return json?.data?.createCatalogItem?.id || null;
    });
    id = created;
  }

  await page.goto(`${BASE}/object/catalogItem/${id}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: path.join(OUT, 'probe-edit-before.png') });

  const before = await page.evaluate(() => ({
    labels: [...document.querySelectorAll('label')].map((el) => (el.textContent || '').trim()).slice(0, 40),
    amounts: [...document.querySelectorAll('div, span')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) => /۱۸٬۰۰۰|18,000|18000|قیمت پایه/.test(text))
      .slice(0, 30),
    editables: [...document.querySelectorAll('[contenteditable="true"], [role="textbox"]')].length,
  }));
  console.log('before', JSON.stringify(before, null, 2));

  // Strategy A: click text ۱۸٬۰۰۰ once, wait for contenteditable
  const amount = page.getByText('۱۸٬۰۰۰', { exact: true }).first();
  if (await amount.count()) {
    await amount.click({ timeout: 5000 });
    await page.waitForTimeout(800);
  } else {
    await page.getByText('قیمت پایه', { exact: true }).last().click({ timeout: 5000 });
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: path.join(OUT, 'probe-edit-clicked.png') });
  const mid = await page.evaluate(() => ({
    editables: [...document.querySelectorAll('[contenteditable="true"], [role="textbox"], input:not([type="checkbox"])')]
      .map((el) => ({
        tag: el.tagName,
        role: el.getAttribute('role'),
        text: (el.innerText || el.value || '').slice(0, 40),
        near: (el.closest('div')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80),
      }))
      .slice(0, 20),
  }));
  console.log('mid', JSON.stringify(mid, null, 2));

  const updateWait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /updateCatalogItem|UpdateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);

  if (mid.editables.length) {
    // Focus the editable whose near text mentions قیمت پایه if possible
    await page.evaluate(() => {
      const nodes = [...document.querySelectorAll('[contenteditable="true"], [role="textbox"], input:not([type="checkbox"])')];
      const preferred =
        nodes.find((el) => /قیمت پایه|۱۸|18000|18/.test(el.closest('div')?.innerText || '')) ||
        nodes[0];
      preferred.click();
      preferred.focus();
    });
  }
  await page.keyboard.press('Control+A');
  await page.keyboard.type('18500.250000', { delay: 12 });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const updateRes = await updateWait;
  const updateText = updateRes ? await updateRes.text() : '';
  await page.waitForTimeout(2500);
  const db = runSql(
    `select id || '|' || name || '|' || coalesce("basePriceExact",'<NULL>') from "${SCHEMA}"."_catalogItem" where id='${id}' and "deletedAt" is null;`,
  );
  await page.screenshot({ path: path.join(OUT, 'probe-edit-after.png') });
  console.log({ db, updateText: updateText.slice(0, 400) });
  runSql(`update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where id='${id}';`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

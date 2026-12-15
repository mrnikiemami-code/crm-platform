const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const listId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-uat3001-auth.json'),
  });
  const page = await context.newPage();
  await page.goto('http://localhost:3001/objects/priceLists', { waitUntil: 'domcontentloaded' });
  await page.getByText('فهرست‌های قیمت').first().waitFor({ state: 'visible', timeout: 60000 });
  const result = await page.evaluate(async (priceListId) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'price-list-workspace', priceListId }),
    });
    const body = await response.json();
    return {
      status: response.status,
      success: body.success,
      code: body.code,
      message: body.message,
      versions: body.versions?.length,
      rows: body.rows?.length,
      migration: body.migrationReport,
      editable: body.editable,
    };
  }, listId);
  console.log(JSON.stringify(result, null, 2));
  console.log(
    'versions',
    sql(
      `select count(*) from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and "deletedAt" is null`,
    ),
  );
  console.log(
    'attached',
    sql(
      `select count(*) from "${schema}"."_price" where "priceListId"='${listId}' and "deletedAt" is null and "priceListVersionId" is not null`,
    ),
  );
  await browser.close();
  process.exitCode = result.success ? 0 : 1;
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

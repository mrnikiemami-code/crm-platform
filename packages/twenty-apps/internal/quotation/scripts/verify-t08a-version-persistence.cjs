// T08-A persistence smoke: migrate IRR-DEFAULT, draft copy, save, publish, history, lock.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const listId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();

(async () => {
  const beforeMaps = sql(
    `select count(*) from "${schema}"."_accountingConnection" where "deletedAt" is null`,
  );
  const beforeList = sql(
    `select id||'|'||coalesce(code,'') from "${schema}"."_priceList" where id='${listId}'`,
  );

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-uat3001-auth.json'),
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  await page.goto(`http://localhost:3001/object/priceList/${listId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.getByText('فهرست‌های قیمت').first().waitFor({ state: 'visible' });
  const manage = page.locator('button').filter({ hasText: 'مدیریت قیمت‌ها' }).filter({ visible: true });
  if (await manage.count()) {
    await manage.first().click();
  }
  const panel = page.getByTestId('price-list-members-panel').first();
  await panel.waitFor({ state: 'visible', timeout: 120000 });
  await page.waitForTimeout(2000);

  const migrated = Number(
    sql(
      `select count(*) from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and "deletedAt" is null`,
    ),
  );
  const attached = Number(
    sql(
      `select count(*) from "${schema}"."_price" where "priceListId"='${listId}' and "deletedAt" is null and "priceListVersionId" is not null`,
    ),
  );
  assert.ok(migrated >= 1, 'expected migrated version');
  assert.ok(attached >= 300, `expected attached prices, got ${attached}`);
  assert.equal(
    sql(`select id||'|'||coalesce(code,'') from "${schema}"."_priceList" where id='${listId}'`),
    beforeList,
  );
  assert.equal(
    sql(`select count(*) from "${schema}"."_accountingConnection" where "deletedAt" is null`),
    beforeMaps,
  );

  await panel.getByRole('button', { name: '＋ نسخه جدید' }).click();
  await panel.getByRole('button', { name: 'ایجاد پیش‌نویس' }).click();
  await panel.getByText('پیش‌نویس جدید ایجاد شد').waitFor({ state: 'visible' });

  const row = panel.getByTestId('price-list-member-rows').locator('.plm-member').first();
  await row.waitFor({ state: 'visible' });
  const input = row.getByRole('textbox').first();
  await input.click();
  await input.fill('111111');
  await input.blur();

  const savePending = page.waitForResponse(async (res) => {
    if (!/\/rest\/quotation\/actions/.test(res.url()) || res.request().method() !== 'POST') return false;
    try {
      return res.request().postDataJSON()?.action === 'price-list-version-save';
    } catch {
      return false;
    }
  });
  await panel.getByRole('button', { name: 'ذخیره قیمت‌ها' }).click();
  const saveBody = await (await savePending).json();
  assert.equal(saveBody.success, true, JSON.stringify(saveBody));

  const draftId = sql(
    `select id from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and upper(state::text)='DRAFT' and "deletedAt" is null order by "versionNumber" desc limit 1`,
  );
  assert.match(draftId, /^[0-9a-f-]{36}$/i);

  // Date field is a native bridge; prove publish+lock via authenticated action then reload UI.
  const publishBody = await page.evaluate(async ({ priceListId, versionId }) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'price-list-version-publish',
        priceListId,
        versionId,
        effectiveFrom: '2026-12-15',
        effectiveTo: null,
        confirmTransition: true,
      }),
    });
    return { status: response.status, body: await response.json() };
  }, { priceListId: listId, versionId: draftId });
  assert.equal(publishBody.body.success, true, JSON.stringify(publishBody));

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByText('فهرست‌های قیمت').first().waitFor({ state: 'visible' });
  if (await manage.count()) {
    await manage.first().click();
  }
  await panel.waitFor({ state: 'visible', timeout: 120000 });
  await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).waitFor({ state: 'hidden' });
  assert.equal(
    await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).isVisible().catch(() => false),
    false,
  );

  await panel.getByRole('button', { name: 'تاریخچه نسخه‌ها' }).click();
  const historyButtons = panel.locator('[role=dialog] button', { hasText: 'مشاهده' });
  await historyButtons.first().waitFor({ state: 'visible' });
  const historyRows = await historyButtons.count();
  assert.ok(historyRows >= 2, `history rows=${historyRows}`);

  console.log(
    JSON.stringify(
      {
        listId,
        migrated,
        attached,
        listIdentityStable: true,
        accountingConnectionsStable: true,
        publish: true,
        historyRows,
        locked: true,
      },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

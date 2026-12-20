// R04 owner corrections: focused API persistence on fixture Mock data plus one Edge
// walkthrough on http://localhost:3001. The settings page always edits the workspace
// default connection, which belongs to the owner, so the browser opens those dialogs
// without saving; directory writes are proven through the same actions on a fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const XLSX = require('xlsx-ugnis');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.R04_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PRICE_LIST_ID = 'a7e07107-0007-4000-8000-000000000071';
const PERSON_LINKED = 'b66fe846-ef42-4d29-8353-0f7e4f6f3aa0';
const PERSON_LINKED_NO_GROUP = '2da25004-f99c-4202-a6c3-6d94c170bebb';
const PERSON_UNLINKED = 'f6cdd99e-6860-44d6-ba35-be89f3db9142';
const CATALOG_ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', basePriceExact: '450000.000000',
};

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-r04');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `R04V${STAMP.slice(-6)}`;

const sql = (query) => execFileSync('docker',
  ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
  { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;

const rest = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return { status: response.status, data: text ? JSON.parse(text) : {} }; } catch { return { status: response.status, data: { raw: text.slice(0, 400) } }; }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before),
    connections: digest('_accountingConnection', before),
    ownerDefaultConn: sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingConnection')} t WHERE t.id = ${lit(OWNER_DEFAULT_CONN)}`),
    partyLinks: digest('_accountingPartyLink', before),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t ${before}`),
    priceLists: digest('_priceList'),
  };
};

const results = {};
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 500));
  }
};

const draftPayload = ({ name, personId, quotationId = null, expectedVersion = null, extraHeader = {} }) => {
  const unitPrice = CATALOG_ITEM.basePriceExact;
  return {
    action: 'save-draft', quotationId, expectedVersion,
    header: {
      name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', taxPolicy: 'IR_VAT_9',
      taxRateBasisPoints: '600', dutyRateBasisPoints: '300', paymentTerms: null, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', grossExact: unitPrice, lineDiscountExact: '0.000000',
      documentDiscountExact: '0.000000', netExact: unitPrice, taxExact: '40500.000000', dutyExact: '13500.000000',
      roundingExact: '0.000000', totalExact: '490500.000000', expiresAt: null, paymentDueDate: null, deliveryTerms: null,
      documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null, ...extraHeader,
    },
    lines: [{
      name: CATALOG_ITEM.name, kind: CATALOG_ITEM.kind, description: null, unit: CATALOG_ITEM.unit, unitRecordId: CATALOG_ITEM.unitRecordId,
      quantityExact: '1.000000', unitPriceExact: unitPrice, grossExact: unitPrice, discountExact: '0.000000', discountKind: 'NONE',
      discountInputExact: '0.000000', documentDiscountExact: '0.000000', taxExact: '40500.000000', totalExact: '490500.000000',
      itemId: CATALOG_ITEM.id, sortOrder: 0, taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300',
      priceSourceKind: 'BASE', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null,
    }],
  };
};

const writeImportWorkbook = () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['نام مسئول فروش', 'کد حسابداری'],
    ['مسئول آزمایشی الف', 9101],
    ['مسئول آزمایشی ب', '۹۱۰۲'],
    ['تکراری در فایل', 9101],
    ['کد نامعتبر', 'abc'],
    ['', 9103],
  ]), 'Sheet1');
  const file = path.join(os.tmpdir(), `${TAG}-sales-representatives.xlsx`);
  fs.writeFileSync(file, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  return file;
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const issuerBefore = JSON.stringify((await rest(adminToken, { action: 'quotation-issuer-profile-get' })).data);
  const fixtures = { connectionIds: [], quotationIds: [], partyLinkIds: [] };
  let browser = null;
  let connR04 = null;
  let draftId = null;

  const insertLink = (connectionId, personId, externalPartyId, sourceProfile) => {
    const id = sql(`INSERT INTO ${table('_accountingPartyLink')}
      (id, name, "connectionId", "internalPartyId", "partyType", "externalPartyId", "remoteVersion", "syncStatus", "sourceProfile", "createdByName", "updatedByName", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${lit(TAG + ' link')}, ${lit(connectionId)}::uuid, ${lit(personId)}, 'PERSON', ${lit(externalPartyId)}, ${lit('mock-party-' + externalPartyId)}, 'LINKED',
      ${sourceProfile === null ? 'NULL' : lit(JSON.stringify(sourceProfile))}, 'R04 Harness', 'R04 Harness', now(), now()) RETURNING id;`);
    fixtures.partyLinkIds.push(id);
    return id;
  };

  try {
    await runCheck('R04-01-sales-representative-directory-persisted', async () => {
      const name = `${TAG} Mock-Reps`;
      const save = await rest(adminToken, {
        action: 'accounting-connection-save', name, adapterId: 'mock',
        settings: { baseUrl: 'http://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: false,
          specialCodes: { discount: false, duty: false, tax: false },
          financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } },
      });
      assert.equal(save.data.success, true, JSON.stringify(save.data).slice(0, 400));
      connR04 = (save.data.connections || []).find((row) => row.name === name)?.recordId;
      assert.ok(isUuid(connR04));
      fixtures.connectionIds.push(connR04);

      const initial = await rest(adminToken, { action: 'accounting-connection-sales-representatives-get', connectionId: connR04 });
      assert.equal(initial.data.success, true, JSON.stringify(initial.data).slice(0, 400));
      const repA = { id: '9a0a0a0a-0000-4000-8000-000000009101', name: 'مسئول آزمایشی الف', code: '9101', isActive: true };
      const repB = { id: '9a0a0a0a-0000-4000-8000-000000009102', name: 'مسئول آزمایشی ب', code: '9102', isActive: true };
      const limited = await rest(limitedToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: initial.data.revision, entries: [repA] });
      assert.equal(limited.data.success, false, 'limited role must not edit the directory');
      const duplicate = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: initial.data.revision,
        entries: [repA, { ...repB, code: '۹۱۰۱' }] });
      assert.equal(duplicate.data.code, 'SALES_REP_CODE_DUPLICATE');
      const saved = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: initial.data.revision, entries: [repA, repB] });
      assert.equal(saved.data.success, true, JSON.stringify(saved.data).slice(0, 400));
      const stale = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: initial.data.revision, entries: [repA, repB] });
      assert.equal(stale.data.code, 'SALES_REP_DIRECTORY_CHANGED');
      const removal = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: saved.data.revision, entries: [repA] });
      assert.equal(removal.data.code, 'SALES_REP_REMOVAL_FORBIDDEN');
      const deactivated = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR04, expectedRevision: saved.data.revision,
        entries: [repA, { ...repB, isActive: false }] });
      assert.equal(deactivated.data.success, true, JSON.stringify(deactivated.data).slice(0, 400));
      const stored = JSON.parse(sql(`SELECT "financialSettings"::jsonb -> 'salesRepresentatives' FROM ${table('_accountingConnection')} WHERE id = ${lit(connR04)}`));
      assert.equal(stored.connectionId, connR04);
      assert.deepEqual(stored.entries.map((entry) => `${entry.code}:${entry.isActive}`), ['9101:true', '9102:false']);
      return { storedEntries: stored.entries, refusals: { limited: limited.data.code, duplicate: duplicate.data.code, stale: stale.data.code, removal: removal.data.code } };
    });

    await runCheck('R04-02-quotation-sales-representative-resolved-by-server-only', async () => {
      insertLink(connR04, PERSON_LINKED, '105', { sourceObservation: { version: '1', priceListId: '7' } });
      insertLink(connR04, PERSON_LINKED_NO_GROUP, '106', null);
      const created = await rest(adminToken, draftPayload({ name: `${TAG} draft`, personId: PERSON_LINKED }));
      assert.equal(created.data.success, true, JSON.stringify(created.data).slice(0, 400));
      draftId = created.data.quotationId;
      fixtures.quotationIds.push(draftId);
      const version = Number(sql(`SELECT version FROM ${table('_quotation')} WHERE id = ${lit(draftId)}`));
      // The fixture directory is not the workspace default, so its id must not resolve.
      const foreign = await rest(adminToken, draftPayload({ name: `${TAG} draft`, personId: PERSON_LINKED, quotationId: draftId, expectedVersion: version,
        extraHeader: { salesRepresentativeId: '9a0a0a0a-0000-4000-8000-000000009101' } }));
      assert.equal(foreign.data.success, false);
      assert.equal(foreign.data.code, 'SALES_REP_NOT_FOUND', JSON.stringify(foreign.data).slice(0, 300));
      const row = sql(`SELECT coalesce("salesRepresentativeId",'') || '|' || coalesce("salesRepresentativeCode",'') FROM ${table('_quotation')} WHERE id = ${lit(draftId)}`);
      assert.equal(row, '|', 'a refused representative must not be stored');
      const page = await rest(adminToken, { action: 'quotation-sales-representative-page', search: '', offset: 0, limit: 20 });
      assert.equal(page.data.success, true, JSON.stringify(page.data).slice(0, 300));
      assert.ok(!(page.data.items || []).some((item) => item.id === '9a0a0a0a-0000-4000-8000-000000009101'), 'picker must list the default directory only');
      return { foreignRefusal: foreign.data.code, defaultDirectoryItems: (page.data.items || []).length, storedAfterRefusal: row };
    });

    await runCheck('R04-03-price-group-mapping-once-per-group', async () => {
      const draftBefore = sql(`SELECT version || '|' || coalesce("selectedPriceListId"::text,'') FROM ${table('_quotation')} WHERE id = ${lit(draftId)}`);
      const groups = await rest(adminToken, { action: 'accounting-connection-price-group-mappings-get', connectionId: connR04 });
      assert.equal(groups.data.success, true, JSON.stringify(groups.data).slice(0, 400));
      const group = (groups.data.groups || []).find((row) => row.groupId === '7');
      assert.ok(group && group.customerCount === 1 && group.priceListId === null, JSON.stringify(groups.data.groups));
      const limited = await rest(limitedToken, { action: 'accounting-connection-price-group-mappings-save', connectionId: connR04, groupId: '7', priceListId: PRICE_LIST_ID });
      assert.equal(limited.data.success, false);
      const mapped = await rest(adminToken, { action: 'accounting-connection-price-group-mappings-save', connectionId: connR04, groupId: '7', priceListId: PRICE_LIST_ID });
      assert.equal(mapped.data.success, true, JSON.stringify(mapped.data).slice(0, 400));
      const storedMapping = sql(`SELECT "priceGroupMappings"::jsonb ->> '7' FROM ${table('_accountingConnection')} WHERE id = ${lit(connR04)}`);
      assert.equal(storedMapping, PRICE_LIST_ID);
      const suggestion = await rest(adminToken, { action: 'accounting-connection-customer-price-list', connectionId: connR04, partyType: 'PERSON', internalPartyId: PERSON_LINKED });
      assert.equal(suggestion.data.priceListId, PRICE_LIST_ID);
      const noGroup = await rest(adminToken, { action: 'accounting-connection-customer-price-list', connectionId: connR04, partyType: 'PERSON', internalPartyId: PERSON_LINKED_NO_GROUP });
      assert.equal(noGroup.data.success, true, 'a customer without a price group must not be an error');
      assert.equal(sql(`SELECT version || '|' || coalesce("selectedPriceListId"::text,'') FROM ${table('_quotation')} WHERE id = ${lit(draftId)}`), draftBefore, 'suggestion must not change a draft');
      const cleared = await rest(adminToken, { action: 'accounting-connection-price-group-mappings-save', connectionId: connR04, groupId: '7', priceListId: '' });
      assert.equal(cleared.data.success, true);
      assert.equal(sql(`SELECT coalesce("priceGroupMappings"::jsonb ->> '7', '')FROM ${table('_accountingConnection')} WHERE id = ${lit(connR04)}`), '');
      return { group, storedMapping, suggestion: suggestion.data.priceListName, noGroup: noGroup.data.priceListId ?? null, limited: limited.data.code };
    });

    await runCheck('R04-04-finance-picker-linked-only', async () => {
      const page = await rest(adminToken, { action: 'accounting-connection-linked-customers-page', connectionId: connR04, search: '', offset: 0, limit: 50 });
      assert.equal(page.data.success, true, JSON.stringify(page.data).slice(0, 400));
      const ids = (page.data.items || []).map((item) => item.id).sort();
      assert.deepEqual(ids, [PERSON_LINKED, PERSON_LINKED_NO_GROUP].sort());
      assert.ok(!ids.includes(PERSON_UNLINKED));
      const limited = await rest(limitedToken, { action: 'accounting-connection-linked-customers-page', connectionId: connR04 });
      assert.equal(limited.data.success, false);
      // The owner connection's UAT links carry non-numeric ids the finance read refuses.
      const ownerPage = await rest(adminToken, { action: 'accounting-connection-linked-customers-page', connectionId: OWNER_DEFAULT_CONN, search: '', offset: 0, limit: 50 });
      assert.equal(ownerPage.data.success, true, JSON.stringify(ownerPage.data).slice(0, 300));
      assert.equal((ownerPage.data.items || []).length, 0, 'customers with non-numeric accounting ids must not be offered');
      return { items: page.data.items, limited: limited.data.code, ownerConnectionEligible: ownerPage.data.items.length };
    });

    await runCheck('R04-05-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      const workbook = writeImportWorkbook();
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      const shot = (name) => page.screenshot({ path: path.join(OUT_DIR, `r04-${name}-${STAMP}.png`) });
      const detail = {};

      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();

      // 4. Sales representative directory: grid, manual validation, Excel preview (no save on the owner connection).
      await rail('مسئولان فروش').waitFor({ state: 'visible' });
      await rail('مسئولان فروش').click();
      const repGrid = page.getByLabel('مسئولان فروش', { exact: true }).first();
      await repGrid.waitFor({ state: 'visible' });
      for (const header of ['نام مسئول فروش', 'کد حسابداری', 'وضعیت', 'عملیات']) {
        assert.ok(await repGrid.getByText(header, { exact: true }).first().isVisible(), 'missing column ' + header);
      }
      await page.getByRole('button', { name: 'افزودن مسئول فروش' }).click();
      const editor = page.locator('[data-testid="sales-representative-editor"]');
      await editor.waitFor({ state: 'visible' });
      await editor.locator('input').nth(0).fill('مسئول بدون کد');
      await editor.locator('input').nth(1).fill('abc');
      await editor.getByRole('button', { name: 'ذخیره' }).click();
      await editor.getByText('کد حسابداری باید عدد صحیح مثبت باشد.').waitFor({ state: 'visible' });
      await editor.getByRole('button', { name: 'انصراف' }).click();
      await page.getByRole('button', { name: 'ورود از Excel' }).click();
      const importDialog = page.locator('[data-testid="sales-representative-import"]');
      await importDialog.waitFor({ state: 'visible' });
      await importDialog.locator('input[type="file"]').setInputFiles(workbook);
      const summary = importDialog.locator('[data-testid="sales-representative-import-summary"]');
      await summary.waitFor({ state: 'visible' });
      detail.importSummary = await summary.innerText();
      const importText = await importDialog.innerText();
      for (const status of ['جدید', 'کد تکراری در فایل', 'کد نامعتبر', 'نام خالی']) {
        assert.ok(importText.includes(status), 'import preview missing status ' + status);
      }
      await shot('sales-representative-import');
      await importDialog.getByRole('button', { name: 'انصراف' }).click();

      // 2. Price-group mapping lives inside the existing price-mapping dialog.
      await rail('کالاها').click();
      await page.getByRole('button', { name: /تنظیمات تطبیق قیمت‌ها/ }).click();
      const groupSection = page.locator('[data-testid="accounting-price-group-mapping"]');
      await groupSection.waitFor({ state: 'visible' });
      detail.groupSection = (await groupSection.innerText()).slice(0, 200);
      await shot('price-group-mapping');
      await page.locator('[data-testid="accounting-price-mapping-dialog"]').getByRole('button', { name: /انصراف|بستن/ }).first().click();

      // 1. Customer transfer tabs and fixed action positions.
      await rail('مشتریان').click();
      const tabs = page.getByRole('tablist', { name: 'جهت انتقال مشتری' });
      await tabs.waitFor({ state: 'visible' });
      assert.equal(await tabs.getByRole('tab').count(), 2);
      const financeButton = () => page.getByRole('button', { name: 'گزارش مالی مشتری' }).first();
      await page.getByLabel('مشتریان نرم‌افزار حسابداری').first().waitFor({ state: 'visible' });
      const incomingBox = await financeButton().boundingBox();
      await shot('customer-transfer-incoming');
      await tabs.getByRole('tab', { name: /ارسال به حسابداری/ }).click();
      await page.getByLabel('مشتریان CRM').first().waitFor({ state: 'visible' });
      const outgoingBox = await financeButton().boundingBox();
      assert.ok(Math.abs(incomingBox.x - outgoingBox.x) < 2 && Math.abs(incomingBox.y - outgoingBox.y) < 2,
        `action buttons moved between tabs: ${JSON.stringify([incomingBox, outgoingBox])}`);
      assert.equal(await page.getByRole('button', { name: 'تنظیمات تجاری مشتری' }).count(), 0, 'per-customer commercial panel must be gone');
      await shot('customer-transfer-outgoing');

      // 3. Finance report: linked-only picker (none eligible on the owner connection), Jalali calendar overlay.
      await financeButton().click();
      const financeCombobox = page.getByRole('combobox', { name: 'مشتری متصل به حسابداری' });
      await financeCombobox.click();
      const financePopup = page.locator('.shared-combobox-popup').first();
      await financePopup.getByText('موردی یافت نشد.').waitFor({ state: 'visible' });
      detail.financePickerOptions = await financePopup.locator('[role="option"]').count();
      assert.equal(detail.financePickerOptions, 0, 'ineligible customers must not be offered');
      await shot('finance-picker');
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('button', { name: 'دریافت گزارش' }).count(), 0, 'balance must load without a manual request');
      assert.equal(await page.getByText('حداکثر ۱۰۰)').count(), 0, 'old 100-document wording must be gone');

      // 5 + 6. Quotation form: overlays do not resize the form; issuer is editable per draft.
      await page.goto(`${BASE}/object/quotation/${draftId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const form = page.locator('.qd-form').first();
      await form.waitFor({ state: 'visible' });
      const issuerInput = page.getByLabel('نام قانونی صادرکننده').first();
      await issuerInput.waitFor({ state: 'visible' });
      await page.waitForTimeout(1500);
      const height = async () => (await form.boundingBox()).height;
      const baseHeight = await height();
      const customerCombobox = form.getByRole('combobox', { name: /^مشتری / }).first();
      await customerCombobox.click();
      await page.locator('.shared-combobox-popup').first().waitFor({ state: 'visible' });
      detail.customerPopupPosition = await page.locator('.shared-combobox-popup').first().evaluate((node) => getComputedStyle(node).position);
      assert.equal(await height(), baseHeight, 'customer combobox resized the form');
      await page.keyboard.press('Escape');
      const repCombobox = form.getByRole('combobox', { name: 'مسئول فروش' }).first();
      await repCombobox.click();
      await page.locator('.shared-combobox-popup').first().waitFor({ state: 'visible' });
      assert.equal(await height(), baseHeight, 'representative combobox resized the form');
      await shot('quotation-representative-picker');
      await page.keyboard.press('Escape');
      const dateButton = form.locator('.qd-native-date button').first();
      await dateButton.click();
      await page.locator('[data-testid="quotation-date-overlay"]').waitFor({ state: 'visible' });
      assert.equal(await height(), baseHeight, 'calendar resized the form');
      await shot('quotation-calendar-overlay');
      await page.keyboard.press('Escape');

      const draftIssuer = `${TAG} صادرکننده پیش‌نویس`;
      await issuerInput.fill(draftIssuer);
      await page.getByRole('button', { name: /ذخیره تغییرات|ذخیره پیش‌نویس/ }).first().click();
      let storedIssuer = '';
      for (let attempt = 0; attempt < 30 && storedIssuer !== draftIssuer; attempt += 1) {
        await page.waitForTimeout(1000);
        storedIssuer = sql(`SELECT coalesce("issuerLegalName",'') FROM ${table('_quotation')} WHERE id = ${lit(draftId)}`);
      }
      assert.equal(storedIssuer, draftIssuer, 'draft-specific issuer was not persisted');
      await shot('quotation-issuer-saved');
      detail.storedIssuer = storedIssuer;
      await context.close();
      return detail;
    });

    await runCheck('R04-06-workspace-issuer-defaults-unchanged', async () => {
      const issuerAfter = JSON.stringify((await rest(adminToken, { action: 'quotation-issuer-profile-get' })).data);
      assert.equal(issuerAfter, issuerBefore, 'workspace issuer defaults must not change');
      return { unchanged: true };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const quotations = fixtures.quotationIds.filter(isUuid).map(lit).join(',');
    if (quotations) {
      sql(`DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotations});`);
      sql(`DELETE FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotations});`);
      sql(`DELETE FROM ${table('_quotation')} WHERE id IN (${quotations});`);
    }
    const connections = fixtures.connectionIds.filter(isUuid).map(lit).join(',');
    if (connections) {
      sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" IN (${connections});`);
      sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" IN (${connections});`);
      sql(`DELETE FROM ${table('_accountingConnection')} WHERE id IN (${connections});`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['R04-07-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { beforeDigests, afterDigests } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS R04-07-owner-preservation' : 'FAIL R04-07-owner-preservation');
  }

  const report = JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2);
  fs.writeFileSync(path.join(OUT_DIR, 'r04-retest-latest.json'), report);
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('R04_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('R04_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('R04_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

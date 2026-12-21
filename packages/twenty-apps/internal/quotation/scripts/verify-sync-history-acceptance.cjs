#!/usr/bin/env node
// Accounting sync history register acceptance: menu and page names, readable rows without
// technical identifiers, success and failure details, server-side search/filter/paging,
// refused direct ledger writes, preserved history, and the accounting pages still open.
// Fixture-only: one Mock connection and its fixture ledger rows, removed afterwards.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = 'http://localhost:3001';
const API = 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const HISTORY_PAGE = `${BASE}/page/7072f588-bb79-43a3-a65b-e919e034201e`;
const LIVE_ITEM_ID = 'fd0ab3ef-d41c-5ab5-8627-313b0e406c91';
const LIVE_ITEM_NAME = 'خدمات پشتیبانی ماهانه';
const ADMIN_AUTH = process.env.T18_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
// Test-user passwords come from the local environment only, never from the repository.
const PILOT_A_PASSWORD = process.env.CRM129_PILOT_A_PASSWORD;
const PILOT_B_PASSWORD = process.env.CRM129_PILOT_B_PASSWORD;
if (!PILOT_A_PASSWORD || !PILOT_B_PASSWORD) {
  console.error('Set CRM129_PILOT_A_PASSWORD and CRM129_PILOT_B_PASSWORD to run this check.');
  process.exit(2);
}
const NEW_LABEL = 'سوابق تبادل اطلاعات حسابداری';
const OLD_LABEL = 'عملیات همگام‌سازی حسابداری';
const REMOVED_LABELS = ['اتصال‌های حسابداری', 'نگاشت کالاها', 'نگاشت اشخاص'];
const KEPT_LABELS = ['تنظیمات حسابداری', 'پیش‌نیازهای حسابداری', NEW_LABEL];
const FIXTURE_ROWS = 32;
const MONEY_UNIT_MESSAGE = 'واحد پول نرم‌افزار حسابداری (ریال یا تومان) تأیید نشده است؛ انتقال مبلغ تا تأیید آن ممنوع است.';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-sync-history');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `SH${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8' }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const table = (name) => `"${SCHEMA}"."${name}"`;
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const plain = (text) => String(text ?? '').replace(/[\u200b-\u200f\u2066-\u2069]/g, '');
const has = (text, value) => text.includes(plain(value));
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const RAW_ENUM_IN_TEXT = /CATALOG_ITEM_|QUOTATION_REVISION_PUSH|PARTY_(CREATE|UPDATE)|SUCCEEDED|FAILED_(FINAL|RETRYABLE)|IN_FLIGHT|MANUAL_EXPORT_REQUIRED/;

const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const history = async (token, filters = {}) => (await call(token, { action: 'accounting-sync-history-page', ...filters })).body;
const graphql = async (token, query, variables = {}) => (await fetch(`${API}/graphql`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) })).json();

const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

const results = {};
const check = async (id, fn) => {
  try { results[id] = { status: 'PASS', detail: await fn() }; console.log('PASS', id); }
  catch (error) { results[id] = { status: 'FAIL', error: String(error?.message || error).slice(0, 800) }; console.error('FAIL', id, results[id].error); }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const realRowsBefore = sql(`SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table('_accountingSyncOperation')} t`);
  const admin = await mint('pilot.a@local.test', PILOT_A_PASSWORD);
  const limited = await mint('pilot.b@local.test', PILOT_B_PASSWORD);
  let connectionId = null;
  let browser = null;
  let context = null;
  let page = null;
  try {
    await check('AT-01-AT-10-menu-names', async () => {
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      context = await browser.newContext({ storageState: ADMIN_AUTH, viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
      page = await context.newPage();
      page.setDefaultTimeout(30000);
      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.locator('.acct-rail button').first().waitFor({ state: 'visible', timeout: 90000 });
      await page.waitForTimeout(2000);
      const folderLabels = page.getByText('حسابداری', { exact: true });
      for (let index = 0; index < await folderLabels.count(); index += 1) {
        const box = await folderLabels.nth(index).boundingBox();
        // The workspace sidebar sits on the right in RTL; the breadcrumb label is elsewhere.
        if (box && box.x > 1440 - 300) { await folderLabels.nth(index).click(); break; }
      }
      await page.getByText(NEW_LABEL).first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1000);
      const sidebar = plain(await page.locator('body').innerText());
      await page.screenshot({ path: path.join(OUT_DIR, 'sync-history-menu.png'), clip: { x: 1440 - 300, y: 0, width: 300, height: 900 } });
      for (const label of REMOVED_LABELS) assert.ok(!sidebar.includes(plain(label)), `${label} still shown`);
      for (const label of KEPT_LABELS) assert.ok(sidebar.includes(plain(label)), `${label} missing`);
      assert.ok(!sidebar.includes(plain(OLD_LABEL)), 'old menu label still shown');
      const entries = page.getByText(NEW_LABEL, { exact: true });
      for (let index = 0; index < await entries.count(); index += 1) {
        const box = await entries.nth(index).boundingBox();
        if (box && box.x > 1440 - 300) { await entries.nth(index).click(); break; }
      }
      await page.getByText('مشاهده جزئیات').first().waitFor({ state: 'visible', timeout: 90000 });
      assert.ok(page.url().startsWith(HISTORY_PAGE), 'menu opened ' + page.url());
      const heading = plain(await page.locator('h2').filter({ hasText: NEW_LABEL }).first().innerText());
      await page.waitForTimeout(1500);
      // Real owner history, before any fixture row exists.
      await page.screenshot({ path: path.join(OUT_DIR, 'sync-history-main-table.png') });
      return { menuEntry: NEW_LABEL, pageHeading: heading, oldLabelAbsent: true, removedAbsent: REMOVED_LABELS, url: page.url() };
    });

    const created = await call(admin, { action: 'accounting-connection-save', name: `${TAG} Mock`, adapterId: 'mock', settings: MOCK_SETTINGS });
    connectionId = (created.body.connections || []).find((row) => row.name === `${TAG} Mock`)?.recordId;
    assert.ok(isUuid(connectionId), 'fixture connection: ' + JSON.stringify(created.body).slice(0, 300));
    // Row 1 is the newest success on a live item, row 2 a final failure on a record that no
    // longer exists, the rest fill a second page. createdAt spacing fixes the sort order.
    sql(`INSERT INTO ${table('_accountingSyncOperation')} (name, kind, state, attempts, "externalDocumentId", "errorCode", "correlationId",
        "internalEntityId", "internalRevision", "payloadFingerprint", "connectionId", "createdAt", "updatedAt")
      SELECT 'FIXTURE ' || ${lit(TAG)} || ' ' || n,
        (CASE WHEN n = 2 THEN 'CATALOG_ITEM_UPDATE' ELSE 'CATALOG_ITEM_CREATE' END)::${table('_accountingSyncOperation_kind_enum')},
        (CASE WHEN n = 2 THEN 'FAILED_FINAL' ELSE 'SUCCEEDED' END)::${table('_accountingSyncOperation_state_enum')},
        CASE WHEN n = 2 THEN 3 ELSE 1 END, ${lit(TAG)} || lpad(n::text, 2, '0'),
        CASE WHEN n = 2 THEN 'MONEY_UNIT_UNCONFIRMED' END, 'corr-' || ${lit(TAG)} || '-' || n,
        CASE WHEN n = 1 THEN ${lit(LIVE_ITEM_ID)} ELSE gen_random_uuid()::text END, CASE WHEN n = 2 THEN 4 END, 'fp-' || n,
        ${lit(connectionId)}::uuid, ${lit(runStartedAt)}::timestamptz - make_interval(secs => n), ${lit(runStartedAt)}::timestamptz - make_interval(secs => n)
      FROM generate_series(1, ${FIXTURE_ROWS}) n`);

    await check('AT-05-search-and-filters-on-full-set', async () => {
      const all = await history(admin, { pageSize: 25 });
      const dbTotal = Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "deletedAt" IS NULL`));
      assert.equal(all.total, dbTotal, 'unfiltered total equals the ledger');
      const byConnection = await history(admin, { connectionId });
      assert.equal(byConnection.total, FIXTURE_ROWS);
      const failed = await history(admin, { connectionId, states: ['FAILED_FINAL'] });
      assert.equal(failed.total, 1);
      const updates = await history(admin, { connectionId, kinds: ['CATALOG_ITEM_UPDATE'] });
      assert.equal(updates.total, 1);
      const byCode = await history(admin, { search: `${TAG}02` });
      assert.equal(byCode.total, 1);
      assert.equal(byCode.operations[0].referenceCode, `${TAG}02`);
      const byName = await history(admin, { connectionId, search: LIVE_ITEM_NAME });
      assert.equal(byName.total, 1, 'search by the resolved item name');
      assert.equal(byName.operations[0].subject.name, LIVE_ITEM_NAME);
      const future = await history(admin, { connectionId, createdFrom: new Date(Date.now() + 86_400_000).toISOString() });
      assert.equal(future.total, 0);
      const lastWeek = await history(admin, { connectionId, createdFrom: new Date(Date.now() - 7 * 86_400_000).toISOString() });
      assert.equal(lastWeek.total, FIXTURE_ROWS);
      const invalid = await history(admin, { kinds: ['ITEM_DELETE'] });
      assert.equal(invalid.code, 'INVALID_INPUT');
      return { unfiltered: all.total, ledger: dbTotal, connection: byConnection.total, failed: failed.total, kind: updates.total,
        referenceCode: byCode.total, resolvedName: byName.total, futureRange: future.total, lastWeek: lastWeek.total, unknownKind: invalid.code };
    });

    await check('AT-06-pagination-and-sort', async () => {
      const first = await history(admin, { connectionId, page: 1, pageSize: 25 });
      const second = await history(admin, { connectionId, page: 2, pageSize: 25 });
      assert.equal(first.operations.length, 25);
      assert.equal(second.operations.length, FIXTURE_ROWS - 25);
      const ids = [...first.operations, ...second.operations].map((row) => row.id);
      assert.equal(new Set(ids).size, FIXTURE_ROWS, 'no row repeats across pages');
      const stamps = [...first.operations, ...second.operations].map((row) => Date.parse(row.createdAt));
      assert.ok(stamps.every((stamp, index) => index === 0 || stamps[index - 1] >= stamp), 'newest first');
      assert.equal(first.operations[0].referenceCode, `${TAG}01`);
      const fifty = await history(admin, { connectionId, page: 1, pageSize: 50 });
      assert.equal(fifty.operations.length, FIXTURE_ROWS);
      return { page1: first.operations.length, page2: second.operations.length, distinct: new Set(ids).size, newestFirst: true };
    });

    await check('AT-07-direct-edit-and-delete-impossible', async () => {
      const target = sql(`SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)} AND "externalDocumentId" = ${lit(TAG + '02')}`);
      const before = sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingSyncOperation')} t WHERE id = ${lit(target)}`);
      const outcome = (body) => String(body.errors?.[0]?.message ?? 'ALLOWED').match(/[A-Z_]+_FORBIDDEN/)?.[0] ?? String(body.errors?.[0]?.message ?? 'ALLOWED').slice(0, 80);
      const update = await graphql(admin, 'mutation($id: UUID!) { updateAccountingSyncOperation(id: $id, data: { state: SUCCEEDED }) { id } }', { id: target });
      const remove = await graphql(admin, 'mutation($id: UUID!) { deleteAccountingSyncOperation(id: $id) { id } }', { id: target });
      const destroy = await graphql(admin, 'mutation($id: UUID!) { destroyAccountingSyncOperation(id: $id) { id } }', { id: target });
      const create = await graphql(admin, 'mutation { createAccountingSyncOperation(data: { name: "forged" }) { id } }');
      const outcomes = { update: outcome(update), delete: outcome(remove), destroy: outcome(destroy), create: outcome(create) };
      for (const [operation, code] of Object.entries(outcomes)) assert.match(code, /^ACCOUNTING_SYNC_OPERATION_(WRITE|REMOVAL)_FORBIDDEN$/, operation);
      assert.equal(sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingSyncOperation')} t WHERE id = ${lit(target)}`), before);
      const register = await call(admin, { action: 'accounting-sync-history-page', state: 'SUCCEEDED', operationId: target });
      assert.equal(register.body.success, true, 'the register action ignores write-shaped input');
      assert.equal(sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingSyncOperation')} t WHERE id = ${lit(target)}`), before);
      const limitedRead = await call(limited, { action: 'accounting-sync-history-page', connectionId });
      assert.ok(limitedRead.status < 500, 'limited role read does not crash');
      return { ...outcomes, rowUnchanged: true, limitedRole: limitedRead.body.success === true ? `read ${limitedRead.body.total}` : limitedRead.body.code };
    });

    const mainText = async () => {
      const raw = await page.locator('.sync-history-table-scroll').first().innerText();
      return plain(raw);
    };

    await check('AT-02-AT-03-readable-rows-without-technical-data', async () => {
      assert.ok(page !== null, 'browser did not open');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByText(`${TAG}01`).first().waitFor({ state: 'visible', timeout: 90000 });
      await page.waitForTimeout(1000);
      const text = await mainText();
      for (const header of ['نام', 'نوع عملیات', 'اتصال حسابداری', 'نتیجه', 'زمان عملیات', 'تعداد تلاش', 'کد مرجع حسابداری', 'عملیات']) {
        assert.ok(has(text, header), `header ${header}`);
      }
      assert.ok(!UUID_IN_TEXT.test(text), 'a UUID is visible in the main table');
      assert.ok(!RAW_ENUM_IN_TEXT.test(text), 'a raw enum is visible in the main table');
      assert.ok(!/corr-|fp-|FIXTURE /.test(text), 'correlation, fingerprint or technical title visible');
      assert.ok(/[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/.test(text), 'Jalali date with Persian digits');
      assert.ok(has(text, 'ارسال کالای جدید به حسابداری') && has(text, 'به‌روزرسانی کالا در حسابداری'), 'Persian kind labels');
      assert.ok(has(text, LIVE_ITEM_NAME), 'resolved item name of the newest row');
      assert.ok(has(text, 'کالای حذف‌شده (کد حسابداری'), 'honest name for a record that no longer exists');
      const forbidden = await page.locator('button').filter({ hasText: /^(حذف|ویرایش|ایجاد|افزودن|تلاش مجدد|ارسال مجدد)/ }).count();
      assert.equal(forbidden, 0, 'a write control is offered');
      return { headers: 8, uuidVisible: false, rawEnumVisible: false, jalaliPersianDigits: true, resolvedName: LIVE_ITEM_NAME, writeControls: forbidden };
    });

    const openDetailsFor = async (code) => {
      const search = page.getByPlaceholder('نام کالا، مشتری، شماره سند یا کد مرجع');
      await search.fill(code);
      await page.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
      await page.waitForFunction((value) => {
        const scroller = document.querySelector('.sync-history-table-scroll');
        return scroller !== null && scroller.getAttribute('aria-busy') === 'false' && scroller.textContent.includes(value)
          && document.querySelectorAll('.sync-history-table-scroll button').length === 1;
      }, code, { timeout: 30000 });
      await page.locator('.sync-history-table-scroll button').filter({ hasText: 'مشاهده جزئیات' }).first().click();
      const dialog = page.locator('[data-testid="accounting-sync-history-details"]');
      await dialog.waitFor({ state: 'visible' });
      return dialog;
    };

    await check('AT-04-success-and-failure-details', async () => {
      const tableBox = await page.locator('.sync-history-table-scroll').boundingBox();
      let dialog = await openDetailsFor(`${TAG}01`);
      const tableBoxWithDialog = await page.locator('.sync-history-table-scroll').boundingBox();
      assert.deepEqual([tableBoxWithDialog.width, tableBoxWithDialog.x], [tableBox.width, tableBox.x], 'the table moved when details opened');
      let text = plain(await dialog.innerText());
      assert.ok(has(text, LIVE_ITEM_NAME) && has(text, 'این عملیات در نرم‌افزار حسابداری با موفقیت انجام شد.'), 'success detail');
      assert.ok(!text.includes(`corr-${TAG}-1`), 'technical section is folded by default');
      await dialog.getByText('اطلاعات فنی', { exact: true }).click();
      await page.waitForTimeout(400);
      text = plain(await dialog.innerText());
      assert.ok(text.includes(`corr-${TAG}-1`) && text.includes(LIVE_ITEM_ID), 'technical section shows identifiers');
      assert.ok(!/password|token|secret|credential|payloadSnapshot/i.test(text), 'secret-shaped text in details');
      await page.screenshot({ path: path.join(OUT_DIR, 'sync-history-success-details.png') });
      await dialog.getByRole('button', { name: 'بستن' }).last().click();
      await dialog.waitFor({ state: 'hidden' });

      dialog = await openDetailsFor(`${TAG}02`);
      text = plain(await dialog.innerText());
      assert.ok(has(text, 'کالای حذف‌شده') && has(text, 'خطای قطعی') && has(text, MONEY_UNIT_MESSAGE), 'failure detail');
      assert.ok(text.includes('۳'), 'attempts in Persian digits');
      await dialog.getByText('اطلاعات فنی', { exact: true }).click();
      await page.waitForTimeout(400);
      text = plain(await dialog.innerText());
      assert.ok(text.includes('MONEY_UNIT_UNCONFIRMED') && text.includes(`corr-${TAG}-2`), 'technical error code in the folded section');
      assert.ok(!/password|token|secret|credential|payloadSnapshot/i.test(text), 'secret-shaped text in details');
      await page.screenshot({ path: path.join(OUT_DIR, 'sync-history-failure-details.png') });
      await dialog.getByRole('button', { name: 'بستن' }).last().click();
      return { success: 'readable + folded technical', failure: 'Persian cause + technical code folded', tableStable: true };
    });

    await check('AT-09-settings-and-prerequisites-open', async () => {
      const opened = {};
      await page.getByText('تنظیمات حسابداری', { exact: true }).last().click();
      await page.locator('.acct-rail button').first().waitFor({ state: 'visible', timeout: 90000 });
      opened.settings = page.url().startsWith(ACCOUNTING_PAGE);
      assert.ok(opened.settings, 'settings did not open: ' + page.url());
      await page.getByText('پیش‌نیازهای حسابداری', { exact: true }).last().click();
      await page.waitForURL((url) => url.href.includes('/page/') && !url.href.startsWith(ACCOUNTING_PAGE) && !url.href.startsWith(HISTORY_PAGE), { timeout: 60000 });
      await page.waitForTimeout(4000);
      const text = plain(await page.locator('body').innerText());
      opened.prerequisites = text.includes(plain('پیش‌نیاز'));
      assert.ok(opened.prerequisites, 'prerequisites page did not render');
      opened.prerequisitesUrl = page.url();
      return opened;
    });
    if (context) await context.close();
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (isUuid(connectionId)) {
      sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)};
        DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)}; DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connectionId)};
        DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${lit(connectionId)};
        DELETE FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)};`);
      const timelineTargets = sql(`SELECT string_agg(format('%I = %L', column_name, ${lit(connectionId)}), ' OR ') FROM information_schema.columns
        WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`);
      results.cleanup = { timeline: sql(`WITH gone AS (DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
        AND ("linkedRecordId" = ${lit(connectionId)} OR ${timelineTargets}) RETURNING 1) SELECT count(*) FROM gone`),
        connectionLeft: sql(`SELECT count(*) FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)}`),
        fixtureRowsLeft: sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)}`) };
    }
    await check('AT-08-history-rows-preserved', async () => {
      const realRowsAfter = sql(`SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table('_accountingSyncOperation')} t`);
      assert.equal(realRowsAfter, realRowsBefore);
      return { before: realRowsBefore, after: realRowsAfter };
    });
  }
  fs.writeFileSync(path.join(OUT_DIR, 'acceptance-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([key, value]) => key !== 'cleanup' && value.status !== 'PASS');
  console.log(failed.length ? 'SYNC_HISTORY_FAIL ' + failed.map(([key]) => key).join(',') : 'SYNC_HISTORY_OK');
  process.exit(failed.length ? 1 : 0);
})().catch((error) => { console.error('SYNC_HISTORY_CRASH', String(error?.stack || error).slice(0, 1200)); process.exit(1); });

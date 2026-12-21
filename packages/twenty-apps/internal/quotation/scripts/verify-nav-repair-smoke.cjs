#!/usr/bin/env node
// Accounting navigation repair smoke: the three generic object entries are gone, the Accounting
// Settings flows still work on an isolated Mock fixture connection, and generic link writes stay refused.
// Fixture-only: the connection and everything it produced are removed afterwards.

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
const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T18_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const REMOVED_LABELS = ['اتصال‌های حسابداری', 'نگاشت کالاها', 'نگاشت اشخاص'];
const KEPT_LABELS = ['تنظیمات حسابداری', 'پیش‌نیازهای حسابداری'];

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-nav-repair');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `NAV${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8' }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const table = (name) => `"${SCHEMA}"."${name}"`;
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const plain = (text) => String(text ?? '').replace(/[\u200b-\u200f]/g, '');

const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return response.json();
};
const graphql = async (token, query, variables = {}) => (await fetch(`${API}/graphql`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) })).json();

const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };
const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;

const results = {};
const check = async (id, fn) => {
  try { results[id] = { status: 'PASS', detail: await fn() }; console.log('PASS', id); }
  catch (error) { results[id] = { status: 'FAIL', error: String(error?.message || error).slice(0, 800) }; console.error('FAIL', id, results[id].error); }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  let connectionId = null;
  let browser = null;
  try {
    await check('NAV-01-connection-create-edit-test-mock', async () => {
      const name = `${TAG} Mock`;
      const created = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
      connectionId = (created.connections || []).find((row) => row.name === name)?.recordId;
      assert.ok(isUuid(connectionId), 'create: ' + JSON.stringify(created).slice(0, 300));
      const seed = sql(`SELECT value::text FROM core."keyValuePair" WHERE key = ${lit(mockKey(RIAL_MOCK))}`);
      const state = { items: [{ code: `${TAG}1`, externalItemId: `${TAG}1`, name: `${TAG} کالا`, secondaryName: null, stock: null, isActive: true,
        remoteVersion: 'v1', sellPriceUnits: 1000, salesPriceUnits: [] }], parties: [{ externalPartyId: `${TAG}P`, code: `${TAG}P`, fullName: `${TAG} مشتری`,
        partyType: 'PERSON', partyTypeEvidence: 'VENDOR_EXPLICIT', firstName: TAG, lastName: 'P', nationalCode: null, mobile: null, economicCode: null, remoteVersion: 'v1' }] };
      assert.ok(seed.length > 0, 'mock template state present');
      sql(`INSERT INTO core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
        SELECT gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey(connectionId))}, ${lit(JSON.stringify(state))}::jsonb, type, now(), now()
        FROM core."keyValuePair" WHERE key = ${lit(mockKey(RIAL_MOCK))}`);
      const renamed = `${TAG} Mock edited`;
      const edited = await call(admin, { action: 'accounting-connection-save', recordId: connectionId, name: renamed, adapterId: 'mock', settings: MOCK_SETTINGS });
      assert.equal(edited.success, true, 'edit: ' + JSON.stringify(edited).slice(0, 300));
      assert.equal(sql(`SELECT name FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)}`), renamed);
      const tested = await call(admin, { action: 'accounting-connection-test', recordId: connectionId });
      assert.equal(tested.success, true, 'test: ' + JSON.stringify(tested).slice(0, 300));
      const listed = await call(admin, { action: 'accounting-connection-list' });
      assert.ok((listed.connections || []).some((row) => row.recordId === connectionId), 'listed');
      return { create: 'OK', edit: 'OK', test: tested.status ?? 'OK', listed: true };
    });

    await check('NAV-02-items-and-customers-pages', async () => {
      const items = await call(admin, { action: 'accounting-import-preview-items-page', connectionId, search: TAG, cursor: null, pageSize: 25, refresh: true });
      assert.equal(items.success, true, 'items: ' + JSON.stringify(items).slice(0, 300));
      const parties = await call(admin, { action: 'accounting-import-preview-parties-page', connectionId, search: TAG, cursor: null, pageSize: 25, refresh: true });
      assert.equal(parties.success, true, 'customers: ' + JSON.stringify(parties).slice(0, 300));
      assert.equal(items.page.rows.length, 1);
      assert.equal(parties.page.rows.length, 1);
      return { items: items.page.rows.map((row) => row.decision), customers: parties.page.rows.map((row) => row.decision) };
    });

    await check('NAV-03-generic-link-writes-still-refused', async () => {
      const link = sql(`SELECT id FROM ${table('_accountingItemLink')} WHERE "deletedAt" IS NULL ORDER BY "createdAt" LIMIT 1`);
      const before = sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingItemLink')} t WHERE id = ${lit(link)}`);
      const update = await graphql(admin, 'mutation($id: UUID!) { updateAccountingItemLink(id: $id, data: { remoteVersion: "forged" }) { id } }', { id: link });
      const remove = await graphql(admin, 'mutation($id: UUID!) { deleteAccountingItemLink(id: $id) { id } }', { id: link });
      const connectionWrite = await graphql(admin, 'mutation($id: UUID!) { updateAccountingConnection(id: $id, data: { name: "forged" }) { id } }', { id: connectionId });
      const outcome = (body) => String(body.errors?.[0]?.message ?? 'ALLOWED').match(/[A-Z_]+_FORBIDDEN/)?.[0] ?? String(body.errors?.[0]?.message ?? 'ALLOWED').slice(0, 80);
      assert.equal(outcome(update), 'ACCOUNTING_LINK_WRITE_FORBIDDEN');
      assert.equal(outcome(remove), 'ACCOUNTING_LINK_REMOVAL_FORBIDDEN');
      assert.equal(outcome(connectionWrite), 'ACCOUNTING_CONNECTION_WRITE_FORBIDDEN');
      assert.equal(sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingItemLink')} t WHERE id = ${lit(link)}`), before);
      return { linkUpdate: outcome(update), linkDelete: outcome(remove), connectionUpdate: outcome(connectionWrite) };
    });

    let context = null;
    let page = null;
    await check('NAV-04-accounting-menu-without-the-three-entries', async () => {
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
      await page.getByText('پیش‌نیازهای حسابداری').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1000);
      const navigationText = plain(await page.locator('body').innerText());
      // The workspace sidebar sits on the right in RTL.
      await page.screenshot({ path: path.join(OUT_DIR, 'nav-repair-accounting-menu.png'), clip: { x: 1440 - 300, y: 0, width: 300, height: 900 } });
      await page.screenshot({ path: path.join(OUT_DIR, 'nav-repair-accounting-page.png') });
      for (const label of REMOVED_LABELS) assert.ok(!navigationText.includes(plain(label)), `${label} still shown`);
      for (const label of KEPT_LABELS) assert.ok(navigationText.includes(plain(label)), `${label} missing`);
      return { removedAbsent: REMOVED_LABELS, kept: KEPT_LABELS };
    });

    await check('NAV-05-accounting-settings-sections-open', async () => {
      const opened = {};
      await page.getByText('تنظیمات حسابداری', { exact: true }).last().click();
      await page.locator('.acct-rail button').first().waitFor({ state: 'visible', timeout: 90000 });
      opened.fromMenu = page.url().startsWith(ACCOUNTING_PAGE);
      assert.ok(opened.fromMenu, 'menu entry did not open Accounting Settings: ' + page.url());
      for (const [tab, marker] of [['اتصال‌ها', TAG], ['کالاها', 'کالاهای نرم‌افزار حسابداری'], ['مشتریان', 'مشتری']]) {
        await page.locator('.acct-rail button').filter({ hasText: tab }).first().click();
        await page.waitForTimeout(2500);
        const text = plain(await page.locator('body').innerText());
        opened[tab] = text.includes(plain(marker)) || (await page.getByLabel(marker).count()) > 0;
        assert.ok(opened[tab], `${tab} section did not render`);
      }
      await page.locator('.acct-rail button').filter({ hasText: 'اتصال‌ها' }).first().click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT_DIR, 'nav-repair-accounting-settings.png'), fullPage: false });
      return opened;
    });
    if (context) await context.close();
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (isUuid(connectionId)) {
      sql(`DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)}; DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connectionId)};
        DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)}; DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${lit(connectionId)};
        DELETE FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)}; DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))};
        DELETE FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND key <> 'acct-snap:index' AND position(${lit(connectionId)} IN key) > 0;
        UPDATE core."keyValuePair" SET value = value - (SELECT array_agg(k) FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${lit(connectionId)})
          WHERE key = 'acct-snap:index' AND EXISTS (SELECT 1 FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${lit(connectionId)});`);
      const timelineTargets = sql(`SELECT string_agg(format('%I = %L', column_name, ${lit(connectionId)}), ' OR ') FROM information_schema.columns
        WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`);
      results.cleanup = { timeline: sql(`WITH gone AS (DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
        AND ("linkedRecordId" = ${lit(connectionId)} OR ${timelineTargets}) RETURNING 1) SELECT count(*) FROM gone`),
        connectionLeft: sql(`SELECT count(*) FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)}`) };
    }
  }
  fs.writeFileSync(path.join(OUT_DIR, 'nav-repair-smoke-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([key, value]) => key !== 'cleanup' && value.status !== 'PASS');
  console.log(failed.length ? 'NAV_SMOKE_FAIL ' + failed.map(([key]) => key).join(',') : 'NAV_SMOKE_OK');
  process.exit(failed.length ? 1 : 0);
})().catch((error) => { console.error('NAV_SMOKE_CRASH', String(error?.stack || error).slice(0, 1200)); process.exit(1); });

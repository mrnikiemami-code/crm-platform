#!/usr/bin/env node
// A18 (T18 closeout): 2,500-row accounting catalog grid in the real :3001 browser — total count,
// numbered pages, page size, search, page select-all and the transfer-all review count (cancelled).
// The server-wide status filter is deferred to R07 by the owner; the page-local filter is only observed.
// Fixture-only: one Mock connection, 2,500 vendor rows and 1,002 CRM catalog rows, all removed afterwards.
// The grid runs on the owner's default connection; its requests are redirected to the fixture.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.A18_ADMIN_AUTH || path.join(os.tmpdir(), 'a18-admin-auth.json');
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const EXPLORE = process.env.A18_EXPLORE === '1';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t18-closeout');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `A18V${STAMP.slice(-6)}`;
const ITEM_COUNT = 2500;
const LINKED_COUNT = 1000;
const AMBIGUOUS_INDEX = LINKED_COUNT;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const latin = (text) => String(text ?? '').replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٬,](?=\d)/g, '')
  .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 400), httpStatus: response.status }; }
};

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `a18-failure-${id}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    catalogItems: digest('_catalogItem', before), itemLinks: digest('_accountingItemLink', before), prices: digest('_price', before),
    connections: digest('_accountingConnection', before), syncOperations: digest('_accountingSyncOperation', before),
    quotations: digest('_quotation', before),
  };
};

const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const seedKv = (connectionId, value) => {
  sql(`INSERT INTO core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
    SELECT gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey(connectionId))}, ${lit(JSON.stringify(value))}::jsonb, type, now(), now()
    FROM core."keyValuePair" WHERE key = ${lit(mockKey(RIAL_MOCK))}
    ON CONFLICT DO NOTHING`);
  sql(`UPDATE core."keyValuePair" SET value = ${lit(JSON.stringify(value))}::jsonb, "updatedAt" = now() WHERE key = ${lit(mockKey(connectionId))}`);
  assert.ok(isUuid(sql(`SELECT id FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`)), 'mock fixture state not seeded');
};
const codeBase = 710000000 + (Number(STAMP) % 90000) * 10000;
const itemCode = (index) => String(codeBase + index);
const itemName = (index) => `${TAG} کالا ${String(index).padStart(4, '0')}`;
const vendorItem = (index) => ({ code: itemCode(index), externalItemId: itemCode(index), name: itemName(index), secondaryName: null, stock: null,
  isActive: true, remoteVersion: `a18-item-${index}`, sellPriceUnits: 10000 + index, salesPriceUnits: [] });
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} ORDER BY "updatedAt" DESC LIMIT 1`);
  const before = ownerDigests(runStartedAt);
  const fixtures = { connectionId: null };
  let browser = null;
  results.meta = { stamp: STAMP, tag: TAG, installed, itemCount: ITEM_COUNT, linkedCount: LINKED_COUNT, dev: BASE };
  assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE sku ~ '^[0-9]{1,18}$' AND sku::bigint BETWEEN ${codeBase} AND ${codeBase + ITEM_COUNT}`),
    '0', 'synthetic codes already in use');

  try {
    const name = `${TAG} اتصال`;
    const saved = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
    const connectionId = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(connectionId), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connectionId = connectionId;
    seedKv(connectionId, { items: Array.from({ length: ITEM_COUNT }, (_, index) => vendorItem(index)), parties: [], nextDocumentNumber: 900 });
    // Matching CRM SKUs make rows selectable without a per-row unit choice; one duplicated SKU is ambiguous.
    sql(`INSERT INTO ${table('_catalogItem')} (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
        "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
      SELECT gen_random_uuid(), ${lit(TAG + ' CRM ')} || lpad(i::text, 4, '0'), 'PRODUCT', (${codeBase} + i)::text, 'عدد', ${lit(UNIT_RECORD_ID)}::uuid, true,
        ${Number(STAMP)}::float8 + i, 'IRR', 'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now()
      FROM generate_series(0, ${LINKED_COUNT}) AS i;
      INSERT INTO ${table('_catalogItem')} (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
        "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${lit(TAG + ' CRM dup')}, 'PRODUCT', ${lit(itemCode(AMBIGUOUS_INDEX))}, 'عدد', ${lit(UNIT_RECORD_ID)}::uuid, true,
        ${Number(STAMP)}::float8, 'IRR', 'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now());`);
    assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE "createdByName" = ${lit(TAG)}`), String(LINKED_COUNT + 2));

    let expected = null;
    await runCheck('A18-01-server-snapshot-independent-count', async () => {
      const decisions = {};
      let cursor = null;
      let total = null;
      let rows = 0;
      for (let pageNumber = 0; pageNumber < 200; pageNumber += 1) {
        const response = await call(admin, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor, pageSize: 100, refresh: pageNumber === 0 });
        assert.equal(response.success, true, JSON.stringify(response).slice(0, 300));
        total = response.page.totalKnown;
        for (const row of response.page.rows) decisions[row.decision] = (decisions[row.decision] ?? 0) + 1;
        rows += response.page.rows.length;
        if (!response.page.hasNextPage) break;
        cursor = response.page.nextCursor;
      }
      const search = await call(admin, { action: 'accounting-import-preview-items-page', connectionId, search: itemCode(1234), cursor: null, pageSize: 25, refresh: false });
      assert.equal(total, ITEM_COUNT);
      assert.equal(rows, ITEM_COUNT);
      assert.deepEqual(decisions, { LINK_SUGGESTED: LINKED_COUNT, LINK_AMBIGUOUS: 1, CREATE: ITEM_COUNT - LINKED_COUNT - 1 });
      assert.equal(search.page.totalKnown, 1);
      expected = { total, decisions, eligible: LINKED_COUNT, blocked: ITEM_COUNT - LINKED_COUNT };
      return { ...expected, snapshot: search.page.snapshot?.syncStatus ?? null };
    });

    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
    const network = { requests: 0, responseBytes: 0, largestResponse: 0, actions: {} };
    await context.route('**/rest/quotation/actions', async (route) => {
      const request = route.request();
      const postData = request.postData() ?? '';
      if (request.method() !== 'POST' || !postData.includes(OWNER_DEFAULT_CONN)) return route.continue();
      const response = await route.fetch({ postData: postData.replaceAll(OWNER_DEFAULT_CONN, connectionId) });
      const body = (await response.text()).replaceAll(connectionId, OWNER_DEFAULT_CONN);
      network.requests += 1;
      network.responseBytes += Buffer.byteLength(body);
      network.largestResponse = Math.max(network.largestResponse, Buffer.byteLength(body));
      const action = /"action":"([^"]+)"/.exec(postData)?.[1] ?? 'unknown';
      network.actions[action] = (network.actions[action] ?? 0) + 1;
      return route.fulfill({ response, body });
    });
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(30000);
    await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const tab = page.locator('.acct-rail button').filter({ hasText: 'کالاها' }).first();
    await tab.waitFor({ state: 'visible', timeout: 90000 });
    await tab.click();
    const rowBoxes = () => page.locator(`input[type=checkbox][aria-label^="انتخاب ${TAG}"]`);
    const visibleNames = async () => (await rowBoxes().evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-label')))).map((label) => label.replace('انتخاب ', ''));
    await page.waitForFunction((tag) => document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`).length > 0, TAG, { timeout: 120000 });
    const pager = page.locator('.acct-numbered-pagination').first();

    if (EXPLORE) {
      const html = await page.evaluate(() => {
        const node = document.querySelector('.acct-numbered-pagination');
        return node ? node.outerHTML.slice(0, 6000) : document.body.innerText.slice(-2000);
      });
      fs.writeFileSync(path.join(os.tmpdir(), 'a18-pager.html'), html);
      await page.screenshot({ path: path.join(os.tmpdir(), 'a18-explore.png'), fullPage: false });
      console.log('EXPLORE written', html.length);
      return;
    }

    const positionText = async () => latin(await pager.locator('.pagination-count').innerText());
    const waitPosition = async (pattern) => {
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const text = await positionText().catch(() => '');
        if (pattern.test(text)) return text;
        await sleep(500);
      }
      throw new Error(`pager never showed ${pattern}: ${await positionText().catch(() => 'missing')}`);
    };
    const waitFirstChange = async (firstBefore) => page.waitForFunction(([tag, first]) => {
      const box = document.querySelector(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`);
      return box && box.getAttribute('aria-label') !== `انتخاب ${first}`;
    }, [TAG, firstBefore], { timeout: 60000 });
    const submitSearch = async (text) => {
      await page.getByPlaceholder('نام یا کد کالا').first().fill(text);
      await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
    };

    await runCheck('A18-02-total-and-first-page', async () => {
      const text = await waitPosition(/^نمایش 1 تا 25 از 2500 رکورد$/);
      const names = await visibleNames();
      assert.deepEqual(names, Array.from({ length: 25 }, (_, index) => itemName(index)));
      const railBadge = latin(await page.locator('.acct-rail button').filter({ hasText: 'کالاها' }).first().innerText());
      assert.match(railBadge, /2500/, 'the section badge shows the complete total');
      await page.screenshot({ path: path.join(OUT_DIR, 'a18-first-page.png') });
      return { position: text, rows: names.length, railBadge: railBadge.replace(/\s+/g, ' ') };
    });

    await runCheck('A18-03-numbered-pages-and-page-size', async () => {
      const step = async (label) => {
        const firstBefore = (await visibleNames())[0];
        await pager.getByRole('button', { name: label, exact: true }).click();
        await waitFirstChange(firstBefore);
        return visibleNames();
      };
      const second = await step('صفحه بعدی');
      assert.equal(second[0], itemName(25));
      const secondPosition = await waitPosition(/^نمایش 26 تا 50 از 2500 رکورد$/);
      const last = await step('آخرین صفحه');
      assert.equal(last.length, 25);
      assert.equal(last[24], itemName(ITEM_COUNT - 1), 'last page ends with the last vendor row');
      const lastPosition = await waitPosition(/^نمایش 2476 تا 2500 از 2500 رکورد$/);
      let firstBefore = last[0];
      await pager.getByRole('textbox', { name: 'برو به صفحه' }).fill('41');
      await pager.getByRole('button', { name: 'برو', exact: true }).click();
      await waitFirstChange(firstBefore);
      const jumped = await visibleNames();
      assert.equal(jumped[0], itemName(1000), 'page 41 starts at row 1001');
      const jumpPosition = await waitPosition(/^نمایش 1001 تا 1025 از 2500 رکورد$/);
      firstBefore = jumped[0];
      await pager.getByRole('combobox', { name: 'تعداد در صفحه' }).click();
      await page.getByRole('option', { name: /^(100|۱۰۰)$/ }).click();
      await page.waitForFunction((tag) => document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`).length === 100, TAG, { timeout: 60000 });
      const sized = await visibleNames();
      const sizePosition = await waitPosition(/^نمایش 1 تا 100 از 2500 رکورد$/);
      assert.equal(sized[0], itemName(0), 'a page-size change returns to page 1');
      const lastBig = await step('آخرین صفحه');
      assert.equal(lastBig.length, 100);
      assert.equal(lastBig[99], itemName(ITEM_COUNT - 1));
      const lastBigPosition = await waitPosition(/^نمایش 2401 تا 2500 از 2500 رکورد$/);
      await page.screenshot({ path: path.join(OUT_DIR, 'a18-last-page-size-100.png') });
      await pager.getByRole('combobox', { name: 'تعداد در صفحه' }).click();
      await page.getByRole('option', { name: /^(25|۲۵)$/ }).click();
      await waitPosition(/^نمایش 1 تا 25 از 2500 رکورد$/);
      return { secondPosition, lastPosition, jumpPosition, sizePosition, lastBigPosition };
    });

    await runCheck('A18-04-search-narrows-total', async () => {
      await submitSearch(itemCode(1234));
      const single = await waitPosition(/^نمایش 1 تا 1 از 1 رکورد$/);
      assert.deepEqual(await visibleNames(), [itemName(1234)]);
      await submitSearch(`${TAG} کالا 24`);
      const prefix = await waitPosition(/^نمایش 1 تا 25 از 100 رکورد$/);
      const prefixNames = await visibleNames();
      assert.deepEqual(prefixNames, Array.from({ length: 25 }, (_, index) => itemName(2400 + index)));
      await page.screenshot({ path: path.join(OUT_DIR, 'a18-search.png') });
      await submitSearch('');
      const cleared = await waitPosition(/^نمایش 1 تا 25 از 2500 رکورد$/);
      return { single, prefix, cleared };
    });

    await runCheck('A18-05-page-select-all-is-page-local', async () => {
      const header = page.locator('input[type=checkbox][aria-label="انتخاب همه کالاهای مجاز این صفحه"]').first();
      const rows = await rowBoxes().evaluateAll((boxes) => boxes.map((box) => ({ name: box.getAttribute('aria-label').replace('انتخاب ', ''), disabled: box.disabled })));
      await header.click();
      await page.waitForFunction((tag) => Array.from(document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`)).some((box) => box.checked), TAG, { timeout: 15000 });
      const checked = await rowBoxes().evaluateAll((boxes) => boxes.filter((box) => box.checked).map((box) => box.getAttribute('aria-label').replace('انتخاب ', '')));
      assert.deepEqual(checked.sort(), rows.filter((row) => !row.disabled).map((row) => row.name).sort(), 'select-all takes the eligible rows of this page only');
      const counter = latin(await page.locator('text=/کالای انتخاب‌شده/').first().innerText());
      assert.ok(counter.startsWith(`${checked.length} کالای انتخاب`), 'selection counter: ' + counter);
      await page.screenshot({ path: path.join(OUT_DIR, 'a18-page-select-all.png') });
      await header.click();
      await page.waitForFunction((tag) => !Array.from(document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`)).some((box) => box.checked), TAG, { timeout: 15000 });
      return { pageRows: rows.length, eligibleOnPage: checked.length, disabledOnPage: rows.filter((row) => row.disabled).length, counter };
    });

    await runCheck('A18-06-transfer-all-review-count-then-cancel', async () => {
      const writesBefore = sql(`SELECT (SELECT count(*) FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)}) || '|' ||
        (SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)})`);
      await submitSearch(itemCode(5));
      await waitPosition(/^نمایش 1 تا 1 از 1 رکورد$/);
      assert.equal(await rowBoxes().evaluateAll((boxes) => boxes.filter((box) => box.checked).length), 0, 'no row selection carries into transfer-all');
      await page.getByRole('button', { name: 'دریافت همه از حسابداری', exact: true }).first().click();
      const dialog = page.getByRole('dialog').filter({ hasText: 'دریافت کالا از حسابداری' }).first();
      await dialog.waitFor({ state: 'visible', timeout: 120000 });
      const text = latin(await dialog.innerText());
      assert.match(text, new RegExp(`${expected.eligible} کالا برای دریافت`), 'dialog counts every eligible row of the full snapshot: ' + text.slice(0, 300));
      assert.match(text, new RegExp(`${expected.blocked} کالا نیازمند بررسی است`), 'dialog counts the blocked rows');
      assert.match(text, /نه فقط نتیجه جست/, 'dialog states it ignores the active search');
      await page.screenshot({ path: path.join(OUT_DIR, 'a18-transfer-all-review.png') });
      await dialog.getByRole('button', { name: 'انصراف', exact: true }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      await sleep(1500);
      const writesAfter = sql(`SELECT (SELECT count(*) FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)}) || '|' ||
        (SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)})`);
      assert.equal(writesAfter, writesBefore, 'cancel writes nothing');
      return { eligible: expected.eligible, blocked: expected.blocked, linksAndOperations: writesAfter };
    });

    await runCheck('A18-07-bounded-network-and-memory', async () => {
      const heap = await page.evaluate(() => performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize, totalJSHeapSize: performance.memory.totalJSHeapSize } : null);
      const domNodes = await page.evaluate(() => document.getElementsByTagName('*').length);
      results.network = network;
      assert.ok(network.largestResponse < 2_000_000, 'no single grid response carries the whole snapshot to the page view: ' + network.largestResponse);
      assert.ok(!heap || heap.usedJSHeapSize < 400 * 1024 * 1024, 'heap stays bounded');
      return { network, heap, domNodes };
    });
    await context.close();
    activePage = null;
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    if (isUuid(fixtures.connectionId)) {
      const id = lit(fixtures.connectionId);
      cleanup.links = sql(`DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.operations = sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.connection = sql(`DELETE FROM ${table('_accountingConnection')} WHERE id = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.mockState = sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(fixtures.connectionId))} RETURNING id`).split('\n').filter(Boolean).length;
    }
    cleanup.prices = sql(`DELETE FROM ${table('_price')} WHERE "itemId" IN (SELECT id FROM ${table('_catalogItem')} WHERE "createdByName" = ${lit(TAG)}) RETURNING id`).split('\n').filter(Boolean).length;
    cleanup.catalogItems = sql(`DELETE FROM ${table('_catalogItem')} WHERE "createdByName" = ${lit(TAG)} RETURNING id`).split('\n').filter(Boolean).length;
    cleanup.ownerDigestsUnchanged = JSON.stringify(ownerDigests(runStartedAt)) === JSON.stringify(before);
    results.cleanup = cleanup;
    const statuses = Object.entries(results).filter(([key]) => key.startsWith('A18-')).map(([, value]) => value.status);
    results.summary = { pass: statuses.filter((status) => status === 'PASS').length, fail: statuses.filter((status) => status === 'FAIL').length,
      statusFilter: 'DEFERRED_TO_R07 (owner decision; page-local filter only)' };
    if (!EXPLORE) fs.writeFileSync(path.join(OUT_DIR, 'a18-catalog-scale.json'), JSON.stringify(results, null, 2) + '\n');
    console.log('SUMMARY', JSON.stringify(results.summary), 'cleanup', JSON.stringify(cleanup));
  }
})().catch((error) => {
  console.error('FATAL', String(error?.stack || error).slice(0, 1200));
  process.exitCode = 1;
});

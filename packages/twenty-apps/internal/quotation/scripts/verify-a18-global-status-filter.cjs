#!/usr/bin/env node
// Final internal closeout, A18: the accounting catalog status filter applies to the whole
// authorized result on the server, combined with search, before pagination.
// Phase A reuses the 2,500-row fixture (1000 LINK_SUGGESTED / 1 LINK_AMBIGUOUS / 1499 CREATE).
// Phase B scatters linked, stale and duplicate rows through it and checks exact id sets against a
// reference computed here from the fixture definition, never from the server's answer.
// Fixture-only: one Mock connection; every row is removed afterwards. Grid requests made for the
// owner's default connection are redirected to the fixture in the browser only.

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
const FOREIGN_SCHEMA = 'workspace_cdf5hcf9jhvle5ny43t2hpkxx';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.FINAL_ADMIN_AUTH || path.join(os.tmpdir(), 'a18-admin-auth.json');
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t19/final-closeout');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `A18G${STAMP.slice(-6)}`;
const ITEM_COUNT = 2500;
const LINKED_COUNT = 1000;
const AMBIGUOUS_INDEX = LINKED_COUNT;
const IN_SYNC = [1200, 2350];
const STALE = [1600, 2499];
const DUPLICATED = [{ of: 30, after: 1800 }, { of: 1300, after: 2200 }];

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name, schema = SCHEMA) => `"${schema}"."${name}"`;
const lines = (raw) => raw.split('\n').filter(Boolean);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const latin = (text) => String(text ?? '').replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٬,](?=\d)/g, '')
  .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const percentile = (values, fraction) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted.length === 0 ? null : sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
};

const timings = [];
const call = async (token, body, label = null) => {
  const started = performance.now();
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  if (label) timings.push({ label, ms: Math.round(performance.now() - started), bytes: Buffer.byteLength(text) });
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 400), httpStatus: response.status }; }
};
const codeOf = (response) => response?.success === false ? (response.code ?? 'REFUSED') : response?.success === true ? 'OK' : `HTTP_${response?.httpStatus ?? '?'}`;

const results = {};
let activePage = null;
// A NEEDS_ACTION request classifies every unlinked row through batched CRM lookups (about 25
// calls at 2,500 rows) against the 500-per-minute application API budget; once it is spent
// the app refuses in Persian instead of filtering a partial result. Checks start in a fresh
// window so each one measures behaviour, not the budget left by the previous check.
const BUDGET_WINDOW_MS = Number(process.env.A18G_BUDGET_WINDOW_MS || 61000);
let checksRun = 0;
const runCheck = async (id, fn) => {
  if (checksRun > 0) await sleep(BUDGET_WINDOW_MS);
  checksRun += 1;
  console.log('START', id, new Date().toISOString());
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `a18g-failure-${id}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    catalogItems: digest('_catalogItem', before), itemLinks: digest('_accountingItemLink', before), partyLinks: digest('_accountingPartyLink', before),
    prices: digest('_price', before), priceLists: digest('_priceList', before), connections: digest('_accountingConnection', before),
    syncOperations: digest('_accountingSyncOperation', before), quotations: digest('_quotation', before), revisions: digest('_quotationRevision', before),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    variables: sql(`SELECT md5(coalesce(string_agg(v.key || ':' || coalesce(v.value, '') || ':' || v."updatedAt"::text, ',' ORDER BY v.id), ''))
      FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId" WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)}`),
  };
};
const COUNTED = ['_catalogItem', '_accountingItemLink', '_accountingPartyLink', '_accountingSyncOperation', '_accountingConnection', '_price', '_quotation'];
const rowCounts = () => Object.fromEntries(COUNTED.map((name) => [name, sql(`SELECT count(*) FROM ${table(name)}`)]));

const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const seedKv = (connectionId, value) => {
  const existing = sql(`SELECT id FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`);
  if (isUuid(existing)) {
    sql(`UPDATE core."keyValuePair" SET value = ${lit(JSON.stringify(value))}::jsonb, "updatedAt" = now() WHERE id = ${lit(existing)}`);
    return;
  }
  sql(`INSERT INTO core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
    SELECT gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey(connectionId))}, ${lit(JSON.stringify(value))}::jsonb, type, now(), now()
    FROM core."keyValuePair" WHERE key = ${lit(mockKey(RIAL_MOCK))}`);
  assert.ok(isUuid(sql(`SELECT id FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`)), 'mock fixture state not seeded');
};
const codeBase = 720000000 + (Number(STAMP) % 90000) * 10000;
const itemCode = (index) => String(codeBase + index);
const itemName = (index) => `${TAG} کالا ${String(index).padStart(4, '0')}`;
// In-sync rows carry no vendor price: their CRM item is created without one, and a price
// difference alone would make the row REMOTE_CHANGED.
const vendorItem = (index, version = 'v1') => ({ code: itemCode(index), externalItemId: itemCode(index), name: itemName(index), secondaryName: null, stock: null,
  isActive: true, remoteVersion: `a18g-${index}-${version}`, sellPriceUnits: IN_SYNC.includes(index) ? null : 10000 + index, salesPriceUnits: [] });
const duplicateId = (index) => String(codeBase + 5000 + index);
const duplicateName = (index) => `${TAG} کالا تکراری ${String(index).padStart(4, '0')}`;
const duplicateItem = (index) => ({ ...vendorItem(index), externalItemId: duplicateId(index), name: duplicateName(index), remoteVersion: `a18g-dup-${index}` });
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

// Independent reference: decisions follow from how the fixture is built, not from any response.
const phaseAReference = () => Array.from({ length: ITEM_COUNT }, (_, index) => ({ id: itemCode(index), name: itemName(index),
  decision: index < LINKED_COUNT ? 'LINK_SUGGESTED' : index === AMBIGUOUS_INDEX ? 'LINK_AMBIGUOUS' : 'CREATE' }));
const phaseBReference = () => {
  const duplicatedCodes = new Set(DUPLICATED.map((entry) => entry.of));
  const rows = [];
  for (let index = 0; index < ITEM_COUNT; index += 1) {
    const decision = duplicatedCodes.has(index) ? 'DUPLICATE_REMOTE_CODE' : IN_SYNC.includes(index) ? 'IN_SYNC' : STALE.includes(index) ? 'REMOTE_CHANGED'
      : index < LINKED_COUNT ? 'LINK_SUGGESTED' : index === AMBIGUOUS_INDEX ? 'LINK_AMBIGUOUS' : 'CREATE';
    rows.push({ id: itemCode(index), name: itemName(index), decision });
    for (const entry of DUPLICATED.filter((candidate) => candidate.after === index)) {
      rows.push({ id: duplicateId(entry.of), name: duplicateName(entry.of), decision: 'DUPLICATE_REMOTE_CODE' });
    }
  }
  return rows;
};
const FILTER_MATCH = {
  ALL: () => true,
  NEEDS_ACTION: (decision) => ['DUPLICATE_REMOTE_CODE', 'LINK_AMBIGUOUS', 'REMOTE_CHANGED'].includes(decision),
  UNLINKED: (decision) => decision !== 'IN_SYNC',
  DUPLICATE: (decision) => decision === 'DUPLICATE_REMOTE_CODE',
};
const expectedFor = (reference, filter, search = '') => reference.filter((row) => FILTER_MATCH[filter](row.decision)
  && (search === '' || row.id.includes(search) || row.name.toLowerCase().includes(search.toLowerCase())));
const LABELS = { ALL: 'همه', NEEDS_ACTION: 'نیازمند رسیدگی', UNLINKED: 'بدون ارتباط', DUPLICATE: 'کد تکراری' };

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const limited = await mint('pilot.b@local.test', process.env.CRM129_PILOT_B_PASSWORD);
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} AND "workspaceId" = (SELECT id FROM core.workspace WHERE "databaseSchema" = ${lit(SCHEMA)})`);
  const before = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const fixtures = { connectionId: null };
  let browser = null;
  results.meta = { stamp: STAMP, tag: TAG, installed, itemCount: ITEM_COUNT, dev: BASE, reference: 'computed from the fixture definition' };
  assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE sku ~ '^[0-9]{1,18}$' AND sku::bigint BETWEEN ${codeBase} AND ${codeBase + 6000}`),
    '0', 'synthetic codes already in use');
  assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');

  const page = (connectionId, body, label) => call(admin, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor: null, pageSize: 25, ...body }, label);
  const collect = async (connectionId, statusFilter, { search = '', pageSize = 100 } = {}) => {
    const ids = [];
    let cursor = null;
    let total = null;
    let requests = 0;
    for (let guard = 0; guard < 200; guard += 1) {
      const response = await page(connectionId, { statusFilter, search, cursor, pageSize }, `${statusFilter}/${pageSize}`);
      requests += 1;
      assert.equal(response.success, true, JSON.stringify(response).slice(0, 300));
      assert.equal(response.page.statusFilter ?? 'ALL', statusFilter, 'the server echoes the filter it applied');
      total = response.page.totalKnown;
      ids.push(...response.page.rows.map((row) => row.externalItemId));
      if (!response.page.hasNextPage) break;
      cursor = response.page.nextCursor;
    }
    return { ids, total, requests };
  };

  try {
    const name = `${TAG} اتصال`;
    const saved = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
    const connectionId = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(connectionId), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connectionId = connectionId;
    seedKv(connectionId, { items: Array.from({ length: ITEM_COUNT }, (_, index) => vendorItem(index)), parties: [], nextDocumentNumber: 900 });
    sql(`INSERT INTO ${table('_catalogItem')} (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
        "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
      SELECT gen_random_uuid(), ${lit(TAG + ' CRM ')} || lpad(i::text, 4, '0'), 'PRODUCT', (${codeBase} + i)::text, 'عدد', ${lit(UNIT_RECORD_ID)}::uuid, true,
        ${Number(STAMP)}::float8 + i, 'IRR', 'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now()
      FROM generate_series(0, ${LINKED_COUNT}) AS i;
      INSERT INTO ${table('_catalogItem')} (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
        "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${lit(TAG + ' CRM dup')}, 'PRODUCT', ${lit(itemCode(AMBIGUOUS_INDEX))}, 'عدد', ${lit(UNIT_RECORD_ID)}::uuid, true,
        ${Number(STAMP)}::float8, 'IRR', 'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now());`);
    const referenceA = phaseAReference();

    // ---------------- Phase A: the reused 2,500-row fixture ----------------
    await runCheck('A18G-01-phaseA-reference-outcomes', async () => {
      const first = await page(connectionId, { refresh: true }, 'refresh');
      assert.equal(first.success, true, JSON.stringify(first).slice(0, 300));
      const all = await collect(connectionId, 'ALL');
      assert.deepEqual(all.ids, referenceA.map((row) => row.id), 'every row once, in snapshot order');
      const counts = {};
      for (let index = 0; index < ITEM_COUNT; index += 100) {
        const response = await page(connectionId, { cursor: null, pageSize: 100, pageNumber: index / 100 + 1, snapshotId: first.page.snapshot.snapshotId });
        for (const row of response.page.rows) counts[row.decision] = (counts[row.decision] ?? 0) + 1;
      }
      assert.deepEqual(counts, { LINK_SUGGESTED: 1000, LINK_AMBIGUOUS: 1, CREATE: 1499 });
      const needsAction = await collect(connectionId, 'NEEDS_ACTION');
      assert.deepEqual(needsAction, { ids: [itemCode(AMBIGUOUS_INDEX)], total: 1, requests: 1 }, 'the only match sits on page 41 of the unfiltered grid');
      const duplicates = await collect(connectionId, 'DUPLICATE');
      assert.deepEqual([duplicates.ids, duplicates.total], [[], 0]);
      const unlinked = await collect(connectionId, 'UNLINKED');
      assert.equal(unlinked.total, ITEM_COUNT);
      assert.deepEqual(unlinked.ids, referenceA.map((row) => row.id));
      return { counts, needsAction: needsAction.ids, unfilteredPositionOfMatch: AMBIGUOUS_INDEX + 1, duplicates: duplicates.total, unlinked: unlinked.total };
    });

    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const network = { requests: 0, responseBytes: 0, largestResponse: 0, actions: {}, filtersSent: {} };
    const openGrid = async () => {
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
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
        const filter = /"statusFilter":"([^"]+)"/.exec(postData)?.[1] ?? 'ALL';
        if (action === 'accounting-import-preview-items-page') network.filtersSent[filter] = (network.filtersSent[filter] ?? 0) + 1;
        return route.fulfill({ response, body });
      });
      const view = await context.newPage();
      activePage = view;
      view.setDefaultTimeout(30000);
      await view.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const tab = view.locator('.acct-rail button').filter({ hasText: 'کالاها' }).first();
      await tab.waitFor({ state: 'visible', timeout: 90000 });
      await tab.click();
      await view.waitForFunction((tag) => document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`).length > 0, TAG, { timeout: 120000 });
      const pager = view.locator('.acct-numbered-pagination').first();
      const rowBoxes = () => view.locator(`input[type=checkbox][aria-label^="انتخاب ${TAG}"]`);
      const visibleNames = async () => (await rowBoxes().evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-label')))).map((label) => label.replace('انتخاب ', ''));
      const positionText = async () => latin(await pager.locator('.pagination-count').innerText({ timeout: 2000 }));
      const waitPosition = async (pattern) => {
        console.log('  wait', String(pattern));
        for (let attempt = 0; attempt < 120; attempt += 1) {
          const text = await positionText().catch(() => '');
          if (pattern.test(text)) return text;
          await sleep(500);
        }
        throw new Error(`pager never showed ${pattern}: ${await positionText().catch(() => 'missing')}`);
      };
      const waitNames = async (expected) => {
        for (let attempt = 0; attempt < 120; attempt += 1) {
          if (JSON.stringify(await visibleNames()) === JSON.stringify(expected)) return expected;
          await sleep(250);
        }
        assert.deepEqual(await visibleNames(), expected);
        return expected;
      };
      const filterButton = (filter) => view.getByRole('button', { name: LABELS[filter], exact: true }).first();
      const chooseFilter = async (filter) => {
        await filterButton(filter).click();
        await view.waitForFunction((label) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((node) => node.textContent.trim() === label), LABELS[filter]);
      };
      const submitSearch = async (text) => {
        await view.getByPlaceholder('نام یا کد کالا').first().fill(text);
        await view.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
      };
      const step = async (label) => {
        const firstBefore = (await visibleNames())[0];
        await pager.getByRole('button', { name: label, exact: true }).click();
        await view.waitForFunction(([tag, first]) => {
          const box = document.querySelector(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`);
          return box && box.getAttribute('aria-label') !== `انتخاب ${first}`;
        }, [TAG, firstBefore], { timeout: 60000 });
        return visibleNames();
      };
      const jump = async (pageNumber) => {
        const firstBefore = (await visibleNames())[0];
        await pager.getByRole('textbox', { name: 'برو به صفحه' }).fill(String(pageNumber));
        await pager.getByRole('button', { name: 'برو', exact: true }).click();
        await view.waitForFunction(([tag, first]) => {
          const box = document.querySelector(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`);
          return box && box.getAttribute('aria-label') !== `انتخاب ${first}`;
        }, [TAG, firstBefore], { timeout: 60000 });
        return visibleNames();
      };
      return { context, view, pager, rowBoxes, visibleNames, positionText, waitPosition, waitNames, filterButton, chooseFilter, submitSearch, step, jump };
    };

    await runCheck('A18G-02-phaseA-browser-match-beyond-page-one-empty-and-clear', async () => {
      const grid = await openGrid();
      await grid.waitPosition(/^نمایش 1 تا 25 از 2500 رکورد$/);
      await grid.chooseFilter('NEEDS_ACTION');
      const position = await grid.waitPosition(/^نمایش 1 تا 1 از 1 رکورد$/);
      await grid.waitNames([itemName(AMBIGUOUS_INDEX)]);
      await grid.view.screenshot({ path: path.join(OUT_DIR, 'a18g-needs-action-beyond-page-one.png') });
      await grid.chooseFilter('DUPLICATE');
      const empty = latin(await grid.view.getByText(/کالایی با وضعیت «کد تکراری» پیدا نشد/).first().innerText());
      await grid.chooseFilter('ALL');
      const cleared = await grid.waitPosition(/^نمایش 1 تا 25 از 2500 رکورد$/);
      await grid.waitNames(Array.from({ length: 25 }, (_, index) => itemName(index)));
      results.phaseABrowser = { grid };
      return { position, empty, cleared };
    });

    await runCheck('A18G-03-phaseA-transfer-all-keeps-full-dataset-then-cancel', async () => {
      const grid = results.phaseABrowser?.grid;
      assert.ok(grid, 'phase A grid open');
      const writes = () => sql(`SELECT (SELECT count(*) FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)}) || '|' ||
        (SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)}) || '|' ||
        (SELECT count(*) FROM ${table('_catalogItem')})`);
      const writesBefore = writes();
      await grid.chooseFilter('NEEDS_ACTION');
      await grid.waitPosition(/^نمایش 1 تا 1 از 1 رکورد$/);
      await grid.view.getByRole('button', { name: 'دریافت همه از حسابداری', exact: true }).first().click();
      const dialog = grid.view.getByRole('dialog').filter({ hasText: 'دریافت کالا از حسابداری' }).first();
      await dialog.waitFor({ state: 'visible', timeout: 120000 });
      const text = latin(await dialog.innerText());
      assert.match(text, /1000 کالا برای دریافت/, 'all eligible rows of the whole snapshot, not the filtered one: ' + text.slice(0, 300));
      assert.match(text, /1500 کالا نیازمند بررسی است/);
      assert.match(text, /نه فقط نتیجه جست/);
      await grid.view.screenshot({ path: path.join(OUT_DIR, 'a18g-transfer-all-with-filter.png') });
      await dialog.getByRole('button', { name: 'انصراف', exact: true }).click();
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      await sleep(1500);
      assert.equal(writes(), writesBefore, 'cancel writes nothing');
      await grid.context.close();
      delete results.phaseABrowser;
      return { eligible: 1000, blocked: 1500, activeFilter: 'NEEDS_ACTION', linksOperationsItems: writesBefore };
    });
    delete results.phaseABrowser;

    // ---------------- Phase B: scattered linked, stale and duplicate rows ----------------
    const referenceB = phaseBReference();
    await runCheck('A18G-04-phaseB-fixture-through-authorized-apply', async () => {
      const selections = [];
      for (const index of [...IN_SYNC, ...STALE]) {
        const rows = (await page(connectionId, { search: itemCode(index), refresh: false })).page.rows;
        const row = rows.find((candidate) => candidate.externalItemId === itemCode(index));
        assert.equal(row?.decision, 'CREATE');
        selections.push({ externalItemId: row.externalItemId, expectedRemoteVersion: row.remoteVersion, unitRecordId: UNIT_RECORD_ID, kind: 'PRODUCT' });
      }
      const applied = await call(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false, selections });
      assert.equal(applied.success, true, 'apply: ' + JSON.stringify(applied).slice(0, 400));
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL`), '4');
      const items = [];
      for (let index = 0; index < ITEM_COUNT; index += 1) {
        items.push(vendorItem(index, STALE.includes(index) ? 'v2' : 'v1'));
        for (const entry of DUPLICATED.filter((candidate) => candidate.after === index)) items.push(duplicateItem(entry.of));
      }
      seedKv(connectionId, { items, parties: [], nextDocumentNumber: 900 });
      const refreshed = await page(connectionId, { refresh: true }, 'refresh');
      assert.equal(refreshed.page.totalKnown, referenceB.length);
      return { links: 4, totalRows: referenceB.length, inSync: IN_SYNC, stale: STALE, duplicatePairs: DUPLICATED };
    });

    await runCheck('A18G-05-phaseB-exact-id-sets-against-reference', async () => {
      const outcome = {};
      for (const filter of ['NEEDS_ACTION', 'DUPLICATE', 'UNLINKED', 'ALL']) {
        const expected = expectedFor(referenceB, filter).map((row) => row.id);
        const pageSize = filter === 'NEEDS_ACTION' || filter === 'DUPLICATE' ? 2 : 100;
        const actual = await collect(connectionId, filter, { pageSize });
        assert.equal(actual.total, expected.length, `${filter} total`);
        assert.deepEqual(actual.ids, expected, `${filter} ids in order`);
        assert.equal(new Set(actual.ids).size, actual.ids.length, `${filter} has no duplicates`);
        outcome[filter] = { total: actual.total, requests: actual.requests, pageSize };
      }
      const needsAction = expectedFor(referenceB, 'NEEDS_ACTION');
      outcome.needsActionIds = needsAction.map((row) => `${row.id}:${row.decision}`);
      outcome.unfilteredPositions = needsAction.map((row) => referenceB.indexOf(row) + 1);
      return outcome;
    });

    await runCheck('A18G-06-phaseB-numbered-pages-jump-last-search-and-cursors', async () => {
      const snapshotId = (await page(connectionId, {})).page.snapshot.snapshotId;
      const expected = expectedFor(referenceB, 'NEEDS_ACTION').map((row) => row.id);
      const numbered = [];
      for (const pageNumber of [1, 2, 3, 4]) {
        const response = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber, snapshotId }, 'NEEDS_ACTION/numbered');
        numbered.push({ pageNumber: response.page.pageNumber, ids: response.page.rows.map((row) => row.externalItemId), hasNextPage: response.page.hasNextPage });
      }
      assert.deepEqual(numbered.flatMap((entry) => entry.ids), expected, 'noncontiguous matches, exact across numbered pages');
      assert.deepEqual(numbered.map((entry) => [entry.pageNumber, entry.hasNextPage]), [[1, true], [2, true], [3, true], [4, false]]);
      const beyond = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 50, snapshotId });
      assert.deepEqual([beyond.page.pageNumber, beyond.page.rows.map((row) => row.externalItemId)], [1, expected.slice(0, 2)]);
      const searchOne = await page(connectionId, { statusFilter: 'NEEDS_ACTION', search: itemCode(STALE[0]) });
      assert.deepEqual([searchOne.page.totalKnown, searchOne.page.rows.map((row) => [row.externalItemId, row.decision])], [1, [[itemCode(STALE[0]), 'REMOTE_CHANGED']]]);
      const emptyCombination = await page(connectionId, { statusFilter: 'DUPLICATE', search: itemCode(STALE[0]) });
      assert.deepEqual([emptyCombination.page.totalKnown, emptyCombination.page.rows.length, emptyCombination.page.hasNextPage], [0, 0, false]);
      const searchDuplicates = await page(connectionId, { statusFilter: 'DUPLICATE', search: 'تکراری' });
      assert.deepEqual(searchDuplicates.page.rows.map((row) => row.externalItemId), DUPLICATED.map((entry) => duplicateId(entry.of)));
      const unfiltered = await page(connectionId, { pageSize: 2 });
      const fromForeignFilter = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2, cursor: unfiltered.page.nextCursor });
      assert.deepEqual(fromForeignFilter.page.rows.map((row) => row.externalItemId), expected.slice(0, 2), 'an unfiltered cursor restarts the filtered list');
      const filteredFirst = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2 });
      const otherFilter = await page(connectionId, { statusFilter: 'DUPLICATE', pageSize: 2, cursor: filteredFirst.page.nextCursor });
      assert.deepEqual(otherFilter.page.rows.map((row) => row.externalItemId), expectedFor(referenceB, 'DUPLICATE').slice(0, 2).map((row) => row.id));
      return { numbered, beyondResetTo: beyond.page.pageNumber, searchOne: searchOne.page.totalKnown, emptyCombination: emptyCombination.page.totalKnown,
        crossFilterCursor: 'restarts at the first matching row' };
    });

    await runCheck('A18G-07-refusals', async () => {
      const invalid = await page(connectionId, { statusFilter: 'BOGUS' });
      const invalidType = await page(connectionId, { statusFilter: 42 });
      const limitedUser = await call(limited, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor: null, pageSize: 25, statusFilter: 'NEEDS_ACTION' });
      const foreignConnection = sql(`SELECT id FROM ${table('_accountingConnection', FOREIGN_SCHEMA)} WHERE "deletedAt" IS NULL ORDER BY id LIMIT 1`);
      assert.ok(isUuid(foreignConnection), 'a connection of another workspace exists');
      const foreign = await page(foreignConnection, { statusFilter: 'NEEDS_ACTION' });
      const filteredFirst = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2 });
      const staleSnapshotId = filteredFirst.page.snapshot.snapshotId;
      const items = JSON.parse(sql(`SELECT value::text FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`)).items;
      seedKv(connectionId, { items: items.map((item) => item.externalItemId === itemCode(7) ? { ...item, name: `${item.name} *` } : item), parties: [], nextDocumentNumber: 900 });
      const rebuilt = await page(connectionId, { refresh: true, statusFilter: 'NEEDS_ACTION', pageSize: 2 });
      assert.notEqual(rebuilt.page.snapshot.snapshotId, staleSnapshotId, 'a new snapshot was built');
      const staleCursor = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2, cursor: filteredFirst.page.nextCursor });
      const staleNumbered = await page(connectionId, { statusFilter: 'NEEDS_ACTION', pageSize: 2, pageNumber: 3, snapshotId: staleSnapshotId });
      const expected = expectedFor(referenceB, 'NEEDS_ACTION').map((row) => row.id);
      assert.equal(invalid.code, 'INVALID_INPUT');
      assert.equal(invalidType.code, 'INVALID_INPUT');
      assert.equal(limitedUser.success, false, 'limited user: ' + JSON.stringify(limitedUser).slice(0, 200));
      assert.equal(foreign.success, false, 'foreign connection: ' + JSON.stringify(foreign).slice(0, 200));
      assert.deepEqual(staleCursor.page.rows.map((row) => row.externalItemId), expected.slice(0, 2), 'a stale cursor restarts instead of skipping');
      assert.deepEqual([staleNumbered.page.pageNumber, staleNumbered.page.rows.map((row) => row.externalItemId)], [1, expected.slice(0, 2)]);
      for (const response of [invalid, limitedUser, foreign]) assert.equal(JSON.stringify(response).includes(itemCode(AMBIGUOUS_INDEX)), false, 'a refusal carries no rows');
      seedKv(connectionId, { items, parties: [], nextDocumentNumber: 900 });
      assert.equal((await page(connectionId, { refresh: true })).page.totalKnown, referenceB.length, 'fixture restored for the browser checks');
      return { invalidStatus: codeOf(invalid), invalidType: codeOf(invalidType), invalidMessage: invalid.message ?? null, limitedUser: codeOf(limitedUser),
        foreignWorkspaceConnection: codeOf(foreign), staleCursor: 'restarted at the first matching row of the new snapshot', staleNumberedPage: staleNumbered.page.pageNumber };
    });

    await runCheck('A18G-08-phaseB-browser-filters-pages-rapid-selection', async () => {
      const grid = await openGrid();
      const total = referenceB.length;
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${total} رکورد$`));
      const needsAction = expectedFor(referenceB, 'NEEDS_ACTION');
      await grid.chooseFilter('NEEDS_ACTION');
      const needsPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا ${needsAction.length} از ${needsAction.length} رکورد$`));
      await grid.waitNames(needsAction.map((row) => row.name));
      await grid.view.screenshot({ path: path.join(OUT_DIR, 'a18g-needs-action-phase-b.png') });
      const duplicates = expectedFor(referenceB, 'DUPLICATE');
      await grid.chooseFilter('DUPLICATE');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${duplicates.length} از ${duplicates.length} رکورد$`));
      await grid.waitNames(duplicates.map((row) => row.name));
      const unlinked = expectedFor(referenceB, 'UNLINKED');
      await grid.chooseFilter('UNLINKED');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${unlinked.length} رکورد$`));
      await grid.waitNames(unlinked.slice(0, 25).map((row) => row.name));
      const second = await grid.step('صفحه بعدی');
      assert.deepEqual(second, unlinked.slice(25, 50).map((row) => row.name));
      const jumped = await grid.jump(50);
      assert.deepEqual(jumped, unlinked.slice(1225, 1250).map((row) => row.name), 'page 50 of the filtered result');
      const jumpPosition = await grid.waitPosition(new RegExp(`^نمایش 1226 تا 1250 از ${unlinked.length} رکورد$`));
      const lastPage = await grid.step('آخرین صفحه');
      const lastStart = Math.floor((unlinked.length - 1) / 25) * 25;
      assert.deepEqual(lastPage, unlinked.slice(lastStart).map((row) => row.name));
      const lastPosition = await grid.waitPosition(new RegExp(`^نمایش ${lastStart + 1} تا ${unlinked.length} از ${unlinked.length} رکورد$`));
      await grid.view.screenshot({ path: path.join(OUT_DIR, 'a18g-unlinked-last-page.png') });

      // A filter change from a deep page starts again at page one.
      await grid.chooseFilter('NEEDS_ACTION');
      const resetPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا ${needsAction.length} از ${needsAction.length} رکورد$`));

      // Search + filter, the empty combination, then clearing both.
      await grid.chooseFilter('DUPLICATE');
      await grid.submitSearch(itemCode(STALE[0]));
      const emptyText = latin(await grid.view.getByText(new RegExp(`کالایی با وضعیت «کد تکراری» و «${itemCode(STALE[0])}» پیدا نشد`)).first().innerText());
      await grid.submitSearch('');
      await grid.chooseFilter('ALL');
      const clearedPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${total} رکورد$`));

      // Rapid changes: only the last choice may paint the grid.
      const sentBefore = { ...network.filtersSent };
      for (const filter of ['UNLINKED', 'DUPLICATE', 'NEEDS_ACTION', 'UNLINKED', 'DUPLICATE']) await grid.filterButton(filter).click({ noWaitAfter: true });
      await grid.view.waitForFunction((label) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((node) => node.textContent.trim() === label), LABELS.DUPLICATE);
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${duplicates.length} از ${duplicates.length} رکورد$`));
      await sleep(3000);
      assert.deepEqual(await grid.visibleNames(), duplicates.map((row) => row.name), 'a late response for an earlier filter did not overwrite the grid');
      const rapidRequests = Object.fromEntries(Object.entries(network.filtersSent).map(([key, value]) => [key, value - (sentBefore[key] ?? 0)]));
      for (const filter of ['NEEDS_ACTION', 'DUPLICATE', 'UNLINKED']) {
        assert.ok((network.filtersSent[filter] ?? 0) > 0, `the grid asks the server for ${filter}`);
      }
      assert.ok((rapidRequests.DUPLICATE ?? 0) > 0, 'the last rapid choice reached the server');

      // Page select-all is page-local and a filter change drops a selection the grid no longer shows.
      await grid.chooseFilter('UNLINKED');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${unlinked.length} رکورد$`));
      const header = grid.view.locator('input[type=checkbox][aria-label="انتخاب همه کالاهای مجاز این صفحه"]').first();
      const rows = await grid.rowBoxes().evaluateAll((boxes) => boxes.map((box) => ({ name: box.getAttribute('aria-label').replace('انتخاب ', ''), disabled: box.disabled })));
      await header.click();
      await grid.view.waitForFunction((tag) => [...document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`)].some((box) => box.checked), TAG, { timeout: 15000 });
      const checked = await grid.rowBoxes().evaluateAll((boxes) => boxes.filter((box) => box.checked).map((box) => box.getAttribute('aria-label').replace('انتخاب ', '')));
      assert.deepEqual([...checked].sort(), rows.filter((row) => !row.disabled).map((row) => row.name).sort());
      const counter = latin(await grid.view.locator('text=/کالای انتخاب‌شده/').first().innerText());
      assert.ok(counter.startsWith(`${checked.length} کالای انتخاب`), counter);
      await grid.chooseFilter('NEEDS_ACTION');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${needsAction.length} از ${needsAction.length} رکورد$`));
      assert.equal(await grid.view.locator('text=/کالای انتخاب‌شده/').count(), 0, 'hidden selection cleared');
      assert.equal(await grid.rowBoxes().evaluateAll((boxes) => boxes.filter((box) => box.checked).length), 0);

      const heap = await grid.view.evaluate(() => performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize } : null);
      const domNodes = await grid.view.evaluate(() => document.getElementsByTagName('*').length);
      assert.ok(network.largestResponse < 2_000_000, 'bounded grid responses: ' + network.largestResponse);
      assert.ok(!heap || heap.usedJSHeapSize < 400 * 1024 * 1024, 'bounded heap');
      await grid.context.close();
      activePage = null;
      return { needsPosition, jumpPosition, lastPosition, resetPosition, emptyText, clearedPosition, rapidRequests, pageSelectAll: { pageRows: rows.length,
        eligibleOnPage: checked.length, counter }, network: { ...network }, heap, domNodes };
    });

    await runCheck('A18G-09-response-time-and-size', async () => {
      const refusals = [];
      for (let round = 0; round < 5; round += 1) {
        for (const filter of ['NEEDS_ACTION', 'UNLINKED', 'DUPLICATE', 'ALL']) {
          const response = await page(connectionId, filter === 'ALL' ? { pageSize: 25 } : { statusFilter: filter, pageSize: 25 }, `${filter}/timed`);
          if (response.success !== true) refusals.push({ round, filter, code: codeOf(response) });
        }
      }
      assert.deepEqual(refusals, [], 'timed requests refused');
      const byLabel = {};
      for (const entry of timings) {
        const key = entry.label.split('/')[0];
        (byLabel[key] ??= []).push(entry);
      }
      const summary = Object.fromEntries(Object.entries(byLabel).map(([key, entries]) => [key, {
        requests: entries.length, p50Ms: percentile(entries.map((entry) => entry.ms), 0.5), p95Ms: percentile(entries.map((entry) => entry.ms), 0.95),
        maxBytes: Math.max(...entries.map((entry) => entry.bytes)) }]));
      const samples = {};
      for (const filter of ['NEEDS_ACTION', 'UNLINKED', 'DUPLICATE']) {
        const response = await page(connectionId, { statusFilter: filter, pageSize: 25 });
        samples[filter] = response.page?.timings ?? { refused: codeOf(response) };
      }
      for (const [key, value] of Object.entries(summary)) assert.ok(value.maxBytes < 200_000, `${key} page response is bounded: ${value.maxBytes}`);
      return { summary, serverTimings: samples };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    if (isUuid(fixtures.connectionId)) {
      const id = lit(fixtures.connectionId);
      const linkedItems = lines(sql(`SELECT "itemId" FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id} AND "itemId" IS NOT NULL`));
      cleanup.links = lines(sql(`DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id} RETURNING id`)).length;
      cleanup.operations = lines(sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id} RETURNING id`)).length;
      sql(`DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${id}`);
      cleanup.connection = lines(sql(`DELETE FROM ${table('_accountingConnection')} WHERE id = ${id} RETURNING id`)).length;
      cleanup.mockState = lines(sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(fixtures.connectionId))} RETURNING id`)).length;
      cleanup.snapshotRows = lines(sql(`DELETE FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND key <> 'acct-snap:index' AND position(${lit(fixtures.connectionId)} IN key) > 0 RETURNING id`)).length;
      sql(`UPDATE core."keyValuePair" SET value = value - (SELECT array_agg(k) FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${id})
        WHERE key = 'acct-snap:index' AND EXISTS (SELECT 1 FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${id})`);
      cleanup.snapshotLeft = sql(`SELECT count(*) FROM core."keyValuePair" WHERE position(${lit(fixtures.connectionId)} IN key) > 0 OR (key = 'acct-snap:index' AND value::text LIKE ${lit('%' + fixtures.connectionId + '%')})`);
      const created = [...new Set([...linkedItems, ...lines(sql(`SELECT id FROM ${table('_catalogItem')} WHERE ("createdByName" = ${lit(TAG)} OR name LIKE ${lit(TAG + ' %')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`))])].filter(isUuid);
      if (created.length) {
        const idList = created.map(lit).join(',');
        const timelineTargets = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
        cleanup.timeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz AND ("linkedRecordId" IN (${idList})
          OR ${timelineTargets.map((column) => `"${column}" IN (${idList})`).join(' OR ')}) RETURNING id`)).length;
        cleanup.prices = lines(sql(`DELETE FROM ${table('_price')} WHERE "itemId" IN (${idList}) RETURNING id`)).length;
        cleanup.catalogItems = lines(sql(`DELETE FROM ${table('_catalogItem')} WHERE id IN (${idList}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
      }
      // Creation entries of the fixture connection and links lose their target when those rows go.
      const targetColumns = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
      cleanup.orphanTimeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz AND "linkedRecordId" IS NULL
        AND ${targetColumns.map((column) => `"${column}" IS NULL`).join(' AND ')} RETURNING id`)).length;
    }
    const after = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    cleanup.ownerDigestsUnchanged = JSON.stringify(after) === JSON.stringify(before);
    cleanup.rowCountsRestored = JSON.stringify(countsAfter) === JSON.stringify(countsBefore);
    results['A18G-10-zero-residue-and-owner-preservation'] = cleanup.ownerDigestsUnchanged && cleanup.rowCountsRestored && (cleanup.snapshotLeft ?? '0') === '0'
      ? { status: 'PASS', detail: cleanup }
      : { status: 'FAIL', detail: { cleanup, before, after, countsBefore, countsAfter } };
    console.log(results['A18G-10-zero-residue-and-owner-preservation'].status, 'A18G-10-zero-residue-and-owner-preservation');
    const statuses = Object.entries(results).filter(([key]) => key.startsWith('A18G-')).map(([, value]) => value.status);
    results.summary = { pass: statuses.filter((status) => status === 'PASS').length, fail: statuses.filter((status) => status === 'FAIL').length };
    fs.writeFileSync(path.join(OUT_DIR, `a18-global-status-filter-${STAMP}.json`), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
    console.log('SUMMARY', JSON.stringify(results.summary));
    process.exitCode = results.summary.fail === 0 ? 0 : 1;
  }
})().catch((error) => {
  console.error('FATAL', String(error?.stack || error).slice(0, 1200));
  process.exitCode = 1;
});

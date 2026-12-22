#!/usr/bin/env node
// Final internal closeout, A18 customer audit: the customer receive grid's status filter applies to
// the whole authorized snapshot on the server, combined with search, before pagination.
// A compact multipage fixture (130 customers) is classified against the real CRM: one tagged CRM
// company clashes by name, three customers are linked through the authorized apply path, the rest
// have no CRM record. Expected rows come from how the fixture is built, never from a response.
// Fixture-only: one Mock connection and the tagged CRM rows it causes; everything is removed
// afterwards. Grid requests made for the owner's default connection are redirected in the browser only.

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

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t19/final-closeout');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `CSF${STAMP.slice(-6)}`;
const COUNT = 130;
const BROAD_EXTRA = 2_500 - COUNT;
const UNKNOWN_KIND = [7, 77, 2477];
const SHARED_ECONOMIC = [20, 110];
const SHARED_MOBILE = [40, 91];
const NAME_CLASH = 51;
const LINKED = [60, 64, 121];
const STALE_LINK = 121;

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
// CRM-dependent filters classify the whole snapshot through batched CRM lookups on every request,
// against the 500-per-minute application API budget; each check starts in a fresh window.
const BUDGET_WINDOW_MS = Number(process.env.CSF_BUDGET_WINDOW_MS || 61000);
let checksRun = 0;
const runCheck = async (id, fn) => {
  if (checksRun > 0) await sleep(BUDGET_WINDOW_MS);
  checksRun += 1;
  console.log('START', id, new Date().toISOString());
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `csf-failure-${id}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    people: digest('person', before), companies: digest('company', before), partyLinks: digest('_accountingPartyLink', before),
    itemLinks: digest('_accountingItemLink', before), catalogItems: digest('_catalogItem', before), connections: digest('_accountingConnection', before),
    syncOperations: digest('_accountingSyncOperation', before), quotations: digest('_quotation', before),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    variables: sql(`SELECT md5(coalesce(string_agg(v.key || ':' || coalesce(v.value, '') || ':' || v."updatedAt"::text, ',' ORDER BY v.id), ''))
      FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId" WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)}`),
  };
};
const COUNTED = ['person', 'company', '_accountingPartyLink', '_accountingItemLink', '_accountingSyncOperation', '_accountingConnection', '_catalogItem', 'timelineActivity'];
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

const externalId = (index) => `${TAG}-${index}`;
const partyName = (index) => `${TAG} مشتری ${String(index).padStart(3, '0')}`;
const kindOf = (index) => (index % 3 === 0 ? 'COMPANY' : 'PERSON');
const SHARED_ECONOMIC_CODE = `7${STAMP.slice(-11)}`;
const SHARED_MOBILE_NUMBER = `0939${STAMP.slice(-7)}`;
const vendorParty = (index, version = 'v1') => ({
  externalPartyId: externalId(index), code: String(880000 + index), fullName: partyName(index), nationalCode: null,
  mobile: SHARED_MOBILE.includes(index) ? SHARED_MOBILE_NUMBER : null, remoteVersion: `csf-${index}-${version}`,
  ...(UNKNOWN_KIND.includes(index) ? {} : { partyType: kindOf(index) }),
  ...(SHARED_ECONOMIC.includes(index) ? { economicCode: SHARED_ECONOMIC_CODE } : {}),
});
const vendorParties = (count, staleIndex = null) => Array.from({ length: count }, (_, index) => vendorParty(index, index === staleIndex ? 'v2' : 'v1'));
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

// Independent reference: each row's classification follows from how the fixture is built.
const referenceRow = (index) => {
  const kind = UNKNOWN_KIND.includes(index) ? 'UNKNOWN' : kindOf(index);
  const outcome = SHARED_ECONOMIC.includes(index) ? ['DUPLICATE_REMOTE_CODE', 'ECONOMIC_CODE_CONFLICT']
    : SHARED_MOBILE.includes(index) ? ['AMBIGUOUS_CRM_MATCH', 'AMBIGUOUS_MOBILE']
    : index === NAME_CLASH ? ['AMBIGUOUS_CRM_MATCH', 'AMBIGUOUS_NAME']
    : index === STALE_LINK ? ['REMOTE_CHANGED', null]
    : LINKED.includes(index) ? ['IN_SYNC', null]
    : UNKNOWN_KIND.includes(index) ? ['NEEDS_CRM_RECORD', 'PARTY_TYPE_UNKNOWN']
    : ['NEEDS_CRM_RECORD', null];
  return { id: externalId(index), name: partyName(index), kind, decision: outcome[0], conflictCode: outcome[1] };
};
const REFERENCE = Array.from({ length: COUNT }, (_, index) => referenceRow(index));
const FILTER_MATCH = {
  ALL: () => true,
  PERSON: (row) => row.kind === 'PERSON',
  COMPANY: (row) => row.kind === 'COMPANY',
  NEEDS_PICK: (row) => ['NEEDS_CRM_RECORD', 'AMBIGUOUS_CRM_MATCH', 'LINK_SUGGESTED'].includes(row.decision),
  CONFLICT: (row) => row.conflictCode !== null,
  DUPLICATE: (row) => row.decision === 'DUPLICATE_REMOTE_CODE',
  LINKED: (row) => row.decision === 'IN_SYNC' || row.decision === 'REMOTE_CHANGED',
};
const expectedFor = (filter) => REFERENCE.filter(FILTER_MATCH[filter]);
const LABELS = { ALL: 'همه', PERSON: 'اشخاص', COMPANY: 'شرکت‌ها', NEEDS_PICK: 'نیازمند انتخاب', CONFLICT: 'دارای تعارض', DUPLICATE: 'شناسهٔ تکراری', LINKED: 'وصل‌شده' };

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const limited = await mint('pilot.b@local.test', process.env.CRM129_PILOT_B_PASSWORD);
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} AND "workspaceId" = (SELECT id FROM core.workspace WHERE "databaseSchema" = ${lit(SCHEMA)})`);
  const before = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const fixtures = { connectionId: null, clashCompany: null };
  let browser = null;
  results.meta = { stamp: STAMP, tag: TAG, installed, customers: COUNT, dev: BASE, reference: 'computed from the fixture definition' };
  assert.equal(sql(`SELECT (SELECT count(*) FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)}) + (SELECT count(*) FROM ${table('company')} WHERE name LIKE ${lit(TAG + '%')})`), '0', 'tag already in use');
  assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');

  const page = (connectionId, body, label) => call(admin, { action: 'accounting-import-preview-parties-page', connectionId, search: '', cursor: null, pageSize: 25, ...body }, label);
  const collect = async (connectionId, statusFilter, { search = '', pageSize = 25 } = {}) => {
    const rows = [];
    let cursor = null;
    let total = null;
    let requests = 0;
    for (let guard = 0; guard < 60; guard += 1) {
      const response = await page(connectionId, { ...(statusFilter === 'ALL' ? {} : { statusFilter }), search, cursor, pageSize }, `${statusFilter}/${pageSize}`);
      requests += 1;
      assert.equal(response.success, true, `${statusFilter}: ` + JSON.stringify(response).slice(0, 300));
      assert.equal(response.page.statusFilter ?? 'ALL', statusFilter, 'the server echoes the filter it applied');
      total = response.page.totalKnown;
      rows.push(...response.page.rows);
      if (!response.page.hasNextPage) break;
      cursor = response.page.nextCursor;
    }
    return { ids: rows.map((row) => row.externalPartyId), rows, total, requests };
  };

  try {
    const name = `${TAG} اتصال`;
    const saved = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
    const connectionId = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(connectionId), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connectionId = connectionId;
    seedKv(connectionId, { items: [], parties: vendorParties(COUNT), nextDocumentNumber: 900 });
    fixtures.clashCompany = sql(`INSERT INTO ${table('company')} (name, "createdByName", "updatedByName") VALUES (${lit(partyName(NAME_CLASH))}, ${lit(TAG)}, ${lit(TAG)}) RETURNING id`).split('\n')[0];
    assert.ok(isUuid(fixtures.clashCompany), 'name-clash CRM company not seeded');

    await runCheck('CSF-01-fixture-through-authorized-apply', async () => {
      const first = await page(connectionId, { refresh: true }, 'refresh');
      assert.equal(first.success, true, JSON.stringify(first).slice(0, 300));
      assert.equal(first.page.totalKnown, COUNT);
      const applied = await call(admin, { action: 'accounting-import-apply-parties', connectionId, allowRemoteVersionUpdate: false,
        selections: LINKED.map((index) => ({ externalPartyId: externalId(index), createNew: true })) });
      assert.equal(applied.success, true, 'apply: ' + JSON.stringify(applied).slice(0, 400));
      const links = lines(sql(`SELECT "externalPartyId" FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL ORDER BY 1`));
      assert.deepEqual(links, LINKED.map(externalId).sort());
      seedKv(connectionId, { items: [], parties: vendorParties(COUNT, STALE_LINK), nextDocumentNumber: 900 });
      const refreshed = await page(connectionId, { refresh: true }, 'refresh');
      assert.equal(refreshed.page.totalKnown, COUNT);
      return { linkedThroughApply: links, staleLink: externalId(STALE_LINK), nameClashCompany: 'tagged CRM company seeded for ' + externalId(NAME_CLASH) };
    });

    await runCheck('CSF-02-exact-sets-and-classification-against-reference', async () => {
      const all = await collect(connectionId, 'ALL', { pageSize: 50 });
      assert.deepEqual(all.ids, REFERENCE.map((row) => row.id), 'every customer once, in snapshot order');
      const classification = all.rows.map((row) => [row.externalPartyId, row.resolvedPartyType, row.decision, row.conflictCode ?? null]);
      assert.deepEqual(classification, REFERENCE.map((row) => [row.id, row.kind, row.decision, row.conflictCode]), 'per-row classification against the real CRM');
      const outcome = { ALL: { total: all.total, requests: all.requests } };
      const sizes = { PERSON: 25, COMPANY: 25, DUPLICATE: 1, LINKED: 2, CONFLICT: 3, NEEDS_PICK: 50 };
      for (const [filter, pageSize] of Object.entries(sizes)) {
        const expected = expectedFor(filter).map((row) => row.id);
        const actual = await collect(connectionId, filter, { pageSize });
        assert.equal(actual.total, expected.length, `${filter} total`);
        assert.deepEqual(actual.ids, expected, `${filter} ids in order`);
        outcome[filter] = { total: actual.total, requests: actual.requests, pageSize };
      }
      outcome.conflictIds = expectedFor('CONFLICT').map((row) => `${row.id}:${row.conflictCode}`);
      outcome.unfilteredPositionsOfConflicts = expectedFor('CONFLICT').map((row) => REFERENCE.indexOf(row) + 1);
      return outcome;
    });

    await runCheck('CSF-03-numbered-pages-search-empty-and-cursors', async () => {
      const snapshotId = (await page(connectionId, {})).page.snapshot.snapshotId;
      const expected = expectedFor('CONFLICT').map((row) => row.id);
      const numbered = [];
      for (const pageNumber of [1, 2, 3]) {
        const response = await page(connectionId, { statusFilter: 'CONFLICT', pageSize: 3, pageNumber, snapshotId }, 'CONFLICT/numbered');
        numbered.push({ pageNumber: response.page.pageNumber, ids: response.page.rows.map((row) => row.externalPartyId), hasNextPage: response.page.hasNextPage });
      }
      assert.deepEqual(numbered.flatMap((entry) => entry.ids), expected, 'noncontiguous matches, exact across numbered pages');
      assert.deepEqual(numbered.map((entry) => [entry.pageNumber, entry.hasNextPage]), [[1, true], [2, true], [3, false]]);
      const beyond = await page(connectionId, { statusFilter: 'CONFLICT', pageSize: 3, pageNumber: 40, snapshotId });
      assert.deepEqual([beyond.page.pageNumber, beyond.page.rows.map((row) => row.externalPartyId)], [1, expected.slice(0, 3)]);
      const searchOne = await page(connectionId, { statusFilter: 'CONFLICT', search: partyName(NAME_CLASH) });
      assert.deepEqual([searchOne.page.totalKnown, searchOne.page.rows.map((row) => [row.externalPartyId, row.conflictCode])], [1, [[externalId(NAME_CLASH), 'AMBIGUOUS_NAME']]]);
      const emptyCombination = await page(connectionId, { statusFilter: 'DUPLICATE', search: partyName(NAME_CLASH) });
      assert.deepEqual([emptyCombination.page.totalKnown, emptyCombination.page.rows.length, emptyCombination.page.hasNextPage], [0, 0, false]);
      const unfiltered = await page(connectionId, { pageSize: 3 });
      const fromForeignFilter = await page(connectionId, { statusFilter: 'CONFLICT', pageSize: 3, cursor: unfiltered.page.nextCursor });
      assert.deepEqual(fromForeignFilter.page.rows.map((row) => row.externalPartyId), expected.slice(0, 3), 'an unfiltered cursor restarts the filtered list');
      return { numbered, beyondResetTo: beyond.page.pageNumber, searchOne: searchOne.page.totalKnown, emptyCombination: emptyCombination.page.totalKnown,
        crossFilterCursor: 'restarts at the first matching row' };
    });

    await runCheck('CSF-04-refusals', async () => {
      const invalid = await page(connectionId, { statusFilter: 'BOGUS' });
      const invalidType = await page(connectionId, { statusFilter: 42 });
      const itemFilterOnParties = await page(connectionId, { statusFilter: 'NEEDS_ACTION' });
      const limitedUser = await call(limited, { action: 'accounting-import-preview-parties-page', connectionId, search: '', cursor: null, pageSize: 25, statusFilter: 'CONFLICT' });
      const foreignConnection = sql(`SELECT id FROM ${table('_accountingConnection', FOREIGN_SCHEMA)} WHERE "deletedAt" IS NULL ORDER BY id LIMIT 1`);
      assert.ok(isUuid(foreignConnection), 'a connection of another workspace exists');
      const foreign = await page(foreignConnection, { statusFilter: 'CONFLICT' });
      assert.equal(invalid.code, 'INVALID_INPUT');
      assert.equal(invalidType.code, 'INVALID_INPUT');
      assert.equal(itemFilterOnParties.code, 'INVALID_INPUT');
      assert.equal(limitedUser.success, false, 'limited user: ' + JSON.stringify(limitedUser).slice(0, 200));
      assert.equal(foreign.success, false, 'foreign connection: ' + JSON.stringify(foreign).slice(0, 200));
      for (const response of [invalid, itemFilterOnParties, limitedUser, foreign]) assert.equal(JSON.stringify(response).includes(TAG), false, 'a refusal carries no rows');
      return { invalidStatus: codeOf(invalid), invalidType: codeOf(invalidType), itemFilterOnParties: codeOf(itemFilterOnParties), invalidMessage: invalid.message ?? null,
        limitedUser: codeOf(limitedUser), foreignWorkspaceConnection: codeOf(foreign) };
    });

    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const network = { requests: 0, responseBytes: 0, largestResponse: 0, actions: {}, filtersSent: {} };
    const openGrid = async () => {
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const postData = request.postData() ?? '';
        if (request.method() !== 'POST' || !postData.includes(OWNER_DEFAULT_CONN)) return route.continue();
        const action = /"action":"([^"]+)"/.exec(postData)?.[1] ?? 'unknown';
        // Only reads are redirected; anything else for the owner's connection is refused here.
        if (!action.startsWith('accounting-import-preview')) return route.continue();
        const response = await route.fetch({ postData: postData.replaceAll(OWNER_DEFAULT_CONN, connectionId) });
        const body = (await response.text()).replaceAll(connectionId, OWNER_DEFAULT_CONN);
        network.requests += 1;
        network.responseBytes += Buffer.byteLength(body);
        network.largestResponse = Math.max(network.largestResponse, Buffer.byteLength(body));
        network.actions[action] = (network.actions[action] ?? 0) + 1;
        const filter = /"statusFilter":"([^"]+)"/.exec(postData)?.[1] ?? 'ALL';
        if (action === 'accounting-import-preview-parties-page') network.filtersSent[filter] = (network.filtersSent[filter] ?? 0) + 1;
        return route.fulfill({ response, body });
      });
      const view = await context.newPage();
      activePage = view;
      view.setDefaultTimeout(30000);
      await view.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const tab = view.locator('.acct-rail button').filter({ hasText: 'مشتریان' }).first();
      await tab.waitFor({ state: 'visible', timeout: 90000 });
      await tab.click();
      await view.waitForFunction((tag) => document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`).length > 0, TAG, { timeout: 120000 });
      const pager = view.locator('.acct-numbered-pagination').first();
      const rowBoxes = () => view.locator(`input[type=checkbox][aria-label^="انتخاب ${TAG}"]`);
      const visibleNames = async () => (await rowBoxes().evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-label')))).map((label) => label.replace('انتخاب ', ''));
      const positionText = async () => latin(await pager.locator('.pagination-count').innerText({ timeout: 2000 }));
      const waitPosition = async (pattern) => {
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
        await view.getByPlaceholder('نام، کد ملی یا شناسه').first().fill(text);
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
      return { context, view, pager, visibleNames, waitPosition, waitNames, filterButton, chooseFilter, submitSearch, step };
    };

    await runCheck('CSF-05-browser-filters-pages-empty-selection-rapid', async () => {
      const grid = await openGrid();
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${COUNT} رکورد$`));
      const conflicts = expectedFor('CONFLICT');
      await grid.chooseFilter('CONFLICT');
      const conflictPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا ${conflicts.length} از ${conflicts.length} رکورد$`));
      await grid.waitNames(conflicts.map((row) => row.name));
      await grid.view.screenshot({ path: path.join(OUT_DIR, 'csf-conflict-whole-list.png') });
      const linked = expectedFor('LINKED');
      await grid.chooseFilter('LINKED');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${linked.length} از ${linked.length} رکورد$`));
      await grid.waitNames(linked.map((row) => row.name));
      const people = expectedFor('PERSON');
      await grid.chooseFilter('PERSON');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${people.length} رکورد$`));
      await grid.waitNames(people.slice(0, 25).map((row) => row.name));
      const second = await grid.step('صفحه بعدی');
      assert.deepEqual(second, people.slice(25, 50).map((row) => row.name));
      const lastPage = await grid.step('آخرین صفحه');
      const lastStart = Math.floor((people.length - 1) / 25) * 25;
      assert.deepEqual(lastPage, people.slice(lastStart).map((row) => row.name));
      const lastPosition = await grid.waitPosition(new RegExp(`^نمایش ${lastStart + 1} تا ${people.length} از ${people.length} رکورد$`));

      // A filter change from a deep page starts again at page one.
      await grid.chooseFilter('COMPANY');
      const companies = expectedFor('COMPANY');
      const resetPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${companies.length} رکورد$`));

      // Search + filter, the empty combination, then clearing both.
      await grid.chooseFilter('DUPLICATE');
      await grid.submitSearch(partyName(NAME_CLASH));
      const emptyText = latin(await grid.view.getByText(`مشتری‌ای با وضعیت «شناسهٔ تکراری» و «${partyName(NAME_CLASH)}» پیدا نشد`).first().innerText());
      await grid.chooseFilter('CONFLICT');
      await grid.waitPosition(/^نمایش 1 تا 1 از 1 رکورد$/);
      await grid.waitNames([partyName(NAME_CLASH)]);
      await grid.submitSearch('');
      await grid.chooseFilter('ALL');
      const clearedPosition = await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${COUNT} رکورد$`));

      // A selection the grid no longer shows is dropped on a filter change.
      await grid.view.getByRole('checkbox', { name: `انتخاب ${partyName(1)}`, exact: true }).click();
      await grid.view.getByRole('button', { name: 'دریافت انتخاب‌شده‌ها (۱)', exact: true }).waitFor({ state: 'visible' });
      await grid.chooseFilter('LINKED');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${linked.length} از ${linked.length} رکورد$`));
      await grid.view.getByRole('button', { name: 'دریافت همه از حسابداری', exact: true }).waitFor({ state: 'visible' });

      // Rapid changes: only the last choice may paint the grid.
      const sentBefore = { ...network.filtersSent };
      for (const filter of ['PERSON', 'CONFLICT', 'COMPANY', 'LINKED', 'DUPLICATE']) await grid.filterButton(filter).click({ noWaitAfter: true });
      await grid.view.waitForFunction((label) => [...document.querySelectorAll('button[aria-pressed="true"]')].some((node) => node.textContent.trim() === label), LABELS.DUPLICATE);
      const duplicates = expectedFor('DUPLICATE');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا ${duplicates.length} از ${duplicates.length} رکورد$`));
      await sleep(3000);
      assert.deepEqual(await grid.visibleNames(), duplicates.map((row) => row.name), 'a late response for an earlier filter did not overwrite the grid');
      const rapidRequests = Object.fromEntries(Object.entries(network.filtersSent).map(([key, value]) => [key, value - (sentBefore[key] ?? 0)]));
      for (const filter of ['CONFLICT', 'LINKED', 'PERSON', 'COMPANY', 'DUPLICATE']) assert.ok((network.filtersSent[filter] ?? 0) > 0, `the grid asks the server for ${filter}`);
      assert.ok((rapidRequests.DUPLICATE ?? 0) > 0, 'the last rapid choice reached the server');
      const heap = await grid.view.evaluate(() => performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize } : null);
      const domNodes = await grid.view.evaluate(() => document.getElementsByTagName('*').length);
      assert.ok(network.largestResponse < 2_000_000, 'bounded grid responses: ' + network.largestResponse);
      await grid.context.close();
      activePage = null;
      return { conflictPosition, lastPosition, resetPosition, emptyText, clearedPosition, hiddenSelection: 'dropped on filter change', rapidRequests, network: { ...network }, heap, domNodes };
    });

    await runCheck('CSF-06-large-whole-list-server-and-browser', async () => {
      const count = COUNT + BROAD_EXTRA;
      seedKv(connectionId, { items: [], parties: vendorParties(count, STALE_LINK), nextDocumentNumber: 900 });
      const refreshed = await page(connectionId, { refresh: true });
      assert.equal(refreshed.success, true, JSON.stringify(refreshed).slice(0, 300));
      assert.equal(refreshed.page.totalKnown, count);
      const snapshotId = refreshed.page.snapshot.snapshotId;
      const reference = Array.from({ length: count }, (_, index) => referenceRow(index));
      const conflicts = reference.filter(FILTER_MATCH.CONFLICT);
      const needsPick = reference.filter(FILTER_MATCH.NEEDS_PICK);
      const broad = await page(connectionId, { statusFilter: 'CONFLICT', pageSize: 25 }, 'CONFLICT/large');
      assert.equal(broad.success, true, JSON.stringify(broad).slice(0, 300));
      assert.equal(broad.page.totalKnown, conflicts.length);
      assert.deepEqual(broad.page.rows.map((row) => row.externalPartyId), conflicts.map((row) => row.id));
      assert.ok(broad.page.rows.some((row) => row.externalPartyId === externalId(2477)), 'conflict beyond 500 is included');
      const first = await page(connectionId, { statusFilter: 'NEEDS_PICK', pageSize: 25 }, 'NEEDS_PICK/large-first');
      assert.equal(first.success, true, JSON.stringify(first).slice(0, 300));
      assert.equal(first.page.totalKnown, needsPick.length);
      assert.deepEqual(first.page.rows.map((row) => row.externalPartyId), needsPick.slice(0, 25).map((row) => row.id));
      const lastNumber = Math.ceil(needsPick.length / 25);
      const lastStart = (lastNumber - 1) * 25;
      const last = await page(connectionId, { statusFilter: 'NEEDS_PICK', pageSize: 25, pageNumber: lastNumber, snapshotId }, 'NEEDS_PICK/large-last');
      assert.equal(last.success, true, JSON.stringify(last).slice(0, 300));
      assert.deepEqual([last.page.totalKnown, last.page.hasNextPage, last.page.pageNumber], [needsPick.length, false, lastNumber]);
      assert.deepEqual(last.page.rows.map((row) => row.externalPartyId), needsPick.slice(lastStart).map((row) => row.id));
      const narrowed = await page(connectionId, { statusFilter: 'CONFLICT', search: partyName(2477) });
      assert.equal(narrowed.success, true);
      assert.deepEqual(narrowed.page.rows.map((row) => row.externalPartyId), [externalId(2477)]);
      const grid = await openGrid();
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${count} رکورد$`));
      await grid.chooseFilter('NEEDS_PICK');
      await grid.waitPosition(new RegExp(`^نمایش 1 تا 25 از ${needsPick.length} رکورد$`));
      await grid.waitNames(needsPick.slice(0, 25).map((row) => row.name));
      await grid.step('آخرین صفحه');
      await grid.waitPosition(new RegExp(`^نمایش ${lastStart + 1} تا ${needsPick.length} از ${needsPick.length} رکورد$`));
      await grid.waitNames(needsPick.slice(lastStart).map((row) => row.name));
      await grid.view.screenshot({ path: path.join(OUT_DIR, `csf-large-last-page-${STAMP}.png`) });
      await grid.context.close();
      activePage = null;
      seedKv(connectionId, { items: [], parties: vendorParties(COUNT, STALE_LINK), nextDocumentNumber: 900 });
      assert.equal((await page(connectionId, { refresh: true })).page.totalKnown, COUNT, 'fixture restored');
      return { customers: count, conflicts: conflicts.length, needsPick: needsPick.length, lastPage: lastNumber, narrowedBySearch: 1, timings: [broad.page.timings, first.page.timings, last.page.timings] };
    });

    await runCheck('CSF-06b-large-response-time-and-size', async () => {
      const count = COUNT + BROAD_EXTRA;
      seedKv(connectionId, { items: [], parties: vendorParties(count, STALE_LINK), nextDocumentNumber: 900 });
      try {
        const refreshed = await page(connectionId, { refresh: true });
        assert.equal(refreshed.page?.totalKnown, count, JSON.stringify(refreshed).slice(0, 300));
        const reference = Array.from({ length: count }, (_, index) => referenceRow(index));
        const start = timings.length;
        const problems = [];
        const serverTimings = {};
        for (let round = 0; round < 5; round += 1) {
          for (const filter of ['ALL', 'CONFLICT', 'NEEDS_PICK', 'LINKED']) {
            const response = await page(connectionId, filter === 'ALL' ? { pageSize: 25 } : { statusFilter: filter, pageSize: 25 }, `${filter}/large-timed`);
            const expected = reference.filter(FILTER_MATCH[filter]).length;
            if (response.success !== true) problems.push({ round, filter, code: codeOf(response) });
            else if (response.page.totalKnown !== expected || response.page.rows.length !== Math.min(25, expected)) problems.push({ round, filter, total: response.page.totalKnown, expected });
            else serverTimings[filter] = response.page.timings ?? null;
          }
        }
        assert.deepEqual(problems, [], 'every timed request on the large list is complete and exact');
        const byLabel = {};
        for (const entry of timings.slice(start)) (byLabel[entry.label.split('/')[0]] ??= []).push(entry);
        const summary = Object.fromEntries(Object.entries(byLabel).map(([key, entries]) => [key, {
          requests: entries.length, p50Ms: percentile(entries.map((entry) => entry.ms), 0.5), p95Ms: percentile(entries.map((entry) => entry.ms), 0.95),
          maxBytes: Math.max(...entries.map((entry) => entry.bytes)) }]));
        for (const [key, value] of Object.entries(summary)) assert.ok(value.maxBytes < 200_000, `${key} page response is bounded: ${value.maxBytes}`);
        return { customers: count, summary, serverTimings };
      } finally {
        seedKv(connectionId, { items: [], parties: vendorParties(COUNT, STALE_LINK), nextDocumentNumber: 900 });
        await page(connectionId, { refresh: true });
      }
    });

    await runCheck('CSF-07-response-time-and-size', async () => {
      const refusals = [];
      timings.length = 0;
      for (let round = 0; round < 5; round += 1) {
        for (const filter of ['ALL', 'PERSON', 'CONFLICT', 'NEEDS_PICK', 'LINKED']) {
          const response = await page(connectionId, filter === 'ALL' ? { pageSize: 25 } : { statusFilter: filter, pageSize: 25 }, `${filter}/timed`);
          if (response.success !== true) refusals.push({ round, filter, code: codeOf(response) });
        }
      }
      assert.deepEqual(refusals, [], 'timed requests refused');
      const byLabel = {};
      for (const entry of timings) (byLabel[entry.label.split('/')[0]] ??= []).push(entry);
      const summary = Object.fromEntries(Object.entries(byLabel).map(([key, entries]) => [key, {
        requests: entries.length, p50Ms: percentile(entries.map((entry) => entry.ms), 0.5), p95Ms: percentile(entries.map((entry) => entry.ms), 0.95),
        maxBytes: Math.max(...entries.map((entry) => entry.bytes)) }]));
      const samples = {};
      for (const filter of ['CONFLICT', 'NEEDS_PICK', 'LINKED']) samples[filter] = (await page(connectionId, { statusFilter: filter, pageSize: 25 })).page?.timings ?? null;
      for (const [key, value] of Object.entries(summary)) assert.ok(value.maxBytes < 200_000, `${key} page response is bounded: ${value.maxBytes}`);
      return { summary, serverTimings: samples };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    await sleep(2000);
    const timelineTargets = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
    const connectionId = isUuid(fixtures.connectionId) ? lit(fixtures.connectionId) : null;
    const linkedParties = connectionId ? lines(sql(`SELECT "internalPartyId" FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${connectionId} AND "internalPartyId" IS NOT NULL`)) : [];
    const people = [...new Set([...lines(sql(`SELECT id FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`)),
      ...linkedParties.filter((id) => sql(`SELECT count(*) FROM ${table('person')} WHERE id = ${lit(id)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`) === '1')])].filter(isUuid);
    const companies = [...new Set([...lines(sql(`SELECT id FROM ${table('company')} WHERE name LIKE ${lit(TAG + '%')} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`)),
      ...linkedParties.filter((id) => sql(`SELECT count(*) FROM ${table('company')} WHERE id = ${lit(id)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`) === '1')])].filter(isUuid);
    const linkIds = connectionId ? lines(sql(`SELECT id FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${connectionId} UNION ALL SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${connectionId}`)) : [];
    const everyId = [...people, ...companies, ...linkIds, fixtures.connectionId].filter(isUuid);
    if (everyId.length) {
      const idArray = `array[${everyId.map(lit).join(',')}]::uuid[]`;
      cleanup.timeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
        AND ("linkedRecordId" = ANY(${idArray}) OR ${timelineTargets.map((column) => `"${column}" = ANY(${idArray})`).join(' OR ')}) RETURNING id`)).length;
    }
    if (connectionId) {
      cleanup.partyLinks = lines(sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${connectionId} RETURNING id`)).length;
      cleanup.operations = lines(sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${connectionId} RETURNING id`)).length;
      sql(`DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${connectionId}; DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${connectionId};`);
      cleanup.connection = lines(sql(`DELETE FROM ${table('_accountingConnection')} WHERE id = ${connectionId} RETURNING id`)).length;
      cleanup.mockState = lines(sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(fixtures.connectionId))} RETURNING id`)).length;
      cleanup.snapshotRows = lines(sql(`DELETE FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND key <> 'acct-snap:index' AND position(${lit(fixtures.connectionId)} IN key) > 0 RETURNING id`)).length;
      sql(`UPDATE core."keyValuePair" SET value = value - (SELECT array_agg(k) FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${connectionId})
        WHERE key = 'acct-snap:index' AND EXISTS (SELECT 1 FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${connectionId})`);
      cleanup.snapshotLeft = sql(`SELECT count(*) FROM core."keyValuePair" WHERE position(${lit(fixtures.connectionId)} IN key) > 0 OR (key = 'acct-snap:index' AND value::text LIKE ${lit('%' + fixtures.connectionId + '%')})`);
    }
    if (people.length) cleanup.people = lines(sql(`DELETE FROM ${table('person')} WHERE id IN (${people.map(lit).join(',')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    if (companies.length) cleanup.companies = lines(sql(`DELETE FROM ${table('company')} WHERE id IN (${companies.map(lit).join(',')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    await sleep(2000);
    // Orphans have no target IDs proving fixture ownership. Report them, never delete them by time alone.
    cleanup.orphanTimeline = Number(sql(`SELECT count(*) FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
      AND "linkedRecordId" IS NULL AND ${timelineTargets.map((column) => `"${column}" IS NULL`).join(' AND ')}`));
    const after = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    cleanup.ownerDigestsUnchanged = JSON.stringify(after) === JSON.stringify(before);
    cleanup.rowCountsRestored = JSON.stringify(countsAfter) === JSON.stringify(countsBefore);
    results['CSF-08-zero-residue-and-owner-preservation'] = cleanup.ownerDigestsUnchanged && cleanup.rowCountsRestored && cleanup.orphanTimeline === 0 && (cleanup.snapshotLeft ?? '0') === '0'
      ? { status: 'PASS', detail: cleanup }
      : { status: 'FAIL', detail: { cleanup, before, after, countsBefore, countsAfter } };
    console.log(results['CSF-08-zero-residue-and-owner-preservation'].status, 'CSF-08-zero-residue-and-owner-preservation');
    const statuses = Object.entries(results).filter(([key]) => key.startsWith('CSF-')).map(([, value]) => value.status);
    results.summary = { pass: statuses.filter((status) => status === 'PASS').length, fail: statuses.filter((status) => status === 'FAIL').length };
    fs.writeFileSync(path.join(OUT_DIR, `customer-status-filter-${STAMP}.json`), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
    console.log('SUMMARY', JSON.stringify(results.summary));
    process.exitCode = results.summary.fail === 0 ? 0 : 1;
  }
})().catch((error) => {
  console.error('FATAL', String(error?.stack || error).slice(0, 1200));
  process.exitCode = 1;
});

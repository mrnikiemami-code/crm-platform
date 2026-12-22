#!/usr/bin/env node
// Final internal closeout: T06 UI residuals 1-5 in one real :3001 browser run.
//   1. 360px RTL draft form opens and its essential controls are usable.
//   2. A real customer price-group suggestion is shown, never auto-applied; explicit decline and accept.
//   3. Unavailable price and a list that becomes unavailable between preview and confirm are refused
//      in Persian; cancel keeps the draft; a later issue on a deactivated list seals nothing.
//   4. Same-session list transition -> UI save -> UI issue, with the TAX_1000 owner example vector
//      checked at UI request, persisted draft and sealed revision.
//   5. Filtered catalog picker second page: exact ids, no duplicates or gaps.
// Fixture-only: tagged rows, one isolated Mock connection; all removed and the issue counter restored.
// The customer price-list lookup is pointed at the fixture connection (the owner default stays untouched).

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
const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const ADMIN_AUTH = process.env.FINAL_ADMIN_AUTH || path.join(os.tmpdir(), 'a18-admin-auth.json');
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const SEQUENCE_SCOPE = 'QUOTATION:1405';
const PRICE_GROUP = '7';
const FILTER_COUNT = 130;

const ROOT = path.resolve(__dirname, '../../../../..');
const STAMP = String(Date.now());
const TAG = `T06R${STAMP.slice(-6)}`;
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t19/final-closeout');
fs.mkdirSync(OUT_DIR, { recursive: true });

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };
const lines = (raw) => raw.split('\n').filter(Boolean);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 400), httpStatus: response.status }; }
};
const graphql = async (token, query, variables = {}) => {
  const response = await fetch(`${API}/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) });
  return response.json();
};
const codeOf = (response) => response?.success === false ? (response.code ?? 'REFUSED') : response?.success === true ? 'OK' : JSON.stringify(response).slice(0, 160);

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t06r-failure-${id}.png`), fullPage: true }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const variableDigest = () => sql(`SELECT md5(coalesce(string_agg(v.key || ':' || coalesce(v.value, '') || ':' || v."updatedAt"::text, ',' ORDER BY v.id), ''))
  FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId" WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before), quotationLines: digest('_quotationLine', before), revisions: digest('_quotationRevision', before),
    catalogItems: digest('_catalogItem', before), persons: digest('person', before), companies: digest('company', before),
    connections: digest('_accountingConnection', before), partyLinks: digest('_accountingPartyLink', before),
    itemLinks: digest('_accountingItemLink', before), syncOperations: digest('_accountingSyncOperation', before),
    priceLists: digest('_priceList', before), prices: digest('_price', before), priceListVersions: digest('_priceListVersion', before),
    roundingRules: digest('_roundingRule'), variables: variableDigest(),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
  };
};
const COUNTED = ['person', 'company', '_catalogItem', '_accountingItemLink', '_accountingPartyLink', '_accountingSyncOperation', '_accountingConnection',
  '_quotation', '_quotationLine', '_quotationRevision', '_priceList', '_price', '_priceListVersion'];
const rowCounts = () => Object.fromEntries(COUNTED.map((name) => [name, sql(`SELECT count(*) FROM ${table(name)}`)]));

const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const seedKv = (connectionId, value) => {
  sql(`INSERT INTO core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
    SELECT gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey(connectionId))}, ${lit(JSON.stringify(value))}::jsonb, type, now(), now()
    FROM core."keyValuePair" WHERE key = ${lit(mockKey(RIAL_MOCK))}`);
  assert.ok(isUuid(sql(`SELECT id FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`)), 'mock fixture state not seeded');
};
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };
const seed6 = String(Number(STAMP) % 1000000).padStart(6, '0');
const partyCode = String(73000000 + (Number(STAMP) % 90000) * 10);

// ---------- quotation payloads (TAX_1000 = 6% tax + 4% duty) ----------
const exact = (value) => `${value}.000000`;
const taxLine = ({ itemId, name, sortOrder, price, ratePct }) => {
  const discount = (price * BigInt(ratePct)) / 100n;
  const net = price - discount;
  const tax = net / 10n;
  return { name, kind: 'PRODUCT', description: null, unit: 'عدد', unitRecordId: UNIT_RECORD_ID, quantityExact: '1.000000', unitPriceExact: exact(price),
    grossExact: exact(price), discountExact: exact(discount), discountKind: 'RATE', discountInputExact: `${ratePct}.000000`, documentDiscountExact: '0.000000',
    taxExact: exact(tax), totalExact: exact(net + tax), itemId, sortOrder, taxPolicy: 'TAX_1000', taxRateBasisPoints: '600', dutyRateBasisPoints: '400',
    priceSourceKind: 'BASE', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null, _net: net, _tax: tax, _discount: discount };
};
const draftPayload = (name, personId, specs) => {
  const rows = specs.map((spec, sortOrder) => taxLine({ ...spec, sortOrder }));
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0n);
  const gross = rows.reduce((total, row) => total + BigInt(row.unitPriceExact.split('.')[0]), 0n);
  const net = sum('_net');
  const tax = sum('_tax');
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: { name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', paymentTerms: null, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', documentDiscountExact: '0.000000', expiresAt: null, paymentDueDate: null, deliveryTerms: null, documentNotes: null,
      sellerWorkspaceMemberId: null, visitorName: null, issuerLegalName: `شرکت آزمایشی ${TAG}`, taxPolicy: 'TAX_1000', taxRateBasisPoints: '600',
      dutyRateBasisPoints: '400', grossExact: exact(gross), lineDiscountExact: exact(sum('_discount')), netExact: exact(net), taxExact: exact(tax),
      dutyExact: exact((net * 4n) / 100n), roundingExact: '0.000000', totalExact: exact(net + tax), preRoundTotalExact: exact(net + tax),
      roundingStepRials: '1', roundingRuleCode: 'NO_COMMERCIAL_ROUNDING', roundingRuleName: 'بدون رند کردن', roundingRuleRecordId: null },
    lines: rows.map(({ _net, _tax, _discount, ...row }) => row),
  };
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const beforeDigests = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} AND "workspaceId" = (SELECT id FROM core.workspace WHERE "databaseSchema" = ${lit(SCHEMA)})`);
  const fixtures = { connection: null, quotations: [], issued: 0, priceLists: [], itemIds: new Set() };
  let browser = null;
  console.log('BEFORE', JSON.stringify({ installed, sequenceBefore }));
  assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');

  const createItem = async (label, sku, basePrice) => {
    const body = await graphql(admin, 'mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id } }', { data: {
      name: `${TAG} ${label}`, sku, kind: 'PRODUCT', unit: 'عدد', unitRecordId: UNIT_RECORD_ID, isActive: true,
      ...(basePrice ? { basePriceExact: String(basePrice), basePriceCurrencyCode: 'IRR' } : {}) } });
    const id = body.data?.createCatalogItem?.id;
    assert.ok(isUuid(id), 'createCatalogItem failed: ' + JSON.stringify(body).slice(0, 400));
    fixtures.itemIds.add(id);
    return id;
  };
  const createPublishedList = async (label, code, rows) => {
    const created = await graphql(admin, 'mutation($data: PriceListCreateInput!) { createPriceList(data: $data) { id name } }',
      { data: { name: `${TAG} ${label}`, code, currencyCode: 'IRR', isDefault: false, isActive: true } });
    const listId = created.data?.createPriceList?.id;
    assert.ok(isUuid(listId), 'price list: ' + JSON.stringify(created).slice(0, 300));
    fixtures.priceLists.push(listId);
    let workspace = await call(admin, { action: 'price-list-workspace', priceListId: listId });
    let versionId = workspace.currentVersionId;
    if (!versionId) {
      await call(admin, { action: 'price-list-version-create', priceListId: listId, copyFromVersionId: null, mode: 'empty' });
      versionId = sql(`SELECT id FROM ${table('_priceListVersion')} WHERE "priceListId" = ${lit(listId)} AND state = 'DRAFT' AND "deletedAt" IS NULL`);
    }
    workspace = await call(admin, { action: 'price-list-workspace', priceListId: listId, versionId });
    const expectedUpdatedAt = (workspace.versions || []).find((row) => row.id === versionId)?.updatedAt;
    const saved = await call(admin, { action: 'price-list-version-save', priceListId: listId, versionId, expectedUpdatedAt, rows });
    assert.equal(saved.success, true, 'version save: ' + JSON.stringify(saved).slice(0, 300));
    const savedAt = ((await call(admin, { action: 'price-list-workspace', priceListId: listId, versionId })).versions || []).find((row) => row.id === versionId)?.updatedAt;
    const published = await call(admin, { action: 'price-list-version-publish', priceListId: listId, versionId, expectedUpdatedAt: savedAt,
      effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: null, confirmTransition: true });
    assert.equal(published.success, true, 'publish: ' + JSON.stringify(published).slice(0, 300));
    return { id: listId, name: created.data.createPriceList.name };
  };
  const setListActive = async (listId, isActive) => {
    const body = await graphql(admin, 'mutation($id: UUID!, $data: PriceListUpdateInput!) { updatePriceList(id: $id, data: $data) { id isActive } }', { id: listId, data: { isActive } });
    assert.equal(body.data?.updatePriceList?.isActive, isActive, 'list activation: ' + JSON.stringify(body).slice(0, 300));
  };
  const saveDraft = async (payload) => {
    const draft = await call(admin, payload);
    if (draft.quotationId) fixtures.quotations.push(draft.quotationId);
    assert.equal(draft.success, true, 'draft save failed: ' + JSON.stringify(draft).slice(0, 500));
    return draft;
  };
  const readDoc = (quotationId) => json(`SELECT json_build_object('version', version, 'status', status, 'list', "selectedPriceListId", 'total', "totalExact"::text,
    'tax', "taxExact"::text, 'duty', "dutyExact"::text, 'discount', "lineDiscountExact"::text, 'net', "netExact"::text,
    'lines', (SELECT json_agg(json_build_object('item', "itemId", 'source', "priceSourceKind", 'price', "unitPriceExact"::text, 'list', "selectedPriceListId",
      'priceId', "selectedPriceId", 'total', "totalExact"::text) ORDER BY "sortOrder") FROM ${table('_quotationLine')} WHERE "quotationId" = q.id AND "deletedAt" IS NULL))
    FROM ${table('_quotation')} q WHERE id = ${lit(quotationId)}`);

  const state = {};
  try {
    // ---------- fixtures ----------
    const saved = await call(admin, { action: 'accounting-connection-save', name: `${TAG} اتصال`, adapterId: 'mock', settings: MOCK_SETTINGS });
    fixtures.connection = (saved.connections || []).find((row) => row.name === `${TAG} اتصال`)?.recordId;
    assert.ok(isUuid(fixtures.connection), 'fixture connection: ' + JSON.stringify(saved).slice(0, 300));
    seedKv(fixtures.connection, { items: [], nextDocumentNumber: 900, parties: [{ externalPartyId: partyCode, code: partyCode, fullName: `${TAG} مشتری گروه`,
      partyType: 'PERSON', partyTypeEvidence: 'VENDOR_EXPLICIT', firstName: TAG, lastName: 'گروه', nationalCode: `7${seed6}001`, mobile: null, economicCode: null,
      remoteVersion: `${TAG}-p1`, sourceObservation: { version: '1', priceListId: PRICE_GROUP } }] });
    const parties = await call(admin, { action: 'accounting-import-preview-parties-page', connectionId: fixtures.connection, search: '', cursor: null, pageSize: 25, refresh: true });
    assert.equal(parties.page?.rows?.length, 1, 'fixture customer visible: ' + JSON.stringify(parties).slice(0, 300));
    const applied = await call(admin, { action: 'accounting-import-apply-parties', connectionId: fixtures.connection, allowRemoteVersionUpdate: false,
      selections: [{ externalPartyId: partyCode, createNew: true }] });
    assert.equal(applied.success, true, 'customer apply: ' + JSON.stringify(applied).slice(0, 400));
    const link = json(`SELECT json_build_object('person', "internalPartyId", 'profile', "sourceProfile") FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(fixtures.connection)} AND "deletedAt" IS NULL`);
    assert.ok(isUuid(link?.person), 'customer link created');
    assert.equal(JSON.parse(link.profile)?.sourceObservation?.priceListId, PRICE_GROUP, 'the vendor price group is observed on the link');
    state.person = link.person;

    state.itemA = await createItem('کالای الف', `${TAG}-A`, 8000000);
    state.itemB = await createItem('کالای ب', `${TAG}-B`, 700000);
    state.itemM = await createItem('کالای بدون قیمت فهرست', `${TAG}-M`, 500000);
    state.mapped = await createPublishedList('فهرست گروه', `M${seed6}`, [{ itemId: state.itemA, unitPriceExact: '7800000' }, { itemId: state.itemB, unitPriceExact: '620000' }]);
    state.wholesale = await createPublishedList('فهرست عمده', `W${seed6}`, [{ itemId: state.itemA, unitPriceExact: '7500000' }, { itemId: state.itemM, unitPriceExact: '450000' }]);
    const mapping = await call(admin, { action: 'accounting-connection-map-customer-price-group', connectionId: fixtures.connection, partyType: 'PERSON',
      internalPartyId: state.person, priceListId: state.mapped.id, expectedGroupId: PRICE_GROUP });
    assert.equal(mapping.success, true, 'price group mapping: ' + JSON.stringify(mapping).slice(0, 300));
    sql(`INSERT INTO ${table('_catalogItem')} (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceExact", "basePriceCurrencyCode",
        "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
      SELECT gen_random_uuid(), ${lit(TAG + ' فیلتر ')} || lpad(i::text, 3, '0'), 'PRODUCT', ${lit(TAG + '-F-')} || lpad(i::text, 3, '0'), 'عدد', ${lit(UNIT_RECORD_ID)}::uuid, true,
        ${Number(STAMP)}::float8 + i, 100000 + i, 'IRR', 'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now()
      FROM generate_series(0, ${FILTER_COUNT - 1}) AS i`);
    state.filterIds = new Set(lines(sql(`SELECT id FROM ${table('_catalogItem')} WHERE "createdByName" = ${lit(TAG)}`)));
    assert.equal(state.filterIds.size, FILTER_COUNT);

    const main = await saveDraft(draftPayload(`${TAG} اصلی`, state.person, [
      { itemId: state.itemA, name: `${TAG} کالای الف`, price: 8000000n, ratePct: 5 }, { itemId: state.itemB, name: `${TAG} کالای ب`, price: 700000n, ratePct: 10 }]));
    const side = await saveDraft(draftPayload(`${TAG} فرعی`, state.person, [
      { itemId: state.itemA, name: `${TAG} کالای الف`, price: 8000000n, ratePct: 0 }, { itemId: state.itemM, name: `${TAG} کالای بدون قیمت فهرست`, price: 500000n, ratePct: 0 }]));
    const picker = await saveDraft(draftPayload(`${TAG} انتخابگر`, state.person, [
      { itemId: state.itemB, name: `${TAG} کالای ب`, price: 700000n, ratePct: 0 }]));
    state.main = main.quotationId;
    state.side = side.quotationId;
    state.picker = picker.quotationId;

    // ---------- browser ----------
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
    const http = { saves: [], pickerPages: [], priceListLookups: 0 };
    await context.route('**/rest/quotation/actions', async (route) => {
      const request = route.request();
      let body = null;
      try { body = JSON.parse(request.postData() ?? ''); } catch { /* not JSON */ }
      if (request.method() !== 'POST' || body?.action !== 'accounting-connection-customer-price-list') return route.continue();
      http.priceListLookups += 1;
      return route.continue({ postData: JSON.stringify({ ...body, connectionId: fixtures.connection }) });
    });
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(30000);
    page.on('request', (request) => {
      if (!request.url().includes('/rest/quotation/actions') || request.method() !== 'POST') return;
      try { const body = request.postDataJSON(); if (body?.action === 'save-draft') http.saves.push(body); } catch { /* ignore */ }
    });
    page.on('response', async (response) => {
      if (!response.url().includes('/rest/quotation/actions') || response.request().method() !== 'POST') return;
      try {
        const body = response.request().postDataJSON();
        if (body?.action !== 'catalog-picker-page') return;
        const reply = await response.json();
        http.pickerPages.push({ search: body.search, afterCursor: body.afterCursor ?? null, ids: (reply.items || []).map((item) => item.id),
          hasNextPage: reply.hasNextPage, endCursor: reply.endCursor ?? null });
      } catch { /* ignore */ }
    });

    const openDraft = async (quotationId) => {
      await page.goto(`${BASE}/object/quotation/${quotationId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const tab = page.getByRole('tab', { name: 'پیش‌فاکتور', exact: true });
      const form = page.locator('.qd-form').filter({ visible: true });
      await Promise.race([form.waitFor({ state: 'visible', timeout: 90000 }), tab.waitFor({ state: 'visible', timeout: 90000 })]);
      if (await tab.isVisible().catch(() => false)) await tab.click();
      await form.waitFor({ state: 'visible', timeout: 90000 });
      const select = form.locator('select').filter({ has: page.locator('option[value=""]', { hasText: 'قیمت پایه — بدون فهرست' }) });
      await select.waitFor({ state: 'visible' });
      await page.waitForFunction(() => {
        const node = [...document.querySelectorAll('.qd-form select')].find((element) => [...element.options].some((option) => option.value === '' && option.textContent.includes('قیمت پایه')));
        return node && !node.disabled && node.options.length > 1;
      }, null, { timeout: 60000 });
      return { form, select, save: form.getByRole('button', { name: 'ذخیره تغییرات', exact: true }), preview: form.locator('section[aria-label="پیش‌نمایش تغییر فهرست قیمت"]') };
    };
    const priceInputs = (form) => form.locator('input').evaluateAll((inputs) => inputs.map((input) => input.value).filter((value) => /\d{3}/.test(value.replace(/[۰-۹]/g, '0'))));
    const saveInUi = async (draft) => {
      const responsePromise = page.waitForResponse((response) => response.url().includes('/rest/quotation/actions') && response.request().method() === 'POST'
        && response.request().postDataJSON()?.action === 'save-draft', { timeout: 60000 });
      await draft.save.click();
      return (await responsePromise).json();
    };

    await runCheck('T06R-1-form-at-360px-rtl', async () => {
      await page.setViewportSize({ width: 360, height: 780 });
      const draft = await openDraft(state.side);
      const metrics = await page.evaluate(() => {
        const form = document.querySelector('.qd-form');
        const select = [...form.querySelectorAll('select')].find((element) => [...element.options].some((option) => option.textContent.includes('قیمت پایه')));
        select.scrollIntoView({ block: 'center' });
        const box = select.getBoundingClientRect();
        const topAtSelect = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        const formBox = form.getBoundingClientRect();
        return { dir: getComputedStyle(form).direction, formWidth: Math.round(formBox.width), viewport: window.innerWidth,
          formOverflowsViewport: formBox.right > window.innerWidth + 1 || formBox.left < -1,
          selectReachable: topAtSelect === select || select.contains(topAtSelect), selectWithinViewport: box.left >= -1 && box.right <= window.innerWidth + 1 };
      });
      assert.equal(metrics.dir, 'rtl');
      assert.ok(!metrics.formOverflowsViewport, 'form fits the 360px viewport: ' + JSON.stringify(metrics));
      assert.ok(metrics.selectReachable && metrics.selectWithinViewport, 'price-list control is not covered: ' + JSON.stringify(metrics));
      await draft.select.selectOption({ value: state.wholesale.id });
      await draft.preview.waitFor({ state: 'visible' });
      const confirm = draft.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true });
      const previewFits = await draft.preview.evaluate((node) => { const box = node.getBoundingClientRect(); return box.left >= -1 && box.right <= window.innerWidth + 1; });
      assert.ok(previewFits, 'transition preview fits at 360px');
      assert.ok(await confirm.isEnabled(), 'confirm reachable at 360px');
      await draft.preview.getByRole('button', { name: 'لغو', exact: true }).click();
      await draft.preview.waitFor({ state: 'hidden' });
      const addLine = draft.form.getByRole('button', { name: '+ افزودن ردیف' }).first();
      await addLine.scrollIntoViewIfNeeded();
      assert.ok(await addLine.isEnabled(), 'add-line reachable');
      assert.ok(await draft.save.isVisible(), 'save reachable');
      await page.screenshot({ path: path.join(OUT_DIR, 't06r-360-form.png'), fullPage: true });
      assert.equal(await draft.select.inputValue(), '', 'cancel restored the base selection');
      assert.equal(readDoc(state.side).version, side.version, 'nothing saved');
      await page.setViewportSize({ width: 1440, height: 900 });
      return metrics;
    });

    await runCheck('T06R-3-unavailable-and-stale-list-transitions', async () => {
      const before = readDoc(state.side);
      const draft = await openDraft(state.side);
      const pricesBefore = await priceInputs(draft.form);
      // Unavailable: the mapped list has no price for the third item.
      await draft.select.selectOption({ value: state.mapped.id });
      await draft.preview.waitFor({ state: 'visible' });
      const unavailableText = await draft.preview.innerText();
      assert.match(unavailableText, /قیمت معتبر در دسترس نیست/);
      assert.match(unavailableText, /تا تعیین قیمت معتبر همه کالاها، تغییر فهرست ممکن نیست/);
      assert.equal(await draft.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true }).isEnabled(), false, 'confirm disabled');
      await draft.preview.getByRole('button', { name: 'لغو', exact: true }).click();
      await draft.preview.waitFor({ state: 'hidden' });
      assert.equal(await draft.select.inputValue(), '');
      assert.deepEqual(await priceInputs(draft.form), pricesBefore, 'cancel keeps every line price');
      // Stale: the wholesale list is deactivated between preview and confirm.
      await draft.select.selectOption({ value: state.wholesale.id });
      await draft.preview.waitFor({ state: 'visible' });
      const staleText = await draft.preview.innerText();
      assert.ok(await draft.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true }).isEnabled(), 'preview was available');
      await setListActive(state.wholesale.id, false);
      const linesBefore = new Set((await draft.form.innerText()).split('\n').map((line) => line.trim()).filter(Boolean));
      await draft.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true }).click();
      let staleMessage = '';
      for (let attempt = 0; attempt < 300 && staleMessage === ''; attempt += 1) {
        await sleep(100);
        const added = (await draft.form.innerText()).split('\n').map((line) => line.trim())
          .filter((line) => line && !linesBefore.has(line) && /[\u0600-\u06FF]/.test(line) && !/در حال بررسی/.test(line));
        staleMessage = added.join(' | ');
      }
      assert.ok(staleMessage.length > 0, 'a Persian refusal is shown for the stale preview');
      assert.deepEqual(await priceInputs(draft.form), pricesBefore, 'stale confirmation applied no price');
      if (await draft.preview.isVisible()) {
        await draft.preview.getByRole('button', { name: 'لغو', exact: true }).click();
        await draft.preview.waitFor({ state: 'hidden' });
      }
      assert.equal(await draft.select.inputValue(), '', 'base selection kept');
      await page.screenshot({ path: path.join(OUT_DIR, 't06r-stale-refused.png'), fullPage: true });
      assert.deepEqual(readDoc(state.side), before, 'nothing saved');
      // A saved list price whose list is later deactivated cannot be sealed.
      await setListActive(state.wholesale.id, true);
      const reopened = await openDraft(state.side);
      await reopened.select.selectOption({ value: state.wholesale.id });
      await reopened.preview.waitFor({ state: 'visible' });
      await reopened.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true }).click();
      await reopened.preview.waitFor({ state: 'hidden' });
      const savedOnList = await saveInUi(reopened);
      assert.equal(savedOnList.success, true, 'save on the wholesale list: ' + JSON.stringify(savedOnList).slice(0, 300));
      const onList = readDoc(state.side);
      assert.deepEqual(onList.lines.map((row) => [row.source, row.price, row.list]),
        [['LIST', '7500000.000000', state.wholesale.id], ['LIST', '450000.000000', state.wholesale.id]]);
      await setListActive(state.wholesale.id, false);
      const pending = await call(admin, { action: 'transition', quotationId: state.side, toStatus: 'PENDING_INTERNAL_APPROVAL', version: onList.version });
      const issue = pending.success ? await call(admin, { action: 'transition', quotationId: state.side, toStatus: 'READY_TO_SEND', version: pending.version }) : pending;
      if (issue.success) fixtures.issued += 1;
      const sealed = sql(`SELECT count(*) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(state.side)}`);
      assert.notEqual(codeOf(issue), 'OK', 'a deactivated list cannot be sealed');
      assert.equal(sealed, '0', 'no stale seal');
      return { unavailable: 'confirm disabled with Persian reason', staleMessage, staleTextSample: staleText.slice(0, 120),
        issueOnDeactivatedList: { pending: codeOf(pending), issue: codeOf(issue) }, revisions: sealed };
    });

    await runCheck('T06R-2-4-mapped-suggestion-explicit-then-same-session-issue', async () => {
      const before = readDoc(state.main);
      const draft = await openDraft(state.main);
      const suggestion = draft.form.getByTestId('customer-price-group-suggestion');
      await suggestion.waitFor({ state: 'visible', timeout: 30000 });
      const suggestionText = await suggestion.innerText();
      assert.ok(suggestionText.includes(state.mapped.name), 'suggestion names the mapped list');
      await sleep(1500);
      assert.equal(await draft.select.inputValue(), '', 'the suggestion is not applied by itself');
      assert.deepEqual(readDoc(state.main), before, 'nothing repriced or saved by the suggestion');
      const pricesBefore = await priceInputs(draft.form);
      const accept = draft.form.getByRole('button', { name: new RegExp('انتخاب فهرست گروه مشتری') });
      await accept.click();
      await draft.preview.waitFor({ state: 'visible' });
      await draft.preview.getByRole('button', { name: 'لغو', exact: true }).click();
      await draft.preview.waitFor({ state: 'hidden' });
      assert.equal(await draft.select.inputValue(), '', 'decline keeps the base selection');
      assert.deepEqual(await priceInputs(draft.form), pricesBefore, 'decline keeps every price');
      await accept.click();
      await draft.preview.waitFor({ state: 'visible' });
      const previewText = await draft.preview.innerText();
      await draft.preview.getByRole('button', { name: 'تأیید تغییر قیمت‌ها', exact: true }).click();
      await draft.preview.waitFor({ state: 'hidden' });
      assert.equal(await draft.select.inputValue(), state.mapped.id, 'explicit accept selects the mapped list');
      const savesBefore = http.saves.length;
      const savedResponse = await saveInUi(draft);
      assert.equal(savedResponse.success, true, 'UI save: ' + JSON.stringify(savedResponse).slice(0, 400));
      const request = http.saves.slice(savesBefore).at(-1);
      assert.ok(request, 'save request captured');
      const requestVector = { total: request.header.totalExact, tax: request.header.taxExact, duty: request.header.dutyExact, discount: request.header.lineDiscountExact,
        net: request.header.netExact, list: request.header.selectedPriceListId ?? null,
        lines: request.lines.map((row) => [row.priceSourceKind, row.unitPriceExact, row.selectedPriceListId, row.discountExact, row.taxExact, row.totalExact]) };
      const expectedVector = { total: '8764800.000000', tax: '796800.000000', duty: '318720.000000', discount: '452000.000000', net: '7968000.000000' };
      for (const [key, value] of Object.entries(expectedVector)) assert.equal(requestVector[key], value, `UI request ${key}`);
      assert.deepEqual(requestVector.lines, [
        ['LIST', '7800000.000000', state.mapped.id, '390000.000000', '741000.000000', '8151000.000000'],
        ['LIST', '620000.000000', state.mapped.id, '62000.000000', '55800.000000', '613800.000000']]);
      const persisted = readDoc(state.main);
      for (const [key, value] of Object.entries(expectedVector)) assert.equal(persisted[key], value, `persisted ${key}`);
      assert.equal(persisted.list, state.mapped.id);
      assert.deepEqual(persisted.lines.map((row) => [row.source, row.price, row.list]),
        [['LIST', '7800000.000000', state.mapped.id], ['LIST', '620000.000000', state.mapped.id]]);
      assert.equal(persisted.version, before.version + 1, 'one new draft version');

      const actions = page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' });
      await actions.click();
      const clickTransition = async (label, toStatus) => {
        await page.waitForFunction((text) => [...document.querySelectorAll('button')].some((node) => node.textContent.trim() === text && !node.disabled && node.getClientRects().length > 0), label, { timeout: 45000 });
        const responsePromise = page.waitForResponse((response) => {
          if (!response.url().includes('/rest/quotation/actions') || response.request().method() !== 'POST') return false;
          try { const body = response.request().postDataJSON(); return body.action === 'transition' && body.quotationId === state.main && body.toStatus === toStatus; } catch { return false; }
        }, { timeout: 45000 });
        await page.locator('button', { hasText: label }).first().click();
        const body = await (await responsePromise).json();
        assert.equal(body.success, true, `UI transition ${toStatus}: ` + JSON.stringify(body).slice(0, 300));
        return body;
      };
      await clickTransition('ارسال برای تأیید', 'PENDING_INTERNAL_APPROVAL');
      await clickTransition('تأیید و آماده ارسال', 'READY_TO_SEND');
      fixtures.issued += 1;
      const revision = json(`SELECT json_build_object('count', count(*), 'snapshot', max("snapshotJson"::text)) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(state.main)}`);
      assert.equal(revision.count, 1, 'one sealed revision');
      const snapshot = JSON.parse(revision.snapshot);
      const snapshotText = revision.snapshot;
      const micros = (value) => `"${value.replace('.', '')}"`;
      for (const value of Object.values(expectedVector)) assert.ok(snapshotText.includes(micros(value)), `seal carries ${value} as micros`);
      for (const value of ['7800000.000000', '620000.000000', '8151000.000000', '613800.000000']) assert.ok(snapshotText.includes(micros(value)), `seal line ${value}`);
      assert.ok(snapshotText.includes(state.mapped.id), 'seal carries the list provenance');
      const sealedLines = json(`SELECT json_agg("unitPriceExact"::text || ':' || "priceSourceKind" ORDER BY "sortOrder") FROM ${table('_quotationLine')} WHERE "quotationId" = ${lit(state.main)} AND "deletedAt" IS NULL`);
      assert.deepEqual(sealedLines, ['7800000.000000:LIST', '620000.000000:LIST'], 'issue did not reprice');
      const pdf = await call(admin, { action: 'generate-pdf', quotationId: state.main });
      const bytes = pdf.success ? Buffer.from(pdf.pdfBase64, 'base64') : null;
      assert.ok(bytes && bytes.subarray(0, 5).toString('ascii') === '%PDF-', 'PDF renders for the sealed revision');
      await page.screenshot({ path: path.join(OUT_DIR, 't06r-issued.png'), fullPage: true });
      return { suggestionText, previewSample: previewText.slice(0, 160), requestVector, persisted: { total: persisted.total, version: persisted.version },
        status: readDoc(state.main).status, sealKeys: Object.keys(snapshot).slice(0, 12), pdfBytes: bytes.length, priceListLookups: http.priceListLookups };
    });

    await runCheck('T06R-5-filtered-picker-second-page', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const draft = await openDraft(state.picker);
      assert.equal(await draft.select.inputValue(), '', 'picker draft is on base prices, so the picker is not list-scoped');
      await draft.form.getByRole('button', { name: '+ افزودن ردیف' }).first().click();
      const combo = draft.form.getByRole('combobox').filter({ hasText: /جست‌وجو و انتخاب از کاتالوگ/ });
      await combo.first().evaluate((node) => node.scrollIntoView({ block: 'start' }));
      await combo.first().click();
      const search = `${TAG} فیلتر`;
      await draft.form.getByPlaceholder('نام، کد کالا یا خدمت…', { exact: true }).fill(search);
      const list = draft.form.getByRole('listbox');
      const options = list.getByRole('option');
      const waitCount = async (count) => {
        for (let attempt = 0; attempt < 300 && await options.count() !== count; attempt += 1) await sleep(100);
        const trail = http.pickerPages.filter((entry) => entry.search === search)
          .map((entry) => ({ after: entry.afterCursor !== null, rows: entry.ids.length, hasNextPage: entry.hasNextPage, endCursor: entry.endCursor !== null }));
        const scroll = await list.evaluate((node) => ({ top: Math.round(node.scrollTop), height: node.scrollHeight, client: node.clientHeight })).catch(() => null);
        assert.equal(await options.count(), count, `expected ${count} options; trail ${JSON.stringify(trail)}; scroll ${JSON.stringify(scroll)}; pointer ${JSON.stringify(underPointer)}`);
      };
      let underPointer = null;
      // The formerly failing order: the wheel reaches the unfiltered list while the search debounces.
      for (let attempt = 0; attempt < 300 && await options.count() < 100; attempt += 1) await sleep(100);
      await list.hover();
      await page.mouse.wheel(0, 8000);
      for (let attempt = 0; attempt < 300; attempt += 1) {
        const settled = http.pickerPages.some((entry) => entry.search === search && entry.afterCursor === null) && await options.count() === 100
          && (await options.first().innerText()).includes(TAG);
        if (settled) break;
        await sleep(100);
      }
      await waitCount(100);
      const first = await options.allTextContents();
      assert.ok(first.every((text) => text.includes(TAG)), 'first filtered page shown');
      await list.hover();
      underPointer = await list.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return { hitInsideList: node.contains(hit), height: node.scrollHeight, client: node.clientHeight };
      });
      await page.mouse.wheel(0, underPointer.height + 200);
      await waitCount(FILTER_COUNT);
      underPointer = { ...underPointer, scrollMethod: 'wheel', eagerWheelBeforeSearch: true };
      const all = await options.allTextContents();
      assert.deepEqual(all.slice(0, 100), first, 'first page unchanged after append');
      await sleep(500);
      const unfilteredAppends = http.pickerPages.filter((entry) => entry.search === '' && entry.afterCursor !== null).length;
      const pages = http.pickerPages.filter((entry) => entry.search === search && entry.ids.length > 0);
      const firstPage = pages.find((entry) => entry.afterCursor === null);
      const secondPage = pages.find((entry) => firstPage && entry.afterCursor === firstPage.endCursor);
      assert.ok(firstPage && secondPage, 'two network pages with cursor continuity');
      const ids = [...firstPage.ids, ...secondPage.ids];
      assert.equal(firstPage.ids.length, 100);
      assert.equal(secondPage.ids.length, FILTER_COUNT - 100);
      assert.equal(secondPage.hasNextPage, false);
      assert.equal(new Set(ids).size, ids.length, 'no duplicates');
      assert.deepEqual([...ids].sort(), [...state.filterIds].sort(), 'exact filtered id set, no omissions');
      await page.keyboard.press('Escape');
      return { firstPage: firstPage.ids.length, secondPage: secondPage.ids.length, uiOptions: all.length, filteredRequests: pages.length,
        supersededUnfilteredAppends: unfilteredAppends, underPointer };
    });
    await context.close();
    activePage = null;
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    await sleep(2000);
    const quotationIds = fixtures.quotations.filter(isUuid).map(lit).join(',');
    const listIds = fixtures.priceLists.filter(isUuid).map(lit).join(',');
    const connectionId = isUuid(fixtures.connection) ? lit(fixtures.connection) : null;
    const personIds = [...new Set([...lines(sql(`SELECT id FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`)),
      ...(isUuid(state.person) ? [state.person] : [])])];
    const itemIds = [...new Set([...fixtures.itemIds, ...lines(sql(`SELECT id FROM ${table('_catalogItem')} WHERE (name LIKE ${lit(TAG + ' %')} OR "createdByName" = ${lit(TAG)}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`))])].filter(isUuid);
    const revisionIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const lineIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const priceIds = listIds ? lines(sql(`SELECT id FROM ${table('_price')} WHERE "priceListId" IN (${listIds}) UNION ALL SELECT id FROM ${table('_priceListVersion')} WHERE "priceListId" IN (${listIds})`)) : [];
    const linkIds = connectionId ? lines(sql(`SELECT id FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${connectionId} UNION ALL SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${connectionId}`)) : [];
    const everyId = [...fixtures.quotations, ...fixtures.priceLists, ...personIds, ...itemIds, ...revisionIds, ...lineIds, ...priceIds, ...linkIds, fixtures.connection].filter(isUuid);
    const timelineTargets = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
    if (everyId.length) {
      const idArray = `array[${everyId.map(lit).join(',')}]::uuid[]`;
      cleanup.timeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
        AND ("linkedRecordId" = ANY(${idArray}) OR ${timelineTargets.map((column) => `"${column}" = ANY(${idArray})`).join(' OR ')}) RETURNING id`)).length;
    }
    if (quotationIds) {
      sql(`DELETE FROM ${table('_quotationCustomerLink')} WHERE "quotationId" IN (${quotationIds}); DELETE FROM ${table('_quotationShare')} WHERE "quotationId" IN (${quotationIds});
        DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds}); DELETE FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds});
        DELETE FROM ${table('_quotation')} WHERE id IN (${quotationIds});`);
      cleanup.quotations = fixtures.quotations.length;
    }
    if (listIds) {
      sql(`DELETE FROM ${table('_price')} WHERE "priceListId" IN (${listIds}); DELETE FROM ${table('_priceListVersion')} WHERE "priceListId" IN (${listIds});
        DELETE FROM ${table('_priceList')} WHERE id IN (${listIds});`);
      cleanup.priceLists = fixtures.priceLists.length;
    }
    if (connectionId) {
      sql(`DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${connectionId}; DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${connectionId};
        DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${connectionId}; DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${connectionId};
        DELETE FROM ${table('_accountingConnection')} WHERE id = ${connectionId};`);
      sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(fixtures.connection))}`);
      cleanup.snapshotRows = lines(sql(`DELETE FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND key <> 'acct-snap:index' AND position(${lit(fixtures.connection)} IN key) > 0 RETURNING id`)).length;
      sql(`UPDATE core."keyValuePair" SET value = value - (SELECT array_agg(k) FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${connectionId})
        WHERE key = 'acct-snap:index' AND EXISTS (SELECT 1 FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ${connectionId})`);
      cleanup.snapshotLeft = sql(`SELECT count(*) FROM core."keyValuePair" WHERE position(${lit(fixtures.connection)} IN key) > 0 OR (key = 'acct-snap:index' AND value::text LIKE ${lit('%' + fixtures.connection + '%')})`);
      cleanup.connection = 1;
    }
    if (personIds.length) cleanup.persons = lines(sql(`DELETE FROM ${table('person')} WHERE id IN (${personIds.map(lit).join(',')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    if (itemIds.length) cleanup.items = lines(sql(`DELETE FROM ${table('_catalogItem')} WHERE id IN (${itemIds.map(lit).join(',')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    await sleep(2000);
    cleanup.orphanTimeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
      AND "linkedRecordId" IS NULL AND ${timelineTargets.map((column) => `"${column}" IS NULL`).join(' AND ')} RETURNING id`)).length;
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests) && JSON.stringify(countsBefore) === JSON.stringify(countsAfter) && (cleanup.snapshotLeft ?? '0') === '0';
    results['T06R-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { issuedDuringRun: fixtures.issued, sequenceRestored: afterDigests.sequence, cleanup } }
      : { status: 'FAIL', error: 'owner digests or row counts changed', detail: { beforeDigests, afterDigests, countsBefore, countsAfter, cleanup } };
    console.log(preserved ? 'PASS T06R-owner-preservation' : 'FAIL T06R-owner-preservation');
  }

  const summary = Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.status]));
  fs.writeFileSync(path.join(OUT_DIR, `t06-residuals-${STAMP}.json`), JSON.stringify({ stamp: STAMP, tag: TAG, installed, summary, results }, null, 2) + '\n', { flag: 'wx' });
  console.log('SUMMARY', JSON.stringify(summary));
  process.exit(Object.values(summary).every((status) => status === 'PASS') ? 0 : 1);
})().catch((error) => {
  console.error('T06R_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

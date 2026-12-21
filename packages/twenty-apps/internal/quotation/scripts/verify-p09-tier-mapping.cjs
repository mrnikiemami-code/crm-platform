#!/usr/bin/env node
// P09 (T18 closeout): focused T07 price-tier mapping check on the current runtime.
// Fixture-only: one Mock connection, one IRR price list with a draft version and one seeded
// Mock vendor item. Everything it writes is removed. Passwords come from the environment only.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t18-closeout');
const OUT_NAME = process.env.P09_OUT_NAME || 'p09-tier-mapping.json';
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `P09V${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };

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
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const businessDigests = (fixtureConnectionId) => ({
  prices: digest('_price'), priceLists: digest('_priceList'), priceListVersions: digest('_priceListVersion'),
  catalogItems: digest('_catalogItem'), itemLinks: digest('_accountingItemLink'), quotations: digest('_quotation'),
  quotationLines: digest('_quotationLine'), revisions: digest('_quotationRevision'), syncOperations: digest('_accountingSyncOperation'),
  otherConnections: digest('_accountingConnection', `WHERE t.id <> ${lit(fixtureConnectionId)}`),
  mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%'`),
});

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
const itemCode = String(690000000 + (Number(STAMP) % 900000) * 10);
const vendorItem = { code: itemCode, externalItemId: itemCode, name: `${TAG} کالا`, secondaryName: null, stock: null, isActive: true,
  remoteVersion: `p09-item-v1`, sellPriceUnits: 1500000, salesPriceUnits: [0, 2750000] };
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

// Each value is placed in SalesPrice position 1 (mapped to the price list) of a preview sample.
const ZERO_REPRESENTATIONS = [0, -0, '0', '0.000000', '0.00', '0.0', '00', '000.000', '+0', '-0', ' 0 '];
const MISSING_REPRESENTATIONS = [null, ''];
const NON_ZERO = ['1250', '1250.500000', 1250];
const MALFORMED = ['abc', '1,250', '0x0', '1e3', 'NaN'];

(async () => {
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const limited = await mint('pilot.b@local.test', process.env.CRM129_PILOT_B_PASSWORD);
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} ORDER BY "updatedAt" DESC LIMIT 1`);
  const ownerDefaultBefore = digest('_accountingConnection', `WHERE t.id = ${lit(OWNER_DEFAULT_CONN)}`);
  const fixtures = { connectionId: null, listId: null, versionId: null, otherListId: null };
  results.meta = { stamp: STAMP, tag: TAG, installed, api: API };

  try {
    const name = `${TAG} اتصال`;
    const saved = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
    const connectionId = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(connectionId), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connectionId = connectionId;
    seedKv(connectionId, { items: [vendorItem], parties: [], nextDocumentNumber: 900 });

    const createList = async (suffix) => {
      const created = await graphql(admin, `mutation($data: PriceListCreateInput!) { createPriceList(data: $data) { id name } }`,
        { data: { name: `${TAG} ${suffix}`, code: `${TAG}${suffix}`.slice(0, 30), currencyCode: 'IRR', isDefault: false, isActive: true } });
      const id = created.data?.createPriceList?.id;
      assert.ok(isUuid(id), 'createPriceList failed: ' + JSON.stringify(created).slice(0, 300));
      return id;
    };
    fixtures.listId = await createList('L1');
    fixtures.otherListId = await createList('L2');
    const draft = await call(admin, { action: 'price-list-version-create', priceListId: fixtures.listId, copyFromVersionId: null, mode: 'empty' });
    fixtures.versionId = draft.currentVersionId
      || sql(`SELECT id FROM ${table('_priceListVersion')} WHERE "priceListId" = ${lit(fixtures.listId)} AND state = 'DRAFT' AND "deletedAt" IS NULL`);
    assert.ok(isUuid(fixtures.versionId), 'draft version missing: ' + JSON.stringify(draft).slice(0, 300));

    const before = businessDigests(connectionId);
    const get = () => call(admin, { action: 'accounting-connection-price-tier-mappings-get', connectionId });
    const initial = await get();
    const sellId = randomUUID();
    const salesId = randomUUID();
    const mapping = (entries) => ({ adapterVersion: initial.adapterVersion, datasetBindingId: initial.datasetBindingId, entries });
    const twoTiers = [
      { id: sellId, sourceKind: 'SellPrice', sourcePosition: null, destinationKind: 'BASE', priceListId: null, label: 'پایه' },
      { id: salesId, sourceKind: 'SalesPrice', sourcePosition: 1, destinationKind: 'PRICE_LIST', priceListId: fixtures.listId, label: 'فهرست' },
    ];
    const preview = (token, sampleItem, mappingDocument = mapping(twoTiers)) =>
      call(token, { action: 'accounting-connection-price-tier-mappings-preview', connectionId, mapping: mappingDocument, sampleItem });

    await runCheck('P09-01-get-initial', async () => {
      assert.equal(initial.success, true, JSON.stringify(initial).slice(0, 300));
      assert.deepEqual(initial.documentedSourceKinds, ['SellPrice', 'SalesPrice', 'SalesPrice10']);
      assert.equal(initial.commercialCurrencyCode, 'IRR');
      assert.equal(initial.mappingStale, false);
      assert.deepEqual(initial.mapping.entries, []);
      assert.match(initial.mappingRevision, /^[a-f0-9]{64}$/);
      assert.ok(initial.priceLists.some((row) => row.id === fixtures.listId), 'fixture list is offered');
      return { adapterVersion: initial.adapterVersion, datasetBindingId: initial.datasetBindingId, offeredLists: initial.priceLists.length };
    });

    await runCheck('P09-02-preview-two-tiers-zero-missing-unmapped-unknown', async () => {
      const response = await preview(admin, { sellPriceUnits: [1500000], salesPriceUnits: [0, 2750000], priceUnitsByPosition: [null, '125'], currencyCode: 'IRR' });
      assert.equal(response.success, true, JSON.stringify(response).slice(0, 300));
      assert.equal(response.wrotePrices, false);
      assert.equal(response.wroteCatalog, false);
      assert.equal(response.vendorMutations, false);
      const base = response.rows.find((row) => row.mappingId === sellId);
      const list = response.rows.find((row) => row.mappingId === salesId);
      assert.deepEqual([base.sourceAmountUnitsText, base.sourceIsExplicitZero, base.sourceIsMissing, base.validation], ['1500000', false, false, 'OK']);
      assert.deepEqual([list.sourceAmountUnitsText, list.sourceIsExplicitZero, list.sourceIsMissing, list.validation, list.priceListName],
        ['0', true, false, 'OK', `${TAG} L1`]);
      const unmapped = response.unmappedObserved.map((row) => `${row.sourceKind}#${row.sourcePosition}:${row.amountUnitsText}:${row.status}`);
      assert.ok(unmapped.includes('SalesPrice#2:2750000:review-required'), 'unmapped observed tier is surfaced: ' + unmapped);
      const missing = await preview(admin, { sellPriceUnits: [null], salesPriceUnits: [''], currencyCode: 'IRR' });
      const missingRows = missing.rows.map((row) => [row.sourceIsExplicitZero, row.sourceIsMissing, row.validation]);
      assert.deepEqual(missingRows, [[false, true, 'MISSING_SOURCE'], [false, true, 'MISSING_SOURCE']]);
      const unknownId = randomUUID();
      const unknown = await preview(admin, { salesPriceUnits: ['10'], currencyCode: 'IRR' },
        mapping([{ id: unknownId, sourceKind: 'VendorTierX', sourcePosition: 2, destinationKind: 'PRICE_LIST', priceListId: fixtures.listId, label: null }]));
      const unknownRow = unknown.rows.find((row) => row.mappingId === unknownId);
      assert.deepEqual([unknownRow.sourceStatus, unknownRow.validation], ['review-required', 'REVIEW_REQUIRED']);
      const noSample = await preview(admin, {});
      const wrongCurrency = await preview(admin, { salesPriceUnits: ['1'], currencyCode: 'USD' });
      assert.equal(codeOf(noSample), 'SAMPLE_REQUIRED');
      assert.equal(codeOf(wrongCurrency), 'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
      return { base, list, unmapped, missingRows, unknown: unknownRow.validation, noSample: codeOf(noSample), wrongCurrency: codeOf(wrongCurrency) };
    });

    await runCheck('P09-03-zero-representations', async () => {
      const outcome = async (value) => {
        const response = await preview(admin, { salesPriceUnits: [value], currencyCode: 'IRR' });
        if (response.success !== true) return { input: value, code: codeOf(response) };
        const row = response.rows.find((entry) => entry.mappingId === salesId);
        return { input: value, text: row.sourceAmountUnitsText, explicitZero: row.sourceIsExplicitZero, missing: row.sourceIsMissing, validation: row.validation };
      };
      const zeros = [];
      for (const value of ZERO_REPRESENTATIONS) zeros.push(await outcome(value));
      const missing = [];
      for (const value of MISSING_REPRESENTATIONS) missing.push(await outcome(value));
      const nonZero = [];
      for (const value of NON_ZERO) nonZero.push(await outcome(value));
      const malformed = [];
      for (const value of MALFORMED) malformed.push(await outcome(value));
      const report = { zeros, missing, nonZero, malformed };
      results.zeroMatrix = report;
      const wrongZeros = zeros.filter((row) => row.explicitZero !== true || row.missing !== false);
      assert.deepEqual(wrongZeros, [], 'every accepted zero representation is an explicit zero');
      assert.ok(missing.every((row) => row.missing === true && row.explicitZero === false), 'null and empty are missing');
      assert.ok(nonZero.every((row) => row.explicitZero === false && row.missing === false), 'non-zero amounts are neither');
      assert.ok(malformed.every((row) => row.code === 'SAMPLE_AMOUNT_INVALID'), 'malformed amounts are refused: ' + JSON.stringify(malformed));
      return report;
    });

    let savedRevision = null;
    await runCheck('P09-04-save-and-reload', async () => {
      const response = await call(admin, { action: 'accounting-connection-price-tier-mappings-save', connectionId, mapping: mapping(twoTiers),
        expectedAdapterVersion: initial.adapterVersion, expectedDatasetBindingId: initial.datasetBindingId, expectedMappingRevision: initial.mappingRevision });
      assert.equal(response.success, true, JSON.stringify(response).slice(0, 300));
      assert.equal(response.wrotePrices, false);
      const reloaded = await get();
      const shape = (entries) => entries.map((entry) => [entry.id, entry.sourceKind, entry.sourcePosition, entry.destinationKind, entry.priceListId]);
      assert.deepEqual(shape(reloaded.mapping.entries), shape(twoTiers));
      assert.notEqual(reloaded.mappingRevision, initial.mappingRevision);
      assert.equal(reloaded.mappingRevision, response.mappingRevision);
      const mappedOnly = await call(admin, { action: 'accounting-connection-price-tier-mappings-get', connectionId, mappedOnly: true });
      assert.deepEqual(mappedOnly.priceLists.map((row) => row.id), [fixtures.listId]);
      const stored = json(`SELECT "financialSettings"->'priceTierMappings' FROM ${table('_accountingConnection')} WHERE id = ${lit(connectionId)}`);
      assert.deepEqual(shape(stored.entries), shape(twoTiers));
      savedRevision = reloaded.mappingRevision;
      const storedPreview = await call(admin, { action: 'accounting-connection-price-tier-mappings-preview', connectionId,
        sampleItem: { sellPriceUnits: [0], salesPriceUnits: ['0'], currencyCode: 'IRR' } });
      assert.deepEqual(storedPreview.rows.map((row) => row.sourceIsExplicitZero), [true, true]);
      return { revisionChanged: true, entries: shape(reloaded.mapping.entries).length, mappedOnly: mappedOnly.priceLists.length, storedPreview: codeOf(storedPreview) };
    });

    await runCheck('P09-05-refusals-stale-conflict-limited', async () => {
      const save = (token, overrides) => call(token, { action: 'accounting-connection-price-tier-mappings-save', connectionId, mapping: mapping(twoTiers),
        expectedAdapterVersion: initial.adapterVersion, expectedDatasetBindingId: initial.datasetBindingId, expectedMappingRevision: savedRevision, ...overrides });
      const codes = {
        staleRevision: codeOf(await save(admin, { expectedMappingRevision: initial.mappingRevision })),
        staleAdapterVersion: codeOf(await save(admin, { expectedAdapterVersion: '2020-01-1' })),
        staleDataset: codeOf(await save(admin, { expectedDatasetBindingId: randomUUID() })),
        staleDocumentBinding: codeOf(await save(admin, { mapping: { ...mapping(twoTiers), adapterVersion: '2020-01-1' } })),
        stalePreview: codeOf(await preview(admin, { salesPriceUnits: ['1'] }, { ...mapping(twoTiers), adapterVersion: '2020-01-1' })),
        twoBase: codeOf(await save(admin, { mapping: mapping([twoTiers[0], { ...twoTiers[1], destinationKind: 'BASE', priceListId: null }]) })),
        sameListTwice: codeOf(await save(admin, { mapping: mapping([twoTiers[1], { ...twoTiers[0], destinationKind: 'PRICE_LIST', priceListId: fixtures.listId }]) })),
        duplicateSource: codeOf(await save(admin, { mapping: mapping([twoTiers[1], { ...twoTiers[1], id: randomUUID(), priceListId: fixtures.otherListId }]) })),
        listWithoutId: codeOf(await save(admin, { mapping: mapping([{ ...twoTiers[1], priceListId: null }]) })),
        unknownList: codeOf(await save(admin, { mapping: mapping([{ ...twoTiers[1], priceListId: randomUUID() }]) })),
        badPosition: codeOf(await save(admin, { mapping: mapping([{ ...twoTiers[1], sourcePosition: 11 }]) })),
        missingRevision: codeOf(await save(admin, { expectedMappingRevision: undefined })),
        otherWorkspaceConnection: codeOf(await call(admin, { action: 'accounting-connection-price-tier-mappings-save', connectionId: randomUUID(), mapping: mapping(twoTiers),
          expectedAdapterVersion: initial.adapterVersion, expectedDatasetBindingId: initial.datasetBindingId, expectedMappingRevision: savedRevision })),
        limitedSave: codeOf(await save(limited, {})),
        limitedGet: codeOf(await call(limited, { action: 'accounting-connection-price-tier-mappings-get', connectionId })),
        limitedPreview: codeOf(await preview(limited, { salesPriceUnits: ['1'], currencyCode: 'IRR' })),
      };
      assert.deepEqual(codes, {
        staleRevision: 'PRICE_TIER_MAPPING_CHANGED', staleAdapterVersion: 'ACCOUNTING_CONNECTION_CHANGED', staleDataset: 'ACCOUNTING_CONNECTION_CHANGED',
        staleDocumentBinding: 'PRICE_TIER_MAPPING_STALE', stalePreview: 'PRICE_TIER_MAPPING_STALE', twoBase: 'PRICE_TIER_DESTINATION_CONFLICT',
        sameListTwice: 'PRICE_TIER_DESTINATION_CONFLICT', duplicateSource: 'PRICE_TIER_BINDING_DUPLICATE', listWithoutId: 'PRICE_LIST_ID_REQUIRED',
        unknownList: 'PRICE_LIST_UNAVAILABLE', badPosition: 'PRICE_TIER_POSITION_INVALID', missingRevision: 'INVALID_INPUT',
        otherWorkspaceConnection: 'CONNECTION_INACTIVE', limitedSave: 'FORBIDDEN', limitedGet: codes.limitedGet, limitedPreview: codes.limitedPreview,
      });
      assert.notEqual(codes.limitedGet, 'OK', 'the limited role cannot read connection mappings');
      assert.notEqual(codes.limitedPreview, 'OK', 'the limited role cannot preview connection mappings');
      const reloaded = await get();
      assert.equal(reloaded.mappingRevision, savedRevision, 'no refused save changed the stored mapping');
      return codes;
    });

    await runCheck('P09-06-draft-version-transfer-authorized', async () => {
      const page = await call(admin, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor: null, pageSize: 25, refresh: true });
      assert.equal(page.success, true, JSON.stringify(page).slice(0, 300));
      const row = page.page.rows.find((entry) => entry.externalItemId === itemCode);
      assert.ok(row, 'seeded vendor item is listed');
      const current = await get();
      const updatedAt = (await call(admin, { action: 'price-list-workspace', priceListId: fixtures.listId, versionId: fixtures.versionId }))
        .versions.find((version) => version.id === fixtures.versionId).updatedAt;
      const selection = { externalItemId: row.externalItemId, expectedRemoteVersion: row.remoteVersion, unitRecordId: UNIT_RECORD_ID, kind: 'PRODUCT' };
      const request = (overrides = {}) => ({ expectedMappingRevision: current.mappingRevision, expectedAdapterVersion: current.adapterVersion,
        expectedDatasetBindingId: current.datasetBindingId ?? null,
        targets: [{ mappingId: salesId, priceListId: fixtures.listId, versionId: fixtures.versionId, expectedUpdatedAt: updatedAt }], ...overrides });
      const transfer = (token, draftPriceTransferRequest) => call(token, { action: 'accounting-import-preview-price-transfer', connectionId,
        selections: [selection], allowRemoteVersionUpdate: false, ...(draftPriceTransferRequest ? { draftPriceTransferRequest } : {}) });
      const authorized = await transfer(admin, request());
      assert.equal(authorized.success, true, JSON.stringify(authorized).slice(0, 500));
      assert.equal(authorized.preview?.wrotePrices, false);
      assert.equal(authorized.preview?.wroteCatalog, false);
      const outcomes = {
        authorized: codeOf(authorized),
        noTarget: codeOf(await transfer(admin, null)),
        staleRevision: codeOf(await transfer(admin, request({ expectedMappingRevision: initial.mappingRevision }))),
        foreignVersion: codeOf(await transfer(admin, request({ targets: [{ mappingId: salesId, priceListId: fixtures.otherListId, versionId: fixtures.versionId, expectedUpdatedAt: updatedAt }] }))),
        limited: codeOf(await transfer(limited, request())),
      };
      assert.equal(outcomes.noTarget, 'PRICE_VERSION_TARGET_REQUIRED');
      assert.equal(outcomes.staleRevision, 'PRICE_TIER_MAPPING_CHANGED');
      assert.notEqual(outcomes.foreignVersion, 'OK');
      assert.notEqual(outcomes.limited, 'OK');
      return { outcomes, previewSummary: JSON.stringify(authorized.preview).slice(0, 600) };
    });

    await runCheck('P09-07-business-digests-unchanged', async () => {
      const after = businessDigests(connectionId);
      assert.deepEqual(after, before, 'mapping preview and save must not change price, catalog or history data');
      assert.equal(digest('_accountingConnection', `WHERE t.id = ${lit(OWNER_DEFAULT_CONN)}`), ownerDefaultBefore, 'owner default connection untouched');
      return { digestKeys: Object.keys(after), unchanged: true };
    });
  } finally {
    const cleanup = {};
    const lists = [fixtures.listId, fixtures.otherListId].filter(isUuid);
    if (lists.length) {
      const ids = lists.map(lit).join(',');
      cleanup.lists = sql(`DELETE FROM ${table('_price')} WHERE "priceListId" IN (${ids}); DELETE FROM ${table('_priceListVersion')} WHERE "priceListId" IN (${ids});
        DELETE FROM ${table('_priceList')} WHERE id IN (${ids}) RETURNING id`).split('\n').filter(Boolean).length;
    }
    if (isUuid(fixtures.connectionId)) {
      const id = lit(fixtures.connectionId);
      cleanup.links = sql(`DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.operations = sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.connection = sql(`DELETE FROM ${table('_accountingConnection')} WHERE id = ${id} RETURNING id`).split('\n').filter(Boolean).length;
      cleanup.mockState = sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(fixtures.connectionId))} RETURNING id`).split('\n').filter(Boolean).length;
    }
    cleanup.leftovers = sql(`SELECT (SELECT count(*) FROM ${table('_priceList')} WHERE name LIKE ${lit(TAG + '%')}) + (SELECT count(*) FROM ${table('_accountingConnection')} WHERE name LIKE ${lit(TAG + '%')})`);
    results.cleanup = cleanup;
    const statuses = Object.entries(results).filter(([key]) => key.startsWith('P09-')).map(([, value]) => value.status);
    results.summary = { pass: statuses.filter((status) => status === 'PASS').length, fail: statuses.filter((status) => status === 'FAIL').length };
    fs.writeFileSync(path.join(OUT_DIR, OUT_NAME), JSON.stringify(results, null, 2) + '\n');
    console.log('SUMMARY', JSON.stringify(results.summary), 'cleanup', JSON.stringify(cleanup));
  }
})().catch((error) => {
  console.error('FATAL', String(error?.stack || error).slice(0, 1200));
  process.exitCode = 1;
});

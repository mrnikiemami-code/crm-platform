// T17 acceptance on quotation 0.1.136: bulk transfer beyond 100 rows (P04), races with
// independent signed-in sessions over real PostgreSQL (P05/P06), generic write guards, and the
// draft 1-rial rounding action in the browser on :3001. Every fixture is tagged, tracked by id
// and removed by id; owner records, the owner default connection, workspace variables and the
// quotation counter are digested before and compared after. Only Mock adapters are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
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
const ADMIN_AUTH = process.env.T17_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const SEQUENCE_SCOPE = 'QUOTATION:1405';
const ROUNDING_STEP_1000_ID = 'eb043a59-fc46-4946-8607-2658abf1384e';
const ITEM_COUNT = 130;
const PARTY_COUNT = 130;
const AMBIGUOUS_INDEX = 115;
const SUGGESTED_INDEX = 105;
const RESERVED = [125, 126, 127, 128, 129];

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t17');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T17V${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lines = (raw) => raw.split('\n').filter(Boolean);
const toLatinDigits = (text) => text.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٬,]/g, '');
// Same derivation as accounting-import.service.ts, so a race can be judged by exact identity.
const stableImportId = (...parts) => {
  const hex = createHash('sha256').update('quotation/accounting-import:' + JSON.stringify(parts)).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};
const percentile = (values, fraction) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
};

let requestCount = 0;
const rest = async (token, body) => {
  requestCount += 1;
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
const codeOf = (response) => response?.success === false ? response.code : response?.success === true ? 'OK' : JSON.stringify(response).slice(0, 160);
const timed = async (fn) => { const started = process.hrtime.bigint(); const value = await fn(); return { value, ms: Number(process.hrtime.bigint() - started) / 1e6 }; };

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t17-failure-${id}-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

// ---------- digests and counts ----------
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
    roundingRules: digest('_roundingRule'), variables: variableDigest(),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%' AND "createdAt" < ${lit(runStartedAt)}::timestamptz`),
  };
};
const COUNTED = ['person', 'company', '_catalogItem', '_accountingItemLink', '_accountingPartyLink', '_accountingSyncOperation', '_accountingConnection',
  '_quotation', '_quotationLine', '_quotationRevision', 'timelineActivity'];
const rowCounts = () => Object.fromEntries(COUNTED.map((name) => [name, sql(`SELECT count(*) FROM ${table(name)}`)]));
// pg_stat_statements is not installed, so table scans are the database-work proxy. A backend
// flushes its counters when idle for ten seconds, hence the wait before each reading.
const SCANNED = ['_accountingItemLink', '_accountingPartyLink', '_catalogItem', 'person', 'company', '_accountingConnection', '_accountingSyncOperation', '_quotation', '_quotationLine'];
const scanTotals = () => json(`SELECT json_object_agg(relname, seq_scan + coalesce(idx_scan, 0)) FROM pg_stat_user_tables
  WHERE schemaname = ${lit(SCHEMA)} AND relname = ANY(array[${SCANNED.map(lit).join(',')}])`);
const measureScans = async (fn) => {
  await sleep(11000);
  const before = scanTotals();
  const requestsBefore = requestCount;
  const { value, ms } = await timed(fn);
  await sleep(11000);
  const after = scanTotals();
  const delta = Object.fromEntries(Object.keys(after).map((key) => [key, after[key] - (before[key] ?? 0)]).filter(([, count]) => count !== 0));
  return { value, ms: Math.round(ms), httpRequests: requestCount - requestsBefore, tableScans: delta, tableScansTotal: Object.values(delta).reduce((sum, count) => sum + count, 0) };
};

// ---------- vendor fixture state ----------
const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const kvValue = (connectionId) => json(`SELECT value::text FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))} AND "deletedAt" IS NULL`);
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

const seed6 = String(Number(STAMP) % 1000000).padStart(6, '0');
const codeBase = 600000000 + (Number(STAMP) % 900000) * 100;
const itemCode = (index) => String(codeBase + index);
const itemName = (index) => `${TAG} کالا ${index}`;
const vendorItem = (index) => ({ code: itemCode(index), externalItemId: itemCode(index), name: itemName(index), secondaryName: null, stock: null,
  isActive: true, remoteVersion: `t17-item-${index}-v1`, sellPriceUnits: 1000 + index, salesPriceUnits: [] });
const partyId = (index) => String(70000000 + (Number(STAMP) % 90000) * 1000 + index);
const vendorParty = (index) => ({ externalPartyId: partyId(index), code: partyId(index), fullName: `${TAG} مشتری ${index}`, partyType: 'PERSON',
  partyTypeEvidence: 'VENDOR_EXPLICIT', firstName: TAG, lastName: `P${index}`, nationalCode: `6${seed6}${String(index).padStart(3, '0')}`,
  mobile: `09${seed6.slice(1)}${String(index).padStart(4, '0')}`, economicCode: null, remoteVersion: `t17-party-${index}-v1` });

const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

// ---------- quotation payloads ----------
const linePayload = ({ itemId, name, sortOrder, price, rate = '0.000000', discount = '0.000000', tax, total, taxPolicy, taxBp, dutyBp }) => ({
  name, kind: 'PRODUCT', description: null, unit: 'عدد', unitRecordId: UNIT_RECORD_ID, quantityExact: '1.000000', unitPriceExact: price,
  grossExact: price, discountExact: discount, discountKind: rate === '0.000000' ? 'NONE' : 'RATE', discountInputExact: rate, documentDiscountExact: '0.000000',
  taxExact: tax, totalExact: total, itemId, sortOrder, taxPolicy, taxRateBasisPoints: taxBp, dutyRateBasisPoints: dutyBp,
  priceSourceKind: 'MANUAL', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null });
const headerPayload = (name, personId, overrides) => ({ name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', paymentTerms: null,
  documentDiscountKind: 'NONE', documentDiscountInputExact: '0.000000', documentDiscountExact: '0.000000', expiresAt: null, paymentDueDate: null,
  deliveryTerms: null, documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null, issuerLegalName: `شرکت آزمایشی ${TAG}`, ...overrides });
// 121 lines of 1,000 rials under IR_VAT_9 (6% tax + 3% duty): 90 rials of tax and duty per line.
const bulkQuotationPayload = (name, personId, items) => ({
  action: 'save-draft', quotationId: null, expectedVersion: null,
  header: headerPayload(name, personId, { taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300',
    grossExact: `${items.length * 1000}.000000`, lineDiscountExact: '0.000000', netExact: `${items.length * 1000}.000000`,
    taxExact: `${items.length * 90}.000000`, dutyExact: `${items.length * 30}.000000`, roundingExact: '0.000000', totalExact: `${items.length * 1090}.000000` }),
  lines: items.map((item, sortOrder) => linePayload({ itemId: item.itemId, name: item.name, sortOrder, price: '1000.000000', tax: '90.000000',
    total: '1090.000000', taxPolicy: 'IR_VAT_9', taxBp: '600', dutyBp: '300' })),
});
// The owner's example: 7,800,000 at 5% and 620,000 at 10% line discount under TAX_1000 (6% tax +
// 4% duty). Net 7,968,000; tax 478,080 + duty 318,720 = 796,800; before rounding 8,764,800.
const roundingPayload = (name, personId, item, stepRials) => {
  const rounded = stepRials === 1000n;
  const line = (sortOrder, price, rate, discount, tax, total) => linePayload({ itemId: item.itemId, name: item.name, sortOrder, price, rate, discount, tax, total,
    taxPolicy: 'TAX_1000', taxBp: '600', dutyBp: '400' });
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: headerPayload(name, personId, { taxPolicy: 'TAX_1000', taxRateBasisPoints: '600', dutyRateBasisPoints: '400',
      grossExact: '8420000.000000', lineDiscountExact: '452000.000000', netExact: '7968000.000000', taxExact: '796800.000000', dutyExact: '318720.000000',
      roundingExact: rounded ? '-800.000000' : '0.000000', totalExact: rounded ? '8764000.000000' : '8764800.000000',
      preRoundTotalExact: '8764800.000000', roundingStepRials: stepRials.toString(),
      roundingRuleCode: rounded ? 'STEP_1000' : 'STEP_1', roundingRuleName: rounded ? 'مبنای ۱۰۰۰ ریال' : 'ریال صحیح',
      roundingRuleRecordId: rounded ? ROUNDING_STEP_1000_ID : null }),
    lines: [line(0, '7800000.000000', '5.000000', '390000.000000', '741000.000000', '8151000.000000'),
      line(1, '620000.000000', '10.000000', '62000.000000', '55800.000000', '613800.000000')],
  };
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const sessionOne = await mint('pilot.a@local.test', 'PilotPass123!');
  const sessionTwo = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  assert.notEqual(sessionOne, sessionTwo, 'two independent sign-ins');
  const beforeDigests = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} ORDER BY "updatedAt" DESC LIMIT 1`);
  const fixtures = { connections: [], quotations: [], issued: 0, itemIds: new Set() };
  const metrics = {};
  let browser = null;
  console.log('BEFORE', JSON.stringify({ installed, sequenceBefore, countsBefore }));
  assert.equal(installed, '0.1.136', 'the candidate under test is installed');
  assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE sku LIKE ${lit(String(codeBase).slice(0, 7) + '%')}`), '0', 'synthetic item code range already in use');
  assert.equal(sql(`SELECT count(*) FROM ${table('person')} WHERE "nationalCode" LIKE ${lit('6' + seed6 + '%')}`), '0', 'synthetic national code range already in use');

  const saveConnection = async (suffix, settings = MOCK_SETTINGS) => {
    const name = `${TAG} ${suffix}`;
    const saved = await rest(sessionOne, { action: 'accounting-connection-save', name, adapterId: 'mock', settings });
    const id = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(id), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connections.push(id);
    assert.equal(sql(`SELECT "adapterId" || '|' || "isDefault"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(id)}`), 'mock|false');
    return id;
  };
  const createCatalogItem = async (label, sku, id = undefined) => {
    const body = await graphql(sessionOne, 'mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id } }',
      { data: { ...(id ? { id } : {}), name: `${TAG} ${label}`, sku, kind: 'PRODUCT', unit: 'عدد', unitRecordId: UNIT_RECORD_ID, isActive: true } });
    const created = body.data?.createCatalogItem?.id;
    assert.ok(isUuid(created), 'createCatalogItem failed: ' + JSON.stringify(body).slice(0, 400));
    fixtures.itemIds.add(created);
    return created;
  };
  const readItemPages = async (connectionId, { search = '', refresh = true, pageSize = 25 } = {}) => {
    const pages = [];
    let cursor = null;
    for (let page = 0; page < 50; page += 1) {
      const response = await rest(sessionOne, { action: 'accounting-import-preview-items-page', connectionId, search, cursor, pageSize, refresh: refresh && page === 0 });
      assert.equal(response.success, true, 'item page failed: ' + JSON.stringify(response).slice(0, 300));
      pages.push(response.page);
      if (!response.page.hasNextPage) break;
      cursor = response.page.nextCursor;
    }
    return pages;
  };
  const readPartyPages = async (connectionId, { search = '', refresh = true } = {}) => {
    const pages = [];
    let cursor = null;
    for (let page = 0; page < 50; page += 1) {
      const response = await rest(sessionOne, { action: 'accounting-import-preview-parties-page', connectionId, search, cursor, pageSize: 25, refresh: refresh && page === 0 });
      assert.equal(response.success, true, 'party page failed: ' + JSON.stringify(response).slice(0, 300));
      pages.push(response.page);
      if (!response.page.hasNextPage) break;
      cursor = response.page.nextCursor;
    }
    return pages;
  };
  const itemSelection = (row, extra = {}) => ({ externalItemId: row.externalItemId, expectedRemoteVersion: row.remoteVersion,
    unitRecordId: row.suggestedUnitRecordId || UNIT_RECORD_ID, kind: 'PRODUCT',
    ...(row.suggestedInternalItemId ? { internalItemId: row.suggestedInternalItemId } : {}), ...extra });
  const applyItems = (token, connectionId, selections) => rest(token, { action: 'accounting-import-apply-items', connectionId, applyPrices: false,
    allowRemoteVersionUpdate: false, selections });
  const applyParties = (token, connectionId, selections) => rest(token, { action: 'accounting-import-apply-parties', connectionId,
    allowRemoteVersionUpdate: false, selections });
  const itemLinks = (connectionId, where = 'true') => json(`SELECT coalesce(json_agg(json_build_object('id', id, 'externalItemId', "externalItemId", 'itemId', "itemId") ORDER BY "externalItemId"), '[]')
    FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL AND ${where}`);
  const partyLinks = (connectionId, where = 'true') => json(`SELECT coalesce(json_agg(json_build_object('id', id, 'externalPartyId', "externalPartyId", 'internalPartyId', "internalPartyId") ORDER BY "externalPartyId"), '[]')
    FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL AND ${where}`);
  const ledger = (connectionId, entityId) => json(`SELECT coalesce(json_agg(state::text || ':' || kind::text ORDER BY "createdAt"), '[]')
    FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)} AND "internalEntityId" = ${lit(entityId)}`);
  const issue = async (payload) => {
    const draft = await rest(sessionOne, payload);
    assert.equal(draft.success, true, 'draft save failed: ' + JSON.stringify(draft).slice(0, 500));
    fixtures.quotations.push(draft.quotationId);
    return transitionToIssued(draft.quotationId, draft.version);
  };
  const transitionToIssued = async (quotationId, version) => {
    const pending = await rest(sessionOne, { action: 'transition', quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version });
    assert.equal(pending.success, true, JSON.stringify(pending).slice(0, 400));
    const issued = await rest(sessionOne, { action: 'transition', quotationId, toStatus: 'READY_TO_SEND', version: pending.version });
    assert.equal(issued.success, true, JSON.stringify(issued).slice(0, 400));
    fixtures.issued += 1;
    return { id: quotationId, number: sql(`SELECT "quotationNumber" FROM ${table('_quotation')} WHERE id = ${lit(quotationId)}`) };
  };
  const proformas = (connectionId) => kvValue(connectionId)?.proformas ?? [];
  const sendQuotation = async (token, connectionId, quotationId) => {
    const reviewed = await rest(token, { action: 'accounting-outbound-preview-quotation-export', connectionId, quotationId });
    return { reviewed, sent: await rest(token, { action: 'accounting-outbound-execute-quotation-export', connectionId, quotationId, expectedFingerprint: reviewed.preview?.expectedFingerprint }) };
  };

  let bulk = null;
  const crm = {};
  const state = { linkedItems: [], linkedParties: [] };
  try {
    bulk = await saveConnection('Bulk');
    seedKv(bulk, { items: Array.from({ length: ITEM_COUNT }, (_, index) => vendorItem(index)),
      parties: Array.from({ length: PARTY_COUNT }, (_, index) => vendorParty(index)), nextDocumentNumber: 700 });
    crm.ambiguousA = await createCatalogItem('ambiguous A', itemCode(AMBIGUOUS_INDEX));
    crm.ambiguousB = await createCatalogItem('ambiguous B', itemCode(AMBIGUOUS_INDEX));
    crm.suggested = await createCatalogItem('suggested', itemCode(SUGGESTED_INDEX));
    crm.raceTarget = await createCatalogItem('race target', itemCode(126));

    await runCheck('P04-items-exact-pages-beyond-100', async () => {
      const cold = await timed(() => readItemPages(bulk));
      const rows = cold.value.flatMap((page) => page.rows);
      assert.equal(cold.value.length, 6, 'six pages of 25 rows');
      assert.deepEqual(rows.map((row) => row.externalItemId).sort(), Array.from({ length: ITEM_COUNT }, (_, index) => itemCode(index)).sort(), 'exact vendor id set');
      assert.equal(new Set(rows.map((row) => row.externalItemId)).size, ITEM_COUNT, 'no repeated row across pages');
      const byCode = new Map(rows.map((row) => [row.code, row]));
      const ambiguous = byCode.get(itemCode(AMBIGUOUS_INDEX));
      assert.equal(ambiguous.decision, 'LINK_AMBIGUOUS', 'two CRM items share the SKU of row 116');
      assert.ok(!ambiguous.suggestedInternalItemId, 'an ambiguous SKU never suggests one item');
      const suggested = byCode.get(itemCode(SUGGESTED_INDEX));
      assert.equal(suggested.decision, 'LINK_SUGGESTED');
      assert.equal(suggested.suggestedInternalItemId, crm.suggested, 'exact CRM identity suggested for row 106');
      assert.equal(byCode.get(itemCode(126)).suggestedInternalItemId, crm.raceTarget);
      const pageOfAmbiguous = cold.value.findIndex((page) => page.rows.some((row) => row.code === itemCode(AMBIGUOUS_INDEX)));
      metrics.itemsColdFullRead = { pages: cold.value.length, ms: Math.round(cold.ms) };
      return { rows: rows.length, pages: cold.value.length, snapshot: cold.value[0].snapshot?.syncStatus, ambiguousOnPage: pageOfAmbiguous + 1,
        decisions: rows.reduce((counts, row) => ({ ...counts, [row.decision]: (counts[row.decision] ?? 0) + 1 }), {}) };
    });

    await runCheck('P04-items-apply-in-batches-exact-links', async () => {
      const rows = (await readItemPages(bulk)).flatMap((page) => page.rows);
      const chosen = rows.filter((row) => {
        const index = Number(row.code) - codeBase;
        return index !== AMBIGUOUS_INDEX && !RESERVED.includes(index);
      }).sort((left, right) => Number(left.code) - Number(right.code));
      assert.equal(chosen.length, 124);
      const batchMs = [];
      for (let offset = 0; offset < chosen.length; offset += 25) {
        const batch = chosen.slice(offset, offset + 25);
        const applied = await timed(() => applyItems(sessionOne, bulk, batch.map((row) => itemSelection(row))));
        assert.equal(applied.value.success, true, 'batch failed: ' + JSON.stringify(applied.value).slice(0, 500));
        batchMs.push(Math.round(applied.ms));
      }
      const links = itemLinks(bulk);
      assert.equal(links.length, 124, 'one link per applied vendor item');
      assert.deepEqual(links.map((link) => link.externalItemId).sort(), chosen.map((row) => row.externalItemId).sort());
      assert.equal(new Set(links.map((link) => link.itemId)).size, 124, 'no CRM item linked twice');
      const suggestedLink = links.find((link) => link.externalItemId === itemCode(SUGGESTED_INDEX));
      assert.equal(suggestedLink.itemId, crm.suggested, 'row 106 linked to the existing CRM item, not a copy');
      for (const link of links) if (link.itemId !== crm.suggested) {
        assert.equal(link.itemId, stableImportId('item', bulk, link.externalItemId), 'created item has its deterministic identity');
        fixtures.itemIds.add(link.itemId);
      }
      assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE sku = ${lit(itemCode(AMBIGUOUS_INDEX))} AND "deletedAt" IS NULL`), '2', 'ambiguous row not written');
      state.linkedItems = links;
      const again = await applyItems(sessionTwo, bulk, chosen.slice(100).map((row) => itemSelection(row)));
      const linksAfterRepeat = itemLinks(bulk);
      assert.deepEqual(linksAfterRepeat, links, 'repeating the last batch from another session adds or moves no link');
      metrics.itemApplyBatches = { batches: batchMs.length, ms: batchMs, p50: percentile(batchMs, 0.5), p95: percentile(batchMs, 0.95) };
      return { links: links.length, batches: batchMs.length, repeatedBatch: codeOf(again) };
    });

    await runCheck('P04-items-relinked-pages-and-search-scope', async () => {
      const rows = (await readItemPages(bulk)).flatMap((page) => page.rows);
      const linkByExternal = new Map(state.linkedItems.map((link) => [link.externalItemId, link]));
      for (const row of rows) {
        const link = linkByExternal.get(row.externalItemId);
        if (link) {
          assert.equal(row.existingLinkId, link.id, `row ${row.code} shows its exact link`);
          assert.notEqual(row.decision, 'CREATE', `linked row ${row.code} is never offered for creation`);
        } else {
          assert.ok(!row.existingLinkId, `unlinked row ${row.code} shows no link`);
        }
      }
      const beyond = rows.filter((row) => Number(row.code) - codeBase >= 100 && linkByExternal.has(row.externalItemId));
      assert.ok(beyond.length >= 20, 'links beyond row 100 are recognized');
      const searched = (await readItemPages(bulk, { search: `${TAG} کالا 12`, refresh: false })).flatMap((page) => page.rows);
      assert.deepEqual(searched.map((row) => row.code).sort(), [12, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129].map(itemCode).sort(), 'search scope is exact');
      const exact = (await readItemPages(bulk, { search: itemCode(AMBIGUOUS_INDEX), refresh: false })).flatMap((page) => page.rows);
      assert.deepEqual(exact.map((row) => [row.code, row.decision]), [[itemCode(AMBIGUOUS_INDEX), 'LINK_AMBIGUOUS']]);
      return { linkedBeyond100: beyond.length, searchRows: searched.length, decisions: rows.reduce((counts, row) => ({ ...counts, [row.decision]: (counts[row.decision] ?? 0) + 1 }), {}) };
    });

    await runCheck('P04-parties-exact-pages-and-apply', async () => {
      const pages = await readPartyPages(bulk);
      const rows = pages.flatMap((page) => page.rows);
      assert.deepEqual(rows.map((row) => row.externalPartyId).sort(), Array.from({ length: PARTY_COUNT }, (_, index) => partyId(index)).sort(), 'exact vendor customer set');
      const chosen = Array.from({ length: 125 }, (_, index) => partyId(index));
      const batchMs = [];
      for (let offset = 0; offset < chosen.length; offset += 25) {
        const applied = await timed(() => applyParties(sessionOne, bulk, chosen.slice(offset, offset + 25).map((externalPartyId) => ({ externalPartyId, createNew: true }))));
        assert.equal(applied.value.success, true, 'party batch failed: ' + JSON.stringify(applied.value).slice(0, 500));
        const statuses = (applied.value.outcome?.results ?? []).map((row) => row.status);
        assert.ok(statuses.length === 25 && statuses.every((status) => status === 'CREATED_CUSTOMER'), 'party batch outcome: ' + JSON.stringify(statuses));
        batchMs.push(Math.round(applied.ms));
      }
      const links = partyLinks(bulk);
      assert.equal(links.length, 125);
      assert.deepEqual(links.map((link) => link.externalPartyId).sort(), [...chosen].sort());
      assert.equal(new Set(links.map((link) => link.internalPartyId)).size, 125, 'one CRM customer per vendor customer');
      assert.equal(sql(`SELECT count(*) FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "deletedAt" IS NULL`), '125');
      state.linkedParties = links;
      const after = (await readPartyPages(bulk)).flatMap((page) => page.rows);
      const linkByExternal = new Map(links.map((link) => [link.externalPartyId, link]));
      for (const row of after) {
        const link = linkByExternal.get(row.externalPartyId);
        if (link) assert.equal(row.existingLinkId, link.id, `customer row ${row.externalPartyId} shows its exact link`);
      }
      metrics.partyApplyBatches = { batches: batchMs.length, ms: batchMs, p50: percentile(batchMs, 0.5), p95: percentile(batchMs, 0.95) };
      return { rows: rows.length, pages: pages.length, links: links.length, linkedRowsBeyond100: after.filter((row) => linkByExternal.has(row.externalPartyId)).length - 100 };
    });

    await runCheck('P04-page-latency-and-query-counts', async () => {
      // Warm-up, then fixed samples on the first and the last page of a reused snapshot.
      const first = await rest(sessionOne, { action: 'accounting-import-preview-items-page', connectionId: bulk, search: '', cursor: null, pageSize: 25, refresh: true });
      const snapshotId = first.page.snapshot?.snapshotId;
      const pageRequest = (pageNumber) => ({ action: 'accounting-import-preview-items-page', connectionId: bulk, search: '', cursor: null, pageSize: 25,
        refresh: false, ...(snapshotId ? { snapshotId, pageNumber } : {}) });
      for (let index = 0; index < 3; index += 1) await rest(sessionOne, pageRequest(6));
      const samples = [];
      for (let index = 0; index < 20; index += 1) {
        const pageNumber = index % 2 === 0 ? 1 : 6;
        const sample = await timed(() => rest(sessionOne, pageRequest(pageNumber)));
        assert.equal(sample.value.success, true);
        samples.push(Math.round(sample.ms));
      }
      const refreshSamples = [];
      for (let index = 0; index < 5; index += 1) {
        const sample = await timed(() => rest(sessionOne, { action: 'accounting-import-preview-items-page', connectionId: bulk, search: '', cursor: null, pageSize: 25, refresh: true }));
        refreshSamples.push(Math.round(sample.ms));
      }
      const warmScans = await measureScans(() => rest(sessionOne, pageRequest(6)));
      const coldScans = await measureScans(() => rest(sessionOne, { action: 'accounting-import-preview-items-page', connectionId: bulk, search: '', cursor: null, pageSize: 25, refresh: true }));
      const partyScans = await measureScans(() => rest(sessionOne, { action: 'accounting-import-preview-parties-page', connectionId: bulk, search: '', cursor: null, pageSize: 25, refresh: true }));
      metrics.itemPage = {
        warm: { samples: samples.length, p50: percentile(samples, 0.5), p95: percentile(samples, 0.95), pages: [1, 6] },
        refresh: { samples: refreshSamples.length, p50: percentile(refreshSamples, 0.5), p95: percentile(refreshSamples, 0.95) },
        warmScans: { ...warmScans, value: undefined }, coldScans: { ...coldScans, value: undefined },
      };
      metrics.partyPageRefreshScans = { ...partyScans, value: undefined };
      return { warm: metrics.itemPage.warm, refresh: metrics.itemPage.refresh, warmTableScans: warmScans.tableScansTotal, coldTableScans: coldScans.tableScansTotal,
        partyColdTableScans: partyScans.tableScansTotal, snapshotReused: Boolean(snapshotId) };
    });

    await runCheck('P04-outbound-item-push-beyond-100', async () => {
      const beyond = state.linkedItems.find((link) => link.externalItemId === itemCode(110));
      assert.ok(beyond, 'item 111 linked');
      const linkPosition = json(`SELECT json_build_object('position', count(*)) FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(bulk)} AND "deletedAt" IS NULL
        AND ("createdAt", id) <= (SELECT "createdAt", id FROM ${table('_accountingItemLink')} WHERE id = ${lit(beyond.id)})`).position;
      assert.ok(linkPosition > 100, 'the chosen link is past the first hundred: ' + linkPosition);
      const vendorBefore = kvValue(bulk).items.length;
      const preview = await rest(sessionOne, { action: 'accounting-outbound-preview-item-push', connectionId: bulk, itemId: beyond.itemId, changedFields: ['price'] });
      assert.equal(preview.success, true, JSON.stringify(preview).slice(0, 400));
      assert.equal(preview.preview.link?.externalItemId, itemCode(110), 'the link past 100 is found');
      assert.notEqual(preview.preview.decision.kind, 'CREATE', 'a linked item is never created a second time');
      const executed = await rest(sessionOne, { action: 'accounting-outbound-execute-item-push', connectionId: bulk, itemId: beyond.itemId, changedFields: ['price'] });
      assert.equal(kvValue(bulk).items.length, vendorBefore, 'no vendor item added for a linked item');
      assert.equal(kvValue(bulk).items.filter((item) => item.code === itemCode(110)).length, 1);
      // A new CRM item cannot be pushed without a published price, and publishing one would
      // change the owner's price list; the concurrent create direction runs on a new customer.
      const created = await graphql(sessionOne, 'mutation($data: PersonCreateInput!) { createPerson(data: $data) { id } }', { data: {
        name: { firstName: TAG, lastName: 'PUSH-NEW' }, nationalCode: `6${seed6}900`,
        phones: { primaryPhoneNumber: `9${seed6.slice(1)}9900`, primaryPhoneCountryCode: 'IR', primaryPhoneCallingCode: '+98' } } });
      const newPersonId = created.data?.createPerson?.id;
      assert.ok(isUuid(newPersonId), 'createPerson failed: ' + JSON.stringify(created).slice(0, 300));
      const partiesBefore = kvValue(bulk).parties.length;
      const partyPreview = await rest(sessionOne, { action: 'accounting-outbound-preview-party-push', connectionId: bulk, partyType: 'PERSON', internalPartyId: newPersonId });
      assert.equal(partyPreview.preview?.mode, 'CREATE', JSON.stringify(partyPreview).slice(0, 400));
      const [pushOne, pushTwo] = await Promise.all([sessionOne, sessionTwo].map((token) => rest(token, { action: 'accounting-outbound-execute-party-push',
        connectionId: bulk, partyType: 'PERSON', internalPartyId: newPersonId, expectedFingerprint: partyPreview.preview.fingerprint })));
      assert.equal(kvValue(bulk).parties.length, partiesBefore + 1, 'two sessions create the vendor customer exactly once');
      assert.equal(partyLinks(bulk, `"internalPartyId" = ${lit(newPersonId)}`).length, 1, 'exactly one link for the pushed customer');
      const after = await rest(sessionOne, { action: 'accounting-outbound-preview-party-push', connectionId: bulk, partyType: 'PERSON', internalPartyId: newPersonId });
      assert.notEqual(after.preview?.decision?.kind, 'CREATE');
      return { linkPosition, linkedDecision: preview.preview.decision.kind, linkedExecute: codeOf(executed), concurrentCustomerCreate: [codeOf(pushOne), codeOf(pushTwo)],
        ledger: ledger(bulk, newPersonId), afterDecision: after.preview?.decision?.kind, partyLinksTotal: partyLinks(bulk).length };
    });

    let bulkQuotation = null;
    await runCheck('P04-121-line-quotation-sealed-and-sent-once', async () => {
      const person = state.linkedParties[0];
      const items = state.linkedItems.slice(0, 121).map((link) => ({ itemId: link.itemId,
        name: sql(`SELECT name FROM ${table('_catalogItem')} WHERE id = ${lit(link.itemId)}`) }));
      assert.equal(items.length, 121);
      const saved = await timed(() => issue(bulkQuotationPayload(`${TAG} 121 lines`, person.internalPartyId, items)));
      bulkQuotation = saved.value;
      const sealed = json(`SELECT json_build_object('lines', (SELECT count(*) FROM ${table('_quotationLine')} WHERE "quotationId" = ${lit(bulkQuotation.id)} AND "deletedAt" IS NULL),
        'revisions', (SELECT count(*) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(bulkQuotation.id)}),
        'status', (SELECT status FROM ${table('_quotation')} WHERE id = ${lit(bulkQuotation.id)}),
        'total', (SELECT "totalExact"::text FROM ${table('_quotation')} WHERE id = ${lit(bulkQuotation.id)}))`);
      assert.deepEqual({ lines: sealed.lines, revisions: sealed.revisions, status: sealed.status }, { lines: 121, revisions: 1, status: 'READY_TO_SEND' });
      const documentsBefore = proformas(bulk).length;
      const reviewed = await rest(sessionOne, { action: 'accounting-outbound-preview-quotation-export', connectionId: bulk, quotationId: bulkQuotation.id });
      assert.equal(reviewed.preview?.decision?.kind, 'READY', JSON.stringify(reviewed).slice(0, 600));
      assert.equal(reviewed.preview.documentPreview.totals.total, '131890.000000');
      // Two independent sessions press send on the same reviewed document at the same moment.
      const [first, second] = await Promise.all([sessionOne, sessionTwo].map((token) => rest(token, { action: 'accounting-outbound-execute-quotation-export',
        connectionId: bulk, quotationId: bulkQuotation.id, expectedFingerprint: reviewed.preview.expectedFingerprint })));
      const documents = proformas(bulk);
      assert.equal(documents.length, documentsBefore + 1, 'exactly one vendor document');
      assert.deepEqual(ledger(bulk, bulkQuotation.id), ['SUCCEEDED:QUOTATION_REVISION_PUSH'], 'exactly one ledger claim');
      const document = documents[documents.length - 1];
      const productRows = (document.rows ?? []).length;
      assert.ok(productRows >= 121, 'every sealed line reached the vendor document: ' + productRows);
      metrics.bulkQuotation = { saveAndIssueMs: Math.round(saved.ms) };
      return { quotation: bulkQuotation.number, lines: sealed.lines, total: sealed.total, outcomes: [codeOf(first), codeOf(second)],
        vendorDocumentRows: productRows, vendorDocumentKeys: Object.keys(document) };
    });

    await runCheck('P04-unpaged-snapshot-ceiling-is-explicit', async () => {
      const ceiling = await saveConnection('Ceiling');
      seedKv(ceiling, { items: Array.from({ length: 20001 }, (_, index) => ({ ...vendorItem(1000 + index), name: `${TAG} سقف ${index}` })), parties: [], nextDocumentNumber: 1 });
      const read = await timed(() => rest(sessionOne, { action: 'accounting-import-preview-items-page', connectionId: ceiling, search: '', cursor: null, pageSize: 25, refresh: true }));
      const snapshot = read.value.page?.snapshot ?? {};
      assert.equal(read.value.success, true, JSON.stringify(read.value).slice(0, 400));
      assert.equal(snapshot.syncStatus, 'INCOMPLETE', 'a bounded prefix is never presented as the whole catalog');
      assert.equal(snapshot.incompleteReason, 'SNAPSHOT_LIMIT_REACHED');
      assert.equal(snapshot.truncation?.taken, 20000);
      assert.equal(read.value.page.totalKnown, 20000);
      assert.equal(itemLinks(ceiling).length, 0, 'reading wrote no link');
      return { ms: Math.round(read.ms), snapshot: { syncStatus: snapshot.syncStatus, incompleteReason: snapshot.incompleteReason, truncation: snapshot.truncation },
        hardMaximumRefusal: 'REMOTE_DATASET_TOO_LARGE above ACCOUNTING_REMOTE_SNAPSHOT_HARD_MAX (env-only; unit test accounting-read-strategy.test.ts)' };
    });

    await runCheck('P05-same-item-and-customer-received-twice', async () => {
      const rows = (await readItemPages(bulk, { search: itemCode(125), refresh: true })).flatMap((page) => page.rows);
      const row = rows.find((candidate) => candidate.code === itemCode(125));
      assert.equal(row?.decision, 'CREATE');
      const itemOutcomes = await Promise.all([sessionOne, sessionTwo].map((token) => applyItems(token, bulk, [itemSelection(row)])));
      const links = itemLinks(bulk, `"externalItemId" = ${lit(itemCode(125))}`);
      assert.equal(links.length, 1, 'one link for one vendor item');
      assert.equal(links[0].itemId, stableImportId('item', bulk, itemCode(125)));
      assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE name = ${lit(itemName(125))}`), '1', 'one CRM item');
      fixtures.itemIds.add(links[0].itemId);
      const partyOutcomes = await Promise.all([sessionOne, sessionTwo].map((token) => applyParties(token, bulk, [{ externalPartyId: partyId(125), createNew: true }])));
      const customer = partyLinks(bulk, `"externalPartyId" = ${lit(partyId(125))}`);
      assert.equal(customer.length, 1, 'one link for one vendor customer');
      assert.equal(sql(`SELECT count(*) FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "nameLastName" = 'P125'`), '1', 'one CRM customer');
      return { item: itemOutcomes.map(codeOf), customer: partyOutcomes.map(codeOf) };
    });

    await runCheck('P05-link-versus-catalog-save', async () => {
      const row = (await readItemPages(bulk, { search: itemCode(126), refresh: true })).flatMap((page) => page.rows).find((candidate) => candidate.code === itemCode(126));
      assert.equal(row?.suggestedInternalItemId, crm.raceTarget);
      const renamed = `${TAG} race target renamed`;
      const [linked, saved] = await Promise.all([
        applyItems(sessionOne, bulk, [itemSelection(row)]),
        graphql(sessionTwo, 'mutation($id: UUID!, $data: CatalogItemUpdateInput!) { updateCatalogItem(id: $id, data: $data) { id name } }', { id: crm.raceTarget, data: { name: renamed } }),
      ]);
      const links = itemLinks(bulk, `"externalItemId" = ${lit(itemCode(126))}`);
      assert.deepEqual(links.map((link) => link.itemId), [crm.raceTarget], 'linked to the existing item exactly once');
      assert.equal(sql(`SELECT name FROM ${table('_catalogItem')} WHERE id = ${lit(crm.raceTarget)}`), renamed, 'the concurrent save is kept');
      assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE id = ${lit(stableImportId('item', bulk, itemCode(126)))}`), '0', 'no duplicate item created');
      return { link: codeOf(linked), save: saved.data?.updateCatalogItem ? 'OK' : JSON.stringify(saved.errors ?? saved).slice(0, 200) };
    });

    await runCheck('P05-failure-after-first-write-rolls-back', async () => {
      const rows = (await readItemPages(bulk, { search: `${TAG} کالا 12`, refresh: true })).flatMap((page) => page.rows);
      const first = rows.find((row) => row.code === itemCode(127));
      const second = rows.find((row) => row.code === itemCode(128));
      // A row already holding the second item's deterministic id makes the batch fail after the
      // first item was written in the same transaction.
      const blocker = await createCatalogItem('blocker', `${TAG}-BLOCKER`, stableImportId('item', bulk, itemCode(128)));
      const refused = await applyItems(sessionOne, bulk, [itemSelection(first), itemSelection(second)]);
      assert.equal(refused.success, false, 'the batch must fail: ' + JSON.stringify(refused).slice(0, 300));
      assert.equal(itemLinks(bulk, `"externalItemId" IN (${lit(itemCode(127))}, ${lit(itemCode(128))})`).length, 0, 'no partial link');
      assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE id = ${lit(stableImportId('item', bulk, itemCode(127)))}`), '0', 'first write rolled back');
      assert.equal(sql(`SELECT sku FROM ${table('_catalogItem')} WHERE id = ${lit(blocker)}`), `${TAG}-BLOCKER`, 'blocker unchanged');
      const retried = await applyItems(sessionOne, bulk, [itemSelection(first)]);
      assert.equal(retried.success, true, 'the rolled-back row applies cleanly afterwards');
      fixtures.itemIds.add(stableImportId('item', bulk, itemCode(127)));
      return { refused: codeOf(refused), retried: codeOf(retried) };
    });

    await runCheck('P06-draft-save-versus-issue', async () => {
      const person = state.linkedParties[1];
      const item = { itemId: state.linkedItems[1].itemId, name: itemName(1) };
      const draft = await rest(sessionOne, bulkQuotationPayload(`${TAG} save vs issue`, person.internalPartyId, [item]));
      assert.equal(draft.success, true, JSON.stringify(draft).slice(0, 300));
      fixtures.quotations.push(draft.quotationId);
      const edit = { ...bulkQuotationPayload(`${TAG} save vs issue edited`, person.internalPartyId, [item]), quotationId: draft.quotationId, expectedVersion: draft.version };
      const [saved, moved] = await Promise.all([
        rest(sessionOne, edit),
        rest(sessionTwo, { action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: draft.version }),
      ]);
      const outcomes = [codeOf(saved), codeOf(moved)];
      assert.equal(outcomes.filter((code) => code === 'OK').length, 1, 'exactly one of save and issue wins: ' + outcomes.join(','));
      const row = json(`SELECT json_build_object('status', status, 'name', name, 'version', version) FROM ${table('_quotation')} WHERE id = ${lit(draft.quotationId)}`);
      assert.equal(row.version, draft.version + 1, 'one write applied');
      if (saved.success) assert.deepEqual([row.status, row.name], ['DRAFT', `${TAG} save vs issue edited`]);
      else assert.deepEqual([row.status, row.name], ['PENDING_INTERNAL_APPROVAL', `${TAG} save vs issue`]);
      assert.equal(sql(`SELECT count(*) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(draft.quotationId)}`), '0', 'no seal from a lost race');
      return { outcomes, final: row };
    });

    await runCheck('P06-limited-user-and-foreign-destination-refused', async () => {
      const before = { links: itemLinks(bulk).length, parties: partyLinks(bulk).length, documents: proformas(bulk).length };
      const row = (await readItemPages(bulk, { search: itemCode(129), refresh: true })).flatMap((page) => page.rows).find((candidate) => candidate.code === itemCode(129));
      const limited = {
        applyItems: codeOf(await applyItems(limitedToken, bulk, [itemSelection(row)])),
        applyParties: codeOf(await applyParties(limitedToken, bulk, [{ externalPartyId: partyId(129), createNew: true }])),
        exportQuotation: codeOf(await rest(limitedToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: bulk, quotationId: bulkQuotation?.id, expectedFingerprint: 'f'.repeat(64) })),
        pushItem: codeOf(await rest(limitedToken, { action: 'accounting-outbound-execute-item-push', connectionId: bulk, itemId: state.linkedItems[0].itemId, changedFields: ['price'] })),
      };
      for (const [route, code] of Object.entries(limited)) assert.notEqual(code, 'OK', `limited user ${route} must be refused`);
      const other = await saveConnection('Other destination');
      const elsewhere = await sendQuotation(sessionOne, other, bulkQuotation.id);
      assert.notEqual(codeOf(elsewhere.sent), 'OK', 'a document sent to one destination is not sent to another');
      const after = { links: itemLinks(bulk).length, parties: partyLinks(bulk).length, documents: proformas(bulk).length };
      assert.deepEqual(after, before, 'refusals wrote nothing');
      assert.equal(proformas(other).length, 0);
      return { limited, otherDestination: { preview: elsewhere.reviewed.preview?.decision?.kind ?? codeOf(elsewhere.reviewed), execute: codeOf(elsewhere.sent) } };
    });

    await runCheck('P06-generic-write-guards', async () => {
      const operation = sql(`SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(bulk)} ORDER BY "createdAt" LIMIT 1`);
      const revision = sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(bulkQuotation.id)} LIMIT 1`);
      const itemLink = state.linkedItems[0].id;
      const before = { operation: digest('_accountingSyncOperation', `WHERE t.id = ${lit(operation)}`), revision: digest('_quotationRevision', `WHERE t.id = ${lit(revision)}`),
        connection: digest('_accountingConnection', `WHERE t.id = ${lit(bulk)}`), itemLink: digest('_accountingItemLink', `WHERE t.id = ${lit(itemLink)}`) };
      const attempt = async (label, query, variables) => {
        const body = await graphql(sessionOne, query, variables);
        return [label, body.errors?.length ? (body.errors[0].extensions?.code ?? 'ERROR') + ': ' + String(body.errors[0].message).slice(0, 90) : 'ALLOWED'];
      };
      const graph = Object.fromEntries(await Promise.all([
        attempt('accountingSyncOperation.updateMany', 'mutation($id: UUID!) { updateAccountingSyncOperations(filter: { id: { eq: $id } }, data: { state: PENDING }) { id } }', { id: operation }),
        attempt('accountingSyncOperation.deleteOne', 'mutation($id: UUID!) { deleteAccountingSyncOperation(id: $id) { id } }', { id: operation }),
        attempt('accountingSyncOperation.restoreMany', 'mutation($id: UUID!) { restoreAccountingSyncOperations(filter: { id: { eq: $id } }) { id } }', { id: operation }),
        attempt('accountingSyncOperation.mergeMany', 'mutation($id: UUID!) { mergeAccountingSyncOperations(ids: [$id, $id], conflictPriorityIndex: 0) { id } }', { id: operation }),
        attempt('accountingConnection.updateMany', 'mutation($id: UUID!) { updateAccountingConnections(filter: { id: { eq: $id } }, data: { isActive: false }) { id } }', { id: bulk }),
        attempt('accountingConnection.deleteOne', 'mutation($id: UUID!) { deleteAccountingConnection(id: $id) { id } }', { id: bulk }),
        attempt('accountingConnection.mergeMany', 'mutation($id: UUID!) { mergeAccountingConnections(ids: [$id, $id], conflictPriorityIndex: 0) { id } }', { id: bulk }),
        attempt('quotationRevision.updateMany', 'mutation($id: UUID!) { updateQuotationRevisions(filter: { id: { eq: $id } }, data: { snapshotHash: "forged" }) { id } }', { id: revision }),
        attempt('quotationRevision.deleteOne', 'mutation($id: UUID!) { deleteQuotationRevision(id: $id) { id } }', { id: revision }),
        attempt('quotationRevision.restoreOne', 'mutation($id: UUID!) { restoreQuotationRevision(id: $id) { id } }', { id: revision }),
        attempt('accountingItemLink.updateMany (read-back only)', 'mutation($id: UUID!) { updateAccountingItemLinks(filter: { id: { eq: $id } }, data: { remoteVersion: "t17-guard-probe" }) { id } }', { id: itemLink }),
      ]));
      const restPatch = await fetch(`${API}/rest/accountingSyncOperations/${operation}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionOne}` },
        body: JSON.stringify({ state: 'PENDING' }) });
      const restDelete = await fetch(`${API}/rest/accountingConnections/${bulk}`, { method: 'DELETE', headers: { Authorization: `Bearer ${sessionOne}` } });
      const after = { operation: digest('_accountingSyncOperation', `WHERE t.id = ${lit(operation)}`), revision: digest('_quotationRevision', `WHERE t.id = ${lit(revision)}`),
        connection: digest('_accountingConnection', `WHERE t.id = ${lit(bulk)}`), itemLink: digest('_accountingItemLink', `WHERE t.id = ${lit(itemLink)}`) };
      for (const [label, outcome] of Object.entries(graph)) if (!label.startsWith('accountingItemLink')) assert.notEqual(outcome, 'ALLOWED', label + ' must be refused');
      assert.ok(restPatch.status >= 400 && restDelete.status >= 400, `REST writes refused (${restPatch.status}/${restDelete.status})`);
      assert.deepEqual({ operation: after.operation, revision: after.revision, connection: after.connection }, { operation: before.operation, revision: before.revision, connection: before.connection },
        'guarded rows unchanged');
      return { graphql: graph, rest: { 'PATCH accountingSyncOperations/:id': restPatch.status, 'DELETE accountingConnections/:id': restDelete.status },
        itemLinkChanged: after.itemLink !== before.itemLink, apiKey: 'NOT_RUN: creating an API key would add a workspace credential; the guards key on the Quotation application principal, so an API key is refused by the same check' };
    });

    await runCheck('R05-draft-one-rial-action-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      const person = state.linkedParties[2].internalPartyId;
      const item = { itemId: state.linkedItems[2].itemId, name: itemName(2) };
      const defaultBefore = digest('_roundingRule');
      const rounded = await rest(sessionOne, roundingPayload(`${TAG} R05 draft`, person, item, 1000n));
      assert.equal(rounded.success, true, JSON.stringify(rounded).slice(0, 400));
      fixtures.quotations.push(rounded.quotationId);
      const exact = await rest(sessionOne, roundingPayload(`${TAG} R05 exact`, person, item, 1n));
      assert.equal(exact.success, true);
      fixtures.quotations.push(exact.quotationId);
      const locked = await issue(roundingPayload(`${TAG} R05 locked`, person, item, 1000n));
      // The built-in choice is reserved: it cannot carry a larger step or pose as a stored rule.
      const reserved = (overrides) => {
        const payload = roundingPayload(`${TAG} R05 reserved`, person, item, overrides.roundingStepRials === '1000' ? 1000n : 1n);
        return rest(sessionOne, { ...payload, header: { ...payload.header, roundingRuleCode: 'NO_COMMERCIAL_ROUNDING', roundingRuleName: 'بدون رند کردن', ...overrides } });
      };
      const reservedLargerStep = await reserved({ roundingStepRials: '1000', roundingRuleRecordId: null });
      const reservedWithRecord = await reserved({ roundingStepRials: '1', roundingRuleRecordId: ROUNDING_STEP_1000_ID });
      for (const refused of [reservedLargerStep, reservedWithRecord]) {
        if (refused.quotationId) fixtures.quotations.push(refused.quotationId);
        assert.equal(refused.success, false, 'the reserved choice is validated on the server: ' + JSON.stringify(refused).slice(0, 300));
      }
      const lockedHeader = json(`SELECT json_build_object('total', "totalExact"::text, 'preRound', "preRoundTotalExact"::text, 'rounding', "roundingExact"::text, 'step', "roundingStepRials")
        FROM ${table('_quotation')} WHERE id = ${lit(locked.id)}`);
      assert.deepEqual({ total: Number(lockedHeader.total), preRound: Number(lockedHeader.preRound), rounding: Number(lockedHeader.rounding), step: lockedHeader.step },
        { total: 8764000, preRound: 8764800, rounding: -800, step: '1000' }, 'the rounded mode keeps pre-round total, adjustment and payable');

      browser ??= await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      const warning = 'اختلاف رند در سند ثبت می‌شود؛ انتقال آن به آسان هنوز تأیید نشده است.';
      const openDraft = async (quotationId) => {
        await page.goto(`${BASE}/object/quotation/${quotationId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
        const form = page.locator('.qd-form').first();
        await form.waitFor({ state: 'visible', timeout: 90000 });
        await page.getByText(item.name, { exact: false }).first().waitFor({ state: 'attached' }).catch(() => undefined);
        await page.waitForTimeout(2500);
        return form;
      };
      const formText = async (form) => toLatinDigits(await form.innerText());
      const actionButton = () => page.getByRole('button', { name: 'انتخاب بدون رند کردن', exact: true });

      let form = await openDraft(exact.quotationId);
      assert.equal(await page.getByText(warning).count(), 0, 'no warning on an exact draft');
      assert.equal(await actionButton().count(), 0, 'no action on an exact draft');
      form = await openDraft(locked.id);
      assert.equal(await actionButton().count(), 0, 'no action on a locked document');

      form = await openDraft(rounded.quotationId);
      await page.getByText(warning).waitFor({ state: 'visible' });
      const roundingOptions = await form.locator('select').evaluateAll((selects) => selects
        .map((select) => Array.from(select.options).map((option) => option.textContent.trim()))
        .find((options) => options.includes('بدون رند کردن (تا ریال)')) ?? []);
      assert.ok(roundingOptions.some((option) => option.includes('۱۰۰۰')), 'named rules stay available next to the built-in choice: ' + roundingOptions.join(' | '));
      // The form may display tomans; each rial amount below is matched in either unit.
      const beforeText = await formText(form);
      assert.ok(beforeText.includes('876400') && !beforeText.includes('876480'), 'rounded total shown before the action: ' + beforeText.slice(-600));
      await page.screenshot({ path: path.join(OUT_DIR, 'r05-draft-rounding-warning.png'), fullPage: true });
      await actionButton().click();
      await page.getByText(warning).waitFor({ state: 'detached' });
      const afterText = await formText(form);
      assert.ok(afterText.includes('876480'), 'exact total shown after the action: ' + afterText.slice(-600));
      for (const amount of ['47808', '31872', '45200']) assert.ok(afterText.includes(amount), `${amount} unchanged on screen`);
      assert.equal(await actionButton().count(), 0, 'the action disappears once the difference is gone');
      await page.screenshot({ path: path.join(OUT_DIR, 'r05-draft-one-rial-selected.png'), fullPage: true });
      await page.getByRole('button', { name: /ذخیره تغییرات|ذخیره پیش‌نویس/ }).first().click();
      let stored = null;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await page.waitForTimeout(1000);
        stored = json(`SELECT json_build_object('total', "totalExact"::text, 'step', "roundingStepRials", 'code', "roundingRuleCode", 'recordId', "roundingRuleRecordId", 'rounding', "roundingExact"::text,
          'tax', "taxExact"::text, 'duty', "dutyExact"::text, 'discount', "lineDiscountExact"::text, 'version', version) FROM ${table('_quotation')} WHERE id = ${lit(rounded.quotationId)}`);
        if (stored.step === '1') break;
      }
      await context.close();
      activePage = null;
      assert.deepEqual({ total: Number(stored.total), step: stored.step, rounding: Number(stored.rounding), tax: Number(stored.tax), duty: Number(stored.duty), discount: Number(stored.discount) },
        { total: 8764800, step: '1', rounding: 0, tax: 796800, duty: 318720, discount: 452000 }, 'saved exactly: ' + JSON.stringify(stored));
      assert.deepEqual({ code: stored.code, recordId: stored.recordId }, { code: 'NO_COMMERCIAL_ROUNDING', recordId: null }, 'saved under the built-in choice');
      assert.equal(digest('_roundingRule'), defaultBefore, 'rounding rules and the workspace default are unchanged');

      const issued = await transitionToIssued(rounded.quotationId, stored.version);
      const documentsBefore = proformas(bulk).length;
      const { reviewed, sent } = await sendQuotation(sessionOne, bulk, issued.id);
      assert.equal(reviewed.preview?.decision?.kind, 'READY', JSON.stringify(reviewed).slice(0, 500));
      assert.equal(reviewed.preview.documentPreview.totals.total, '8764800.000000');
      assert.equal(sent.success, true, JSON.stringify(sent).slice(0, 300));
      assert.equal(proformas(bulk).length, documentsBefore + 1, 'one registration');
      assert.deepEqual(ledger(bulk, issued.id), ['SUCCEEDED:QUOTATION_REVISION_PUSH']);
      const lockedPreview = await rest(sessionOne, { action: 'accounting-outbound-preview-quotation-export', connectionId: bulk, quotationId: locked.id });
      assert.equal(lockedPreview.preview?.documentPreview?.documentError?.code, 'DOCUMENT_ROUNDING_NOT_TRANSFERABLE', 'an issued rounded document stays blocked');
      return { draft: issued.number, stored, sentTotal: reviewed.preview.documentPreview.totals.total, roundingOptions,
        roundedMode: { header: lockedHeader, transfer: lockedPreview.preview.documentPreview.documentError.code },
        reservedChoiceRefused: { largerStep: codeOf(reservedLargerStep), withStoredRecord: codeOf(reservedWithRecord) } };
    });

    await runCheck('P04-grid-pages-search-select-all-3001', async () => {
      browser ??= await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      // The grid works on the owner's default connection; its requests are redirected to the bulk fixture.
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const postData = request.postData() ?? '';
        if (request.method() !== 'POST' || !postData.includes(OWNER_DEFAULT_CONN)) return route.continue();
        const response = await route.fetch({ postData: postData.replaceAll(OWNER_DEFAULT_CONN, bulk) });
        return route.fulfill({ response, body: (await response.text()).replaceAll(bulk, OWNER_DEFAULT_CONN) });
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const tab = page.locator('.acct-rail button').filter({ hasText: 'کالاها' }).first();
      await tab.waitFor({ state: 'visible', timeout: 90000 });
      await tab.click();
      const search = async (text) => {
        const field = page.getByPlaceholder('نام یا کد کالا').first();
        await field.fill(text);
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
      };
      const rowBoxes = () => page.locator(`input[type=checkbox][aria-label^="انتخاب ${TAG}"]`);
      const visibleNames = async () => (await rowBoxes().evaluateAll((boxes) => boxes.map((box) => box.getAttribute('aria-label')))).map((label) => label.replace('انتخاب ', ''));
      await search(TAG);
      await page.waitForFunction((tag) => document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`).length > 0, TAG, { timeout: 90000 });
      const seen = new Set();
      const perPage = [];
      for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
        const names = await visibleNames();
        perPage.push(names.length);
        names.forEach((name) => seen.add(name));
        const button = page.locator('.acct-numbered-pagination').first().getByRole('button', { name: /صفحه بعد|Next page/ }).first();
        if (pageIndex === 0) assert.equal(await button.count(), 1, 'numbered pager next button');
        // The host pager stays disabled while the grid is busy; only a lasting disable ends the walk.
        let enabled = false;
        for (let wait = 0; wait < 30 && !enabled; wait += 1) {
          enabled = await button.isEnabled();
          if (!enabled) await sleep(500);
        }
        if (!enabled) break;
        const firstBefore = names[0];
        await button.click();
        await page.waitForFunction(([tag, first]) => {
          const box = document.querySelector(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`);
          return box && box.getAttribute('aria-label') !== `انتخاب ${first}`;
        }, [TAG, firstBefore], { timeout: 30000 });
      }
      const expectedNames = Array.from({ length: ITEM_COUNT }, (_, index) => itemName(index));
      const seenItems = [...seen].filter((name) => expectedNames.includes(name));
      assert.equal(seenItems.length, ITEM_COUNT, `every vendor row reachable through the pager (${seenItems.length})`);
      assert.ok(perPage.every((count) => count <= 25), 'no page above 25 rows');
      const lastPage = await rowBoxes().evaluateAll((boxes) => boxes.map((box) => ({ name: box.getAttribute('aria-label').replace('انتخاب ', ''), disabled: box.disabled })));
      const header = page.locator('input[type=checkbox][aria-label="انتخاب همه کالاهای مجاز این صفحه"]').first();
      await header.click();
      // The remote tree re-renders after the click, so the checked state arrives a moment later.
      await page.waitForFunction((tag) => Array.from(document.querySelectorAll(`input[type=checkbox][aria-label^="انتخاب ${tag}"]`)).some((box) => box.checked), TAG, { timeout: 15000 })
        .catch(() => undefined);
      const checked = await rowBoxes().evaluateAll((boxes) => boxes.filter((box) => box.checked).map((box) => box.getAttribute('aria-label').replace('انتخاب ', '')));
      assert.deepEqual(checked.sort(), lastPage.filter((row) => !row.disabled).map((row) => row.name).sort(), 'select-all takes the eligible rows of this page only');
      await page.screenshot({ path: path.join(OUT_DIR, 'p04-grid-last-page-select-all.png') });
      await header.click();
      await search(itemCode(AMBIGUOUS_INDEX));
      await page.waitForFunction((name) => {
        const boxes = Array.from(document.querySelectorAll('input[type=checkbox][aria-label^="انتخاب "]')).filter((box) => box.getAttribute('aria-label') !== 'انتخاب همه کالاهای مجاز این صفحه');
        return boxes.length === 1 && boxes[0].getAttribute('aria-label') === `انتخاب ${name}`;
      }, itemName(AMBIGUOUS_INDEX), { timeout: 30000 });
      await page.screenshot({ path: path.join(OUT_DIR, 'p04-grid-search-ambiguous.png') });
      await context.close();
      activePage = null;
      return { pages: perPage.length, rowsPerPage: perPage, reachable: seenItems.length, lastPage: lastPage.length, selectAllChecked: checked.length };
    });

    await runCheck('P06-send-versus-retire-destination', async () => {
      const person = state.linkedParties[3].internalPartyId;
      const quotation = await issue(bulkQuotationPayload(`${TAG} send vs retire`, person, [{ itemId: state.linkedItems[3].itemId, name: itemName(3) }]));
      const reviewed = await rest(sessionOne, { action: 'accounting-outbound-preview-quotation-export', connectionId: bulk, quotationId: quotation.id });
      assert.equal(reviewed.preview?.decision?.kind, 'READY');
      const documentsBefore = proformas(bulk).length;
      const [sent, retired] = await Promise.all([
        rest(sessionOne, { action: 'accounting-outbound-execute-quotation-export', connectionId: bulk, quotationId: quotation.id, expectedFingerprint: reviewed.preview.expectedFingerprint }),
        rest(sessionTwo, { action: 'accounting-connection-deactivate', recordId: bulk }),
      ]);
      const written = proformas(bulk).length - documentsBefore;
      const claims = ledger(bulk, quotation.id);
      assert.ok(written <= 1, 'at most one vendor document');
      assert.equal(claims.filter((claim) => claim.startsWith('SUCCEEDED')).length, written, 'every vendor document has exactly one closed claim');
      assert.ok(!claims.some((claim) => claim.startsWith('IN_FLIGHT')), 'no claim left in flight');
      if (!sent.success) assert.equal(written, 0, 'a refused send wrote nothing');
      assert.equal(sql(`SELECT "isActive"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(bulk)}`), retired.success ? 'false' : 'true');
      const afterRetire = await rest(sessionOne, { action: 'accounting-outbound-execute-quotation-export', connectionId: bulk, quotationId: quotation.id, expectedFingerprint: reviewed.preview.expectedFingerprint });
      assert.notEqual(codeOf(afterRetire), 'OK', 'nothing is sent once the destination is retired or the document is sent');
      assert.equal(proformas(bulk).length - documentsBefore, written);
      return { send: codeOf(sent), retire: codeOf(retired), vendorDocuments: written, claims, afterRetire: codeOf(afterRetire) };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    await sleep(3000);
    const quotationIds = fixtures.quotations.filter(isUuid).map(lit).join(',');
    const connectionIds = fixtures.connections.filter(isUuid).map(lit).join(',');
    const personIds = lines(sql(`SELECT id FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`));
    const itemIds = [...new Set([...fixtures.itemIds, ...lines(sql(`SELECT id FROM ${table('_catalogItem')} WHERE name LIKE ${lit(TAG + ' %')} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`))])].filter(isUuid);
    const linkIds = connectionIds ? lines(sql(`SELECT id FROM ${table('_accountingItemLink')} WHERE "connectionId" IN (${connectionIds})
      UNION ALL SELECT id FROM ${table('_accountingPartyLink')} WHERE "connectionId" IN (${connectionIds})
      UNION ALL SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" IN (${connectionIds})`)) : [];
    const revisionIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const lineIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const everyId = [...fixtures.quotations, ...fixtures.connections, ...personIds, ...itemIds, ...linkIds, ...revisionIds, ...lineIds].filter(isUuid);
    if (everyId.length) {
      const targets = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
      const idArray = `array[${everyId.map(lit).join(',')}]::uuid[]`;
      cleanup.timeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
        AND ("linkedRecordId" = ANY(${idArray}) OR ${targets.map((column) => `"${column}" = ANY(${idArray})`).join(' OR ')}) RETURNING id`)).length;
    }
    if (quotationIds) {
      sql(`DELETE FROM ${table('_quotationCustomerLink')} WHERE "quotationId" IN (${quotationIds}); DELETE FROM ${table('_quotationShare')} WHERE "quotationId" IN (${quotationIds});
        DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds}); DELETE FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds});
        DELETE FROM ${table('_quotation')} WHERE id IN (${quotationIds});`);
    }
    if (connectionIds) {
      sql(`DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" IN (${connectionIds});
        DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" IN (${connectionIds}); DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" IN (${connectionIds});
        DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" IN (${connectionIds}); DELETE FROM ${table('_accountingConnection')} WHERE id IN (${connectionIds});`);
      for (const connectionId of fixtures.connections) sql(`DELETE FROM core."keyValuePair" WHERE key = ${lit(mockKey(connectionId))}`);
      const connArray = `array[${connectionIds}]`;
      cleanup.snapshotRows = lines(sql(`DELETE FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND key <> 'acct-snap:index'
        AND substring(key from 'acct-snap:(?:reg:)?([0-9a-f-]{36})') = ANY(${connArray}) RETURNING id`)).length;
      sql(`UPDATE core."keyValuePair" SET value = value - (SELECT array_agg(k) FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ANY(${connArray}))
        WHERE key = 'acct-snap:index' AND EXISTS (SELECT 1 FROM jsonb_object_keys(value) k WHERE split_part(k, '|', 1) = ANY(${connArray}))`);
      cleanup.snapshotLeft = sql(`SELECT count(*) FROM core."keyValuePair" WHERE key LIKE 'acct-snap:%' AND EXISTS (SELECT 1 FROM unnest(${connArray}) c WHERE position(c IN key) > 0 OR (key = 'acct-snap:index' AND value::text LIKE '%' || c || '%'))`);
    }
    if (personIds.length) cleanup.persons = lines(sql(`DELETE FROM ${table('person')} WHERE id IN (${personIds.map(lit).join(',')}) RETURNING id`)).length;
    if (itemIds.length) cleanup.items = lines(sql(`DELETE FROM ${table('_catalogItem')} WHERE id IN (${itemIds.map(lit).join(',')}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    // Some events land after their record is deleted and keep no target; only this run's window is swept.
    await sleep(3000);
    const timelineTargets = lines(sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = ${lit(SCHEMA)} AND table_name = 'timelineActivity' AND column_name LIKE 'target%Id'`));
    cleanup.orphanTimeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
      AND "linkedRecordId" IS NULL AND ${timelineTargets.map((column) => `"${column}" IS NULL`).join(' AND ')} RETURNING id`)).length;
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests) && JSON.stringify(countsBefore) === JSON.stringify(countsAfter) && (cleanup.snapshotLeft ?? '0') === '0';
    results['T17-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { sequence: afterDigests.sequence, counts: countsAfter, cleanup } }
      : { status: 'FAIL', error: 'owner digests or row counts changed', detail: { beforeDigests, afterDigests, countsBefore, countsAfter, cleanup } };
    console.log(preserved ? 'PASS T17-owner-preservation' : 'FAIL T17-owner-preservation');
  }

  const evidence = { stamp: STAMP, tag: TAG, installed, fixture: { items: ITEM_COUNT, customers: PARTY_COUNT, quotationLines: 121, ambiguousRow: AMBIGUOUS_INDEX + 1 }, metrics, results };
  fs.writeFileSync(path.join(OUT_DIR, 't17-acceptance-latest.json'), JSON.stringify(evidence, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T17_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T17_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T17_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

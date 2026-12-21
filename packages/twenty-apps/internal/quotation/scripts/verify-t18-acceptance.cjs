#!/usr/bin/env node
// T18 integrated internal delivery: link write guards (GraphQL, REST, bulk, API key) and one
// Mock end-to-end walk — transfer, price list, sales representative, discounts, 10% tax,
// rounding, issue, PDF, export, history, duplicate refusal and the limited user.
// Fixture-only: every row it writes is removed and the issue counter is restored.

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
const ADMIN_AUTH = process.env.T18_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const SEQUENCE_SCOPE = 'QUOTATION:1405';
const ROUNDING_STEP_1000_ID = 'eb043a59-fc46-4946-8607-2658abf1384e';
const PDFTOTEXT = process.env.CRM129_PDFTOTEXT || 'pdftotext';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t18');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T18V${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lines = (raw) => raw.split('\n').filter(Boolean);
const latin = (text) => String(text ?? '').normalize('NFKC').replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[٬,](?=\d)/g, '').replace(/[ك]/g, 'ک').replace(/[يى]/g, 'ی')
  .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '');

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
const restRecord = async (token, method, route, body) => {
  const response = await fetch(`${API}/rest/${route}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, text: (await response.text()).slice(0, 600) };
};
const codeOf = (response) => response?.success === false ? (response.code ?? 'REFUSED') : response?.success === true ? 'OK' : JSON.stringify(response).slice(0, 160);

// A hook refusal carries the guard code in its message; anything else is the engine's own refusal.
const LINK_CODES = /ACCOUNTING_LINK_(WRITE|REMOVAL)_FORBIDDEN/;
const graphOutcome = (body) => {
  if (!body.errors?.length) return { refused: false, by: 'NONE', code: 'ALLOWED' };
  const message = String(body.errors[0].message ?? '');
  const hook = message.match(LINK_CODES) ?? message.match(/[A-Z_]+_FORBIDDEN|REVISION_IMMUTABLE/);
  return { refused: true, by: hook ? 'HOOK' : 'ENGINE', code: hook ? hook[0] : `${body.errors[0].extensions?.code ?? 'ERROR'}: ${message.slice(0, 100)}` };
};
const restOutcome = ({ status, text }) => {
  const hook = text.match(LINK_CODES);
  return { refused: status >= 400, status, by: hook ? 'HOOK' : status >= 400 ? 'ENGINE' : 'NONE', code: hook ? hook[0] : text.slice(0, 120) };
};

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t18-failure-${id}-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

// ---------- owner preservation ----------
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
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%' AND "createdAt" < ${lit(runStartedAt)}::timestamptz`),
  };
};
const COUNTED = ['person', 'company', '_catalogItem', '_accountingItemLink', '_accountingPartyLink', '_accountingSyncOperation', '_accountingConnection',
  '_quotation', '_quotationLine', '_quotationRevision', '_priceList', '_price', '_priceListVersion', 'timelineActivity'];
const rowCounts = () => Object.fromEntries(COUNTED.map((name) => [name, sql(`SELECT count(*) FROM ${table(name)}`)]));

// ---------- vendor fixture ----------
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
const codeBase = 680000000 + (Number(STAMP) % 900000) * 10;
const itemCode = (index) => String(codeBase + index);
const itemName = (index) => `${TAG} کالا ${index}`;
const vendorItem = (index, version = 'v1') => ({ code: itemCode(index), externalItemId: itemCode(index), name: itemName(index), secondaryName: null, stock: null,
  isActive: true, remoteVersion: `t18-item-${index}-${version}`, sellPriceUnits: 1000 + index, salesPriceUnits: [] });
const partyId = (index) => String(71000000 + (Number(STAMP) % 90000) * 10 + index);
const nationalCode = (index) => `7${seed6}${String(index).padStart(3, '0')}`;
const vendorParty = (index, version = 'v1') => ({ externalPartyId: partyId(index), code: partyId(index), fullName: `${TAG} مشتری ${index}`, partyType: 'PERSON',
  partyTypeEvidence: 'VENDOR_EXPLICIT', firstName: TAG, lastName: `P${index}`, nationalCode: nationalCode(index),
  mobile: `09${seed6.slice(1)}${String(index).padStart(4, '0')}`, economicCode: null, remoteVersion: `t18-party-${index}-${version}` });
const MOCK_SETTINGS = { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
  specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
  financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } };

// ---------- quotation payloads ----------
const line = ({ itemId, name, sortOrder, price, rate = '0.000000', discount = '0.000000', tax, total, taxPolicy, taxBp, dutyBp, source = 'MANUAL', list = null }) => ({
  name, kind: 'PRODUCT', description: null, unit: 'عدد', unitRecordId: UNIT_RECORD_ID, quantityExact: '1.000000', unitPriceExact: price,
  grossExact: price, discountExact: discount, discountKind: rate === '0.000000' ? 'NONE' : 'RATE', discountInputExact: rate, documentDiscountExact: '0.000000',
  taxExact: tax, totalExact: total, itemId, sortOrder, taxPolicy, taxRateBasisPoints: taxBp, dutyRateBasisPoints: dutyBp,
  priceSourceKind: source, selectedPriceListId: list?.id ?? null, selectedPriceId: list?.priceId ?? null, selectedPriceValidFrom: list?.validFrom ?? null });
const header = (name, personId, overrides) => ({ name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', paymentTerms: null,
  documentDiscountKind: 'NONE', documentDiscountInputExact: '0.000000', documentDiscountExact: '0.000000', expiresAt: null, paymentDueDate: null,
  deliveryTerms: null, documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null, issuerLegalName: `شرکت آزمایشی ${TAG}`, ...overrides });
// The owner's example under TAX_1000 (6% tax + 4% duty = 10%): 7,800,000 at 5% and 620,000 at
// 10% line discount. Net 7,968,000; tax 478,080 + duty 318,720; 8,764,800 before rounding.
const ownerExample = (name, personId, items, { rounded = false, lists = [null, null], source = 'MANUAL', extraHeader = {} } = {}) => {
  const row = (index, price, rate, discount, tax, total) => line({ itemId: items[index].itemId, name: items[index].name, sortOrder: index, price, rate, discount, tax, total,
    taxPolicy: 'TAX_1000', taxBp: '600', dutyBp: '400', source, list: lists[index] });
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: header(name, personId, { taxPolicy: 'TAX_1000', taxRateBasisPoints: '600', dutyRateBasisPoints: '400',
      grossExact: '8420000.000000', lineDiscountExact: '452000.000000', netExact: '7968000.000000', taxExact: '796800.000000', dutyExact: '318720.000000',
      roundingExact: rounded ? '-800.000000' : '0.000000', totalExact: rounded ? '8764000.000000' : '8764800.000000', preRoundTotalExact: '8764800.000000',
      roundingStepRials: rounded ? '1000' : '1', roundingRuleCode: rounded ? 'STEP_1000' : 'NO_COMMERCIAL_ROUNDING',
      roundingRuleName: rounded ? 'مبنای ۱۰۰۰ ریال' : 'بدون رند کردن', roundingRuleRecordId: rounded ? ROUNDING_STEP_1000_ID : null, ...extraHeader }),
    lines: [row(0, '7800000.000000', '5.000000', '390000.000000', '741000.000000', '8151000.000000'),
      row(1, '620000.000000', '10.000000', '62000.000000', '55800.000000', '613800.000000')],
  };
};
// One base-priced line under IR_VAT_9 (6% tax + 3% duty).
const basePayload = (name, personId, item, price) => {
  const amount = (value) => `${value}.000000`;
  const tax = (price * 9n) / 100n;
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: header(name, personId, { taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300', grossExact: amount(price),
      lineDiscountExact: '0.000000', netExact: amount(price), taxExact: amount(tax), dutyExact: amount((price * 3n) / 100n), roundingExact: '0.000000',
      totalExact: amount(price + tax) }),
    lines: [line({ itemId: item.itemId, name: item.name, sortOrder: 0, price: amount(price), tax: amount(tax), total: amount(price + tax),
      taxPolicy: 'IR_VAT_9', taxBp: '600', dutyBp: '300', source: 'BASE' })],
  };
};

const pdfText = (base64, name) => {
  const file = path.join(os.tmpdir(), `${TAG}-${name}.pdf`);
  fs.writeFileSync(file, Buffer.from(base64, 'base64'));
  try { return latin(execFileSync(PDFTOTEXT, ['-enc', 'UTF-8', '-raw', file, '-'], { encoding: 'utf8' })).replace(/\s+/g, ' '); } finally { fs.rmSync(file, { force: true }); }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  const limited = await mint('pilot.b@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} ORDER BY "updatedAt" DESC LIMIT 1`);
  const fixtures = { connections: [], quotations: [], issued: 0, itemIds: new Set(), priceLists: [] };
  let browser = null;
  console.log('BEFORE', JSON.stringify({ installed, sequenceBefore, countsBefore }));
  assert.equal(installed, '0.1.136', 'the installed application is the candidate under test');
  assert.equal(sql(`SELECT count(*) FROM ${table('_catalogItem')} WHERE sku LIKE ${lit(String(codeBase).slice(0, 8) + '%')}`), '0', 'synthetic item codes already in use');
  assert.equal(sql(`SELECT count(*) FROM ${table('person')} WHERE "nationalCode" LIKE ${lit('7' + seed6 + '%')}`), '0', 'synthetic national codes already in use');

  const saveConnection = async (suffix) => {
    const name = `${TAG} ${suffix}`;
    const saved = await call(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: MOCK_SETTINGS });
    const id = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(id), 'fixture connection not saved: ' + JSON.stringify(saved).slice(0, 300));
    fixtures.connections.push(id);
    assert.equal(sql(`SELECT "adapterId" || '|' || "isDefault"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(id)}`), 'mock|false');
    return id;
  };
  const createCatalogItem = async (label, sku, extra = {}) => {
    const body = await graphql(admin, 'mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id } }',
      { data: { name: `${TAG} ${label}`, sku, kind: 'PRODUCT', unit: 'عدد', unitRecordId: UNIT_RECORD_ID, isActive: true, ...extra } });
    const id = body.data?.createCatalogItem?.id;
    assert.ok(isUuid(id), 'createCatalogItem failed: ' + JSON.stringify(body).slice(0, 400));
    fixtures.itemIds.add(id);
    return id;
  };
  const createPerson = async (lastName, code) => {
    const body = await graphql(admin, 'mutation($data: PersonCreateInput!) { createPerson(data: $data) { id } }', { data: {
      name: { firstName: TAG, lastName }, nationalCode: code } });
    const id = body.data?.createPerson?.id;
    assert.ok(isUuid(id), 'createPerson failed: ' + JSON.stringify(body).slice(0, 300));
    return id;
  };
  const itemRows = async (connectionId, search) => {
    const response = await call(admin, { action: 'accounting-import-preview-items-page', connectionId, search, cursor: null, pageSize: 25, refresh: true });
    assert.equal(response.success, true, 'item page failed: ' + JSON.stringify(response).slice(0, 300));
    return response.page.rows;
  };
  const partyRows = async (connectionId, search) => {
    const response = await call(admin, { action: 'accounting-import-preview-parties-page', connectionId, search, cursor: null, pageSize: 25, refresh: true });
    assert.equal(response.success, true, 'party page failed: ' + JSON.stringify(response).slice(0, 300));
    return response.page.rows;
  };
  const itemSelection = (row, extra = {}) => ({ externalItemId: row.externalItemId, expectedRemoteVersion: row.remoteVersion,
    unitRecordId: row.suggestedUnitRecordId || UNIT_RECORD_ID, kind: 'PRODUCT',
    ...(row.suggestedInternalItemId ? { internalItemId: row.suggestedInternalItemId } : {}), ...extra });
  const itemLinks = (connectionId) => json(`SELECT coalesce(json_agg(json_build_object('id', id, 'externalItemId', "externalItemId", 'itemId', "itemId", 'remoteVersion', "remoteVersion") ORDER BY "externalItemId"), '[]')
    FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL`);
  const partyLinks = (connectionId) => json(`SELECT coalesce(json_agg(json_build_object('id', id, 'externalPartyId', "externalPartyId", 'internalPartyId', "internalPartyId", 'remoteVersion', "remoteVersion") ORDER BY "externalPartyId"), '[]')
    FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connectionId)} AND "deletedAt" IS NULL`);
  const linkDigest = (connectionId) => ({
    items: digest('_accountingItemLink', `WHERE t."connectionId" = ${lit(connectionId)}`),
    parties: digest('_accountingPartyLink', `WHERE t."connectionId" = ${lit(connectionId)}`),
    itemCount: sql(`SELECT count(*) FROM ${table('_accountingItemLink')}`), partyCount: sql(`SELECT count(*) FROM ${table('_accountingPartyLink')}`),
  });
  const ledger = (connectionId, entityId) => json(`SELECT coalesce(json_agg(state::text || ':' || kind::text ORDER BY "createdAt"), '[]')
    FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)} AND "internalEntityId" = ${lit(entityId)}`);
  const proformas = (connectionId) => kvValue(connectionId)?.proformas ?? [];
  const saveDraft = async (payload) => {
    const draft = await call(admin, payload);
    if (draft.quotationId) fixtures.quotations.push(draft.quotationId);
    assert.equal(draft.success, true, 'draft save failed: ' + JSON.stringify(draft).slice(0, 500));
    return draft;
  };
  const toPending = async (quotationId, version) => {
    const pending = await call(admin, { action: 'transition', quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version });
    assert.equal(pending.success, true, JSON.stringify(pending).slice(0, 400));
    return pending.version;
  };
  const issueDraft = async (quotationId, version) => {
    const issued = await call(admin, { action: 'transition', quotationId, toStatus: 'READY_TO_SEND', version: await toPending(quotationId, version) });
    assert.equal(issued.success, true, JSON.stringify(issued).slice(0, 400));
    fixtures.issued += 1;
    return { id: quotationId, number: sql(`SELECT "quotationNumber" FROM ${table('_quotation')} WHERE id = ${lit(quotationId)}`) };
  };
  const pdfOf = async (token, quotationId, name) => {
    const pdf = await call(token, { action: 'generate-pdf', quotationId });
    if (pdf.success !== true) return { ok: false, code: codeOf(pdf) };
    const bytes = Buffer.from(pdf.pdfBase64, 'base64');
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    return { ok: true, bytes: bytes.length, text: pdfText(pdf.pdfBase64, name) };
  };
  const hasAmount = (text, rials) => text.includes(String(rials)) || text.includes(String(rials / 10));

  let main = null;
  const state = { items: [], parties: [], crmItem: null, crmPerson: null };
  const quotation = {};
  try {
    main = await saveConnection('Main');
    seedKv(main, { items: Array.from({ length: 6 }, (_, index) => vendorItem(index)), parties: Array.from({ length: 4 }, (_, index) => vendorParty(index)), nextDocumentNumber: 900 });
    state.crmItem = await createCatalogItem('existing item', itemCode(4));
    state.crmPerson = await createPerson('existing customer', nationalCode(3));

    await runCheck('T18-01-transfer-items-and-customers-through-the-application', async () => {
      const rows = await itemRows(main, TAG);
      assert.equal(rows.length, 6, 'six vendor items');
      const byCode = new Map(rows.map((row) => [row.code, row]));
      assert.equal(byCode.get(itemCode(4)).suggestedInternalItemId, state.crmItem, 'existing CRM item suggested by its code');
      const applied = await call(admin, { action: 'accounting-import-apply-items', connectionId: main, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: rows.map((row) => itemSelection(row)) });
      assert.equal(applied.success, true, 'item apply: ' + JSON.stringify(applied).slice(0, 500));
      state.items = itemLinks(main);
      assert.equal(state.items.length, 6, 'six item links created by the application');
      assert.equal(state.items.find((link) => link.externalItemId === itemCode(4)).itemId, state.crmItem, 'existing item linked, not duplicated');
      state.items.forEach((link) => fixtures.itemIds.add(link.itemId));

      const parties = await partyRows(main, TAG);
      assert.equal(parties.length, 4, 'four vendor customers');
      const partyApplied = await call(admin, { action: 'accounting-import-apply-parties', connectionId: main, allowRemoteVersionUpdate: false, selections: [
        ...[0, 1, 2].map((index) => ({ externalPartyId: partyId(index), createNew: true })),
        { externalPartyId: partyId(3), internalPartyId: state.crmPerson, partyType: 'PERSON' }] });
      assert.equal(partyApplied.success, true, 'party apply: ' + JSON.stringify(partyApplied).slice(0, 500));
      state.parties = partyLinks(main);
      assert.equal(state.parties.length, 4, 'four customer links created by the application: ' + JSON.stringify(partyApplied).slice(0, 900));
      assert.equal(state.parties.find((link) => link.externalPartyId === partyId(3)).internalPartyId, state.crmPerson, 'existing customer linked, not duplicated');

      // A vendor-side version change is settled on the existing link by the application.
      const vendor = kvValue(main);
      vendor.items[5] = vendorItem(5, 'v2');
      vendor.parties[0] = vendorParty(0, 'v2');
      seedKv(main, vendor);
      const changed = (await itemRows(main, itemCode(5))).find((row) => row.code === itemCode(5));
      const settled = await call(admin, { action: 'accounting-import-apply-items', connectionId: main, applyPrices: false, allowRemoteVersionUpdate: true,
        selections: [itemSelection(changed, { internalItemId: state.items.find((link) => link.externalItemId === itemCode(5)).itemId })] });
      assert.equal(settled.success, true, 'version update: ' + JSON.stringify(settled).slice(0, 400));
      assert.equal(itemLinks(main).find((link) => link.externalItemId === itemCode(5)).remoteVersion, 't18-item-5-v2', 'item link version updated');
      const changedParty = (await partyRows(main, partyId(0))).find((row) => row.externalPartyId === partyId(0));
      const partySettled = await call(admin, { action: 'accounting-import-apply-parties', connectionId: main, allowRemoteVersionUpdate: true,
        selections: [{ externalPartyId: partyId(0), createNew: true }] });
      const partyVersion = partyLinks(main).find((link) => link.externalPartyId === partyId(0)).remoteVersion;
      assert.equal(partyVersion, 't18-party-0-v2', 'customer link version updated by the native party apply: ' + JSON.stringify(partySettled.outcome).slice(0, 400));

      // CRM to vendor: a new CRM customer pushed once; the server writes its link.
      const pushed = await createPerson('PUSH', nationalCode(900));
      const preview = await call(admin, { action: 'accounting-outbound-preview-party-push', connectionId: main, partyType: 'PERSON', internalPartyId: pushed });
      assert.equal(preview.preview?.mode, 'CREATE', JSON.stringify(preview).slice(0, 300));
      const vendorPartiesBefore = kvValue(main).parties.length;
      const push = await call(admin, { action: 'accounting-outbound-execute-party-push', connectionId: main, partyType: 'PERSON', internalPartyId: pushed,
        expectedFingerprint: preview.preview.fingerprint });
      assert.equal(push.success, true, 'party push: ' + JSON.stringify(push).slice(0, 300));
      assert.equal(kvValue(main).parties.length, vendorPartiesBefore + 1, 'one vendor customer created');
      assert.equal(partyLinks(main).filter((link) => link.internalPartyId === pushed).length, 1, 'one link for the pushed customer');
      state.parties = partyLinks(main);
      return { itemLinks: state.items.length, partyLinks: state.parties.length, itemDecisions: rows.map((row) => row.decision),
        itemVersionUpdate: codeOf(settled), partyVersionUpdate: { outcome: codeOf(partySettled), changedRow: changedParty?.decision, linkVersion: partyVersion,
          rowOutcome: partySettled.outcome },
        partyPush: codeOf(push), partyPushLedger: ledger(main, pushed) };
    });

    await runCheck('T18-02-generic-graphql-link-writes-refused', async () => {
      const before = linkDigest(main);
      const [itemLink, otherItemLink] = state.items;
      const [partyLink, otherPartyLink] = state.parties;
      const forgedItem = { name: `${TAG} forged`, externalItemId: `${itemCode(0)}-forged`, externalCode: 'forged', remoteVersion: 'forged', syncStatus: 'LINKED',
        itemId: state.crmItem, connectionId: main };
      const forgedParty = { name: `${TAG} forged`, externalPartyId: `${partyId(0)}9`, externalCode: 'forged', remoteVersion: 'forged', syncStatus: 'LINKED',
        partyType: 'PERSON', internalPartyId: state.crmPerson, connectionId: main };
      const attempts = {
        'item.createOne': ['mutation($data: AccountingItemLinkCreateInput!) { createAccountingItemLink(data: $data) { id } }', { data: forgedItem }],
        'item.createMany (import)': ['mutation($data: [AccountingItemLinkCreateInput!]!) { createAccountingItemLinks(data: $data) { id } }', { data: [forgedItem] }],
        'item.createMany upsert (import)': ['mutation($data: [AccountingItemLinkCreateInput!]!) { createAccountingItemLinks(data: $data, upsert: true) { id } }', { data: [{ ...forgedItem, id: itemLink.id }] }],
        'item.updateOne reparent': ['mutation($id: UUID!, $data: AccountingItemLinkUpdateInput!) { updateAccountingItemLink(id: $id, data: $data) { id } }', { id: itemLink.id, data: { itemId: otherItemLink.itemId } }],
        'item.updateMany': ['mutation($id: UUID!) { updateAccountingItemLinks(filter: { id: { eq: $id } }, data: { remoteVersion: "forged" }) { id } }', { id: itemLink.id }],
        'item.deleteOne': ['mutation($id: UUID!) { deleteAccountingItemLink(id: $id) { id } }', { id: itemLink.id }],
        'item.deleteMany': ['mutation($id: UUID!) { deleteAccountingItemLinks(filter: { id: { eq: $id } }) { id } }', { id: itemLink.id }],
        'item.destroyOne': ['mutation($id: UUID!) { destroyAccountingItemLink(id: $id) { id } }', { id: itemLink.id }],
        'item.destroyMany': ['mutation($id: UUID!) { destroyAccountingItemLinks(filter: { id: { eq: $id } }) { id } }', { id: itemLink.id }],
        'item.restoreOne': ['mutation($id: UUID!) { restoreAccountingItemLink(id: $id) { id } }', { id: itemLink.id }],
        'item.restoreMany': ['mutation($id: UUID!) { restoreAccountingItemLinks(filter: { id: { eq: $id } }) { id } }', { id: itemLink.id }],
        'item.mergeMany': ['mutation($a: UUID!, $b: UUID!) { mergeAccountingItemLinks(ids: [$a, $b], conflictPriorityIndex: 0) { id } }', { a: itemLink.id, b: otherItemLink.id }],
        'party.createOne': ['mutation($data: AccountingPartyLinkCreateInput!) { createAccountingPartyLink(data: $data) { id } }', { data: forgedParty }],
        'party.createMany (import)': ['mutation($data: [AccountingPartyLinkCreateInput!]!) { createAccountingPartyLinks(data: $data) { id } }', { data: [forgedParty] }],
        'party.updateOne reparent': ['mutation($id: UUID!, $data: AccountingPartyLinkUpdateInput!) { updateAccountingPartyLink(id: $id, data: $data) { id } }', { id: partyLink.id, data: { internalPartyId: otherPartyLink.internalPartyId } }],
        'party.updateMany': ['mutation($id: UUID!) { updateAccountingPartyLinks(filter: { id: { eq: $id } }, data: { remoteVersion: "forged" }) { id } }', { id: partyLink.id }],
        'party.deleteOne': ['mutation($id: UUID!) { deleteAccountingPartyLink(id: $id) { id } }', { id: partyLink.id }],
        'party.deleteMany': ['mutation($id: UUID!) { deleteAccountingPartyLinks(filter: { id: { eq: $id } }) { id } }', { id: partyLink.id }],
        'party.destroyOne': ['mutation($id: UUID!) { destroyAccountingPartyLink(id: $id) { id } }', { id: partyLink.id }],
        'party.destroyMany': ['mutation($id: UUID!) { destroyAccountingPartyLinks(filter: { id: { eq: $id } }) { id } }', { id: partyLink.id }],
        'party.restoreOne': ['mutation($id: UUID!) { restoreAccountingPartyLink(id: $id) { id } }', { id: partyLink.id }],
        'party.restoreMany': ['mutation($id: UUID!) { restoreAccountingPartyLinks(filter: { id: { eq: $id } }) { id } }', { id: partyLink.id }],
        'party.mergeMany': ['mutation($a: UUID!, $b: UUID!) { mergeAccountingPartyLinks(ids: [$a, $b], conflictPriorityIndex: 0) { id } }', { a: partyLink.id, b: otherPartyLink.id }],
      };
      const outcomes = {};
      for (const [label, [query, variables]] of Object.entries(attempts)) outcomes[label] = graphOutcome(await graphql(admin, query, variables));
      const limitedOutcome = graphOutcome(await graphql(limited, attempts['item.updateMany'][0], attempts['item.updateMany'][1]));
      for (const [label, outcome] of Object.entries(outcomes)) {
        assert.ok(outcome.refused, `${label} must be refused`);
        if (!label.endsWith('mergeMany')) assert.equal(outcome.by, 'HOOK', `${label} refused by the link guard: ${outcome.code}`);
      }
      assert.ok(limitedOutcome.refused, 'limited user refused');
      assert.deepEqual(linkDigest(main), before, 'no link changed, added or removed');
      return { admin: outcomes, limitedUpdateMany: limitedOutcome };
    });

    await runCheck('T18-03-generic-rest-and-batch-link-writes-refused', async () => {
      const before = linkDigest(main);
      const [itemLink] = state.items;
      const [partyLink, otherPartyLink] = state.parties;
      const forged = { name: `${TAG} forged rest`, externalItemId: `${itemCode(1)}-rest`, remoteVersion: 'forged', syncStatus: 'LINKED', itemId: state.crmItem, connectionId: main };
      const outcomes = {
        'POST accountingItemLinks': restOutcome(await restRecord(admin, 'POST', 'accountingItemLinks', forged)),
        'POST batch/accountingItemLinks': restOutcome(await restRecord(admin, 'POST', 'batch/accountingItemLinks', [forged])),
        'PATCH accountingItemLinks/:id': restOutcome(await restRecord(admin, 'PATCH', `accountingItemLinks/${itemLink.id}`, { remoteVersion: 'forged' })),
        'PATCH accountingPartyLinks/:id reparent': restOutcome(await restRecord(admin, 'PATCH', `accountingPartyLinks/${partyLink.id}`, { internalPartyId: otherPartyLink.internalPartyId })),
        'DELETE accountingItemLinks/:id?soft_delete=true': restOutcome(await restRecord(admin, 'DELETE', `accountingItemLinks/${itemLink.id}?soft_delete=true`)),
        'DELETE accountingPartyLinks/:id': restOutcome(await restRecord(admin, 'DELETE', `accountingPartyLinks/${partyLink.id}`)),
      };
      for (const [label, outcome] of Object.entries(outcomes)) {
        assert.ok(outcome.refused, `${label} must be refused (${outcome.status})`);
        assert.equal(outcome.by, 'HOOK', `${label} refused by the link guard: ${outcome.code}`);
      }
      assert.deepEqual(linkDigest(main), before, 'no link changed, added or removed');
      return outcomes;
    });

    let priceList = null;
    await runCheck('T18-04-price-list-and-draft-with-discounts-tax-and-exact-rial', async () => {
      const [first, second] = state.items;
      const created = await graphql(admin, 'mutation($data: PriceListCreateInput!) { createPriceList(data: $data) { id name } }',
        { data: { name: `${TAG} فهرست`, code: `T18${seed6}`, currencyCode: 'IRR', isDefault: false, isActive: true } });
      const listId = created.data?.createPriceList?.id;
      assert.ok(isUuid(listId), 'price list: ' + JSON.stringify(created).slice(0, 300));
      fixtures.priceLists.push(listId);
      let workspace = await call(admin, { action: 'price-list-workspace', priceListId: listId });
      let versionId = workspace.currentVersionId;
      if (!versionId) {
        await call(admin, { action: 'price-list-version-create', priceListId: listId, copyFromVersionId: null, mode: 'empty' });
        versionId = sql(`SELECT id FROM ${table('_priceListVersion')} WHERE "priceListId" = ${lit(listId)} AND state = 'DRAFT' AND "deletedAt" IS NULL`);
      }
      assert.ok(isUuid(versionId), 'draft version: ' + JSON.stringify(workspace).slice(0, 300));
      workspace = await call(admin, { action: 'price-list-workspace', priceListId: listId, versionId });
      const expectedUpdatedAt = (workspace.versions || []).find((row) => row.id === versionId)?.updatedAt;
      const saved = await call(admin, { action: 'price-list-version-save', priceListId: listId, versionId, expectedUpdatedAt,
        rows: [{ itemId: first.itemId, unitPriceExact: '7800000' }, { itemId: second.itemId, unitPriceExact: '620000' }] });
      assert.equal(saved.success, true, 'version save: ' + JSON.stringify(saved).slice(0, 300));
      const savedAt = ((await call(admin, { action: 'price-list-workspace', priceListId: listId, versionId })).versions || []).find((row) => row.id === versionId)?.updatedAt;
      const publish = (token) => call(token, { action: 'price-list-version-publish', priceListId: listId, versionId, expectedUpdatedAt: savedAt,
        effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: null, confirmTransition: true });
      const limitedPublish = await publish(limited);
      assert.notEqual(codeOf(limitedPublish), 'OK', 'limited user cannot publish prices');
      const published = await publish(admin);
      assert.equal(published.success, true, 'publish: ' + JSON.stringify(published).slice(0, 300));
      const picker = await call(admin, { action: 'catalog-picker-page', priceListId: listId, currencyCode: 'IRR', search: TAG, pageSize: 20 });
      assert.equal(picker.success, true, 'picker: ' + JSON.stringify(picker).slice(0, 300));
      const pick = (itemId) => picker.items.find((item) => item.id === itemId);
      assert.equal(pick(first.itemId)?.unitPriceExact, '7800000.000000');
      assert.equal(pick(second.itemId)?.unitPriceExact, '620000.000000');
      assert.equal(picker.items.length, 2, 'only list members are offered');
      priceList = { id: listId, name: created.data.createPriceList.name, first: pick(first.itemId), second: pick(second.itemId) };

      const items = [first, second].map((link, index) => ({ itemId: link.itemId, name: itemName(index) }));
      const lists = [priceList.first, priceList.second].map((row) => ({ id: listId, priceId: row.selectedPriceId, validFrom: row.selectedPriceValidFrom }));
      const payload = ownerExample(`${TAG} اصلی`, state.parties[1].internalPartyId, items, { source: 'LIST', lists,
        extraHeader: { selectedPriceListId: listId, selectedPriceListName: priceList.name } });
      const tampered = structuredClone(payload);
      tampered.lines[0].unitPriceExact = '7000000.000000';
      const tamperedSave = await call(admin, tampered);
      if (tamperedSave.quotationId) fixtures.quotations.push(tamperedSave.quotationId);
      assert.notEqual(codeOf(tamperedSave), 'OK', 'a client price that differs from the list is refused');
      const draft = await saveDraft(payload);
      quotation.main = { id: draft.quotationId, version: draft.version, personId: state.parties[1].internalPartyId };
      const stored = json(`SELECT json_build_object('total', "totalExact"::text, 'tax', "taxExact"::text, 'duty', "dutyExact"::text, 'discount', "lineDiscountExact"::text,
        'step', "roundingStepRials", 'code', "roundingRuleCode", 'list', "selectedPriceListId",
        'lines', (SELECT json_agg("priceSourceKind" || ':' || "unitPriceExact" || ':' || coalesce("selectedPriceId"::text, '') ORDER BY "sortOrder") FROM ${table('_quotationLine')} WHERE "quotationId" = q.id AND "deletedAt" IS NULL))
        FROM ${table('_quotation')} q WHERE id = ${lit(draft.quotationId)}`);
      assert.deepEqual({ total: Number(stored.total), tax: Number(stored.tax), duty: Number(stored.duty), discount: Number(stored.discount), step: stored.step, code: stored.code, list: stored.list },
        { total: 8764800, tax: 796800, duty: 318720, discount: 452000, step: '1', code: 'NO_COMMERCIAL_ROUNDING', list: listId });
      assert.deepEqual(stored.lines, [`LIST:7800000.000000:${priceList.first.selectedPriceId}`, `LIST:620000.000000:${priceList.second.selectedPriceId}`]);
      return { priceList: listId, published: codeOf(published), limitedPublish: codeOf(limitedPublish), tamperedPrice: codeOf(tamperedSave), stored };
    });

    await runCheck('T18-05-issue-pdf-export-history-and-duplicate-refusal', async () => {
      assert.ok(quotation.main, 'main draft saved');
      const issued = await issueDraft(quotation.main.id, quotation.main.version);
      quotation.main.number = issued.number;
      const seal = json(`SELECT json_build_object('revisions', count(*), 'hash', max("snapshotHash"), 'list', bool_or("snapshotJson"::text LIKE ${lit('%' + priceList.id + '%')}))
        FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotation.main.id)}`);
      assert.equal(seal.revisions, 1, 'one sealed revision');
      assert.ok(seal.list, 'the seal records the price-list provenance');
      const pdf = await pdfOf(admin, quotation.main.id, 'main');
      assert.ok(pdf.ok, 'PDF: ' + pdf.code);
      assert.ok(pdf.text.includes(latin(issued.number)) || pdf.text.includes(latin(issued.number).replace(/\D/g, '')), 'PDF shows the document number');
      assert.ok(pdf.text.includes(TAG), 'PDF shows the customer: ' + pdf.text.slice(0, 1500));
      assert.ok(hasAmount(pdf.text, 8764800), 'PDF shows the payable total');
      const pdfAgain = await pdfOf(admin, quotation.main.id, 'main-again');
      assert.equal(pdfAgain.bytes, pdf.bytes, 'the sealed PDF renders identically');

      const documentsBefore = proformas(main).length;
      const reviewed = await call(admin, { action: 'accounting-outbound-preview-quotation-export', connectionId: main, quotationId: quotation.main.id });
      assert.equal(reviewed.preview?.decision?.kind, 'READY', JSON.stringify(reviewed).slice(0, 500));
      assert.equal(reviewed.preview.documentPreview.totals.total, '8764800.000000');
      const sent = await call(admin, { action: 'accounting-outbound-execute-quotation-export', connectionId: main, quotationId: quotation.main.id,
        expectedFingerprint: reviewed.preview.expectedFingerprint });
      assert.equal(sent.success, true, 'send: ' + JSON.stringify(sent).slice(0, 400));
      assert.equal(proformas(main).length, documentsBefore + 1, 'one vendor document');
      assert.deepEqual(ledger(main, quotation.main.id), ['SUCCEEDED:QUOTATION_REVISION_PUSH']);
      const vendorDocument = proformas(main).at(-1);
      const again = await call(admin, { action: 'accounting-outbound-execute-quotation-export', connectionId: main, quotationId: quotation.main.id,
        expectedFingerprint: reviewed.preview.expectedFingerprint });
      const previewAgain = await call(admin, { action: 'accounting-outbound-preview-quotation-export', connectionId: main, quotationId: quotation.main.id });
      assert.notEqual(codeOf(again), 'OK', 'a sent document is never sent twice');
      assert.equal(proformas(main).length, documentsBefore + 1, 'still one vendor document');
      assert.deepEqual(ledger(main, quotation.main.id), ['SUCCEEDED:QUOTATION_REVISION_PUSH'], 'still one claim');
      const queue = await call(admin, { action: 'accounting-outbound-list-exportable-quotations', connectionId: main, pageSize: 50 });
      const row = (queue.page?.rows ?? []).find((candidate) => candidate.quotationId === quotation.main.id);
      assert.equal(row?.sendState, 'SENT', 'documents queue shows it as sent');
      const externalId = sql(`SELECT "externalDocumentId" FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(main)} AND "internalEntityId" = ${lit(quotation.main.id)}`);
      assert.equal(row.externalDocumentId, externalId, 'queue carries the vendor document number');
      const history = await call(admin, { action: 'accounting-outbound-operations', connectionId: main, quotationId: quotation.main.id });
      assert.ok(Array.isArray(history.operations) && history.operations.length >= 1, 'send history: ' + JSON.stringify(history).slice(0, 300));
      quotation.main.externalId = externalId;
      return { number: issued.number, seal, pdfBytes: pdf.bytes, sentTotal: reviewed.preview.documentPreview.totals.total, send: codeOf(sent),
        resend: codeOf(again), previewAfterSend: previewAgain.preview?.decision?.kind ?? codeOf(previewAgain), vendorDocument: externalId,
        vendorRows: (vendorDocument.rows ?? []).length, historyRows: history.operations.length, queueState: row.sendState };
    });

    await runCheck('T18-06-sales-representative-and-rounded-document', async () => {
      const directory = await call(admin, { action: 'quotation-sales-representative-page', search: '', offset: 0, limit: 20 });
      assert.equal(directory.success, true, JSON.stringify(directory).slice(0, 300));
      const representative = (directory.items || [])[0];
      assert.ok(representative?.id, 'the default directory offers a representative');
      const items = state.items.slice(2, 4).map((link, index) => ({ itemId: link.itemId, name: itemName(index + 2) }));
      const withRep = await saveDraft(ownerExample(`${TAG} مسئول فروش`, state.parties[2].internalPartyId, items,
        { extraHeader: { salesRepresentativeId: representative.id } }));
      const repRow = json(`SELECT json_build_object('id', "salesRepresentativeId", 'code', "salesRepresentativeCode", 'connection', "salesRepresentativeConnectionId")
        FROM ${table('_quotation')} WHERE id = ${lit(withRep.quotationId)}`);
      assert.equal(repRow.id, representative.id, 'representative stored by id');
      assert.equal(repRow.connection, OWNER_DEFAULT_CONN, 'resolved from the default directory by the server');
      const repIssued = await issueDraft(withRep.quotationId, withRep.version);
      const repSeal = sql(`SELECT "snapshotJson"::text FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(withRep.quotationId)}`);
      assert.ok(repSeal.includes(representative.id), 'the seal freezes the representative');
      const repPdf = await pdfOf(admin, withRep.quotationId, 'rep');
      assert.ok(repPdf.ok && repPdf.text.includes(latin(representative.name)), 'PDF shows the representative');
      const repPreview = await call(admin, { action: 'accounting-outbound-preview-quotation-export', connectionId: main, quotationId: withRep.quotationId });
      const repError = repPreview.preview?.documentPreview?.documentError?.code ?? repPreview.preview?.decision?.kind ?? codeOf(repPreview);

      const rounded = await saveDraft(ownerExample(`${TAG} رند`, state.parties[2].internalPartyId, items, { rounded: true }));
      const roundedIssued = await issueDraft(rounded.quotationId, rounded.version);
      const roundedHeader = json(`SELECT json_build_object('total', "totalExact"::text, 'preRound', "preRoundTotalExact"::text, 'rounding', "roundingExact"::text)
        FROM ${table('_quotation')} WHERE id = ${lit(rounded.quotationId)}`);
      assert.deepEqual([Number(roundedHeader.total), Number(roundedHeader.preRound), Number(roundedHeader.rounding)], [8764000, 8764800, -800]);
      const roundedPdf = await pdfOf(admin, rounded.quotationId, 'rounded');
      assert.ok(roundedPdf.ok && hasAmount(roundedPdf.text, 8764000), 'PDF shows the rounded payable');
      const roundedPreview = await call(admin, { action: 'accounting-outbound-preview-quotation-export', connectionId: main, quotationId: rounded.quotationId });
      const roundedError = roundedPreview.preview?.documentPreview?.documentError?.code ?? roundedPreview.preview?.decision?.kind ?? codeOf(roundedPreview);
      assert.equal(roundedError, 'DOCUMENT_ROUNDING_NOT_TRANSFERABLE');
      const documentsBefore = proformas(main).length;
      for (const [id, preview] of [[withRep.quotationId, repPreview], [rounded.quotationId, roundedPreview]]) {
        const refused = await call(admin, { action: 'accounting-outbound-execute-quotation-export', connectionId: main, quotationId: id,
          expectedFingerprint: preview.preview?.expectedFingerprint ?? 'f'.repeat(64) });
        assert.notEqual(codeOf(refused), 'OK', 'a blocked document is never sent');
        assert.deepEqual(ledger(main, id), [], 'no claim for a blocked document');
      }
      assert.equal(proformas(main).length, documentsBefore, 'no vendor document for blocked documents');
      return { representative: { name: representative.name, stored: repRow, number: repIssued.number, exportToFixture: repError },
        rounded: { number: roundedIssued.number, header: roundedHeader, exportToFixture: roundedError } };
    });

    await runCheck('T18-07-limited-user-restrictions', async () => {
      const before = { links: linkDigest(main), documents: proformas(main).length, ledger: sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')}`) };
      const row = (await itemRows(main, itemCode(2))).find((candidate) => candidate.code === itemCode(2));
      const refused = {
        applyItems: codeOf(await call(limited, { action: 'accounting-import-apply-items', connectionId: main, applyPrices: false, allowRemoteVersionUpdate: true, selections: [itemSelection(row)] })),
        applyParties: codeOf(await call(limited, { action: 'accounting-import-apply-parties', connectionId: main, allowRemoteVersionUpdate: false, selections: [{ externalPartyId: partyId(2), createNew: true }] })),
        exportQuotation: codeOf(await call(limited, { action: 'accounting-outbound-execute-quotation-export', connectionId: main, quotationId: quotation.main?.id, expectedFingerprint: 'f'.repeat(64) })),
        partyPush: codeOf(await call(limited, { action: 'accounting-outbound-execute-party-push', connectionId: main, partyType: 'PERSON', internalPartyId: state.crmPerson, expectedFingerprint: 'f'.repeat(64) })),
        salesRepresentatives: codeOf(await call(limited, { action: 'accounting-connection-sales-representatives-save', connectionId: main, expectedRevision: null, entries: [] })),
      };
      for (const [route, code] of Object.entries(refused)) assert.notEqual(code, 'OK', `limited user ${route} must be refused`);
      const pdf = await pdfOf(limited, quotation.main.id, 'limited');
      const after = { links: linkDigest(main), documents: proformas(main).length, ledger: sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')}`) };
      assert.deepEqual(after, before, 'refusals wrote nothing');
      return { refused, pdf: pdf.ok ? `OK ${pdf.bytes} bytes` : pdf.code };
    });

    await runCheck('T18-08-issue-versus-catalog-change-and-removal', async () => {
      const raceItem = await createCatalogItem('race base', `${TAG}-RB`, { basePriceExact: '1000000', basePriceCurrencyCode: 'IRR' });
      const removeItem = await createCatalogItem('race removal', `${TAG}-RR`, { basePriceExact: '500000', basePriceCurrencyCode: 'IRR' });
      const person = state.parties[3].internalPartyId;
      const outcomes = {};
      for (const [label, itemId, price, change] of [
        ['basePriceChange', raceItem, 1000000n, () => graphql(admin, 'mutation($id: UUID!, $data: CatalogItemUpdateInput!) { updateCatalogItem(id: $id, data: $data) { id } }',
          { id: raceItem, data: { basePriceExact: '1200000', basePriceCurrencyCode: 'IRR' } })],
        ['softDelete', removeItem, 500000n, () => graphql(admin, 'mutation($id: UUID!) { deleteCatalogItem(id: $id) { id } }', { id: removeItem })],
      ]) {
        const draft = await saveDraft(basePayload(`${TAG} ${label}`, person, { itemId, name: `${TAG} ${label}` }, price));
        const version = await toPending(draft.quotationId, draft.version);
        const [issued, changed] = await Promise.all([
          call(admin, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version }), change()]);
        if (issued.success) fixtures.issued += 1;
        const changeApplied = !changed.errors?.length;
        const seal = json(`SELECT json_build_object('sealedAt', min("createdAt")::text, 'count', count(*)) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(draft.quotationId)}`);
        const item = json(`SELECT json_build_object('updatedAt', "updatedAt"::text, 'deletedAt', "deletedAt"::text, 'base', "basePriceExact") FROM ${table('_catalogItem')} WHERE id = ${lit(itemId)}`);
        const sealedPrice = sql(`SELECT "unitPriceExact" FROM ${table('_quotationLine')} WHERE "quotationId" = ${lit(draft.quotationId)} AND "deletedAt" IS NULL`);
        assert.equal(sealedPrice, `${price}.000000`, 'the document line is never repriced');
        if (issued.success) {
          assert.equal(seal.count, 1);
          // Serialized: a committed catalog change must come after the seal that used the old price.
          const changedAt = label === 'softDelete' ? item.deletedAt : item.updatedAt;
          if (changeApplied) assert.ok(new Date(changedAt) >= new Date(seal.sealedAt), `${label} committed after the seal`);
        } else {
          assert.equal(seal.count, 0, 'a refused issue seals nothing');
          assert.ok(changeApplied, 'the issue only loses to a committed catalog change');
        }
        outcomes[label] = { issue: codeOf(issued), change: changeApplied ? 'OK' : graphOutcome(changed).code, sealedAt: seal.sealedAt, item };
      }
      return outcomes;
    });

    await runCheck('T18-09-api-key-refused-by-the-same-guards', async () => {
      const config = path.join(os.homedir(), '.twenty', 'config.json');
      const apiKey = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')).remotes?.['dev-crm129']?.apiKey : null;
      if (!apiKey) return { status: 'NOT_RUN', reason: 'no existing Dev API key in the SDK configuration' };
      const read = await graphql(apiKey, '{ accountingItemLinks(first: 1) { edges { node { id } } } }');
      if (read.errors?.length) return { status: 'NOT_RUN', reason: 'existing Dev API key no longer authenticates' };
      const operation = sql(`SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(main)} AND "internalEntityId" = ${lit(quotation.main.id)}`);
      const revision = sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotation.main.id)}`);
      const guarded = () => ({ links: linkDigest(main), operation: digest('_accountingSyncOperation', `WHERE t.id = ${lit(operation)}`),
        revision: digest('_quotationRevision', `WHERE t.id = ${lit(revision)}`), connection: digest('_accountingConnection', `WHERE t.id = ${lit(main)}`) });
      const before = guarded();
      const outcomes = {
        'accountingItemLink.updateOne': graphOutcome(await graphql(apiKey, 'mutation($id: UUID!) { updateAccountingItemLink(id: $id, data: { remoteVersion: "forged" }) { id } }', { id: state.items[0].id })),
        'accountingPartyLink.createOne': graphOutcome(await graphql(apiKey, 'mutation($data: AccountingPartyLinkCreateInput!) { createAccountingPartyLink(data: $data) { id } }',
          { data: { name: `${TAG} key`, externalPartyId: `${partyId(1)}8`, syncStatus: 'LINKED', partyType: 'PERSON', internalPartyId: state.crmPerson, connectionId: main } })),
        'accountingPartyLink.deleteOne': graphOutcome(await graphql(apiKey, 'mutation($id: UUID!) { deleteAccountingPartyLink(id: $id) { id } }', { id: state.parties[0].id })),
        'REST PATCH accountingItemLinks/:id': restOutcome(await restRecord(apiKey, 'PATCH', `accountingItemLinks/${state.items[1].id}`, { itemId: state.crmItem })),
        'accountingSyncOperation.updateMany': graphOutcome(await graphql(apiKey, 'mutation($id: UUID!) { updateAccountingSyncOperations(filter: { id: { eq: $id } }, data: { state: PENDING }) { id } }', { id: operation })),
        'quotationRevision.updateMany': graphOutcome(await graphql(apiKey, 'mutation($id: UUID!) { updateQuotationRevisions(filter: { id: { eq: $id } }, data: { snapshotHash: "forged" }) { id } }', { id: revision })),
        'accountingConnection.updateMany': graphOutcome(await graphql(apiKey, 'mutation($id: UUID!) { updateAccountingConnections(filter: { id: { eq: $id } }, data: { isActive: false }) { id } }', { id: main })),
      };
      for (const [label, outcome] of Object.entries(outcomes)) assert.ok(outcome.refused, `${label} must be refused for an API key`);
      for (const label of ['accountingItemLink.updateOne', 'accountingPartyLink.createOne', 'accountingPartyLink.deleteOne', 'REST PATCH accountingItemLinks/:id']) {
        assert.equal(outcomes[label].by, 'HOOK', `${label} refused by the link guard: ${outcomes[label].code}`);
      }
      assert.deepEqual(guarded(), before, 'guarded rows unchanged');
      return { status: 'RUN', credential: 'existing SDK Dev API key (not printed, not created for this test)', outcomes };
    });

    await runCheck('T18-10-main-flow-in-the-browser-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      browser ??= await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      // The documents view works on the default connection; its requests are pointed at the fixture.
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const postData = request.postData() ?? '';
        if (request.method() !== 'POST' || !postData.includes(OWNER_DEFAULT_CONN)) return route.continue();
        const response = await route.fetch({ postData: postData.replaceAll(OWNER_DEFAULT_CONN, main) });
        return route.fulfill({ response, body: (await response.text()).replaceAll(main, OWNER_DEFAULT_CONN) });
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      const numberDigits = latin(quotation.main.number);
      await page.goto(`${BASE}/object/quotation/${quotation.main.id}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.locator('.qd-form').first().waitFor({ state: 'visible', timeout: 90000 });
      await page.waitForFunction((digits) => {
        const text = document.body.innerText.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٬,]/g, '');
        return text.includes(digits) && (text.includes('8764800') || text.includes('876480'));
      }, numberDigits, { timeout: 60000 });
      await page.screenshot({ path: path.join(OUT_DIR, 't18-quotation-issued.png'), fullPage: true });

      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const tab = page.locator('.acct-rail button').filter({ hasText: 'اسناد' }).first();
      await tab.waitFor({ state: 'visible', timeout: 90000 });
      await tab.click();
      await page.getByRole('button', { name: 'ارسال‌شده‌ها', exact: true }).first().click();
      await page.waitForFunction((digits) => document.body.innerText.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).includes(digits), numberDigits, { timeout: 60000 });
      const sentText = latin(await page.locator('body').innerText());
      assert.ok(sentText.includes(latin('ثبت‌شده در حسابداری')), 'sent state shown');
      await page.screenshot({ path: path.join(OUT_DIR, 't18-documents-sent.png'), fullPage: true });
      await context.close();
      activePage = null;
      return { quotationPage: 'number and payable total shown', documents: 'shown under ارسال‌شده‌ها as ثبت‌شده در حسابداری',
        vendorNumberShown: sentText.includes(String(quotation.main.externalId)) };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    await sleep(3000);
    const quotationIds = fixtures.quotations.filter(isUuid).map(lit).join(',');
    const connectionIds = fixtures.connections.filter(isUuid).map(lit).join(',');
    const listIds = fixtures.priceLists.filter(isUuid).map(lit).join(',');
    const personIds = lines(sql(`SELECT id FROM ${table('person')} WHERE "nameFirstName" = ${lit(TAG)} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`));
    const itemIds = [...new Set([...fixtures.itemIds, ...lines(sql(`SELECT id FROM ${table('_catalogItem')} WHERE name LIKE ${lit(TAG + ' %')} AND "createdAt" >= ${lit(runStartedAt)}::timestamptz`))])].filter(isUuid);
    const linkIds = connectionIds ? lines(sql(`SELECT id FROM ${table('_accountingItemLink')} WHERE "connectionId" IN (${connectionIds})
      UNION ALL SELECT id FROM ${table('_accountingPartyLink')} WHERE "connectionId" IN (${connectionIds})
      UNION ALL SELECT id FROM ${table('_accountingSyncOperation')} WHERE "connectionId" IN (${connectionIds})`)) : [];
    const revisionIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const lineIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const priceIds = listIds ? lines(sql(`SELECT id FROM ${table('_price')} WHERE "priceListId" IN (${listIds}) UNION ALL SELECT id FROM ${table('_priceListVersion')} WHERE "priceListId" IN (${listIds})`)) : [];
    const everyId = [...fixtures.quotations, ...fixtures.connections, ...fixtures.priceLists, ...personIds, ...itemIds, ...linkIds, ...revisionIds, ...lineIds, ...priceIds].filter(isUuid);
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
    }
    if (listIds) {
      sql(`DELETE FROM ${table('_price')} WHERE "priceListId" IN (${listIds}); DELETE FROM ${table('_priceListVersion')} WHERE "priceListId" IN (${listIds});
        DELETE FROM ${table('_priceList')} WHERE id IN (${listIds});`);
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
    cleanup.orphanTimeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
      AND "linkedRecordId" IS NULL AND ${timelineTargets.map((column) => `"${column}" IS NULL`).join(' AND ')} RETURNING id`)).length;
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests) && JSON.stringify(countsBefore) === JSON.stringify(countsAfter) && (cleanup.snapshotLeft ?? '0') === '0';
    results['T18-11-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { sequence: afterDigests.sequence, issuedDuringRun: fixtures.issued, counts: countsAfter, cleanup } }
      : { status: 'FAIL', error: 'owner digests or row counts changed', detail: { beforeDigests, afterDigests, countsBefore, countsAfter, cleanup, issued: fixtures.issued } };
    console.log(preserved ? 'PASS T18-11-owner-preservation' : 'FAIL T18-11-owner-preservation');
  }

  const evidence = { stamp: STAMP, tag: TAG, installed, results };
  fs.writeFileSync(path.join(OUT_DIR, 't18-acceptance-latest.json'), JSON.stringify(evidence, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T18_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T18_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T18_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

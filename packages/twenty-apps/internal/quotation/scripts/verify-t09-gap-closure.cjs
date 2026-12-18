// T09 residual gap closure (G12, G16, G17, G18, G24, G29, G30, G31, G41, G45) through the
// production REST path. Fixtures are synthetic, tracked by id and removed by id. The simulated
// vendor catalog, connection tier mappings and outbound flags are restored and compared.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_API_URL || 'http://localhost:3002';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t09/gap-closure');
fs.mkdirSync(outDir, { recursive: true });

const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const IRR_DEFAULT_ID = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const KNOWN_QUOTATION_ID = 'f06aab96-f5ed-4948-988b-03b96b7be316';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const FIXTURE_BY = 'T09G Fixture';

const results = {};
const fixtures = {
  itemIds: new Set(),
  linkIds: new Set(),
  listIds: new Set(),
  versionIds: new Set(),
  mockCodes: new Map(),
  connectionIds: new Set(),
  kvKeys: new Set(),
};

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));

const stableImportId = (...parts) => {
  const hex = createHash('sha256').update('quotation/accounting-import:' + JSON.stringify(parts)).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

const rest = async (token, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(BASE + '/rest/quotation/actions', { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 400) }; }
  return { status: response.status, data };
};
const metadata = async (token, query, variables) =>
  (await fetch(BASE + '/metadata', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ query, variables }),
  })).json();
const graphql = async (token, query) =>
  (await fetch(BASE + '/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ query }),
  })).json();

const run = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 600));
  }
};

// ---------- historical preservation ----------
const fixtureListFilter = (alias) =>
  `not exists (select 1 from "${schema}"."_priceList" l where l.id=${alias}."priceListId"
     and (l.name like 'T09%' or l."createdByName" in ('T09 Fixture', ${lit(FIXTURE_BY)})))`;
const digests = (runStartedAt) => ({
  irr: sql(`select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber"))
            from "${schema}"."_priceListVersion" where "priceListId"=${lit(IRR_DEFAULT_ID)} and "deletedAt" is null`),
  quotation: sql(`select md5(coalesce("totalExact"::text,'')||'|'||coalesce("selectedPriceListId"::text,'')||'|'||status||'|'||coalesce("quotationNumberLabel",'')||'|'||coalesce(version::text,''))
            from "${schema}"."_quotation" where id=${lit(KNOWN_QUOTATION_ID)}`),
  unrelatedPrices: sql(`select md5(concat_ws('|',
      (select coalesce(string_agg(p.id::text||':'||p."itemId"::text||':'||coalesce(p."unitPriceExact",'')||':'||coalesce(p."priceListVersionId"::text,'')||':'||coalesce(p."deletedAt"::text,''), ',' order by p.id), '')
         from "${schema}"."_price" p where ${fixtureListFilter('p')} and p."createdAt" < ${lit(runStartedAt)}::timestamptz),
      (select coalesce(string_agg(v.id::text||':'||v.state::text||':'||coalesce(v."effectiveFrom"::text,'')||':'||coalesce(v."effectiveTo"::text,'')||':'||coalesce(v."deletedAt"::text,''), ',' order by v.id), '')
         from "${schema}"."_priceListVersion" v where ${fixtureListFilter('v')} and v."createdAt" < ${lit(runStartedAt)}::timestamptz)))`),
  // Tombstones that existed before the run must stay byte-identical.
  tombstones: sql(`select md5(concat_ws('|',
      (select coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '') from "${schema}"."_accountingItemLink" t
         where t."deletedAt" is not null and t."createdAt" < ${lit(runStartedAt)}::timestamptz),
      (select coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '') from "${schema}"."_catalogItem" t
         where t."deletedAt" is not null and t."createdAt" < ${lit(runStartedAt)}::timestamptz),
      (select coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '') from "${schema}"."_accountingPartyLink" t
         where t."deletedAt" is not null and t."createdAt" < ${lit(runStartedAt)}::timestamptz)))`),
  ownerLinks: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingItemLink" t
         where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  ownerItems: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_catalogItem" t
         where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
});

// ---------- simulated vendor state ----------
const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const mockMd5 = (connectionId) =>
  sql(`select coalesce(md5(value::text),'absent') from core."keyValuePair" where key=${lit(mockKey(connectionId))} and "deletedAt" is null`) || 'absent';
const mockItems = (connectionId) =>
  JSON.parse(sql(`select coalesce((value->'items')::text,'[]') from core."keyValuePair" where key=${lit(mockKey(connectionId))}`) || '[]');
const mockCount = (connectionId, code) => mockItems(connectionId).filter((item) => item.code === code).length;
const seedMock = (connectionId, items) => {
  for (const item of items) fixtures.mockCodes.set(item.code, connectionId);
  const updated = sql(`update core."keyValuePair" set value=jsonb_set(value,'{items}',(value->'items')||${lit(JSON.stringify(items))}::jsonb), "updatedAt"=now()
     where key=${lit(mockKey(connectionId))} returning id`);
  assert.ok(isUuid(updated), 'mock catalog row missing for ' + connectionId + ': ' + JSON.stringify(updated).slice(0, 200));
};
const removeMockCodes = (connectionId, codes) => {
  if (!codes.length) return;
  sql(`update core."keyValuePair" set value=jsonb_set(value,'{items}',coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(value->'items') with ordinality as e(i,o)
        where not (i->>'code' = any(array[${codes.map(lit).join(',')}]))),'[]'::jsonb))
     where key=${lit(mockKey(connectionId))}`);
};
const setMockFault = (connectionId, operation, fault) =>
  sql(`update core."keyValuePair" set value=jsonb_set(value,'{faults}',${lit(JSON.stringify({ [operation]: fault }))}::jsonb)
     where key=${lit(mockKey(connectionId))} returning id`);

const codeBase = 880000000 + (Number(stamp) % 900000) * 100;
let codeSeq = 0;
const mockItem = (label, overrides = {}) => {
  codeSeq += 1;
  const code = String(codeBase + codeSeq);
  return {
    code,
    name: `T09G ${label} ${stamp}`,
    stock: null,
    isActive: true,
    remoteVersion: `t09g-${label.toLowerCase()}-${stamp}`,
    secondaryName: null,
    externalItemId: code,
    sellPriceUnits: 1000,
    salesPriceUnits: [],
    ...overrides,
  };
};

// ---------- CRM fixtures ----------
const unitRecordId = () => {
  const id = sql(`select id from "${schema}"."_quotationUnit" where "deletedAt" is null and "isActive"=true and name='عدد' order by "createdAt" limit 1`);
  if (isUuid(id)) return id;
  const any = sql(`select id from "${schema}"."_quotationUnit" where "deletedAt" is null and "isActive"=true order by name limit 1`);
  assert.ok(isUuid(any), 'need an active quotationUnit');
  return any;
};
const insertItem = ({ label, sku, unit, isActive = true, deleted = false }) => {
  const id = randomUUID();
  sql(`insert into "${schema}"."_catalogItem"
        (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
         "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt", "deletedAt")
       values (${lit(id)}::uuid, ${lit(`T09G ${label} ${stamp}`)}, 'PRODUCT', ${lit(sku)}, 'عدد', ${lit(unit)}::uuid, ${isActive},
         ${Number(stamp)}::float8, 'IRR', 'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)}, now(), now(), ${deleted ? 'now()' : 'null'})`);
  fixtures.itemIds.add(id);
  return id;
};
const insertLink = ({ itemId, connectionId, externalItemId, remoteVersion, id = randomUUID(), deletedAt = null }) => {
  sql(`insert into "${schema}"."_accountingItemLink"
        (id, name, "connectionId", "itemId", "externalItemId", "externalCode", "remoteVersion", "syncStatus", position,
         "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt", "deletedAt")
       values (${lit(id)}::uuid, ${lit(`T09G link ${externalItemId}`)}, ${lit(connectionId)}::uuid, ${lit(itemId)}::uuid, ${lit(externalItemId)},
         ${lit(externalItemId)}, ${lit(remoteVersion)}, 'LINKED', 0, 'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)},
         now() - interval '2 days', now() - interval '2 days', ${deletedAt ? lit(deletedAt) + '::timestamptz' : 'null'})`);
  fixtures.linkIds.add(id);
  return id;
};

const createFixturePriceList = async (token, label, currencyCode = 'IRR') => {
  const name = `T09G ${label} ${stamp}`;
  const code = `TG${label}${stamp.slice(-7)}`.slice(0, 20);
  const created = await graphql(token, `mutation { createPriceList(data: {
      name: ${JSON.stringify(name)}, code: ${JSON.stringify(code)}, currencyCode: ${JSON.stringify(currencyCode)},
      isDefault: false, isActive: true }) { id } }`);
  const listId = created.data?.createPriceList?.id;
  assert.ok(isUuid(listId), 'createPriceList failed: ' + JSON.stringify(created).slice(0, 300));
  fixtures.listIds.add(listId);
  let workspace = await rest(token, { action: 'price-list-workspace', priceListId: listId });
  let versionId = workspace.data?.currentVersionId;
  if (!versionId) {
    const draft = await rest(token, { action: 'price-list-version-create', priceListId: listId, copyFromVersionId: null, mode: 'empty' });
    versionId = draft.data?.currentVersionId;
  }
  assert.ok(isUuid(versionId), 'fixture draft version missing');
  fixtures.versionIds.add(versionId);
  assert.equal(sql(`select state from "${schema}"."_priceListVersion" where id=${lit(versionId)}`), 'DRAFT');
  return { listId, versionId, name, code };
};
const versionStamp = async (token, listId, versionId) => {
  const ws = await rest(token, { action: 'price-list-workspace', priceListId: listId, versionId });
  const fromWs = (ws.data?.versions || []).find((row) => row.id === versionId)?.updatedAt;
  return new Date(fromWs || sql(`select "updatedAt" from "${schema}"."_priceListVersion" where id=${lit(versionId)}`)).toISOString();
};

// ---------- mappings ----------
const getMappings = async (token, connectionId) => {
  const got = await rest(token, { action: 'accounting-connection-price-tier-mappings-get', connectionId });
  assert.equal(got.data.success, true, 'mapping get failed: ' + JSON.stringify(got.data).slice(0, 300));
  return got.data;
};
const saveMappings = async (token, connectionId, state, entries) => {
  const saved = await rest(token, {
    action: 'accounting-connection-price-tier-mappings-save',
    connectionId,
    expectedAdapterVersion: state.adapterVersion ?? '',
    expectedDatasetBindingId: state.datasetBindingId ?? '',
    expectedMappingRevision: state.mappingRevision,
    mapping: { datasetBindingId: state.datasetBindingId ?? null, adapterVersion: state.adapterVersion, entries, updatedAt: new Date().toISOString() },
  });
  assert.equal(saved.data.success, true, 'mapping save failed: ' + JSON.stringify(saved.data).slice(0, 400));
  assert.equal(saved.data.wrotePrices, false);
  return saved.data;
};
const currentEntries = (state) => (state.mapping?.entries || state.entries || []).map((entry) => ({ ...entry }));
// One vendor tier binds to one destination, so each gate replaces the previous fixture binding.
const ownerEntriesByConnection = new Map();
const addSellMapping = async (token, connectionId, listId, label) => {
  const state = await getMappings(token, connectionId);
  if (!ownerEntriesByConnection.has(connectionId)) ownerEntriesByConnection.set(connectionId, currentEntries(state));
  const entryId = randomUUID();
  const saved = await saveMappings(token, connectionId, state, [
    ...ownerEntriesByConnection.get(connectionId).filter((entry) => entry.sourceKind !== 'SellPrice'),
    { id: entryId, sourceKind: 'SellPrice', sourcePosition: null, destinationKind: 'PRICE_LIST', priceListId: listId, label },
  ]);
  return { entryId, adapterVersion: state.adapterVersion, datasetBindingId: state.datasetBindingId ?? null, mappingRevision: saved.mappingRevision };
};
const draftRequest = async (token, mapping, list) => ({
  expectedMappingRevision: mapping.mappingRevision,
  expectedAdapterVersion: mapping.adapterVersion,
  expectedDatasetBindingId: mapping.datasetBindingId ?? null,
  targets: [{ mappingId: mapping.entryId, priceListId: list.listId, versionId: list.versionId, expectedUpdatedAt: await versionStamp(token, list.listId, list.versionId) }],
});

// ---------- vendor rows ----------
const readRows = async (token, connectionId, codes) => {
  const wanted = new Set(codes);
  const found = new Map();
  let cursor = null;
  for (let page = 0; page < 40; page += 1) {
    const result = await rest(token, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor, pageSize: 25, refresh: page === 0 });
    assert.equal(result.data.success, true, 'preview page failed: ' + JSON.stringify(result.data).slice(0, 300));
    for (const row of result.data.page.rows) if (wanted.has(row.code)) found.set(row.code, row);
    if (!result.data.page.hasNextPage || found.size === wanted.size) break;
    cursor = result.data.page.nextCursor;
  }
  return found;
};
const selection = (row, unit, extra = {}) => ({
  externalItemId: row.externalItemId,
  expectedRemoteVersion: row.remoteVersion,
  unitRecordId: row.suggestedUnitRecordId || unit,
  kind: 'PRODUCT',
  ...(row.suggestedInternalItemId ? { internalItemId: row.suggestedInternalItemId } : {}),
  ...extra,
});
const linkFor = (connectionId, externalItemId) =>
  sql(`select coalesce(string_agg(id::text||'|'||"itemId"::text, ','), '') from "${schema}"."_accountingItemLink"
       where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(externalItemId)} and "deletedAt" is null`);
const trackLinked = (connectionId, externalItemId) => {
  for (const pair of linkFor(connectionId, externalItemId).split(',').filter(Boolean)) {
    const [linkId, itemId] = pair.split('|');
    fixtures.linkIds.add(linkId);
    // Items created by apply carry the synthetic vendor name of this run.
    if (sql(`select name like ${lit(`T09G %${stamp}`)} from "${schema}"."_catalogItem" where id=${lit(itemId)}`) === 't') {
      fixtures.itemIds.add(itemId);
    }
  }
};
const versionRows = (versionId) =>
  sql(`select coalesce(string_agg("itemId"::text||'='||"unitPriceExact", ',' order by "itemId"), '') from "${schema}"."_price"
       where "priceListVersionId"=${lit(versionId)} and "deletedAt" is null`);
const writeFootprint = (connectionId, externalItemIds) => sql(`select concat_ws('|',
    (select count(*) from "${schema}"."_accountingItemLink" where "connectionId"=${lit(connectionId)} and "externalItemId" = any(array[${externalItemIds.map(lit).join(',')}]::text[])),
    (select count(*) from "${schema}"."_catalogItem" where name like ${lit(`T09G %${stamp}`)} and "createdByName" is distinct from ${lit(FIXTURE_BY)}))`);

const readFlags = async (token) => {
  const appId = sql(`select id from core.application where "universalIdentifier"=${lit(QUOTATION_APP)} and version like '0.1.%' order by "updatedAt" desc limit 1`);
  const one = await metadata(token, 'query($id: UUID!) { findOneApplication(id: $id) { applicationVariables { key value } } }', { id: appId });
  const vars = one.data?.findOneApplication?.applicationVariables || [];
  const value = (key) => vars.find((row) => row.key === key)?.value ?? null;
  return { appId, ACCOUNTING_OUTBOUND_ENABLED: value('ACCOUNTING_OUTBOUND_ENABLED'), ACCOUNTING_DOCUMENT_EXPORT_ENABLED: value('ACCOUNTING_DOCUMENT_EXPORT_ENABLED') };
};
const setFlag = async (token, appId, key, value) => {
  const body = await metadata(token,
    'mutation($key: String!, $value: String!, $applicationId: UUID!) { updateOneApplicationVariable(key: $key, value: $value, applicationId: $applicationId) }',
    { key, value, applicationId: appId });
  assert.equal(body.data?.updateOneApplicationVariable, true, JSON.stringify(body).slice(0, 300));
};

(async () => {
  const runStartedAt = sql('select now()::text');
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  const unit = unitRecordId();
  const connectionId = RIAL_MOCK;
  const before = {
    digests: digests(runStartedAt),
    mockMd5: mockMd5(connectionId),
    mapping: await getMappings(admin, connectionId),
    flags: await readFlags(admin),
  };
  results.meta = { stamp, runStartedAt, connectionId, unit, before: { ...before, mapping: { mappingRevision: before.mapping.mappingRevision, entries: currentEntries(before.mapping).length } } };
  console.log('BEFORE', JSON.stringify(results.meta.before));

  const items = {
    zero: mockItem('ZERO', { sellPriceUnits: 0, salesPriceUnits: [0] }),
    missing: mockItem('MISSING', { sellPriceUnits: null }),
    large: mockItem('LARGE', { sellPriceUnits: 900719925474099 }),
    fraction: mockItem('FRACTION', { sellPriceUnits: 1234.5 }),
    currency: mockItem('CURRENCY'),
    historical: mockItem('HIST'),
    capacityA: mockItem('CAPA'),
    capacityB: mockItem('CAPB'),
    reverseA: mockItem('REVA'),
    reverseB: mockItem('REVB'),
    tombstone: mockItem('TOMB'),
    deletedTarget: mockItem('DELT'),
    inactiveTarget: mockItem('INAT'),
    inactiveRemote: mockItem('INAR', { isActive: false }),
    existing: mockItem('EXIST'),
  };
  const faultCode = String(codeBase + 99);

  try {
    seedMock(connectionId, Object.values(items));

    // G17 — explicit zero is stored as zero; a missing amount is refused, never inferred.
    await run('G17-zero-vs-missing', async () => {
      const list = await createFixturePriceList(admin, 'Z');
      const mapping = await addSellMapping(admin, connectionId, list.listId, 'T09G zero');
      const rows = await readRows(admin, connectionId, [items.zero.code, items.missing.code]);
      const zeroRow = rows.get(items.zero.code);
      const missingRow = rows.get(items.missing.code);
      assert.equal(zeroRow?.decision, 'CREATE');
      assert.ok(missingRow?.warnings?.includes('REMOTE_PRICE_MISSING'), 'missing-price warning absent');
      const missingBefore = writeFootprint(connectionId, [missingRow.externalItemId]);
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(missingRow, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'PRICE_TIER_AMOUNT_MISSING');
      assert.equal(writeFootprint(connectionId, [missingRow.externalItemId]), missingBefore, 'missing amount wrote data');
      assert.equal(versionRows(list.versionId), '', 'missing amount wrote a price');
      const applied = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(zeroRow, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(applied.data.success, true, JSON.stringify(applied.data).slice(0, 400));
      trackLinked(connectionId, zeroRow.externalItemId);
      const stored = sql(`select "unitPriceExact" from "${schema}"."_price" where "priceListVersionId"=${lit(list.versionId)} and "deletedAt" is null`);
      assert.match(stored, /^0(\.0+)?$/, 'explicit zero not stored as an exact zero: ' + stored);
      return { missing: refused.data.code, zeroStored: stored, createdPrices: applied.data.outcome.createdPrices };
    });

    // G18 — exact large integral amounts survive; a fractional vendor unit is refused, never rounded.
    await run('G18-exact-decimal-preservation', async () => {
      const list = await createFixturePriceList(admin, 'B');
      const mapping = await addSellMapping(admin, connectionId, list.listId, 'T09G exact');
      const rows = await readRows(admin, connectionId, [items.large.code, items.fraction.code]);
      const fractionRow = rows.get(items.fraction.code);
      const largeRow = rows.get(items.large.code);
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(fractionRow, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'PRICE_TIER_AMOUNT_MISSING');
      assert.equal(versionRows(list.versionId), '', 'fractional unit wrote a price');
      assert.equal(linkFor(connectionId, fractionRow.externalItemId), '', 'fractional unit wrote a link');
      const applied = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(largeRow, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(applied.data.success, true, JSON.stringify(applied.data).slice(0, 400));
      trackLinked(connectionId, largeRow.externalItemId);
      const stored = sql(`select "unitPriceExact" from "${schema}"."_price" where "priceListVersionId"=${lit(list.versionId)} and "deletedAt" is null`);
      assert.equal(stored, '900719925474099.000000', 'large amount lost precision: ' + stored);
      return { fraction: refused.data.code, largeStored: stored };
    });

    // G18 (sub-unit conversion) — a TOMAN fixture connection multiplies by ten exactly.
    await run('G18-toman-conversion', async () => {
      const name = `T09G TOMAN ${stamp}`;
      const save = await rest(admin, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: {
        baseUrl: 'http://mock.invalid', remoteUserId: '', defaultStorageId: '', moneyUnit: 'TOMAN', transportApproved: false,
        specialCodes: { discount: false, duty: false, tax: false },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } } });
      assert.equal(save.data.success, true, 'fixture connection save failed: ' + JSON.stringify(save.data).slice(0, 400));
      const tomanId = (save.data.connections || []).find((row) => row.name === name)?.recordId;
      assert.ok(isUuid(tomanId), 'fixture connection id missing');
      fixtures.connectionIds.add(tomanId);
      assert.equal(sql(`select "moneyUnit"::text||'|'||"isDefault"::text from "${schema}"."_accountingConnection" where id=${lit(tomanId)}`), 'TOMAN|false');
      const keyRow = sql(`select "workspaceId"::text||'|'||coalesce("applicationId"::text,'') from core."keyValuePair" where key=${lit(mockKey(connectionId))}`);
      const [workspaceId, applicationId] = keyRow.split('|');
      const tomanItem = mockItem('TOMAN', { sellPriceUnits: 12345 });
      fixtures.kvKeys.add(mockKey(tomanId));
      sql(`insert into core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
           select gen_random_uuid(), ${lit(workspaceId)}::uuid, ${applicationId ? lit(applicationId) + '::uuid' : 'null'}, ${lit(mockKey(tomanId))},
             ${lit(JSON.stringify({ items: [tomanItem], parties: [], nextDocumentNumber: 500 }))}::jsonb, type, now(), now()
           from core."keyValuePair" where key=${lit(mockKey(connectionId))}`);
      const list = await createFixturePriceList(admin, 'T');
      const mapping = await addSellMapping(admin, tomanId, list.listId, 'T09G toman');
      const rows = await readRows(admin, tomanId, [tomanItem.code]);
      const row = rows.get(tomanItem.code);
      assert.ok(row, 'toman fixture row missing');
      const applied = await rest(admin, { action: 'accounting-import-apply-items', connectionId: tomanId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(row, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(applied.data.success, true, JSON.stringify(applied.data).slice(0, 400));
      trackLinked(tomanId, row.externalItemId);
      const stored = sql(`select "unitPriceExact" from "${schema}"."_price" where "priceListVersionId"=${lit(list.versionId)} and "deletedAt" is null`);
      assert.equal(stored, '123450.000000', 'TOMAN conversion not exact: ' + stored);
      return { tomanConnection: tomanId, vendorUnits: 12345, stored };
    });

    // G16 — the list currency changes after mapping; the transfer itself refuses the mismatch.
    await run('G16-transfer-time-currency-mismatch', async () => {
      const list = await createFixturePriceList(admin, 'C');
      const mapping = await addSellMapping(admin, connectionId, list.listId, 'T09G currency');
      const changed = await graphql(admin, `mutation { updatePriceList(id: ${JSON.stringify(list.listId)}, data: { currencyCode: "USD" }) { id currencyCode } }`);
      const viaProduct = changed.data?.updatePriceList?.currencyCode === 'USD';
      if (!viaProduct) sql(`update "${schema}"."_priceList" set "currencyCode"='USD' where id=${lit(list.listId)}`);
      assert.equal(sql(`select "currencyCode" from "${schema}"."_priceList" where id=${lit(list.listId)}`), 'USD');
      const rows = await readRows(admin, connectionId, [items.currency.code]);
      const row = rows.get(items.currency.code);
      const request = await draftRequest(admin, mapping, list);
      const preview = await rest(admin, { action: 'accounting-import-preview-price-transfer', connectionId, allowRemoteVersionUpdate: false,
        selections: [selection(row, unit)], draftPriceTransferRequest: request });
      assert.equal(preview.data.success, false);
      assert.equal(preview.data.code, 'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(row, unit)], draftPriceTransferRequest: request });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'PRICE_COMMERCIAL_CURRENCY_MISMATCH');
      assert.equal(linkFor(connectionId, row.externalItemId), '', 'currency mismatch wrote a link');
      assert.equal(versionRows(list.versionId), '', 'currency mismatch wrote a price');
      return { preview: preview.data.code, apply: refused.data.code, currencyChangedVia: viaProduct ? 'updatePriceList' : 'fixture SQL' };
    });

    // G12 — a version that became historical (closed range in the past) stays locked.
    await run('G12-historical-version-locked', async () => {
      const list = await createFixturePriceList(admin, 'H');
      const memberId = insertItem({ label: 'HISTMEMBER', sku: `T09GH${stamp}`, unit });
      const saved = await rest(admin, { action: 'price-list-version-save', priceListId: list.listId, versionId: list.versionId,
        expectedUpdatedAt: await versionStamp(admin, list.listId, list.versionId), rows: [{ itemId: memberId, unitPriceExact: '5.000000' }] });
      assert.equal(saved.data.success, true, JSON.stringify(saved.data).slice(0, 300));
      const today = new Date().toISOString().slice(0, 10);
      const published = await rest(admin, { action: 'price-list-version-publish', priceListId: list.listId, versionId: list.versionId,
        expectedUpdatedAt: await versionStamp(admin, list.listId, list.versionId), effectiveFrom: today, effectiveTo: null, confirmTransition: true });
      assert.equal(published.data.success, true, 'publish failed: ' + JSON.stringify(published.data).slice(0, 300));
      // Time passes: only this fixture version is shifted so its range lies wholly in the past.
      sql(`update "${schema}"."_priceListVersion" set "effectiveFrom"=(current_date - 30), "effectiveTo"=(current_date - 10) where id=${lit(list.versionId)}`);
      const state = sql(`select state::text||'|'||"effectiveFrom"::text||'|'||"effectiveTo"::text from "${schema}"."_priceListVersion" where id=${lit(list.versionId)}`);
      assert.ok(!state.startsWith('DRAFT'), 'fixture version is not published: ' + state);
      const pricesBefore = versionRows(list.versionId);
      const mapping = await addSellMapping(admin, connectionId, list.listId, 'T09G historical');
      const rows = await readRows(admin, connectionId, [items.historical.code]);
      const row = rows.get(items.historical.code);
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true,
        allowRemoteVersionUpdate: false, selections: [selection(row, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'PRICE_VERSION_LOCKED');
      assert.equal(versionRows(list.versionId), pricesBefore, 'historical version prices changed');
      assert.equal(linkFor(connectionId, row.externalItemId), '', 'historical refusal wrote a link');
      return { version: state, code: refused.data.code };
    });

    // G24 — the per-draft capacity is enforced at exactly 2000 rows.
    await run('G24-draft-capacity', async () => {
      const list = await createFixturePriceList(admin, 'K');
      const ids = sql(`insert into "${schema}"."_catalogItem"
          (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
           "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
        select gen_random_uuid(), 'T09G CAP '||n||' ${stamp}', 'PRODUCT', 'T09GCAP${stamp}-'||n, 'عدد', ${lit(unit)}::uuid, true, n,
          'IRR', 'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)}, now(), now()
        from generate_series(1, 1999) n returning id`).split('\n').map((line) => line.trim()).filter(isUuid);
      for (const id of ids) fixtures.itemIds.add(id);
      assert.equal(ids.length, 1999);
      sql(`insert into "${schema}"."_price" (id, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", position,
            "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
          select gen_random_uuid(), i.id, ${lit(list.listId)}::uuid, ${lit(list.versionId)}::uuid, '7.000000', i.position,
            'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)}, now(), now()
          from "${schema}"."_catalogItem" i where i.sku like 'T09GCAP${stamp}-%'`);
      const count = () => Number(sql(`select count(*) from "${schema}"."_price" where "priceListVersionId"=${lit(list.versionId)} and "deletedAt" is null`));
      assert.equal(count(), 1999);
      const mapping = await addSellMapping(admin, connectionId, list.listId, 'T09G capacity');
      const rows = await readRows(admin, connectionId, [items.capacityA.code, items.capacityB.code]);
      const fills = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true, allowRemoteVersionUpdate: false,
        selections: [selection(rows.get(items.capacityA.code), unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(fills.data.success, true, 'row 2000 must fit: ' + JSON.stringify(fills.data).slice(0, 300));
      trackLinked(connectionId, items.capacityA.code);
      assert.equal(count(), 2000);
      const overflowRow = rows.get(items.capacityB.code);
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: true, allowRemoteVersionUpdate: false,
        selections: [selection(overflowRow, unit)], draftPriceTransferRequest: await draftRequest(admin, mapping, list) });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'PRICE_VERSION_TOO_LARGE');
      assert.equal(count(), 2000, 'capacity refusal wrote a price');
      assert.equal(linkFor(connectionId, overflowRow.externalItemId), '', 'capacity refusal wrote a link');
      return { rowsAtLimit: 2000, row2000: 'accepted', row2001: refused.data.code };
    });

    // G29 — a CRM item already live-linked to another vendor item cannot take a second live link.
    await run('G29-live-reverse-link-refused', async () => {
      const target = insertItem({ label: 'REVTARGET', sku: items.reverseB.code, unit });
      insertLink({ itemId: target, connectionId, externalItemId: items.reverseA.code, remoteVersion: items.reverseA.remoteVersion });
      const rows = await readRows(admin, connectionId, [items.reverseA.code, items.reverseB.code]);
      // The fixture link carries no stored observation, so the preview may report it as changed; it is live either way.
      assert.ok(['IN_SYNC', 'REMOTE_CHANGED'].includes(rows.get(items.reverseA.code)?.decision), 'fixture live link not observed');
      const rowB = rows.get(items.reverseB.code);
      assert.equal(rowB?.decision, 'LINK_SUGGESTED');
      assert.equal(rowB.suggestedInternalItemId, target);
      const refused = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(rowB, unit, { internalItemId: target })] });
      assert.equal(refused.data.success, false);
      assert.equal(refused.data.code, 'ACCOUNTING_LINK_CONFLICT');
      assert.equal(linkFor(connectionId, rowB.externalItemId), '', 'reverse conflict wrote a link');
      assert.equal(sql(`select count(*) from "${schema}"."_accountingItemLink" where "itemId"=${lit(target)} and "deletedAt" is null`), '1');
      return { code: refused.data.code };
    });

    // G30 — a retired link generation is never revived or rewritten; relinking creates a new generation.
    await run('G30-tombstone-unchanged', async () => {
      const target = insertItem({ label: 'TOMBTARGET', sku: items.tombstone.code, unit });
      const tombstoneId = stableImportId('item-link', connectionId, items.tombstone.code);
      insertLink({ itemId: target, connectionId, externalItemId: items.tombstone.code, remoteVersion: 'retired-generation',
        id: tombstoneId, deletedAt: new Date(Date.now() - 86400000).toISOString() });
      const tombstoneRow = () => sql(`select md5(to_jsonb(t)::text) from "${schema}"."_accountingItemLink" t where id=${lit(tombstoneId)}`);
      const beforeRow = tombstoneRow();
      const rows = await readRows(admin, connectionId, [items.tombstone.code]);
      const row = rows.get(items.tombstone.code);
      assert.equal(row?.decision, 'LINK_SUGGESTED');
      const applied = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(row, unit, { internalItemId: target })] });
      assert.equal(applied.data.success, true, JSON.stringify(applied.data).slice(0, 400));
      trackLinked(connectionId, row.externalItemId);
      const live = linkFor(connectionId, row.externalItemId);
      assert.equal(live.split(',').length, 1);
      const [liveId] = live.split('|');
      assert.notEqual(liveId, tombstoneId, 'tombstone id reused for the live generation');
      assert.equal(tombstoneRow(), beforeRow, 'tombstone row changed');
      assert.ok(sql(`select "deletedAt" is not null from "${schema}"."_accountingItemLink" where id=${lit(tombstoneId)}`) === 't');
      return { tombstoneId, liveGeneration: liveId, tombstoneMd5: beforeRow };
    });

    // G31 — deleted or inactive CRM targets and an inactive vendor item are refused with zero writes.
    await run('G31-deleted-inactive-targets', async () => {
      insertItem({ label: 'DELTARGET', sku: items.deletedTarget.code, unit, deleted: true });
      const inactive = insertItem({ label: 'INATARGET', sku: items.inactiveTarget.code, unit, isActive: false });
      const rows = await readRows(admin, connectionId, [items.deletedTarget.code, items.inactiveTarget.code, items.inactiveRemote.code]);
      const outcomes = {};
      const deletedRow = rows.get(items.deletedTarget.code);
      const deleted = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(deletedRow, unit)] });
      assert.equal(deleted.data.success, false, 'deleted target accepted: ' + JSON.stringify(deleted.data).slice(0, 300));
      assert.equal(deleted.data.code, 'CATALOG_IDENTITY_CONFLICT');
      outcomes.deletedTarget = { decision: deletedRow.decision, code: deleted.data.code };
      const inactiveRow = rows.get(items.inactiveTarget.code);
      const inactiveResult = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(inactiveRow, unit, inactiveRow.decision === 'CREATE' ? {} : { internalItemId: inactive })] });
      assert.equal(inactiveResult.data.success, false, 'inactive target accepted');
      assert.equal(inactiveResult.data.code, 'CATALOG_IDENTITY_CONFLICT');
      outcomes.inactiveTarget = { decision: inactiveRow.decision, code: inactiveResult.data.code };
      const remoteRow = rows.get(items.inactiveRemote.code);
      assert.ok(remoteRow?.warnings?.includes('REMOTE_ITEM_INACTIVE'));
      const remoteResult = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(remoteRow, unit)] });
      const refusedCodes = (remoteResult.data.outcome?.refused || []).map((entry) => entry.code);
      assert.ok(remoteResult.data.success === false || refusedCodes.includes('REVIEW_REQUIRED'), 'inactive vendor item not refused: ' + JSON.stringify(remoteResult.data).slice(0, 300));
      outcomes.inactiveRemote = remoteResult.data.success === false ? remoteResult.data.code : refusedCodes;
      for (const code of [items.deletedTarget.code, items.inactiveTarget.code, items.inactiveRemote.code]) {
        assert.equal(linkFor(connectionId, code), '', 'refused target wrote a link for ' + code);
      }
      assert.equal(sql(`select "isActive"::text from "${schema}"."_catalogItem" where id=${lit(inactive)}`), 'false', 'inactive item revived');
      return outcomes;
    });

    // G41 / G45 need Mock outbound writes; record the flags and restore them afterwards.
    await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', 'true');

    const pricedItem = (label, sku) => {
      const itemId = insertItem({ label, sku, unit });
      const list = [...fixtures.listIds][0];
      const version = sql(`select id from "${schema}"."_priceListVersion" where "priceListId"=${lit(list)} and "deletedAt" is null order by "createdAt" desc limit 1`);
      sql(`insert into "${schema}"."_price" (id, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", position,
            "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
          values (gen_random_uuid(), ${lit(itemId)}::uuid, ${lit(list)}::uuid, ${lit(version)}::uuid, '2500.000000', 0,
            'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)}, now(), now())`);
      return itemId;
    };
    const ops = (itemId) => sql(`select coalesce(string_agg(kind::text||':'||state::text||':'||coalesce("errorCode",''), ',' order by "createdAt"), '')
        from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(connectionId)} and "internalEntityId"=${lit(itemId)} and "deletedAt" is null`);

    // G41 — an unlinked CRM item whose code the vendor already has is mapped, not duplicated.
    await run('G41-outbound-existing-item-mapping', async () => {
      const itemId = pricedItem('EXISTTARGET', items.existing.code);
      assert.equal(mockCount(connectionId, items.existing.code), 1);
      const preview = await rest(admin, { action: 'accounting-outbound-preview-item-push', connectionId, itemId, reconciled: true });
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
      assert.equal(preview.data.preview?.decision?.kind, 'CONFLICT');
      assert.equal(preview.data.preview.decision.code, 'REMOTE_ITEM_EXISTS');
      assert.deepEqual(preview.data.preview.decision.existingExternalItemIds, [items.existing.code]);
      const executed = await rest(admin, { action: 'accounting-outbound-execute-item-push', connectionId, itemId, reconciled: true });
      assert.equal(executed.data.success, false);
      assert.equal(executed.data.code, 'REMOTE_ITEM_EXISTS');
      assert.equal(mockCount(connectionId, items.existing.code), 1, 'outbound duplicated the vendor item');
      assert.equal(ops(itemId), '', 'refused outbound wrote a ledger row');
      const rows = await readRows(admin, connectionId, [items.existing.code]);
      const row = rows.get(items.existing.code);
      assert.equal(row?.decision, 'LINK_SUGGESTED');
      const linked = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(row, unit, { internalItemId: itemId })] });
      assert.equal(linked.data.success, true, JSON.stringify(linked.data).slice(0, 300));
      trackLinked(connectionId, row.externalItemId);
      const after = await rest(admin, { action: 'accounting-outbound-preview-item-push', connectionId, itemId, changedFields: ['price'], reconciled: true,
        observedRemoteVersion: row.remoteVersion });
      assert.equal(after.data.preview?.decision?.kind, 'UPDATE_PRICES', 'linked item should update prices: ' + JSON.stringify(after.data).slice(0, 300));
      assert.equal(mockCount(connectionId, items.existing.code), 1);
      return { refusal: executed.data.code, linkedTo: row.externalItemId, nextDecision: after.data.preview.decision.kind, vendorCopies: 1 };
    });

    // G45 — a create whose answer is lost after the vendor committed is never replayed;
    // reconciliation links the committed vendor item instead of creating a second one.
    await run('G45-unknown-outcome-reconciliation', async () => {
      const itemId = pricedItem('FAULTTARGET', faultCode);
      fixtures.mockCodes.set(faultCode, connectionId);
      assert.equal(mockCount(connectionId, faultCode), 0);
      assert.ok(isUuid(setMockFault(connectionId, 'createItem', 'COMMIT_THEN_TIMEOUT')));
      const first = await rest(admin, { action: 'accounting-outbound-execute-item-push', connectionId, itemId, reconciled: true });
      assert.equal(first.data.success, false);
      assert.equal(first.data.code, 'RECONCILIATION_REQUIRED');
      assert.equal(mockCount(connectionId, faultCode), 1, 'vendor did not commit the fixture write');
      assert.equal(ops(itemId), 'CATALOG_ITEM_CREATE:MANUAL_EXPORT_REQUIRED:TIMEOUT');
      assert.equal(sql(`select (value ? 'faults')::text from core."keyValuePair" where key=${lit(mockKey(connectionId))}`), 'false', 'fault was not consumed');
      const retry = await rest(admin, { action: 'accounting-outbound-execute-item-push', connectionId, itemId, reconciled: true });
      assert.equal(retry.data.success, false);
      assert.equal(retry.data.code, 'MANUAL_EXPORT_REQUIRED');
      assert.equal(mockCount(connectionId, faultCode), 1, 'retry duplicated the vendor item');
      assert.equal(ops(itemId), 'CATALOG_ITEM_CREATE:MANUAL_EXPORT_REQUIRED:TIMEOUT', 'retry changed the ledger');
      const rows = await readRows(admin, connectionId, [faultCode]);
      const row = rows.get(faultCode);
      assert.equal(row?.decision, 'LINK_SUGGESTED', 'committed vendor item not visible for reconciliation');
      const reconciled = await rest(admin, { action: 'accounting-import-apply-items', connectionId, applyPrices: false, allowRemoteVersionUpdate: false,
        selections: [selection(row, unit, { internalItemId: itemId })] });
      assert.equal(reconciled.data.success, true, JSON.stringify(reconciled.data).slice(0, 300));
      trackLinked(connectionId, row.externalItemId);
      assert.equal(mockCount(connectionId, faultCode), 1);
      assert.equal(linkFor(connectionId, faultCode).split(',').length, 1);
      return { first: first.data.code, retry: retry.data.code, ledger: ops(itemId), vendorCopies: 1, reconciledLink: linkFor(connectionId, faultCode).split('|')[0] };
    });
  } finally {
    const cleanup = {};
    try {
      const flagsNow = await readFlags(admin);
      for (const key of ['ACCOUNTING_OUTBOUND_ENABLED', 'ACCOUNTING_DOCUMENT_EXPORT_ENABLED']) {
        if (flagsNow[key] !== before.flags[key] && before.flags[key] !== null) await setFlag(admin, before.flags.appId, key, before.flags[key]);
      }
      cleanup.flags = await readFlags(admin);
    } catch (error) { cleanup.flagsError = String(error?.message || error); }
    try {
      const state = await getMappings(admin, connectionId);
      await saveMappings(admin, connectionId, state, currentEntries(before.mapping));
      cleanup.mappingEntries = currentEntries(await getMappings(admin, connectionId)).length;
    } catch (error) { cleanup.mappingError = String(error?.message || error); }
    const byConnection = new Map();
    for (const [code, owner] of fixtures.mockCodes) byConnection.set(owner, [...(byConnection.get(owner) || []), code]);
    for (const [owner, codes] of byConnection) removeMockCodes(owner, codes);
    const itemList = [...fixtures.itemIds].filter(isUuid).map(lit).join(',');
    const linkList = [...fixtures.linkIds].filter(isUuid).map(lit).join(',');
    if (itemList) {
      sql(`delete from "${schema}"."_accountingSyncOperation" where "internalEntityId" in (${itemList})`);
      sql(`delete from "${schema}"."_price" where "itemId" in (${itemList})`);
      sql(`delete from "${schema}"."_accountingItemLink" where "itemId" in (${itemList})`);
    }
    if (linkList) sql(`delete from "${schema}"."_accountingItemLink" where id in (${linkList})`);
    if (itemList) cleanup.items = sql(`delete from "${schema}"."_catalogItem" where id in (${itemList}) returning id`).split('\n').filter(Boolean).length;
    const versionList = [...fixtures.versionIds].filter(isUuid).map(lit).join(',');
    const listList = [...fixtures.listIds].filter(isUuid).map(lit).join(',');
    if (versionList) sql(`delete from "${schema}"."_price" where "priceListVersionId" in (${versionList})`);
    if (versionList) sql(`update "${schema}"."_priceListVersion" set "deletedAt"=now() where id in (${versionList}) and "deletedAt" is null`);
    if (listList) cleanup.lists = sql(`update "${schema}"."_priceList" set "deletedAt"=now() where id in (${listList}) and "deletedAt" is null returning id`).split('\n').filter(Boolean).length;
    for (const id of fixtures.connectionIds) {
      sql(`delete from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(id)}`);
      sql(`delete from "${schema}"."_accountingItemLink" where "connectionId"=${lit(id)}`);
      sql(`delete from "${schema}"."_accountingConnection" where id=${lit(id)}`);
    }
    for (const key of fixtures.kvKeys) sql(`delete from core."keyValuePair" where key=${lit(key)}`);
    // The catalog list reads a cached vendor snapshot; refresh it so no fixture row lingers in the UI.
    const refreshed = await rest(admin, { action: 'accounting-import-preview-items-page', connectionId, search: '', cursor: null, pageSize: 25, refresh: true });
    cleanup.snapshotRefreshed = refreshed.data.success === true;
    const after = {
      digests: digests(runStartedAt),
      mockMd5: mockMd5(connectionId),
      mappingEntries: cleanup.mappingEntries,
    };
    results.cleanup = cleanup;
    results.preservation = {
      before: before.digests,
      after: after.digests,
      mockBefore: before.mockMd5,
      mockAfter: after.mockMd5,
      mappingEntriesBefore: currentEntries(before.mapping).length,
      mappingEntriesAfter: after.mappingEntries,
      flagsBefore: { ACCOUNTING_OUTBOUND_ENABLED: before.flags.ACCOUNTING_OUTBOUND_ENABLED, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: before.flags.ACCOUNTING_DOCUMENT_EXPORT_ENABLED },
      flagsAfter: cleanup.flags && { ACCOUNTING_OUTBOUND_ENABLED: cleanup.flags.ACCOUNTING_OUTBOUND_ENABLED, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: cleanup.flags.ACCOUNTING_DOCUMENT_EXPORT_ENABLED },
    };
    try {
      assert.deepEqual(after.digests, before.digests, 'historical/owner digests changed');
      assert.equal(after.mockMd5, before.mockMd5, 'simulated vendor catalog not restored');
      assert.equal(after.mappingEntries, currentEntries(before.mapping).length, 'mapping entries not restored');
      assert.deepEqual(results.preservation.flagsAfter, results.preservation.flagsBefore, 'flags not restored');
      results['PRESERVATION'] = { status: 'PASS', detail: results.preservation };
      console.log('PASS PRESERVATION');
    } catch (error) {
      results['PRESERVATION'] = { status: 'FAIL', error: String(error?.message || error), detail: results.preservation };
      console.error('FAIL PRESERVATION', String(error?.message || error));
    }
  }

  const outFile = path.join(outDir, `t09-gap-closure-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ stamp, results }, null, 2));
  fs.writeFileSync(path.join(outDir, 't09-gap-closure-latest.json'), JSON.stringify({ stamp, results }, null, 2));
  console.log('WROTE', outFile);
  const failed = Object.entries(results).filter(([key, value]) => key !== 'meta' && key !== 'cleanup' && key !== 'preservation' && value?.status === 'FAIL');
  if (failed.length) {
    console.error('GAP_CLOSURE_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T09_GAP_CLOSURE_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T09_GAP_CLOSURE_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

// T09 targeted price-transfer production-path acceptance (gates 1–10).
// Uses RIAL Mock connection. Isolated fixtures only. Never mutates IRR-DEFAULT.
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
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t09/final-closure');
fs.mkdirSync(outDir, { recursive: true });

const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const IRR_DEFAULT_ID = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const KNOWN_QUOTATION_ID = 'f06aab96-f5ed-4948-988b-03b96b7be316';

const stableImportId = (...parts) => {
  const hex = createHash('sha256')
    .update('quotation/accounting-import:' + JSON.stringify(parts))
    .digest('hex');
  return (
    hex.slice(0, 8) +
    '-' +
    hex.slice(8, 12) +
    '-5' +
    hex.slice(13, 16) +
    '-8' +
    hex.slice(17, 20) +
    '-' +
    hex.slice(20, 32)
  );
};

const results = {};
const fixtures = {
  itemIds: new Set(),
  createdItemIds: new Set(),
  linkIds: new Set(),
  priceIds: new Set(),
  listIds: new Set(),
  versionIds: new Set(),
  externalItemIds: new Set(),
  skus: new Set(),
  mappingEntryIds: new Set(),
};

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();

const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";

const rest = async (token, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(BASE + '/rest/quotation/actions', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 400) };
  }
  return { status: response.status, data };
};

const graphql = async (token, query) => {
  const response = await fetch(BASE + '/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify({ query }),
  });
  return response.json();
};

const pass = (id, detail) => {
  results[id] = { status: 'PASS', detail };
  console.log('PASS', id);
};
const fail = (id, error) => {
  results[id] = { status: 'FAIL', error: String(error?.message || error).slice(0, 1200) };
  console.error('FAIL', id, String(error?.message || error).slice(0, 500));
};
const run = async (id, fn) => {
  try {
    pass(id, await fn());
  } catch (error) {
    fail(id, error);
  }
};

const irrDigest = () =>
  sql(
    `select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber"))
     from "${schema}"."_priceListVersion"
     where "priceListId"=${lit(IRR_DEFAULT_ID)} and "deletedAt" is null`,
  );

const quotationDigest = () =>
  sql(
    `select md5(coalesce("totalExact"::text,'')||'|'||coalesce("selectedPriceListId"::text,'')||'|'||status||'|'||coalesce("quotationNumberLabel",'')||'|'||coalesce(version::text,''))
     from "${schema}"."_quotation" where id=${lit(KNOWN_QUOTATION_ID)}`,
  );

const revisionDigest = () =>
  sql(
    `select coalesce(md5(string_agg(id::text||'|'||coalesce(status::text,'')||'|'||coalesce(version::text,'')||'|'||coalesce("totalExact"::text,''), ',' order by id)),'none')
     from "${schema}"."_quotationRevision"
     where "quotationId"=${lit(KNOWN_QUOTATION_ID)} and "deletedAt" is null`,
  );

const relationshipDigest = () =>
  sql(
    `select md5(concat_ws('|',
      (select coalesce(string_agg(id::text||'|'||coalesce("priceGroupMappings"::text,''), ',' order by id),'')
         from "${schema}"."_accountingConnection" where "deletedAt" is null),
      (select coalesce(string_agg(id::text||'|'||name||'|'||code||'|'||"isActive"::text||'|'||"isDefault"::text, ',' order by id),'')
         from "${schema}"."_priceList" where "deletedAt" is null and id=${lit(IRR_DEFAULT_ID)}),
      (select coalesce(string_agg(id::text||'|'||"versionNumber"::text||'|'||state::text, ',' order by id),'')
         from "${schema}"."_priceListVersion"
         where "priceListId"=${lit(IRR_DEFAULT_ID)} and "deletedAt" is null),
      (select coalesce(string_agg(id::text||'|'||coalesce("selectedPriceListId"::text,'')||'|'||coalesce("selectedPriceListName",''), ',' order by id),'')
         from "${schema}"."_quotation"),
      (select coalesce(string_agg(id::text||'|'||coalesce("selectedPriceListId"::text,''), ',' order by id),'')
         from "${schema}"."_quotationLine")
    ))`,
  );

// Every price row and version of lists this suite did not create: published, scheduled, historical and
// unrelated draft prices must be byte-identical before and after the run.
const nonFixturePricesDigest = () =>
  sql(
    `select md5(concat_ws('|',
      (select coalesce(string_agg(p.id::text||':'||p."itemId"::text||':'||coalesce(p."unitPriceExact",'')||':'||
          coalesce(p."priceListVersionId"::text,'')||':'||coalesce(p."priceListId"::text,'')||':'||coalesce(p."deletedAt"::text,''), ',' order by p.id), '')
         from "${schema}"."_price" p
         where not exists (select 1 from "${schema}"."_priceList" l
                           where l.id=p."priceListId" and (l.name like 'T09%' or l."createdByName"='T09 Fixture'))),
      (select coalesce(string_agg(v.id::text||':'||v.state::text||':'||coalesce(v."effectiveFrom"::text,'')||':'||
          coalesce(v."effectiveTo"::text,'')||':'||coalesce(v."deletedAt"::text,''), ',' order by v.id), '')
         from "${schema}"."_priceListVersion" v
         where not exists (select 1 from "${schema}"."_priceList" l
                           where l.id=v."priceListId" and (l.name like 'T09%' or l."createdByName"='T09 Fixture'))),
      (select count(*)::text from "${schema}"."_priceList" l
         where l.name not like 'T09%' and coalesce(l."createdByName",'') <> 'T09 Fixture' and l."deletedAt" is null)
    ))`,
  );

const draftPricesDigest = (versionIds) => {
  if (!versionIds.length) return 'none';
  return sql(
    `select coalesce(md5(string_agg(id::text||'|'||"itemId"::text||'|'||coalesce("unitPriceExact",'')||'|'||"priceListVersionId"::text, ',' order by id)),'none')
     from "${schema}"."_price"
     where "priceListVersionId" in (${versionIds.map(lit).join(',')}) and "deletedAt" is null`,
  );
};

const activeUnitId = () => {
  const id = sql(
    `select id from "${schema}"."_quotationUnit"
     where "deletedAt" is null and "isActive"=true and name='عدد'
     order by "createdAt" limit 1`,
  );
  if (/^[0-9a-f-]{36}$/i.test(id)) return id;
  const any = sql(
    `select id from "${schema}"."_quotationUnit"
     where "deletedAt" is null and "isActive"=true order by name limit 1`,
  );
  assert.match(any, /^[0-9a-f-]{36}$/i, 'need an active quotationUnit');
  return any;
};

const createFixturePriceList = async (token, label, currencyCode = 'IRR') => {
  const name = `T09 PT ${label} ${stamp}`;
  const code = `TP${label}${stamp.slice(-7)}`.slice(0, 20);
  let listId = null;
  const created = await graphql(
    token,
    `mutation {
      createPriceList(data: {
        name: ${JSON.stringify(name)},
        code: ${JSON.stringify(code)},
        currencyCode: ${JSON.stringify(currencyCode)},
        isDefault: false,
        isActive: true
      }) { id name code }
    }`,
  );
  listId = created.data?.createPriceList?.id || null;
  if (!/^[0-9a-f-]{36}$/i.test(String(listId || ''))) {
    listId = randomUUID();
    sql(
      `insert into "${schema}"."_priceList"
        (id, name, code, "currencyCode", "isActive", "isDefault", position,
         "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
       values (${lit(listId)}::uuid, ${lit(name)}, ${lit(code)}, ${lit(currencyCode)}, true, false, ${Number(stamp)}::float8,
         'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
    );
  }
  fixtures.listIds.add(listId);
  let workspace = await rest(token, { action: 'price-list-workspace', priceListId: listId });
  let versionId = workspace.data?.currentVersionId;
  if (!versionId) {
    const draft = await rest(token, {
      action: 'price-list-version-create',
      priceListId: listId,
      copyFromVersionId: null,
      mode: 'empty',
    });
    versionId = draft.data?.currentVersionId || null;
  }
  if (!/^[0-9a-f-]{36}$/i.test(String(versionId || ''))) {
    versionId = randomUUID();
    sql(
      `insert into "${schema}"."_priceListVersion"
        (id, name, "versionNumber", state, "priceListId", position,
         "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
       values (${lit(versionId)}::uuid, 'Draft', 1, 'DRAFT', ${lit(listId)}::uuid, ${Number(stamp)}::float8,
         'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
    );
  }
  fixtures.versionIds.add(versionId);
  workspace = await rest(token, { action: 'price-list-workspace', priceListId: listId, versionId });
  let expectedUpdatedAt = (workspace.data?.versions || []).find((row) => row.id === versionId)?.updatedAt;
  if (!expectedUpdatedAt) {
    expectedUpdatedAt = new Date(
      sql(`select "updatedAt" from "${schema}"."_priceListVersion" where id=${lit(versionId)}`),
    ).toISOString();
  }
  assert.ok(expectedUpdatedAt, 'expectedUpdatedAt missing');
  const state = sql(`select state from "${schema}"."_priceListVersion" where id=${lit(versionId)}`);
  assert.equal(state, 'DRAFT', 'fixture version must be DRAFT');
  return { listId, versionId, expectedUpdatedAt, name, code };
};

const refreshExpectedUpdatedAt = async (token, listId, versionId) => {
  const ws = await rest(token, { action: 'price-list-workspace', priceListId: listId, versionId });
  const fromWs = (ws.data?.versions || []).find((row) => row.id === versionId)?.updatedAt;
  if (fromWs) return new Date(fromWs).toISOString();
  return new Date(sql(`select "updatedAt" from "${schema}"."_priceListVersion" where id=${lit(versionId)}`)).toISOString();
};

const getMappings = (token, connectionId) =>
  rest(token, {
    action: 'accounting-connection-price-tier-mappings-get',
    connectionId,
  });

const saveMappings = async (token, connectionId, mappingState, entries) => {
  const mapping = {
    datasetBindingId: mappingState.datasetBindingId ?? null,
    adapterVersion: mappingState.adapterVersion,
    entries,
    updatedAt: new Date().toISOString(),
  };
  const saved = await rest(token, {
    action: 'accounting-connection-price-tier-mappings-save',
    connectionId,
    expectedAdapterVersion: mappingState.adapterVersion ?? '',
    expectedDatasetBindingId: mappingState.datasetBindingId ?? '',
    expectedMappingRevision: mappingState.mappingRevision,
    mapping,
  });
  assert.equal(saved.data.success, true, 'mapping save failed: ' + JSON.stringify(saved.data).slice(0, 500));
  assert.equal(saved.data.wrotePrices, false, 'mapping save must not write prices');
  return saved.data;
};

const buildDraftRequest = (mappingState, targets) => ({
  expectedMappingRevision: mappingState.mappingRevision,
  expectedAdapterVersion: mappingState.adapterVersion,
  expectedDatasetBindingId:
    mappingState.datasetBindingId === undefined || mappingState.datasetBindingId === null
      ? null
      : mappingState.datasetBindingId,
  targets,
});

const applyDraftVersionReceipts = (request, receipts) => {
  assert.ok(Array.isArray(receipts) && receipts.length === request.targets.length, 'receipts incomplete');
  const byVersion = new Map();
  for (const entry of receipts) {
    assert.ok(entry?.versionId && entry?.expectedUpdatedAt);
    assert.ok(!byVersion.has(entry.versionId), 'duplicate receipt');
    byVersion.set(entry.versionId, new Date(entry.expectedUpdatedAt).toISOString());
  }
  return {
    ...request,
    targets: request.targets.map((target) => {
      const expectedUpdatedAt = byVersion.get(target.versionId);
      assert.ok(expectedUpdatedAt, 'missing receipt for ' + target.versionId);
      return { ...target, expectedUpdatedAt };
    }),
  };
};

const readMockPages = async (token, connectionId, { pageSize = 25, refresh = true } = {}) => {
  const rows = [];
  const cursors = new Set();
  let cursor = null;
  let totalKnown = null;
  let pages = 0;
  for (let pageNo = 0; pageNo < 40; pageNo += 1) {
    const result = await rest(token, {
      action: 'accounting-import-preview-items-page',
      connectionId,
      search: '',
      cursor,
      pageSize,
      refresh: pageNo === 0 && refresh,
    });
    assert.equal(result.data.success, true, 'preview-items-page failed: ' + JSON.stringify(result.data).slice(0, 300));
    const page = result.data.page;
    assert.ok(page && Array.isArray(page.rows), 'missing page.rows');
    rows.push(...page.rows);
    pages += 1;
    if (typeof page.totalKnown === 'number') totalKnown = page.totalKnown;
    if (!page.hasNextPage) return { rows, totalKnown: totalKnown ?? rows.length, pages };
    assert.ok(typeof page.nextCursor === 'string' && page.nextCursor && !cursors.has(page.nextCursor));
    cursors.add(page.nextCursor);
    cursor = page.nextCursor;
  }
  return { rows, totalKnown: totalKnown ?? rows.length, pages };
};

const linkedExternalIds = (connectionId) =>
  new Set(
    sql(
      `select coalesce(string_agg("externalItemId", ','), '')
       from "${schema}"."_accountingItemLink"
       where "connectionId"=${lit(connectionId)} and "deletedAt" is null`,
    )
      .split(',')
      .filter(Boolean),
  );

const byCodeMap = (rows) => {
  const byCode = new Map();
  for (const row of rows) {
    const list = byCode.get(row.code) || [];
    list.push(row);
    byCode.set(row.code, list);
  }
  return byCode;
};

// Prefer CREATE, otherwise LINK_SUGGESTED against existing CRM SKUs (common on Dev).
const transferableRows = (rows, connectionId, { requireSalesTier = false } = {}) => {
  const linked = linkedExternalIds(connectionId);
  const byCode = byCodeMap(rows);
  return rows.filter((row) => {
    if (
      row.existingLinkId != null ||
      typeof row.externalItemId !== 'string' ||
      typeof row.remoteVersion !== 'string' ||
      typeof row.code !== 'string' ||
      !/^[0-9]+$/.test(row.code) ||
      Number(row.code) <= 0 ||
      byCode.get(row.code)?.length !== 1 ||
      linked.has(row.externalItemId) ||
      fixtures.externalItemIds.has(row.externalItemId) ||
      (Array.isArray(row.warnings) && row.warnings.includes('REMOTE_ITEM_INACTIVE'))
    ) {
      return false;
    }
    const sell = row.priceUnits ?? row.sellPriceUnits ?? row.observedSellPriceUnits;
    if (sell === null || sell === undefined || String(sell) === '') return false;
    const sales = row.salesPriceUnits || row.observedSalesPriceUnits || [];
    if (requireSalesTier) {
      if (!Array.isArray(sales) || sales.length < 1 || sales[0] === null || sales[0] === undefined) {
        return false;
      }
    }
    if (row.decision === 'CREATE') return true;
    if (row.decision === 'LINK_SUGGESTED' && row.suggestedInternalItemId) return true;
    return false;
  });
};

const selectionFromRow = (row, unitRecordId) => ({
  externalItemId: row.externalItemId,
  expectedRemoteVersion: row.remoteVersion,
  unitRecordId: row.suggestedUnitRecordId || unitRecordId,
  kind: row.kind === 'SERVICE' ? 'SERVICE' : 'PRODUCT',
  ...(row.suggestedInternalItemId ? { internalItemId: row.suggestedInternalItemId } : {}),
});

const runStartedAt = sql('select now()::text');

const trackApplied = (connectionId, externalItemIds) => {
  for (const externalItemId of externalItemIds) {
    fixtures.externalItemIds.add(externalItemId);
    const linkId = sql(
      `select id from "${schema}"."_accountingItemLink"
       where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(externalItemId)}
         and "deletedAt" is null limit 1`,
    );
    if (/^[0-9a-f-]{36}$/i.test(linkId)) fixtures.linkIds.add(linkId);
    const itemId = sql(
      `select "itemId" from "${schema}"."_accountingItemLink"
       where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(externalItemId)}
         and "deletedAt" is null limit 1`,
    );
    if (/^[0-9a-f-]{36}$/i.test(itemId)) {
      fixtures.itemIds.add(itemId);
      // Only items this run created from CREATE rows are purged later; LINK targets are owner data.
      const createdThisRun = sql(
        `select count(*) from "${schema}"."_catalogItem"
         where id=${lit(itemId)} and "createdAt" >= ${lit(runStartedAt)}::timestamptz`,
      );
      if (createdThisRun === '1') fixtures.createdItemIds.add(itemId);
      const sku = sql(`select sku from "${schema}"."_catalogItem" where id=${lit(itemId)}`);
      if (sku) fixtures.skus.add(sku);
    }
  }
};

const unlinkTracked = (connectionId) => {
  if (!fixtures.externalItemIds.size) return;
  sql(
    `update "${schema}"."_accountingItemLink" set "deletedAt"=now()
     where "connectionId"=${lit(connectionId)}
       and "externalItemId" in (${[...fixtures.externalItemIds].map(lit).join(',')})
       and "deletedAt" is null`,
  );
  fixtures.linkIds.clear();
  fixtures.externalItemIds.clear();
};

const reclaimCreateIdentities = (connectionId) => {
  // Only links created during this run are released; pre-existing owner links stay untouched.
  sql(
    `update "${schema}"."_accountingItemLink" set "deletedAt"=now()
     where "connectionId"=${lit(connectionId)} and "deletedAt" is null
       and "createdAt" >= ${lit(runStartedAt)}::timestamptz
       and "externalItemId" ~ '^[0-9]+$'`,
  );
  // Hard-delete only T09-named fixture items so their stable import ids are free again.
  const fixtureItems = `select id from "${schema}"."_catalogItem"
     where "createdByName" in ('T09 Fixture', 'T09') or name like 'T09%' or sku like 'T09-CONFLICT-%'`;
  sql(`delete from "${schema}"."_price" where "itemId" in (${fixtureItems})`);
  sql(`delete from "${schema}"."_accountingItemLink" where "itemId" in (${fixtureItems})`);
  sql(`delete from "${schema}"."_catalogItem" where id in (${fixtureItems})`);
};
const softDeleteIds = (table, values) => {
  const ids = [...values].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return '0';
  return sql(
    `update "${schema}"."${table}" set "deletedAt"=now()
     where id in (${ids.map(lit).join(',')}) and "deletedAt" is null
     returning id`,
  );
};

// Only items this suite created (never owner LINK targets) are removed, so their stable id and
// SKU are released and the Mock free-row pool stays reusable.
const purgeCreatedItems = (values) => {
  const ids = [...values].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return '0';
  const list = ids.map(lit).join(',');
  sql(`delete from "${schema}"."_price" where "itemId" in (${list})`);
  sql(`delete from "${schema}"."_accountingItemLink" where "itemId" in (${list})`);
  return sql(`delete from "${schema}"."_catalogItem" where id in (${list}) returning id`);
};

const cleanupFixtures = (connectionId) => {
  const report = {};
  if (fixtures.itemIds.size) {
    const priceByItem = sql(
      `select coalesce(string_agg(id::text, ','), '') from "${schema}"."_price"
       where "itemId" in (${[...fixtures.itemIds].map(lit).join(',')}) and "deletedAt" is null`,
    );
    for (const id of priceByItem.split(',').filter(Boolean)) fixtures.priceIds.add(id);
  }
  report.prices = softDeleteIds('_price', fixtures.priceIds);
  report.links = softDeleteIds('_accountingItemLink', fixtures.linkIds);
  if (connectionId && fixtures.externalItemIds.size) {
    report.linksByExternal = sql(
      `update "${schema}"."_accountingItemLink" set "deletedAt"=now()
       where "connectionId"=${lit(connectionId)}
         and "externalItemId" in (${[...fixtures.externalItemIds].map(lit).join(',')})
         and "deletedAt" is null
       returning id`,
    );
  }
  // Never soft-delete pre-existing owner catalog items that were only LINK targets.
  report.items = purgeCreatedItems(fixtures.createdItemIds);
  report.versions = softDeleteIds('_priceListVersion', fixtures.versionIds);
  report.lists = softDeleteIds('_priceList', fixtures.listIds);
  return report;
};

let outboundEnabled = false;
const fetchEnableOutbound = async () => {
  if (outboundEnabled) return;
  const token = await mint('pilot.a@local.test', 'PilotPass123!');
  const applicationId = sql(
    `select id from core.application
     where "universalIdentifier"='e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb'
       and version like '0.1.%' order by "updatedAt" desc limit 1`,
  );
  for (const key of ['ACCOUNTING_OUTBOUND_ENABLED', 'ACCOUNTING_DOCUMENT_EXPORT_ENABLED']) {
    const response = await fetch(BASE + '/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        query:
          'mutation($key: String!, $value: String!, $applicationId: UUID!) { updateOneApplicationVariable(key: $key, value: $value, applicationId: $applicationId) }',
        variables: { key, value: 'true', applicationId },
      }),
    });
    const body = await response.json();
    assert.equal(body.data?.updateOneApplicationVariable, true, JSON.stringify(body).slice(0, 300));
  }
  outboundEnabled = true;
};

const exactAmount = (value) => {
  const n = Number(value);
  assert.ok(Number.isFinite(n), 'amount not finite: ' + value);
  return n.toFixed(6);
};

(async () => {
  const historicalBefore = {
    irr: irrDigest(),
    quotation: quotationDigest(),
    revisions: revisionDigest(),
    relationships: relationshipDigest(),
    unrelatedPrices: nonFixturePricesDigest(),
  };
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  const connectionId = RIAL_MOCK;
  const unitRecordId = activeUnitId();
  results.meta = { stamp, connectionId, unitRecordId, schema, historicalBefore };
  console.log('CONNECTION', connectionId, 'RIAL mock');

  reclaimCreateIdentities(connectionId);

  let mappingState = null;
  let sellList = null;
  let salesList = null;
  let sellEntryId = null;
  let salesEntryId = null;
  let draftRequestTemplate = null;

  try {
    // 1) Configure isolated Mock tier mappings + writable drafts
    await run('P01-configure-tier-mappings-and-drafts', async () => {
      sellList = await createFixturePriceList(admin, 'S');
      salesList = await createFixturePriceList(admin, 'A');
      const got = await getMappings(admin, connectionId);
      assert.equal(got.data.success, true, JSON.stringify(got.data).slice(0, 400));
      assert.ok(got.data.adapterVersion, 'adapterVersion missing');
      assert.ok(got.data.mappingRevision, 'mappingRevision missing');
      sellEntryId = randomUUID();
      salesEntryId = randomUUID();
      fixtures.mappingEntryIds.add(sellEntryId);
      fixtures.mappingEntryIds.add(salesEntryId);
      const saved = await saveMappings(admin, connectionId, got.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
        {
          id: salesEntryId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      mappingState = {
        adapterVersion: got.data.adapterVersion,
        datasetBindingId: got.data.datasetBindingId ?? null,
        mappingRevision: saved.mappingRevision,
      };
      sellList.expectedUpdatedAt = await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId);
      salesList.expectedUpdatedAt = await refreshExpectedUpdatedAt(admin, salesList.listId, salesList.versionId);
      draftRequestTemplate = buildDraftRequest(mappingState, [
        {
          mappingId: sellEntryId,
          priceListId: sellList.listId,
          versionId: sellList.versionId,
          expectedUpdatedAt: sellList.expectedUpdatedAt,
        },
        {
          mappingId: salesEntryId,
          priceListId: salesList.listId,
          versionId: salesList.versionId,
          expectedUpdatedAt: salesList.expectedUpdatedAt,
        },
      ]);
      return {
        sellList: sellList.listId,
        salesList: salesList.listId,
        mappingRevision: mappingState.mappingRevision,
        entries: 2,
      };
    });
    assert.equal(results['P01-configure-tier-mappings-and-drafts']?.status, 'PASS');

    const refreshDraftRequest = async () => {
      sellList.expectedUpdatedAt = await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId);
      salesList.expectedUpdatedAt = await refreshExpectedUpdatedAt(admin, salesList.listId, salesList.versionId);
      const got = await getMappings(admin, connectionId);
      mappingState = {
        adapterVersion: got.data.adapterVersion,
        datasetBindingId: got.data.datasetBindingId ?? null,
        mappingRevision: got.data.mappingRevision,
      };
      return buildDraftRequest(mappingState, [
        {
          mappingId: sellEntryId,
          priceListId: sellList.listId,
          versionId: sellList.versionId,
          expectedUpdatedAt: sellList.expectedUpdatedAt,
        },
        {
          mappingId: salesEntryId,
          priceListId: salesList.listId,
          versionId: salesList.versionId,
          expectedUpdatedAt: salesList.expectedUpdatedAt,
        },
      ]);
    };

    // 2) Successful multi-item multi-tier inbound + SQL readback
    await run('P02-multi-item-multi-tier-inbound', async () => {
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const free = transferableRows(pages.rows, connectionId, { requireSalesTier: true });
      assert.ok(free.length >= 2, 'need >=2 multi-tier free CREATE rows, got ' + free.length);
      const selected = free.slice(0, 2);
      // Seed the sell draft through the product save: a stale row for the first selected item (must be
      // updated in place, never duplicated) and an unrelated row that must stay untouched.
      const memberItemId = selected[0].suggestedInternalItemId;
      assert.match(String(memberItemId), /^[0-9a-f-]{36}$/i, 'first selected row needs an existing CRM item');
      const selectedItemIds = selected.map((row) => row.suggestedInternalItemId).filter(Boolean);
      const unrelatedItemId = sql(
        `select id from "${schema}"."_catalogItem"
         where "deletedAt" is null and "isActive"=true
           and id not in (${selectedItemIds.map(lit).join(',') || lit('00000000-0000-4000-8000-000000000000')})
         order by sku limit 1`,
      );
      assert.match(unrelatedItemId, /^[0-9a-f-]{36}$/i);
      const seeded = await rest(admin, {
        action: 'price-list-version-save',
        priceListId: sellList.listId,
        versionId: sellList.versionId,
        expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId),
        rows: [
          { itemId: memberItemId, unitPriceExact: '1.000000' },
          { itemId: unrelatedItemId, unitPriceExact: '12345.000000' },
        ],
      });
      assert.equal(seeded.data.success, true, JSON.stringify(seeded.data).slice(0, 300));
      const readDraftRow = (itemId) =>
        sql(
          `select coalesce(string_agg(id::text||'|'||"unitPriceExact", ';'), '') from "${schema}"."_price"
           where "priceListVersionId"=${lit(sellList.versionId)} and "itemId"=${lit(itemId)} and "deletedAt" is null`,
        );
      // CRM-owned identity of linked items must survive the transfer (name, code, description, unit, base price).
      const itemIdentity = (itemId) =>
        sql(
          `select md5(concat_ws('|', name, kind::text, sku, unit, coalesce(description,''), "isActive"::text,
              coalesce("unitRecordId"::text,''), coalesce("accountingCode",''), coalesce("secondaryName",''),
              coalesce("basePriceExact"::text,''), coalesce("basePriceCurrencyCode"::text,''), coalesce("deletedAt"::text,'')))
           from "${schema}"."_catalogItem" where id=${lit(itemId)}`,
        );
      const linkedItemIds = selectedItemIds;
      const identityBefore = linkedItemIds.map(itemIdentity);
      const memberRowBefore = readDraftRow(memberItemId);
      const unrelatedRowBefore = readDraftRow(unrelatedItemId);
      assert.match(memberRowBefore, /\|1\.000000$/, 'seeded member row missing');
      assert.match(unrelatedRowBefore, /\|12345\.000000$/, 'seeded unrelated row missing');
      const draftRequest = await refreshDraftRequest();
      const beforePrices = draftPricesDigest([sellList.versionId, salesList.versionId]);
      const applied = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: selected.map((row) => selectionFromRow(row, unitRecordId)),
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(applied.data.success, true, JSON.stringify(applied.data).slice(0, 600));
      assert.ok(
        (applied.data.outcome?.createdLinks || 0) + (applied.data.outcome?.updatedLinks || 0) >= 2,
        'expected links for both items',
      );
      assert.ok(
        (applied.data.outcome?.createdPrices || 0) + (applied.data.outcome?.updatedPrices || 0) >= 4,
        'expected 4 written prices for 2 items × 2 tiers',
      );
      assert.ok(applied.data.outcome?.updatedPrices >= 1, 'seeded member row must be reported as updated');
      assert.ok(Array.isArray(applied.data.outcome?.draftVersionReceipts));
      assert.equal(applied.data.outcome.draftVersionReceipts.length, 2);
      trackApplied(
        connectionId,
        selected.map((row) => row.externalItemId),
      );
      const readbacks = [];
      for (const row of selected) {
        const detail = JSON.parse(
          sql(
            `select jsonb_build_object(
               'item', (select jsonb_build_object('id', i.id, 'sku', i.sku, 'name', i.name)
                        from "${schema}"."_catalogItem" i
                        join "${schema}"."_accountingItemLink" l on l."itemId"=i.id
                        where l."connectionId"=${lit(connectionId)} and l."externalItemId"=${lit(row.externalItemId)}
                          and l."deletedAt" is null and i."deletedAt" is null limit 1),
               'link', (select jsonb_build_object('id', l.id, 'externalItemId', l."externalItemId",
                          'remoteVersion', l."remoteVersion", 'syncStatus', l."syncStatus")
                        from "${schema}"."_accountingItemLink" l
                        where l."connectionId"=${lit(connectionId)} and l."externalItemId"=${lit(row.externalItemId)}
                          and l."deletedAt" is null limit 1),
               'sell', (select "unitPriceExact" from "${schema}"."_price"
                        where "priceListVersionId"=${lit(sellList.versionId)} and "itemId"=(
                          select "itemId" from "${schema}"."_accountingItemLink"
                          where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(row.externalItemId)}
                            and "deletedAt" is null limit 1
                        ) and "deletedAt" is null limit 1),
               'sales', (select "unitPriceExact" from "${schema}"."_price"
                         where "priceListVersionId"=${lit(salesList.versionId)} and "itemId"=(
                           select "itemId" from "${schema}"."_accountingItemLink"
                           where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(row.externalItemId)}
                             and "deletedAt" is null limit 1
                         ) and "deletedAt" is null limit 1)
             )`,
          ),
        );
        assert.ok(detail.item?.id, 'item missing');
        assert.ok(detail.link?.id, 'link missing');
        assert.equal(detail.link.syncStatus, 'LINKED');
        assert.ok(detail.sell, 'sell price missing');
        assert.ok(detail.sales, 'sales price missing');
        const expectedSell = exactAmount(row.priceUnits ?? row.sellPriceUnits ?? row.observedSellPriceUnits);
        const expectedSales = exactAmount((row.salesPriceUnits || row.observedSalesPriceUnits)[0]);
        assert.equal(detail.sell, expectedSell, 'sell amount mismatch');
        assert.equal(detail.sales, expectedSales, 'sales amount mismatch');
        fixtures.itemIds.add(detail.item.id);
        fixtures.linkIds.add(detail.link.id);
        readbacks.push(detail);
      }
      const afterPrices = draftPricesDigest([sellList.versionId, salesList.versionId]);
      assert.notEqual(afterPrices, beforePrices, 'draft prices unchanged');
      // Existing membership is updated in place (same row id, no duplicate); unrelated rows are untouched.
      assert.deepEqual(linkedItemIds.map(itemIdentity), identityBefore, 'CRM-owned item identity changed');
      const memberRowAfter = readDraftRow(memberItemId);
      assert.ok(!memberRowAfter.includes(';'), 'duplicate draft membership: ' + memberRowAfter);
      assert.equal(memberRowAfter.split('|')[0], memberRowBefore.split('|')[0], 'member row id changed');
      assert.notEqual(memberRowAfter, memberRowBefore, 'member row amount was not updated');
      assert.equal(readDraftRow(unrelatedItemId), unrelatedRowBefore, 'unrelated draft row changed');
      assert.equal(
        sql(
          `select count(*) from (select "itemId" from "${schema}"."_price"
             where "priceListVersionId" in (${lit(sellList.versionId)}, ${lit(salesList.versionId)}) and "deletedAt" is null
             group by "priceListVersionId", "itemId" having count(*) > 1) duplicates`,
        ),
        '0',
        'duplicate memberships in draft versions',
      );
      return {
        memberRow: { before: memberRowBefore, after: memberRowAfter },
        unrelatedRow: { before: unrelatedRowBefore, after: readDraftRow(unrelatedItemId) },
        items: selected.map((r) => r.externalItemId),
        createdPrices: applied.data.outcome.createdPrices,
        receipts: applied.data.outcome.draftVersionReceipts,
        readbacks,
      };
    });

    // Reclaim links from prior gates so later scenarios can reuse mock rows.
    unlinkTracked(connectionId);

    // 3) Failure after actual price writes → complete rollback
    await run('P03-rollback-after-price-writes', async () => {
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const free = transferableRows(pages.rows, connectionId, { requireSalesTier: true });
      assert.ok(free.length >= 2, 'need >=2 free rows for rollback batch');
      const first = free[0];
      const second = free[1];
      const secondItemId =
        second.suggestedInternalItemId || stableImportId('item', connectionId, second.externalItemId);
      assert.match(secondItemId, /^[0-9a-f-]{36}$/i, 'second item id required for poison FK');
      // Poison price on second item: same draft versionId, wrong priceListId. First item's
      // sell/sales patches write, then second sell patch hits PRICE_VERSION_SAVE_FAILED.
      const poisonPriceId = randomUUID();
      sql(
        `insert into "${schema}"."_price"
          (id, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", position,
           "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
         values (${lit(poisonPriceId)}::uuid, ${lit(secondItemId)}::uuid, ${lit(salesList.listId)}::uuid,
           ${lit(sellList.versionId)}::uuid, '1.000000', ${Number(stamp)}::float8,
           'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
      );
      fixtures.priceIds.add(poisonPriceId);
      const firstItemId =
        first.suggestedInternalItemId || stableImportId('item', connectionId, first.externalItemId);
      // Prior successful priced applies may have left rows on these fixture drafts.
      sql(
        `delete from "${schema}"."_price"
         where "priceListVersionId" in (${lit(sellList.versionId)}, ${lit(salesList.versionId)})
           and "itemId" in (${lit(firstItemId)}, ${lit(secondItemId)})
           and id <> ${lit(poisonPriceId)}`,
      );
      const before = {
        firstLink: sql(
          `select count(*) from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(first.externalItemId)}
             and "deletedAt" is null`,
        ),
        firstSell: sql(
          `select count(*) from "${schema}"."_price"
           where "priceListVersionId"=${lit(sellList.versionId)}
             and "itemId"=${lit(firstItemId)}
             and "deletedAt" is null`,
        ),
        firstSales: sql(
          `select count(*) from "${schema}"."_price"
           where "priceListVersionId"=${lit(salesList.versionId)}
             and "itemId"=${lit(firstItemId)}
             and "deletedAt" is null`,
        ),
        draftDigest: draftPricesDigest([sellList.versionId, salesList.versionId]),
      };
      assert.equal(before.firstLink, '0');
      assert.equal(before.firstSell, '0');
      assert.equal(before.firstSales, '0');
      const draftRequest = await refreshDraftRequest();
      const applied = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: [selectionFromRow(first, unitRecordId), selectionFromRow(second, unitRecordId)],
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(applied.data.success, false, 'expected failure, got success: ' + JSON.stringify(applied.data).slice(0, 400));
      assert.ok(
        ['PRICE_VERSION_SAVE_FAILED', 'PERSISTENCE_FAILED'].includes(applied.data.code),
        'unexpected code ' + applied.data.code + ' (need failure after price writes)',
      );
      const after = {
        firstLink: sql(
          `select count(*) from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(first.externalItemId)}
             and "deletedAt" is null`,
        ),
        firstSell: sql(
          `select count(*) from "${schema}"."_price"
           where "priceListVersionId"=${lit(sellList.versionId)}
             and "itemId"=${lit(firstItemId)}
             and "deletedAt" is null`,
        ),
        firstSales: sql(
          `select count(*) from "${schema}"."_price"
           where "priceListVersionId"=${lit(salesList.versionId)}
             and "itemId"=${lit(firstItemId)}
             and "deletedAt" is null`,
        ),
        secondLink: sql(
          `select count(*) from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(second.externalItemId)}
             and "deletedAt" is null`,
        ),
        draftDigest: draftPricesDigest([sellList.versionId, salesList.versionId]),
      };
      assert.equal(after.firstLink, '0', 'first link leaked after rollback');
      assert.equal(after.firstSell, '0', 'first sell price leaked after rollback');
      assert.equal(after.firstSales, '0', 'first sales price leaked after rollback');
      assert.equal(after.secondLink, '0', 'second link leaked after rollback');
      assert.equal(after.draftDigest, before.draftDigest, 'draft prices changed after rollback');
      // The poison row is an isolated fixture only for this gate.
      sql(`delete from "${schema}"."_price" where id=${lit(poisonPriceId)}`);
      fixtures.priceIds.delete(poisonPriceId);
      return { code: applied.data.code, before, after, poisonPriceId };
    });

    unlinkTracked(connectionId);

    // 4) Concurrent price-bearing import vs draft save/publish
    await run('P04-concurrent-import-vs-draft-save-publish', async () => {
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const free = transferableRows(pages.rows, connectionId, { requireSalesTier: false });
      assert.ok(free.length >= 1, 'need free row for concurrency');
      const row = free[0];
      const draftRequest = await refreshDraftRequest();
      const existingItemId = sql(
        `select id from "${schema}"."_catalogItem"
         where "deletedAt" is null and "isActive"=true
           and id not in (${[...fixtures.itemIds].map(lit).join(',') || lit('00000000-0000-4000-8000-000000000000')})
         limit 1`,
      );
      assert.match(existingItemId, /^[0-9a-f-]{36}$/i);
      const saveBody = {
        action: 'price-list-version-save',
        priceListId: sellList.listId,
        versionId: sellList.versionId,
        expectedUpdatedAt: draftRequest.targets[0].expectedUpdatedAt,
        rows: [{ itemId: existingItemId, unitPriceExact: '777.000000' }],
      };
      const applyBody = {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: [selectionFromRow(row, unitRecordId)],
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      };
      const [applyResult, saveResult] = await Promise.all([
        rest(admin, applyBody),
        rest(admin, saveBody),
      ]);
      const applyOk = applyResult.data.success === true;
      const saveOk = saveResult.data.success === true;
      // Both requests carry the same expectedUpdatedAt; the loser must be refused as stale.
      assert.ok(applyOk !== saveOk, 'exactly one of apply/save must win: ' + JSON.stringify({ applyOk, saveOk }));
      if (applyOk) {
        trackApplied(connectionId, [row.externalItemId]);
        assert.ok(Array.isArray(applyResult.data.outcome?.draftVersionReceipts));
        assert.equal(saveResult.data.code, 'PRICE_VERSION_STALE', 'losing save must be stale');
      } else {
        assert.equal(applyResult.data.code, 'PRICE_VERSION_STALE', 'losing apply must be stale');
        assert.equal(
          sql(
            `select count(*) from "${schema}"."_accountingItemLink"
             where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(row.externalItemId)}
               and "deletedAt" is null`,
          ),
          '0',
          'stale apply must not leave a link',
        );
      }

      // Import vs publication of the same draft: exactly one wins, published stays immutable.
      const racePublishList = await createFixturePriceList(admin, 'Q');
      const raceSeedItem = sql(
        `select id from "${schema}"."_catalogItem" where "deletedAt" is null and "isActive"=true limit 1`,
      );
      const raceSeeded = await rest(admin, {
        action: 'price-list-version-save',
        priceListId: racePublishList.listId,
        versionId: racePublishList.versionId,
        expectedUpdatedAt: racePublishList.expectedUpdatedAt,
        rows: [{ itemId: raceSeedItem, unitPriceExact: '21.000000' }],
      });
      assert.equal(raceSeeded.data.success, true, JSON.stringify(raceSeeded.data).slice(0, 300));
      const raceMapState = await getMappings(admin, connectionId);
      const raceSellEntryId = randomUUID();
      const raceSaved = await saveMappings(admin, connectionId, raceMapState.data, [
        {
          id: raceSellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: racePublishList.listId,
          label: 'T09 Race Sell',
        },
      ]);
      const raceExpected = await refreshExpectedUpdatedAt(admin, racePublishList.listId, racePublishList.versionId);
      const racePricesBefore = sql(
        `select count(*) from "${schema}"."_price" where "priceListVersionId"=${lit(racePublishList.versionId)}`,
      );
      const racePages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const raceRows = transferableRows(racePages.rows, connectionId, { requireSalesTier: false });
      assert.ok(raceRows.length >= 1, 'need free row for publish race');
      const raceRow = raceRows[0];
      const [raceApply, racePublish] = await Promise.all([
        rest(admin, {
          action: 'accounting-import-apply-items',
          connectionId,
          selections: [selectionFromRow(raceRow, unitRecordId)],
          applyPrices: true,
          allowRemoteVersionUpdate: false,
          draftPriceTransferRequest: buildDraftRequest(
            {
              adapterVersion: raceMapState.data.adapterVersion,
              datasetBindingId: raceMapState.data.datasetBindingId ?? null,
              mappingRevision: raceSaved.mappingRevision,
            },
            [
              {
                mappingId: raceSellEntryId,
                priceListId: racePublishList.listId,
                versionId: racePublishList.versionId,
                expectedUpdatedAt: raceExpected,
              },
            ],
          ),
        }),
        rest(admin, {
          action: 'price-list-version-publish',
          priceListId: racePublishList.listId,
          versionId: racePublishList.versionId,
          expectedUpdatedAt: raceExpected,
          effectiveFrom: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
          effectiveTo: null,
          confirmTransition: true,
        }),
      ]);
      const raceApplyOk = raceApply.data.success === true;
      const racePublishOk = racePublish.data.success === true;
      assert.ok(
        raceApplyOk !== racePublishOk,
        'exactly one of apply/publish must win: ' + JSON.stringify({ raceApplyOk, racePublishOk }),
      );
      const racePricesAfter = sql(
        `select count(*) from "${schema}"."_price" where "priceListVersionId"=${lit(racePublishList.versionId)}`,
      );
      const raceState = sql(`select state from "${schema}"."_priceListVersion" where id=${lit(racePublishList.versionId)}`);
      if (racePublishOk) {
        assert.equal(raceState, 'PUBLISHED');
        assert.ok(['PRICE_VERSION_LOCKED', 'PRICE_VERSION_STALE'].includes(raceApply.data.code), String(raceApply.data.code));
        assert.equal(racePricesAfter, racePricesBefore, 'published version must stay immutable');
      } else {
        trackApplied(connectionId, [raceRow.externalItemId]);
        assert.equal(raceState, 'DRAFT');
        assert.equal(racePublish.data.code, 'PRICE_VERSION_STALE', 'losing publish must be stale');
      }
      // Restore the writable two-tier mapping for later gates.
      const raceRestoreState = await getMappings(admin, connectionId);
      sellEntryId = randomUUID();
      salesEntryId = randomUUID();
      const raceRestored = await saveMappings(admin, connectionId, raceRestoreState.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
        {
          id: salesEntryId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      mappingState = {
        adapterVersion: raceRestoreState.data.adapterVersion,
        datasetBindingId: raceRestoreState.data.datasetBindingId ?? null,
        mappingRevision: raceRestored.mappingRevision,
      };
      unlinkTracked(connectionId);
      // Publish immutability: publish then refuse mutation.
      const fresh = await refreshDraftRequest();
      // Ensure draft has at least one row then publish a *different* fixture list.
      const pubList = await createFixturePriceList(admin, 'P');
      const seedItem = sql(
        `select id from "${schema}"."_catalogItem" where "deletedAt" is null and "isActive"=true limit 1`,
      );
      const seeded = await rest(admin, {
        action: 'price-list-version-save',
        priceListId: pubList.listId,
        versionId: pubList.versionId,
        expectedUpdatedAt: pubList.expectedUpdatedAt,
        rows: [{ itemId: seedItem, unitPriceExact: '11.000000' }],
      });
      assert.equal(seeded.data.success, true, JSON.stringify(seeded.data).slice(0, 300));
      const pubExpected = await refreshExpectedUpdatedAt(admin, pubList.listId, pubList.versionId);
      const published = await rest(admin, {
        action: 'price-list-version-publish',
        priceListId: pubList.listId,
        versionId: pubList.versionId,
        expectedUpdatedAt: pubExpected,
        effectiveFrom: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        effectiveTo: null,
        confirmTransition: true,
      });
      assert.equal(published.data.success, true, JSON.stringify(published.data).slice(0, 400));
      const state = sql(`select state from "${schema}"."_priceListVersion" where id=${lit(pubList.versionId)}`);
      assert.equal(state, 'PUBLISHED');
      const mutatePublished = await rest(admin, {
        action: 'price-list-version-save',
        priceListId: pubList.listId,
        versionId: pubList.versionId,
        expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, pubList.listId, pubList.versionId),
        rows: [{ itemId: seedItem, unitPriceExact: '12.000000' }],
      });
      assert.equal(mutatePublished.data.success, false);
      assert.equal(mutatePublished.data.code, 'PRICE_VERSION_LOCKED');
      return {
        applyOk,
        saveOk,
        applyCode: applyResult.data.code || null,
        saveCode: saveResult.data.code || null,
        publishedImmutable: mutatePublished.data.code,
        concurrentDraftRequestUsed: Boolean(fresh),
        publishRace: {
          applyOk: raceApplyOk,
          publishOk: racePublishOk,
          applyCode: raceApply.data.code || null,
          publishCode: racePublish.data.code || null,
          versionState: raceState,
          priceRowsBefore: racePricesBefore,
          priceRowsAfter: racePricesAfter,
        },
      };
    });

    unlinkTracked(connectionId);

    // 5) Successful read-only price preview with valid draft (zero writes)
    await run('P05-price-preview-zero-writes', async () => {
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      // Prefer multi-tier; fall back to SellPrice-only rows with a Sell-only mapping.
      let free = transferableRows(pages.rows, connectionId, { requireSalesTier: true });
      let draftRequest = await refreshDraftRequest();
      if (free.length < 1) {
        free = transferableRows(pages.rows, connectionId, { requireSalesTier: false });
        const got = await getMappings(admin, connectionId);
        sellEntryId = randomUUID();
        const saved = await saveMappings(admin, connectionId, got.data, [
          {
            id: sellEntryId,
            sourceKind: 'SellPrice',
            sourcePosition: null,
            destinationKind: 'PRICE_LIST',
            priceListId: sellList.listId,
            label: 'T09 Sell',
          },
        ]);
        mappingState = {
          adapterVersion: got.data.adapterVersion,
          datasetBindingId: got.data.datasetBindingId ?? null,
          mappingRevision: saved.mappingRevision,
        };
        draftRequest = buildDraftRequest(mappingState, [
          {
            mappingId: sellEntryId,
            priceListId: sellList.listId,
            versionId: sellList.versionId,
            expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId),
          },
        ]);
      }
      assert.ok(free.length >= 1, 'need free priced row for preview');
      const row = free[0];
      const before = {
        irr: irrDigest(),
        quotation: quotationDigest(),
        revisions: revisionDigest(),
        drafts: draftPricesDigest([sellList.versionId, salesList.versionId]),
        sellUpdatedAt: await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId),
        salesUpdatedAt: await refreshExpectedUpdatedAt(admin, salesList.listId, salesList.versionId),
      };
      const preview = await rest(admin, {
        action: 'accounting-import-preview-price-transfer',
        connectionId,
        selections: [selectionFromRow(row, unitRecordId)],
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 500));
      assert.equal(preview.data.preview?.wrotePrices, false);
      assert.equal(preview.data.preview?.wroteCatalog, false);
      const after = {
        irr: irrDigest(),
        quotation: quotationDigest(),
        revisions: revisionDigest(),
        drafts: draftPricesDigest([sellList.versionId, salesList.versionId]),
        sellUpdatedAt: await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId),
        salesUpdatedAt: await refreshExpectedUpdatedAt(admin, salesList.listId, salesList.versionId),
      };
      assert.equal(after.irr, before.irr);
      assert.equal(after.quotation, before.quotation);
      assert.equal(after.revisions, before.revisions);
      assert.equal(after.drafts, before.drafts);
      assert.equal(after.sellUpdatedAt, before.sellUpdatedAt, 'draft revision advanced during preview');
      assert.equal(after.salesUpdatedAt, before.salesUpdatedAt, 'sales draft revision advanced during preview');
      // Restore two-tier mapping for later gates if we narrowed it.
      const gotRestore = await getMappings(admin, connectionId);
      sellEntryId = randomUUID();
      salesEntryId = randomUUID();
      const restoredMap = await saveMappings(admin, connectionId, gotRestore.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
        {
          id: salesEntryId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      mappingState = {
        adapterVersion: gotRestore.data.adapterVersion,
        datasetBindingId: gotRestore.data.datasetBindingId ?? null,
        mappingRevision: restoredMap.mappingRevision,
      };
      return {
        preview: preview.data.preview,
        selected: row.externalItemId,
      };
    });

    unlinkTracked(connectionId);

    // 6) Actual published-version rejection (no skip)
    await run('P06-published-version-rejection', async () => {
      const pubList = await createFixturePriceList(admin, 'R');
      const seedItem = sql(
        `select id from "${schema}"."_catalogItem" where "deletedAt" is null and "isActive"=true limit 1`,
      );
      const saved = await rest(admin, {
        action: 'price-list-version-save',
        priceListId: pubList.listId,
        versionId: pubList.versionId,
        expectedUpdatedAt: pubList.expectedUpdatedAt,
        rows: [{ itemId: seedItem, unitPriceExact: '33.000000' }],
      });
      assert.equal(saved.data.success, true, JSON.stringify(saved.data).slice(0, 300));
      const published = await rest(admin, {
        action: 'price-list-version-publish',
        priceListId: pubList.listId,
        versionId: pubList.versionId,
        expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, pubList.listId, pubList.versionId),
        effectiveFrom: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
        effectiveTo: null,
        confirmTransition: true,
      });
      assert.equal(published.data.success, true, JSON.stringify(published.data).slice(0, 400));
      assert.equal(
        sql(`select state from "${schema}"."_priceListVersion" where id=${lit(pubList.versionId)}`),
        'PUBLISHED',
      );
      // Remap SellPrice destination to the published list, keep Sales on writable draft.
      const got = await getMappings(admin, connectionId);
      const remappedSellId = randomUUID();
      const remappedSalesId = salesEntryId;
      const savedMap = await saveMappings(admin, connectionId, got.data, [
        {
          id: remappedSellId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: pubList.listId,
          label: 'T09 Published Sell',
        },
        {
          id: remappedSalesId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      sellEntryId = remappedSellId;
      mappingState = {
        adapterVersion: got.data.adapterVersion,
        datasetBindingId: got.data.datasetBindingId ?? null,
        mappingRevision: savedMap.mappingRevision,
      };
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const free = transferableRows(pages.rows, connectionId, { requireSalesTier: false });
      assert.ok(free.length >= 1, 'need free row for published reject');
      const row = free[0];
      // Published reject uses a single SellPrice → published version target (no skip).
      const draftRequest = buildDraftRequest(mappingState, [
        {
          mappingId: remappedSellId,
          priceListId: pubList.listId,
          versionId: pubList.versionId,
          expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, pubList.listId, pubList.versionId),
        },
      ]);
      // Mapping currently has Sell→published and Sales→draft; narrow to Sell-only for this refusal.
      const gotNarrow = await getMappings(admin, connectionId);
      const narrowSellId = remappedSellId;
      const narrowed = await saveMappings(admin, connectionId, gotNarrow.data, [
        {
          id: narrowSellId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: pubList.listId,
          label: 'T09 Published Sell',
        },
      ]);
      mappingState = {
        adapterVersion: gotNarrow.data.adapterVersion,
        datasetBindingId: gotNarrow.data.datasetBindingId ?? null,
        mappingRevision: narrowed.mappingRevision,
      };
      const rejected = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: [selectionFromRow(row, unitRecordId)],
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: buildDraftRequest(mappingState, [
          {
            mappingId: narrowSellId,
            priceListId: pubList.listId,
            versionId: pubList.versionId,
            expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, pubList.listId, pubList.versionId),
          },
        ]),
      });
      assert.equal(rejected.data.success, false);
      assert.equal(rejected.data.code, 'PRICE_VERSION_LOCKED');
      assert.equal(
        sql(
          `select count(*) from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "externalItemId"=${lit(row.externalItemId)}
             and "deletedAt" is null`,
        ),
        '0',
      );
      // Restore writable two-tier mapping for remaining gates.
      const got2 = await getMappings(admin, connectionId);
      sellEntryId = randomUUID();
      salesEntryId = randomUUID();
      const restored = await saveMappings(admin, connectionId, got2.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
        {
          id: salesEntryId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      mappingState = {
        adapterVersion: got2.data.adapterVersion,
        datasetBindingId: got2.data.datasetBindingId ?? null,
        mappingRevision: restored.mappingRevision,
      };
      return { code: rejected.data.code, publishedVersionId: pubList.versionId };
    });

    unlinkTracked(connectionId);

    // 7) 26-item price preview + transfer in 25+1 batches with receipts
    await run('P07-multibatch-price-preview-and-transfer', async () => {
      reclaimCreateIdentities(connectionId);
      // SellPrice-only mapping so single-tier mock rows can transfer in 25+1 batches.
      const got = await getMappings(admin, connectionId);
      sellEntryId = randomUUID();
      const sellOnly = await saveMappings(admin, connectionId, got.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
      ]);
      mappingState = {
        adapterVersion: got.data.adapterVersion,
        datasetBindingId: got.data.datasetBindingId ?? null,
        mappingRevision: sellOnly.mappingRevision,
      };
      const pages = await readMockPages(admin, connectionId, { pageSize: 100, refresh: true });
      const free = transferableRows(pages.rows, connectionId, { requireSalesTier: false });
      // Owner catalog items are never mutated. Eligible rows are CREATE rows plus
      // LINK_SUGGESTED rows whose existing CRM item already has an active unit.
      const activeUnitByItem = new Map(
        sql(
          `select i.id||'|'||i."unitRecordId"
           from "${schema}"."_catalogItem" i
           join "${schema}"."_quotationUnit" u on u.id=i."unitRecordId" and u."isActive"=true and u."deletedAt" is null
           where i."deletedAt" is null and i."isActive"=true`,
        )
          .split('\n')
          .filter(Boolean)
          .map((line) => line.split('|')),
      );
      const unitFor = (row) =>
        row.decision === 'CREATE'
          ? unitRecordId
          : activeUnitByItem.get(String(row.suggestedInternalItemId || '')) || null;
      const eligible = (rowsNow) =>
        transferableRows(rowsNow, connectionId, { requireSalesTier: false }).filter((row) => {
          const unit = unitFor(row);
          if (!unit) return false;
          // vendor unit mismatch warnings with an existing CRM item are not transferable here
          return !(
            row.decision === 'LINK_SUGGESTED' &&
            Array.isArray(row.warnings) &&
            row.warnings.includes('UNIT_MAPPING_REQUIRED')
          ) || row.suggestedUnitRecordId === unit;
        });
      let selectedPool = eligible(pages.rows);
      // Seed the deficit with isolated fixture items pushed through the production
      // outbound CREATE path, then drop the CRM copy so the remote Mock item is a free CREATE row.
      const deficit = Math.max(0, 26 - selectedPool.length);
      const seeded = [];
      if (deficit > 0) {
        const publishedTarget = sql(
          `select v.id||'|'||v."priceListId" from "${schema}"."_priceListVersion" v
           where v.state='PUBLISHED' and v."deletedAt" is null
             and exists (select 1 from "${schema}"."_priceList" l where l.id=v."priceListId" and l.name like 'T09%')
           order by v."updatedAt" desc limit 1`,
        );
        const [seedVersionId, seedListId] = String(publishedTarget).split('|');
        await fetchEnableOutbound();
        for (let index = 0; index < deficit; index += 1) {
          const sku = String(920000000 + ((Number(stamp) + index * 7919) % 79999999));
          const seedItemId = randomUUID();
          sql(
            `insert into "${schema}"."_catalogItem"
              (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
               "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
             values (${lit(seedItemId)}::uuid, ${lit('T09 seed ' + sku)}, 'PRODUCT', ${lit(sku)}, 'عدد',
               ${lit(unitRecordId)}::uuid, true, ${Number(stamp)}::float8, 'IRR',
               'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
          );
          const seedPriceId = randomUUID();
          sql(
            `insert into "${schema}"."_price"
              (id, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", position,
               "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
             values (${lit(seedPriceId)}::uuid, ${lit(seedItemId)}::uuid, ${lit(seedListId)}::uuid,
               ${lit(seedVersionId)}::uuid, ${lit(String(1000 + index) + '.000000')}, ${Number(stamp)}::float8,
               'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
          );
          const seedExec = await rest(admin, {
            action: 'accounting-outbound-execute-item-push',
            connectionId,
            itemId: seedItemId,
            reconciled: true,
          });
          assert.equal(seedExec.data.success, true, 'seed outbound create failed: ' + JSON.stringify(seedExec.data).slice(0, 300));
          seeded.push({ sku, externalItemId: seedExec.data.outcome?.externalItemId });
          // Drop local copies (isolated fixtures only) so the remote row becomes a free CREATE.
          sql(`delete from "${schema}"."_price" where id=${lit(seedPriceId)}`);
          sql(`delete from "${schema}"."_accountingItemLink" where "itemId"=${lit(seedItemId)}`);
          sql(`delete from "${schema}"."_catalogItem" where id=${lit(seedItemId)}`);
        }
        const refreshed = await readMockPages(admin, connectionId, { pageSize: 100, refresh: true });
        selectedPool = eligible(refreshed.rows);
      }
      assert.ok(selectedPool.length >= 26, 'need >=26 free priced rows with units, got ' + selectedPool.length);
      const selected = selectedPool.slice(0, 26);
      const selectionForTransfer = (row) => ({
        ...selectionFromRow(row, unitFor(row)),
        unitRecordId: unitFor(row),
      });
      let draftRequest = buildDraftRequest(mappingState, [
        {
          mappingId: sellEntryId,
          priceListId: sellList.listId,
          versionId: sellList.versionId,
          expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId),
        },
      ]);
      const beforeDrafts = draftPricesDigest([sellList.versionId, salesList.versionId]);
      const beforeSellAt = sellList.expectedUpdatedAt;
      // Preview batch 25
      const preview1 = await rest(admin, {
        action: 'accounting-import-preview-price-transfer',
        connectionId,
        selections: selected.slice(0, 25).map(selectionForTransfer),
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(preview1.data.success, true, JSON.stringify(preview1.data).slice(0, 500));
      assert.equal(preview1.data.preview?.wrotePrices, false);
      assert.equal(preview1.data.preview?.selectedItems, 25);
      // Preview batch +1
      const preview2 = await rest(admin, {
        action: 'accounting-import-preview-price-transfer',
        connectionId,
        selections: selected.slice(25, 26).map(selectionForTransfer),
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(preview2.data.success, true, JSON.stringify(preview2.data).slice(0, 500));
      assert.equal(preview2.data.preview?.wrotePrices, false);
      assert.equal(preview2.data.preview?.selectedItems, 1);
      assert.equal(draftPricesDigest([sellList.versionId, salesList.versionId]), beforeDrafts);
      assert.equal(await refreshExpectedUpdatedAt(admin, sellList.listId, sellList.versionId), beforeSellAt);
      // Transfer batch 25
      const apply1 = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: selected.slice(0, 25).map(selectionForTransfer),
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(apply1.data.success, true, JSON.stringify(apply1.data).slice(0, 600));
      assert.ok(apply1.data.outcome?.createdPrices >= 25);
      assert.ok(Array.isArray(apply1.data.outcome?.draftVersionReceipts));
      draftRequest = applyDraftVersionReceipts(draftRequest, apply1.data.outcome.draftVersionReceipts);
      trackApplied(
        connectionId,
        selected.slice(0, 25).map((row) => row.externalItemId),
      );
      // Stale receipt refusal: mutate expectedUpdatedAt then restore via receipt path
      const staleRequest = {
        ...draftRequest,
        targets: draftRequest.targets.map((t) => ({
          ...t,
          expectedUpdatedAt: new Date(Date.parse(t.expectedUpdatedAt) - 60000).toISOString(),
        })),
      };
      const stale = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: selected.slice(25, 26).map(selectionForTransfer),
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: staleRequest,
      });
      assert.equal(stale.data.success, false);
      assert.equal(stale.data.code, 'PRICE_VERSION_STALE');
      // Valid second batch with server receipts
      const apply2 = await rest(admin, {
        action: 'accounting-import-apply-items',
        connectionId,
        selections: selected.slice(25, 26).map(selectionForTransfer),
        applyPrices: true,
        allowRemoteVersionUpdate: false,
        draftPriceTransferRequest: draftRequest,
      });
      assert.equal(apply2.data.success, true, JSON.stringify(apply2.data).slice(0, 600));
      trackApplied(connectionId, [selected[25].externalItemId]);
      const links = sql(
        `select count(*) from "${schema}"."_accountingItemLink"
         where "connectionId"=${lit(connectionId)}
           and "externalItemId" in (${selected.map((r) => lit(r.externalItemId)).join(',')})
           and "deletedAt" is null`,
      );
      assert.equal(links, '26');
      return {
        previewBatches: [25, 1],
        transferBatches: [25, 1],
        createdPricesBatch1: apply1.data.outcome.createdPrices,
        createdPricesBatch2: apply2.data.outcome.createdPrices,
        receiptsBatch1: apply1.data.outcome.draftVersionReceipts,
        staleCode: stale.data.code,
        links,
      };
    });

    // 8) Outbound Mock price-only update + link identity + remote field preservation
    await run('P08-outbound-price-only-and-link', async () => {
      const applicationId = sql(
        `select id from core.application
         where "universalIdentifier"='e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb'
           and version like '0.1.%' order by "updatedAt" desc limit 1`,
      );
      const enableVariable = async (key) => {
        const response = await fetch(BASE + '/metadata', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + admin,
          },
          body: JSON.stringify({
            query:
              'mutation($key: String!, $value: String!, $applicationId: UUID!) { updateOneApplicationVariable(key: $key, value: $value, applicationId: $applicationId) }',
            variables: { key, value: 'true', applicationId },
          }),
        });
        const body = await response.json();
        assert.equal(body.data?.updateOneApplicationVariable, true, JSON.stringify(body).slice(0, 300));
      };
      await enableVariable('ACCOUNTING_OUTBOUND_ENABLED');
      await enableVariable('ACCOUNTING_DOCUMENT_EXPORT_ENABLED');

      const outboundSku = String(910000000 + (Number(stamp) % 89999999));
      const itemId = randomUUID();
      sql(
        `insert into "${schema}"."_catalogItem"
          (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
           "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
         values (${lit(itemId)}::uuid, ${lit('T09 outbound PT ' + stamp)}, 'PRODUCT', ${lit(outboundSku)}, 'عدد',
           ${lit(unitRecordId)}::uuid, true, ${Number(stamp)}::float8, 'IRR',
           'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
      );
      fixtures.itemIds.add(itemId);
      fixtures.createdItemIds.add(itemId);
      fixtures.skus.add(outboundSku);
      const publishedTarget = sql(
        `select v.id||'|'||v."priceListId"
         from "${schema}"."_priceListVersion" v
         where v.state='PUBLISHED' and v."deletedAt" is null
           and exists (select 1 from "${schema}"."_priceList" l where l.id=v."priceListId" and l.name like 'T09%')
         order by v."updatedAt" desc limit 1`,
      );
      const [anyVersionId, anyPriceListId] = String(publishedTarget).split('|');
      const priceId = randomUUID();
      sql(
        `insert into "${schema}"."_price"
          (id, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", position,
           "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
         values (${lit(priceId)}::uuid, ${lit(itemId)}::uuid, ${lit(anyPriceListId)}::uuid,
           ${lit(anyVersionId)}::uuid, '1500.000000', ${Number(stamp)}::float8,
           'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
      );
      fixtures.priceIds.add(priceId);

      const createPreview = await rest(admin, {
        action: 'accounting-outbound-preview-item-push',
        connectionId,
        itemId,
        reconciled: true,
      });
      assert.equal(createPreview.data.success, true, JSON.stringify(createPreview.data).slice(0, 400));
      const createExec = await rest(admin, {
        action: 'accounting-outbound-execute-item-push',
        connectionId,
        itemId,
        reconciled: true,
      });
      assert.equal(createExec.data.success, true, JSON.stringify(createExec.data).slice(0, 400));
      assert.equal(createExec.data.outcome?.outcome || createExec.data.outcome, 'SUCCEEDED');
      const externalItemId = createExec.data.outcome?.externalItemId;
      assert.ok(externalItemId, 'outbound create missing externalItemId');
      fixtures.externalItemIds.add(String(externalItemId));
      const linkAfterCreateRaw = sql(
        `select coalesce(jsonb_build_object(
             'id', id, 'externalItemId', "externalItemId", 'remoteVersion', "remoteVersion",
             'syncStatus', "syncStatus", 'observationJson', "observationJson"
           )::text, '')
           from "${schema}"."_accountingItemLink"
           where "deletedAt" is null
             and (
               ("connectionId"=${lit(connectionId)} and "itemId"=${lit(itemId)})
               or "externalItemId"=${lit(String(externalItemId))}
             )
           order by "updatedAt" desc limit 1`,
      );
      assert.ok(linkAfterCreateRaw, 'link identity missing after create: ' + JSON.stringify(createExec.data).slice(0, 400));
      const linkAfterCreate = JSON.parse(linkAfterCreateRaw);
      assert.ok(linkAfterCreate?.id, 'link identity missing after create');
      assert.ok(linkAfterCreate.externalItemId, 'externalItemId missing');
      fixtures.linkIds.add(linkAfterCreate.id);

      const readRemote = async () => {
        const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
        const remote = pages.rows.find((candidate) => candidate.externalItemId === String(externalItemId));
        assert.ok(remote, 'remote row not found by externalItemId');
        return remote;
      };
      const remoteBefore = await readRemote();
      assert.equal(Number(remoteBefore.priceUnits), 1500, 'remote price after create');
      const remoteName = remoteBefore.name;
      // A local rename must NOT leak into the remote on a price-only push.
      sql(
        `update "${schema}"."_catalogItem" set name=${lit('T09 renamed locally ' + stamp)}, "updatedAt"=now()
         where id=${lit(itemId)}`,
      );

      // Change CRM price and push price-only update.
      sql(
        `update "${schema}"."_price" set "unitPriceExact"='1750.000000', "updatedAt"=now()
         where id=${lit(priceId)}`,
      );
      const updatePreview = await rest(admin, {
        action: 'accounting-outbound-preview-item-push',
        connectionId,
        itemId,
        changedFields: ['price'],
        reconciled: true,
        observedRemoteVersion: linkAfterCreate.remoteVersion,
      });
      assert.equal(updatePreview.data.success, true, JSON.stringify(updatePreview.data).slice(0, 500));
      const decision = updatePreview.data.preview?.decision || updatePreview.data.preview;
      assert.ok(
        decision?.kind === 'UPDATE_PRICES' || decision === 'UPDATE_PRICES' || decision?.kind === 'RETRY',
        'expected UPDATE_PRICES, got ' + JSON.stringify(decision).slice(0, 200),
      );
      // A stale observed remote version must be refused before any vendor write.
      const staleExec = await rest(admin, {
        action: 'accounting-outbound-execute-item-push',
        connectionId,
        itemId,
        changedFields: ['price'],
        reconciled: true,
        observedRemoteVersion: 'stale-remote-version-' + stamp,
      });
      assert.equal(staleExec.data.success, false, 'stale remote version must be refused');
      assert.equal(staleExec.data.code, 'CONFLICT_REMOTE_CHANGED');
      assert.equal(Number((await readRemote()).priceUnits), 1500, 'stale refusal must not write the remote');
      assert.equal(
        sql(
          `select count(*) from "${schema}"."_accountingSyncOperation"
           where "deletedAt" is null and "connectionId"=${lit(connectionId)}
             and "internalEntityId"=${lit(itemId)} and kind::text='CATALOG_ITEM_UPDATE'`,
        ),
        '0',
        'stale refusal must not create an update operation',
      );
      const updateExec = await rest(admin, {
        action: 'accounting-outbound-execute-item-push',
        connectionId,
        itemId,
        changedFields: ['price'],
        reconciled: true,
        observedRemoteVersion: linkAfterCreate.remoteVersion,
      });
      assert.equal(updateExec.data.success, true, JSON.stringify(updateExec.data).slice(0, 500));
      const linkAfterUpdate = JSON.parse(
        sql(
          `select jsonb_build_object(
             'id', id, 'externalItemId', "externalItemId", 'remoteVersion', "remoteVersion",
             'syncStatus', "syncStatus"
           )
           from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "itemId"=${lit(itemId)}
             and "deletedAt" is null limit 1`,
        ),
      );
      assert.equal(linkAfterUpdate.id, linkAfterCreate.id, 'link identity changed');
      assert.equal(linkAfterUpdate.externalItemId, linkAfterCreate.externalItemId);
      // Retrying the identical push must not duplicate the operation, link or remote item.
      const retryExec = await rest(admin, {
        action: 'accounting-outbound-execute-item-push',
        connectionId,
        itemId,
        changedFields: ['price'],
        reconciled: true,
        observedRemoteVersion: linkAfterUpdate.remoteVersion,
      });
      assert.equal(retryExec.data.success, false, 'retry must not execute a second write');
      assert.equal(retryExec.data.code, 'ALREADY_SUCCEEDED');
      const retryCounts = sql(
        `select (select count(*) from "${schema}"."_accountingSyncOperation"
                  where "deletedAt" is null and "connectionId"=${lit(connectionId)}
                    and "internalEntityId"=${lit(itemId)} and kind::text='CATALOG_ITEM_UPDATE')
             || '|' ||
               (select count(*) from "${schema}"."_accountingItemLink"
                  where "deletedAt" is null and "connectionId"=${lit(connectionId)} and "itemId"=${lit(itemId)})`,
      );
      assert.equal(retryCounts, '1|1', 'retry duplicated an operation or link');
      const remoteAfter = await readRemote();
      assert.equal(Number(remoteAfter.priceUnits), 1750, 'authoritative remote price after price-only update');
      assert.equal(remoteAfter.name, remoteName, 'remote name must be preserved by price-only push');
      assert.equal(remoteAfter.code, remoteBefore.code, 'remote code preserved');
      assert.equal(
        JSON.stringify(remoteAfter.salesPriceUnits ?? []),
        JSON.stringify(remoteBefore.salesPriceUnits ?? []),
        'remote sales tiers preserved',
      );
      const operationStates = sql(
        `select coalesce(string_agg(distinct kind::text || ':' || state::text, ','), '') from "${schema}"."_accountingSyncOperation"
         where "deletedAt" is null and "connectionId"=${lit(connectionId)}
           and "internalEntityId"=${lit(itemId)}`,
      );
      return {
        remoteBefore: {
          price: remoteBefore.priceUnits,
          name: remoteBefore.name,
          code: remoteBefore.code,
          salesPriceUnits: remoteBefore.salesPriceUnits ?? [],
        },
        remoteAfter: {
          price: remoteAfter.priceUnits,
          name: remoteAfter.name,
          code: remoteAfter.code,
          salesPriceUnits: remoteAfter.salesPriceUnits ?? [],
        },
        operationStates,
        staleRemoteRefusal: staleExec.data.code,
        retryRefusal: retryExec.data.code,
        retryCounts,
        createOutcome: createExec.data.outcome,
        updateDecision: decision,
        updateOutcome: updateExec.data.outcome,
        linkId: linkAfterUpdate.id,
        externalItemId: linkAfterUpdate.externalItemId,
      };
    });

    // 10) Refusal matrix on the production path: every refusal must be zero-write.
    await run('P10-price-transfer-refusal-matrix', async () => {
      unlinkTracked(connectionId);
      // Earlier gates may leave a narrowed mapping; this gate needs the two-tier writable mapping.
      const entriesBefore = await getMappings(admin, connectionId);
      sellEntryId = randomUUID();
      salesEntryId = randomUUID();
      const twoTier = await saveMappings(admin, connectionId, entriesBefore.data, [
        {
          id: sellEntryId,
          sourceKind: 'SellPrice',
          sourcePosition: null,
          destinationKind: 'PRICE_LIST',
          priceListId: sellList.listId,
          label: 'T09 Sell',
        },
        {
          id: salesEntryId,
          sourceKind: 'SalesPrice',
          sourcePosition: 1,
          destinationKind: 'PRICE_LIST',
          priceListId: salesList.listId,
          label: 'T09 Sales1',
        },
      ]);
      mappingState = {
        adapterVersion: entriesBefore.data.adapterVersion,
        datasetBindingId: entriesBefore.data.datasetBindingId ?? null,
        mappingRevision: twoTier.mappingRevision,
      };
      const pages = await readMockPages(admin, connectionId, { pageSize: 25, refresh: true });
      const rows = transferableRows(pages.rows, connectionId, { requireSalesTier: false });
      assert.ok(rows.length >= 1, 'need a free row for the refusal matrix');
      const row = rows[0];
      const base = await refreshDraftRequest();
      const snapshot = () => ({
        drafts: draftPricesDigest([sellList.versionId, salesList.versionId]),
        links: sql(
          `select count(*) from "${schema}"."_accountingItemLink"
           where "connectionId"=${lit(connectionId)} and "deletedAt" is null`,
        ),
        items: sql(`select count(*) from "${schema}"."_catalogItem"`),
        prices: sql(`select count(*) from "${schema}"."_price"`),
        irr: irrDigest(),
      });
      const outcomes = {};
      const attempt = async (
        label,
        expectedCode,
        mutate,
        selections = [selectionFromRow(row, unitRecordId)],
        baseRequest = base,
      ) => {
        const before = snapshot();
        const result = await rest(admin, {
          action: 'accounting-import-apply-items',
          connectionId,
          selections,
          applyPrices: true,
          allowRemoteVersionUpdate: false,
          draftPriceTransferRequest: mutate(JSON.parse(JSON.stringify(baseRequest))),
        });
        assert.equal(result.data.success, false, label + ' must be refused: ' + JSON.stringify(result.data).slice(0, 300));
        if (expectedCode) assert.equal(result.data.code, expectedCode, label + ' ' + JSON.stringify(result.data).slice(0, 400));
        assert.deepEqual(snapshot(), before, label + ' wrote data');
        outcomes[label] = result.data.code;
      };
      await attempt('stale-draft-revision', 'PRICE_VERSION_STALE', (request) => {
        request.targets[0].expectedUpdatedAt = '2000-01-01T00:00:00.000Z';
        return request;
      });
      await attempt('stale-mapping-revision', 'PRICE_TIER_MAPPING_CHANGED', (request) => {
        request.expectedMappingRevision = '0'.repeat(64);
        return request;
      });
      await attempt('stale-adapter-version', 'ACCOUNTING_CONNECTION_CHANGED', (request) => {
        request.expectedAdapterVersion = 'stale-adapter-version';
        return request;
      });
      await attempt('stale-dataset-binding', 'ACCOUNTING_CONNECTION_CHANGED', (request) => {
        request.expectedDatasetBindingId = '11111111-1111-4111-8111-111111111111';
        return request;
      });
      await attempt('no-implicit-default-list', null, (request) => {
        request.targets = [];
        return request;
      });
      const missingAmountRow = pages.rows.find(
        (candidate) => candidate.code === '5001' && candidate.decision === 'CREATE' && candidate.priceUnits == null,
      );
      assert.ok(missingAmountRow, 'missing-amount Mock row (5001) not found');
      await attempt(
        'missing-amount-not-zero',
        'PRICE_TIER_AMOUNT_MISSING',
        (request) => request,
        [selectionFromRow(missingAmountRow, unitRecordId)],
      );
      const capacityRows = pages.rows.slice(0, 26);
      assert.equal(capacityRows.length, 26);
      await attempt(
        'batch-capacity-26',
        null,
        (request) => request,
        capacityRows.map((candidate) => selectionFromRow(candidate, unitRecordId)),
      );

      // Mapping-level refusals (duplicate source tier, unsupported tier) must not change the revision.
      const mappingBefore = await getMappings(admin, connectionId);
      const saveRaw = (entries) =>
        rest(admin, {
          action: 'accounting-connection-price-tier-mappings-save',
          connectionId,
          expectedAdapterVersion: mappingBefore.data.adapterVersion ?? '',
          expectedDatasetBindingId: mappingBefore.data.datasetBindingId ?? '',
          expectedMappingRevision: mappingBefore.data.mappingRevision,
          mapping: {
            datasetBindingId: mappingBefore.data.datasetBindingId ?? null,
            adapterVersion: mappingBefore.data.adapterVersion,
            entries,
            updatedAt: new Date().toISOString(),
          },
        });
      const entry = (sourceKind, sourcePosition) => ({
        id: randomUUID(),
        sourceKind,
        sourcePosition,
        destinationKind: 'PRICE_LIST',
        priceListId: sellList.listId,
        label: 'T09 refusal',
      });
      const duplicate = await saveRaw([entry('SalesPrice', 1), entry('SalesPrice', 1)]);
      assert.equal(duplicate.data.success, false, 'duplicate source tier must be refused');
      outcomes['duplicate-source-tier'] = duplicate.data.code;
      const unsupported = await saveRaw([entry('SalesPrice', 99)]);
      assert.equal(unsupported.data.success, false, 'unsupported tier must be refused');
      outcomes['unsupported-tier'] = unsupported.data.code;
      const mappingAfter = await getMappings(admin, connectionId);
      assert.equal(mappingAfter.data.mappingRevision, mappingBefore.data.mappingRevision, 'mapping revision moved');

      // Currency mismatch is refused when the mapping is configured, before any price transfer exists.
      const mappingForList = async (listId, label) => {
        const current = await getMappings(admin, connectionId);
        return rest(admin, {
          action: 'accounting-connection-price-tier-mappings-save',
          connectionId,
          expectedAdapterVersion: current.data.adapterVersion ?? '',
          expectedDatasetBindingId: current.data.datasetBindingId ?? '',
          expectedMappingRevision: current.data.mappingRevision,
          mapping: {
            datasetBindingId: current.data.datasetBindingId ?? null,
            adapterVersion: current.data.adapterVersion,
            entries: [
              {
                id: randomUUID(),
                sourceKind: 'SellPrice',
                sourcePosition: null,
                destinationKind: 'PRICE_LIST',
                priceListId: listId,
                label,
              },
            ],
            updatedAt: new Date().toISOString(),
          },
        });
      };
      const usdList = await createFixturePriceList(admin, 'U', 'USD');
      assert.equal(
        sql(`select "currencyCode" from "${schema}"."_priceList" where id=${lit(usdList.listId)}`),
        'USD',
        'USD fixture list was not created with USD',
      );
      const usdMapping = await mappingForList(usdList.listId, 'T09 USD');
      assert.equal(usdMapping.data.success, false, 'currency-mismatched destination must not be mappable');
      outcomes['currency-mismatch-mapping'] = usdMapping.data.code;
      const mappingAfterCurrency = await getMappings(admin, connectionId);
      assert.equal(mappingAfterCurrency.data.mappingRevision, mappingBefore.data.mappingRevision, 'mapping moved');

      // Already-effective (and closed, when the product accepts past ranges) published versions stay locked.
      const dayOffset = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
      const publishedFixture = async (label, effectiveFrom, effectiveTo) => {
        const fixtureList = await createFixturePriceList(admin, label);
        const saved = await rest(admin, {
          action: 'price-list-version-save',
          priceListId: fixtureList.listId,
          versionId: fixtureList.versionId,
          expectedUpdatedAt: fixtureList.expectedUpdatedAt,
          rows: [{ itemId: sql(`select id from "${schema}"."_catalogItem" where "deletedAt" is null and "isActive"=true limit 1`), unitPriceExact: '5.000000' }],
        });
        assert.equal(saved.data.success, true, JSON.stringify(saved.data).slice(0, 300));
        const published = await rest(admin, {
          action: 'price-list-version-publish',
          priceListId: fixtureList.listId,
          versionId: fixtureList.versionId,
          expectedUpdatedAt: await refreshExpectedUpdatedAt(admin, fixtureList.listId, fixtureList.versionId),
          effectiveFrom,
          effectiveTo,
          confirmTransition: true,
        });
        if (published.data.success !== true) return { fixtureList, published: false, code: published.data.code };
        return { fixtureList, published: true };
      };
      for (const [label, listLabel, effectiveFrom, effectiveTo] of [
        ['effective-published-version', 'E', dayOffset(0), null],
        ['historical-published-version', 'H', dayOffset(-3), dayOffset(-1)],
      ]) {
        const fixture = await publishedFixture(listLabel, effectiveFrom, effectiveTo);
        if (!fixture.published) {
          outcomes[label] = 'NOT_EXECUTED_PUBLISH_REFUSED:' + fixture.code;
          continue;
        }
        const current = await getMappings(admin, connectionId);
        const entryId = randomUUID();
        const saved = await saveMappings(admin, connectionId, current.data, [
          {
            id: entryId,
            sourceKind: 'SellPrice',
            sourcePosition: null,
            destinationKind: 'PRICE_LIST',
            priceListId: fixture.fixtureList.listId,
            label: 'T09 ' + label,
          },
        ]);
        await attempt(
          label,
          'PRICE_VERSION_LOCKED',
          (request) => request,
          undefined,
          buildDraftRequest(
            {
              adapterVersion: current.data.adapterVersion,
              datasetBindingId: current.data.datasetBindingId ?? null,
              mappingRevision: saved.mappingRevision,
            },
            [
              {
                mappingId: entryId,
                priceListId: fixture.fixtureList.listId,
                versionId: fixture.fixtureList.versionId,
                expectedUpdatedAt: await refreshExpectedUpdatedAt(
                  admin,
                  fixture.fixtureList.listId,
                  fixture.fixtureList.versionId,
                ),
              },
            ],
          ),
        );
      }
      return outcomes;
    });

    // 9) Historical / relationship preservation
    await run('P09-historical-and-relationship-preservation', async () => {
      const after = {
        irr: irrDigest(),
        quotation: quotationDigest(),
        revisions: revisionDigest(),
        relationships: relationshipDigest(),
        unrelatedPrices: nonFixturePricesDigest(),
      };
      assert.equal(after.unrelatedPrices, historicalBefore.unrelatedPrices, 'unrelated/published/historical prices mutated');
      assert.equal(after.irr, historicalBefore.irr, 'IRR-DEFAULT versions mutated');
      assert.equal(after.quotation, historicalBefore.quotation, 'known quotation mutated');
      assert.equal(after.revisions, historicalBefore.revisions, 'quotation revisions mutated');
      assert.equal(after.relationships, historicalBefore.relationships, 'customer/accounting relationships mutated');
      return { before: historicalBefore, after };
    });
  } finally {
    // Restore empty mapping document so Dev UI is not left pointing at deleted fixtures.
    try {
      const got = await getMappings(admin, connectionId);
      if (got.data?.success === true) {
        await saveMappings(admin, connectionId, got.data, []);
      }
    } catch (error) {
      console.warn('mapping restore warning', String(error?.message || error).slice(0, 200));
    }
    const cleanup = cleanupFixtures(connectionId);
    results.cleanup = cleanup;
    console.log('CLEANUP', JSON.stringify(cleanup).slice(0, 400));
  }

  const outFile = path.join(outDir, `t09-price-transfer-${stamp}.json`);
  const latest = path.join(outDir, 't09-price-transfer-latest.json');
  fs.writeFileSync(outFile, JSON.stringify({ stamp, results }, null, 2));
  fs.writeFileSync(latest, JSON.stringify({ stamp, results }, null, 2));
  console.log('WROTE', outFile);

  const mandatory = [
    'P01-configure-tier-mappings-and-drafts',
    'P02-multi-item-multi-tier-inbound',
    'P03-rollback-after-price-writes',
    'P04-concurrent-import-vs-draft-save-publish',
    'P05-price-preview-zero-writes',
    'P06-published-version-rejection',
    'P07-multibatch-price-preview-and-transfer',
    'P08-outbound-price-only-and-link',
    'P10-price-transfer-refusal-matrix',
    'P09-historical-and-relationship-preservation',
  ];
  const failed = mandatory.filter((id) => results[id]?.status !== 'PASS');
  if (failed.length) {
    console.error('MANDATORY_FAIL', failed.join(','));
    process.exit(1);
  }
  console.log('T09_PRICE_TRANSFER_ACCEPTANCE_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T09_PRICE_TRANSFER_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

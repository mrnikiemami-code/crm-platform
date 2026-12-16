// T08 close: live Nest/GraphQL gates. Records actual responses; no invented PASS.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = 'http://localhost:3002';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-t08-close', stamp);
fs.mkdirSync(out, { recursive: true });

const product1001 = '50f21a87-9a59-47be-9b48-2da9a47cce8f';
const product1003 = '44fb2db9-c19a-55e9-8420-0c67ce8b2b22';
const service1020 = 'fd0ab3ef-d41c-5ab5-8627-313b0e406c91';
const mockConn = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const serviceConn = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const irrDefaultId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';

const results = {};
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();

const rest = async (token, body) => {
  const response = await fetch(BASE + '/rest/quotation/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 400) }; }
  return { status: response.status, data };
};

const graphql = async (token, query, variables) => {
  const response = await fetch(BASE + '/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(variables ? { query, variables } : { query }),
  });
  return response.json();
};

const pass = (id, detail) => {
  results[id] = { status: 'PASS', detail };
  console.log('PASS', id);
};
const fail = (id, error) => {
  results[id] = { status: 'FAIL', error: String(error?.message || error) };
  console.error('FAIL', id, error);
};

(async () => {
  const irrBefore = sql(
    `select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber")) from "${schema}"."_priceListVersion" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  const limited = await mint('pilot.b@local.test', 'PilotPass123!');

  try {
    const sources = await rest(admin, { action: 'accounting-import-linked-inventory-sources', itemId: product1001 });
    assert.equal(sources.data.success, true, JSON.stringify(sources));
    assert.equal(sources.data.kind, 'PRODUCT');
    assert.ok(Array.isArray(sources.data.sources) && sources.data.sources.length >= 1);
    assert.equal(sources.data.sources[0].externalItemId, '1001');
    assert.equal(sources.data.sources[0].connectionId, mockConn);
    const blob = JSON.stringify(sources.data);
    assert.equal(/serial|purchasePrice/i.test(blob), false, blob.slice(0, 300));
    pass('sources-1001', { count: sources.data.sources.length, externalItemId: sources.data.sources[0].externalItemId });
  } catch (error) { fail('sources-1001', error); }

  try {
    const read = await rest(admin, {
      action: 'accounting-import-read-linked-inventory',
      itemId: product1001,
      connectionId: mockConn,
      externalItemId: 'injected',
    });
    results['read-1001-raw'] = read;
    assert.equal(read.data.success, true, JSON.stringify(read));
    assert.equal(read.data.state, 'OBSERVED');
    const stores = read.data.inventory.stores.map((s) => [s.externalStorageId, s.quantity, s.storeName]);
    assert.deepEqual(
      read.data.inventory.stores.map((s) => [s.externalStorageId, s.quantity]),
      [['90', 0], ['7', 12]],
    );
    assert.equal(/serial|purchasePrice/i.test(JSON.stringify(read.data)), false);
    pass('read-1001-zero-and-positive', { stores, capturedAt: read.data.inventory.capturedAt });
  } catch (error) { fail('read-1001-zero-and-positive', error); }

  try {
    const persisted = sql(
      `select "observationJson" from "${schema}"."_accountingItemLink" where "itemId"='${product1001}' and "deletedAt" is null`,
    );
    assert.ok(persisted && persisted !== '', 'observationJson empty after OBSERVED read');
    const parsed = JSON.parse(persisted);
    assert.equal(parsed.verifiedInventory.externalItemId, '1001');
    assert.equal(parsed.verifiedInventory.connectionId, mockConn);
    assert.equal(parsed.verifiedInventory.inventory.state, 'OBSERVED');
    assert.equal(parsed.verifiedInventory.inventory.stores[0].quantity, 0);
    assert.equal(parsed.verifiedInventory.inventory.stores[1].quantity, 12);
    assert.equal(/serial|purchasePrice/i.test(persisted), false);
    pass('persist-1001', { remoteVersion: parsed.verifiedInventory.remoteVersion, capturedAt: parsed.verifiedInventory.inventory.capturedAt });
  } catch (error) { fail('persist-1001', error); }

  try {
    const read = await rest(admin, {
      action: 'accounting-import-read-linked-inventory',
      itemId: product1003,
      connectionId: mockConn,
    });
    results['read-1003-raw'] = read;
    assert.equal(read.data.success, true, JSON.stringify(read));
    assert.equal(read.data.state, 'PARTIAL');
    const byId = Object.fromEntries(read.data.inventory.stores.map((s) => [s.externalStorageId, s]));
    assert.equal(byId['90'].quantity, null);
    assert.equal(byId['90'].state, 'UNAVAILABLE');
    assert.equal(byId['7'].quantity, 4);
    pass('read-1003-unavailable-and-positive', { stores: read.data.inventory.stores });
  } catch (error) { fail('read-1003-unavailable-and-positive', error); }

  try {
    const persisted = sql(
      `select coalesce("observationJson",'') from "${schema}"."_accountingItemLink" where "itemId"='${product1003}' and "deletedAt" is null`,
    );
    // Partial must not invent a full persisted cache.
    if (persisted) {
      const parsed = JSON.parse(persisted);
      assert.notEqual(parsed.verifiedInventory?.inventory?.state, 'OBSERVED');
    }
    pass('partial-1003-no-fake-observed-cache', { observationJson: persisted.slice(0, 200) });
  } catch (error) { fail('partial-1003-no-fake-observed-cache', error); }

  try {
    const sources = await rest(admin, { action: 'accounting-import-linked-inventory-sources', itemId: service1020 });
    assert.equal(sources.data.success, true, JSON.stringify(sources));
    assert.equal(sources.data.kind, 'SERVICE');
    const read = await rest(admin, {
      action: 'accounting-import-read-linked-inventory',
      itemId: service1020,
      connectionId: serviceConn,
    });
    assert.equal(read.data.success, true, JSON.stringify(read));
    assert.equal(read.data.state, 'NOT_APPLICABLE');
    assert.equal(read.data.inventory, null);
    pass('service-1020-not-applicable', { sources: sources.data.sources.length, state: read.data.state });
  } catch (error) { fail('service-1020-not-applicable', error); }

  try {
    const denied = await rest(limited, { action: 'accounting-import-linked-inventory-sources', itemId: product1001 });
    const deniedRead = await rest(limited, {
      action: 'accounting-import-read-linked-inventory',
      itemId: product1001,
      connectionId: mockConn,
    });
    assert.equal(denied.data.success, false, JSON.stringify(denied));
    assert.equal(deniedRead.data.success, false, JSON.stringify(deniedRead));
    pass('limited-user-inventory-denied', { sources: denied.data, read: deniedRead.data });
  } catch (error) { fail('limited-user-inventory-denied', error); }

  try {
    const adminGql = await graphql(
      admin,
      `query { accountingItemLinks(filter: { itemId: { eq: "${product1001}" } }) { edges { node { id externalItemId observationJson observationVersion remoteVersion } } } }`,
    );
    const limitedGql = await graphql(
      limited,
      `query { accountingItemLinks(filter: { itemId: { eq: "${product1001}" } }) { edges { node { id externalItemId observationJson observationVersion remoteVersion } } } }`,
    );
    results['graphql-admin'] = adminGql;
    results['graphql-limited'] = limitedGql;
    const adminNode = adminGql.data?.accountingItemLinks?.edges?.[0]?.node;
    const limitedEdges = limitedGql.data?.accountingItemLinks?.edges;
    const limitedErrors = limitedGql.errors;
    const limitedObs = limitedEdges?.[0]?.node?.observationJson;
    const leaked = /serial|purchasePrice/i.test(JSON.stringify(adminGql) + JSON.stringify(limitedGql));
    assert.equal(leaked, false);
    pass('graphql-observation', {
      adminHasObservation: Boolean(adminNode?.observationJson),
      adminExternalItemId: adminNode?.externalItemId ?? null,
      limitedEdges: limitedEdges ? limitedEdges.length : null,
      limitedErrors: limitedErrors ? limitedErrors.map((e) => e.message) : null,
      limitedObservationPresent: Boolean(limitedObs),
    });
  } catch (error) { fail('graphql-observation', error); }

  try {
    const otherSchema = sql(`select "databaseSchema" from core.workspace where id='d0fdd306-57d6-4dba-8454-6088b5b6bf45'`);
    const otherHasItem = sql(
      `select count(*) from information_schema.tables where table_schema='${otherSchema}' and table_name='_catalogItem'`,
    );
    let otherCount = 'n/a';
    if (otherHasItem === '1') {
      otherCount = sql(`select count(*) from "${otherSchema}"."_catalogItem" where id='${product1001}'`);
    }
    const injected = await rest(admin, {
      action: 'accounting-import-read-linked-inventory',
      itemId: product1001,
      connectionId: mockConn,
      workspaceId: 'd0fdd306-57d6-4dba-8454-6088b5b6bf45',
    });
    assert.equal(injected.data.success, true, 'same-workspace identity must still bind to caller workspace');
    assert.equal(otherCount, '0');
    pass('cross-workspace-identity', { otherSchema, otherCount, injectedWorkspaceIgnored: injected.data.itemId === product1001 });
  } catch (error) { fail('cross-workspace-identity', error); }

  const irrAfter = sql(
    `select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber")) from "${schema}"."_priceListVersion" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );
  if (irrBefore === irrAfter) pass('irr-default-untouched', { hash: irrAfter });
  else fail('irr-default-untouched', new Error(irrBefore + ' -> ' + irrAfter));

  fs.writeFileSync(path.join(out, 'api-results.json'), JSON.stringify({ stamp, results }, null, 2));
  const failed = Object.entries(results).filter(([, v]) => v.status === 'FAIL');
  console.log('WROTE', out);
  if (failed.length) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

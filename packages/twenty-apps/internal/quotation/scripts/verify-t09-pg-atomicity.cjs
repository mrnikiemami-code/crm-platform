// Real PostgreSQL proof on the production workspace schema for T09 P05:
// advisory-lock ordering, forced mid-batch failure rollback, and concurrent
// writers on the same external identity. Isolated fixture IDs only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');

const root = path.resolve(__dirname, '../../../../..');
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t09');
fs.mkdirSync(outDir, { recursive: true });

const password = process.env.CRM129_DB_PASSWORD || process.env.PGPASSWORD || '563162150m8084M';
const schema = process.env.CRM129_WORKSPACE_SCHEMA || 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const workspaceId = process.env.CRM129_WORKSPACE_ID || 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const stamp = Date.now();
const fixture = {
  // Existing Mock connection FK target; never create or mutate the connection row.
  connectionId: process.env.CRM129_MOCK_CONNECTION_ID || '6c7130a7-764e-49d8-9304-9774530bff99',
  externalItemId: `t09-ext-${stamp}`,
  sku: `T09-SKU-${stamp}`,
  itemId: randomUUID(),
  linkId: randomUUID(),
  priceId: randomUUID(),
  listId: randomUUID(),
  versionId: randomUUID(),
};

const results = { stamp, schema, workspaceId, fixture, gates: {} };
const pass = (id, detail) => {
  results.gates[id] = { status: 'PASS', detail };
  console.log('PASS', id, typeof detail === 'string' ? detail : JSON.stringify(detail));
};
const fail = (id, detail) => {
  results.gates[id] = { status: 'FAIL', detail };
  console.error('FAIL', id, detail);
  throw new Error(id + ': ' + JSON.stringify(detail));
};

const lockKey = (kind, identity) =>
  JSON.stringify(['accounting-item-' + kind, workspaceId, identity]);

const q = async (client, sql, params = []) => client.query(sql, params);

const cleanup = async (client) => {
  await q(client, `delete from "${schema}"."_price" where id = $1`, [fixture.priceId]);
  await q(client, `delete from "${schema}"."_accountingItemLink" where id = $1`, [fixture.linkId]);
  await q(client, `delete from "${schema}"."_catalogItem" where id = $1`, [fixture.itemId]);
  await q(client, `delete from "${schema}"."_priceListVersion" where id = $1`, [fixture.versionId]);
  await q(client, `delete from "${schema}"."_priceList" where id = $1`, [fixture.listId]);
};

const actor = { source: 'MANUAL', name: 'T09 Fixture' };

const insertItem = (client) => q(client, `insert into "${schema}"."_catalogItem"
  (id, name, kind, sku, unit, "isActive", position, "basePriceCurrencyCode",
   "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
  values ($1::uuid, $2, 'PRODUCT', $3, 'عدد', true, $4::float8, 'IRR',
    'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
[fixture.itemId, 'T09 item ' + stamp, fixture.sku, stamp]);

const insertList = (client) => q(client, `insert into "${schema}"."_priceList"
  (id, name, code, "currencyCode", "isActive", "isDefault", position,
   "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
  values ($1::uuid, $2, $3, 'IRR', true, false, $4::float8,
    'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
[fixture.listId, 'T09 List ' + stamp, 'T09-' + stamp, stamp]);

const insertVersion = (client) => q(client, `insert into "${schema}"."_priceListVersion"
  (id, name, "versionNumber", state, "priceListId", position,
   "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
  values ($1::uuid, 'Draft', 1, 'DRAFT', $2::uuid, $3::float8,
    'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
[fixture.versionId, fixture.listId, stamp]);

const insertPrice = (client, amount) => q(client, `insert into "${schema}"."_price"
  (id, name, "itemId", "priceListId", "priceListVersionId", "unitPriceExact", "validFrom", "validTo", position,
   "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
  values ($1::uuid, '', $2::uuid, $3::uuid, $4::uuid, $5, null, null, $6::float8,
    'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
[fixture.priceId, fixture.itemId, fixture.listId, fixture.versionId, amount, stamp]);

const insertLink = (client) => q(client, `insert into "${schema}"."_accountingItemLink"
  (id, name, "connectionId", "externalItemId", "itemId", "syncStatus", position,
   "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
  values ($1::uuid, $2, $3::uuid, $4, $5::uuid, 'LINKED', $6::float8,
    'MANUAL', 'T09 Fixture', 'MANUAL', 'T09 Fixture', now(), now())`,
[fixture.linkId, 'T09 link', fixture.connectionId, fixture.externalItemId, fixture.itemId, stamp]);

(async () => {
  const connectionString = `postgres://postgres:${encodeURIComponent(password)}@127.0.0.1:5432/default`;
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await cleanup(client);

    // G32/G33 — forced failure after item+price+link write rolls back the whole batch.
    await q(client, 'BEGIN');
    await q(client, 'SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${workspaceId}`]);
    for (const key of [
      lockKey('source', fixture.connectionId + ':' + fixture.externalItemId),
      lockKey('sku', fixture.sku),
      lockKey('target', fixture.itemId),
    ].sort()) {
      await q(client, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
    }
    await insertItem(client);
    await insertList(client);
    await insertVersion(client);
    await insertPrice(client, '123.000000');
    await insertLink(client);
    try {
      await q(client, 'SELECT 1 / 0');
    } catch {
      await q(client, 'ROLLBACK');
    }
    const after = await q(client, `select
      (select count(*)::int from "${schema}"."_catalogItem" where id = $1) as items,
      (select count(*)::int from "${schema}"."_price" where id = $2) as prices,
      (select count(*)::int from "${schema}"."_accountingItemLink" where id = $3) as links,
      (select count(*)::int from "${schema}"."_priceListVersion" where id = $4) as versions,
      (select count(*)::int from "${schema}"."_priceList" where id = $5) as lists`,
    [fixture.itemId, fixture.priceId, fixture.linkId, fixture.versionId, fixture.listId]);
    if (after.rows[0].items !== 0 || after.rows[0].prices !== 0 || after.rows[0].links !== 0 ||
        after.rows[0].versions !== 0 || after.rows[0].lists !== 0) {
      fail('G32-G33-rollback', after.rows[0]);
    }
    pass('G32-G33-rollback', 'forced failure after item/price/link inserts left zero rows');

    // G34 — concurrent writers serialize on the same external identity.
    const first = new Client({ connectionString });
    const second = new Client({ connectionString });
    await first.connect();
    await second.connect();
    try {
      await q(first, 'BEGIN');
      await q(first, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey('source', fixture.connectionId + ':' + fixture.externalItemId)]);
      let secondResolved = false;
      const secondLock = q(second, 'BEGIN').then(() =>
        q(second, 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockKey('source', fixture.connectionId + ':' + fixture.externalItemId)])
          .then(() => { secondResolved = true; }),
      );
      await new Promise((resolve) => setTimeout(resolve, 700));
      if (secondResolved) fail('G34-concurrency', 'second writer acquired lock while first held it');
      await q(first, 'COMMIT');
      await secondLock;
      await q(second, 'COMMIT');
      pass('G34-concurrency', 'second writer blocked until first released source identity lock');
    } finally {
      await first.end().catch(() => undefined);
      await second.end().catch(() => undefined);
    }

    // Commit path: versioned price row with empty legacy validity.
    await q(client, 'BEGIN');
    await q(client, 'SELECT pg_advisory_xact_lock(hashtext($1))', [`quotation-price-list-catalog:${workspaceId}`]);
    await insertItem(client);
    await insertList(client);
    await insertVersion(client);
    await insertPrice(client, '450000.000000');
    await q(client, 'COMMIT');
    const committed = await q(client, `select "unitPriceExact", "priceListVersionId", "validFrom", "validTo"
      from "${schema}"."_price" where id = $1`, [fixture.priceId]);
    assert.equal(committed.rows[0].unitPriceExact, '450000.000000');
    assert.equal(committed.rows[0].priceListVersionId, fixture.versionId);
    assert.equal(committed.rows[0].validFrom, null);
    assert.equal(committed.rows[0].validTo, null);
    pass('G07-G18-versioned-price-row', committed.rows[0]);

    await cleanup(client);
    pass('cleanup', 'fixture rows removed');
  } finally {
    await client.end().catch(() => undefined);
  }

  const out = path.join(outDir, 'pg-atomicity-results.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 2));
  console.log('WROTE', out);
  console.log('HEAD', execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim());
})().catch((error) => {
  console.error('T09_PG_FAIL', String(error));
  process.exit(1);
});

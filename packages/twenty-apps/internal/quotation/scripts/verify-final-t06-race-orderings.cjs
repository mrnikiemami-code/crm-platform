#!/usr/bin/env node
// Final internal closeout, T06 item 6: the T06-12 subcases T18-08 did not observe. T18-08 raced
// issue against a base-price change and a soft delete and only ever saw the catalog change win.
// Here the order is forced: a separate session holds the exclusive currency-catalog lock, the two
// writers queue behind it in a chosen order (seen in pg_locks), and PostgreSQL grants them in
// queue order once it is released. Cases: issue first vs base-price change, issue first vs soft
// delete, restore first vs issue, issue first vs restore.
// Fixture-only: tagged person, items and quotations through the authorized APIs; all removed.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const UNIT_RECORD_ID = '0dbc85f2-50ee-438b-864b-8c48895fa8a6';
const SEQUENCE_SCOPE = 'QUOTATION:1405';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t19/final-closeout');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T06RO${STAMP.slice(-6)}`;
const seed6 = String(Number(STAMP) % 1000000).padStart(6, '0');

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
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
const graphCode = (body) => body.errors?.length ? String(body.errors[0].message ?? 'ERROR').slice(0, 160) : 'OK';

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before), quotationLines: digest('_quotationLine', before), revisions: digest('_quotationRevision', before),
    catalogItems: digest('_catalogItem', before), persons: digest('person', before), prices: digest('_price', before), priceLists: digest('_priceList', before),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    variables: sql(`SELECT md5(coalesce(string_agg(v.key || ':' || coalesce(v.value, '') || ':' || v."updatedAt"::text, ',' ORDER BY v.id), ''))
      FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId" WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)}`),
  };
};
const COUNTED = ['person', '_catalogItem', '_quotation', '_quotationLine', '_quotationRevision', '_price', 'timelineActivity'];
const rowCounts = () => Object.fromEntries(COUNTED.map((name) => [name, sql(`SELECT count(*) FROM ${table(name)}`)]));

// One base-priced line under IR_VAT_9 (6% tax + 3% duty), as in T18-08.
const amount = (value) => `${value}.000000`;
const basePayload = (name, personId, item, price) => {
  const tax = (price * 9n) / 100n;
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: { name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', paymentTerms: null, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', documentDiscountExact: '0.000000', expiresAt: null, paymentDueDate: null, deliveryTerms: null,
      documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null, issuerLegalName: `شرکت آزمایشی ${TAG}`, taxPolicy: 'IR_VAT_9',
      taxRateBasisPoints: '600', dutyRateBasisPoints: '300', grossExact: amount(price), lineDiscountExact: '0.000000', netExact: amount(price),
      taxExact: amount(tax), dutyExact: amount((price * 3n) / 100n), roundingExact: '0.000000', totalExact: amount(price + tax) },
    lines: [{ name: item.name, kind: 'PRODUCT', description: null, unit: 'عدد', unitRecordId: UNIT_RECORD_ID, quantityExact: '1.000000',
      unitPriceExact: amount(price), grossExact: amount(price), discountExact: '0.000000', discountKind: 'NONE', discountInputExact: '0.000000',
      documentDiscountExact: '0.000000', taxExact: amount(tax), totalExact: amount(price + tax), itemId: item.itemId, sortOrder: 0,
      taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300', priceSourceKind: 'BASE', selectedPriceListId: null,
      selectedPriceId: null, selectedPriceValidFrom: null }],
  };
};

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

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const workspaceId = sql(`SELECT id FROM core.workspace WHERE "databaseSchema" = ${lit(SCHEMA)}`);
  const lockKey = `quotation-currency-catalog:${workspaceId}`;
  const lockObject = sql(`SELECT (hashtext(${lit(lockKey)})::bigint & 4294967295)::text`);
  const admin = await mint('pilot.a@local.test', process.env.CRM129_PILOT_A_PASSWORD);
  const installed = sql(`SELECT version FROM core.application WHERE "universalIdentifier" = ${lit(QUOTATION_APP)} AND "workspaceId" = ${lit(workspaceId)}`);
  const before = ownerDigests(runStartedAt);
  const countsBefore = rowCounts();
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const fixtures = { quotations: [], items: [], persons: [], issued: 0 };
  results.meta = { stamp: STAMP, tag: TAG, installed, lock: 'quotation-currency-catalog (exclusive for catalog writes, shared for issue)' };
  assert.equal(sql(`SELECT count(*) FROM ${table('person')} WHERE "nationalCode" LIKE ${lit('6' + seed6 + '%')}`), '0', 'synthetic national codes already in use');

  const waiters = () => json(`SELECT coalesce(json_agg(json_build_object('pid', pid, 'mode', mode) ORDER BY pid), '[]') FROM pg_locks
    WHERE locktype = 'advisory' AND NOT granted AND objid::bigint = ${lockObject} AND objsubid = 1`);
  const waitForWaiters = async (count, label) => {
    for (let attempt = 0; attempt < 150; attempt += 1) {
      const current = waiters();
      if (current.length >= count) return current;
      await sleep(100);
    }
    throw new Error(`${label} never queued on the currency-catalog lock: ${JSON.stringify(waiters())}`);
  };
  // Runs first() and second() so that PostgreSQL grants the lock to first() before second().
  const ordered = async (first, second) => {
    const holder = spawn('docker', PSQL, { stdio: ['pipe', 'pipe', 'pipe'] });
    let held = '';
    holder.stdout.on('data', (chunk) => { held += chunk.toString(); });
    holder.stderr.on('data', (chunk) => { held += chunk.toString(); });
    holder.stdin.write(`BEGIN; SELECT pg_advisory_xact_lock(hashtext(${lit(lockKey)})); SELECT 'held';\n`);
    for (let attempt = 0; !held.includes('held'); attempt += 1) {
      assert.ok(attempt < 100, 'lock holder did not start: ' + held.slice(0, 200));
      await sleep(100);
    }
    let firstPromise = null;
    let secondPromise = null;
    try {
      firstPromise = first.run();
      const queuedFirst = await waitForWaiters(1, first.label);
      secondPromise = second.run();
      const queued = await waitForWaiters(2, second.label);
      const firstPid = queuedFirst[0].pid;
      return { queue: queued.map((entry) => ({ who: entry.pid === firstPid ? first.label : second.label, mode: entry.mode })), release: async () => {
        holder.stdin.end('COMMIT;\n');
        const [firstResult, secondResult] = await Promise.all([firstPromise, secondPromise]);
        return { firstResult, secondResult };
      } };
    } catch (error) {
      holder.stdin.end('ROLLBACK;\n');
      await Promise.allSettled([firstPromise, secondPromise].filter(Boolean));
      throw error;
    }
  };

  const person = await graphql(admin, 'mutation($data: PersonCreateInput!) { createPerson(data: $data) { id } }',
    { data: { name: { firstName: TAG, lastName: 'race' }, nationalCode: `6${seed6}001` } });
  const personId = person.data?.createPerson?.id;
  assert.ok(isUuid(personId), 'createPerson failed: ' + JSON.stringify(person).slice(0, 300));
  fixtures.persons.push(personId);
  const createItem = async (label, price) => {
    const body = await graphql(admin, 'mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id } }', { data: {
      name: `${TAG} ${label}`, sku: `${TAG}-${label}`, kind: 'PRODUCT', unit: 'عدد', unitRecordId: UNIT_RECORD_ID, isActive: true,
      basePriceExact: String(price), basePriceCurrencyCode: 'IRR' } });
    const id = body.data?.createCatalogItem?.id;
    assert.ok(isUuid(id), 'createCatalogItem failed: ' + JSON.stringify(body).slice(0, 300));
    fixtures.items.push(id);
    return { itemId: id, name: `${TAG} ${label}` };
  };
  const pendingDraft = async (label, item, price) => {
    const draft = await call(admin, basePayload(`${TAG} ${label}`, personId, item, price));
    if (draft.quotationId) fixtures.quotations.push(draft.quotationId);
    assert.equal(draft.success, true, 'draft save failed: ' + JSON.stringify(draft).slice(0, 400));
    const pending = await call(admin, { action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: draft.version });
    assert.equal(pending.success, true, JSON.stringify(pending).slice(0, 300));
    return { quotationId: draft.quotationId, version: pending.version };
  };
  const issue = (draft) => ({ label: 'issue', run: () => call(admin, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version: draft.version }) });
  const state = (quotationId, itemId) => json(`SELECT json_build_object(
    'status', (SELECT status FROM ${table('_quotation')} WHERE id = ${lit(quotationId)}),
    'seals', (SELECT count(*) FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotationId)}),
    'sealedAt', (SELECT min("createdAt")::text FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotationId)}),
    'sealedLinePrice', (SELECT "snapshotJson"::jsonb #>> '{lines,0,unitPriceMicros}' FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotationId)} LIMIT 1),
    'linePrice', (SELECT "unitPriceExact" FROM ${table('_quotationLine')} WHERE "quotationId" = ${lit(quotationId)} AND "deletedAt" IS NULL),
    'itemBase', (SELECT "basePriceExact" FROM ${table('_catalogItem')} WHERE id = ${lit(itemId)}),
    'itemUpdatedAt', (SELECT "updatedAt"::text FROM ${table('_catalogItem')} WHERE id = ${lit(itemId)}),
    'itemDeletedAt', (SELECT "deletedAt"::text FROM ${table('_catalogItem')} WHERE id = ${lit(itemId)}))`);
  const sealText = (quotationId) => sql(`SELECT coalesce("snapshotJson"::text, '') FROM ${table('_quotationRevision')} WHERE "quotationId" = ${lit(quotationId)} LIMIT 1`);

  try {
    await runCheck('T06RO-1-issue-first-then-base-price-change', async () => {
      const item = await createItem('PF', 1000000);
      const draft = await pendingDraft('issue-first-price', item, 1000000n);
      const race = await ordered(issue(draft), { label: 'basePriceChange', run: () => graphql(admin,
        'mutation($id: UUID!, $data: CatalogItemUpdateInput!) { updateCatalogItem(id: $id, data: $data) { id } }',
        { id: item.itemId, data: { basePriceExact: '1200000', basePriceCurrencyCode: 'IRR' } }) });
      const { firstResult: issued, secondResult: changed } = await race.release();
      if (issued.success) fixtures.issued += 1;
      const after = state(draft.quotationId, item.itemId);
      assert.deepEqual(race.queue.map((entry) => entry.who), ['issue', 'basePriceChange']);
      assert.equal(codeOf(issued), 'OK', 'the issue that holds the lock first completes');
      assert.equal(graphCode(changed), 'OK', 'the queued price change commits afterwards');
      assert.deepEqual([after.status, after.seals, after.linePrice, after.itemBase], ['READY_TO_SEND', 1, '1000000.000000', '1200000.000000']);
      assert.ok(sealText(draft.quotationId).includes('"1000000000000"'), 'the seal carries the price valid when it was taken');
      assert.ok(!sealText(draft.quotationId).includes('"1200000000000"'));
      assert.ok(new Date(after.itemUpdatedAt) >= new Date(after.sealedAt), 'the change committed after the seal');
      return { queue: race.queue, issue: codeOf(issued), change: graphCode(changed), after };
    });

    await runCheck('T06RO-2-issue-first-then-soft-delete', async () => {
      const item = await createItem('DF', 500000);
      const draft = await pendingDraft('issue-first-delete', item, 500000n);
      const race = await ordered(issue(draft), { label: 'softDelete', run: () => graphql(admin, 'mutation($id: UUID!) { deleteCatalogItem(id: $id) { id } }', { id: item.itemId }) });
      const { firstResult: issued, secondResult: deleted } = await race.release();
      if (issued.success) fixtures.issued += 1;
      const after = state(draft.quotationId, item.itemId);
      assert.deepEqual(race.queue.map((entry) => entry.who), ['issue', 'softDelete']);
      assert.equal(codeOf(issued), 'OK');
      assert.equal(graphCode(deleted), 'OK');
      assert.deepEqual([after.status, after.seals, after.linePrice], ['READY_TO_SEND', 1, '500000.000000']);
      assert.ok(after.itemDeletedAt !== null && new Date(after.itemDeletedAt) >= new Date(after.sealedAt), 'the delete committed after the seal');
      return { queue: race.queue, issue: codeOf(issued), delete: graphCode(deleted), after };
    });

    const restoreItem = (item) => ({ label: 'restore', run: () => graphql(admin, 'mutation($id: UUID!) { restoreCatalogItem(id: $id) { id } }', { id: item.itemId }) });
    const softDelete = async (item) => {
      const body = await graphql(admin, 'mutation($id: UUID!) { deleteCatalogItem(id: $id) { id } }', { id: item.itemId });
      assert.equal(graphCode(body), 'OK');
    };

    await runCheck('T06RO-3-restore-first-then-issue', async () => {
      const item = await createItem('RF', 700000);
      const draft = await pendingDraft('restore-first', item, 700000n);
      await softDelete(item);
      const race = await ordered(restoreItem(item), issue(draft));
      const { firstResult: restored, secondResult: issued } = await race.release();
      if (issued.success) fixtures.issued += 1;
      const after = state(draft.quotationId, item.itemId);
      assert.deepEqual(race.queue.map((entry) => entry.who), ['restore', 'issue']);
      assert.equal(graphCode(restored), 'OK');
      assert.equal(codeOf(issued), 'OK', 'an item restored before the issue is valid again');
      assert.deepEqual([after.status, after.seals, after.linePrice, after.itemDeletedAt], ['READY_TO_SEND', 1, '700000.000000', null]);
      assert.ok(new Date(after.sealedAt) >= new Date(after.itemUpdatedAt), 'the seal came after the restore');
      return { queue: race.queue, restore: graphCode(restored), issue: codeOf(issued), after };
    });

    await runCheck('T06RO-4-issue-first-then-restore', async () => {
      const item = await createItem('IR', 800000);
      const draft = await pendingDraft('issue-before-restore', item, 800000n);
      await softDelete(item);
      const race = await ordered(issue(draft), restoreItem(item));
      const { firstResult: issued, secondResult: restored } = await race.release();
      if (issued.success) fixtures.issued += 1;
      const after = state(draft.quotationId, item.itemId);
      assert.deepEqual(race.queue.map((entry) => entry.who), ['issue', 'restore']);
      assert.equal(issued.success, false, 'an issue that sees the item removed is refused: ' + JSON.stringify(issued).slice(0, 200));
      assert.equal(graphCode(restored), 'OK');
      assert.deepEqual([after.status, after.seals, after.linePrice, after.itemDeletedAt], ['PENDING_INTERNAL_APPROVAL', 0, '800000.000000', null]);
      // Nothing was left half-done: once restored, the same pending document issues normally.
      const retried = await call(admin, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version: draft.version });
      if (retried.success) fixtures.issued += 1;
      assert.equal(codeOf(retried), 'OK', JSON.stringify(retried).slice(0, 200));
      const final = state(draft.quotationId, item.itemId);
      assert.deepEqual([final.status, final.seals, final.linePrice], ['READY_TO_SEND', 1, '800000.000000']);
      return { queue: race.queue, issue: codeOf(issued), issueMessage: issued.message ?? null, restore: graphCode(restored), after, retry: codeOf(retried) };
    });
  } finally {
    const cleanup = {};
    await sleep(2000);
    const quotationIds = fixtures.quotations.filter(isUuid).map(lit).join(',');
    const revisionIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const lineIds = quotationIds ? lines(sql(`SELECT id FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotationIds})`)) : [];
    const everyId = [...fixtures.quotations, ...fixtures.items, ...fixtures.persons, ...revisionIds, ...lineIds].filter(isUuid);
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
    if (fixtures.items.length) {
      const itemIds = fixtures.items.map(lit).join(',');
      cleanup.prices = lines(sql(`DELETE FROM ${table('_price')} WHERE "itemId" IN (${itemIds}) RETURNING id`)).length;
      cleanup.items = lines(sql(`DELETE FROM ${table('_catalogItem')} WHERE id IN (${itemIds}) AND "createdAt" >= ${lit(runStartedAt)}::timestamptz RETURNING id`)).length;
    }
    if (fixtures.persons.length) cleanup.persons = lines(sql(`DELETE FROM ${table('person')} WHERE id IN (${fixtures.persons.map(lit).join(',')}) RETURNING id`)).length;
    await sleep(2000);
    cleanup.orphanTimeline = lines(sql(`DELETE FROM ${table('timelineActivity')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz
      AND "linkedRecordId" IS NULL AND ${timelineTargets.map((column) => `"${column}" IS NULL`).join(' AND ')} RETURNING id`)).length;
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const after = ownerDigests(runStartedAt);
    const countsAfter = rowCounts();
    const preserved = JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(countsAfter) === JSON.stringify(countsBefore);
    results['T06RO-5-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { issuedDuringRun: fixtures.issued, sequenceRestored: after.sequence, cleanup } }
      : { status: 'FAIL', detail: { before, after, countsBefore, countsAfter, cleanup, issued: fixtures.issued } };
    console.log(results['T06RO-5-owner-preservation'].status, 'T06RO-5-owner-preservation');
    const statuses = Object.entries(results).filter(([key]) => key.startsWith('T06RO-')).map(([, value]) => value.status);
    results.summary = { pass: statuses.filter((status) => status === 'PASS').length, fail: statuses.filter((status) => status === 'FAIL').length };
    fs.writeFileSync(path.join(OUT_DIR, `t06-race-orderings-${STAMP}.json`), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
    console.log('SUMMARY', JSON.stringify(results.summary));
    process.exitCode = results.summary.fail === 0 ? 0 : 1;
  }
})().catch((error) => {
  console.error('FATAL', String(error?.stack || error).slice(0, 1200));
  process.exitCode = 1;
});

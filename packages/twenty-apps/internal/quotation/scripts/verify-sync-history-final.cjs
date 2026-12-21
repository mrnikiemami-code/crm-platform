#!/usr/bin/env node
// Accounting sync history final repair verification: search beyond 200 matches, 2,500-row
// filtering and stable paging, full-name customer search, Person/Company independence,
// record- and field-level restrictions, cross-workspace isolation, more than 200 connections,
// input validation, technical-detail authorization, the legacy object URL, read-only ledger and
// preserved history. Fixture-only: every row, connection and role below is tagged and removed.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = 'http://localhost:3001';
const API = 'http://localhost:3002';
const WORKSPACE_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const FOREIGN_SCHEMA = 'workspace_4xr266x1qazlphzirgopwd1ax';
const HISTORY_PAGE = `${BASE}/page/7072f588-bb79-43a3-a65b-e919e034201e`;
const LEGACY_URL = `${BASE}/objects/accountingSyncOperations`;
const ADMIN_AUTH = process.env.T18_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const LIMITED_EMAIL = 'pilot.b@local.test';
const LIMITED_ORIGINAL_ROLE = '4a27616e-688a-4984-8c65-ae55808d42e6';
// Test-user passwords come from the local environment only, never from the repository.
const PILOT_A_PASSWORD = process.env.CRM129_PILOT_A_PASSWORD;
const PILOT_B_PASSWORD = process.env.CRM129_PILOT_B_PASSWORD;
if (!PILOT_A_PASSWORD || !PILOT_B_PASSWORD) {
  console.error('Set CRM129_PILOT_A_PASSWORD and CRM129_PILOT_B_PASSWORD to run this check.');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-sync-history');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `SF${STAMP.slice(-6)}`;

const LEDGER_ROWS = 2500;
const SEARCH_ITEMS = 230;
const EXTRA_CONNECTIONS = 205;
const PERSON_FIRST = `زهره${TAG}`;
const PERSON_LAST = `کاظمی${TAG}`;
const COMPANY_NAME = `شرکت نمونه ${TAG}`;
const SEARCH_PHRASE = `${TAG} کالای جست‌وجو`;
const VISIBLE_ITEM = `${TAG}V کالای نمایان`;
const HIDDEN_ITEM = `${TAG}H کالای پنهان`;
const ROW_NAME_PREFIX = `FIXTURE ${TAG}`;
const UNAVAILABLE_CUSTOMER = 'مشتری (اطلاعات آن برای شما در دسترس نیست)';

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const table = (name, schema = SCHEMA) => `"${schema}"."${name}"`;
const fixtureId = (kind, n) => sql(`SELECT md5(${lit(`${TAG}:${kind}:${n}`)})::uuid`);
const uuidExpr = (kind, nExpr) => `md5(${lit(`${TAG}:${kind}:`)} || (${nExpr})::text)::uuid`;
const reference = (n) => `${TAG}-${String(n).padStart(4, '0')}`;
const plain = (text) => String(text ?? '').replace(/[\u200b-\u200f\u2066-\u2069]/g, '');

const call = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const history = async (token, filters = {}) => (await call(token, { action: 'accounting-sync-history-page', ...filters })).body;
const connectionOptions = async (token, search = '') => (await call(token, { action: 'accounting-sync-history-connections', search })).body;
const gql = async (endpoint, token, query, variables = {}) => (await fetch(`${API}/${endpoint}`, { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) })).json();

const results = {};
const check = async (id, fn) => {
  try { results[id] = { status: 'PASS', detail: await fn() }; console.log('PASS', id); }
  catch (error) { results[id] = { status: 'FAIL', error: String(error?.message || error).slice(0, 800) }; console.error('FAIL', id, results[id].error); }
};

const ledgerDigest = () => sql(`SELECT count(*) || ':' || md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table('_accountingSyncOperation')} t`);
const objectId = (nameSingular) => sql(`SELECT id FROM core."objectMetadata" WHERE "workspaceId" = ${lit(WORKSPACE_ID)} AND "nameSingular" = ${lit(nameSingular)}`);
const fieldId = (objectMetadataId, name) => sql(`SELECT id FROM core."fieldMetadata" WHERE "objectMetadataId" = ${lit(objectMetadataId)} AND name = ${lit(name)}`);

// Every page of a filter, pageSize 100, in the order the register returns it.
const traverse = async (token, filters) => {
  const first = await history(token, { ...filters, page: 1, pageSize: 100 });
  assert.equal(first.success, true, JSON.stringify(first).slice(0, 300));
  const rows = [...first.operations];
  for (let page = 2; (page - 1) * 100 < first.total; page += 1) {
    const next = await history(token, { ...filters, page, pageSize: 100 });
    assert.equal(next.total, first.total, 'total changed while paging');
    rows.push(...next.operations);
  }
  return { total: first.total, rows };
};

const seedFixtures = (runStartedAt) => {
  const operation = table('_accountingSyncOperation');
  const kind = table('_accountingSyncOperation_kind_enum');
  const state = table('_accountingSyncOperation_state_enum');
  sql(`
    BEGIN;
    INSERT INTO ${table('_accountingConnection')} (id, name, "adapterId", "isDefault", "isActive", "deletedAt")
      SELECT ${uuidExpr('connection', 'n')}, ${lit(TAG)} || ' اتصال ' || lpad(n::text, 3, '0'), 'mock', false, true,
        CASE WHEN n = 999 THEN now() END
      FROM (SELECT generate_series(0, ${EXTRA_CONNECTIONS}) AS n UNION ALL SELECT 999) s;
    INSERT INTO ${table('_catalogItem')} (id, name, sku, unit)
      SELECT ${uuidExpr('item', 'n')}, ${lit(SEARCH_PHRASE)} || ' ' || n, ${lit(TAG)} || '-SKU-' || lpad(n::text, 4, '0'), 'عدد'
      FROM generate_series(1, ${SEARCH_ITEMS}) n;
    INSERT INTO ${table('_catalogItem')} (id, name, sku, unit) VALUES
      (${uuidExpr('item', 901)}, ${lit(VISIBLE_ITEM)}, ${lit(`${TAG}-SKU-V`)}, 'عدد'),
      (${uuidExpr('item', 902)}, ${lit(HIDDEN_ITEM)}, ${lit(`${TAG}-SKU-H`)}, 'عدد');
    INSERT INTO ${table('person')} (id, "nameFirstName", "nameLastName") VALUES (${uuidExpr('person', 1)}, ${lit(PERSON_FIRST)}, ${lit(PERSON_LAST)});
    INSERT INTO ${table('company')} (id, name) VALUES (${uuidExpr('company', 1)}, ${lit(COMPANY_NAME)});
    INSERT INTO ${operation} (name, kind, state, attempts, "externalDocumentId", "errorCode", "correlationId", "internalEntityId",
        "internalRevision", "payloadFingerprint", "connectionId", "createdAt", "updatedAt")
      SELECT ${lit(ROW_NAME_PREFIX)} || ' ' || n, k::${kind}, s::${state}, 1 + n % 3, ${lit(TAG)} || '-' || lpad(n::text, 4, '0'),
        CASE WHEN s LIKE 'FAILED_%' THEN 'MONEY_UNIT_UNCONFIRMED' END, 'corr-' || ${lit(TAG)} || '-' || n, entity, n % 9, 'fp-' || n,
        conn, ${lit(runStartedAt)}::timestamptz - make_interval(secs => n / 5), ${lit(runStartedAt)}::timestamptz - make_interval(secs => n / 5)
      FROM (
        SELECT n,
          CASE WHEN n <= ${SEARCH_ITEMS} THEN 'CATALOG_ITEM_CREATE' WHEN n = 231 THEN 'PARTY_CREATE' WHEN n = 232 THEN 'PARTY_UPDATE'
            WHEN n IN (233, 234) THEN 'CATALOG_ITEM_UPDATE' WHEN n = 235 THEN 'QUOTATION_REVISION_PUSH'
            WHEN n <= 445 THEN 'CATALOG_ITEM_DEACTIVATE'
            ELSE (ARRAY['CATALOG_ITEM_CREATE','CATALOG_ITEM_UPDATE','CATALOG_ITEM_DEACTIVATE','QUOTATION_REVISION_PUSH','PARTY_CREATE','PARTY_UPDATE'])[1 + n % 6] END AS k,
          CASE WHEN n <= 445 THEN 'SUCCEEDED'
            ELSE (ARRAY['PENDING','IN_FLIGHT','SUCCEEDED','FAILED_RETRYABLE','FAILED_FINAL','MANUAL_EXPORT_REQUIRED','CANCELLED'])[1 + n % 7] END AS s,
          CASE WHEN n <= ${SEARCH_ITEMS} THEN ${uuidExpr('item', 'n')}::text WHEN n = 231 THEN ${uuidExpr('person', 1)}::text
            WHEN n = 232 THEN ${uuidExpr('company', 1)}::text WHEN n = 233 THEN ${uuidExpr('item', 901)}::text
            WHEN n = 234 THEN ${uuidExpr('item', 902)}::text WHEN n = 235 THEN ${uuidExpr('item', 1)}::text
            ELSE gen_random_uuid()::text END AS entity,
          CASE WHEN n BETWEEN 236 AND 440 THEN ${uuidExpr('connection', 'n - 235')} WHEN n BETWEEN 441 AND 445 THEN ${uuidExpr('connection', 999)}
            ELSE ${uuidExpr('connection', 0)} END AS conn
        FROM generate_series(1, ${LEDGER_ROWS}) n) fixture;
    INSERT INTO ${table('_accountingConnection', FOREIGN_SCHEMA)} (id, name, "adapterId", "isDefault", "createdByName", "updatedByName")
      VALUES (${uuidExpr('foreign-connection', 1)}, ${lit(`${TAG} foreign`)}, 'mock', false, 'System', 'System');
    INSERT INTO ${table('_accountingSyncOperation', FOREIGN_SCHEMA)} (name, kind, state, "externalDocumentId", "connectionId", "createdByName", "updatedByName")
      VALUES (${lit(`${ROW_NAME_PREFIX} foreign`)}, 'CATALOG_ITEM_CREATE', 'SUCCEEDED', ${lit(`${TAG}-FOREIGN`)}, ${uuidExpr('foreign-connection', 1)}, 'System', 'System');
    COMMIT;`);
};

const removeFixtures = () => sql(`
  DELETE FROM ${table('_accountingSyncOperation')} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)};
  DELETE FROM ${table('_accountingConnection')} WHERE name LIKE ${lit(`${TAG} %`)};
  DELETE FROM ${table('_catalogItem')} WHERE name LIKE ${lit(`${TAG}%`)};
  DELETE FROM ${table('person')} WHERE "nameFirstName" = ${lit(PERSON_FIRST)};
  DELETE FROM ${table('company')} WHERE name = ${lit(COMPANY_NAME)};
  DELETE FROM ${table('_accountingSyncOperation', FOREIGN_SCHEMA)} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)};
  DELETE FROM ${table('_accountingConnection', FOREIGN_SCHEMA)} WHERE name LIKE ${lit(`${TAG} %`)};
  SELECT (SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)})
    + (SELECT count(*) FROM ${table('_accountingConnection')} WHERE name LIKE ${lit(`${TAG} %`)})
    + (SELECT count(*) FROM ${table('_catalogItem')} WHERE name LIKE ${lit(`${TAG}%`)})
    + (SELECT count(*) FROM ${table('_accountingSyncOperation', FOREIGN_SCHEMA)} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)});`);

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const ownerLedgerBefore = ledgerDigest();
  const foreignLedgerBefore = sql(`SELECT count(*) FROM ${table('_accountingSyncOperation', FOREIGN_SCHEMA)}`);
  const admin = await mint('pilot.a@local.test', PILOT_A_PASSWORD);
  const limited = await mint(LIMITED_EMAIL, PILOT_B_PASSWORD);
  const limitedMemberId = sql(`SELECT id FROM ${table('workspaceMember')} WHERE "userEmail" = ${lit(LIMITED_EMAIL)}`);
  const meta = async (query, variables) => {
    const answer = await gql('metadata', admin, query, variables);
    assert.ok(!answer.errors, JSON.stringify(answer.errors ?? null).slice(0, 400));
    return answer.data;
  };
  const createdRoles = [];
  const createRole = async (label, objectPermissions = [], fieldPermissions = [], predicates = []) => {
    const data = await meta('mutation($input: CreateRoleInput!) { createOneRole(createRoleInput: $input) { id } }', { input: {
      label: `${TAG}-${label}`, description: 'Sync history final verification fixture', canUpdateAllSettings: false, canAccessAllTools: false,
      canReadAllObjectRecords: true, canUpdateAllObjectRecords: false, canSoftDeleteAllObjectRecords: false, canDestroyAllObjectRecords: false,
      canBeAssignedToUsers: true, canBeAssignedToApiKeys: false, canBeAssignedToAgents: false } });
    const roleId = data.createOneRole.id;
    createdRoles.push(roleId);
    if (objectPermissions.length > 0) {
      await meta('mutation($input: UpsertObjectPermissionsInput!) { upsertObjectPermissions(upsertObjectPermissionsInput: $input) { objectMetadataId } }',
        { input: { roleId, objectPermissions } });
    }
    if (fieldPermissions.length > 0) {
      await meta('mutation($input: UpsertFieldPermissionsInput!) { upsertFieldPermissions(upsertFieldPermissionsInput: $input) { id } }',
        { input: { roleId, fieldPermissions } });
    }
    for (const { objectMetadataId, fieldMetadataId, value } of predicates) {
      await meta('mutation($input: UpsertRowLevelPermissionPredicatesInput!) { upsertRowLevelPermissionPredicates(input: $input) { predicates { id } } }',
        { input: { roleId, objectMetadataId, predicates: [{ fieldMetadataId, operand: 'CONTAINS', value }], predicateGroups: [] } });
    }
    return roleId;
  };
  let currentLimitedRole = LIMITED_ORIGINAL_ROLE;
  const assignLimited = async (roleId, ready) => {
    await meta('mutation($member: UUID!, $role: UUID!) { updateWorkspaceMemberRole(workspaceMemberId: $member, roleId: $role) { id } }',
      { member: limitedMemberId, role: roleId });
    currentLimitedRole = roleId;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (await ready()) return;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`role ${roleId} not effective for ${LIMITED_EMAIL}`);
  };

  let browser = null;
  let adminPage = null;
  let limitedPage = null;
  try {
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH, viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
    adminPage = await adminContext.newPage();
    adminPage.setDefaultTimeout(30000);
    await adminPage.goto(HISTORY_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await adminPage.getByText('مشاهده جزئیات').first().waitFor({ state: 'visible', timeout: 90000 });
    await adminPage.waitForTimeout(1500);
    await adminPage.screenshot({ path: path.join(OUT_DIR, 'final-main-table.png') });

    seedFixtures(runStartedAt);
    const fixtureCount = Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)}`));
    assert.equal(fixtureCount, LEDGER_ROWS);
    const mainConnection = fixtureId('connection', 0);
    const lastConnection = fixtureId('connection', EXTRA_CONNECTIONS);
    const deletedConnection = fixtureId('connection', 999);

    await check('F01-search-more-than-200-matches', async () => {
      const { total, rows } = await traverse(admin, { search: SEARCH_PHRASE });
      assert.equal(total, SEARCH_ITEMS, 'every matching item row, no 200 cap');
      assert.equal(new Set(rows.map((row) => row.id)).size, SEARCH_ITEMS, 'distinct across pages');
      assert.ok(rows.every((row) => row.kind === 'CATALOG_ITEM_CREATE' && row.subject.status === 'FOUND'), 'item family only');
      const document = rows.find((row) => row.referenceCode === reference(235));
      assert.equal(document, undefined, 'a document row pointing at an item id must not match an item name');
      const bySku = await history(admin, { search: `${TAG}-SKU-0007` });
      assert.equal(bySku.total, 1, 'SKU search');
      const byReference = await history(admin, { search: reference(2400) });
      assert.equal(byReference.total, 1, 'external reference search');
      return { matches: total, pages: Math.ceil(total / 100), distinct: rows.length, documentRowExcluded: true, sku: bySku.total, reference: byReference.total };
    });

    await check('F02-F11-2500-rows-filter-and-stable-paging', async () => {
      const expectedOrder = sql(`SELECT string_agg(id::text, ',' ORDER BY "createdAt" DESC, id DESC) FROM ${table('_accountingSyncOperation')}
        WHERE "connectionId" = ${lit(mainConnection)} AND "deletedAt" IS NULL`).split(',');
      const { total, rows } = await traverse(admin, { connectionId: mainConnection });
      assert.equal(total, expectedOrder.length);
      assert.deepEqual(rows.map((row) => row.id), expectedOrder, 'paged order equals the database order: no duplicate, no gap');
      const tiedPairs = rows.filter((row, index) => index > 0 && rows[index - 1].createdAt === row.createdAt).length;
      const filters = {
        failedFinal: [{ states: ['FAILED_FINAL'] }, `state = 'FAILED_FINAL'`],
        partyKinds: [{ kinds: ['PARTY_CREATE', 'PARTY_UPDATE'] }, `kind IN ('PARTY_CREATE', 'PARTY_UPDATE')`],
        retryableDocuments: [{ kinds: ['QUOTATION_REVISION_PUSH'], states: ['FAILED_RETRYABLE'] }, `kind = 'QUOTATION_REVISION_PUSH' AND state = 'FAILED_RETRYABLE'`],
      };
      const counts = {};
      for (const [name, [filter, condition]] of Object.entries(filters)) {
        const expected = Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(mainConnection)} AND "deletedAt" IS NULL AND ${condition}`));
        const answer = await history(admin, { connectionId: mainConnection, ...filter, pageSize: 25 });
        assert.equal(answer.total, expected, name);
        assert.ok(expected > 0, `${name} fixture is empty`);
        counts[name] = expected;
      }
      const [from, to] = sql(`SELECT to_char(min("createdAt") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || ',' || to_char(max("createdAt") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        FROM (SELECT "createdAt" FROM ${table('_accountingSyncOperation')} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)} ORDER BY "createdAt" DESC OFFSET 1000 LIMIT 500) w`).split(',');
      const expectedRange = Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(mainConnection)} AND "deletedAt" IS NULL
        AND "createdAt" BETWEEN ${lit(from)}::timestamptz AND ${lit(to)}::timestamptz`));
      const ranged = await history(admin, { connectionId: mainConnection, createdFrom: from, createdTo: to });
      assert.equal(ranged.total, expectedRange, 'date range');
      const everything = await traverse(admin, {});
      const ledgerOrder = sql(`SELECT string_agg(id::text, ',' ORDER BY "createdAt" DESC, id DESC) FROM ${table('_accountingSyncOperation')} WHERE "deletedAt" IS NULL`).split(',');
      assert.deepEqual(everything.rows.map((row) => row.id), ledgerOrder, 'whole register order equals the database order');
      return { fixtureRows: LEDGER_ROWS, mainConnectionRows: total, pagesWalked: Math.ceil(total / 100), sameTimestampNeighbours: tiedPairs, ...counts,
        dateRange: expectedRange, wholeRegister: everything.total, wholeRegisterDistinct: new Set(everything.rows.map((row) => row.id)).size };
    });

    await check('F03-full-name-customer-search', async () => {
      const forward = await history(admin, { search: `${PERSON_FIRST} ${PERSON_LAST}` });
      const reversed = await history(admin, { search: `${PERSON_LAST} ${PERSON_FIRST}` });
      const company = await history(admin, { search: COMPANY_NAME });
      assert.equal(forward.total, 1);
      assert.equal(forward.operations[0].subject.name, `${PERSON_FIRST} ${PERSON_LAST}`);
      assert.equal(reversed.total, 1);
      assert.equal(company.total, 1);
      assert.equal(company.operations[0].subject.name, COMPANY_NAME);
      return { firstLast: forward.total, lastFirst: reversed.total, company: company.total, name: forward.operations[0].subject.name };
    });

    await check('F06-more-than-200-connections', async () => {
      const options = await connectionOptions(admin);
      assert.equal(options.success, true);
      const fixtureOptions = options.connections.filter((row) => row.name.startsWith(`${TAG} `));
      assert.equal(fixtureOptions.length, EXTRA_CONNECTIONS + 2, 'all fixture connections including the deactivated one');
      assert.equal(options.hasMore, false);
      assert.equal(fixtureOptions.find((row) => row.id === deletedConnection)?.deleted, true);
      assert.ok(options.connections.every((row) => Object.keys(row).sort().join() === 'deleted,id,name'), 'no settings or secrets');
      const searched = await connectionOptions(admin, `${TAG} اتصال 20`);
      assert.equal(searched.connections.length, 6, 'connection name search');
      const last = await history(admin, { connectionId: lastConnection });
      assert.equal(last.total, 1);
      assert.deepEqual(last.operations[0].connection, { status: 'FOUND', name: `${TAG} اتصال ${EXTRA_CONNECTIONS}` });
      const deleted = await history(admin, { connectionId: deletedConnection });
      assert.equal(deleted.total, 5);
      assert.deepEqual(deleted.operations[0].connection, { status: 'DELETED', name: `${TAG} اتصال 999` });
      const pageWithManyConnections = await history(admin, { search: `${TAG}-03`, pageSize: 100 });
      assert.ok(pageWithManyConnections.operations.every((row) => row.connection.status === 'FOUND'), 'every row names its connection');
      return { options: options.connections.length, fixtureOptions: fixtureOptions.length, hasMore: options.hasMore, deactivatedFlagged: true,
        connection205: last.operations[0].connection.name, deletedConnection: deleted.operations[0].connection.status, searchOptions: searched.connections.length };
    });

    await check('F07-invalid-input-and-date-ranges', async () => {
      const cases = [
        [{ search: 'x'.repeat(101) }, 'search'], [{ search: 'a\u0000b' }, 'search'], [{ kinds: ['ITEM_DELETE'] }, 'kinds'],
        [{ kinds: 'CATALOG_ITEM_CREATE' }, 'kinds'], [{ states: ['DONE'] }, 'states'], [{ connectionId: 'not-a-uuid' }, 'connectionId'],
        [{ createdFrom: '2026-02-30T00:00:00.000Z' }, 'createdFrom'], [{ createdTo: 'yesterday' }, 'createdTo'],
        [{ createdFrom: '2026-12-21T00:00:00.000Z', createdTo: '2026-12-01T00:00:00.000Z' }, 'dateRange'],
        [{ page: 0 }, 'page'], [{ page: 1.5 }, 'page'], [{ page: 100001 }, 'page'], [{ pageSize: 30 }, 'pageSize'], [{ pageSize: '25' }, 'pageSize'],
      ];
      const outcomes = [];
      for (const [input, field] of cases) {
        const answer = await history(admin, input);
        assert.equal(answer.code, 'INVALID_INPUT', JSON.stringify(input));
        assert.equal(answer.field, field, JSON.stringify(input));
        outcomes.push(`${field}:${answer.code}`);
      }
      const valid = await history(admin, { search: '', kinds: [], states: [], connectionId: null, page: 1, pageSize: 50 });
      assert.equal(valid.success, true, 'existing valid request shape still accepted');
      return { rejected: outcomes.length, outcomes, validRequestAccepted: true };
    });

    const crossWorkspace = async (token) => {
      const bySearch = await history(token, { search: `${TAG}-FOREIGN` });
      const byConnection = await history(token, { connectionId: fixtureId('foreign-connection', 1) });
      const options = await connectionOptions(token, `${TAG} foreign`);
      return { search: bySearch.total, connection: byConnection.total, options: options.connections?.length ?? options.code };
    };

    await check('F05a-cross-workspace-denial', async () => {
      const outcome = await crossWorkspace(admin);
      assert.deepEqual(outcome, { search: 0, connection: 0, options: 0 });
      return { foreignRowsPresentInOtherWorkspace: Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation', FOREIGN_SCHEMA)} WHERE name LIKE ${lit(`${ROW_NAME_PREFIX}%`)}`)), ...outcome };
    });

    await check('F08a-technical-details-for-settings-admin', async () => {
      const answer = await history(admin, { search: reference(2400) });
      assert.equal(answer.canViewTechnical, true);
      assert.equal(answer.operations[0].technical.correlationId, `corr-${TAG}-2400`);
      assert.ok(!/password|token|secret|credential|payloadSnapshot|settings/i.test(JSON.stringify(answer.operations[0])), 'no secret-shaped field');
      return { canViewTechnical: true, technicalKeys: Object.keys(answer.operations[0].technical) };
    });

    await check('F09a-F10-legacy-object-and-read-only-ledger', async () => {
      const original = await history(limited, {});
      assert.equal(original.code, 'PERMISSION_DENIED', 'restricted role without ledger read is refused');
      const legacy = await gql('graphql', limited, '{ accountingSyncOperations(first: 5) { totalCount edges { node { id name } } } }');
      assert.ok(Array.isArray(legacy.errors) && !legacy.data?.accountingSyncOperations, 'legacy object query must be refused: ' + JSON.stringify(legacy).slice(0, 200));
      const target = sql(`SELECT id FROM ${table('_accountingSyncOperation')} WHERE "externalDocumentId" = ${lit(reference(2400))}`);
      const before = sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingSyncOperation')} t WHERE id = ${lit(target)}`);
      const outcome = (body) => String(body.errors?.[0]?.extensions?.code ?? '') + ':' + (String(body.errors?.[0]?.message ?? 'ALLOWED').match(/[A-Z_]+_FORBIDDEN/)?.[0] ?? String(body.errors?.[0]?.message ?? 'ALLOWED').slice(0, 60));
      const writes = {};
      for (const [label, token] of [['admin', admin], ['limited', limited]]) {
        writes[label] = {
          update: outcome(await gql('graphql', token, 'mutation($id: UUID!) { updateAccountingSyncOperation(id: $id, data: { state: SUCCEEDED }) { id } }', { id: target })),
          delete: outcome(await gql('graphql', token, 'mutation($id: UUID!) { deleteAccountingSyncOperation(id: $id) { id } }', { id: target })),
          destroy: outcome(await gql('graphql', token, 'mutation($id: UUID!) { destroyAccountingSyncOperation(id: $id) { id } }', { id: target })),
          create: outcome(await gql('graphql', token, 'mutation { createAccountingSyncOperation(data: { name: "forged" }) { id } }')),
        };
        for (const [operation, code] of Object.entries(writes[label])) assert.ok(!code.endsWith('ALLOWED'), `${label} ${operation} was allowed`);
      }
      for (const code of Object.values(writes.admin)) assert.match(code, /ACCOUNTING_SYNC_OPERATION_(WRITE|REMOVAL)_FORBIDDEN/);
      const shaped = await call(admin, { action: 'accounting-sync-history-page', state: 'SUCCEEDED', operationId: target, delete: true });
      assert.equal(shaped.body.success, true, 'the register ignores write-shaped input');
      assert.equal(sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingSyncOperation')} t WHERE id = ${lit(target)}`), before, 'row unchanged');
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE name = 'forged'`), '0');
      return { restrictedRegister: original.code, restrictedLegacyQuery: legacy.errors[0].extensions?.code ?? legacy.errors[0].message.slice(0, 80), writes, rowUnchanged: true };
    });

    const objects = {
      ledger: objectId('accountingSyncOperation'), catalogItem: objectId('catalogItem'),
      person: objectId('person'), company: objectId('company'),
    };
    const denyRead = (objectMetadataId) => ({ objectMetadataId, canReadObjectRecords: false, canUpdateObjectRecords: false,
      canSoftDeleteObjectRecords: false, canDestroyObjectRecords: false });
    const noPersonRole = await createRole('no-person', [denyRead(objects.person)],
      [{ objectMetadataId: objects.catalogItem, fieldMetadataId: fieldId(objects.catalogItem, 'sku'), canReadFieldValue: false, canUpdateFieldValue: false }]);
    const noCompanyRole = await createRole('no-company', [denyRead(objects.company)]);
    // Creating predicates needs the Enterprise RLS entitlement; without it the live record-level
    // check cannot be staged on an isolated role and is reported as blocked by the licence.
    let recordLevelRole = null;
    let recordLevelUnavailable = null;
    try {
      recordLevelRole = await createRole('record-level', [], [], [
        { objectMetadataId: objects.catalogItem, fieldMetadataId: fieldId(objects.catalogItem, 'name'), value: `${TAG}V` },
        { objectMetadataId: objects.ledger, fieldMetadataId: fieldId(objects.ledger, 'name'), value: ROW_NAME_PREFIX },
      ]);
    } catch (error) {
      if (!String(error?.message).includes('ROW_LEVEL_PERMISSION_FEATURE_DISABLED')) throw error;
      recordLevelUnavailable = 'ROW_LEVEL_PERMISSION_FEATURE_DISABLED: this instance has no Enterprise RLS entitlement, so no isolated predicate role can be created';
    }
    const customerRows = async (token) => {
      const answer = await history(token, { search: `${TAG}-023`, pageSize: 25 });
      const byReference = Object.fromEntries((answer.operations ?? []).map((row) => [row.referenceCode, row]));
      return { answer, person: byReference[reference(231)], company: byReference[reference(232)] };
    };

    await check('F04a-person-restricted-company-allowed', async () => {
      await assignLimited(noPersonRole, async () => (await history(limited, {})).success === true);
      const { answer, person, company } = await customerRows(limited);
      assert.equal(answer.canViewTechnical, false);
      assert.deepEqual(person.subject, { family: 'CUSTOMER', status: 'UNAVAILABLE', name: null }, 'person name withheld, not called deleted');
      assert.equal(company.subject.status, 'FOUND');
      assert.equal(company.subject.name, COMPANY_NAME, 'company name still shown');
      const byPersonName = await history(limited, { search: `${PERSON_FIRST} ${PERSON_LAST}` });
      const byCompanyName = await history(limited, { search: COMPANY_NAME });
      assert.equal(byPersonName.total, 0, 'restricted person name is not searchable');
      assert.equal(byCompanyName.total, 1);
      const bySku = await history(limited, { search: `${TAG}-SKU-0007` });
      const byItemName = await history(limited, { search: `${SEARCH_PHRASE} 7` });
      assert.equal(bySku.total, 0, 'field-restricted SKU is not searchable');
      assert.ok(byItemName.total >= 1, 'item name still searchable');
      assert.ok(answer.operations.every((row) => row.technical === null), 'technical details withheld');
      const people = await gql('graphql', limited, '{ people(first: 1) { totalCount } }');
      assert.ok(Array.isArray(people.errors), 'person object itself is refused for this role');
      return { person: person.subject.status, company: `${company.subject.status}:${company.subject.name}`, personSearch: byPersonName.total,
        companySearch: byCompanyName.total, deniedSkuSearch: bySku.total, itemNameSearch: byItemName.total, technical: null, canViewTechnical: false };
    });

    let limitedContext = null;
    await check('F08b-F09b-browser-restricted-role', async () => {
      limitedContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
      limitedPage = await limitedContext.newPage();
      limitedPage.setDefaultTimeout(30000);
      await limitedPage.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const emailInput = limitedPage.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
      await emailInput.waitFor({ state: 'visible', timeout: 60000 });
      await emailInput.fill(LIMITED_EMAIL);
      await limitedPage.getByRole('button', { name: /ادامه|Continue/ }).first().click();
      const passwordInput = limitedPage.locator('input[type="password"]').first();
      await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
      await passwordInput.fill(PILOT_B_PASSWORD);
      await limitedPage.locator('form button[type="submit"]').last().click();
      await limitedPage.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 60000 });
      await limitedPage.goto(HISTORY_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const search = limitedPage.getByPlaceholder('نام کالا، مشتری، شماره سند یا کد مرجع');
      await search.waitFor({ state: 'visible', timeout: 90000 });
      await search.fill(reference(231));
      await limitedPage.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
      await limitedPage.getByText(UNAVAILABLE_CUSTOMER).first().waitFor({ state: 'visible', timeout: 30000 });
      await limitedPage.locator('.sync-history-table-scroll button').filter({ hasText: 'مشاهده جزئیات' }).first().click();
      const dialog = limitedPage.locator('[data-testid="accounting-sync-history-details"]');
      await dialog.waitFor({ state: 'visible' });
      const text = plain(await dialog.innerText());
      assert.ok(text.includes(plain(UNAVAILABLE_CUSTOMER)), 'unavailable, not deleted');
      assert.ok(!text.includes('اطلاعات فنی') && !text.includes(`corr-${TAG}`), 'technical section hidden for this role');
      assert.ok(!text.includes(plain('حذف‌شده')), 'restricted record is not described as deleted');
      await limitedPage.screenshot({ path: path.join(OUT_DIR, 'final-restricted-details-no-technical.png') });
      await dialog.getByRole('button', { name: 'بستن' }).last().click();
      return { loggedInAs: 'pilot.b (fixture role without Person read)', subjectLabel: UNAVAILABLE_CUSTOMER, technicalSection: 'absent' };
    });

    await check('F04b-company-restricted-person-allowed', async () => {
      await assignLimited(noCompanyRole, async () => (await customerRows(limited)).company?.subject.status === 'UNAVAILABLE');
      const { person, company } = await customerRows(limited);
      assert.equal(person.subject.status, 'FOUND');
      assert.equal(person.subject.name, `${PERSON_FIRST} ${PERSON_LAST}`, 'person name still shown');
      assert.deepEqual(company.subject, { family: 'CUSTOMER', status: 'UNAVAILABLE', name: null });
      const byPersonName = await history(limited, { search: `${PERSON_LAST} ${PERSON_FIRST}` });
      const byCompanyName = await history(limited, { search: COMPANY_NAME });
      assert.equal(byPersonName.total, 1);
      assert.equal(byCompanyName.total, 0, 'restricted company name is not searchable');
      const bySku = await history(limited, { search: `${TAG}-SKU-0007` });
      assert.equal(bySku.total, 1, 'SKU readable for this role');
      return { person: `${person.subject.status}:${person.subject.name}`, company: company.subject.status, personSearch: 1, companySearch: 0, skuSearch: 1 };
    });

    if (recordLevelUnavailable !== null) {
      results['F05b-record-level-restrictions'] = { status: 'BLOCKED_BY_ENTERPRISE_LICENSE', reason: recordLevelUnavailable };
      console.log('BLOCKED_BY_ENTERPRISE_LICENSE F05b-record-level-restrictions');
    } else await check('F05b-record-level-restrictions', async () => {
      await assignLimited(recordLevelRole, async () => (await history(limited, {})).total === LEDGER_ROWS);
      const all = await history(limited, { pageSize: 25 });
      assert.equal(all.total, LEDGER_ROWS, 'ledger rows outside the predicate are invisible');
      const visible = (await history(limited, { search: reference(233) })).operations[0];
      const hidden = (await history(limited, { search: reference(234) })).operations[0];
      assert.deepEqual(visible.subject, { family: 'ITEM', status: 'FOUND', name: VISIBLE_ITEM });
      assert.deepEqual(hidden.subject, { family: 'ITEM', status: 'UNAVAILABLE', name: null }, 'record outside the predicate is unavailable, not deleted');
      assert.equal((await history(limited, { search: HIDDEN_ITEM })).total, 0, 'restricted record name is not searchable');
      assert.equal((await history(limited, { search: VISIBLE_ITEM })).total, 1);
      assert.equal((await history(limited, { search: SEARCH_PHRASE })).total, 0, 'restricted items do not leak through search');
      const legacy = await gql('graphql', limited, '{ accountingSyncOperations(first: 1) { totalCount } }');
      assert.equal(legacy.data?.accountingSyncOperations?.totalCount, LEDGER_ROWS, 'legacy object applies the same record-level rule');
      const realRows = Number(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "deletedAt" IS NULL AND name NOT LIKE ${lit(`${ROW_NAME_PREFIX}%`)}`));
      const outcome = await crossWorkspace(limited);
      assert.deepEqual(outcome, { search: 0, connection: 0, options: 0 });
      return { visibleLedgerRows: all.total, hiddenOwnerRows: realRows, visibleItem: 'FOUND', hiddenItem: 'UNAVAILABLE', hiddenNameSearch: 0,
        legacyTotalCount: legacy.data.accountingSyncOperations.totalCount, crossWorkspace: outcome };
    });

    await check('F09c-browser-legacy-url-and-admin-views', async () => {
      await assignLimited(LIMITED_ORIGINAL_ROLE, async () => (await history(limited, {})).code === 'PERMISSION_DENIED');
      await limitedPage.goto(LEGACY_URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await limitedPage.waitForTimeout(8000);
      const legacyText = plain(await limitedPage.locator('body').innerText());
      assert.ok(!legacyText.includes(ROW_NAME_PREFIX) && !legacyText.includes(`${TAG}-`), 'legacy URL shows ledger rows to a role without ledger read');
      await limitedPage.screenshot({ path: path.join(OUT_DIR, 'final-restricted-legacy-url.png') });
      await limitedPage.goto(HISTORY_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await limitedPage.getByText('خواندن سوابق انجام نشد').first().waitFor({ state: 'visible', timeout: 90000 });
      await limitedPage.screenshot({ path: path.join(OUT_DIR, 'final-restricted-register-refused.png') });

      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      const search = adminPage.getByPlaceholder('نام کالا، مشتری، شماره سند یا کد مرجع');
      await search.waitFor({ state: 'visible', timeout: 90000 });
      await search.fill(SEARCH_PHRASE);
      await adminPage.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
      await adminPage.waitForFunction(() => document.querySelector('.sync-history-footer')?.textContent?.includes('۲۳۰'), null, { timeout: 30000 });
      await adminPage.waitForTimeout(800);
      await adminPage.screenshot({ path: path.join(OUT_DIR, 'final-search-over-200.png') });

      await search.fill(`${PERSON_FIRST} ${PERSON_LAST}`);
      await adminPage.getByRole('button', { name: 'جست‌وجو', exact: true }).click();
      await adminPage.waitForFunction(() => document.querySelectorAll('.sync-history-table-scroll button').length === 1, null, { timeout: 30000 });
      await adminPage.locator('.sync-history-table-scroll button').filter({ hasText: 'مشاهده جزئیات' }).first().click();
      const dialog = adminPage.locator('[data-testid="accounting-sync-history-details"]');
      await dialog.waitFor({ state: 'visible' });
      await dialog.getByText('اطلاعات فنی', { exact: true }).click();
      await adminPage.waitForTimeout(400);
      const detail = plain(await dialog.innerText());
      assert.ok(detail.includes(plain(`${PERSON_FIRST} ${PERSON_LAST}`)) && detail.includes(`corr-${TAG}-231`), 'admin sees name and technical section');
      await adminPage.screenshot({ path: path.join(OUT_DIR, 'final-customer-details-admin.png') });
      await dialog.getByRole('button', { name: 'بستن' }).last().click();

      await adminPage.getByRole('button', { name: 'پاک کردن فیلترها' }).click();
      const select = adminPage.locator('.sync-history-filters select').nth(2);
      const optionCount = await select.locator('option').count();
      assert.ok(optionCount >= EXTRA_CONNECTIONS + 3, `connection options ${optionCount}`);
      await select.selectOption(deletedConnection);
      await adminPage.waitForFunction((label) => {
        const scroller = document.querySelector('.sync-history-table-scroll');
        return scroller?.getAttribute('aria-busy') === 'false' && scroller.querySelectorAll('button').length === 5 && scroller.textContent.includes(label);
      }, `${TAG} اتصال 999 (غیرفعال‌شده)`, { timeout: 30000 });
      await adminPage.waitForTimeout(800);
      await adminPage.screenshot({ path: path.join(OUT_DIR, 'final-connection-filter.png') });
      const writeControls = await adminPage.locator('.sync-history-root button').filter({ hasText: /^(حذف|ویرایش|ایجاد|افزودن|تلاش مجدد|ارسال مجدد)/ }).count();
      assert.equal(writeControls, 0, 'a write control is offered');
      return { legacyUrlLeak: false, restrictedRegister: 'refused in Persian', adminSearchTotal: 230, connectionOptions: optionCount - 1, writeControls };
    });
    if (limitedContext) await limitedContext.close();
    await adminContext.close();
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const cleanup = {};
    try {
      if (currentLimitedRole !== LIMITED_ORIGINAL_ROLE) {
        await meta('mutation($member: UUID!, $role: UUID!) { updateWorkspaceMemberRole(workspaceMemberId: $member, roleId: $role) { id } }',
          { member: limitedMemberId, role: LIMITED_ORIGINAL_ROLE });
      }
      cleanup.limitedRole = sql(`SELECT target."roleId" FROM core."roleTarget" target JOIN core."userWorkspace" member ON member.id = target."userWorkspaceId"
        JOIN core."user" person ON person.id = member."userId" WHERE person.email = ${lit(LIMITED_EMAIL)} AND member."workspaceId" = ${lit(WORKSPACE_ID)}`);
      const taggedRoles = sql(`SELECT id FROM core.role WHERE "workspaceId" = ${lit(WORKSPACE_ID)} AND label LIKE ${lit(`${TAG}-%`)}`).split('\n').filter(Boolean);
      for (const roleId of new Set([...createdRoles, ...taggedRoles])) await meta('mutation($id: UUID!) { deleteOneRole(roleId: $id) }', { id: roleId });
      cleanup.rolesLeft = sql(`SELECT count(*) FROM core.role WHERE label LIKE ${lit(`${TAG}-%`)}`);
    } catch (error) {
      cleanup.roleError = String(error?.message || error).slice(0, 300);
    }
    cleanup.fixturesLeft = removeFixtures();
    results.cleanup = cleanup;
    await check('F12-history-preserved', async () => {
      assert.equal(cleanup.limitedRole, LIMITED_ORIGINAL_ROLE, 'pilot.b role restored');
      assert.equal(cleanup.rolesLeft, '0');
      assert.equal(cleanup.fixturesLeft, '0');
      const ownerLedgerAfter = ledgerDigest();
      assert.equal(ownerLedgerAfter, ownerLedgerBefore, 'owner ledger rows byte-identical');
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation', FOREIGN_SCHEMA)}`), foreignLedgerBefore);
      return { ownerLedgerBefore, ownerLedgerAfter, foreignLedgerRows: foreignLedgerBefore };
    });
  }
  fs.writeFileSync(path.join(OUT_DIR, 'final-verification-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([key, value]) => key !== 'cleanup' && !['PASS', 'BLOCKED_BY_ENTERPRISE_LICENSE'].includes(value.status));
  const notRun = Object.entries(results).filter(([, value]) => value.status === 'BLOCKED_BY_ENTERPRISE_LICENSE').map(([key]) => key);
  console.log(failed.length ? 'SYNC_HISTORY_FINAL_FAIL ' + failed.map(([key]) => key).join(',')
    : `SYNC_HISTORY_FINAL_OK${notRun.length ? ' BLOCKED_BY_ENTERPRISE_LICENSE=' + notRun.join(',') : ''}`);
  process.exit(failed.length ? 1 : 0);
})().catch((error) => { console.error('SYNC_HISTORY_FINAL_CRASH', String(error?.stack || error).slice(0, 1200)); process.exit(1); });

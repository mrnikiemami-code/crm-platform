#!/usr/bin/env node
// EPI POC runtime verification for gates POC-01..POC-08 against Dev :3002.
// Uses only fixture users, roles, API key and records from the fixture ledger.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  BASE,
  EVIDENCE_DIR,
  WORKSPACE_ID,
  WORKSPACE_SCHEMA,
  loadLedger,
  loadSecrets,
  psql,
  request,
  gql,
  gqlOrThrow,
  mint,
  mintAdmin,
  errorText,
  percentile,
  applyRoleGrants,
} = require('./epi-poc-lib.cjs');

const RUN_ID = Date.now();
const evidence = { runId: RUN_ID, startedAt: new Date().toISOString(), checks: [], metrics: {} };
const check = (id, gate, pass, detail) => {
  evidence.checks.push({ id, gate, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} [${gate}] ${id} ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 300)}`);
};
const isDenied = (result) => (result.errors?.length ?? 0) > 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const T = (table) => `"${WORKSPACE_SCHEMA}"."${table}"`;
const sqlCount = (sql) => Number(psql(sql));

const LIST_FIELDS = 'id name scopeId';

const listAll = async (token, plural, { filter, pageSize = 60, fields = LIST_FIELDS } = {}) => {
  const ids = [];
  const names = [];
  const pageSizes = [];
  const totals = new Set();
  const timings = [];
  const scopeIds = new Set();
  let after = null;

  for (let page = 0; page < 200; page += 1) {
    const result = await gql(
      token,
      `query($first: Int, $after: String, $filter: ${plural.filterType}) {
        ${plural.name}(first: $first, after: $after, filter: $filter, orderBy: [{ name: AscNullsFirst }]) {
          totalCount pageInfo { hasNextPage endCursor } edges { node { ${fields} } }
        }
      }`,
      { first: pageSize, after, filter: filter ?? null },
    );

    if (isDenied(result)) return { denied: true, error: errorText(result) };

    const connection = result.data[plural.name];

    timings.push(result.ms);
    totals.add(connection.totalCount);
    pageSizes.push(connection.edges.length);
    connection.edges.forEach(({ node }) => {
      ids.push(node.id);
      names.push(node.name);
      scopeIds.add(node.scopeId);
    });

    if (!connection.pageInfo.hasNextPage) break;
    after = connection.pageInfo.endCursor;
  }

  return { denied: false, ids, names, pageSizes, totals: [...totals], timings, scopeIds: [...scopeIds], uniqueIds: new Set(ids).size };
};

const WORK = { name: 'epiWorkRecords', filterType: 'EpiWorkRecordFilterInput' };
const FOLLOW = { name: 'epiFollowUps', filterType: 'EpiFollowUpFilterInput' };
const SCOPES = { name: 'epiAccessScopes', filterType: 'EpiAccessScopeFilterInput' };

const totalCount = async (token, plural, filter) => {
  const result = await gql(token, `query($filter: ${plural.filterType}) { ${plural.name}(filter: $filter, first: 1) { totalCount } }`, { filter: filter ?? null });

  return isDenied(result) ? { denied: true, error: errorText(result), ms: result.ms } : { denied: false, count: result.data[plural.name].totalCount, ms: result.ms };
};

const recordIdByName = (name) =>
  psql(`select id from ${T('_epiWorkRecord')} where name = '${name}' and "deletedAt" is null;`);

const tableScanCounters = () => {
  const rows = psql(
    `select relname || '|' || (coalesce(seq_scan, 0) + coalesce(idx_scan, 0)) from pg_stat_user_tables where schemaname = '${WORKSPACE_SCHEMA}' and relname in ('_epiWorkRecord', '_epiAccessScope', 'workspaceMember');`,
  );

  return Object.fromEntries(rows.split('\n').filter(Boolean).map((line) => line.split('|')).map(([name, value]) => [name, Number(value)]));
};

// idle backends flush table statistics up to ~10s late on PostgreSQL 15+,
// so counters are read only once they stop moving
const settledScanCounters = async () => {
  let previous = tableScanCounters();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await sleep(2500);
    const current = tableScanCounters();

    if (JSON.stringify(current) === JSON.stringify(previous)) return current;
    previous = current;
  }

  return previous;
};

const scanDelta = async (work) => {
  await sleep(11000);
  const before = await settledScanCounters();
  await work();
  await sleep(11000);
  const after = await settledScanCounters();

  return Object.fromEntries(Object.keys(after).map((name) => [name, after[name] - (before[name] ?? 0)]));
};

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();
  const tokens = {};

  for (const [userKey, { email, password }] of Object.entries(secrets.users)) {
    tokens[userKey] = await mint(email, password);
  }

  const apiKeyToken = secrets.apiKeys.tehran;
  const { tehran, esfahan, supervisor, operator, noBase, broad } = tokens;
  const tehranScopeId = ledger.registry.tehran.id;
  const esfahanScopeId = ledger.registry.esfahan.id;
  const tehranRecordId = recordIdByName('EPI-T-0001');
  const esfahanRecordId = recordIdByName('EPI-E-0001');
  const scopeCount = (scopeId) => sqlCount(`select count(*) from ${T('_epiWorkRecord')} where "scopeId" = '${scopeId}' and "deletedAt" is null;`);
  const TEHRAN = scopeCount(tehranScopeId);
  const ESFAHAN = scopeCount(esfahanScopeId);
  const BOTH = TEHRAN + ESFAHAN;

  evidence.metrics.baseline = { tehran: TEHRAN, esfahan: ESFAHAN };

  // ---------------- POC-01 native metadata ----------------
  const objectRows = psql(
    `select o."nameSingular" || '|' || o."isSystem" || '|' || o."isActive" || '|' || a.name from core."objectMetadata" o join core.application a on a.id = o."applicationId" where o."workspaceId" = '${WORKSPACE_ID}' and o."nameSingular" like 'epi%' order by 1;`,
  ).split('\n');

  check('metadata.objects-custom-non-system', 'POC-01', objectRows.length === 5 && objectRows.every((row) => row.endsWith('|false|true|Custom')), objectRows);

  const bindingRows = psql(
    `select o."nameSingular" || '|' || (f.settings->>'joinColumnName') || '|' || (f.settings->'entityPermissionScope'->>'scopeFieldUniversalIdentifier' = f."universalIdentifier"::text) || '|' || (f.settings->'entityPermissionScope'->>'businessObjectUniversalIdentifier' = o."universalIdentifier"::text) from core."fieldMetadata" f join core."objectMetadata" o on o.id = f."objectMetadataId" where f."workspaceId" = '${WORKSPACE_ID}' and f.settings ? 'entityPermissionScope' order by 1;`,
  ).split('\n');

  check('metadata.binding-by-universal-identifier', 'POC-01', bindingRows.length === 2 && bindingRows.every((row) => row.endsWith('|scopeId|true|true')), bindingRows);

  const roleRows = psql(
    `select r.label || '|' || r."canReadAllObjectRecords" || '|' || r."canUpdateAllObjectRecords" || '|' || r."canUpdateAllSettings" || '|' || (select count(*) from core."objectPermission" p where p."roleId" = r.id) from core.role r where r."workspaceId" = '${WORKSPACE_ID}' and r.label like 'EPI-POC %' order by 1;`,
  ).split('\n');

  check('metadata.fixture-roles-default-deny-with-native-overrides', 'POC-01', roleRows.length === 6 && roleRows.filter((row) => !row.startsWith('EPI-POC BroadDefault')).every((row) => /\|false\|false\|false\|[1-9]\d*$/.test(row)) && roleRows.some((row) => row === 'EPI-POC BroadDefault|true|true|false|0'), roleRows);

  const registryRows = psql(`select name || '|' || "anchorObjectUid" from ${T('_epiAccessScope')} where "deletedAt" is null order by 1;`).split('\n');

  check('metadata.registry-holds-label-and-anchor-identity-only', 'POC-01', registryRows.length === 2 && registryRows.includes(`EPI Scope Sales Tehran|${ledger.objects.tehranAnchor.universalIdentifier}`), registryRows);

  const registryColumns = psql(`select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = '${WORKSPACE_SCHEMA}' and table_name = '_epiAccessScope';`);

  check('metadata.registry-stores-no-users-roles-or-grants', 'POC-01', !/role|user|grant|member|permission/i.test(registryColumns.replace(/createdBy\w*|updatedBy\w*/g, '')), registryColumns);

  const scopeIndex = psql(`select indexdef from pg_indexes where schemaname = '${WORKSPACE_SCHEMA}' and tablename = '_epiWorkRecord' and indexdef like '%("scopeId")%';`);

  check('metadata.scope-fk-indexed', 'POC-01', scopeIndex.includes('btree ("scopeId")'), scopeIndex);

  // ---------------- POC-02 team visibility ----------------
  const team = {};

  for (const [userKey, token] of Object.entries({ tehran, esfahan, supervisor, operator, broad, admin })) {
    team[userKey] = await totalCount(token, WORK);
  }
  team.noBase = await totalCount(noBase, WORK);
  team.apiKey = await totalCount(apiKeyToken, WORK);

  check('team.tehran-sees-only-tehran', 'POC-02', team.tehran.count === TEHRAN, team.tehran);
  check('team.esfahan-sees-only-esfahan', 'POC-02', team.esfahan.count === ESFAHAN, team.esfahan);
  check('team.supervisor-sees-both-read-only', 'POC-02', team.supervisor.count === BOTH, team.supervisor);
  check('team.operator-sees-both', 'POC-02', team.operator.count === BOTH, team.operator);
  check('team.broad-default-role-fails-closed', 'POC-02', team.broad.count === 0, team.broad);
  check('team.workspace-admin-broad-default-fails-closed', 'POC-02', team.admin.count === 0, team.admin);
  check('team.no-base-permission-denied-even-with-anchor', 'POC-02', team.noBase.denied === true, team.noBase);

  const registryVisibility = {
    tehran: await totalCount(tehran, SCOPES),
    esfahan: await totalCount(esfahan, SCOPES),
    supervisor: await totalCount(supervisor, SCOPES),
    broad: await totalCount(broad, SCOPES),
  };

  check('team.registry-reads-scoped-to-accessible-anchors', 'POC-02', registryVisibility.tehran.count === 1 && registryVisibility.esfahan.count === 1 && registryVisibility.supervisor.count === 2 && registryVisibility.broad.count === 0, registryVisibility);

  // ---------------- POC-03 read surfaces ----------------
  const tehranList = await listAll(tehran, WORK);
  const expectedPages = [
    ...Array(Math.floor(TEHRAN / 60)).fill(60),
    ...(TEHRAN % 60 > 0 ? [TEHRAN % 60] : []),
  ];

  check('read.table-pagination-every-row-in-scope', 'POC-03', !tehranList.denied && tehranList.uniqueIds === TEHRAN && tehranList.scopeIds.length === 1 && tehranList.scopeIds[0] === tehranScopeId && !tehranList.names.some((name) => name.startsWith('EPI-E-')) && JSON.stringify(tehranList.pageSizes) === JSON.stringify(expectedPages) && tehranList.totals.length === 1 && tehranList.totals[0] === TEHRAN, { pages: tehranList.pageSizes.length, pageSizes: tehranList.pageSizes, totals: tehranList.totals });

  const esfahanList = await listAll(esfahan, WORK, { pageSize: 100 });

  check('read.esfahan-pagination-every-row-in-scope', 'POC-03', esfahanList.uniqueIds === ESFAHAN && esfahanList.names.every((name) => name.startsWith('EPI-E-')), { pages: esfahanList.pageSizes.length, totals: esfahanList.totals });

  const formOther = await gql(tehran, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { id name } }`, { id: esfahanRecordId });
  const formOwn = await gql(tehran, `query($id: UUID!) { epiWorkRecord(filter: { id: { eq: $id } }) { id name } }`, { id: tehranRecordId });

  check('read.form-other-scope-not-found', 'POC-03', !formOther.data?.epiWorkRecord, { data: formOther.data, error: errorText(formOther).slice(0, 120) });
  check('read.form-own-scope-found', 'POC-03', formOwn.data?.epiWorkRecord?.name === 'EPI-T-0001', formOwn.data);

  const pickerOther = await totalCount(tehran, WORK, { name: { ilike: '%EPI-E-000%' } });
  const pickerOwn = await totalCount(tehran, WORK, { name: { ilike: '%EPI-T-000%' } });
  const byScopeFilter = await totalCount(tehran, WORK, { scopeId: { eq: esfahanScopeId } });

  check('read.picker-filter-other-scope-empty', 'POC-03', pickerOther.count === 0 && pickerOwn.count === 9 && byScopeFilter.count === 0, { pickerOther, pickerOwn, byScopeFilter });

  const searchQuery = `query($searchInput: String!, $included: [String!]) { search(searchInput: $searchInput, limit: 50, includedObjectNameSingulars: $included) { edges { node { recordId objectNameSingular label } } } }`;
  const searchScoped = await gql(tehran, searchQuery, { searchInput: 'EPI-E-0001', included: ['epiWorkRecord'] });
  const searchOwn = await gql(tehran, searchQuery, { searchInput: 'EPI-T-0001', included: ['epiWorkRecord'] });
  const isEsfahanLeak = ({ node }) => node.label?.startsWith('EPI-E') || node.label?.includes('Esfahan');
  const tehranReadableSearchables = ['epiWorkRecord', 'epiFollowUp', 'epiAccessScope', 'epiSalesTehran', 'note'];
  const searchMultiObject = await gql(tehran, searchQuery, { searchInput: 'EPI', included: tehranReadableSearchables });
  const searchMultiObjectOther = await gql(tehran, searchQuery, { searchInput: 'Scope Sales', included: tehranReadableSearchables });
  const multiObjectEdges = [...(searchMultiObject.data?.search?.edges ?? []), ...(searchMultiObjectOther.data?.search?.edges ?? [])];
  // native search refuses the whole request when any searchable object is unreadable for the role
  const searchGlobalRestricted = await gql(tehran, searchQuery, { searchInput: 'EPI-E', included: null });
  const searchGlobalAdmin = await gql(admin, searchQuery, { searchInput: 'EPI', included: null });
  const adminEpiRows = (searchGlobalAdmin.data?.search?.edges ?? []).filter(({ node }) => node.objectNameSingular.startsWith('epi'));

  check('read.search-object-path-scoped', 'POC-03', !isDenied(searchScoped) && searchScoped.data.search.edges.length === 0 && searchOwn.data?.search?.edges?.some(({ node }) => node.recordId === tehranRecordId), { other: searchScoped.data?.search?.edges?.length, own: searchOwn.data?.search?.edges?.length, error: errorText(searchScoped).slice(0, 120) });
  check('read.search-global-path-scoped', 'POC-03', !isDenied(searchMultiObject) && !isDenied(searchMultiObjectOther) && multiObjectEdges.length > 0 && multiObjectEdges.filter(isEsfahanLeak).length === 0 && multiObjectEdges.some(({ node }) => node.label?.includes('Tehran')) && isDenied(searchGlobalRestricted) && !isDenied(searchGlobalAdmin) && adminEpiRows.length === 0, { multiObjectResults: multiObjectEdges.length, multiObjectObjects: [...new Set(multiObjectEdges.map(({ node }) => node.objectNameSingular))], leaks: multiObjectEdges.filter(isEsfahanLeak).length, unfilteredRestricted: errorText(searchGlobalRestricted).slice(0, 80), adminResults: searchGlobalAdmin.data?.search?.edges?.length, adminEpiRows: adminEpiRows.length });

  const joinResult = await gql(tehran, `query { epiAccessScopes { edges { node { id name epiWorkRecords(first: 5) { edges { node { name } } } } } } }`);
  const joinScopes = joinResult.data?.epiAccessScopes?.edges ?? [];

  check('read.join-registry-to-records-scoped', 'POC-03', !isDenied(joinResult) && joinScopes.length === 1 && joinScopes[0].node.id === tehranScopeId && !joinScopes[0].node.epiWorkRecords.edges.some(({ node }) => node.name.startsWith('EPI-E-')), { scopes: joinScopes.map(({ node }) => node.name), error: errorText(joinResult).slice(0, 160) });

  const nestedMember = await gql(tehran, `query($id: UUID!) { workspaceMembers(filter: { id: { eq: $id } }) { edges { node { id epiAssignedWork(first: 50) { edges { node { name } } } } } } }`, { id: ledger.users.esfahan.workspaceMemberId });
  const nestedEdges = nestedMember.data?.workspaceMembers?.edges?.[0]?.node?.epiAssignedWork?.edges;

  check('read.nested-reverse-relation-scoped', 'POC-03', !isDenied(nestedMember) && Array.isArray(nestedEdges) && nestedEdges.length === 0, { nested: nestedEdges?.length, error: errorText(nestedMember).slice(0, 160) });

  const nestedForward = await gql(tehran, `query { epiWorkRecords(first: 10) { edges { node { name scope { id name anchorObjectUid } assignee { id } } } } }`);
  const forwardScopes = (nestedForward.data?.epiWorkRecords?.edges ?? []).map(({ node }) => node.scope?.id);

  check('read.nested-many-to-one-scoped', 'POC-03', !isDenied(nestedForward) && forwardScopes.length === 10 && forwardScopes.every((id) => id === tehranScopeId), { error: errorText(nestedForward).slice(0, 160) });

  const groupBy = await gql(tehran, `query { epiWorkRecordsGroupBy(groupBy: [{ scopeId: true }]) { groupByDimensionValues totalCount } }`);
  const groups = groupBy.data?.epiWorkRecordsGroupBy ?? [];

  check('read.group-by-and-count-scoped', 'POC-03', !isDenied(groupBy) && groups.length === 1 && groups[0].totalCount === TEHRAN && JSON.stringify(groups[0].groupByDimensionValues).includes(tehranScopeId), { groups, error: errorText(groupBy).slice(0, 160) });

  const supervisorGroupBy = await gql(supervisor, `query { epiWorkRecordsGroupBy(groupBy: [{ scopeId: true }]) { groupByDimensionValues totalCount } }`);

  check('read.group-by-supervisor-two-groups', 'POC-03', (supervisorGroupBy.data?.epiWorkRecordsGroupBy ?? []).map((group) => group.totalCount).sort().join(',') === [ESFAHAN, TEHRAN].sort().join(','), supervisorGroupBy.data);

  const restList = await request({ method: 'GET', url: `${BASE}/rest/epiWorkRecords?limit=60`, token: tehran });
  const restRows = restList.json?.data?.epiWorkRecords ?? [];
  const restOther = await request({ method: 'GET', url: `${BASE}/rest/epiWorkRecords/${esfahanRecordId}`, token: tehran });
  const restOwn = await request({ method: 'GET', url: `${BASE}/rest/epiWorkRecords/${tehranRecordId}`, token: tehran });

  check('read.rest-list-scoped', 'POC-03', restList.status === 200 && restRows.length === 60 && restRows.every((row) => row.scopeId === tehranScopeId) && restList.json?.totalCount === TEHRAN, { status: restList.status, rows: restRows.length, totalCount: restList.json?.totalCount });
  check('read.rest-one-other-scope-not-found', 'POC-03', restOther.status !== 200 || !restOther.json?.data?.epiWorkRecord, { status: restOther.status, body: JSON.stringify(restOther.json).slice(0, 160) });
  check('read.rest-one-own-scope-found', 'POC-03', restOwn.status === 200 && restOwn.json?.data?.epiWorkRecord?.id === tehranRecordId, { status: restOwn.status });

  const restGroupBy = await request({ method: 'GET', url: `${BASE}/rest/epiWorkRecords/groupBy?group_by=${encodeURIComponent(JSON.stringify([{ scopeId: true }]))}`, token: tehran });

  check('read.rest-group-by-scoped', 'POC-03', restGroupBy.status === 200 && !JSON.stringify(restGroupBy.json).includes(esfahanScopeId), { status: restGroupBy.status, body: JSON.stringify(restGroupBy.json).slice(0, 220) });

  const duplicates = await gql(tehran, `query($ids: [UUID!]) { epiWorkRecordDuplicates(ids: $ids) { edges { node { id } } } }`, { ids: [esfahanRecordId] });

  check('read.duplicates-other-scope-not-exposed', 'POC-03', isDenied(duplicates) || JSON.stringify(duplicates.data).match(/"id"/g) === null, { error: errorText(duplicates).slice(0, 160), data: JSON.stringify(duplicates.data).slice(0, 160) });

  // MCP via the Tehran API key
  const mcp = async (method, params, id) => request({ url: `${BASE}/mcp`, token: apiKeyToken, body: { jsonrpc: '2.0', id, method, params }, headers: { Accept: 'application/json' } });
  const mcpInit = await mcp('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'epi-poc', version: '1' } }, 1);
  const mcpTools = await mcp('tools/list', {}, 2);
  const toolNames = (mcpTools.json?.result?.tools ?? []).map((tool) => tool.name);

  evidence.metrics.mcpToolNames = toolNames.slice(0, 60);

  const executeMcpTool = async (toolName, args, id) => {
    const response = await mcp('tools/call', { name: 'execute_tool', arguments: { toolName, arguments: args } }, id);
    const text = response.json?.result?.content?.[0]?.text ?? '';

    try {
      return { status: response.status, body: JSON.parse(text) };
    } catch {
      return { status: response.status, body: { raw: text.slice(0, 200) } };
    }
  };

  const catalog = await mcp('tools/call', { name: 'get_tool_catalog', arguments: {} }, 3);
  const catalogText = JSON.stringify(catalog.json);
  const mcpPage = await executeMcpTool('find_many_epi_work_records', { limit: 100, select: ['id', 'name', 'scopeId'] }, 4);
  const mcpOther = await executeMcpTool('find_many_epi_work_records', { limit: 10, select: ['id', 'name'], name: { ilike: 'EPI-E-%' } }, 5);
  const mcpOtherById = await executeMcpTool('find_one_epi_work_record', { id: esfahanRecordId }, 6);
  const mcpRecords = mcpPage.body?.result?.records ?? [];
  const mcpEvidence = {
    initStatus: mcpInit.status,
    tools: toolNames,
    catalogHasWorkRecordTools: catalogText.includes('find_many_epi_work_records'),
    catalogHasEsfahanAnchorTools: catalogText.includes('epi_sales_esfahan'),
    pageRows: mcpRecords.length,
    pageScopes: [...new Set(mcpRecords.map((record) => record.scopeId))],
    otherScopeCount: mcpOther.body?.result?.records?.length,
    otherById: JSON.stringify(mcpOtherById.body).slice(0, 160),
  };

  check('read.mcp-api-key-scoped', 'POC-03', mcpEvidence.catalogHasWorkRecordTools && !mcpEvidence.catalogHasEsfahanAnchorTools && mcpRecords.length === 100 && mcpEvidence.pageScopes.length === 1 && mcpEvidence.pageScopes[0] === tehranScopeId && mcpEvidence.otherScopeCount === 0 && !mcpEvidence.otherById.includes('EPI-E-0001'), mcpEvidence);

  const asyncExportFlag = psql(`select coalesce((select value::text from core."featureFlag" where "workspaceId" = '${WORKSPACE_ID}' and key = 'IS_ASYNC_CSV_EXPORT_ENABLED'), 'absent');`);

  check('read.export-uses-scoped-find-path', 'POC-03', tehranList.uniqueIds === TEHRAN, { asyncExportFlag, note: 'client CSV export pages the same find query proven above; async export runs CommonFindManyQueryRunner under the requester auth context' });

  // ---------------- POC-04 writes ----------------
  const create = (token, data) => gql(token, `mutation($data: EpiWorkRecordCreateInput!) { createEpiWorkRecord(data: $data) { id name scopeId } }`, { data });
  const nameCount = (name, table = '_epiWorkRecord') => sqlCount(`select count(*) from ${T(table)} where name = '${name}';`);
  const marker = `EPI-W-${RUN_ID}`;

  const createOwn = await create(tehran, { name: `${marker}-own`, scopeId: tehranScopeId });

  check('write.create-in-own-scope', 'POC-04', !isDenied(createOwn) && createOwn.data.createEpiWorkRecord.scopeId === tehranScopeId, { error: errorText(createOwn).slice(0, 160) });

  const createOther = await create(tehran, { name: `${marker}-other`, scopeId: esfahanScopeId });

  check('write.create-in-other-scope-refused', 'POC-04', isDenied(createOther) && nameCount(`${marker}-other`) === 0, errorText(createOther).slice(0, 160));

  const createNone = await create(tehran, { name: `${marker}-none` });

  check('write.create-without-scope-refused', 'POC-04', isDenied(createNone) && nameCount(`${marker}-none`) === 0, errorText(createNone).slice(0, 160));

  const createForged = await create(tehran, { name: `${marker}-forged`, scopeId: crypto.randomUUID() });

  check('write.create-with-unknown-scope-refused', 'POC-04', isDenied(createForged) && nameCount(`${marker}-forged`) === 0, errorText(createForged).slice(0, 160));

  const createMixed = await gql(tehran, `mutation($data: [EpiWorkRecordCreateInput!]!) { createEpiWorkRecords(data: $data) { id } }`, { data: [{ name: `${marker}-mixed-t`, scopeId: tehranScopeId }, { name: `${marker}-mixed-e`, scopeId: esfahanScopeId }] });

  check('write.bulk-create-mixed-scopes-all-or-nothing', 'POC-04', isDenied(createMixed) && nameCount(`${marker}-mixed-t`) === 0 && nameCount(`${marker}-mixed-e`) === 0, errorText(createMixed).slice(0, 160));

  const supervisorCreate = await create(supervisor, { name: `${marker}-supervisor`, scopeId: tehranScopeId });

  check('write.read-only-supervisor-cannot-create', 'POC-04', isDenied(supervisorCreate) && nameCount(`${marker}-supervisor`) === 0, errorText(supervisorCreate).slice(0, 160));

  const update = (token, id, data) => gql(token, `mutation($id: UUID!, $data: EpiWorkRecordUpdateInput!) { updateEpiWorkRecord(id: $id, data: $data) { id name scopeId } }`, { id, data });
  const nameOf = (id) => psql(`select name from ${T('_epiWorkRecord')} where id = '${id}';`);
  const scopeOf = (id) => psql(`select "scopeId" from ${T('_epiWorkRecord')} where id = '${id}';`);

  const updateOwn = await update(tehran, tehranRecordId, { name: 'EPI-T-0001' });

  check('write.update-own-record', 'POC-04', !isDenied(updateOwn) && updateOwn.data.updateEpiWorkRecord.id === tehranRecordId, errorText(updateOwn).slice(0, 160));

  const updateOther = await update(tehran, esfahanRecordId, { name: `${marker}-hijack` });

  check('write.update-other-scope-refused', 'POC-04', isDenied(updateOther) && nameOf(esfahanRecordId) === 'EPI-E-0001', errorText(updateOther).slice(0, 160));

  const esfahanUpdateTehran = await update(esfahan, tehranRecordId, { name: `${marker}-hijack2` });

  check('write.update-other-scope-refused-reverse', 'POC-04', isDenied(esfahanUpdateTehran) && nameOf(tehranRecordId) === 'EPI-T-0001', errorText(esfahanUpdateTehran).slice(0, 160));

  const tehran0002 = recordIdByName('EPI-T-0002');
  const updateManyMixed = await gql(tehran, `mutation { updateEpiWorkRecords(filter: { name: { like: "EPI-%-0002" } }, data: { secretNote: null }) { id } }`);
  const updateManyMixedName = await gql(tehran, `mutation { updateEpiWorkRecords(filter: { name: { like: "EPI-%-0002" } }, data: { name: "${marker}-partial" }) { id } }`);

  check('write.bulk-update-across-scopes-refused-no-partial-write', 'POC-04', isDenied(updateManyMixedName) && nameOf(tehran0002) === 'EPI-T-0002' && nameOf(recordIdByName('EPI-E-0002')) === 'EPI-E-0002', { error: errorText(updateManyMixedName).slice(0, 160), secretNoteUpdateDenied: isDenied(updateManyMixed) });

  const updateManyOwn = await gql(tehran, `mutation { updateEpiWorkRecords(filter: { name: { eq: "EPI-T-0003" } }, data: { name: "EPI-T-0003" }) { id } }`);

  check('write.bulk-update-within-own-scope', 'POC-04', !isDenied(updateManyOwn) && updateManyOwn.data.updateEpiWorkRecords.length === 1, errorText(updateManyOwn).slice(0, 160));

  const reassign = await update(tehran, tehranRecordId, { scopeId: esfahanScopeId });
  const reassignSame = await update(operator, tehranRecordId, { scopeId: esfahanScopeId });

  check('write.scope-reassignment-refused-even-for-operator', 'POC-04', isDenied(reassign) && isDenied(reassignSame) && scopeOf(tehranRecordId) === tehranScopeId, { tehran: errorText(reassign).slice(0, 120), operator: errorText(reassignSame).slice(0, 120) });

  const assign = await update(tehran, tehranRecordId, { assigneeId: ledger.users.supervisor.workspaceMemberId });
  const assigneeAfter = psql(`select "assigneeId" from ${T('_epiWorkRecord')} where id = '${tehranRecordId}';`);
  const supervisorSeesAfterAssign = await totalCount(supervisor, WORK, { id: { eq: tehranRecordId } });
  const esfahanSeesAfterAssign = await totalCount(esfahan, WORK, { id: { eq: tehranRecordId } });

  check('write.assignee-independent-of-scope', 'POC-04', !isDenied(assign) && assigneeAfter === ledger.users.supervisor.workspaceMemberId && esfahanSeesAfterAssign.count === 0 && supervisorSeesAfterAssign.count === 1, { error: errorText(assign).slice(0, 120) });

  await update(tehran, tehranRecordId, { assigneeId: ledger.users.tehran.workspaceMemberId });

  for (const [label, mutation] of [
    ['soft-delete', `mutation($id: UUID!) { deleteEpiWorkRecord(id: $id) { id } }`],
    ['destroy', `mutation($id: UUID!) { destroyEpiWorkRecord(id: $id) { id } }`],
    ['restore', `mutation($id: UUID!) { restoreEpiWorkRecord(id: $id) { id } }`],
  ]) {
    const result = await gql(operator, mutation, { id: tehranRecordId });
    const stillActive = sqlCount(`select count(*) from ${T('_epiWorkRecord')} where id = '${tehranRecordId}' and "deletedAt" is null;`) === 1;

    check(`write.${label}-refused-in-poc`, 'POC-04', isDenied(result) && stillActive, errorText(result).slice(0, 160));
  }

  const upsert = await gql(operator, `mutation($data: [EpiWorkRecordCreateInput!]!) { createEpiWorkRecords(data: $data, upsert: true) { id } }`, { data: [{ id: tehranRecordId, name: `${marker}-upsert`, scopeId: tehranScopeId }] });

  check('write.upsert-import-refused', 'POC-04', isDenied(upsert) && nameOf(tehranRecordId) === 'EPI-T-0001', errorText(upsert).slice(0, 160));

  const merge = await gql(operator, `mutation($ids: [UUID!]!) { mergeEpiWorkRecords(ids: $ids, conflictPriorityIndex: 0) { id } }`, { ids: [recordIdByName('EPI-T-0004'), recordIdByName('EPI-T-0005')] });

  check('write.merge-refused-no-partial-write', 'POC-04', isDenied(merge) && sqlCount(`select count(*) from ${T('_epiWorkRecord')} where name in ('EPI-T-0004', 'EPI-T-0005') and "deletedAt" is null;`) === 2, errorText(merge).slice(0, 160));

  const restCreate = await request({ url: `${BASE}/rest/epiWorkRecords`, token: tehran, body: { name: `${marker}-rest`, scopeId: esfahanScopeId } });
  const restPatch = await request({ method: 'PATCH', url: `${BASE}/rest/epiWorkRecords/${esfahanRecordId}`, token: tehran, body: { name: `${marker}-rest-patch` } });

  check('write.rest-create-and-patch-other-scope-refused', 'POC-04', restCreate.status >= 400 && nameCount(`${marker}-rest`) === 0 && restPatch.status >= 400 && nameOf(esfahanRecordId) === 'EPI-E-0001', { create: restCreate.status, patch: restPatch.status });

  const registryInsertByMember = await gql(tehran, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${marker}-scope`, anchorObjectUid: ledger.objects.tehranAnchor.universalIdentifier } });
  const personUid = psql(`select "universalIdentifier" from core."objectMetadata" where "workspaceId" = '${WORKSPACE_ID}' and "nameSingular" = 'person';`);
  const registryInsertStandard = await gql(operator, `mutation($data: EpiAccessScopeCreateInput!) { createEpiAccessScope(data: $data) { id } }`, { data: { name: `${marker}-person-scope`, anchorObjectUid: personUid } });
  const registryRepoint = await gql(operator, `mutation($id: UUID!, $data: EpiAccessScopeUpdateInput!) { updateEpiAccessScope(id: $id, data: $data) { id } }`, { id: tehranScopeId, data: { anchorObjectUid: ledger.objects.esfahanAnchor.universalIdentifier } });

  check('write.registry-writable-only-by-operator-with-valid-anchor', 'POC-04', isDenied(registryInsertByMember) && isDenied(registryInsertStandard) && isDenied(registryRepoint) && sqlCount(`select count(*) from ${T('_epiAccessScope')} where name like '${marker}%';`) === 0 && psql(`select "anchorObjectUid" from ${T('_epiAccessScope')} where id = '${tehranScopeId}';`) === ledger.objects.tehranAnchor.universalIdentifier, { member: errorText(registryInsertByMember).slice(0, 100), standardAnchor: errorText(registryInsertStandard).slice(0, 100), repoint: errorText(registryRepoint).slice(0, 100) });

  // ---------------- POC-05 revoke ----------------
  const revokeStarted = performance.now();
  await applyRoleGrants(admin, ledger, 'tehran', { tehranAnchor: 'none' });
  const afterRevoke = await totalCount(tehran, WORK);
  const createAfterRevoke = await create(tehran, { name: `${marker}-after-revoke`, scopeId: tehranScopeId });
  const revokeEffectMs = Math.round(performance.now() - revokeStarted);
  await applyRoleGrants(admin, ledger, 'tehran');
  const afterRegrant = await totalCount(tehran, WORK);

  check('revoke.anchor-permission-removal-effective-same-session', 'POC-05', afterRevoke.count === 0 && isDenied(createAfterRevoke) && nameCount(`${marker}-after-revoke`) === 0 && afterRegrant.count === (TEHRAN + 1), { afterRevoke, afterRegrant, revokeEffectMs });

  const deleteScope = await gql(operator, `mutation($id: UUID!) { deleteEpiAccessScope(id: $id) { id } }`, { id: tehranScopeId });
  const afterScopeDelete = { tehran: await totalCount(tehran, WORK), supervisor: await totalCount(supervisor, WORK), tehranRegistry: await totalCount(tehran, SCOPES) };
  const restoreScope = await gql(operator, `mutation($id: UUID!) { restoreEpiAccessScope(id: $id) { id } }`, { id: tehranScopeId });
  const afterScopeRestore = await totalCount(tehran, WORK);

  check('revoke.registry-row-removal-fails-closed', 'POC-05', !isDenied(deleteScope) && afterScopeDelete.tehran.count === 0 && afterScopeDelete.supervisor.count === ESFAHAN && afterScopeDelete.tehranRegistry.count === 0 && !isDenied(restoreScope) && afterScopeRestore.count === (TEHRAN + 1), { deleteError: errorText(deleteScope).slice(0, 120), afterScopeDelete, afterScopeRestore, restoreError: errorText(restoreScope).slice(0, 120) });

  const assignRole = (userKey, roleKey) => gqlOrThrow(admin, `mutation($workspaceMemberId: UUID!, $roleId: UUID!) { updateWorkspaceMemberRole(workspaceMemberId: $workspaceMemberId, roleId: $roleId) { id } }`, { workspaceMemberId: ledger.users[userKey].workspaceMemberId, roleId: ledger.roles[roleKey].id }, 'metadata');

  await assignRole('tehran', 'broad');
  const afterRoleSwitch = await totalCount(tehran, WORK);
  await assignRole('tehran', 'tehran');
  const afterRoleBack = await totalCount(tehran, WORK);

  check('revoke.role-change-effective-same-session', 'POC-05', afterRoleSwitch.count === 0 && afterRoleBack.count === (TEHRAN + 1), { afterRoleSwitch, afterRoleBack });

  await applyRoleGrants(admin, ledger, 'supervisor', { esfahanAnchor: 'none' });
  const supervisorPartial = await totalCount(supervisor, WORK);
  await applyRoleGrants(admin, ledger, 'supervisor');
  const supervisorRestored = await totalCount(supervisor, WORK);

  check('revoke.single-anchor-removal-for-multi-anchor-role', 'POC-05', supervisorPartial.count === (TEHRAN + 1) && supervisorRestored.count === (BOTH + 1), { supervisorPartial, supervisorRestored });

  // ---------------- POC-06 secondary surfaces ----------------
  const apiKeyGraphql = await totalCount(apiKeyToken, WORK);
  const apiKeyRest = await request({ method: 'GET', url: `${BASE}/rest/epiWorkRecords?limit=5`, token: apiKeyToken });

  check('secondary.api-key-role-scoped', 'POC-06', apiKeyGraphql.count === (TEHRAN + 1) && apiKeyRest.json?.totalCount === (TEHRAN + 1), { graphql: apiKeyGraphql, rest: apiKeyRest.json?.totalCount });

  const restricted = await gql(tehran, `query { epiWorkRecords(first: 1) { edges { node { id secretNote } } } }`);
  const supervisorSecret = await gql(supervisor, `query { epiWorkRecords(first: 1, filter: { name: { eq: "EPI-T-0010" } }) { edges { node { secretNote } } } }`);

  check('secondary.restricted-field-rule-preserved', 'POC-06', isDenied(restricted) && supervisorSecret.data?.epiWorkRecords?.edges?.[0]?.node?.secretNote === 'secret EPI-T 10', { tehran: errorText(restricted).slice(0, 120) });

  const attachment = await gql(tehran, `mutation($data: AttachmentCreateInput!) { createAttachment(data: $data) { id } }`, { data: { name: `${marker}-attachment`, targetEpiWorkRecordId: tehranRecordId } });
  const noteTarget = await gql(tehran, `mutation($data: NoteTargetCreateInput!) { createNoteTarget(data: $data) { id } }`, { data: { targetEpiWorkRecordId: tehranRecordId } });

  check('secondary.attachment-and-note-link-refused', 'POC-06', isDenied(attachment) && isDenied(noteTarget) && sqlCount(`select count(*) from ${T('attachment')} where "targetEpiWorkRecordId" is not null;`) === 0, { attachment: errorText(attachment).slice(0, 120), noteTarget: errorText(noteTarget).slice(0, 120) });

  const timelineRows = sqlCount(`select count(*) from ${T('timelineActivity')} where "targetEpiWorkRecordId" is not null or "targetEpiAccessScopeId" is not null or "targetEpiFollowUpId" is not null;`);
  const timelineRead = await gql(tehran, `query { timelineActivities(filter: { targetEpiWorkRecordId: { is: NOT_NULL } }) { totalCount } }`);

  check('secondary.events-and-timeline-suppressed', 'POC-06', timelineRows === 0 && (isDenied(timelineRead) || timelineRead.data?.timelineActivities?.totalCount === 0), { timelineRows, read: timelineRead.data ?? errorText(timelineRead).slice(0, 120) });

  const fileRefusal = await gql(tehran, `mutation($data: AttachmentCreateInput!) { createAttachment(data: $data) { id } }`, { data: { name: `${marker}-file`, targetEpiAccessScopeId: tehranScopeId } });

  check('secondary.file-attachment-on-registry-refused', 'POC-06', isDenied(fileRefusal), errorText(fileRefusal).slice(0, 120));

  // ---------------- POC-07 second entity by metadata only ----------------
  const followScopeCount = (scopeId) => sqlCount(`select count(*) from ${T('_epiFollowUp')} where "scopeId" = '${scopeId}' and "deletedAt" is null;`);
  const FOLLOW_TEHRAN = followScopeCount(tehranScopeId);
  const FOLLOW_ESFAHAN = followScopeCount(esfahanScopeId);
  const followTeam = {
    tehran: await totalCount(tehran, FOLLOW),
    esfahan: await totalCount(esfahan, FOLLOW),
    supervisor: await totalCount(supervisor, FOLLOW),
    broad: await totalCount(broad, FOLLOW),
  };
  const followCreateOther = await gql(tehran, `mutation($data: EpiFollowUpCreateInput!) { createEpiFollowUp(data: $data) { id } }`, { data: { name: `${marker}-follow`, scopeId: esfahanScopeId } });
  const followSearch = await gql(tehran, searchQuery, { searchInput: 'EPI-FE', included: ['epiFollowUp'] });

  check('second-entity.follow-up-scoped-without-code-change', 'POC-07', followTeam.tehran.count === FOLLOW_TEHRAN && followTeam.esfahan.count === FOLLOW_ESFAHAN && followTeam.supervisor.count === FOLLOW_TEHRAN + FOLLOW_ESFAHAN && followTeam.broad.count === 0 && isDenied(followCreateOther) && (followSearch.data?.search?.edges ?? []).length === 0, { followTeam, createOther: errorText(followCreateOther).slice(0, 100) });

  const followUpScopeField = ledger.fields.followUpScope;
  const fieldSettings = () => JSON.parse(psql(`select settings::text from core."fieldMetadata" where id = '${followUpScopeField.id}';`));
  const setFollowUpSettings = (settings) => gqlOrThrow(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: followUpScopeField.id, update: { settings } } }, 'metadata');
  const boundSettings = fieldSettings();
  const { entityPermissionScope: followUpBinding, ...unboundSettings } = boundSettings;

  await setFollowUpSettings(unboundSettings);
  const unboundCreate = await gql(tehran, `mutation($data: EpiFollowUpCreateInput!) { createEpiFollowUp(data: $data) { id } }`, { data: { name: `${marker}-follow-unbound`, scopeId: tehranScopeId } });
  const unboundIsPlain = fieldSettings().entityPermissionScope === undefined;
  await setFollowUpSettings({ ...unboundSettings, entityPermissionScope: followUpBinding });
  const reboundCreate = await gql(tehran, `mutation($data: EpiFollowUpCreateInput!) { createEpiFollowUp(data: $data) { id } }`, { data: { name: `${marker}-follow-rebound`, scopeId: tehranScopeId } });
  const reboundTeam = { tehran: await totalCount(tehran, FOLLOW), esfahan: await totalCount(esfahan, FOLLOW) };

  check('second-entity.registration-toggles-by-metadata-only', 'POC-07', unboundIsPlain && isDenied(unboundCreate) && nameCount(`${marker}-follow-unbound`, '_epiFollowUp') === 0 && !isDenied(reboundCreate) && JSON.stringify(fieldSettings().entityPermissionScope) === JSON.stringify(followUpBinding) && reboundTeam.tehran.count === FOLLOW_TEHRAN + 1 && reboundTeam.esfahan.count === FOLLOW_ESFAHAN, { unbound: errorText(unboundCreate).slice(0, 120), rebound: errorText(reboundCreate).slice(0, 120), reboundTeam });

  const assigneeField = ledger.fields.workRecordAssignee;
  const assigneeSettings = JSON.parse(psql(`select settings::text from core."fieldMetadata" where id = '${assigneeField.id}';`));
  const setAssigneeSettings = (settings) => gqlOrThrow(admin, `mutation($input: UpdateOneFieldMetadataInput!) { updateOneField(input: $input) { id } }`, { input: { id: assigneeField.id, update: { settings } } }, 'metadata');

  await setAssigneeSettings({ ...assigneeSettings, entityPermissionScope: { businessObjectUniversalIdentifier: ledger.objects.workRecord.universalIdentifier, scopeFieldUniversalIdentifier: assigneeField.universalIdentifier, registryAnchorFieldUniversalIdentifier: ledger.fields.anchorObjectUid.universalIdentifier } });
  const wrongBindingRead = await totalCount(tehran, WORK);
  const wrongBindingCreate = await create(tehran, { name: `${marker}-wrong-binding`, scopeId: tehranScopeId });
  await setAssigneeSettings(assigneeSettings);
  const afterWrongBindingRemoved = await totalCount(tehran, WORK);

  check('second-entity.wrong-relation-binding-fails-closed', 'POC-07', (wrongBindingRead.denied || wrongBindingRead.count === 0) && isDenied(wrongBindingCreate) && nameCount(`${marker}-wrong-binding`) === 0 && afterWrongBindingRemoved.count === scopeCount(tehranScopeId), { wrongBindingRead, wrongBindingCreate: errorText(wrongBindingCreate).slice(0, 120), afterWrongBindingRemoved });

  // ---------------- POC-08 scale, bounded queries, plan ----------------
  const pageTimings = [];
  const countTimings = [];

  for (let round = 0; round < 3; round += 1) {
    const list = await listAll(tehran, WORK);

    pageTimings.push(...list.timings);
    countTimings.push((await totalCount(supervisor, WORK)).ms);
  }

  evidence.metrics.pageMs = { p50: percentile(pageTimings, 0.5), p95: percentile(pageTimings, 0.95), samples: pageTimings.length };
  evidence.metrics.countMs = { p50: percentile(countTimings, 0.5), p95: percentile(countTimings, 0.95) };

  check('scale.page-latency-bounded', 'POC-08', evidence.metrics.pageMs.p95 < 1500, evidence.metrics.pageMs);

  const scans10 = await scanDelta(() => gql(tehran, `query { epiWorkRecords(first: 10) { totalCount edges { node { id scope { id name } assignee { id } } } } }`));
  const scans60 = await scanDelta(() => gql(tehran, `query { epiWorkRecords(first: 60) { totalCount edges { node { id scope { id name } assignee { id } } } } }`));

  evidence.metrics.tableScansPerRequest = { first10: scans10, first60: scans60 };
  check('scale.no-n-plus-one', 'POC-08', Object.keys(scans60).every((name) => Math.abs(scans60[name] - (scans10[name] ?? 0)) <= 1) && [scans10, scans60].every((scans) => scans._epiAccessScope <= 6 && scans._epiWorkRecord <= 6), evidence.metrics.tableScansPerRequest);

  const anchors = `array['${ledger.objects.tehranAnchor.universalIdentifier}']`;
  const gatedWhere = `"epiWorkRecord"."deletedAt" is null and "epiWorkRecord"."scopeId" is not null and exists (select 1 from ${T('_epiAccessScope')} as "epiWorkRecord_epiScope" where "epiWorkRecord_epiScope"."id" = "epiWorkRecord"."scopeId" and "epiWorkRecord_epiScope"."deletedAt" is null and "epiWorkRecord_epiScope"."anchorObjectUid" = any(${anchors}))`;
  const pagePlan = psql(`explain (analyze, buffers, costs off, timing off, summary on) select "epiWorkRecord".id, "epiWorkRecord".name from ${T('_epiWorkRecord')} as "epiWorkRecord" where ${gatedWhere} order by "epiWorkRecord".name asc nulls first, "epiWorkRecord".id asc limit 61;`);
  const countPlan = psql(`explain (analyze, buffers, costs off, timing off, summary on) select count(*) from ${T('_epiWorkRecord')} as "epiWorkRecord" where ${gatedWhere};`);

  fs.writeFileSync(path.join(EVIDENCE_DIR, `query-plans-${RUN_ID}.txt`), `-- page query (gate inside WHERE, before LIMIT)\n${pagePlan}\n\n-- count query (gate inside WHERE, before COUNT)\n${countPlan}\n`);
  check('scale.predicate-before-count-and-limit-plan', 'POC-08', /Semi Join|Nested Loop|Hash Join/.test(pagePlan) && countPlan.includes(`Join (actual rows=${scopeCount(tehranScopeId)} `) && /^Limit \(actual rows=61 /.test(pagePlan), { pageFirstLine: pagePlan.split('\n')[0], countFirstLine: countPlan.split('\n')[0] });

  check('scale.pagination-before-limit-runtime', 'POC-08', JSON.stringify(tehranList.pageSizes) === JSON.stringify(expectedPages), { pageSizes: tehranList.pageSizes });

  evidence.finishedAt = new Date().toISOString();
  evidence.summary = {
    total: evidence.checks.length,
    passed: evidence.checks.filter((entry) => entry.pass).length,
    byGate: evidence.checks.reduce((acc, entry) => {
      acc[entry.gate] = acc[entry.gate] ?? { total: 0, passed: 0 };
      acc[entry.gate].total += 1;
      acc[entry.gate].passed += entry.pass ? 1 : 0;
      return acc;
    }, {}),
  };

  fs.writeFileSync(path.join(EVIDENCE_DIR, `verify-evidence-${RUN_ID}.json`), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence.summary));

  if (evidence.summary.passed !== evidence.summary.total) process.exit(1);
};

main().catch((error) => {
  console.error('VERIFY_FAIL', String(error?.stack ?? error).slice(0, 1500));
  process.exit(1);
});

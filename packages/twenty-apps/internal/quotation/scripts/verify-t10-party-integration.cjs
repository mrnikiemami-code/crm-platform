// T10 customer (Person/Company) accounting integration through the production REST path:
// authenticated HTTP → Nest → Workspace ORM → app worker → durable Mock vendor state.
// Every fixture is synthetic, created by this run, tracked by id and removed by id. Two
// fixture Mock connections isolate the vendor state; owner records, owner links, the
// default connection and outbound flags are digested before and compared after.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_API_URL || 'http://localhost:3002';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t10/integration');
fs.mkdirSync(outDir, { recursive: true });

const RIAL_MOCK = '8343ab54-eb2a-4fe2-bef9-403691f1135b';
const DEFAULT_CONNECTION = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const TAG = `T10F${stamp.slice(-6)}`;

const results = {};
const fixtures = { personIds: new Set(), companyIds: new Set(), connectionIds: new Set(), kvKeys: new Set(), linkIds: new Set() };

const sql = (query) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha = (value) => createHash('sha256').update(value).digest('hex');
const uuidFrom = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
// Same derivations as the inbound mapper and the outbound service.
const stableInbound = (namespace, connectionId, externalPartyId) => uuidFrom(sha(namespace + JSON.stringify([connectionId, externalPartyId])));
const stableCustomerId = (connectionId, externalPartyId) => stableInbound('quotation/accounting-customer:', connectionId, externalPartyId);
const stableLinkId = (connectionId, externalPartyId) => stableInbound('quotation/accounting-party-link:', connectionId, externalPartyId);
const outboundCreateOperationId = (connectionId, kind, internalPartyId) =>
  uuidFrom(sha(JSON.stringify(['quotation/party-outbound-v1', connectionId, kind, internalPartyId, 'CREATE', 'once'])));
const mockCodeFor = (operationId) => String(1000000000 + parseInt(sha(operationId).slice(0, 7), 16));

const rest = async (token, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(BASE + '/rest/quotation/actions', { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await response.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 300) }; }
  return { status: response.status, data };
};
const graphql = async (token, query, variables) => {
  const response = await fetch(BASE + '/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ query, variables }) });
  return response.json();
};
const metadata = async (token, query, variables) =>
  (await fetch(BASE + '/metadata', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ query, variables }) })).json();

// T10_ONLY narrows a diagnostic run; such a run never prints the success marker.
const ONLY = (process.env.T10_ONLY ?? '').split(',').filter(Boolean);
const run = async (id, fn) => {
  if (ONLY.length && !ONLY.some((prefix) => id.startsWith(prefix))) return;
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 700));
  }
};

// ---------- synthetic identities (unique per run, checked against all CRM rows) ----------
const seed7 = String(Number(stamp) % 10000000).padStart(7, '0');
const seed6 = seed7.slice(-6);
// One shared counter stays below 1000, so every generator keeps its fixed length.
let seq = 0;
const next = () => { seq += 1; assert.ok(seq < 1000, 'synthetic identity counter exhausted'); return seq; };
const personNational = () => `7${seed6}${String(next()).padStart(3, '0')}`;
const companyNational = () => `7${seed6}${String(next()).padStart(4, '0')}`;
const economicCode = () => `77${seed7}${String(next()).padStart(3, '0')}`;
const mobile10 = () => `9${seed6}${String(next()).padStart(3, '0')}`;
let remoteSeq = 0;
const remoteIdBase = 70000000 + (Number(stamp) % 900000) * 10;
const nextRemoteId = () => { remoteSeq += 1; return String(remoteIdBase + remoteSeq); };

const remotePerson = (label, overrides = {}) => {
  const id = nextRemoteId();
  return {
    externalPartyId: id, code: id, fullName: `${TAG} ${label}`, partyType: 'PERSON', partyTypeEvidence: 'VENDOR_EXPLICIT',
    firstName: TAG, lastName: label, nationalCode: personNational(), mobile: '0' + mobile10(), economicCode: null,
    remoteVersion: `t10-${id}-v1`, ...overrides,
  };
};
const remoteCompany = (label, overrides = {}) => {
  const id = nextRemoteId();
  const legal = companyNational();
  return {
    externalPartyId: id, code: id, fullName: `${TAG} ${label}`, partyType: 'COMPANY', partyTypeEvidence: 'VENDOR_EXPLICIT',
    companyName: `${TAG} ${label}`, nationalCode: null, legalNationalId: legal, mobile: '0' + mobile10(), economicCode: economicCode(),
    remoteVersion: `t10-${id}-v1`, ...overrides,
  };
};

// ---------- simulated vendor state ----------
const mockKey = (connectionId) => `acct-mock-catalog:v1:${connectionId}`;
const kvValue = (connectionId) => JSON.parse(sql(`select coalesce(value::text,'null') from core."keyValuePair" where key=${lit(mockKey(connectionId))} and "deletedAt" is null`) || 'null');
const kvMd5 = (connectionId, part = null) =>
  sql(`select coalesce(md5(${part ? `(value->${lit(part)})::text` : 'value::text'}),'absent') from core."keyValuePair" where key=${lit(mockKey(connectionId))} and "deletedAt" is null`) || 'absent';
const parties = (connectionId) => kvValue(connectionId)?.parties ?? [];
const partyById = (connectionId, externalPartyId) => parties(connectionId).find((row) => row.externalPartyId === externalPartyId) ?? null;
const writeKv = (connectionId, value) =>
  assert.ok(isUuid(sql(`update core."keyValuePair" set value=${lit(JSON.stringify(value))}::jsonb, "updatedAt"=now() where key=${lit(mockKey(connectionId))} returning id`)));
const patchParty = (connectionId, externalPartyId, patch) => {
  const value = kvValue(connectionId);
  const index = value.parties.findIndex((row) => row.externalPartyId === externalPartyId);
  assert.ok(index >= 0, 'fixture party missing ' + externalPartyId);
  value.parties[index] = { ...value.parties[index], ...patch };
  writeKv(connectionId, value);
};
const setFault = (connectionId, operation, fault) => {
  const value = kvValue(connectionId);
  value.faults = { [operation]: fault };
  writeKv(connectionId, value);
};
const seedKv = (connectionId, partyRows, items = []) => {
  const keyRow = sql(`select "workspaceId"::text||'|'||coalesce("applicationId"::text,'') from core."keyValuePair" where key=${lit(mockKey(RIAL_MOCK))}`);
  const [workspaceId, applicationId] = keyRow.split('|');
  assert.ok(isUuid(workspaceId), 'reference mock KV row missing');
  fixtures.kvKeys.add(mockKey(connectionId));
  sql(`insert into core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
       select gen_random_uuid(), ${lit(workspaceId)}::uuid, ${applicationId ? lit(applicationId) + '::uuid' : 'null'}, ${lit(mockKey(connectionId))},
         ${lit(JSON.stringify({ items, parties: partyRows, nextDocumentNumber: 500 }))}::jsonb, type, now(), now()
       from core."keyValuePair" where key=${lit(mockKey(RIAL_MOCK))}`);
};

// ---------- CRM reads ----------
const links = (connectionId, where = 'true') =>
  sql(`select coalesce(string_agg(id::text||'|'||"externalPartyId"||'|'||"internalPartyId"::text||'|'||coalesce("partyType"::text,'')||'|'||coalesce("remoteVersion",'')||'|'||coalesce("deletedAt"::text,''), ',' order by "externalPartyId"), '')
       from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(connectionId)} and ${where}`);
const linkFor = (connectionId, externalPartyId) => links(connectionId, `"externalPartyId"=${lit(externalPartyId)} and "deletedAt" is null`);
const linksOfCustomer = (connectionId, internalPartyId) => links(connectionId, `"internalPartyId"=${lit(internalPartyId)} and "deletedAt" is null`);
const ops = (connectionId, internalPartyId) =>
  sql(`select coalesce(string_agg(kind||':'||state||':'||coalesce("errorCode",'')||':'||attempts, ',' order by "createdAt"), '')
       from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(connectionId)} and "internalEntityId"=${lit(internalPartyId)}`);
const rowMd5 = (table, id) => sql(`select coalesce(md5(to_jsonb(t)::text),'absent') from "${schema}"."${table}" t where id=${lit(id)}`) || 'absent';
const exists = (table, id) => sql(`select count(*) from "${schema}"."${table}" where id=${lit(id)}`) === '1';
const counts = () => sql(`select concat_ws('|',
    (select count(*) from "${schema}".person), (select count(*) from "${schema}".company),
    (select count(*) from "${schema}"."_accountingPartyLink"), (select count(*) from "${schema}"."_accountingSyncOperation"))`);

// ---------- CRM fixtures through the native GraphQL API ----------
const createPerson = async (token, label, { national = personNational(), phone = mobile10(), email = null, economic = null, deleted = false } = {}) => {
  const data = { name: { firstName: TAG, lastName: label }, nationalCode: national, ...(economic ? { economicCode: economic } : {}),
    phones: { primaryPhoneNumber: phone, primaryPhoneCountryCode: 'IR', primaryPhoneCallingCode: '+98' },
    ...(email ? { emails: { primaryEmail: email } } : {}) };
  const body = await graphql(token, 'mutation($data: PersonCreateInput!) { createPerson(data: $data) { id updatedAt } }', { data });
  const id = body.data?.createPerson?.id;
  assert.ok(isUuid(id), 'createPerson failed: ' + JSON.stringify(body).slice(0, 400));
  fixtures.personIds.add(id);
  if (deleted) sql(`update "${schema}".person set "deletedAt"=now() where id=${lit(id)}`);
  return { id, national, phone, label };
};
const createCompany = async (token, label, { national = companyNational(), mobile = mobile10(), economic = economicCode(), email = null, registration = null } = {}) => {
  const data = { name: `${TAG} ${label}`, nationalCode: national, economicCode: economic, accountingMobile: '0' + mobile,
    ...(email ? { accountingEmail: email } : {}), ...(registration ? { registrationNumber: registration } : {}) };
  const body = await graphql(token, 'mutation($data: CompanyCreateInput!) { createCompany(data: $data) { id updatedAt } }', { data });
  const id = body.data?.createCompany?.id;
  assert.ok(isUuid(id), 'createCompany failed: ' + JSON.stringify(body).slice(0, 400));
  fixtures.companyIds.add(id);
  return { id, national, mobile, economic, label };
};
const updatedAt = (table, id) => new Date(sql(`select "updatedAt" from "${schema}"."${table}" where id=${lit(id)}`)).toISOString();

// ---------- accounting actions ----------
const previewPage = async (token, connectionId, { search = '', refresh = true } = {}) => {
  const rows = new Map();
  let cursor = null;
  for (let page = 0; page < 20; page += 1) {
    const response = await rest(token, { action: 'accounting-import-preview-parties-page', connectionId, search, cursor, pageSize: 25, refresh: refresh && page === 0 });
    assert.equal(response.data.success, true, 'preview page failed: ' + JSON.stringify(response.data).slice(0, 300));
    for (const row of response.data.page.rows) rows.set(row.externalPartyId, row);
    if (!response.data.page.hasNextPage) break;
    cursor = response.data.page.nextCursor;
  }
  return rows;
};
const apply = (token, connectionId, selections, allowRemoteVersionUpdate = false) =>
  rest(token, { action: 'accounting-import-apply-parties', connectionId, allowRemoteVersionUpdate, selections });
const outcomeRow = (response, externalPartyId) => (response.data.outcome?.results || []).find((row) => row.externalPartyId === externalPartyId);
const previewPush = (token, connectionId, internalPartyId, partyType) =>
  rest(token, { action: 'accounting-outbound-preview-party-push', connectionId, internalPartyId, partyType });
const executePush = (token, connectionId, internalPartyId, partyType, expectedFingerprint) =>
  rest(token, { action: 'accounting-outbound-execute-party-push', connectionId, internalPartyId, partyType, expectedFingerprint });
const pushNow = async (token, connectionId, internalPartyId, partyType) => {
  const preview = await previewPush(token, connectionId, internalPartyId, partyType);
  assert.equal(preview.data.success, true, 'preview-party-push failed: ' + JSON.stringify(preview.data).slice(0, 300));
  const executed = await executePush(token, connectionId, internalPartyId, partyType, preview.data.preview.fingerprint);
  return { preview: preview.data.preview, executed: executed.data };
};

const readFlags = async (token) => {
  const appId = sql(`select id from core.application where "universalIdentifier"=${lit(QUOTATION_APP)} and version like '0.1.%' order by "updatedAt" desc limit 1`);
  const one = await metadata(token, 'query($id: UUID!) { findOneApplication(id: $id) { applicationVariables { key value } } }', { id: appId });
  const vars = one.data?.findOneApplication?.applicationVariables || [];
  const value = (key) => vars.find((row) => row.key === key)?.value ?? null;
  return { appId, ACCOUNTING_OUTBOUND_ENABLED: value('ACCOUNTING_OUTBOUND_ENABLED'), ACCOUNTING_DOCUMENT_EXPORT_ENABLED: value('ACCOUNTING_DOCUMENT_EXPORT_ENABLED') };
};
const setFlag = async (token, appId, key, value) => {
  const body = await metadata(token, 'mutation($key: String!, $value: String!, $applicationId: UUID!) { updateOneApplicationVariable(key: $key, value: $value, applicationId: $applicationId) }',
    { key, value, applicationId: appId });
  assert.equal(body.data?.updateOneApplicationVariable, true, JSON.stringify(body).slice(0, 300));
};

const createFixtureConnection = async (token, label) => {
  const name = `${TAG} ${label}`;
  const save = await rest(token, { action: 'accounting-connection-save', name, adapterId: 'mock', settings: {
    baseUrl: 'http://mock.invalid', remoteUserId: '', defaultStorageId: '', moneyUnit: 'RIAL', transportApproved: false,
    specialCodes: { discount: false, duty: false, tax: false },
    financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'PARTY_UAT' } } });
  assert.equal(save.data.success, true, 'fixture connection save failed: ' + JSON.stringify(save.data).slice(0, 400));
  const id = (save.data.connections || []).find((row) => row.name === name)?.recordId;
  assert.ok(isUuid(id), 'fixture connection id missing');
  fixtures.connectionIds.add(id);
  assert.equal(sql(`select "adapterId"||'|'||"isDefault"::text from "${schema}"."_accountingConnection" where id=${lit(id)}`), 'mock|false');
  return id;
};

// ---------- preservation ----------
const ownerDigests = (runStartedAt) => ({
  persons: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}".person t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  companies: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}".company t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  partyLinks: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingPartyLink" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  operations: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingSyncOperation" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  connections: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingConnection" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  defaultKv: kvMd5(DEFAULT_CONNECTION),
  rialKv: kvMd5(RIAL_MOCK),
});

(async () => {
  const runStartedAt = sql('select now()::text');
  const admin = await mint('pilot.a@local.test', 'PilotPass123!');
  const limited = await mint('pilot.b@local.test', 'PilotPass123!');
  const adminMember = sql(`select id::text||'|'||coalesce("nameFirstName",'')||' '||coalesce("nameLastName",'') from "${schema}"."workspaceMember" where "userEmail"='pilot.a@local.test' and "deletedAt" is null limit 1`).split('|');
  const before = { digests: ownerDigests(runStartedAt), flags: await readFlags(admin), counts: counts() };
  results.meta = { stamp, tag: TAG, runStartedAt, adminMemberId: adminMember[0], before: { counts: before.counts, flags: { ACCOUNTING_OUTBOUND_ENABLED: before.flags.ACCOUNTING_OUTBOUND_ENABLED, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: before.flags.ACCOUNTING_DOCUMENT_EXPORT_ENABLED } } };
  console.log('BEFORE', JSON.stringify(results.meta.before));
  // Synthetic codes must be free across live and deleted CRM rows before the run uses them.
  assert.equal(sql(`select count(*) from (select "nationalCode" from "${schema}".person union all select "nationalCode" from "${schema}".company) t where "nationalCode" like ${lit('7' + seed6 + '%')}`), '0', 'synthetic national code range already in use');
  assert.equal(sql(`select count(*) from (select "phonesPrimaryPhoneNumber" as phone from "${schema}".person union all select "accountingMobile" from "${schema}".company) t
    where phone like ${lit('%9' + seed6 + '___')}`), '0', 'synthetic mobile range already in use');

  let F = null;
  let F2 = null;
  try {
    if (before.flags.ACCOUNTING_OUTBOUND_ENABLED !== 'true') await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', 'true');
    F = await createFixtureConnection(admin, 'PARTY');
    F2 = await createFixtureConnection(admin, 'ISOLATION');

    const R = {
      p1: remotePerson('P1'), c1: remoteCompany('C1'),
      pLink: remotePerson('PLINK'), cLink: remoteCompany('CLINK'),
      unknown: { ...remotePerson('UNKNOWN', { partyType: undefined, partyTypeEvidence: undefined, nationalCode: null, firstName: undefined, lastName: undefined }) },
      typeProbe: remotePerson('TYPEPROBE'),
      dupCodeA: remotePerson('DUPCODEA'), dupCodeB: null,
      dupNatA: remotePerson('DUPNATA'), dupNatB: null,
      dupLegalA: remoteCompany('DUPLEGALA'), dupLegalB: null,
      dupEcoA: remoteCompany('DUPECOA'), dupEcoB: null,
      dupMobA: remotePerson('DUPMOBA', { nationalCode: null }), dupMobB: null,
      // Explicit-target fixtures carry no national code so that only the link invariant decides.
      reverse: remotePerson('REVERSE', { nationalCode: null }),
      deletedMatch: null,
      tombstone: remotePerson('TOMB'),
      refresh: remotePerson('REFRESH'),
      profile: remotePerson('PROFILE', { address: 'نشانی حسابداری قدیم' }),
      rollback: remotePerson('ROLLBACK'),
      concurrent: remotePerson('CONCURRENT'),
      claimA: remotePerson('CLAIMA', { nationalCode: null }), claimB: remotePerson('CLAIMB', { nationalCode: null }),
      batchNew: remotePerson('BATCHNEW'), batchLink: remotePerson('BATCHLINK', { nationalCode: null }),
      replace: remotePerson('REPLACE', { accountingCode: 'V-T10', generalLedgerCode: '001', subsidiaryLedgerCode: '0012', detailLedgerCode: '00-T10',
        accountGroup: 'GROUP-T10', postalCode: '1234567890', fax: '0211234567', address: 'نشانی فقط حسابداری' }),
      vsOutbound: remotePerson('VSOUT'),
    };
    // The vendor customer code is the external id, so a duplicate code is a repeated external id.
    R.dupCodeB = remotePerson('DUPCODEB', { externalPartyId: R.dupCodeA.externalPartyId, code: R.dupCodeA.code });
    R.dupNatB = remotePerson('DUPNATB', { nationalCode: R.dupNatA.nationalCode });
    R.dupLegalB = remoteCompany('DUPLEGALB', { legalNationalId: R.dupLegalA.legalNationalId });
    R.dupEcoB = remoteCompany('DUPECOB', { economicCode: R.dupEcoA.economicCode });
    R.dupMobB = remotePerson('DUPMOBB', { nationalCode: null, mobile: R.dupMobA.mobile });

    // CRM-side fixtures.
    const crm = {
      pLink: await createPerson(admin, 'CRM-PLINK', { national: R.pLink.nationalCode, phone: R.pLink.mobile.slice(1), email: `plink.${stamp}@example.invalid` }),
      cLink: await createCompany(admin, 'CRM-CLINK', { national: R.cLink.legalNationalId, mobile: R.cLink.mobile.slice(1), economic: R.cLink.economicCode }),
      typeTarget: await createCompany(admin, 'CRM-TYPETARGET'),
      reverseTarget: await createPerson(admin, 'CRM-REVERSE'),
      deleted: await createPerson(admin, 'CRM-DELETED', { deleted: true }),
      refresh: await createPerson(admin, 'CRM-REFRESH', { national: R.refresh.nationalCode, phone: R.refresh.mobile.slice(1) }),
      profile: await createPerson(admin, 'CRM-PROFILE', { national: R.profile.nationalCode, phone: R.profile.mobile.slice(1) }),
      claimTarget: await createPerson(admin, 'CRM-CLAIM'),
      batchLink: await createPerson(admin, 'CRM-BATCHLINK'),
      outPerson: await createPerson(admin, 'OUT-PERSON', { email: `out.${stamp}@example.invalid` }),
      outCompany: await createCompany(admin, 'OUT-COMPANY', { email: `co.${stamp}@example.invalid`, registration: `REG-${stamp.slice(-5)}` }),
      e03Person: null, e03Company: null,
      vsOutbound: await createPerson(admin, 'CRM-VSOUT'),
      concurrentOutbound: await createPerson(admin, 'CONC-OUT'),
      distinctA: await createPerson(admin, 'DISTINCT-A'), distinctB: await createPerson(admin, 'DISTINCT-B'),
      flagsOff: await createPerson(admin, 'FLAGS-OFF'),
      stale: await createPerson(admin, 'STALE'),
      binding: await createPerson(admin, 'BINDING'),
      uncertain: await createPerson(admin, 'UNCERTAIN'),
      localFail: await createPerson(admin, 'LOCALFAIL'),
      retire: await createPerson(admin, 'RETIRE'),
    };
    R.deletedMatch = remotePerson('DELETEDMATCH', { nationalCode: crm.deleted.national });
    const e03RemotePerson = remotePerson('E03P');
    const e03RemoteCompany = remoteCompany('E03C');
    crm.e03Person = await createPerson(admin, 'CRM-E03P', { national: e03RemotePerson.nationalCode, phone: e03RemotePerson.mobile.slice(1) });
    crm.e03Company = await createCompany(admin, 'CRM-E03C', { national: e03RemoteCompany.legalNationalId, mobile: e03RemoteCompany.mobile.slice(1), economic: e03RemoteCompany.economicCode });

    const remoteRows = [...Object.values(R).filter(Boolean), e03RemotePerson, e03RemoteCompany]
      .map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)));
    seedKv(F, remoteRows, [{ code: `T10ITEM${stamp.slice(-5)}`, name: `${TAG} item`, stock: null, isActive: true, remoteVersion: 'item-v1', secondaryName: null,
      externalItemId: `T10ITEM${stamp.slice(-5)}`, sellPriceUnits: 1000, salesPriceUnits: [] }]);
    const isolatedRemote = remotePerson('ISOLATED');
    seedKv(F2, [isolatedRemote]);
    // Inbound create uses deterministic ids on the run's own connections; register them up front
    // so a scenario that creates unexpectedly is still cleaned up by identity.
    for (const row of [...remoteRows, isolatedRemote]) {
      for (const connectionId of [F, F2]) {
        fixtures.personIds.add(stableCustomerId(connectionId, row.externalPartyId));
        fixtures.companyIds.add(stableCustomerId(connectionId, row.externalPartyId));
      }
    }
    const itemsMd5 = kvMd5(F, 'items');

    // A tombstoned mapping for one vendor customer: it must be refused and stay byte-identical.
    const tombId = stableLinkId(F, R.tombstone.externalPartyId);
    sql(`insert into "${schema}"."_accountingPartyLink" (id, name, "connectionId", "externalPartyId", "internalPartyId", "partyType", "externalCode", "remoteVersion", "syncStatus", position,
           "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt", "deletedAt")
         values (${lit(tombId)}::uuid, ${lit(TAG + ' tomb')}, ${lit(F)}::uuid, ${lit(R.tombstone.externalPartyId)}, ${lit(crm.reverseTarget.id)}::uuid, 'PERSON', ${lit(R.tombstone.code)}, 'old', 'LINKED', 0,
           'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now() - interval '3 days', now() - interval '3 days', now() - interval '2 days')`);
    fixtures.linkIds.add(tombId);
    const tombMd5 = rowMd5('_accountingPartyLink', tombId);

    let rows = await previewPage(admin, F);

    await run('G06-preview-zero-writes', async () => {
      const beforeCounts = counts();
      const kvBefore = kvMd5(F);
      await previewPage(admin, F);
      await rest(admin, { action: 'accounting-import-preview-parties', connectionId: F });
      assert.equal(counts(), beforeCounts, 'preview wrote business rows');
      assert.equal(kvMd5(F), kvBefore, 'preview mutated vendor state');
      return { counts: beforeCounts, vendorMd5Unchanged: true };
    });

    await run('A01-preview-classification', async () => {
      const decision = (row) => `${rows.get(row.externalPartyId)?.decision}/${rows.get(row.externalPartyId)?.conflictCode ?? ''}/${rows.get(row.externalPartyId)?.resolvedPartyType ?? ''}`;
      const seen = {
        p1: decision(R.p1), c1: decision(R.c1), pLink: decision(R.pLink), cLink: decision(R.cLink), unknown: decision(R.unknown),
        dupCode: decision(R.dupCodeA), dupNat: decision(R.dupNatA), dupLegal: decision(R.dupLegalA), dupEco: decision(R.dupEcoA), dupMob: decision(R.dupMobA),
        deletedMatch: decision(R.deletedMatch),
      };
      assert.match(seen.p1, /^NEEDS_CRM_RECORD\/\/PERSON$/);
      assert.match(seen.c1, /^NEEDS_CRM_RECORD\/\/COMPANY$/);
      assert.match(seen.pLink, /^LINK_SUGGESTED\/\/PERSON$/);
      assert.match(seen.cLink, /^LINK_SUGGESTED\/\/COMPANY$/);
      assert.match(seen.unknown, /PARTY_TYPE_UNKNOWN\/UNKNOWN$/);
      assert.match(seen.dupCode, /^DUPLICATE_REMOTE_CODE\/DUPLICATE_REMOTE_CODE\//);
      assert.match(seen.dupNat, /\/NATIONAL_CODE_CONFLICT\//);
      assert.match(seen.dupLegal, /\/LEGAL_ID_CONFLICT\//);
      assert.match(seen.dupEco, /\/ECONOMIC_CODE_CONFLICT\//);
      assert.match(seen.dupMob, /\/AMBIGUOUS_MOBILE\//);
      assert.match(seen.deletedMatch, /\/CRM_CUSTOMER_DELETED\//);
      // Sensitive financial fields never leave the projection.
      for (const row of rows.values()) for (const key of ['creditLimitExact', 'settlementDays', 'balance', 'sourceObservation']) assert.ok(!(key in row), 'projection leaked ' + key);
      assert.equal(rows.get(R.pLink.externalPartyId).suggestedInternalPartyId, crm.pLink.id);
      assert.ok(rows.get(R.pLink.externalPartyId).crmUpdatedAt, 'crmUpdatedAt missing');
      return seen;
    });

    // ----- inbound A02/A03 and E01/E02 round trips -----
    let p1Id = null;
    let c1Id = null;
    await run('E01-person-round-trip', async () => {
      const created = await apply(admin, F, [{ externalPartyId: R.p1.externalPartyId, createNew: true }]);
      assert.equal(created.data.success, true, JSON.stringify(created.data).slice(0, 400));
      assert.equal(outcomeRow(created, R.p1.externalPartyId)?.status, 'CREATED_CUSTOMER');
      p1Id = stableCustomerId(F, R.p1.externalPartyId);
      fixtures.personIds.add(p1Id);
      const person = sql(`select "nameFirstName"||'|'||"nameLastName"||'|'||"nationalCode"||'|'||coalesce("phonesPrimaryPhoneNumber",'') from "${schema}".person where id=${lit(p1Id)} and "deletedAt" is null`);
      assert.equal(person.split('|')[2], R.p1.nationalCode);
      const linkBefore = linkFor(F, R.p1.externalPartyId);
      assert.equal(linkBefore.split('|')[2], p1Id);
      assert.equal(linkBefore.split('|')[3], 'PERSON');
      // Explicit supported update: CRM phone change pushed to the linked vendor customer.
      const phone = '021' + seed7;
      sql(`update "${schema}".person set "accountingPhone"=${lit(phone)}, "updatedAt"=now() where id=${lit(p1Id)}`);
      const pushed = await pushNow(admin, F, p1Id, 'PERSON');
      assert.equal(pushed.preview.mode, 'UPDATE');
      assert.equal(pushed.executed.success, true, JSON.stringify(pushed.executed).slice(0, 400));
      const remote = partyById(F, R.p1.externalPartyId);
      assert.equal(remote.firstPhone, phone, 'remote readback missing the update');
      assert.equal(remote.nationalCode, R.p1.nationalCode);
      const linkAfter = linkFor(F, R.p1.externalPartyId);
      assert.equal(linkAfter.split('|')[0], linkBefore.split('|')[0], 'link identity changed');
      assert.equal(linkAfter.split('|')[4], remote.remoteVersion, 'link not at the read-back version');
      return { person: p1Id, link: linkAfter.split('|')[0], remoteVersion: remote.remoteVersion, ops: ops(F, p1Id) };
    });

    await run('E02-company-round-trip', async () => {
      const created = await apply(admin, F, [{ externalPartyId: R.c1.externalPartyId, createNew: true }]);
      assert.equal(created.data.success, true, JSON.stringify(created.data).slice(0, 400));
      assert.equal(outcomeRow(created, R.c1.externalPartyId)?.status, 'CREATED_CUSTOMER');
      c1Id = stableCustomerId(F, R.c1.externalPartyId);
      fixtures.companyIds.add(c1Id);
      const company = sql(`select name||'|'||"nationalCode"||'|'||coalesce("economicCode",'')||'|'||coalesce("accountingMobile",'') from "${schema}".company where id=${lit(c1Id)} and "deletedAt" is null`).split('|');
      assert.equal(company[1], R.c1.legalNationalId, 'legal national id not stored on the native Company');
      assert.equal(company[2], R.c1.economicCode);
      assert.equal(sql(`select count(*) from "${schema}".person where id=${lit(c1Id)}`), '0', 'company created as a person');
      const linkBefore = linkFor(F, R.c1.externalPartyId);
      assert.equal(linkBefore.split('|')[3], 'COMPANY');
      const phone = '026' + seed7;
      sql(`update "${schema}".company set "accountingPhone"=${lit(phone)}, "updatedAt"=now() where id=${lit(c1Id)}`);
      const pushed = await pushNow(admin, F, c1Id, 'COMPANY');
      assert.equal(pushed.executed.success, true, JSON.stringify(pushed.executed).slice(0, 400));
      const remote = partyById(F, R.c1.externalPartyId);
      assert.equal(remote.firstPhone, phone);
      assert.equal(remote.legalNationalId, R.c1.legalNationalId);
      assert.equal(linkFor(F, R.c1.externalPartyId).split('|')[0], linkBefore.split('|')[0]);
      return { company: c1Id, legalNationalId: company[1], remoteVersion: remote.remoteVersion };
    });

    // ----- A04 link existing Person/Company; CRM-owned fields preserved -----
    await run('G09-G10-G12-link-existing', async () => {
      const personBefore = rowMd5('person', crm.pLink.id);
      const companyBefore = rowMd5('company', crm.cLink.id);
      const response = await apply(admin, F, [
        { externalPartyId: R.pLink.externalPartyId, createNew: true },
        { externalPartyId: R.cLink.externalPartyId, internalPartyId: crm.cLink.id, partyType: 'COMPANY' },
      ]);
      assert.equal(response.data.success, true, JSON.stringify(response.data).slice(0, 400));
      assert.equal(outcomeRow(response, R.pLink.externalPartyId)?.status, 'LINKED');
      assert.equal(outcomeRow(response, R.cLink.externalPartyId)?.status, 'LINKED');
      assert.equal(response.data.outcome.counts.createdCustomers, 0, 'linking created a customer');
      assert.equal(linkFor(F, R.pLink.externalPartyId).split('|')[2], crm.pLink.id);
      assert.equal(linkFor(F, R.cLink.externalPartyId).split('|')[2], crm.cLink.id);
      assert.equal(rowMd5('person', crm.pLink.id), personBefore, 'linking edited the CRM person');
      assert.equal(rowMd5('company', crm.cLink.id), companyBefore, 'linking edited the CRM company');
      return { counts: response.data.outcome.counts, personUnchanged: true, companyUnchanged: true };
    });

    // ----- A05 refresh existing link; explicit profile update (G05/G11/G24/G25) -----
    await run('G11-refresh-existing-link', async () => {
      const linked = await apply(admin, F, [{ externalPartyId: R.refresh.externalPartyId, createNew: true }]);
      assert.equal(outcomeRow(linked, R.refresh.externalPartyId)?.status, 'LINKED', JSON.stringify(linked.data).slice(0, 300));
      const personBefore = rowMd5('person', crm.refresh.id);
      patchParty(F, R.refresh.externalPartyId, { remoteVersion: R.refresh.remoteVersion + '-r2', address: 'نشانی جدید حسابداری' });
      rows = await previewPage(admin, F);
      const row = rows.get(R.refresh.externalPartyId);
      assert.equal(row.decision, 'REMOTE_CHANGED');
      const refreshed = await apply(admin, F, [{ externalPartyId: R.refresh.externalPartyId, createNew: true }], true);
      assert.equal(outcomeRow(refreshed, R.refresh.externalPartyId)?.status, 'LINK_UPDATED', JSON.stringify(refreshed.data).slice(0, 300));
      assert.equal(linkFor(F, R.refresh.externalPartyId).split('|')[4], R.refresh.remoteVersion + '-r2');
      assert.equal(rowMd5('person', crm.refresh.id), personBefore, 'refresh edited CRM fields');
      return { decision: row.decision, changeKind: row.changeKind, status: 'LINK_UPDATED' };
    });

    await run('G05-G24-G25-explicit-profile-update', async () => {
      const linked = await apply(admin, F, [{ externalPartyId: R.profile.externalPartyId, createNew: true }]);
      assert.equal(outcomeRow(linked, R.profile.externalPartyId)?.status, 'LINKED', JSON.stringify(linked.data).slice(0, 300));
      rows = await previewPage(admin, F);
      const row = rows.get(R.profile.externalPartyId);
      const changes = (row.profileChanges || []).map((change) => change.field);
      assert.ok(changes.length > 0, 'expected reviewable differences');
      const field = changes.includes('accountingAddress') ? 'accountingAddress' : changes[0];
      const selection = (extra) => ({ externalPartyId: R.profile.externalPartyId, internalPartyId: crm.profile.id, partyType: 'PERSON',
        updateProfile: true, profileFields: [field], reviewedRemoteVersion: row.remoteVersion, expectedCustomerUpdatedAt: row.crmUpdatedAt, ...extra });
      const staleRemote = await apply(admin, F, [selection({ reviewedRemoteVersion: 'not-reviewed' })]);
      const staleCrm = await apply(admin, F, [selection({ expectedCustomerUpdatedAt: '2001-01-01T00:00:00.000Z' })]);
      const remoteCode = staleRemote.data.success ? outcomeRow(staleRemote, R.profile.externalPartyId)?.code : staleRemote.data.code;
      const crmCode = staleCrm.data.success ? outcomeRow(staleCrm, R.profile.externalPartyId)?.code : staleCrm.data.code;
      assert.match(String(remoteCode), /REMOTE_STALE|PLAN_STALE|PREVIEW_STALE/);
      assert.match(String(crmCode), /CRM_STALE|PLAN_STALE|PREVIEW_STALE/);
      const nameBefore = sql(`select "nameFirstName"||'|'||"nameLastName"||'|'||"nationalCode"||'|'||coalesce("phonesPrimaryPhoneNumber",'') from "${schema}".person where id=${lit(crm.profile.id)}`);
      const updated = await apply(admin, F, [selection({})]);
      assert.equal(outcomeRow(updated, R.profile.externalPartyId)?.status, 'PROFILE_UPDATED', JSON.stringify(updated.data).slice(0, 400));
      const nameAfter = sql(`select "nameFirstName"||'|'||"nameLastName"||'|'||"nationalCode"||'|'||coalesce("phonesPrimaryPhoneNumber",'') from "${schema}".person where id=${lit(crm.profile.id)}`);
      assert.equal(nameAfter, nameBefore, 'fields outside the selection changed');
      // A field the user did not choose cannot be smuggled in.
      const unchosen = await apply(admin, F, [selection({ profileFields: ['notAField'] })]);
      assert.notEqual(unchosen.data.success === true && outcomeRow(unchosen, R.profile.externalPartyId)?.status === 'PROFILE_UPDATED', true);
      return { field, staleRemote: remoteCode, staleCrm: crmCode, updated: 'PROFILE_UPDATED', unchosen: unchosen.data.code ?? outcomeRow(unchosen, R.profile.externalPartyId)?.code };
    });

    // ----- refusals (G13–G23) with zero unintended writes -----
    await run('E04-G13-G23-identity-refusals', async () => {
      const beforeCounts = counts();
      const beforeTomb = rowMd5('_accountingPartyLink', tombId);
      const linkedOther = await apply(admin, F, [{ externalPartyId: R.reverse.externalPartyId, internalPartyId: crm.pLink.id, partyType: 'PERSON' }]);
      const outcome = {};
      const codeOf = (response, externalPartyId) => response.data.success ? outcomeRow(response, externalPartyId)?.code : response.data.code;
      outcome.reverseLink = codeOf(linkedOther, R.reverse.externalPartyId);
      const tries = [
        ['unknownType', { externalPartyId: R.unknown.externalPartyId, createNew: true }],
        ['typeMismatch', { externalPartyId: R.typeProbe.externalPartyId, internalPartyId: crm.typeTarget.id, partyType: 'COMPANY' }],
        ['duplicateCode', { externalPartyId: R.dupCodeA.externalPartyId, createNew: true }],
        ['duplicateNational', { externalPartyId: R.dupNatA.externalPartyId, createNew: true }],
        ['duplicateLegal', { externalPartyId: R.dupLegalA.externalPartyId, createNew: true }],
        ['duplicateEconomic', { externalPartyId: R.dupEcoA.externalPartyId, createNew: true }],
        ['ambiguousMobile', { externalPartyId: R.dupMobA.externalPartyId, createNew: true }],
        ['deletedCustomer', { externalPartyId: R.deletedMatch.externalPartyId, createNew: true }],
        ['tombstone', { externalPartyId: R.tombstone.externalPartyId, createNew: true }],
        // The same vendor customer may not be claimed by a second CRM record.
        ['duplicateExternalIdentity', { externalPartyId: R.pLink.externalPartyId, internalPartyId: crm.reverseTarget.id, partyType: 'PERSON' }],
      ];
      for (const [name, selection] of tries) {
        const response = await apply(admin, F, [selection]);
        outcome[name] = codeOf(response, selection.externalPartyId);
      }
      assert.match(String(outcome.reverseLink), /REVERSE_LINK_CONFLICT|ALREADY_LINKED/);
      assert.match(String(outcome.unknownType), /PARTY_TYPE_UNKNOWN/);
      assert.match(String(outcome.typeMismatch), /PARTY_TYPE_MISMATCH/);
      assert.match(String(outcome.duplicateCode), /DUPLICATE_REMOTE_CODE/);
      assert.match(String(outcome.duplicateNational), /NATIONAL_CODE_CONFLICT/);
      assert.match(String(outcome.duplicateLegal), /LEGAL_ID_CONFLICT/);
      assert.match(String(outcome.duplicateEconomic), /ECONOMIC_CODE_CONFLICT/);
      assert.match(String(outcome.ambiguousMobile), /AMBIGUOUS_MOBILE/);
      assert.match(String(outcome.deletedCustomer), /CRM_CUSTOMER_DELETED/);
      assert.match(String(outcome.tombstone), /MAPPING_DELETED|TOMBSTONE|RETIRED/);
      assert.match(String(outcome.duplicateExternalIdentity), /REVERSE_LINK_CONFLICT|PLAN_STALE|LINKED_TARGET_MISMATCH|ALREADY_LINKED|PARTY_TYPE_MISMATCH/);
      assert.equal(counts(), beforeCounts, 'a refusal wrote business rows');
      assert.equal(rowMd5('_accountingPartyLink', tombId), beforeTomb, 'tombstone changed');
      assert.equal(beforeTomb, tombMd5);
      assert.equal(sql(`select "deletedAt" is not null from "${schema}".person where id=${lit(crm.deleted.id)}`), 't', 'deleted customer was restored');
      return outcome;
    });

    // ----- E05 / G27 / G28 actual rollback after a native customer write -----
    await run('E05-G27-G28-inbound-rollback', async () => {
      const linkId = stableLinkId(F, R.rollback.externalPartyId);
      const customerId = stableCustomerId(F, R.rollback.externalPartyId);
      // A row already holding the deterministic link id makes the link insert fail after the
      // native Person insert in the same transaction.
      sql(`insert into "${schema}"."_accountingPartyLink" (id, name, "connectionId", "externalPartyId", "internalPartyId", "partyType", "externalCode", "remoteVersion", "syncStatus", position,
             "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
           values (${lit(linkId)}::uuid, ${lit(TAG + ' blocker')}, ${lit(F2)}::uuid, ${lit('blocker-' + stamp)}, ${lit(crm.claimTarget.id)}::uuid, 'PERSON', 'blocker', 'blocker', 'LINKED', 0,
             'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now(), now())`);
      fixtures.linkIds.add(linkId);
      const response = await apply(admin, F, [{ externalPartyId: R.rollback.externalPartyId, createNew: true }]);
      const row = outcomeRow(response, R.rollback.externalPartyId);
      assert.equal(row?.status, 'REFUSED', JSON.stringify(response.data).slice(0, 400));
      const refusedDetail = (response.data.outcome.refused || []).find((entry) => entry.externalPartyId === R.rollback.externalPartyId)?.detail || '';
      assert.match(refusedDetail, /MAPPING_WRITE/, 'failure did not happen after the customer write: ' + refusedDetail);
      assert.equal(exists('person', customerId), false, 'orphan native Person after rollback');
      assert.equal(linkFor(F, R.rollback.externalPartyId), '', 'partial active mapping after rollback');
      assert.equal(sql(`select "connectionId"::text||'|'||"externalPartyId" from "${schema}"."_accountingPartyLink" where id=${lit(linkId)}`), `${F2}|blocker-${stamp}`, 'blocker row changed');
      sql(`delete from "${schema}"."_accountingPartyLink" where id=${lit(linkId)}`);
      fixtures.linkIds.delete(linkId);
      // With the blocker removed the same row succeeds: the earlier failure left nothing behind.
      const retried = await apply(admin, F, [{ externalPartyId: R.rollback.externalPartyId, createNew: true }]);
      assert.equal(outcomeRow(retried, R.rollback.externalPartyId)?.status, 'CREATED_CUSTOMER', JSON.stringify(retried.data).slice(0, 300));
      fixtures.personIds.add(customerId);
      return { code: row.code, stage: refusedDetail.split(':').slice(1, 2).join('').trim(), orphanPerson: false, partialLink: false, retry: 'CREATED_CUSTOMER' };
    });

    // ----- G29 independent row reporting -----
    await run('G29-batch-reporting', async () => {
      const response = await apply(admin, F, [
        { externalPartyId: R.batchNew.externalPartyId, createNew: true },
        { externalPartyId: R.batchLink.externalPartyId, internalPartyId: crm.batchLink.id, partyType: 'PERSON' },
        { externalPartyId: R.unknown.externalPartyId, createNew: true },
        { externalPartyId: R.p1.externalPartyId, createNew: true },
      ], true);
      assert.equal(response.data.success, true, JSON.stringify(response.data).slice(0, 400));
      fixtures.personIds.add(stableCustomerId(F, R.batchNew.externalPartyId));
      const byId = Object.fromEntries(response.data.outcome.results.map((row) => [row.externalPartyId, row.status + (row.code ? ':' + row.code : '')]));
      assert.equal(byId[R.batchNew.externalPartyId], 'CREATED_CUSTOMER');
      assert.equal(byId[R.batchLink.externalPartyId], 'LINKED');
      assert.match(byId[R.unknown.externalPartyId], /^REFUSED:PARTY_TYPE_UNKNOWN/);
      assert.match(byId[R.p1.externalPartyId], /^UNCHANGED/);
      const c = response.data.outcome.counts;
      assert.deepEqual({ createdCustomers: c.createdCustomers, createdLinks: c.createdLinks, refused: c.refused, unchanged: c.unchanged, notProcessed: c.notProcessed },
        { createdCustomers: 1, createdLinks: 2, refused: 1, unchanged: 1, notProcessed: 0 });
      return { results: byId, counts: c };
    });

    // ----- E06 concurrency -----
    await run('E06-G30-same-remote-concurrent', async () => {
      const responses = await Promise.all([1, 2, 3, 4].map(() => apply(admin, F, [{ externalPartyId: R.concurrent.externalPartyId, createNew: true }])));
      const statuses = responses.map((response) => response.data.success ? outcomeRow(response, R.concurrent.externalPartyId)?.status + ':' + (outcomeRow(response, R.concurrent.externalPartyId)?.code ?? '') : 'FAIL:' + response.data.code);
      const customerId = stableCustomerId(F, R.concurrent.externalPartyId);
      fixtures.personIds.add(customerId);
      assert.equal(statuses.filter((status) => status.startsWith('CREATED_CUSTOMER')).length, 1, 'expected exactly one creation: ' + statuses.join(','));
      assert.equal(sql(`select count(*) from "${schema}".person where "nationalCode"=${lit(R.concurrent.nationalCode)}`), '1', 'duplicate customer');
      assert.equal(linkFor(F, R.concurrent.externalPartyId).split(',').length, 1);
      return { statuses };
    });

    await run('E06-competing-claims-one-crm-record', async () => {
      const [a, b] = await Promise.all([
        apply(admin, F, [{ externalPartyId: R.claimA.externalPartyId, internalPartyId: crm.claimTarget.id, partyType: 'PERSON' }]),
        apply(admin, F, [{ externalPartyId: R.claimB.externalPartyId, internalPartyId: crm.claimTarget.id, partyType: 'PERSON' }]),
      ]);
      const statuses = [outcomeRow(a, R.claimA.externalPartyId), outcomeRow(b, R.claimB.externalPartyId)].map((row) => row?.status + ':' + (row?.code ?? ''));
      assert.equal(statuses.filter((status) => status.startsWith('LINKED')).length, 1, statuses.join(','));
      assert.match(statuses.find((status) => !status.startsWith('LINKED')), /REFUSED:(REVERSE_LINK_CONFLICT|PLAN_STALE|ACCOUNTING_PARTY_PLAN_STALE)/);
      assert.equal(linksOfCustomer(F, crm.claimTarget.id).split(',').filter(Boolean).length, 1);
      return { statuses };
    });

    await run('E06-G31-inbound-vs-outbound-link', async () => {
      const preview = await previewPush(admin, F, crm.vsOutbound.id, 'PERSON');
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
      const vendorBefore = parties(F).length;
      const [outbound, inbound] = await Promise.all([
        executePush(admin, F, crm.vsOutbound.id, 'PERSON', preview.data.preview.fingerprint),
        apply(admin, F, [{ externalPartyId: R.vsOutbound.externalPartyId, internalPartyId: crm.vsOutbound.id, partyType: 'PERSON' }]),
      ]);
      const inboundRow = outcomeRow(inbound, R.vsOutbound.externalPartyId);
      const active = linksOfCustomer(F, crm.vsOutbound.id).split(',').filter(Boolean);
      assert.equal(active.length, 1, 'conflicting mappings for one customer: ' + active.join(';'));
      const outboundWon = outbound.data.success === true;
      const inboundWon = inboundRow?.status === 'LINKED';
      assert.ok(outboundWon !== inboundWon, `exactly one side must win: outbound=${JSON.stringify(outbound.data).slice(0, 200)} inbound=${JSON.stringify(inboundRow)}`);
      assert.equal(parties(F).length, vendorBefore + (outboundWon ? 1 : 0), 'vendor write count mismatch');
      return { winner: outboundWon ? 'OUTBOUND' : 'INBOUND', loser: outboundWon ? inboundRow?.code : outbound.data.code, activeLinks: 1, ops: ops(F, crm.vsOutbound.id) };
    });

    // ----- outbound create (G32/G33), unsupported fields (G39), readback (G40-G42), actor (G43) -----
    let outPersonRemote = null;
    await run('G32-G39-G40-G41-G42-G43-outbound-create-person', async () => {
      const preview = await previewPush(admin, F, crm.outPerson.id, 'PERSON');
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
      assert.equal(preview.data.preview.mode, 'CREATE');
      assert.ok(preview.data.preview.unsupportedFields.includes('email'), 'email should be listed as not transmitted');
      assert.ok(preview.data.preview.unsupportedFields.includes('nameSplit'));
      const executed = await executePush(admin, F, crm.outPerson.id, 'PERSON', preview.data.preview.fingerprint);
      assert.equal(executed.data.success, true, JSON.stringify(executed.data).slice(0, 400));
      const externalPartyId = executed.data.outcome.externalPartyId;
      assert.match(externalPartyId, /^[1-9]\d*$/, 'vendor id must be a positive integer');
      const remote = partyById(F, externalPartyId);
      assert.ok(remote, 'created customer not read back from the vendor state');
      assert.equal(remote.nationalCode, crm.outPerson.national);
      assert.ok(!('email' in remote) && !('emails' in remote), 'email transmitted to the vendor');
      assert.equal(remote.code, executed.data.outcome.externalCode);
      const link = linkFor(F, externalPartyId).split('|');
      assert.equal(link[2], crm.outPerson.id);
      assert.equal(link[4], remote.remoteVersion);
      const op = sql(`select state||'|'||coalesce("externalDocumentId",'')||'|'||coalesce("createdByWorkspaceMemberId"::text,'')||'|'||coalesce("payloadSnapshot",'') from "${schema}"."_accountingSyncOperation"
          where "connectionId"=${lit(F)} and "internalEntityId"=${lit(crm.outPerson.id)}`).split('|');
      assert.equal(op[0], 'SUCCEEDED');
      assert.equal(op[1], externalPartyId);
      assert.equal(op[2], adminMember[0], 'actor not recorded');
      assert.ok(!op.slice(3).join('|').includes(crm.outPerson.national), 'ledger snapshot contains a national code');
      const linkActor = sql(`select coalesce("createdByWorkspaceMemberId"::text,'') from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(F)} and "externalPartyId"=${lit(externalPartyId)}`);
      assert.equal(linkActor, adminMember[0]);
      outPersonRemote = externalPartyId;
      return { externalPartyId, externalCode: remote.code, remoteVersion: remote.remoteVersion, actor: op[2], unsupported: preview.data.preview.unsupportedFields };
    });

    await run('G33-G39-outbound-create-company', async () => {
      const preview = await previewPush(admin, F, crm.outCompany.id, 'COMPANY');
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
      assert.ok(preview.data.preview.unsupportedFields.includes('email'));
      assert.ok(preview.data.preview.unsupportedFields.includes('registrationNumber'));
      const executed = await executePush(admin, F, crm.outCompany.id, 'COMPANY', preview.data.preview.fingerprint);
      assert.equal(executed.data.success, true, JSON.stringify(executed.data).slice(0, 400));
      const remote = partyById(F, executed.data.outcome.externalPartyId);
      assert.equal(remote.legalNationalId, crm.outCompany.national);
      assert.equal(remote.economicCode, crm.outCompany.economic);
      assert.ok(!('registrationNumber' in remote) && !('email' in remote), 'unsupported company field transmitted');
      assert.equal(linkFor(F, executed.data.outcome.externalPartyId).split('|')[3], 'COMPANY');
      return { externalPartyId: executed.data.outcome.externalPartyId };
    });

    await run('G36-G37-G46-outbound-update-and-already-completed', async () => {
      const firstPreview = await previewPush(admin, F, crm.outPerson.id, 'PERSON');
      // The create already succeeded: replaying its confirmed preview reports, never re-creates.
      const createOp = sql(`select "payloadFingerprint" from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(F)} and "internalEntityId"=${lit(crm.outPerson.id)} and kind='PARTY_CREATE'`);
      const vendorBefore = parties(F).length;
      const replay = await executePush(admin, F, crm.outPerson.id, 'PERSON', createOp);
      assert.equal(replay.data.success, true, JSON.stringify(replay.data).slice(0, 300));
      assert.equal(replay.data.alreadyCompleted, true);
      assert.equal(replay.data.outcome.externalPartyId, outPersonRemote);
      assert.equal(parties(F).length, vendorBefore, 'replay created a vendor customer');
      assert.equal(firstPreview.data.preview.mode, 'UPDATE');
      sql(`update "${schema}".person set "accountingPhone"=${lit('031' + seed7)}, "updatedAt"=now() where id=${lit(crm.outPerson.id)}`);
      const personPush = await pushNow(admin, F, crm.outPerson.id, 'PERSON');
      assert.equal(personPush.executed.success, true, JSON.stringify(personPush.executed).slice(0, 300));
      assert.equal(partyById(F, outPersonRemote).firstPhone, '031' + seed7);
      const companyLink = sql(`select "externalPartyId" from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(F)} and "internalPartyId"=${lit(crm.outCompany.id)} and "deletedAt" is null`);
      sql(`update "${schema}".company set "accountingFax"=${lit('041' + seed7)}, "updatedAt"=now() where id=${lit(crm.outCompany.id)}`);
      const companyPush = await pushNow(admin, F, crm.outCompany.id, 'COMPANY');
      assert.equal(companyPush.executed.success, true, JSON.stringify(companyPush.executed).slice(0, 300));
      assert.equal(partyById(F, companyLink).fax, '041' + seed7);
      return { replay: 'alreadyCompleted', personUpdate: partyById(F, outPersonRemote).remoteVersion, companyUpdate: partyById(F, companyLink).remoteVersion };
    });

    // ----- E09 / B05 / G38 full replacement keeps remote-only fields -----
    await run('E09-G38-full-replacement', async () => {
      const linked = await apply(admin, F, [{ externalPartyId: R.replace.externalPartyId, createNew: true }]);
      assert.equal(outcomeRow(linked, R.replace.externalPartyId)?.status, 'CREATED_CUSTOMER', JSON.stringify(linked.data).slice(0, 300));
      const customerId = stableCustomerId(F, R.replace.externalPartyId);
      fixtures.personIds.add(customerId);
      const beforeRemote = partyById(F, R.replace.externalPartyId);
      sql(`update "${schema}".person set "accountingSecondPhone"=${lit('051' + seed7)}, "updatedAt"=now() where id=${lit(customerId)}`);
      const pushed = await pushNow(admin, F, customerId, 'PERSON');
      assert.equal(pushed.executed.success, true, JSON.stringify(pushed.executed).slice(0, 300));
      const afterRemote = partyById(F, R.replace.externalPartyId);
      const changed = Object.keys({ ...beforeRemote, ...afterRemote }).filter((key) => JSON.stringify(beforeRemote[key] ?? null) !== JSON.stringify(afterRemote[key] ?? null));
      assert.deepEqual(changed.sort(), ['remoteVersion', 'secondPhone'].sort(), 'non-target fields changed: ' + changed.join(','));
      for (const key of ['accountingCode', 'generalLedgerCode', 'subsidiaryLedgerCode', 'detailLedgerCode', 'accountGroup', 'postalCode', 'fax', 'address']) {
        assert.equal(afterRemote[key], beforeRemote[key], key + ' not preserved');
      }
      return { changed, preserved: ['accountingCode', 'generalLedgerCode', 'subsidiaryLedgerCode', 'detailLedgerCode', 'accountGroup', 'postalCode', 'fax', 'address'] };
    });

    // ----- E03 / B03 / G34 / G35 link to an existing remote customer, no second vendor copy -----
    await run('E03-G34-G35-link-existing-remote', async () => {
      const vendorBefore = parties(F).length;
      const personPreview = await previewPush(admin, F, crm.e03Person.id, 'PERSON');
      const companyPreview = await previewPush(admin, F, crm.e03Company.id, 'COMPANY');
      for (const [preview, remote] of [[personPreview, e03RemotePerson], [companyPreview, e03RemoteCompany]]) {
        assert.equal(preview.data.success, true, remote.partyType + ' ' + JSON.stringify(preview.data).slice(0, 300) + ' crm=' +
          sql(`select concat_ws('|', "nameFirstName", "nameLastName", "nationalCode", "phonesPrimaryPhoneNumber", "deletedAt") from "${schema}".person where id=${lit(crm.e03Person.id)}`) +
          ' links=' + linksOfCustomer(F, crm.e03Person.id));
        assert.equal(preview.data.preview.blockedCode, 'ASAN_CUSTOMER_ALREADY_EXISTS');
        assert.equal(preview.data.preview.canExecute, false);
        assert.deepEqual(preview.data.preview.candidates.map((row) => row.externalPartyId), [remote.externalPartyId]);
      }
      const refusedCreate = await executePush(admin, F, crm.e03Person.id, 'PERSON', personPreview.data.preview.fingerprint);
      assert.equal(refusedCreate.data.success, false);
      assert.equal(refusedCreate.data.code, 'ASAN_CUSTOMER_ALREADY_EXISTS');
      const linked = await apply(admin, F, [
        { externalPartyId: e03RemotePerson.externalPartyId, internalPartyId: crm.e03Person.id, partyType: 'PERSON' },
        { externalPartyId: e03RemoteCompany.externalPartyId, internalPartyId: crm.e03Company.id, partyType: 'COMPANY' },
      ]);
      assert.equal(outcomeRow(linked, e03RemotePerson.externalPartyId)?.status, 'LINKED', JSON.stringify(linked.data).slice(0, 300));
      assert.equal(outcomeRow(linked, e03RemoteCompany.externalPartyId)?.status, 'LINKED');
      assert.equal(parties(F).length, vendorBefore, 'a vendor customer was created');
      const after = await previewPush(admin, F, crm.e03Person.id, 'PERSON');
      assert.equal(after.data.preview.mode, 'UPDATE');
      assert.equal(after.data.preview.externalPartyId, e03RemotePerson.externalPartyId);
      return { candidates: [e03RemotePerson.externalPartyId, e03RemoteCompany.externalPartyId], refusedCreate: refusedCreate.data.code, vendorCopiesAdded: 0, nextMode: 'UPDATE' };
    });

    // ----- concurrency: same CRM customer CREATE, distinct customers, retirement -----
    await run('E06-G45-G52-concurrent-outbound', async () => {
      const preview = await previewPush(admin, F, crm.concurrentOutbound.id, 'PERSON');
      const vendorBefore = parties(F).length;
      const same = await Promise.all([1, 2, 3].map(() => executePush(admin, F, crm.concurrentOutbound.id, 'PERSON', preview.data.preview.fingerprint)));
      const outcomes = same.map((response) => response.data.success ? (response.data.alreadyCompleted ? 'ALREADY' : 'OK') : response.data.code);
      assert.equal(outcomes.filter((outcome) => outcome === 'OK').length, 1, outcomes.join(','));
      assert.ok(outcomes.every((outcome) => ['OK', 'ALREADY', 'ACCOUNTING_PARTY_REPLAY_BLOCKED'].includes(outcome)), outcomes.join(','));
      assert.equal(parties(F).filter((row) => row.nationalCode === crm.concurrentOutbound.national).length, 1, 'duplicate vendor customer');
      assert.equal(linksOfCustomer(F, crm.concurrentOutbound.id).split(',').filter(Boolean).length, 1);
      const itemsBefore = kvMd5(F, 'items');
      const [a, b] = await Promise.all([pushNow(admin, F, crm.distinctA.id, 'PERSON'), pushNow(admin, F, crm.distinctB.id, 'PERSON')]);
      assert.equal(a.executed.success, true, JSON.stringify(a.executed).slice(0, 200));
      assert.equal(b.executed.success, true, JSON.stringify(b.executed).slice(0, 200));
      const national = parties(F).map((row) => row.nationalCode);
      assert.ok(national.includes(crm.distinctA.national) && national.includes(crm.distinctB.national), 'a concurrent vendor write was lost');
      assert.equal(parties(F).length, vendorBefore + 3);
      assert.equal(kvMd5(F, 'items'), itemsBefore, 'customer writes changed the durable catalog');
      assert.equal(kvMd5(F, 'items'), itemsMd5);
      return { sameCustomer: outcomes, distinct: [a.executed.outcome.externalPartyId, b.executed.outcome.externalPartyId], catalogPreserved: true };
    });

    await run('E06-customer-vs-connection-retirement', async () => {
      const preview = await previewPush(admin, F2, crm.retire.id, 'PERSON');
      assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
      const [pushed, retired] = await Promise.all([
        executePush(admin, F2, crm.retire.id, 'PERSON', preview.data.preview.fingerprint),
        rest(admin, { action: 'accounting-connection-deactivate', connectionId: F2 }),
      ]);
      const active = sql(`select "isActive"::text from "${schema}"."_accountingConnection" where id=${lit(F2)}`);
      const remoteCount = parties(F2).filter((row) => row.nationalCode === crm.retire.national).length;
      const linkCount = linksOfCustomer(F2, crm.retire.id).split(',').filter(Boolean).length;
      // Either the push committed before retirement (one vendor copy, one link) or it was
      // refused with nothing written; never a vendor write without a decided local state.
      if (pushed.data.success) assert.deepEqual([remoteCount, linkCount], [1, 1]);
      else assert.deepEqual([remoteCount, linkCount], [0, 0]);
      const after = await previewPush(admin, F2, crm.retire.id, 'PERSON');
      if (active === 'false') assert.notEqual(after.data.success, true, 'inactive connection still previews');
      return { push: pushed.data.success ? 'SUCCEEDED' : pushed.data.code, retire: retired.data.success, active, remoteCount, linkCount, afterRetirement: after.data.code ?? 'success' };
    });

    // ----- stale outbound preview (G47), stale remote (C04), stale dataset binding (G26) -----
    await run('G47-C04-G26-stale-outbound', async () => {
      const stalePreview = await previewPush(admin, F, crm.stale.id, 'PERSON');
      sql(`update "${schema}".person set "accountingFax"=${lit('061' + seed7)}, "updatedAt"=now() where id=${lit(crm.stale.id)}`);
      const stale = await executePush(admin, F, crm.stale.id, 'PERSON', stalePreview.data.preview.fingerprint);
      assert.equal(stale.data.success, false);
      assert.equal(stale.data.code, 'ACCOUNTING_PARTY_PREVIEW_STALE');
      assert.equal(ops(F, crm.stale.id), '', 'stale preview claimed an operation');
      // C04: the vendor record moved after the link was written.
      const remoteChanged = await (async () => {
        patchParty(F, R.p1.externalPartyId, { remoteVersion: partyById(F, R.p1.externalPartyId).remoteVersion + '-x' });
        const preview = await previewPush(admin, F, p1Id, 'PERSON');
        return preview.data.success ? preview.data.preview.blockedCode : preview.data.code;
      })();
      assert.match(String(remoteChanged), /CONFLICT_REMOTE_CHANGED|REMOTE_STALE/);
      // G26: dataset binding changed between preview and confirmation.
      const bindingPreview = await previewPush(admin, F, crm.binding.id, 'PERSON');
      const bindingBefore = sql(`select coalesce("datasetBindingId"::text,'') from "${schema}"."_accountingConnection" where id=${lit(F)}`);
      sql(`update "${schema}"."_accountingConnection" set "datasetBindingId"=gen_random_uuid() where id=${lit(F)}`);
      const binding = await executePush(admin, F, crm.binding.id, 'PERSON', bindingPreview.data.preview.fingerprint);
      sql(`update "${schema}"."_accountingConnection" set "datasetBindingId"=${bindingBefore ? lit(bindingBefore) + '::uuid' : 'null'} where id=${lit(F)}`);
      assert.equal(binding.data.success, false);
      assert.match(String(binding.data.code), /PREVIEW_STALE|DATASET|BINDING/);
      assert.equal(ops(F, crm.binding.id), '');
      return { stalePreview: stale.data.code, staleRemote: remoteChanged, staleBinding: binding.data.code };
    });

    // ----- E07 / C02 / G48 commit then timeout; reconciliation by explicit link -----
    await run('E07-G44-G48-uncertain-outcome', async () => {
      setFault(F, 'createParty', 'COMMIT_THEN_TIMEOUT');
      const preview = await previewPush(admin, F, crm.uncertain.id, 'PERSON');
      const first = await executePush(admin, F, crm.uncertain.id, 'PERSON', preview.data.preview.fingerprint);
      assert.equal(first.data.success, false);
      assert.equal(first.data.code, 'ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED');
      const copies = () => parties(F).filter((row) => row.nationalCode === crm.uncertain.national);
      assert.equal(copies().length, 1, 'vendor did not commit exactly once');
      assert.equal(ops(F, crm.uncertain.id), 'PARTY_CREATE:MANUAL_EXPORT_REQUIRED:RECONCILIATION_REQUIRED:1');
      assert.equal(kvValue(F).faults?.createParty, undefined, 'fault not consumed');
      const retry = await executePush(admin, F, crm.uncertain.id, 'PERSON', preview.data.preview.fingerprint);
      assert.equal(retry.data.code, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
      const again = await previewPush(admin, F, crm.uncertain.id, 'PERSON');
      assert.equal(again.data.preview.blockedCode, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
      assert.equal(again.data.preview.openOperation?.state, 'MANUAL_EXPORT_REQUIRED');
      assert.equal(copies().length, 1, 'retry duplicated the vendor customer');
      const committed = copies()[0];
      const reconciled = await apply(admin, F, [{ externalPartyId: committed.externalPartyId, internalPartyId: crm.uncertain.id, partyType: 'PERSON' }]);
      assert.equal(outcomeRow(reconciled, committed.externalPartyId)?.status, 'LINKED', JSON.stringify(reconciled.data).slice(0, 300));
      assert.equal(reconciled.data.outcome.counts.reconciledOperations, 1, JSON.stringify(reconciled.data.outcome).slice(0, 600) + ' ops=' + ops(F, crm.uncertain.id) + ' ext=' +
        sql(`select concat_ws('|', "externalDocumentId", "internalEntityId", "connectionId") from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(F)} and "internalEntityId"=${lit(crm.uncertain.id)}`));
      assert.equal(ops(F, crm.uncertain.id), 'PARTY_CREATE:CANCELLED:RECONCILED_BY_LINK:1');
      assert.equal(copies().length, 1);
      return { first: first.data.code, retry: retry.data.code, ledgerAfterReconcile: ops(F, crm.uncertain.id), vendorCopies: 1, linked: committed.externalPartyId };
    });

    // ----- E08 / C03 / G49 vendor success, local link persistence fails -----
    await run('E08-G49-local-persistence-failure', async () => {
      const operationId = outboundCreateOperationId(F, 'PERSON', crm.localFail.id);
      const code = mockCodeFor(operationId);
      const blockerId = stableLinkId(F, code);
      sql(`insert into "${schema}"."_accountingPartyLink" (id, name, "connectionId", "externalPartyId", "internalPartyId", "partyType", "externalCode", "remoteVersion", "syncStatus", position,
             "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt", "deletedAt")
           values (${lit(blockerId)}::uuid, ${lit(TAG + ' retired')}, ${lit(F)}::uuid, ${lit(code)}, ${lit(crm.claimTarget.id)}::uuid, 'PERSON', ${lit(code)}, 'retired', 'LINKED', 0,
             'MANUAL', ${lit(TAG)}, 'MANUAL', ${lit(TAG)}, now() - interval '3 days', now() - interval '3 days', now() - interval '1 day')`);
      fixtures.linkIds.add(blockerId);
      const preview = await previewPush(admin, F, crm.localFail.id, 'PERSON');
      const first = await executePush(admin, F, crm.localFail.id, 'PERSON', preview.data.preview.fingerprint);
      assert.equal(first.data.success, false);
      assert.equal(first.data.code, 'ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED');
      assert.equal(parties(F).filter((row) => row.externalPartyId === code).length, 1, 'mock write did not happen');
      assert.equal(ops(F, crm.localFail.id), 'PARTY_CREATE:MANUAL_EXPORT_REQUIRED:ACCOUNTING_PARTY_IDENTITY_CONFLICT:1');
      assert.equal(linksOfCustomer(F, crm.localFail.id), '', 'a link was written despite the conflict');
      const retry = await executePush(admin, F, crm.localFail.id, 'PERSON', preview.data.preview.fingerprint);
      assert.equal(retry.data.code, 'ACCOUNTING_PARTY_REPLAY_BLOCKED');
      assert.equal(parties(F).filter((row) => row.nationalCode === crm.localFail.national).length, 1);
      return { vendorId: code, first: first.data.code, ledger: ops(F, crm.localFail.id), retry: retry.data.code };
    });

    // ----- G55 / C01 flags OFF: zero remote writes; pre-write refusal can be claimed again -----
    await run('G55-C01-flags-off', async () => {
      const kvBefore = kvMd5(F);
      await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', 'false');
      try {
        const preview = await previewPush(admin, F, crm.flagsOff.id, 'PERSON');
        assert.equal(preview.data.success, true, JSON.stringify(preview.data).slice(0, 300));
        assert.equal(preview.data.preview.canExecute, false);
        assert.equal(preview.data.preview.blockedCode, 'OUTBOUND_DISABLED');
        const executed = await executePush(admin, F, crm.flagsOff.id, 'PERSON', preview.data.preview.fingerprint);
        assert.equal(executed.data.success, false);
        assert.equal(executed.data.code, 'OUTBOUND_DISABLED');
        assert.equal(kvMd5(F), kvBefore, 'vendor state changed with outbound disabled');
        assert.equal(ops(F, crm.flagsOff.id), '', 'disabled outbound claimed an operation');
      } finally {
        await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', 'true');
      }
      const after = await pushNow(admin, F, crm.flagsOff.id, 'PERSON');
      assert.equal(after.executed.success, true, JSON.stringify(after.executed).slice(0, 300));
      return { offPreview: 'OUTBOUND_DISABLED', offExecute: 'OUTBOUND_DISABLED', vendorUnchanged: true, onAgain: after.executed.outcome.externalPartyId };
    });

    // ----- G50/G51 durability across independent requests; fixture isolation -----
    await run('G50-G51-durability-isolation', async () => {
      const fresh = await previewPage(admin, F);
      assert.ok(fresh.has(outPersonRemote), 'created customer not visible to an independent request');
      assert.equal(fresh.get(outPersonRemote).decision, 'IN_SYNC');
      const isolated = await previewPage(admin, F2, { refresh: true }).catch((error) => error);
      const isolatedIds = isolated instanceof Map ? [...isolated.keys()] : [];
      assert.ok(!isolatedIds.includes(outPersonRemote), 'fixture state leaked across connections');
      assert.equal(kvMd5(DEFAULT_CONNECTION), before.digests.defaultKv, 'default connection vendor state changed');
      assert.equal(kvMd5(RIAL_MOCK), before.digests.rialKv, 'RIAL mock vendor state changed');
      return { visibleInIndependentRequest: true, isolatedConnectionRows: isolatedIds.length, defaultKv: kvMd5(DEFAULT_CONNECTION) };
    });

    // ----- E10 / G53 / G54 permissions -----
    await run('E10-G53-G54-permissions', async () => {
      const out = {};
      const limitedApply = await apply(limited, F, [{ externalPartyId: R.batchNew.externalPartyId, createNew: true }]);
      out.limitedApply = limitedApply.data.code ?? (limitedApply.data.success ? 'SUCCESS' : 'FAIL');
      const limitedPreview = await previewPush(limited, F, crm.outPerson.id, 'PERSON');
      out.limitedPreviewPush = limitedPreview.data.code ?? 'SUCCESS';
      const limitedExecute = await executePush(limited, F, crm.outPerson.id, 'PERSON', 'f'.repeat(64));
      out.limitedExecute = limitedExecute.data.code ?? 'SUCCESS';
      const limitedPage = await rest(limited, { action: 'accounting-import-preview-parties-page', connectionId: F, cursor: null, pageSize: 10, search: '', refresh: false });
      out.limitedPreviewPage = limitedPage.data.code ?? 'SUCCESS';
      const limitedStatus = await rest(limited, { action: 'accounting-import-party-record-status', partyType: 'PERSON', internalPartyId: crm.outPerson.id });
      out.limitedRecordStatus = limitedStatus.data.success === true ? `canManage=${limitedStatus.data.canManage};ops=${(limitedStatus.data.operations || []).length};connections=${(limitedStatus.data.connections || []).length}` : limitedStatus.data.code;
      const anonymous = await rest(null, { action: 'accounting-import-apply-parties', connectionId: F, selections: [] });
      out.anonymous = anonymous.status;
      const foreignCustomer = await previewPush(admin, F, '00000000-0000-4000-8000-000000000001', 'PERSON');
      out.foreignCustomer = foreignCustomer.data.code;
      const foreignConnection = await previewPush(admin, '00000000-0000-4000-8000-000000000002', crm.outPerson.id, 'PERSON');
      out.foreignConnection = foreignConnection.data.code;
      const forgedActor = await rest(admin, { action: 'accounting-import-apply-parties', connectionId: F, workspaceId: '00000000-0000-4000-8000-000000000003',
        actor: { workspaceMemberId: '00000000-0000-4000-8000-000000000004' }, selections: [{ externalPartyId: R.unknown.externalPartyId, createNew: true }] });
      out.forgedContextIgnored = forgedActor.data.success === true ? outcomeRow(forgedActor, R.unknown.externalPartyId)?.code : forgedActor.data.code;
      assert.match(out.limitedApply, /FORBIDDEN/);
      assert.match(out.limitedPreviewPush, /FORBIDDEN/);
      assert.match(out.limitedExecute, /FORBIDDEN/);
      assert.match(out.limitedPreviewPage, /FORBIDDEN/);
      assert.ok(/canManage=false;ops=0;connections=0/.test(out.limitedRecordStatus) || /FORBIDDEN/.test(out.limitedRecordStatus), out.limitedRecordStatus);
      assert.ok([401, 403].includes(out.anonymous), 'anonymous status ' + out.anonymous);
      assert.match(String(out.foreignCustomer), /FORBIDDEN|NOT_FOUND/);
      assert.match(String(out.foreignConnection), /CONNECTION|FORBIDDEN|NOT_FOUND|INACTIVE/);
      assert.match(String(out.forgedContextIgnored), /PARTY_TYPE_UNKNOWN/);
      return out;
    });

    await run('G56-no-live-asan', async () => {
      const used = [F, F2].map((id) => sql(`select "adapterId" from "${schema}"."_accountingConnection" where id=${lit(id)}`));
      assert.deepEqual(used, ['mock', 'mock']);
      const live = sql(`select count(*) from "${schema}"."_accountingSyncOperation" o join "${schema}"."_accountingConnection" c on c.id=o."connectionId"
          where c."adapterId"<>'mock' and o."createdAt" >= ${lit(runStartedAt)}::timestamptz`);
      assert.equal(live, '0', 'an operation targeted a non-mock connection');
      return { fixtureAdapters: used, nonMockOperationsThisRun: live };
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
    await sleep(3000);
    const connList = [...fixtures.connectionIds].filter(isUuid).map(lit).join(',');
    if (connList) {
      // Timeline rows of links, operations and connections are SET NULL on delete, so they
      // are removed by target first instead of being left behind unreachable.
      cleanup.timeline = sql(`delete from "${schema}"."timelineActivity" where
          "targetAccountingConnectionId" in (${connList})
          or "targetAccountingSyncOperationId" in (select id from "${schema}"."_accountingSyncOperation" where "connectionId" in (${connList}))
          or "targetAccountingPartyLinkId" in (select id from "${schema}"."_accountingPartyLink" where "connectionId" in (${connList}))
          or "targetAccountingPartyLinkId" in (${[...fixtures.linkIds].filter(isUuid).map(lit).join(',') || 'null'})
        returning id`).split('\n').filter(Boolean).length;
      sql(`delete from "${schema}"."_accountingSyncOperation" where "connectionId" in (${connList})`);
      cleanup.links = sql(`delete from "${schema}"."_accountingPartyLink" where "connectionId" in (${connList}) returning id`).split('\n').filter(Boolean).length;
    }
    const linkList = [...fixtures.linkIds].filter(isUuid).map(lit).join(',');
    if (linkList) sql(`delete from "${schema}"."_accountingPartyLink" where id in (${linkList})`);
    // Inbound-created customers carry this run's tag; GraphQL fixtures were tracked at creation.
    const personList = [...fixtures.personIds].filter(isUuid).map(lit).join(',');
    const companyList = [...fixtures.companyIds].filter(isUuid).map(lit).join(',');
    if (personList) cleanup.persons = sql(`delete from "${schema}".person where id in (${personList}) and "createdAt" >= ${lit(runStartedAt)}::timestamptz returning id`).split('\n').filter(Boolean).length;
    if (companyList) cleanup.companies = sql(`delete from "${schema}".company where id in (${companyList}) and "createdAt" >= ${lit(runStartedAt)}::timestamptz returning id`).split('\n').filter(Boolean).length;
    if (connList) cleanup.connections = sql(`delete from "${schema}"."_accountingConnection" where id in (${connList}) returning id`).split('\n').filter(Boolean).length;
    for (const key of fixtures.kvKeys) sql(`delete from core."keyValuePair" where key=${lit(key)}`);
    // Vendor list snapshots are cached per connection; drop the ones this run's connections produced.
    if (connList) {
      const connArray = `array[${[...fixtures.connectionIds].filter(isUuid).map(lit).join(',')}]`;
      cleanup.snapshotRows = sql(`delete from core."keyValuePair" where key like 'acct-snap:%' and key <> 'acct-snap:index'
        and substring(key from 'acct-snap:(?:reg:)?([0-9a-f-]{36})') = any(${connArray}) returning id`).split('\n').filter(Boolean).length;
      sql(`update core."keyValuePair" set value = value - (select array_agg(k) from jsonb_object_keys(value) k where split_part(k, '|', 1) = any(${connArray}))
        where key='acct-snap:index' and exists (select 1 from jsonb_object_keys(value) k where split_part(k, '|', 1) = any(${connArray}))`);
      cleanup.timelineOrphans = sql(`select count(*) from "${schema}"."timelineActivity" where "createdAt" >= ${lit(runStartedAt)}::timestamptz and "linkedRecordId" is null
        and ${sql(`select string_agg(format('%I is null', column_name), ' and ') from information_schema.columns where table_schema=${lit(schema)} and table_name='timelineActivity' and column_name like 'target%Id'`)}`);
      cleanup.snapshotLeft = sql(`select count(*) from core."keyValuePair" where key like 'acct-snap:%'
        and exists (select 1 from unnest(${connArray}) c where position(c in key) > 0 or (key = 'acct-snap:index' and value::text like '%' || c || '%'))`);
    }
    cleanup.leftoverTagged = sql(`select (select count(*) from "${schema}".person where "nameFirstName"=${lit(TAG)}) + (select count(*) from "${schema}".company where name like ${lit(TAG + ' %')})`);
    const after = { digests: ownerDigests(runStartedAt), counts: counts() };
    results.cleanup = cleanup;
    results.preservation = { before: before.digests, after: after.digests, countsBefore: before.counts, countsAfter: after.counts,
      flagsBefore: { ACCOUNTING_OUTBOUND_ENABLED: before.flags.ACCOUNTING_OUTBOUND_ENABLED, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: before.flags.ACCOUNTING_DOCUMENT_EXPORT_ENABLED },
      flagsAfter: cleanup.flags && { ACCOUNTING_OUTBOUND_ENABLED: cleanup.flags.ACCOUNTING_OUTBOUND_ENABLED, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: cleanup.flags.ACCOUNTING_DOCUMENT_EXPORT_ENABLED } };
    try {
      assert.deepEqual(after.digests, before.digests, 'owner digests changed');
      assert.equal(after.counts, before.counts, 'row counts not restored');
      assert.equal(cleanup.leftoverTagged, '0', 'tagged fixtures left behind');
      assert.equal(cleanup.snapshotLeft ?? '0', '0', 'fixture snapshot cache left behind');
      assert.equal(cleanup.timelineOrphans ?? '0', '0', 'fixture timeline rows left unreachable');
      assert.deepEqual(results.preservation.flagsAfter, results.preservation.flagsBefore, 'flags not restored');
      results.PRESERVATION = { status: 'PASS', detail: results.preservation };
      console.log('PASS PRESERVATION');
    } catch (error) {
      results.PRESERVATION = { status: 'FAIL', error: String(error?.message || error), detail: results.preservation };
      console.error('FAIL PRESERVATION', String(error?.message || error));
    }
  }

  const outFile = path.join(outDir, `t10-party-integration-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ stamp, results }, null, 2));
  fs.writeFileSync(path.join(outDir, 't10-party-integration-latest.json'), JSON.stringify({ stamp, results }, null, 2));
  console.log('WROTE', outFile);
  const failed = Object.entries(results).filter(([key, value]) => !['meta', 'cleanup', 'preservation'].includes(key) && value?.status === 'FAIL');
  if (failed.length) {
    console.error('T10_INTEGRATION_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  if (ONLY.length) { console.log('T10_INTEGRATION_PARTIAL', ONLY.join(',')); process.exit(0); }
  console.log('T10_INTEGRATION_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T10_INTEGRATION_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

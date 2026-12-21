// T16 acceptance on quotation 0.1.135: read kill switch, binding/rebind/history guards,
// limited role, retired binding, fixture-writer claims on the durable ledger, and the
// documents status/number layout on :3001. Fixture connections are created and removed.
// The Asan fixture points at a local socket counter, so any network attempt would be seen.
// No live accounting destination is contacted and no workspace variable is changed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const esbuild = require('esbuild');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_WORKSPACE = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T16_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PILOT_A = { userWorkspaceId: '8200730c-fbb4-4d77-9913-eaede85178ab', workspaceMemberId: '027d9706-5b53-48cd-be31-d06f82fec3ee' };
const PERSON_SENDABLE = '0045b1c8-9197-439a-94d2-c6891d19fc5d';
const ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', price: '450000.000000',
};
const SEQUENCE_SCOPE = 'QUOTATION:1405';
const ROUNDING_STEP_1000_ID = 'eb043a59-fc46-4946-8607-2658abf1384e';

const APP_DIR = path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t16');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T16V${STAMP.slice(-6)}`;

const PSQL = ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'];
const sql = (query) => execFileSync('docker', PSQL, { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const sqlAsync = (query) => new Promise((resolve, reject) => {
  const child = execFile('docker', PSQL, { encoding: 'utf8' }, (error, stdout) => (error ? reject(error) : resolve(stdout.trim())));
  child.stdin.end(query);
});
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;
const json = (query) => { const raw = sql(query); return raw === '' ? null : JSON.parse(raw); };

const rest = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 400) }; }
};
const codeOf = (response) => response.success === false ? response.code : response.success === true ? 'OK' : JSON.stringify(response).slice(0, 120);

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const variableDigest = () => sql(`SELECT md5(coalesce(string_agg(v.key || ':' || coalesce(v.value, '') || ':' || v."updatedAt"::text, ',' ORDER BY v.id), ''))
  FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId"
  WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)} AND v.key <> 'ASAN_APPROVED_READ_ENABLED'`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before),
    connections: digest('_accountingConnection', before),
    partyLinks: digest('_accountingPartyLink', before),
    itemLinks: digest('_accountingItemLink', before),
    syncOperations: digest('_accountingSyncOperation', before),
    financeAccess: digest('_accountingFinanceAccess', before),
    variables: variableDigest(),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%' AND "createdAt" < ${lit(runStartedAt)}::timestamptz`),
  };
};

const draftPayload = (name) => ({
  action: 'save-draft', quotationId: null, expectedVersion: null,
  header: { name, customerType: 'PERSON', personId: PERSON_SENDABLE, companyId: null, currencyCode: 'IRR', taxPolicy: 'IR_VAT_9',
    taxRateBasisPoints: '600', dutyRateBasisPoints: '300', paymentTerms: null, documentDiscountKind: 'NONE',
    documentDiscountInputExact: '0.000000', grossExact: ITEM.price, lineDiscountExact: '0.000000',
    documentDiscountExact: '0.000000', netExact: ITEM.price, taxExact: '40500.000000', dutyExact: '13500.000000',
    roundingExact: '0.000000', totalExact: '490500.000000', expiresAt: null, paymentDueDate: null, deliveryTerms: null,
    documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null },
  lines: [{ name: ITEM.name, kind: ITEM.kind, description: null, unit: ITEM.unit, unitRecordId: ITEM.unitRecordId,
    quantityExact: '1.000000', unitPriceExact: ITEM.price, grossExact: ITEM.price, discountExact: '0.000000', discountKind: 'NONE',
    discountInputExact: '0.000000', documentDiscountExact: '0.000000', taxExact: '40500.000000', totalExact: '490500.000000',
    itemId: ITEM.id, sortOrder: 0, taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300',
    priceSourceKind: 'BASE', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null }],
});

// The owner's R05 example: 7,800,000 at 5% and 620,000 at 10% line discount under TAX_1000
// (6% tax + 4% duty). Net 7,968,000, tax and duty 796,800, before rounding 8,764,800.
const discountedVatPayload = (name, stepRials) => {
  const line = (sortOrder, price, rate, discount, tax, total) => ({ name: ITEM.name, kind: ITEM.kind, description: null, unit: ITEM.unit,
    unitRecordId: ITEM.unitRecordId, quantityExact: '1.000000', unitPriceExact: price, grossExact: price, discountExact: discount,
    discountKind: 'RATE', discountInputExact: rate, documentDiscountExact: '0.000000', taxExact: tax, totalExact: total,
    itemId: ITEM.id, sortOrder, taxPolicy: 'TAX_1000', taxRateBasisPoints: '600', dutyRateBasisPoints: '400',
    priceSourceKind: 'MANUAL', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null });
  const rounded = stepRials === 1000n;
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: { name, customerType: 'PERSON', personId: PERSON_SENDABLE, companyId: null, currencyCode: 'IRR', taxPolicy: 'TAX_1000',
      taxRateBasisPoints: '600', dutyRateBasisPoints: '400', paymentTerms: null, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', grossExact: '8420000.000000', lineDiscountExact: '452000.000000',
      documentDiscountExact: '0.000000', netExact: '7968000.000000', taxExact: '796800.000000', dutyExact: '318720.000000',
      roundingExact: rounded ? '-800.000000' : '0.000000', totalExact: rounded ? '8764000.000000' : '8764800.000000',
      preRoundTotalExact: '8764800.000000', roundingStepRials: stepRials.toString(),
      roundingRuleCode: rounded ? 'STEP_1000' : 'STEP_1', roundingRuleName: rounded ? 'مبنای ۱۰۰۰ ریال' : 'ریال صحیح',
      roundingRuleRecordId: rounded ? ROUNDING_STEP_1000_ID : null,
      expiresAt: null, paymentDueDate: null, deliveryTerms: null, documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null },
    lines: [
      line(0, '7800000.000000', '5.000000', '390000.000000', '741000.000000', '8151000.000000'),
      line(1, '620000.000000', '10.000000', '62000.000000', '55800.000000', '613800.000000'),
    ],
  };
};

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t16-failure-${id}-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 600));
  }
};

const loadFixtureWriter = () => {
  const entry = path.join(os.tmpdir(), `t16-fixture-writer-${STAMP}.ts`);
  const outfile = path.join(os.tmpdir(), `t16-fixture-writer-${STAMP}.cjs`);
  fs.writeFileSync(entry, [
    "export * from 'src/domain/accounting/adapters/asan/asan-fixture-write-transport';",
    "export { ASAN_ADAPTER_CONTRACT_VERSION } from 'src/domain/accounting/adapter-contract';",
    "export { ASAN_ENDPOINTS, buildAsanUrl } from 'src/domain/accounting/adapters/asan/asan-endpoints';",
  ].join('\n'));
  esbuild.buildSync({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error',
    alias: { src: path.join(APP_DIR, 'src') }, absWorkingDir: APP_DIR });
  const loaded = require(outfile);
  fs.rmSync(entry, { force: true });
  fs.rmSync(outfile, { force: true });
  return loaded;
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const sessionOne = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const fixtures = { connections: [], quotations: [], issued: 0 };
  let browser = null;

  // Any socket from the server or worker to the Asan fixture address lands here.
  const sockets = [];
  const listener = net.createServer((socket) => { sockets.push(socket.remoteAddress); socket.destroy(); });
  await new Promise((resolve) => listener.listen(0, '0.0.0.0', resolve));
  const port = listener.address().port;
  const asanBase = `https://host.docker.internal:${port}/api`;
  let listenerReachable = false;
  try {
    execFileSync('docker', ['exec', 'twenty-worker-1', 'node', '-e',
      `require('net').connect(${port},'host.docker.internal').on('connect',function(){this.end();process.exit(0)}).on('error',function(){process.exit(2)})`], { timeout: 15000 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    listenerReachable = sockets.length === 1;
  } catch { listenerReachable = false; }
  sockets.length = 0;

  const asanSettings = (baseUrl) => ({ baseUrl, remoteUserId: '7', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
    specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9' },
    financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '' } });
  const saveConnection = async (token, suffix, adapterId, settings, recordId) => {
    const name = `${TAG} ${suffix}`;
    const saved = await rest(token, { action: 'accounting-connection-save', name, adapterId, settings, ...(recordId ? { recordId } : {}) });
    const id = (saved.connections || []).find((row) => row.name === name)?.recordId;
    if (isUuid(id) && !fixtures.connections.includes(id)) fixtures.connections.push(id);
    return { id, saved };
  };
  const partyLink = (connectionId, externalPartyId) => sql(`INSERT INTO ${table('_accountingPartyLink')}
    (id, name, "connectionId", "partyType", "internalPartyId", "externalPartyId", "externalCode", "remoteVersion", "syncStatus", "createdByName", "updatedByName")
    VALUES (gen_random_uuid(), ${lit(TAG + ' party')}, ${lit(connectionId)}, 'PERSON', ${lit(PERSON_SENDABLE)}, ${lit(externalPartyId)}, ${lit(externalPartyId)}, 'fixture-v1', 'LINKED', '', '')`);
  const bind = (token, recordId, datasetId) => rest(token, { action: 'accounting-connection-bind-dataset', recordId, datasetId,
    expectedBaseUrl: asanBase, expectedRemoteUserId: '7', confirmed: true });
  const readAttempts = async (token, connectionId) => ({
    test: await rest(token, { action: 'accounting-connection-test', recordId: connectionId }),
    items: await rest(token, { action: 'accounting-import-preview-items-page', connectionId, pageSize: 20, cursor: null, search: '' }),
    parties: await rest(token, { action: 'accounting-import-preview-parties-page', connectionId, pageSize: 20, cursor: null, search: '' }),
    finance: await rest(token, { action: 'accounting-outbound-customer-finance', connectionId, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE, report: 'PROFORMAS', count: 5 }),
  });
  let asan = null;
  let asanHistory = null;
  let mock = null;
  // The browser works on the owner's default Mock connection; its requests are redirected to the
  // isolated fixture so no owner record is read or written.
  const openDocuments = async (viewport) => {
    browser ??= await chromium.launch({ headless: true, channel: 'msedge' });
    const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport });
    await context.route('**/rest/quotation/actions', async (route) => {
      const request = route.request();
      const postData = request.postData() ?? '';
      if (request.method() !== 'POST' || !postData.includes(OWNER_DEFAULT_CONN)) return route.continue();
      const response = await route.fetch({ postData: postData.replaceAll(OWNER_DEFAULT_CONN, mock) });
      return route.fulfill({ response, body: (await response.text()).replaceAll(mock, OWNER_DEFAULT_CONN) });
    });
    const page = await context.newPage();
    activePage = page;
    page.setDefaultTimeout(30000);
    await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();
    await rail('اسناد').waitFor({ state: 'visible' });
    await rail('اسناد').click();
    return { context, page, rail };
  };
  const issue = async (payload) => {
    const draft = await rest(sessionOne, payload);
    assert.equal(draft.success, true, JSON.stringify(draft).slice(0, 400));
    fixtures.quotations.push(draft.quotationId);
    sql(`UPDATE ${table('_quotation')} SET "issuerLegalName" = 'شرکت آزمایشی T16' WHERE id = ${lit(draft.quotationId)}`);
    const pending = await rest(sessionOne, { action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: draft.version });
    const issued = await rest(sessionOne, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version: pending.version });
    assert.equal(issued.success, true, JSON.stringify(issued).slice(0, 400));
    fixtures.issued += 1;
    return { id: draft.quotationId, number: sql(`SELECT "quotationNumber" FROM ${table('_quotation')} WHERE id = ${lit(draft.quotationId)}`) };
  };

  try {
    await runCheck('T16-kill-switch-off-and-variables-untouched', async () => {
      const rows = json(`SELECT coalesce(json_agg(json_build_object('workspaceId', v."workspaceId", 'value', coalesce(v.value, ''))), '[]')
        FROM core."applicationVariable" v JOIN core.application a ON a.id = v."applicationId"
        WHERE a."universalIdentifier" = ${lit(QUOTATION_APP)} AND v.key = 'ASAN_APPROVED_READ_ENABLED'`);
      const owner = rows.filter((row) => row.workspaceId === OWNER_WORKSPACE);
      assert.equal(owner.length, 1, 'the installed 0.1.135 declares the switch in the owner workspace');
      // AES-GCM envelope: 12-byte nonce + 16-byte tag + plaintext. 28 bytes means an empty value.
      const plaintextBytes = rows.map((row) => {
        if (row.value === '') return 0;
        const match = /^enc:v2:[0-9a-f]+:(.+)$/.exec(row.value);
        assert.ok(match, 'unexpected variable envelope');
        return Buffer.from(match[1], 'base64').length - 28;
      });
      assert.ok(plaintextBytes.every((length) => length === 0), 'ASAN_APPROVED_READ_ENABLED is empty (OFF) in every workspace');
      return { workspacesWithSwitch: rows.length, ownerSwitch: 'EMPTY_OFF', note: 'other Asan variables compared by digest in owner-preservation' };
    });

    await runCheck('T16-unapproved-asan-opens-no-socket', async () => {
      const created = await saveConnection(sessionOne, 'Asan', 'asan', asanSettings(asanBase));
      assert.ok(isUuid(created.id), JSON.stringify(created.saved).slice(0, 400));
      asan = created.id;
      const bound = await bind(sessionOne, asan, 'T16-dataset-A');
      assert.equal(bound.success, true, JSON.stringify(bound).slice(0, 300));
      partyLink(asan, '9001');
      const attempts = await readAttempts(sessionOne, asan);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const codes = Object.fromEntries(Object.entries(attempts).map(([key, value]) => [key, codeOf(value)]));
      const health = attempts.test.health ?? null;
      assert.equal(health?.healthState, 'FAILED', 'an unapproved live destination never reports healthy');
      assert.equal(attempts.items.code, 'ASAN_READ_APPROVAL_REQUIRED', JSON.stringify(attempts.items).slice(0, 300));
      assert.equal(attempts.parties.code, 'ASAN_READ_APPROVAL_REQUIRED', JSON.stringify(attempts.parties).slice(0, 300));
      assert.equal(attempts.finance.success, false, 'customer finance is refused without read approval');
      assert.equal(sockets.length, 0, 'no socket was opened to the fixture address');
      const audit = json(`SELECT coalesce(json_agg(json_build_object('actor', "actorWorkspaceId", 'member', "createdByWorkspaceMemberId", 'phase', phase, 'code', "outcomeCode") ORDER BY "createdAt"), '[]')
        FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${lit(asan)}`);
      assert.deepEqual(audit.map((event) => event.phase), ['REQUESTED', 'COMPLETED'], 'the refused finance read is audited: ' + JSON.stringify({ codes, audit }));
      assert.equal(audit[1].code, attempts.finance.code, 'completion records the refusal');
      for (const event of audit) {
        assert.equal(event.actor, PILOT_A.userWorkspaceId);
        assert.equal(event.member, PILOT_A.workspaceMemberId);
      }
      return { listenerReachable, sockets: sockets.length, codes, healthDetail: health?.detail, financeAudit: audit.map((event) => `${event.phase}:${event.code}`) };
    });

    await runCheck('T16-rebind-and-history-guards', async () => {
      assert.ok(isUuid(asan), 'Asan fixture missing');
      const rebind = await bind(sessionOne, asan, 'T16-dataset-B');
      assert.equal(rebind.code, 'ACCOUNTING_DATASET_REBIND_REQUIRED');
      const repoint = await rest(sessionOne, { action: 'accounting-connection-save', recordId: asan, name: `${TAG} Asan`, adapterId: 'asan',
        settings: { ...asanSettings(asanBase), remoteUserId: '8' } });
      assert.equal(repoint.code, 'ACCOUNTING_DATASET_REBIND_REQUIRED', JSON.stringify(repoint).slice(0, 300));
      const same = await bind(sessionOne, asan, 'T16-dataset-A');
      assert.equal(same.success, true, 'confirming the same dataset is idempotent');
      const created = await saveConnection(sessionOne, 'Asan history', 'asan', asanSettings(asanBase));
      assert.ok(isUuid(created.id));
      asanHistory = created.id;
      partyLink(asanHistory, '9002');
      const unproven = await bind(sessionOne, asanHistory, 'T16-dataset-A');
      assert.equal(unproven.code, 'ACCOUNTING_DATASET_REBIND_REQUIRED', 'history without a proven identity cannot be bound');
      assert.equal(sql(`SELECT coalesce("datasetBindingId", '') FROM ${table('_accountingConnection')} WHERE id = ${lit(asanHistory)}`), '');
      assert.equal(sql(`SELECT "datasetBindingId" FROM ${table('_accountingConnection')} WHERE id = ${lit(asan)}`), 'T16-dataset-A');
      return { rebind: rebind.code, repoint: repoint.code, sameDataset: codeOf(same), historyWithoutIdentity: unproven.code };
    });

    await runCheck('T16-limited-role-refused', async () => {
      assert.ok(isUuid(asan), 'Asan fixture missing');
      const attempts = {
        save: await rest(limitedToken, { action: 'accounting-connection-save', name: `${TAG} limited`, adapterId: 'asan', settings: asanSettings(asanBase) }),
        bind: await bind(limitedToken, asan, 'T16-dataset-A'),
        deactivate: await rest(limitedToken, { action: 'accounting-connection-deactivate', recordId: asan }),
        ...(await readAttempts(limitedToken, asan)),
      };
      const codes = Object.fromEntries(Object.entries(attempts).map(([key, value]) => [key, codeOf(value)]));
      for (const [key, code] of Object.entries(codes)) assert.notEqual(code, 'OK', `${key} must be refused for the limited role`);
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingConnection')} WHERE name = ${lit(TAG + ' limited')}`), '0');
      assert.equal(sql(`SELECT "isActive"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(asan)}`), 'true');
      assert.equal(sockets.length, 0);
      return codes;
    });

    await runCheck('T16-fixture-writer-durable-claim', async () => {
      assert.ok(isUuid(asan) && isUuid(asanHistory), 'fixtures missing');
      const writer = loadFixtureWriter();
      const authorized = { generation: randomUUID() };
      const scope = { workspaceId: OWNER_WORKSPACE, connectionId: asan, baseUrl: 'https://asan-t16.fixture.test/api', ipv4: '93.184.216.34',
        remoteUserId: '7', datasetId: 'T16-dataset-A', generation: authorized.generation, contractVersion: writer.ASAN_ADAPTER_CONTRACT_VERSION };
      const operationId = randomUUID();
      const body = JSON.stringify({ UserID: 7, CustomerID: 9001, FactorDate: 14050930, Description: `${TAG} [CRM:${operationId}]`,
        VisitorID: 0, FactorNumber: 0, FactorDetails: [{ ProductID: 2001, Count: 1, Price: 450000, StorageID: 1 }] });
      const approval = { ...scope, operationId, actorId: PILOT_A.userWorkspaceId, route: writer.ASAN_ENDPOINTS.registerProforma,
        method: 'POST', bodySha256: writer.asanFixtureBodyHash(body) };
      const invocations = [];
      const claimAttempts = [];
      // The durable authority is the ledger's insert-once operation id, under real DB concurrency.
      const consumeClaim = async (claim) => {
        if (claim.generation !== authorized.generation) { claimAttempts.push('GENERATION_REVOKED'); return false; }
        const inserted = await sqlAsync(`INSERT INTO ${table('_accountingSyncOperation')}
          (id, name, kind, state, "internalEntityId", "internalRevision", attempts, "correlationId", "connectionId", "createdBySource", "createdByWorkspaceMemberId", "payloadFingerprint")
          VALUES (${lit(claim.operationId)}, ${lit(TAG + ' fixture write')}, 'QUOTATION_REVISION_PUSH', 'IN_FLIGHT', ${lit(claim.operationId)}, 1, 1,
            ${lit(claim.operationId)}, ${lit(claim.connectionId)}, 'APPLICATION', ${lit(PILOT_A.workspaceMemberId)}, ${lit(claim.bodySha256)})
          ON CONFLICT (id) DO NOTHING RETURNING id`);
        claimAttempts.push(inserted === claim.operationId ? 'ACQUIRED' : 'ALREADY_CLAIMED');
        return inserted === claim.operationId;
      };
      const fixture = async (request) => { invocations.push(request.operationId); return { ok: true, status: 200, text: async () => '7001' }; };
      const transport = (changes = {}, actorId = PILOT_A.userWorkspaceId) => writer.createAsanFixtureWriteTransport({
        enabled: true, approval: { ...approval, ...changes, actorId }, scope: { ...scope, ...changes }, consumeClaim, fixture });
      const url = (base = scope.baseUrl) => writer.buildAsanUrl({ baseUrl: base, path: approval.route });
      const init = { method: 'POST', headers: {}, body };

      const raced = await Promise.allSettled([transport({}, 'actor-a')(url(), init), transport({}, 'actor-b')(url(), init)]);
      assert.equal(raced.filter((outcome) => outcome.status === 'fulfilled').length, 1, 'one of two independent actors is admitted');
      authorized.generation = randomUUID();
      const afterRotation = await transport({}, 'actor-c')(url(), init).then(() => 'INVOKED', (error) => error.message);
      const newGeneration = await transport({ generation: authorized.generation }, 'actor-c')(url(), init).then(() => 'INVOKED', (error) => error.message);
      const otherDestination = { connectionId: asanHistory, baseUrl: 'https://asan-t16-other.fixture.test/api', generation: authorized.generation };
      const elsewhere = await transport(otherDestination, 'actor-c')(url(otherDestination.baseUrl), init).then(() => 'INVOKED', (error) => error.message);
      const ledger = json(`SELECT coalesce(json_agg(json_build_object('connectionId', "connectionId", 'state', state::text)), '[]')
        FROM ${table('_accountingSyncOperation')} WHERE id = ${lit(operationId)}`);
      assert.equal(invocations.length, 1, 'the fixture ran exactly once');
      assert.equal(afterRotation, 'Accounting fixture claim not acquired');
      assert.equal(newGeneration, 'Accounting fixture claim not acquired');
      assert.equal(elsewhere, 'Accounting fixture claim not acquired');
      assert.deepEqual(ledger, [{ connectionId: asan, state: 'IN_FLIGHT' }], 'one durable claim on the original destination');
      return { claimAttempts, invocations: invocations.length, afterRotation, newGeneration, otherDestination: elsewhere,
        bodySha256: createHash('sha256').update(body).digest('hex').slice(0, 12) };
    });

    await runCheck('T16-retired-binding-refused', async () => {
      assert.ok(isUuid(asan), 'Asan fixture missing');
      const retired = await rest(sessionOne, { action: 'accounting-connection-deactivate', recordId: asan });
      assert.notEqual(retired.success, false, JSON.stringify(retired).slice(0, 300));
      assert.equal(sql(`SELECT "isActive"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(asan)}`), 'false');
      const attempts = await readAttempts(sessionOne, asan);
      const codes = Object.fromEntries(Object.entries(attempts).map(([key, value]) => [key, codeOf(value)]));
      assert.notEqual(attempts.test.health?.healthState, 'OK');
      for (const key of ['items', 'parties', 'finance']) assert.equal(attempts[key].success, false, `${key} on a retired binding`);
      assert.equal(sockets.length, 0);
      return codes;
    });

    await runCheck('T16-documents-layout-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      const created = await saveConnection(sessionOne, 'Mock', 'mock', { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL',
        transportApproved: true, specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9', TAX_1000: '10' },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } });
      mock = created.id;
      assert.ok(isUuid(mock), JSON.stringify(created.saved).slice(0, 300));
      const partyPreview = await rest(sessionOne, { action: 'accounting-outbound-preview-party-push', connectionId: mock, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE });
      const partySent = await rest(sessionOne, { action: 'accounting-outbound-execute-party-push', connectionId: mock, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE, expectedFingerprint: partyPreview.preview?.fingerprint });
      assert.equal(partySent.success, true, JSON.stringify(partySent).slice(0, 300));
      const observation = JSON.stringify({ version: '1', capturedAt: new Date().toISOString(), externalItemId: '2001', crmUnitRecordId: ITEM.unitRecordId,
        vendorUnitId: null, vendorUnitName: null, vendorSecondaryUnitName: null, observation: null });
      sql(`INSERT INTO ${table('_accountingItemLink')} (id, name, "itemId", "connectionId", "externalItemId", "externalCode", "remoteVersion", "syncStatus", "lastSyncedAt", "observationJson", "observationVersion", "observedAt")
        VALUES (gen_random_uuid(), ${lit(TAG + ' item')}, ${lit(ITEM.id)}, ${lit(mock)}, '2001', '2001', 'fixture-v1', 'LINKED', now(), ${lit(observation)}, '1', now())`);
      const { id: quotationId, number } = await issue(draftPayload(`${TAG} layout`));
      sql(`UPDATE core."keyValuePair" SET value = jsonb_set(value, '{faults}', '{"registerProforma":"TIMEOUT_BEFORE_COMMIT"}'::jsonb) WHERE key = ${lit('acct-mock-catalog:v1:' + mock)}`);
      const reviewed = await rest(sessionOne, { action: 'accounting-outbound-preview-quotation-export', connectionId: mock, quotationId });
      const sent = await rest(sessionOne, { action: 'accounting-outbound-execute-quotation-export', connectionId: mock, quotationId, expectedFingerprint: reviewed.preview?.expectedFingerprint });
      assert.equal(sent.code, 'RECONCILIATION_REQUIRED', JSON.stringify(sent).slice(0, 300));

      const layout = {};
      for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
        const { context, page, rail } = await openDocuments(viewport);
        await page.getByRole('button', { name: 'نیازمند بررسی', exact: true }).click();
        await page.getByPlaceholder('شماره یا مشتری').fill(number);
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
        const row = page.getByLabel('صف اسناد حسابداری').first().getByRole('row').filter({ hasText: number });
        await row.waitFor({ state: 'visible' });
        const measured = await row.evaluate((element) => {
          const cells = Array.from(element.children);
          const statusCell = cells.find((cell) => /نامشخص|بررسی/.test(cell.textContent ?? '') && cell.querySelector('span'));
          const numberCell = statusCell?.nextElementSibling;
          const box = (node) => node.getBoundingClientRect();
          const inside = (inner, outer) => inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
          const statusBox = box(statusCell);
          const numberBox = box(numberCell);
          const texts = Array.from(statusCell.querySelectorAll('span'));
          const [badge, message] = texts;
          const computed = getComputedStyle(statusCell);
          return {
            cellStyle: `${computed.display}/${computed.flexDirection}`,
            stacked: message === undefined || box(badge).bottom <= box(message).top + 1,
            statusFits: statusCell.scrollWidth <= statusCell.clientWidth + 1,
            textsInside: texts.every((span) => inside(box(span), statusBox)),
            overlap: !(statusBox.right <= numberBox.left + 1 || numberBox.right <= statusBox.left + 1),
            numberText: numberCell.textContent,
            statusLines: Math.round(statusBox.height),
          };
        });
        assert.equal(measured.stacked, true, `status badge and reason are side by side at ${viewport.width}: ${measured.cellStyle}`);
        assert.equal(measured.statusFits, true, `status column overflows at ${viewport.width}`);
        assert.equal(measured.textsInside, true, `status text escapes its cell at ${viewport.width}`);
        assert.equal(measured.overlap, false, `status and document number overlap at ${viewport.width}`);
        assert.equal(measured.numberText.trim(), '—', 'no acknowledged number for a before-commit timeout');
        layout[viewport.width] = measured;
        await page.screenshot({ path: path.join(OUT_DIR, `t16-needs-review-layout-${viewport.width}.png`) });

        if (viewport.width === 1440) {
          await rail('اتصال‌ها').click();
          await page.getByPlaceholder('نام اتصال یا نرم‌افزار').fill(`${TAG} Asan history`);
          await page.getByRole('button', { name: `عملیات ${TAG} Asan history` }).click();
          await page.getByRole('menuitem', { name: 'ویرایش' }).click();
          const warning = 'ذخیره اتصال به معنی اجازه خواندن واقعی یا ارسال سند نیست.';
          await page.getByText(warning, { exact: false }).waitFor({ state: 'visible' });
          for (const forbidden of ['تأیید انتقال ناامن', 'خواندن انجام می‌شود']) {
            assert.equal(await page.getByText(forbidden, { exact: false }).count(), 0, `"${forbidden}" must not be shown`);
          }
          await page.screenshot({ path: path.join(OUT_DIR, 't16-connection-security-message.png') });
          layout.connectionMessage = warning;
        }
        await context.close();
      }
      return { quotation: number, layout };
    });

    await runCheck('R05-discounted-vat-and-rounding-3001', async () => {
      assert.ok(isUuid(mock), 'Mock fixture missing');
      const oneRial = await issue(discountedVatPayload(`${TAG} R05 step 1`, 1n));
      const thousandRial = await issue(discountedVatPayload(`${TAG} R05 step 1000`, 1000n));
      const preview = async (quotationId) => (await rest(sessionOne, { action: 'accounting-outbound-preview-quotation-export', connectionId: mock, quotationId })).preview;
      const exact = await preview(oneRial.id);
      const rounded = await preview(thousandRial.id);
      const reconciled = (value) => value?.documentPreview?.checks?.find((check) => check.code === 'AMOUNT_RECONCILED')?.ok;
      assert.equal(exact?.decision?.kind, 'READY', JSON.stringify(exact).slice(0, 600));
      assert.equal(exact.documentPreview.documentError, null);
      assert.equal(reconciled(exact), true);
      assert.deepEqual(exact.documentPreview.lines.map((line) => [line.discountMicros, line.netMicros]),
        [['390000.000000', '7410000.000000'], ['62000.000000', '558000.000000']]);
      assert.deepEqual({ total: exact.documentPreview.totals.total, tax: exact.documentPreview.totals.tax, discount: exact.documentPreview.totals.discount },
        { total: '8764800.000000', tax: '796800.000000', discount: '452000.000000' });
      assert.notEqual(rounded?.decision?.kind, 'READY', JSON.stringify(rounded).slice(0, 600));
      assert.equal(rounded.documentPreview.documentError?.code, 'DOCUMENT_ROUNDING_NOT_TRANSFERABLE');
      assert.equal(rounded.documentPreview.totals.total, '8764000.000000');
      assert.equal(rounded.documentPreview.totals.beforeRounding, '8764800.000000');
      assert.equal(rounded.documentPreview.totals.rounding, '-800.000000');
      const forced = await rest(sessionOne, { action: 'accounting-outbound-execute-quotation-export', connectionId: mock, quotationId: thousandRial.id,
        expectedFingerprint: rounded.expectedFingerprint ?? 'f'.repeat(64) });
      assert.equal(forced.success, false, 'a rounded document cannot be forced through');

      const { context, page } = await openDocuments({ width: 1440, height: 900 });
      const openReview = async (number) => {
        await page.getByPlaceholder('شماره یا مشتری').fill(number);
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
        const row = page.getByLabel('صف اسناد حسابداری').first().getByRole('row').filter({ hasText: number });
        await row.getByRole('button', { name: 'ارسال', exact: true }).click();
        return page.getByRole('dialog', { name: `ارسال پیش‌فاکتور ${number} به حسابداری` });
      };
      let dialog = await openReview(thousandRial.number);
      await dialog.getByText('حسابداری آزمایشی', { exact: false }).first().waitFor({ state: 'visible' });
      await dialog.getByText('اختلاف رند کردن', { exact: true }).waitFor({ state: 'visible' });
      await dialog.getByText('مبلغ پیش از رند کردن', { exact: false }).waitFor({ state: 'visible' });
      await dialog.getByText('یک پیش‌فاکتور جدید با مبنای رند کردن یک ریال', { exact: false }).first().waitFor({ state: 'visible' });
      assert.equal(await dialog.getByRole('button', { name: /تأیید و ارسال/ }).count(), 0, 'no send action for the rounded document');
      await page.screenshot({ path: path.join(OUT_DIR, 'r05-rounding-blocked-preflight.png') });
      await dialog.getByRole('button', { name: 'بستن', exact: true }).last().click();

      dialog = await openReview(oneRial.number);
      await dialog.getByText('برابر با پیش‌فاکتور', { exact: true }).waitFor({ state: 'visible' });
      await page.screenshot({ path: path.join(OUT_DIR, 'r05-exact-preflight.png') });
      await dialog.getByRole('button', { name: /تأیید و ارسال/ }).click();
      await dialog.getByText(/ثبت شد — شماره سند/).waitFor({ state: 'visible' });
      await page.screenshot({ path: path.join(OUT_DIR, 'r05-exact-sent.png') });
      await context.close();

      const ledger = (quotationId) => json(`SELECT coalesce(json_agg(state::text), '[]') FROM ${table('_accountingSyncOperation')}
        WHERE "connectionId" = ${lit(mock)} AND "internalEntityId" = ${lit(quotationId)}`);
      assert.deepEqual(ledger(oneRial.id), ['SUCCEEDED'], 'the exact document is registered once');
      assert.deepEqual(ledger(thousandRial.id), [], 'the rounded document is never claimed');
      return { exact: { quotation: oneRial.number, decision: exact.decision.kind, total: exact.documentPreview.totals.total, sent: 'SUCCEEDED' },
        rounded: { quotation: thousandRial.number, code: rounded.documentPreview.documentError.code, total: rounded.documentPreview.totals.total,
          beforeRounding: rounded.documentPreview.totals.beforeRounding, forced: forced.code } };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    listener.close();
    const ids = fixtures.quotations.filter(isUuid).map(lit).join(',');
    if (ids !== '') {
      sql(`DELETE FROM "${SCHEMA}"."timelineActivity" WHERE "targetQuotationId" IN (${ids}) OR "targetQuotationRevisionId" IN (SELECT id FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${ids}));
        DELETE FROM ${table('_quotationCustomerLink')} WHERE "quotationId" IN (${ids}); DELETE FROM ${table('_quotationShare')} WHERE "quotationId" IN (${ids});
        DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${ids}); DELETE FROM ${table('_quotationLine')} WHERE "quotationId" IN (${ids});
        DELETE FROM ${table('_quotation')} WHERE id IN (${ids});`);
    }
    for (const connectionId of fixtures.connections.filter(isUuid)) {
      const id = lit(connectionId);
      sql(`DELETE FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${id};
        DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id};
        DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingConnection')} WHERE id = ${id};
        DELETE FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + connectionId)};`);
    }
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['T16-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { afterDigests } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS T16-owner-preservation' : 'FAIL T16-owner-preservation');
  }

  fs.writeFileSync(path.join(OUT_DIR, 't16-acceptance-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, listenerReachable, results }, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T16_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T16_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T16_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

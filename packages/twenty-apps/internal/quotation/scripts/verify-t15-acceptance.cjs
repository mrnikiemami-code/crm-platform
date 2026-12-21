// T15 acceptance on quotation 0.1.134: duplicate-send prevention across destinations and
// concurrent sessions, durable Mock faults, reconciliation evidence and actor attribution.
// Two isolated Mock connections (X, Y) are created and removed; the settings page always
// targets the owner's default connection, so quotation action requests are rewritten to the
// active fixture id. Faults are one-shot entries in the fixture connection's Mock state.
// No live accounting destination is contacted.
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
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T15_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PILOT_A = { userWorkspaceId: '8200730c-fbb4-4d77-9913-eaede85178ab', workspaceMemberId: '027d9706-5b53-48cd-be31-d06f82fec3ee' };
const PERSON_SENDABLE = '0045b1c8-9197-439a-94d2-c6891d19fc5d';
const ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', price: '450000.000000',
};
const SEQUENCE_SCOPE = 'QUOTATION:1405';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t15');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T15V${STAMP.slice(-6)}`;

const sql = (query) => execFileSync('docker',
  ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
  { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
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
const graphql = async (token, query) => {
  const response = await fetch(`${API}/graphql`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ query }),
  });
  return response.json();
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before),
    revisions: digest('_quotationRevision', before),
    connections: digest('_accountingConnection', before),
    partyLinks: digest('_accountingPartyLink', before),
    itemLinks: digest('_accountingItemLink', before),
    syncOperations: digest('_accountingSyncOperation', before),
    financeAccess: digest('_accountingFinanceAccess', before),
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t`),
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

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t15-failure-${id}-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 600));
  }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  // Two independent signed-in sessions of the settings-role user, and one limited user.
  const sessionOne = await mint('pilot.a@local.test', 'PilotPass123!');
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const sessionTwo = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const fixtures = { connections: [], quotations: [], issued: 0 };
  const quotation = {};
  let browser = null;
  let connX = null;
  let connY = null;

  const saveConnection = async (suffix) => {
    const name = `${TAG} ${suffix}`;
    const saved = await rest(sessionOne, {
      action: 'accounting-connection-save', name, adapterId: 'mock',
      settings: { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
        specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9' },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } },
    });
    const id = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(id), JSON.stringify(saved).slice(0, 300));
    fixtures.connections.push(id);
    const partyPreview = await rest(sessionOne, { action: 'accounting-outbound-preview-party-push', connectionId: id, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE });
    const partySent = await rest(sessionOne, { action: 'accounting-outbound-execute-party-push', connectionId: id, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE, expectedFingerprint: partyPreview.preview?.fingerprint });
    assert.equal(partySent.success, true, JSON.stringify(partySent).slice(0, 300));
    const observation = JSON.stringify({ version: '1', capturedAt: new Date().toISOString(), externalItemId: '2001', crmUnitRecordId: ITEM.unitRecordId,
      vendorUnitId: null, vendorUnitName: null, vendorSecondaryUnitName: null, observation: null });
    sql(`INSERT INTO ${table('_accountingItemLink')} (id, name, "itemId", "connectionId", "externalItemId", "externalCode", "remoteVersion", "syncStatus", "lastSyncedAt", "observationJson", "observationVersion", "observedAt")
      VALUES (gen_random_uuid(), ${lit(name + ' item')}, ${lit(ITEM.id)}, ${lit(id)}, '2001', '2001', 'fixture-v1', 'LINKED', now(), ${lit(observation)}, '1', now())`);
    return id;
  };
  const createIssued = async (key) => {
    const draft = await rest(sessionOne, draftPayload(`${TAG} ${key}`));
    assert.equal(draft.success, true, JSON.stringify(draft).slice(0, 300));
    fixtures.quotations.push(draft.quotationId);
    sql(`UPDATE ${table('_quotation')} SET "issuerLegalName" = 'شرکت آزمایشی T15' WHERE id = ${lit(draft.quotationId)}`);
    const pending = await rest(sessionOne, { action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: draft.version });
    assert.equal(pending.success, true, JSON.stringify(pending).slice(0, 300));
    const issued = await rest(sessionOne, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version: pending.version });
    assert.equal(issued.success, true, JSON.stringify(issued).slice(0, 300));
    fixtures.issued += 1;
    const number = sql(`SELECT coalesce("quotationNumber", '') FROM ${table('_quotation')} WHERE id = ${lit(draft.quotationId)}`);
    quotation[key] = { id: draft.quotationId, number };
    return quotation[key];
  };
  const claims = (quotationId) => json(`SELECT coalesce(json_agg(json_build_object('id', id, 'connectionId', "connectionId", 'state', state::text,
      'externalDocumentId', coalesce("externalDocumentId", ''), 'errorCode', coalesce("errorCode", ''), 'attempts', attempts, 'source', "createdBySource"::text)
      ORDER BY "createdAt"), '[]') FROM ${table('_accountingSyncOperation')} WHERE "internalEntityId" = ${lit(quotationId)} AND kind::text = 'QUOTATION_REVISION_PUSH'`);
  const mockState = (connectionId) => json(`SELECT value::text FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + connectionId)}`);
  const nextNumber = (connectionId) => mockState(connectionId)?.nextDocumentNumber ?? null;
  const setFault = (connectionId, fault) => sql(`UPDATE core."keyValuePair" SET value = jsonb_set(value, '{faults}', ${lit(JSON.stringify({ registerProforma: fault }))}::jsonb)
    WHERE key = ${lit('acct-mock-catalog:v1:' + connectionId)}`);
  const preview = (token, connectionId, quotationId) => rest(token, { action: 'accounting-outbound-preview-quotation-export', connectionId, quotationId });
  const send = (token, connectionId, quotationId, expectedFingerprint) =>
    rest(token, { action: 'accounting-outbound-execute-quotation-export', connectionId, quotationId, expectedFingerprint });
  const reviewedSend = async (connectionId, quotationId) => {
    const reviewed = await preview(sessionOne, connectionId, quotationId);
    assert.equal(reviewed.preview?.decision?.kind, 'READY', JSON.stringify(reviewed).slice(0, 400));
    return send(sessionOne, connectionId, quotationId, reviewed.preview.expectedFingerprint);
  };
  const exportRows = async (connectionId) => {
    const rows = [];
    let cursor = null;
    do {
      const page = (await rest(sessionOne, { action: 'accounting-outbound-list-exportable-quotations', connectionId, pageSize: 50, ...(cursor ? { cursor } : {}) })).page;
      rows.push(...(page?.rows ?? []));
      cursor = page?.hasNextPage ? page.nextCursor : null;
    } while (cursor);
    return new Map(rows.map((row) => [row.quotationId, row]));
  };

  try {
    connX = await saveConnection('X');
    connY = await saveConnection('Y');
    for (const key of ['RACE', 'BEFORE', 'AFTER', 'SWITCH', 'LOST', 'DOUBLE']) await createIssued(key);

    await runCheck('T15-concurrent-sessions-and-destinations', async () => {
      const [onX, onY] = await Promise.all([preview(sessionOne, connX, quotation.RACE.id), preview(sessionTwo, connY, quotation.RACE.id)]);
      const fingerprintX = onX.preview?.expectedFingerprint;
      const fingerprintY = onY.preview?.expectedFingerprint;
      assert.match(fingerprintX, /^[0-9a-f]{64}$/);
      assert.match(fingerprintY, /^[0-9a-f]{64}$/);
      const before = { x: nextNumber(connX), y: nextNumber(connY) };
      const attempts = [
        ['sessionOne→X', send(sessionOne, connX, quotation.RACE.id, fingerprintX)],
        ['sessionOne→X (double click)', send(sessionOne, connX, quotation.RACE.id, fingerprintX)],
        ['sessionTwo→X', send(sessionTwo, connX, quotation.RACE.id, fingerprintX)],
        ['sessionTwo→Y', send(sessionTwo, connY, quotation.RACE.id, fingerprintY)],
        ['sessionOne→Y', send(sessionOne, connY, quotation.RACE.id, fingerprintY)],
        ['limited user→X', send(limitedToken, connX, quotation.RACE.id, fingerprintX)],
      ];
      const settled = await Promise.all(attempts.map(([, request]) => request));
      const outcomes = Object.fromEntries(attempts.map(([label], index) => [label, settled[index].success === true ? 'REGISTERED:' + settled[index].outcome?.documentNumber : settled[index].code]));
      const registered = settled.filter((value) => value.success === true);
      assert.equal(registered.length, 1, 'exactly one registration: ' + JSON.stringify(outcomes));
      assert.equal(outcomes['limited user→X'], 'FORBIDDEN');
      const vendorWrites = (nextNumber(connX) - before.x) + (nextNumber(connY) - before.y);
      assert.equal(vendorWrites, 1, 'exactly one vendor registration across both destinations');
      const ledger = claims(quotation.RACE.id);
      assert.equal(ledger.length, 1, 'exactly one claim across both destinations: ' + JSON.stringify(ledger));
      assert.equal(ledger[0].state, 'SUCCEEDED');
      assert.equal(ledger[0].source, 'APPLICATION');
      const winner = ledger[0].connectionId === connX ? 'X' : 'Y';
      for (const [label, code] of Object.entries(outcomes)) {
        if (code.startsWith('REGISTERED') || label.startsWith('limited')) continue;
        const sameDestination = label.endsWith(winner) || label.includes(`→${winner} `);
        assert.ok(sameDestination ? ['ALREADY_SUCCEEDED', 'OPERATION_IN_PROGRESS'].includes(code) : code === 'QUOTATION_EXPORTED_ELSEWHERE',
          `${label} returned ${code}`);
      }
      return { outcomes, winner, ledger: ledger.map(({ state, externalDocumentId }) => `${state}:${externalDocumentId}`), vendorWrites };
    });

    await runCheck('T15-fault-before-commit-no-replay', async () => {
      const counter = nextNumber(connX);
      setFault(connX, 'TIMEOUT_BEFORE_COMMIT');
      const first = await reviewedSend(connX, quotation.BEFORE.id);
      assert.equal(first.code, 'RECONCILIATION_REQUIRED', JSON.stringify(first));
      assert.equal(nextNumber(connX), counter, 'nothing committed before the timeout');
      assert.deepEqual(mockState(connX).faults ?? {}, {}, 'fault is one-shot');
      const ledger = claims(quotation.BEFORE.id);
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].state, 'MANUAL_EXPORT_REQUIRED');
      assert.equal(ledger[0].externalDocumentId, '');
      const fresh = await preview(sessionOne, connX, quotation.BEFORE.id);
      const retry = await send(sessionOne, connX, quotation.BEFORE.id, fresh.preview?.expectedFingerprint || 'a'.repeat(64));
      assert.equal(retry.success, false, 'an uncertain send is never replayed');
      assert.equal(nextNumber(connX), counter, 'no replay reached the vendor');
      const row = (await exportRows(connX)).get(quotation.BEFORE.id);
      assert.equal(row?.sendState, 'UNKNOWN');
      assert.equal(row?.reconciliationOperationId, ledger[0].id);
      const observed = await rest(sessionOne, { action: 'accounting-outbound-reconcile-quotation', connectionId: connX, quotationId: quotation.BEFORE.id, operationId: ledger[0].id });
      assert.equal(observed.success, true, JSON.stringify(observed).slice(0, 300));
      assert.equal(observed.observation.status, 'IDENTITY_NOT_OBSERVED');
      assert.equal(observed.observation.replayAllowed, false);
      assert.equal(observed.observation.fiscalConfirmed, false);
      assert.deepEqual(claims(quotation.BEFORE.id), ledger, 'observation never rewrites the claim');
      const again = await send(sessionOne, connX, quotation.BEFORE.id, fresh.preview?.expectedFingerprint || 'a'.repeat(64));
      assert.equal(again.success, false, 'a report that omits the document never permits replay');
      return { firstCode: first.code, retryCode: retry.code, observation: observed.observation.status, afterObservationCode: again.code, counter };
    });

    await runCheck('T15-commit-then-timeout-readback', async () => {
      const counter = nextNumber(connX);
      setFault(connX, 'COMMIT_THEN_TIMEOUT');
      const first = await reviewedSend(connX, quotation.AFTER.id);
      assert.equal(first.code, 'RECONCILIATION_REQUIRED', JSON.stringify(first));
      assert.equal(nextNumber(connX), counter + 1, 'the vendor committed exactly once');
      const ledger = claims(quotation.AFTER.id);
      assert.equal(ledger.length, 1);
      assert.equal(ledger[0].state, 'MANUAL_EXPORT_REQUIRED');
      const committed = (mockState(connX).proformas ?? []).find((document) => document.description.includes(`[CRM:${ledger[0].id}]`));
      assert.ok(committed, 'the committed document carries the exact operation marker');
      assert.equal(committed.externalDocumentId, String(counter));
      const fresh = await preview(sessionOne, connX, quotation.AFTER.id);
      const retry = await send(sessionOne, connX, quotation.AFTER.id, fresh.preview?.expectedFingerprint || 'a'.repeat(64));
      assert.equal(retry.success, false);
      assert.equal(nextNumber(connX), counter + 1, 'no replay after a lost response');
      return { firstCode: first.code, retryCode: retry.code, committedDocument: committed.externalDocumentId, ledger: `${ledger[0].state}:${ledger[0].errorCode}` };
    });

    await runCheck('T15-stale-and-switched-review', async () => {
      const counters = { x: nextNumber(connX), y: nextNumber(connY) };
      const reviewedOnX = await preview(sessionOne, connX, quotation.SWITCH.id);
      const fingerprint = reviewedOnX.preview?.expectedFingerprint;
      assert.match(fingerprint, /^[0-9a-f]{64}$/);
      const switched = await send(sessionOne, connY, quotation.SWITCH.id, fingerprint);
      const stale = await send(sessionOne, connX, quotation.SWITCH.id, 'b'.repeat(64));
      assert.equal(switched.code, 'QUOTATION_EXPORT_PREVIEW_STALE', 'a review on X never authorizes Y');
      assert.equal(stale.code, 'QUOTATION_EXPORT_PREVIEW_STALE');
      assert.equal(claims(quotation.SWITCH.id).length, 0);
      assert.deepEqual({ x: nextNumber(connX), y: nextNumber(connY) }, counters);
      return { switched: switched.code, stale: stale.code };
    });

    await runCheck('T15-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const traffic = { executes: [], reconciles: 0, dropNextExecuteResponse: false };
      let target = connX;
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const body = request.postData() ?? '';
        if (request.method() !== 'POST' || !body.includes(OWNER_DEFAULT_CONN)) return route.continue();
        const rewritten = body.replaceAll(OWNER_DEFAULT_CONN, target);
        const parsed = JSON.parse(rewritten);
        if (parsed.action === 'accounting-outbound-execute-quotation-export') traffic.executes.push(parsed.quotationId);
        if (parsed.action === 'accounting-outbound-reconcile-quotation') traffic.reconciles += 1;
        const response = await route.fetch({ postData: rewritten });
        if (parsed.action === 'accounting-outbound-execute-quotation-export' && traffic.dropNextExecuteResponse) {
          // The server completed the send; only its answer is lost on the way back.
          traffic.dropNextExecuteResponse = false;
          await response.text();
          return route.abort('failed');
        }
        const text = (await response.text()).replaceAll(target, OWNER_DEFAULT_CONN);
        return route.fulfill({ response, body: text });
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      const shot = (label) => page.screenshot({ path: path.join(OUT_DIR, `t15-${label}.png`) });
      const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();
      const openDocuments = async () => {
        await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
        await rail('اسناد').waitFor({ state: 'visible' });
        await rail('اسناد').click();
        await page.getByLabel('صف اسناد حسابداری').first().waitFor({ state: 'visible' });
      };
      const queue = () => page.getByLabel('صف اسناد حسابداری').first();
      const searchQueue = async (text) => {
        await page.getByPlaceholder('شماره یا مشتری').fill(text);
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
      };
      const rowFor = (number) => queue().getByRole('row').filter({ hasText: number });
      const detail = {};
      await openDocuments();

      // Lost response in a bulk send: the first answer never arrives, the rest is not sent.
      for (const key of ['LOST', 'DOUBLE']) {
        await searchQueue(quotation[key].number);
        const checkbox = queue().getByRole('checkbox', { name: 'انتخاب ' + quotation[key].number });
        await checkbox.waitFor({ state: 'visible' });
        await checkbox.click();
        for (let attempt = 0; attempt < 20 && !(await checkbox.isChecked()); attempt += 1) await page.waitForTimeout(250);
        assert.ok(await checkbox.isChecked(), 'could not select ' + quotation[key].number);
      }
      await page.getByRole('button', { name: /بررسی و ارسال انتخاب‌شده‌ها \(۲\)/ }).click();
      const bulk = page.getByRole('dialog', { name: 'ارسال پیش‌فاکتورها به حسابداری' });
      await bulk.getByText('۲ آماده ارسال').waitFor({ state: 'visible' });
      traffic.dropNextExecuteResponse = true;
      await bulk.getByRole('button', { name: 'تأیید و ارسال (۲)' }).click();
      await bulk.getByText('پاسخ ارسال دریافت نشد', { exact: false }).waitFor({ state: 'visible' });
      await bulk.getByText('ارسال نشد؛ ابتدا نتیجه سند قبلی را بررسی کنید.').waitFor({ state: 'visible' });
      assert.equal(traffic.executes.length, 1, 'the remainder of a bulk send stops after an unknown answer');
      const lostKey = traffic.executes[0] === quotation.LOST.id ? 'LOST' : 'DOUBLE';
      const heldKey = lostKey === 'LOST' ? 'DOUBLE' : 'LOST';
      assert.equal(await bulk.getByText(/ثبت شد — شماره سند/).count(), 0, 'nothing is reported as registered');
      await shot('lost-response-stops-bulk');
      await bulk.getByText('بستن', { exact: true }).click();
      await bulk.waitFor({ state: 'detached' });
      const lostLedger = claims(quotation[lostKey].id);
      assert.equal(lostLedger.length, 1);
      assert.equal(lostLedger[0].state, 'SUCCEEDED', 'the server completed the send whose answer was lost');
      assert.equal(claims(quotation[heldKey].id).length, 0, 'the held document was not sent');
      detail.lostResponse = { lost: quotation[lostKey].number, ledger: `${lostLedger[0].state}:${lostLedger[0].externalDocumentId}`, held: quotation[heldKey].number };

      // The lost-answer document is shown as sent after reload, never offered again.
      await page.getByRole('button', { name: 'ارسال‌شده‌ها', exact: true }).click();
      await searchQueue(quotation[lostKey].number);
      await rowFor(quotation[lostKey].number).getByText(lostLedger[0].externalDocumentId).waitFor({ state: 'visible' });

      // Double click on confirm dispatches once.
      await page.getByRole('button', { name: 'در انتظار ارسال', exact: true }).click();
      await searchQueue(quotation[heldKey].number);
      await rowFor(quotation[heldKey].number).getByRole('button', { name: 'ارسال', exact: true }).click();
      const single = page.getByRole('dialog', { name: `ارسال پیش‌فاکتور ${quotation[heldKey].number} به حسابداری` });
      await single.getByText('برابر با پیش‌فاکتور').waitFor({ state: 'visible' });
      await single.getByRole('button', { name: 'تأیید و ارسال (۱)' }).dblclick();
      await single.getByText(/ثبت شد — شماره سند \d+/).waitFor({ state: 'visible' });
      await page.waitForTimeout(1500);
      assert.equal(traffic.executes.filter((id) => id === quotation[heldKey].id).length, 1, 'double click dispatches once');
      await single.getByText('بستن', { exact: true }).click();
      await single.waitFor({ state: 'detached' });
      detail.doubleClick = { quotation: quotation[heldKey].number, ledger: claims(quotation[heldKey].id).map((row) => `${row.state}:${row.externalDocumentId}`) };

      // Needs-review tab: observation only, no resend.
      await page.getByRole('button', { name: 'نیازمند بررسی', exact: true }).click();
      await searchQueue('');
      for (const key of ['BEFORE', 'AFTER']) await rowFor(quotation[key].number).waitFor({ state: 'visible' });
      assert.equal(await queue().getByRole('button', { name: 'ارسال', exact: true }).count(), 0, 'needs-review rows are never resendable');
      await shot('needs-review-tab');
      await rowFor(quotation.AFTER.number).getByRole('button', { name: 'بررسی سند' }).click();
      const review = page.getByRole('dialog', { name: `بررسی پیش‌فاکتور ${quotation.AFTER.number} در حسابداری` });
      await review.getByText('سند متناظر در گزارش پیدا شد').waitFor({ state: 'visible' });
      const reviewText = await review.innerText();
      assert.ok(reviewText.includes('ارسال دوباره مجاز نیست'), 'the observation must state that resend is not allowed');
      assert.ok(reviewText.includes('مبالغ گزارش با مبالغ ارسال‌شده یکسان است'), 'amount comparison must be shown');
      await shot('reconcile-observation');
      await review.getByText('بستن', { exact: true }).click();
      detail.reconcileRequests = traffic.reconciles;

      // Another destination: the already-registered document is blocked at review.
      target = connY;
      await openDocuments();
      await searchQueue(quotation[lostKey].number);
      await rowFor(quotation[lostKey].number).getByRole('button', { name: 'ارسال', exact: true }).click();
      const other = page.getByRole('dialog', { name: `ارسال پیش‌فاکتور ${quotation[lostKey].number} به حسابداری` });
      await other.getByText('از اتصال حسابداری دیگری ثبت شده است', { exact: false }).waitFor({ state: 'visible' });
      assert.equal(await other.getByRole('button', { name: /تأیید و ارسال/ }).count(), 0, 'no confirm for another destination');
      await shot('other-destination-blocked');
      await other.getByText('بستن', { exact: true }).click();
      assert.equal(traffic.executes.length, 2, 'browser dispatched exactly two sends');
      await context.close();
      return detail;
    });

    await runCheck('T15-retired-and-replacement-destination', async () => {
      const yCounter = nextNumber(connY);
      const before = { AFTER: claims(quotation.AFTER.id), BEFORE: claims(quotation.BEFORE.id) };
      const retired = await rest(sessionOne, { action: 'accounting-connection-deactivate', recordId: connX });
      assert.notEqual(retired.success, false, JSON.stringify(retired).slice(0, 300));
      assert.equal(sql(`SELECT "isActive"::text FROM ${table('_accountingConnection')} WHERE id = ${lit(connX)}`), 'false');
      const codes = {};
      for (const key of ['BEFORE', 'AFTER', 'LOST', 'DOUBLE']) {
        const reviewed = await preview(sessionOne, connY, quotation[key].id);
        const sent = await send(sessionOne, connY, quotation[key].id, 'c'.repeat(64));
        codes[key] = { preview: reviewed.code ?? reviewed.preview?.decision?.kind, send: sent.code };
        const expected = key === 'BEFORE' || key === 'AFTER' ? 'QUOTATION_EXPORT_UNCERTAIN_ELSEWHERE' : 'QUOTATION_EXPORTED_ELSEWHERE';
        assert.equal(reviewed.code, expected, `${key} preview on the replacement destination`);
        assert.ok(/[\u0600-\u06FF]/.test(String(reviewed.message)), 'Persian reason');
      }
      for (const key of Object.keys(codes)) assert.equal(codes[key].send, codes[key].preview, `${key} send is refused before claim`);
      assert.equal(nextNumber(connY), yCounter, 'the replacement destination received nothing');
      assert.deepEqual({ AFTER: claims(quotation.AFTER.id), BEFORE: claims(quotation.BEFORE.id) }, before, 'history is not rewritten');
      return codes;
    });

    await runCheck('T15-ledger-tamper-refused', async () => {
      const target = claims(quotation.BEFORE.id)[0];
      const attempts = {
        update: await graphql(sessionOne, `mutation { updateAccountingSyncOperation(id: "${target.id}", data: { state: CANCELLED }) { id state } }`),
        softDelete: await graphql(sessionOne, `mutation { deleteAccountingSyncOperation(id: "${target.id}") { id } }`),
        destroy: await graphql(sessionOne, `mutation { destroyAccountingSyncOperation(id: "${target.id}") { id } }`),
        forge: await graphql(sessionOne, `mutation { createAccountingSyncOperation(data: { name: "forged", kind: QUOTATION_REVISION_PUSH, state: CANCELLED, internalEntityId: "${quotation.BEFORE.id}", connectionId: "${connY}" }) { id } }`),
        auditDelete: await graphql(sessionOne, `mutation { deleteAccountingFinanceAccesses(filter: { connectionId: { eq: "${connX}" } }) { id } }`),
      };
      const refused = Object.fromEntries(Object.entries(attempts).map(([key, value]) => [key, Array.isArray(value.errors) && value.errors.length > 0 ? String(value.errors[0].message).slice(0, 80) : 'ACCEPTED']));
      for (const [key, value] of Object.entries(refused)) assert.notEqual(value, 'ACCEPTED', `${key} must be refused`);
      assert.deepEqual(claims(quotation.BEFORE.id), [target], 'the uncertain claim is unchanged');
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE name = 'forged'`), '0');
      return refused;
    });

    await runCheck('T15-audit-actor-and-evidence', async () => {
      const ids = [connX, connY].map(lit).join(',');
      const events = json(`SELECT coalesce(json_agg(json_build_object('requestId', "requestId", 'actor', "actorWorkspaceId", 'member', "createdByWorkspaceMemberId",
          'source', "createdBySource"::text, 'connectionId', "connectionId", 'subjectId', "subjectId", 'report', "reportType", 'phase', phase,
          'code', "outcomeCode", 'operationId', coalesce("operationId", ''), 'evidence', coalesce("evidenceJson", '')) ORDER BY "createdAt"), '[]')
        FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" IN (${ids}) AND "deletedAt" IS NULL`);
      const exports = events.filter((event) => event.report === 'DOCUMENT_EXPORT');
      const reconciliations = events.filter((event) => event.report === 'RECONCILIATION');
      assert.ok(exports.length > 0 && reconciliations.length > 0, 'export and reconciliation events recorded');
      for (const event of events) {
        assert.equal(event.actor, PILOT_A.userWorkspaceId, 'original user attributed');
        assert.equal(event.member, PILOT_A.workspaceMemberId, 'original workspace member attributed');
      }
      const byRequest = new Map();
      for (const event of events) byRequest.set(event.requestId, [...(byRequest.get(event.requestId) ?? []), event]);
      for (const [requestId, group] of byRequest) {
        assert.deepEqual(group.map((event) => event.phase), ['REQUESTED', 'COMPLETED'], `request ${requestId} must have intent then completion`);
      }
      const completed = (quotationId, report) => events.filter((event) => event.subjectId === quotationId && event.report === report && event.phase === 'COMPLETED');
      const registered = completed(quotation.RACE.id, 'DOCUMENT_EXPORT').filter((event) => event.code === 'DOCUMENT_REGISTERED');
      assert.equal(registered.length, 1, 'one registered completion for the raced quotation');
      const raceClaim = claims(quotation.RACE.id)[0];
      assert.deepEqual(JSON.parse(registered[0].evidence), { operationId: raceClaim.id, externalDocumentId: raceClaim.externalDocumentId });
      assert.ok(completed(quotation.BEFORE.id, 'DOCUMENT_EXPORT').some((event) => event.code === 'RECONCILIATION_REQUIRED'));
      const lostCompletion = completed(quotation.LOST.id, 'DOCUMENT_EXPORT').concat(completed(quotation.DOUBLE.id, 'DOCUMENT_EXPORT'));
      assert.equal(lostCompletion.filter((event) => event.code === 'DOCUMENT_REGISTERED').length, 2, 'the lost-answer send is still recorded as registered');
      const observedBefore = completed(quotation.BEFORE.id, 'RECONCILIATION').find((event) => event.code === 'RECONCILIATION_OBSERVED');
      const observedAfter = completed(quotation.AFTER.id, 'RECONCILIATION').find((event) => event.code === 'RECONCILIATION_OBSERVED');
      assert.equal(JSON.parse(observedBefore.evidence).status, 'IDENTITY_NOT_OBSERVED');
      const afterEvidence = JSON.parse(observedAfter.evidence);
      assert.equal(afterEvidence.status, 'DETAILS_OBSERVED');
      assert.equal(afterEvidence.replayAllowed, false);
      assert.equal(afterEvidence.fiscalConfirmed, false);
      assert.equal(observedAfter.operationId, claims(quotation.AFTER.id)[0].id);
      return { exportEvents: exports.length, reconciliationEvents: reconciliations.length, requests: byRequest.size,
        afterObservation: { status: afterEvidence.status, externalDocumentId: afterEvidence.externalDocumentId, priceFieldsEqual: afterEvidence.priceFieldsEqual } };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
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
    results['T15-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { afterDigests, fixtureQuotations: Object.fromEntries(Object.entries(quotation).map(([key, value]) => [key, value.number])) } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS T15-owner-preservation' : 'FAIL T15-owner-preservation');
  }

  fs.writeFileSync(path.join(OUT_DIR, 't15-acceptance-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T15_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T15_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T15_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

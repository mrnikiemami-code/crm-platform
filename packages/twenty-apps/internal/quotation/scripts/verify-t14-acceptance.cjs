// T13/T14 acceptance on quotation 0.1.133: one Edge walkthrough on http://localhost:3001
// against isolated fixture Mock connections, plus REST refusals. The settings page always
// targets the workspace default connection (owner data), so every quotation action request
// is rewritten from the owner connection id to the active fixture id, and responses back.
// Fixture quotations are issued for real and removed afterwards; the issue counter they
// consumed is restored only when no other document was numbered meanwhile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T14_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PERSON_SENDABLE = '0045b1c8-9197-439a-94d2-c6891d19fc5d';
const PERSON_NO_IDENTITY = '0553587b-04ff-5931-8193-9c2005abd73c';
const ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', price: '450000.000000',
};
const SEQUENCE_SCOPE = 'QUOTATION:1405';

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t14');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T14V${STAMP.slice(-6)}`;

const sql = (query) => execFileSync('docker',
  ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
  { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const table = (name) => `"${SCHEMA}"."${name}"`;

const rest = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 400) }; }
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
    sequence: sql(`SELECT coalesce(string_agg("scopeKey" || ':' || "lastIssued", ',' ORDER BY "scopeKey"), '') FROM ${table('_quotationSequence')}`),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t`),
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%' AND "createdAt" < ${lit(runStartedAt)}::timestamptz`),
  };
};

const draftPayload = (name, personId) => ({
  action: 'save-draft', quotationId: null, expectedVersion: null,
  header: { name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', taxPolicy: 'IR_VAT_9',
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
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `t14-failure-${id}-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 500));
  }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const sequenceBefore = Number(sql(`SELECT "lastIssued" FROM ${table('_quotationSequence')} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)}`));
  const fixtures = { connections: [], quotations: [], issued: 0 };
  const quotation = {};
  let browser = null;

  const saveConnection = async (suffix, mockProfile) => {
    const name = `${TAG} ${suffix}`;
    const saved = await rest(adminToken, {
      action: 'accounting-connection-save', name, adapterId: 'mock',
      settings: { baseUrl: 'https://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: true,
        specialCodes: { discount: true, duty: true, tax: true }, taxPolicyMappings: { IR_VAT_9: '9' },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile } },
    });
    const id = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(id), JSON.stringify(saved).slice(0, 300));
    fixtures.connections.push(id);
    return id;
  };
  const createQuotation = async (key, personId, issue) => {
    const draft = await rest(adminToken, draftPayload(`${TAG} ${key}`, personId));
    assert.equal(draft.success, true, JSON.stringify(draft).slice(0, 300));
    fixtures.quotations.push(draft.quotationId);
    sql(`UPDATE ${table('_quotation')} SET "issuerLegalName" = 'شرکت آزمایشی T14' WHERE id = ${lit(draft.quotationId)}`);
    let version = draft.version;
    if (issue) {
      const pending = await rest(adminToken, { action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version });
      assert.equal(pending.success, true, JSON.stringify(pending).slice(0, 300));
      const issued = await rest(adminToken, { action: 'transition', quotationId: draft.quotationId, toStatus: 'READY_TO_SEND', version: pending.version });
      assert.equal(issued.success, true, JSON.stringify(issued).slice(0, 300));
      fixtures.issued += 1;
      version = issued.version;
    }
    const number = sql(`SELECT coalesce("quotationNumber", '') FROM ${table('_quotation')} WHERE id = ${lit(draft.quotationId)}`);
    quotation[key] = { id: draft.quotationId, number, version };
    return quotation[key];
  };
  const operationsFor = (connectionId, quotationId) => sql(`SELECT coalesce(string_agg(state::text || ':' || coalesce("externalDocumentId", '') || ':' || length(coalesce("payloadFingerprint", '')), ',' ORDER BY "createdAt"), '')
    FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)} AND "internalEntityId" = ${lit(quotationId)} AND "deletedAt" IS NULL`);
  const operationCount = (connectionId) => sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connectionId)} AND kind::text = 'QUOTATION_REVISION_PUSH'`);
  const mockNextDocument = (connectionId) => {
    const raw = sql(`SELECT value::text FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + connectionId)}`);
    return raw === '' ? null : JSON.parse(raw).nextDocumentNumber ?? null;
  };

  try {
    const connMatch = await saveConnection('Match', 'PARTY_UAT');
    const connDocs = await saveConnection('Documents', 'SIMPLE');

    // The document destination knows the sendable customer and the catalog item.
    const partyPreview = await rest(adminToken, { action: 'accounting-outbound-preview-party-push', connectionId: connDocs, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE });
    const partySent = await rest(adminToken, { action: 'accounting-outbound-execute-party-push', connectionId: connDocs, partyType: 'PERSON', internalPartyId: PERSON_SENDABLE, expectedFingerprint: partyPreview.preview?.fingerprint });
    assert.equal(partySent.success, true, JSON.stringify(partySent).slice(0, 300));
    const observation = JSON.stringify({ version: '1', capturedAt: new Date().toISOString(), externalItemId: '2001', crmUnitRecordId: ITEM.unitRecordId,
      vendorUnitId: null, vendorUnitName: null, vendorSecondaryUnitName: null, observation: null });
    sql(`INSERT INTO ${table('_accountingItemLink')} (id, name, "itemId", "connectionId", "externalItemId", "externalCode", "remoteVersion", "syncStatus", "lastSyncedAt", "observationJson", "observationVersion", "observedAt")
      VALUES (gen_random_uuid(), ${lit(TAG + ' item')}, ${lit(ITEM.id)}, ${lit(connDocs)}, '2001', '2001', 'fixture-v1', 'LINKED', now(), ${lit(observation)}, '1', now())`);

    await createQuotation('A', PERSON_SENDABLE, true);
    await createQuotation('B', PERSON_SENDABLE, true);
    await createQuotation('D', PERSON_NO_IDENTITY, true);
    await createQuotation('E', PERSON_SENDABLE, true);
    await createQuotation('C', PERSON_SENDABLE, false);
    const documentCounterBefore = mockNextDocument(connDocs);

    await runCheck('T14-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const traffic = { rewritten: 0, partySearches: [], exportPreviews: 0, exportExecutes: [] };
      let target = connMatch;
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const body = request.postData() ?? '';
        if (request.method() !== 'POST' || !body.includes(OWNER_DEFAULT_CONN)) return route.continue();
        traffic.rewritten += 1;
        const rewritten = body.replaceAll(OWNER_DEFAULT_CONN, target);
        const parsed = JSON.parse(rewritten);
        if (parsed.action === 'accounting-import-search-party-candidates') traffic.partySearches.push(String(parsed.search ?? ''));
        if (parsed.action === 'accounting-outbound-preview-quotation-export') traffic.exportPreviews += 1;
        if (parsed.action === 'accounting-outbound-execute-quotation-export') traffic.exportExecutes.push({ quotationId: parsed.quotationId, fingerprint: parsed.expectedFingerprint });
        const response = await route.fetch({ postData: rewritten });
        const text = (await response.text()).replaceAll(target, OWNER_DEFAULT_CONN);
        return route.fulfill({ response, body: text });
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      const shot = (label) => page.screenshot({ path: path.join(OUT_DIR, `t14-${label}.png`) });
      const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();
      const detail = {};

      // R04 final matching filter: identity candidates by default, broad search only on request.
      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await rail('مشتریان').waitFor({ state: 'visible' });
      await rail('مشتریان').click();
      const incoming = page.getByLabel('مشتریان نرم‌افزار حسابداری').first();
      await incoming.waitFor({ state: 'visible' });
      assert.ok(traffic.rewritten > 0, 'fixture routing is not active');
      await incoming.getByRole('button', { name: 'تطبیق مشتری' }).first().click();
      const matchDialog = page.getByRole('dialog', { name: 'تطبیق مشتری حسابداری با CRM' });
      await matchDialog.waitFor({ state: 'visible' });
      // The front-component renderer serialises a pressed boolean as an empty attribute.
      const pressed = async (name) => {
        const value = await matchDialog.getByRole('button', { name }).getAttribute('aria-pressed');
        return value !== null && value !== 'false';
      };
      assert.ok(await pressed('مشتریان متناظر') && !(await pressed('جست‌وجوی سایر مشتریان')), 'matched scope must be the default');
      const personLabel = await matchDialog.locator('label').filter({ hasText: 'شخص' }).first().innerText();
      await matchDialog.getByRole('combobox', { name: 'مشتری متناظر در CRM' }).click();
      const popup = page.locator('.shared-combobox-popup');
      await popup.waitFor({ state: 'visible' });
      await page.waitForTimeout(800);
      const matchedOptions = await popup.locator('[role="option"]').count();
      assert.ok(matchedOptions <= 50, 'matched list must be capped at 50');
      assert.equal(traffic.partySearches.length, 0, 'default scope must not list CRM customers globally');
      await shot('r04-matching-default');
      await page.keyboard.press('Escape');
      await matchDialog.getByRole('button', { name: 'جست‌وجوی سایر مشتریان' }).click();
      await matchDialog.getByText('حداقل دو حرف از نام مشتری را جست‌وجو کنید.').waitFor({ state: 'visible' });
      await matchDialog.getByRole('combobox', { name: 'مشتری متناظر در CRM' }).click();
      await popup.waitFor({ state: 'visible' });
      const search = popup.locator('.shared-combobox-search');
      await search.fill('ف');
      await page.waitForTimeout(1200);
      assert.equal(traffic.partySearches.length, 0, 'one character must not search');
      assert.equal(await popup.locator('[role="option"]').count(), 0, 'one character must not list customers');
      await search.fill('فر');
      for (let attempt = 0; attempt < 40 && traffic.partySearches.length === 0; attempt += 1) await page.waitForTimeout(250);
      assert.ok(traffic.partySearches.length > 0 && traffic.partySearches.every((value) => value.trim().length >= 2), 'two characters must search: ' + JSON.stringify(traffic.partySearches));
      await popup.locator('[role="option"]').first().waitFor({ state: 'visible' });
      detail.matching = { personTypeLabel: personLabel.trim(), matchedOptions, searches: traffic.partySearches, searchResults: await popup.locator('[role="option"]').count() };
      await shot('r04-matching-search');
      await page.keyboard.press('Escape');
      await matchDialog.getByRole('button', { name: 'انصراف' }).click();
      await matchDialog.waitFor({ state: 'detached' });

      // Documents: the same page, now against the document destination fixture.
      target = connDocs;
      await page.reload({ waitUntil: 'domcontentloaded' });
      await rail('اسناد').waitFor({ state: 'visible' });
      await rail('اسناد').click();
      const queue = page.getByLabel('صف اسناد حسابداری').first();
      await queue.waitFor({ state: 'visible' });
      const searchQueue = async (text) => {
        await page.getByPlaceholder('شماره یا مشتری').fill(text);
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
      };
      const rowFor = (number) => queue.getByRole('row').filter({ hasText: number });

      // Single document: preview first, nothing written until the operator confirms.
      await searchQueue(quotation.A.number);
      await rowFor(quotation.A.number).getByRole('button', { name: 'ارسال', exact: true }).click();
      const single = page.getByRole('dialog', { name: `ارسال پیش‌فاکتور ${quotation.A.number} به حسابداری` });
      await single.waitFor({ state: 'visible' });
      await single.getByText('برابر با پیش‌فاکتور').waitFor({ state: 'visible' });
      const singleText = await single.innerText();
      assert.ok(singleText.includes(ITEM.name), 'sealed line missing from preview');
      assert.ok(singleText.includes('۴۹۰٬۵۰۰ ریال'), 'sealed total missing from preview: ' + singleText.slice(0, 400));
      assert.equal(traffic.exportExecutes.length, 0, 'preview must not dispatch');
      assert.equal(operationsFor(connDocs, quotation.A.id), '', 'preview must not write the ledger');
      await shot('single-review');
      await single.getByRole('button', { name: 'تأیید و ارسال (۱)' }).click();
      const singleResult = single.getByText(/ثبت شد — شماره سند \d+/);
      await singleResult.waitFor({ state: 'visible' });
      const singleNumber = (await singleResult.innerText()).match(/\d+/)[0];
      await shot('single-result');
      await single.getByText('بستن', { exact: true }).click();
      await single.waitFor({ state: 'detached' });
      detail.single = { quotation: quotation.A.number, documentNumber: singleNumber };

      // Selected documents: one ready, one blocked; only the ready one may be confirmed.
      for (const key of ['B', 'D']) {
        await searchQueue(quotation[key].number);
        const checkbox = queue.getByRole('checkbox', { name: 'انتخاب ' + quotation[key].number });
        await checkbox.waitFor({ state: 'visible' });
        await checkbox.click();
        for (let attempt = 0; attempt < 20 && !(await checkbox.isChecked()); attempt += 1) await page.waitForTimeout(250);
        assert.ok(await checkbox.isChecked(), 'could not select ' + quotation[key].number);
      }
      await page.getByRole('button', { name: /بررسی و ارسال انتخاب‌شده‌ها \(۲\)/ }).click();
      const bulk = page.getByRole('dialog', { name: 'ارسال پیش‌فاکتورها به حسابداری' });
      await bulk.waitFor({ state: 'visible' });
      await bulk.getByText('۲ سند بررسی شد').waitFor({ state: 'visible' });
      const bulkText = await bulk.innerText();
      assert.ok(bulkText.includes('۱ آماده ارسال') && bulkText.includes('۱ قابل ارسال نیست'), 'expected one ready and one blocked: ' + bulkText.slice(0, 400));
      assert.ok(bulkText.includes('شناسه ندارد'), 'blocked reason must be shown');
      assert.equal(await bulk.getByRole('checkbox', { name: 'تأیید ' + quotation.D.number }).count(), 0, 'blocked document must not be approvable');
      await bulk.getByRole('row').filter({ hasText: quotation.B.number }).getByRole('button', { name: 'نمایش' }).click();
      await bulk.getByText('برابر با پیش‌فاکتور').waitFor({ state: 'visible' });
      await shot('bulk-review');
      await bulk.getByRole('button', { name: 'تأیید و ارسال (۱)' }).click();
      const bulkResult = bulk.getByText(/ثبت شد — شماره سند \d+/);
      await bulkResult.waitFor({ state: 'visible' });
      const bulkNumber = (await bulkResult.innerText()).match(/\d+/)[0];
      await shot('bulk-result');
      await bulk.getByText('بستن', { exact: true }).click();
      await bulk.waitFor({ state: 'detached' });
      detail.bulk = { sent: quotation.B.number, documentNumber: bulkNumber, blocked: quotation.D.number };

      assert.equal(traffic.exportExecutes.length, 2, 'exactly the two approved documents are dispatched');
      assert.ok(traffic.exportExecutes.every((call) => /^[0-9a-f]{64}$/.test(call.fingerprint)), 'each dispatch carries its reviewed fingerprint');
      assert.deepEqual(traffic.exportExecutes.map((call) => call.quotationId), [quotation.A.id, quotation.B.id]);

      // Sent tab shows both document numbers; history names the operation in Persian.
      await page.getByRole('button', { name: 'ارسال‌شده‌ها', exact: true }).click();
      for (const [key, number] of [['A', singleNumber], ['B', bulkNumber]]) {
        await searchQueue(quotation[key].number);
        const row = rowFor(quotation[key].number);
        await row.waitFor({ state: 'visible' });
        const text = await row.innerText();
        assert.ok(text.includes('ثبت‌شده در حسابداری') && text.includes(number), `sent row for ${key} incomplete: ${text}`);
      }
      await searchQueue('');
      await page.getByText('ثبت پیش‌فاکتور').first().waitFor({ state: 'visible' });
      await shot('sent-tab-history');
      detail.rewrittenRequests = traffic.rewritten;
      detail.exportPreviews = traffic.exportPreviews;
      await context.close();
      return detail;
    });

    await runCheck('T14-ledger-and-vendor-readback', async () => {
      const a = operationsFor(connDocs, quotation.A.id);
      const b = operationsFor(connDocs, quotation.B.id);
      assert.match(a, /^SUCCEEDED:\d+:64$/, 'A ledger: ' + a);
      assert.match(b, /^SUCCEEDED:\d+:64$/, 'B ledger: ' + b);
      assert.equal(operationsFor(connDocs, quotation.D.id), '', 'blocked document must not be claimed');
      const counterAfter = mockNextDocument(connDocs);
      assert.equal(counterAfter - (documentCounterBefore ?? 500), 2, 'vendor registered exactly two documents');
      const queue = await rest(adminToken, { action: 'accounting-outbound-list-exportable-quotations', connectionId: connDocs, pageSize: 50 });
      const all = [];
      let page = queue.page;
      all.push(...(page?.rows ?? []));
      while (page?.hasNextPage) {
        const next = await rest(adminToken, { action: 'accounting-outbound-list-exportable-quotations', connectionId: connDocs, pageSize: 50, cursor: page.nextCursor });
        page = next.page; all.push(...(page?.rows ?? []));
      }
      const byId = new Map(all.map((row) => [row.quotationId, row]));
      assert.equal(byId.get(quotation.A.id)?.sendState, 'SENT');
      assert.equal(byId.get(quotation.A.id)?.externalDocumentId, a.split(':')[1]);
      assert.equal(byId.get(quotation.B.id)?.sendState, 'SENT');
      assert.equal(byId.get(quotation.D.id)?.sendState, 'PENDING');
      assert.ok(!byId.has(quotation.C.id), 'drafts are never exportable');
      const history = await rest(adminToken, { action: 'accounting-outbound-operations', connectionId: connDocs, quotationId: quotation.A.id });
      return { ledgerA: a, ledgerB: b, vendorCounter: { before: documentCounterBefore, after: counterAfter }, historyRows: Array.isArray(history.operations) ? history.operations.length : history };
    });

    await runCheck('T14-refusals-without-writes', async () => {
      const counter = mockNextDocument(connDocs);
      const ops = operationCount(connDocs);
      const fresh = await rest(adminToken, { action: 'accounting-outbound-preview-quotation-export', connectionId: connDocs, quotationId: quotation.E.id });
      assert.equal(fresh.preview?.decision?.kind, 'READY');
      assert.equal(fresh.preview?.claim, undefined, 'raw claim must stay private');
      const fingerprint = fresh.preview?.expectedFingerprint;
      assert.match(fingerprint, /^[0-9a-f]{64}$/);
      const outcomes = {
        missingFingerprint: await rest(adminToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: connDocs, quotationId: quotation.E.id }),
        staleFingerprint: await rest(adminToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: connDocs, quotationId: quotation.E.id, expectedFingerprint: 'a'.repeat(64) }),
        draft: await rest(adminToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: connDocs, quotationId: quotation.C.id, expectedFingerprint: fingerprint }),
        unauthorizedRole: await rest(limitedToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: connDocs, quotationId: quotation.E.id, expectedFingerprint: fingerprint }),
        invalidDestination: await rest(adminToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: randomUUID(), quotationId: quotation.E.id, expectedFingerprint: fingerprint }),
        alreadySent: await rest(adminToken, { action: 'accounting-outbound-execute-quotation-export', connectionId: connDocs, quotationId: quotation.A.id, expectedFingerprint: fingerprint }),
      };
      const codes = Object.fromEntries(Object.entries(outcomes).map(([key, value]) => [key, value.success === false ? value.code : 'UNEXPECTED_SUCCESS']));
      assert.equal(codes.missingFingerprint, 'QUOTATION_EXPORT_PREVIEW_STALE');
      assert.equal(codes.staleFingerprint, 'QUOTATION_EXPORT_PREVIEW_STALE');
      assert.equal(codes.draft, 'QUOTATION_NOT_APPROVED');
      assert.equal(codes.unauthorizedRole, 'FORBIDDEN');
      assert.ok(!['UNEXPECTED_SUCCESS'].includes(codes.invalidDestination), 'invalid destination must refuse');
      assert.equal(codes.alreadySent, 'ALREADY_SUCCEEDED');
      assert.ok(Object.values(outcomes).every((value) => /[\u0600-\u06FF]/.test(String(value.message ?? ''))), 'refusals carry Persian messages');
      assert.equal(mockNextDocument(connDocs), counter, 'no refusal may reach the vendor');
      assert.equal(operationCount(connDocs), ops, 'no refusal may claim an operation');
      assert.equal(operationsFor(connDocs, quotation.E.id), '');
      return codes;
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
      sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingItemLink')} WHERE "connectionId" = ${id};
        DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingConnection')} WHERE id = ${id};
        DELETE FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + connectionId)};`);
    }
    // Numbers carried only by deleted fixtures are returned; a concurrent issue keeps its number.
    if (fixtures.issued > 0) {
      sql(`UPDATE ${table('_quotationSequence')} SET "lastIssued" = ${sequenceBefore} WHERE "scopeKey" = ${lit(SEQUENCE_SCOPE)} AND "lastIssued" = ${sequenceBefore + fixtures.issued}`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['T14-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { afterDigests, fixtureQuotations: Object.fromEntries(Object.entries(quotation).map(([key, value]) => [key, value.number || 'DRAFT'])) } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS T14-owner-preservation' : 'FAIL T14-owner-preservation');
  }

  fs.writeFileSync(path.join(OUT_DIR, 't14-acceptance-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T14_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T14_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T14_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

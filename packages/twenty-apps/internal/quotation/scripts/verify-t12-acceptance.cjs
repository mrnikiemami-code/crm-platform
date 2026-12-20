// T12 bounded acceptance: real Nest HTTP + PostgreSQL readback + Mock adapter + one short
// Edge walkthrough on http://localhost:3001. Fixture Mock connections only; the owner's
// default connection and pre-existing rows are digested before and after.
//   1. Customer transfer (T10 grid contract): single and multiple apply, limited-role refusal
//   2. Customer group -> suggested price list, never auto-applied to an existing draft
//   3. Payment terms and due date independent of quotation expiry
//   4. Read-only finance report: Mock disclosure, bounded inputs, audit before disclosure,
//      unavailable indicators, identity refusal, limited-role refusal, no ordinary-profile leak
//   5. Workspace isolation (second workspace token against first-workspace ids)
//   6. Short browser walkthrough
//   7. Owner-data preservation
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
const WS2_ID = '5366ae07-80b9-442e-83e4-1010d9f7ebd9';
const WS2_FOREIGN_MEMBER_ID = 'afa5d017-bdb9-4c70-8e62-af683c83625b';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T12_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const LIMITED_AUTH = process.env.T12_LIMITED_AUTH || path.join(os.tmpdir(), 't12-limited-auth.json');
const PRICE_LIST_ID = 'a7e07107-0007-4000-8000-000000000071';
const PERSON_FINANCE = 'b66fe846-ef42-4d29-8353-0f7e4f6f3aa0';
const PERSON_NO_CREDIT = '2da25004-f99c-4202-a6c3-6d94c170bebb';
const PERSON_UNLINKED = 'f6cdd99e-6860-44d6-ba35-be89f3db9142';
const CATALOG_ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', basePriceExact: '450000.000000',
};

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t12');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `T12V${STAMP.slice(-6)}`;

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
  try { return { status: response.status, data: text ? JSON.parse(text) : {} }; } catch { return { status: response.status, data: { raw: text.slice(0, 400) } }; }
};

const mintWs2AdminToken = () => {
  const [kid, encKey] = sql(`SELECT id || '|' || "privateKey" FROM core."signingKey" WHERE "isCurrent" = true AND "revokedAt" IS NULL LIMIT 1;`).split('|');
  const script = `
const fs = require('fs');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const { parseSecretEncryptionEnvelopeOrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/parse-secret-encryption-envelope-or-throw.util');
const { decryptAesGcmV2OrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/decrypt-aes-gcm-v2-or-throw.util');
const { pickEncryptionKeyByKeyIdOrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/pick-encryption-key-by-key-id-or-throw.util');
const env = { ...process.env };
for (const p of ['/app/.env', '/app/packages/twenty-server/.env']) if (fs.existsSync(p)) Object.assign(env, dotenv.parse(fs.readFileSync(p, 'utf8')));
const parsed = parseSecretEncryptionEnvelopeOrThrow({ value: ${JSON.stringify(encKey)} });
const rawKey = pickEncryptionKeyByKeyIdOrThrow({ keyId: parsed.keyId, keys: { primary: env.ENCRYPTION_KEY || env.APP_SECRET, fallback: env.FALLBACK_ENCRYPTION_KEY || null } });
const pem = decryptAesGcmV2OrThrow({ payloadBase64: parsed.payload, rawKey });
process.stdout.write(jwt.sign({ sub: '9a11278c-724c-4c4d-9090-fbb95433d912', userId: '9a11278c-724c-4c4d-9090-fbb95433d912',
  workspaceId: '${WS2_ID}', workspaceMemberId: '${WS2_FOREIGN_MEMBER_ID}', userWorkspaceId: '73c3b384-1d43-402c-993c-40eb70fab016',
  type: 'ACCESS', authProvider: 'password' }, pem, { algorithm: 'ES256', keyid: ${JSON.stringify(kid)}, expiresIn: '1h' }));
`;
  return execFileSync('docker', ['exec', '-i', 'twenty-server-1', 'node', '-'], { input: script, encoding: 'utf8' }).trim();
};

const digest = (name, where = '') => sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM ${table(name)} t ${where}`);
const ownerDigests = (runStartedAt) => {
  const before = `WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`;
  return {
    quotations: digest('_quotation', before),
    connections: digest('_accountingConnection', before),
    ownerDefaultConn: sql(`SELECT md5(to_jsonb(t)::text) FROM ${table('_accountingConnection')} t WHERE t.id = ${lit(OWNER_DEFAULT_CONN)}`),
    partyLinks: digest('_accountingPartyLink', before),
    financeAudit: digest('_accountingFinanceAccess', before),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t ${before}`),
    priceLists: digest('_priceList'),
  };
};

const results = {};
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 500));
  }
};

const draftPayload = ({ name, personId, quotationId = null, expectedVersion = null, paymentTerms = null, expiresAt = null, paymentDueDate = null }) => {
  const unitPrice = CATALOG_ITEM.basePriceExact;
  return {
    action: 'save-draft', quotationId, expectedVersion,
    header: {
      name, customerType: 'PERSON', personId, companyId: null, currencyCode: 'IRR', taxPolicy: 'IR_VAT_9',
      taxRateBasisPoints: '600', dutyRateBasisPoints: '300', paymentTerms, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', grossExact: unitPrice, lineDiscountExact: '0.000000',
      documentDiscountExact: '0.000000', netExact: unitPrice, taxExact: '40500.000000', dutyExact: '13500.000000',
      roundingExact: '0.000000', totalExact: '490500.000000', expiresAt, paymentDueDate, deliveryTerms: null,
      documentNotes: null, sellerWorkspaceMemberId: null, visitorName: null,
    },
    lines: [{
      name: CATALOG_ITEM.name, kind: CATALOG_ITEM.kind, description: null, unit: CATALOG_ITEM.unit, unitRecordId: CATALOG_ITEM.unitRecordId,
      quantityExact: '1.000000', unitPriceExact: unitPrice, grossExact: unitPrice, discountExact: '0.000000', discountKind: 'NONE',
      discountInputExact: '0.000000', documentDiscountExact: '0.000000', taxExact: '40500.000000', totalExact: '490500.000000',
      itemId: CATALOG_ITEM.id, sortOrder: 0, taxPolicy: 'IR_VAT_9', taxRateBasisPoints: '600', dutyRateBasisPoints: '300',
      priceSourceKind: 'BASE', selectedPriceListId: null, selectedPriceId: null, selectedPriceValidFrom: null,
    }],
  };
};

const quotationRow = (id) => sql(`SELECT version || '|' || coalesce("paymentTerms",'') || '|' || coalesce("expiresAt"::text,'') || '|' || coalesce("paymentDueDate"::text,'') || '|' || coalesce("selectedPriceListId"::text,'') FROM ${table('_quotation')} WHERE id = ${lit(id)}`);

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const ws2Token = mintWs2AdminToken();
  const beforeDigests = ownerDigests(runStartedAt);
  const fixtures = { connectionIds: [], quotationIds: [], partyLinkIds: [] };
  let browser = null;
  let connTransfer = null;
  let connFinance = null;
  let draftId = null;

  const createMockConnection = async (label) => {
    const name = `${TAG} ${label}`;
    const save = await rest(adminToken, {
      action: 'accounting-connection-save', name, adapterId: 'mock',
      settings: { baseUrl: 'http://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: false,
        specialCodes: { discount: false, duty: false, tax: false },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' } },
    });
    assert.equal(save.data.success, true, JSON.stringify(save.data));
    const id = (save.data.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(id), 'mock connection id missing');
    fixtures.connectionIds.push(id);
    return id;
  };
  const insertLink = (connectionId, personId, externalPartyId, sourceProfile) => {
    const id = sql(`INSERT INTO ${table('_accountingPartyLink')}
      (id, name, "connectionId", "internalPartyId", "partyType", "externalPartyId", "remoteVersion", "syncStatus", "sourceProfile", "createdByName", "updatedByName", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${lit(TAG + ' link')}, ${lit(connectionId)}::uuid, ${lit(personId)}, 'PERSON', ${lit(externalPartyId)}, ${lit('mock-party-' + externalPartyId)}, 'LINKED',
      ${sourceProfile === null ? 'NULL' : lit(JSON.stringify(sourceProfile))}, 'T12 Harness', 'T12 Harness', now(), now()) RETURNING id;`);
    fixtures.partyLinkIds.push(id);
    return id;
  };

  try {
    await runCheck('T12-01-customer-transfer-single-and-multiple', async () => {
      connTransfer = await createMockConnection('Mock-Transfer');
      const page = await rest(adminToken, { action: 'accounting-import-preview-parties-page', connectionId: connTransfer, cursor: null, pageSize: 25, search: '', refresh: true });
      assert.equal(page.data.success, true, JSON.stringify(page.data).slice(0, 500));
      const rows = page.data.page?.rows || [];
      const eligible = rows.filter((row) => ['LINK_SUGGESTED', 'NEEDS_CRM_RECORD', 'REMOTE_CHANGED'].includes(row.decision) && row.autoEligible === true);
      const decisions = rows.reduce((counts, row) => ({ ...counts, [`${row.decision}:${row.autoEligible}`]: (counts[`${row.decision}:${row.autoEligible}`] ?? 0) + 1 }), {});
      assert.ok(eligible.length >= 3, 'need three eligible Mock customers: ' + JSON.stringify(decisions));
      const limited = await rest(limitedToken, { action: 'accounting-import-apply-parties', connectionId: connTransfer, allowRemoteVersionUpdate: true,
        selections: [{ externalPartyId: eligible[0].externalPartyId, createNew: true }] });
      assert.equal(limited.data.success, false, 'limited role must not transfer customers');
      const single = await rest(adminToken, { action: 'accounting-import-apply-parties', connectionId: connTransfer, allowRemoteVersionUpdate: true,
        selections: [{ externalPartyId: eligible[0].externalPartyId, createNew: true }] });
      assert.equal(single.data.success, true, JSON.stringify(single.data).slice(0, 500));
      const multiple = await rest(adminToken, { action: 'accounting-import-apply-parties', connectionId: connTransfer, allowRemoteVersionUpdate: true,
        selections: eligible.slice(1, 3).map((row) => ({ externalPartyId: row.externalPartyId, createNew: true })) });
      assert.equal(multiple.data.success, true, JSON.stringify(multiple.data).slice(0, 500));
      const links = sql(`SELECT count(*) FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connTransfer)} AND "syncStatus" = 'LINKED' AND "deletedAt" IS NULL`);
      assert.equal(links, '3');
      const repeat = await rest(adminToken, { action: 'accounting-import-apply-parties', connectionId: connTransfer, allowRemoteVersionUpdate: true,
        selections: [{ externalPartyId: eligible[0].externalPartyId, createNew: true }] });
      const linksAfterRepeat = sql(`SELECT count(*) FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connTransfer)} AND "deletedAt" IS NULL`);
      assert.equal(linksAfterRepeat, '3', 'a repeated transfer must not duplicate the customer');
      return { decisions, limitedRefusal: limited.data.code, singleCounts: single.data.outcome?.counts, multipleCounts: multiple.data.outcome?.counts,
        repeatCounts: repeat.data.outcome?.counts ?? repeat.data.code, linkedRows: Number(links) };
    });

    await runCheck('T12-02-customer-group-price-list-suggestion', async () => {
      connFinance = await createMockConnection('Mock-Finance');
      insertLink(connFinance, PERSON_FINANCE, '105', { sourceObservation: { version: '1', priceListId: '7' } });
      insertLink(connFinance, PERSON_NO_CREDIT, '106', null);
      const created = await rest(adminToken, draftPayload({ name: `${TAG} existing-draft`, personId: PERSON_FINANCE, paymentTerms: 'نقد' }));
      assert.equal(created.data.success, true, JSON.stringify(created.data).slice(0, 500));
      draftId = created.data.quotationId;
      fixtures.quotationIds.push(draftId);
      const draftBefore = quotationRow(draftId);

      const unmapped = await rest(adminToken, { action: 'accounting-connection-customer-price-list', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE });
      assert.equal(unmapped.data.success, true, JSON.stringify(unmapped.data));
      assert.equal(unmapped.data.groupId, '7');
      assert.equal(unmapped.data.priceListId, null);
      const limitedMap = await rest(limitedToken, { action: 'accounting-connection-map-customer-price-group', connectionId: connFinance, partyType: 'PERSON',
        internalPartyId: PERSON_FINANCE, expectedGroupId: '7', priceListId: PRICE_LIST_ID });
      assert.equal(limitedMap.data.success, false);
      const staleGroup = await rest(adminToken, { action: 'accounting-connection-map-customer-price-group', connectionId: connFinance, partyType: 'PERSON',
        internalPartyId: PERSON_FINANCE, expectedGroupId: '8', priceListId: PRICE_LIST_ID });
      assert.equal(staleGroup.data.success, false);
      const mapped = await rest(adminToken, { action: 'accounting-connection-map-customer-price-group', connectionId: connFinance, partyType: 'PERSON',
        internalPartyId: PERSON_FINANCE, expectedGroupId: '7', priceListId: PRICE_LIST_ID });
      assert.equal(mapped.data.success, true, JSON.stringify(mapped.data));
      const suggestion = await rest(adminToken, { action: 'accounting-connection-customer-price-list', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE });
      assert.equal(suggestion.data.priceListId, PRICE_LIST_ID);
      assert.equal(quotationRow(draftId), draftBefore, 'suggestion must not change an existing draft');
      return { groupId: suggestion.data.groupId, suggestedList: suggestion.data.priceListName, limitedMapRefusal: limitedMap.data.code,
        staleGroupRefusal: staleGroup.data.code, existingDraftUnchanged: draftBefore };
    });

    await runCheck('T12-03-payment-terms-and-due-date-independent-of-expiry', async () => {
      assert.ok(isUuid(draftId), 'draft fixture missing');
      const save = async (header) => {
        const version = Number(quotationRow(draftId).split('|')[0]);
        const response = await rest(adminToken, draftPayload({ name: `${TAG} existing-draft`, personId: PERSON_FINANCE, quotationId: draftId, expectedVersion: version, ...header }));
        assert.equal(response.data.success, true, JSON.stringify(response.data).slice(0, 500));
        return quotationRow(draftId).split('|').slice(1);
      };
      const dueAfterExpiry = await save({ paymentTerms: 'نقد ۴۵ روزه', expiresAt: '2027-01-10', paymentDueDate: '2027-02-15' });
      assert.deepEqual(dueAfterExpiry.slice(0, 3), ['نقد ۴۵ روزه', '2027-01-10', '2027-02-15']);
      const expiryMoved = await save({ paymentTerms: 'نقد ۴۵ روزه', expiresAt: '2027-01-20', paymentDueDate: '2027-02-15' });
      assert.deepEqual(expiryMoved.slice(0, 3), ['نقد ۴۵ روزه', '2027-01-20', '2027-02-15']);
      const dueCleared = await save({ paymentTerms: 'اعتباری', expiresAt: '2027-01-20', paymentDueDate: null });
      assert.deepEqual(dueCleared.slice(0, 3), ['اعتباری', '2027-01-20', '']);
      assert.equal(dueCleared[3], '', 'saving commercial terms must not apply the suggested price list');
      return { dueAfterExpiry, expiryMoved, dueCleared };
    });

    await runCheck('T12-04-finance-report-authorization-audit-and-bounds', async () => {
      const auditRows = () => sql(`SELECT count(*) FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${lit(connFinance)}`);
      const limited = await rest(limitedToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'SUMMARY' });
      assert.equal(limited.data.success, false);
      assert.equal(limited.data.code, 'FORBIDDEN');
      assert.equal(auditRows(), '0', 'a refused actor must not reach the audited read');

      const summary = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON',
        internalPartyId: PERSON_FINANCE, report: 'SUMMARY', externalPartyId: '999' });
      assert.equal(summary.data.success, true, JSON.stringify(summary.data).slice(0, 500));
      const observation = summary.data.observation;
      assert.equal(observation.adapterId, 'mock');
      assert.equal(observation.source, 'MOCK_FIXTURE');
      assert.equal(observation.customerExternalId, '105', 'caller-supplied external id must be ignored');
      assert.equal(observation.certified, false);
      assert.equal(observation.moneyUnit, 'RIAL');
      assert.ok(!Number.isNaN(Date.parse(observation.observedAt)));
      assert.equal(observation.remain.reportedText, '13125000');

      const audit = sql(`SELECT string_agg(phase || ':' || "outcomeCode" || ':' || coalesce("evidenceJson",'null'), ',' ORDER BY "createdAt", phase DESC) FROM ${table('_accountingFinanceAccess')} WHERE "connectionId" = ${lit(connFinance)} AND "subjectId" = ${lit(PERSON_FINANCE)}`);
      assert.equal(audit, 'REQUESTED:AUTHORIZED:null,COMPLETED:OBSERVATION_RETURNED:null');

      const noCredit = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_NO_CREDIT, report: 'SUMMARY' });
      assert.equal(noCredit.data.success, true, JSON.stringify(noCredit.data).slice(0, 500));
      assert.equal(noCredit.data.observation.bookCredit, null);
      assert.equal(noCredit.data.observation.settlementDays, null);

      const cardex = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'CARDEX', from: '2026-11-01', to: '2026-11-28' });
      assert.equal(cardex.data.success, true, JSON.stringify(cardex.data).slice(0, 500));
      assert.equal(cardex.data.observation.rows.length, 3);
      const proformas = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'PROFORMAS', count: 2 });
      assert.equal(proformas.data.success, true);
      assert.equal(proformas.data.observation.rows.length, 2);

      const auditBeforeBounds = auditRows();
      const wideRange = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'CARDEX', from: '2026-01-01', to: '2026-06-01' });
      const tooMany = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'PROFORMAS', count: 101 });
      const unlinked = await rest(adminToken, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_UNLINKED, report: 'SUMMARY' });
      assert.equal(wideRange.data.success, false);
      assert.equal(tooMany.data.success, false);
      assert.equal(unlinked.data.code, 'ACCOUNTING_PARTY_IDENTITY_CONFLICT');
      assert.equal(auditRows(), auditBeforeBounds, 'refused requests must not disclose or audit a vendor read');

      // The record-page card is the ordinary customer profile surface; even a
      // finance-capable user's card must carry link metadata only.
      const ordinary = await rest(adminToken, { action: 'accounting-import-party-record-status', partyType: 'PERSON', internalPartyId: PERSON_FINANCE });
      assert.equal(ordinary.data.success, true, JSON.stringify(ordinary.data).slice(0, 300));
      assert.ok((ordinary.data.links || []).some((row) => row.connectionId === connFinance), 'record card should show the finance-capable link');
      const limitedOrdinary = await rest(limitedToken, { action: 'accounting-import-party-record-status', partyType: 'PERSON', internalPartyId: PERSON_FINANCE });
      assert.equal(limitedOrdinary.data.success, false);
      const ordinaryText = JSON.stringify(ordinary.data) + JSON.stringify(limitedOrdinary.data);
      for (const leaked of ['remain', 'bookCredit', 'chequeCredit', 'settlementDays', '13125000']) {
        assert.ok(!ordinaryText.includes(leaked), 'ordinary profile leaked ' + leaked);
      }
      const auditAmounts = sql(`SELECT count(*) FROM ${table('_accountingFinanceAccess')} t WHERE "connectionId" = ${lit(connFinance)} AND to_jsonb(t)::text LIKE '%13125000%'`);
      assert.equal(auditAmounts, '0', 'audit must not store financial contents');
      return { limitedRefusal: limited.data.code, audit, summary: { moneyUnit: observation.moneyUnit, observedAt: observation.observedAt, source: observation.source },
        unavailableIndicators: { bookCredit: null, settlementDays: null }, cardexRows: 3, proformaRows: 2,
        boundsRefusals: [wideRange.data.code, tooMany.data.code], unlinkedRefusal: unlinked.data.code, ordinaryProfileKeys: Object.keys(ordinary.data).sort(), limitedOrdinaryRefusal: limitedOrdinary.data.code };
    });

    await runCheck('T12-05-workspace-isolation', async () => {
      const finance = await rest(ws2Token, { action: 'accounting-outbound-customer-finance', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE, report: 'SUMMARY' });
      const priceList = await rest(ws2Token, { action: 'accounting-connection-customer-price-list', connectionId: connFinance, partyType: 'PERSON', internalPartyId: PERSON_FINANCE });
      const transfer = await rest(ws2Token, { action: 'accounting-import-apply-parties', connectionId: connTransfer, allowRemoteVersionUpdate: true, selections: [{ externalPartyId: '110', createNew: true }] });
      assert.equal(finance.data.success, false);
      assert.equal(priceList.data.success, false);
      assert.equal(transfer.data.success, false);
      assert.equal(sql(`SELECT count(*) FROM ${table('_accountingFinanceAccess')} WHERE "actorWorkspaceId" = '73c3b384-1d43-402c-993c-40eb70fab016'`), '0');
      return { finance: finance.data.code, priceList: priceList.data.code, transfer: transfer.data.code };
    });

    await runCheck('T12-06-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH) && fs.existsSync(LIMITED_AUTH), 'browser sessions missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const admin = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const page = await admin.newPage();
      page.setDefaultTimeout(60000);
      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const customersTab = page.locator('.acct-rail button').filter({ hasText: 'مشتریان' }).first();
      await customersTab.waitFor({ state: 'visible' });
      await customersTab.click();
      const grid = page.getByLabel('مشتریان نرم‌افزار حسابداری').first();
      await grid.waitFor({ state: 'visible' });
      assert.ok(await grid.getByText('عملیات', { exact: true }).first().isVisible(), 'stable operations column missing');
      assert.ok(await page.getByRole('button', { name: 'ارسال به حسابداری' }).first().isVisible());
      await page.screenshot({ path: path.join(OUT_DIR, `t12-ui-customer-grid-${STAMP}.png`) });

      await page.getByRole('button', { name: 'گزارش مالی مشتری' }).first().click();
      const personCandidates = page.waitForResponse((response) => response.url().includes('/rest/quotation/actions') &&
        (response.request().postData() || '').includes('"partyType":"PERSON"'), { timeout: 60000 });
      await page.getByText('شخص', { exact: true }).first().click();
      await personCandidates;
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: 'انتخاب' }).first().click();
      await page.getByRole('button', { name: 'دریافت گزارش' }).click();
      const outcome = page.getByText(/مانده گزارش‌شده|به‌صورت یکتا به این اتصال حسابداری وصل نیست|مجوز مشاهده|آماده نیست|در دسترس نیست|قابل تطبیق/).first();
      await outcome.waitFor({ state: 'visible', timeout: 90000 });
      const financeOutcome = (await outcome.innerText()).slice(0, 160);
      assert.ok(!financeOutcome.includes('مجوز مشاهده'), 'finance-role admin must not be refused: ' + financeOutcome);
      await page.screenshot({ path: path.join(OUT_DIR, `t12-ui-finance-panel-${STAMP}.png`) });

      await page.goto(`${BASE}/object/quotation/${draftId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const controls = page.locator('.qd-controls').first();
      await controls.waitFor({ state: 'visible' });
      const controlsText = await controls.innerText();
      for (const label of ['شرایط پرداخت', 'سررسید پرداخت', 'فهرست قیمت']) {
        assert.ok(controlsText.includes(label), 'commercial control missing: ' + label);
      }
      const termsInput = controls.locator('input').first();
      let paymentTerms = '';
      for (let attempt = 0; attempt < 30 && paymentTerms !== 'اعتباری'; attempt += 1) {
        paymentTerms = await termsInput.inputValue();
        if (paymentTerms !== 'اعتباری') await page.waitForTimeout(1000);
      }
      assert.equal(paymentTerms, 'اعتباری', 'saved payment terms did not load into the draft form');
      await page.screenshot({ path: path.join(OUT_DIR, `t12-ui-draft-commercial-${STAMP}.png`) });
      await admin.close();

      const limited = await browser.newContext({ storageState: LIMITED_AUTH, locale: 'fa-IR', viewport: { width: 1280, height: 800 } });
      const limitedPage = await limited.newPage();
      limitedPage.setDefaultTimeout(60000);
      await limitedPage.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const limitedTab = limitedPage.locator('.acct-rail button').filter({ hasText: 'مشتریان' }).first();
      let limitedFinance = 'SECTION_NOT_OFFERED';
      if (await limitedTab.isVisible({ timeout: 30000 }).catch(() => false)) {
        await limitedTab.click();
        const button = limitedPage.getByRole('button', { name: 'گزارش مالی مشتری' }).first();
        if (await button.isVisible({ timeout: 30000 }).catch(() => false)) {
          limitedFinance = (await button.isDisabled()) ? 'DISABLED' : 'ENABLED';
        }
      }
      assert.notEqual(limitedFinance, 'ENABLED', 'limited role must not open the finance report');
      await limitedPage.screenshot({ path: path.join(OUT_DIR, `t12-ui-limited-${STAMP}.png`) });
      await limited.close();
      return { financeOutcome, paymentTerms, limitedFinance };
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    const connections = fixtures.connectionIds.filter(isUuid).map(lit).join(',');
    if (connections) {
      const createdPersons = sql(`SELECT string_agg(DISTINCT quote_literal(l."internalPartyId"), ',') FROM ${table('_accountingPartyLink')} l
        JOIN "${SCHEMA}".person p ON p.id::text = l."internalPartyId" WHERE l."connectionId" IN (${connections}) AND p."createdAt" >= ${lit(runStartedAt)}::timestamptz`);
      sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" IN (${connections});`);
      sql(`DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" IN (${connections});`);
      if (createdPersons) {
        try { sql(`DELETE FROM "${SCHEMA}".person WHERE id::text IN (${createdPersons});`); }
        catch { sql(`UPDATE "${SCHEMA}".person SET "deletedAt" = now() WHERE id::text IN (${createdPersons});`); }
      }
    }
    const quotations = fixtures.quotationIds.filter(isUuid).map(lit).join(',');
    if (quotations) {
      sql(`DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" IN (${quotations});`);
      sql(`DELETE FROM ${table('_quotationLine')} WHERE "quotationId" IN (${quotations});`);
      sql(`DELETE FROM ${table('_quotation')} WHERE id IN (${quotations});`);
    }
    if (connections) sql(`DELETE FROM ${table('_accountingConnection')} WHERE id IN (${connections});`);

    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['T12-07-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { beforeDigests, afterDigests, keptAppendOnlyAuditRows: sql(`SELECT count(*) FROM ${table('_accountingFinanceAccess')} WHERE "createdAt" >= ${lit(runStartedAt)}::timestamptz`) } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS T12-07-owner-preservation' : 'FAIL T12-07-owner-preservation');
  }

  const report = JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2);
  fs.writeFileSync(path.join(OUT_DIR, `t12-acceptance-${STAMP}.json`), report);
  fs.writeFileSync(path.join(OUT_DIR, 't12-acceptance-latest.json'), report);
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T12_ACCEPTANCE_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('T12_ACCEPTANCE_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T12_ACCEPTANCE_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

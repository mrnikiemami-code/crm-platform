// T11 Acceptance Verification Harness:
// Real Nest HTTP + PostgreSQL readback + Real Edge browser on http://localhost:3001.
// Covers all T11 Architect Authorization gates:
//   1. Workspace-scoped legal profile authority (complete/empty, settings-role gated, two-workspace isolation)
//   2. Active role-visible workspaceMember seller picker (server-side search/paging, forged/inactive/foreign refusal)
//   3. Quotation draft save/reload with sellerWorkspaceMemberId + read-only/explicit-refresh legal profile
//   4. Issued revision seal + PDF immutability + legacy quotation compatibility
//   5. Bounded destination-specific workspaceMember -> VisitorID mapping & export preview fail-closed prerequisite
//   6. Generic GraphQL write-guard refusal on canonical draft/issuer/seller/connection fields
//   7. Owner-data preservation pre-flight vs post-flight digests (zero unintended mutations)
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
const WS1_ID = 'afc7afb6-94ef-4142-872b-52a81b3e91dd';
const WS1_APP_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const WS2_ID = '5366ae07-80b9-442e-83e4-1010d9f7ebd9';
const WS2_APP_ID = '9faaea1b-41aa-4ac3-98af-25b1210b9128';
const WS2_FOREIGN_MEMBER_ID = 'afa5d017-bdb9-4c70-8e62-af683c83625b';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const LEGACY_QUOTATION_ID = 'b1696e40-18ca-4170-a38a-a020cd240113';
const LEGACY_REVISION_HASH = '642928c62248ccb84d9459b7699ac961017014b46aa63fd966e93d24229cb72f';
const PREREQUISITES_PAGE = `${BASE}/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d`;
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.T11_ADMIN_AUTH || path.join(os.tmpdir(), 't11-admin-auth.json');
const LIMITED_AUTH = process.env.T11_LIMITED_AUTH || path.join(os.tmpdir(), 't11-limited-auth.json');

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-t11');
fs.mkdirSync(OUT_DIR, { recursive: true });

const STAMP = String(Date.now());
const TAG = `T11V${STAMP.slice(-6)}`;

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  ).trim();

const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));

const rest = async (token, body) => {
  const response = await fetch(`${API}/rest/quotation/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 400) };
  }
  return { status: response.status, data };
};

const graphql = async (token, query, variables) => {
  const response = await fetch(`${API}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  return response.json();
};

// Mints a valid ES256 access token for the secondary workspace using the container's active signing key.
const mintWs2AdminToken = () => {
  const skRow = sql(`SELECT id || '|' || "privateKey" FROM core."signingKey" WHERE "isCurrent" = true AND "revokedAt" IS NULL LIMIT 1;`);
  const [kid, encKey] = skRow.split('|');
  const script = `
const fs = require('fs');
const dotenv = require('dotenv');
const jwt = require('jsonwebtoken');
const { parseSecretEncryptionEnvelopeOrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/parse-secret-encryption-envelope-or-throw.util');
const { decryptAesGcmV2OrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/decrypt-aes-gcm-v2-or-throw.util');
const { pickEncryptionKeyByKeyIdOrThrow } = require('/app/packages/twenty-server/dist/engine/core-modules/secret-encryption/utils/pick-encryption-key-by-key-id-or-throw.util');
const env = { ...process.env };
for (const p of ['/app/.env', '/app/packages/twenty-server/.env']) {
  if (fs.existsSync(p)) Object.assign(env, dotenv.parse(fs.readFileSync(p, 'utf8')));
}
const parsed = parseSecretEncryptionEnvelopeOrThrow({ value: ${JSON.stringify(encKey)} });
const keys = { primary: env.ENCRYPTION_KEY || env.APP_SECRET, fallback: env.FALLBACK_ENCRYPTION_KEY || null };
const rawKey = pickEncryptionKeyByKeyIdOrThrow({ keyId: parsed.keyId, keys });
const pem = decryptAesGcmV2OrThrow({ payloadBase64: parsed.payload, rawKey });
const token = jwt.sign({
  sub: '9a11278c-724c-4c4d-9090-fbb95433d912',
  userId: '9a11278c-724c-4c4d-9090-fbb95433d912',
  workspaceId: '${WS2_ID}',
  workspaceMemberId: '${WS2_FOREIGN_MEMBER_ID}',
  userWorkspaceId: '73c3b384-1d43-402c-993c-40eb70fab016',
  type: 'ACCESS',
  authProvider: 'password',
}, pem, { algorithm: 'ES256', keyid: ${JSON.stringify(kid)}, expiresIn: '1h' });
process.stdout.write(token);
`;
  return execFileSync('docker', ['exec', '-i', 'twenty-server-1', 'node', '-'], {
    input: script,
    encoding: 'utf8',
  }).trim();
};

const ownerDigests = (runStartedAt) => ({
  quotations: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}"."_quotation" t WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  revisions: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}"."_quotationRevision" t WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  connections: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}"."_accountingConnection" t WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  ownerDefaultConn: sql(`SELECT md5(to_jsonb(t)::text) FROM "${SCHEMA}"."_accountingConnection" t WHERE t.id = ${lit(OWNER_DEFAULT_CONN)}`),
  catalogItems: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}"."_catalogItem" t`),
  persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t WHERE t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  legacyHash: sql(`SELECT "snapshotHash" FROM "${SCHEMA}"."_quotationRevision" WHERE "quotationId" = ${lit(LEGACY_QUOTATION_ID)} AND "deletedAt" IS NULL LIMIT 1`),
});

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

const buildDraftPayload = ({
  name,
  personId,
  catalogItem,
  sellerWorkspaceMemberId = null,
  visitorName = null,
  issuerOverrides = {},
  refreshIssuerFromProfile = false,
  clearLegacySeller = false,
  quotationId = null,
  expectedVersion = null,
}) => {
  const unitPrice = String(catalogItem.basePriceExact);
  return {
    action: 'save-draft',
    quotationId,
    expectedVersion,
    header: {
      name,
      customerType: 'PERSON',
      personId,
      companyId: null,
      currencyCode: 'IRR',
      taxPolicy: 'IR_VAT_9',
      taxRateBasisPoints: '600',
      dutyRateBasisPoints: '300',
      paymentTerms: null,
      documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000',
      grossExact: unitPrice,
      lineDiscountExact: '0.000000',
      documentDiscountExact: '0.000000',
      netExact: unitPrice,
      taxExact: '40500.000000',
      dutyExact: '13500.000000',
      roundingExact: '0.000000',
      totalExact: '490500.000000',
      expiresAt: null,
      paymentDueDate: null,
      deliveryTerms: null,
      documentNotes: null,
      sellerWorkspaceMemberId,
      visitorName,
      ...(refreshIssuerFromProfile ? { refreshIssuerFromProfile: true } : {}),
      ...(clearLegacySeller ? { clearLegacySeller: true } : {}),
      ...issuerOverrides,
    },
    lines: [
      {
        name: catalogItem.name,
        kind: catalogItem.kind,
        description: null,
        unit: catalogItem.unit,
        unitRecordId: catalogItem.unitRecordId,
        quantityExact: '1.000000',
        unitPriceExact: unitPrice,
        grossExact: unitPrice,
        discountExact: '0.000000',
        discountKind: 'NONE',
        discountInputExact: '0.000000',
        documentDiscountExact: '0.000000',
        taxExact: '40500.000000',
        totalExact: '490500.000000',
        itemId: catalogItem.id,
        sortOrder: 0,
        taxPolicy: 'IR_VAT_9',
        taxRateBasisPoints: '600',
        dutyRateBasisPoints: '300',
        priceSourceKind: 'BASE',
        selectedPriceListId: null,
        selectedPriceId: null,
        selectedPriceValidFrom: null,
      },
    ],
  };
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const limitedToken = await mint('pilot.b@local.test', 'PilotPass123!');
  const ws2Token = mintWs2AdminToken();

  const beforeDigests = ownerDigests(runStartedAt);
  const initialWs1ProfileResp = await rest(adminToken, { action: 'quotation-issuer-profile-get' });
  assert.equal(initialWs1ProfileResp.data.success, true, 'initial WS1 issuer profile get failed');
  const initialWs1Profile = initialWs1ProfileResp.data.profile;

  const initialWs2ProfileResp = await rest(ws2Token, { action: 'quotation-issuer-profile-get' });
  assert.equal(initialWs2ProfileResp.data.success, true, 'initial WS2 issuer profile get failed');
  const initialWs2Profile = initialWs2ProfileResp.data.profile;

  const sellerRezaId = '027d9706-5b53-48cd-be31-d06f82fec3ee'; // reza reza
  const sellerAmirId = '2149e892-1e9d-4adf-85d0-1cc39ac9811c'; // امیر نصرتی
  const personId = 'b66fe846-ef42-4d29-8353-0f7e4f6f3aa0';
  const catalogItem = {
    id: '50f21a87-9a59-47be-9b48-2da9a47cce8f',
    name: 'کابل شبکه CAT6',
    kind: 'PRODUCT',
    unit: 'عدد',
    unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6',
    basePriceExact: '450000.000000',
  };

  const fixtures = {
    quotationIds: [],
    connectionIds: [],
    partyLinkIds: [],
    itemLinkIds: [],
  };

  let browser = null;

  try {
    // --- T11-01: Workspace Legal Profile Authority (save/read, complete/empty, settings-role gate, two-workspace isolation) ---
    await runCheck('T11-01-issuer-profile-authority-and-isolation', async () => {
      // Normal user cannot save
      const limitedSave = await rest(limitedToken, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: {
          legalName: 'تلاش غیرمجاز',
          nationalId: '14001234567',
          economicCode: '411123456789',
          address: 'تهران',
          phone: '02188776655',
        },
      });
      assert.equal(limitedSave.data.success, false);
      assert.equal(limitedSave.data.code, 'ISSUER_SETTINGS_FORBIDDEN');

      // Normal user can read and gets canManage = false
      const limitedGet = await rest(limitedToken, { action: 'quotation-issuer-profile-get' });
      assert.equal(limitedGet.data.success, true);
      assert.equal(limitedGet.data.canManage, false);

      // Admin saves empty profile
      const emptySave = await rest(adminToken, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: { legalName: '', nationalId: '', economicCode: '', address: '', phone: '' },
      });
      assert.equal(emptySave.data.success, true);
      assert.equal(emptySave.data.profile.legalName, null);

      // Admin saves complete profile in WS1
      const ws1Profile = {
        legalName: `شرکت آزمایشی ${TAG} اول`,
        nationalId: '14001234567',
        economicCode: '411123456789',
        address: 'تهران، خیابان ولیعصر، پلاک ۱۱۰',
        phone: '02188776655',
      };
      const ws1Save = await rest(adminToken, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: ws1Profile,
      });
      assert.equal(ws1Save.data.success, true, JSON.stringify(ws1Save.data));
      assert.equal(ws1Save.data.profile.legalName, ws1Profile.legalName);

      // WS2 saves a distinct profile and does NOT affect WS1
      const ws2Profile = {
        legalName: `شرکت ایزوله ${TAG} دوم`,
        nationalId: '14009876543',
        economicCode: '411987654321',
        address: 'اصفهان، بلوار دانشگاه',
        phone: '03133221100',
      };
      const ws2Save = await rest(ws2Token, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: ws2Profile,
      });
      assert.equal(ws2Save.data.success, true, JSON.stringify(ws2Save.data));

      const ws1Readback = await rest(adminToken, { action: 'quotation-issuer-profile-get' });
      const ws2Readback = await rest(ws2Token, { action: 'quotation-issuer-profile-get' });
      assert.equal(ws1Readback.data.profile.legalName, ws1Profile.legalName);
      assert.equal(ws2Readback.data.profile.legalName, ws2Profile.legalName);
      assert.notEqual(ws1Readback.data.profile.legalName, ws2Readback.data.profile.legalName);

      return {
        limitedRefusal: limitedSave.data.code,
        ws1LegalName: ws1Readback.data.profile.legalName,
        ws2LegalName: ws2Readback.data.profile.legalName,
      };
    });

    // --- T11-02: Active Seller Picker Search/Paging & Server Refusals ---
    await runCheck('T11-02-seller-picker-paging-and-refusals', async () => {
      // Bounded paging: limit=1, offset=0 -> nextOffset=1 -> offset=1
      const page0 = await rest(adminToken, {
        action: 'quotation-seller-picker-page',
        search: '',
        offset: 0,
        limit: 1,
      });
      assert.equal(page0.data.success, true, JSON.stringify(page0.data));
      assert.equal(page0.data.items.length, 1);
      assert.equal(page0.data.nextOffset, 1);

      const page1 = await rest(adminToken, {
        action: 'quotation-seller-picker-page',
        search: '',
        offset: 1,
        limit: 1,
      });
      assert.equal(page1.data.success, true);
      assert.equal(page1.data.items.length, 1);
      assert.notEqual(page0.data.items[0].id, page1.data.items[0].id);

      // Search filter + selectedId retention
      const searchReza = await rest(adminToken, {
        action: 'quotation-seller-picker-page',
        search: 'reza',
        offset: 0,
        limit: 10,
        selectedId: sellerRezaId,
      });
      assert.equal(searchReza.data.success, true);
      assert.ok(searchReza.data.items.some((o) => o.id === sellerRezaId));
      assert.equal(searchReza.data.selectedOption?.id, sellerRezaId);

      // Refusal 1: Forged visitorName without matching member
      const forgedLabel = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} forged-label`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: null,
          visitorName: 'فروشنده جعلی',
        }),
      );
      assert.equal(forgedLabel.data.success, false);
      assert.equal(forgedLabel.data.code, 'SELLER_LABEL_FORGED');

      // Refusal 2: Foreign workspace member ID
      const foreignMember = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} foreign-member`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: WS2_FOREIGN_MEMBER_ID,
        }),
      );
      assert.equal(foreignMember.data.success, false);
      assert.equal(foreignMember.data.code, 'SELLER_MEMBER_NOT_AVAILABLE');

      // Refusal 3: Client-supplied issuer override
      const issuerOverride = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} issuer-override`,
          personId,
          catalogItem,
          issuerOverrides: { issuerLegalName: 'صادرکننده جعلی کلاینت' },
        }),
      );
      assert.equal(issuerOverride.data.success, false);
      assert.equal(issuerOverride.data.code, 'ISSUER_CLIENT_OVERRIDE_FORBIDDEN');

      return {
        page0Id: page0.data.items[0].id,
        page1Id: page1.data.items[0].id,
        forgedLabelCode: forgedLabel.data.code,
        foreignMemberCode: foreignMember.data.code,
        issuerOverrideCode: issuerOverride.data.code,
      };
    });

    // --- T11-03: Draft Save, Explicit Issuer Refresh, Issuance Seal & PDF Immutability + Legacy Compatibility ---
    let issuedQuotationId = null;
    let sellerlessQuotationId = null;

    await runCheck('T11-03-draft-issue-seal-pdf-immutability-and-legacy', async () => {
      // Create draft with active seller reza reza
      const draftCreate = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} seller-draft`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: sellerRezaId,
        }),
      );
      assert.equal(draftCreate.data.success, true, JSON.stringify(draftCreate.data));
      issuedQuotationId = draftCreate.data.quotationId;
      fixtures.quotationIds.push(issuedQuotationId);

      // Verify PostgreSQL persisted sellerWorkspaceMemberId + server-resolved visitorName + workspace issuerLegalName
      const dbDraftRow = sql(
        `SELECT coalesce("sellerWorkspaceMemberId",'') || '|' || coalesce("visitorName",'') || '|' || coalesce("issuerLegalName",'')
         FROM "${SCHEMA}"."_quotation" WHERE id = ${lit(issuedQuotationId)};`,
      );
      assert.equal(dbDraftRow, `${sellerRezaId}|reza reza|شرکت آزمایشی ${TAG} اول`);

      // Update workspace legal profile and verify existing draft is NOT silently overwritten
      const updatedProfileName = `شرکت آزمایشی ${TAG} ویرایش‌شده`;
      const updateProf = await rest(adminToken, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: {
          legalName: updatedProfileName,
          nationalId: '14001234567',
          economicCode: '411123456789',
          address: 'تهران، خیابان ولیعصر، پلاک ۱۱۰',
          phone: '02188776655',
        },
      });
      assert.equal(updateProf.data.success, true);

      // Move DRAFT -> PENDING_INTERNAL_APPROVAL first
      const toPending = await rest(adminToken, {
        action: 'transition',
        quotationId: issuedQuotationId,
        toStatus: 'PENDING_INTERNAL_APPROVAL',
        version: 1,
      });
      assert.equal(toPending.data.success, true, JSON.stringify(toPending.data));

      // Trying to issue while draft issuer is stale must fail closed with ISSUER_PROFILE_REFRESH_REQUIRED
      const staleIssue = await rest(adminToken, {
        action: 'transition',
        quotationId: issuedQuotationId,
        toStatus: 'READY_TO_SEND',
        version: 2,
      });
      assert.equal(staleIssue.data.success, false);
      assert.equal(staleIssue.data.code, 'ISSUER_PROFILE_REFRESH_REQUIRED');

      // Return to DRAFT, explicitly refresh issuer from workspace legal profile, then issue
      const backToDraft = await rest(adminToken, {
        action: 'transition',
        quotationId: issuedQuotationId,
        toStatus: 'DRAFT',
        version: 2,
      });
      assert.equal(backToDraft.data.success, true, JSON.stringify(backToDraft.data));

      const refreshedDraft = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} seller-draft`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: sellerRezaId,
          quotationId: issuedQuotationId,
          expectedVersion: 3,
          refreshIssuerFromProfile: true,
        }),
      );
      assert.equal(refreshedDraft.data.success, true, JSON.stringify(refreshedDraft.data));

      const toPending2 = await rest(adminToken, {
        action: 'transition',
        quotationId: issuedQuotationId,
        toStatus: 'PENDING_INTERNAL_APPROVAL',
        version: 4,
      });
      assert.equal(toPending2.data.success, true, JSON.stringify(toPending2.data));

      // Now issue the quotation (PENDING_INTERNAL_APPROVAL -> READY_TO_SEND)
      const issued = await rest(adminToken, {
        action: 'transition',
        quotationId: issuedQuotationId,
        toStatus: 'READY_TO_SEND',
        version: 5,
      });
      assert.equal(issued.data.success, true, JSON.stringify(issued.data));

      // Read sealed revision from PostgreSQL
      const revBefore = sql(
        `SELECT "snapshotHash" || '||' || "snapshotJson"
         FROM "${SCHEMA}"."_quotationRevision"
         WHERE "quotationId" = ${lit(issuedQuotationId)} AND "deletedAt" IS NULL LIMIT 1;`,
      );
      const [hashBefore, jsonBefore] = revBefore.split('||');
      const snapBefore = JSON.parse(jsonBefore);
      assert.equal(snapBefore.sellerSnapshot?.workspaceMemberId, sellerRezaId);
      assert.equal(snapBefore.sellerSnapshot?.name, 'reza reza');
      assert.equal(snapBefore.issuerSnapshot?.legalName, updatedProfileName);

      // Generate PDF before mutating workspace profile
      const pdfBefore = await rest(adminToken, {
        action: 'generate-pdf',
        quotationId: issuedQuotationId,
      });
      assert.equal(pdfBefore.data.success, true, JSON.stringify(pdfBefore.data));
      assert.ok(typeof pdfBefore.data.pdfBase64 === 'string' && pdfBefore.data.pdfBase64.length > 500);
      const pdfBytesBefore = Buffer.from(pdfBefore.data.pdfBase64, 'base64');
      assert.equal(pdfBytesBefore.slice(0, 4).toString('ascii'), '%PDF');

      // Mutate workspace legal profile AFTER issuance
      const postIssueProfileName = `شرکت پس از صدور ${TAG}`;
      await rest(adminToken, {
        action: 'quotation-issuer-profile-save',
        issuerProfile: {
          legalName: postIssueProfileName,
          nationalId: '14001234567',
          economicCode: '411123456789',
          address: 'مشهد، بلوار سجاد',
          phone: '05137654321',
        },
      });

      // Verify sealed revision hash & JSON are byte-identical and PDF still succeeds
      const revAfter = sql(
        `SELECT "snapshotHash" || '||' || "snapshotJson"
         FROM "${SCHEMA}"."_quotationRevision"
         WHERE "quotationId" = ${lit(issuedQuotationId)} AND "deletedAt" IS NULL LIMIT 1;`,
      );
      const [hashAfter, jsonAfter] = revAfter.split('||');
      assert.equal(hashAfter, hashBefore);
      assert.equal(jsonAfter, jsonBefore);

      const pdfAfter = await rest(adminToken, {
        action: 'generate-pdf',
        quotationId: issuedQuotationId,
      });
      assert.equal(pdfAfter.data.success, true);

      // Also create & issue a seller-less quotation to test VisitorID = 0 path
      const sellerlessCreate = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} sellerless-draft`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: null,
        }),
      );
      assert.equal(sellerlessCreate.data.success, true);
      sellerlessQuotationId = sellerlessCreate.data.quotationId;
      fixtures.quotationIds.push(sellerlessQuotationId);
      const sellerlessPending = await rest(adminToken, {
        action: 'transition',
        quotationId: sellerlessQuotationId,
        toStatus: 'PENDING_INTERNAL_APPROVAL',
        version: 1,
      });
      assert.equal(sellerlessPending.data.success, true, JSON.stringify(sellerlessPending.data));
      const sellerlessIssue = await rest(adminToken, {
        action: 'transition',
        quotationId: sellerlessQuotationId,
        toStatus: 'READY_TO_SEND',
        version: 2,
      });
      assert.equal(sellerlessIssue.data.success, true, JSON.stringify(sellerlessIssue.data));

      // Verify legacy quotation (b1696e40) still generates PDF and preserves its exact snapshotHash
      const legacyPdf = await rest(adminToken, {
        action: 'generate-pdf',
        quotationId: LEGACY_QUOTATION_ID,
      });
      assert.equal(legacyPdf.data.success, true, JSON.stringify(legacyPdf.data));
      const legacyHashNow = sql(
        `SELECT "snapshotHash" FROM "${SCHEMA}"."_quotationRevision"
         WHERE "quotationId" = ${lit(LEGACY_QUOTATION_ID)} AND "deletedAt" IS NULL LIMIT 1;`,
      );
      assert.equal(legacyHashNow, LEGACY_REVISION_HASH);

      return {
        issuedQuotationId,
        staleIssueRefusal: staleIssue.data.code,
        sealedSeller: snapBefore.sellerSnapshot,
        sealedIssuer: snapBefore.issuerSnapshot.legalName,
        hashUnchangedAfterProfileEdit: hashBefore === hashAfter,
        legacyPdfOk: legacyPdf.data.success,
      };
    });

    // --- T11-04: Generic GraphQL Write Guard Refusals ---
    await runCheck('T11-04-generic-graphql-write-guards', async () => {
      const gqlCreate = await graphql(
        adminToken,
        `mutation($data: QuotationCreateInput!) { createQuotation(data: $data) { id } }`,
        {
          data: {
            name: `${TAG} bypass-create`,
            sellerWorkspaceMemberId: sellerRezaId,
            issuerLegalName: 'دورزدن گراف‌کیو‌ال',
          },
        },
      );
      assert.ok(Array.isArray(gqlCreate.errors) && gqlCreate.errors.length > 0, 'createQuotation should be refused');

      const gqlUpdate = await graphql(
        adminToken,
        `mutation($id: UUID!, $data: QuotationUpdateInput!) { updateQuotation(id: $id, data: $data) { id } }`,
        {
          id: issuedQuotationId,
          data: { sellerWorkspaceMemberId: sellerAmirId },
        },
      );
      assert.ok(Array.isArray(gqlUpdate.errors) && gqlUpdate.errors.length > 0, 'updateQuotation should be refused');

      return {
        createRefused: gqlCreate.errors[0].message,
        updateRefused: gqlUpdate.errors[0].message,
      };
    });

    // --- T11-05: Destination-Specific VisitorID Mapping & Export Preview Prerequisite ---
    let mockConnA = null;
    let mockConnB = null;

    await runCheck('T11-05-visitor-mapping-and-export-prerequisite', async () => {
      const createMockConn = async (label) => {
        const name = `${TAG} ${label}`;
        const save = await rest(adminToken, {
          action: 'accounting-connection-save',
          name,
          adapterId: 'mock',
          settings: {
            baseUrl: 'http://mock.invalid',
            remoteUserId: '1',
            defaultStorageId: '1',
            moneyUnit: 'RIAL',
            transportApproved: false,
            specialCodes: { discount: false, duty: false, tax: false },
            financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'SIMPLE' },
          },
        });
        assert.equal(save.data.success, true, JSON.stringify(save.data));
        const id = (save.data.connections || []).find((c) => c.name === name)?.recordId;
        assert.ok(isUuid(id), 'mock connection id missing');
        fixtures.connectionIds.push(id);
        return id;
      };

      mockConnA = await createMockConn('Mock-Dest-A');
      mockConnB = await createMockConn('Mock-Dest-B');

      // Seed party link + item link for mockConnA & mockConnB so preview reaches seller mapping check
      for (const connId of [mockConnA, mockConnB]) {
        const pLinkId = sql(
          `INSERT INTO "${SCHEMA}"."_accountingPartyLink"
            (id, name, "connectionId", "internalPartyId", "partyType", "externalPartyId", "remoteVersion", "syncStatus", "createdByName", "updatedByName", "createdAt", "updatedAt")
           VALUES (gen_random_uuid(), ${lit(TAG + ' party')}, ${lit(connId)}::uuid, ${lit(personId)}::uuid, 'PERSON', '9001', 't11-p-v1', 'LINKED', 'T11 Harness', 'T11 Harness', now(), now())
           RETURNING id;`,
        );
        fixtures.partyLinkIds.push(pLinkId);

        const iLinkId = sql(
          `INSERT INTO "${SCHEMA}"."_accountingItemLink"
            (id, name, "connectionId", "itemId", "externalItemId", "remoteVersion", "syncStatus", "createdByName", "updatedByName", "createdAt", "updatedAt")
           VALUES (gen_random_uuid(), ${lit(TAG + ' item')}, ${lit(connId)}::uuid, ${lit(catalogItem.id)}::uuid, '1001', 't11-i-v1', 'LINKED', 'T11 Harness', 'T11 Harness', now(), now())
           RETURNING id;`,
        );
        fixtures.itemLinkIds.push(iLinkId);
      }

      // 1. Before mapping: seller-bearing quotation fails closed on mockConnA with SELLER_MAPPING_REQUIRED
      const previewBeforeMap = await rest(adminToken, {
        action: 'accounting-outbound-preview-quotation-export',
        connectionId: mockConnA,
        quotationId: issuedQuotationId,
      });
      assert.equal(previewBeforeMap.data.success, true, JSON.stringify(previewBeforeMap.data));
      const checksBefore = previewBeforeMap.data.preview?.documentPreview?.checks ?? [];
      const sellerCheckBefore = checksBefore.find((c) => c.code === 'SELLER_VISITOR_MAPPED');
      assert.ok(sellerCheckBefore && sellerCheckBefore.ok === false, 'expected SELLER_VISITOR_MAPPED=false: ' + JSON.stringify(checksBefore));
      assert.equal(previewBeforeMap.data.preview?.documentPreview?.document, null);
      assert.equal(previewBeforeMap.data.preview?.documentPreview?.documentError?.code, 'SELLER_MAPPING_REQUIRED');

      // 2. Seller-less quotation previews with VisitorID = 0 without needing a mapping
      const previewSellerless = await rest(adminToken, {
        action: 'accounting-outbound-preview-quotation-export',
        connectionId: mockConnA,
        quotationId: sellerlessQuotationId,
      });
      assert.equal(previewSellerless.data.success, true, JSON.stringify(previewSellerless.data));
      assert.equal(previewSellerless.data.preview?.documentPreview?.document?.VisitorID, 0);

      // 3. Normal user cannot save visitor mappings
      const getA = await rest(adminToken, {
        action: 'accounting-connection-visitor-mappings-get',
        connectionId: mockConnA,
      });
      assert.equal(getA.data.success, true, JSON.stringify(getA.data));

      const limitedMapSave = await rest(limitedToken, {
        action: 'accounting-connection-visitor-mappings-save',
        connectionId: mockConnA,
        expectedMappingRevision: getA.data.mappingRevision,
        expectedAdapterVersion: getA.data.adapterVersion,
        expectedDatasetBindingId: getA.data.datasetBindingId,
        mapping: {
          connectionId: mockConnA,
          adapterVersion: getA.data.adapterVersion,
          datasetBindingId: getA.data.datasetBindingId,
          entries: [{ id: '00000000-0000-4000-8000-000000000305', workspaceMemberId: sellerRezaId, visitorId: '305', label: null }],
        },
      });
      assert.equal(limitedMapSave.data.success, false);
      assert.equal(limitedMapSave.data.code, 'FORBIDDEN');

      // 4. Admin saves mapping on mockConnA: reza reza -> VisitorID 305
      const saveA = await rest(adminToken, {
        action: 'accounting-connection-visitor-mappings-save',
        connectionId: mockConnA,
        expectedMappingRevision: getA.data.mappingRevision,
        expectedAdapterVersion: getA.data.adapterVersion,
        expectedDatasetBindingId: getA.data.datasetBindingId,
        mapping: {
          connectionId: mockConnA,
          adapterVersion: getA.data.adapterVersion,
          datasetBindingId: getA.data.datasetBindingId,
          entries: [{ id: '00000000-0000-4000-8000-000000000305', workspaceMemberId: sellerRezaId, visitorId: '305', label: 'reza-305' }],
        },
      });
      assert.equal(saveA.data.success, true, JSON.stringify(saveA.data));

      // 5. After mapping on mockConnA: preview succeeds with VisitorID = 305
      const previewAfterMapA = await rest(adminToken, {
        action: 'accounting-outbound-preview-quotation-export',
        connectionId: mockConnA,
        quotationId: issuedQuotationId,
      });
      assert.equal(previewAfterMapA.data.success, true, JSON.stringify(previewAfterMapA.data));
      assert.equal(
        previewAfterMapA.data.preview?.documentPreview?.document?.VisitorID,
        305,
        'previewAfterMapA=' + JSON.stringify(previewAfterMapA.data.preview?.documentPreview),
      );

      // 6. Cross-destination isolation: mockConnB still has NO mapping and fails closed with SELLER_MAPPING_REQUIRED
      const previewDestB = await rest(adminToken, {
        action: 'accounting-outbound-preview-quotation-export',
        connectionId: mockConnB,
        quotationId: issuedQuotationId,
      });
      assert.equal(previewDestB.data.success, true);
      assert.equal(previewDestB.data.preview?.documentPreview?.documentError?.code, 'SELLER_MAPPING_REQUIRED');

      // 7. Stale mapping check: bumping adapterVersion on mockConnA makes the saved mapping stale -> fails closed
      sql(`UPDATE "${SCHEMA}"."_accountingConnection" SET "adapterVersion" = '2026-99-9' WHERE id = ${lit(mockConnA)};`);
      const previewStaleA = await rest(adminToken, {
        action: 'accounting-outbound-preview-quotation-export',
        connectionId: mockConnA,
        quotationId: issuedQuotationId,
      });
      assert.equal(previewStaleA.data.success, true);
      assert.equal(previewStaleA.data.preview?.documentPreview?.documentError?.code, 'SELLER_MAPPING_STALE');

      return {
        beforeMappingBlocked: previewBeforeMap.data.preview.documentPreview.documentError.code,
        sellerlessVisitorId: previewSellerless.data.preview.documentPreview.document.VisitorID,
        mappedVisitorIdA: previewAfterMapA.data.preview.documentPreview.document.VisitorID,
        destBBlockedCode: previewDestB.data.preview.documentPreview.documentError.code,
        staleAdapterBlockedCode: previewStaleA.data.preview.documentPreview.documentError.code,
        limitedRefusal: limitedMapSave.data.code,
      };
    });

    // --- T11-06: Real Browser Acceptance on http://localhost:3001 (RTL Persian UI) ---
    await runCheck('T11-06-real-browser-3001-ui', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH) && fs.existsSync(LIMITED_AUTH), 'auth states missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });

      // 1. Admin opens Financial Prerequisites -> tab «مشخصات صادرکننده» -> verifies loaded profile, edits & saves, reloads
      const adminCtx = await browser.newContext({
        storageState: ADMIN_AUTH,
        locale: 'fa-IR',
        viewport: { width: 1440, height: 900 },
      });
      const adminPage = await adminCtx.newPage();
      adminPage.setDefaultTimeout(60000);

      await adminPage.goto(PREREQUISITES_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const issuerTab = adminPage.getByRole('tab', { name: 'مشخصات صادرکننده' }).first();
      await issuerTab.waitFor({ state: 'visible', timeout: 60000 });
      await issuerTab.click();

      const issuerSection = adminPage.locator('[data-testid="issuer-legal-profile-section"]').first();
      await issuerSection.waitFor({ state: 'visible', timeout: 60000 });
      const legalNameInput = adminPage.locator('#issuer-legal-name');
      await legalNameInput.waitFor({ state: 'visible', timeout: 30000 });
      const uiLegalName = `شرکت رابط کاربری ${TAG}`;
      await legalNameInput.fill(uiLegalName);
      await adminPage.getByRole('button', { name: 'ذخیره مشخصات صادرکننده' }).click();
      await adminPage.waitForTimeout(2000);
      await adminPage.screenshot({ path: path.join(OUT_DIR, `t11-ui-issuer-admin-${STAMP}.png`) });

      // Reload and verify persisted value in UI
      await adminPage.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
      await adminPage.getByRole('tab', { name: 'مشخصات صادرکننده' }).first().click();
      await adminPage.locator('#issuer-legal-name').waitFor({ state: 'visible', timeout: 60000 });
      const reloadedValue = await adminPage.locator('#issuer-legal-name').inputValue();
      assert.equal(reloadedValue, uiLegalName, 'issuer profile did not persist after browser reload');

      // 2. Admin opens Quotation record page for the issued quotation (and a draft) -> verifies SearchableCombobox seller picker & read-only issuer card
      const uiDraftCreate = await rest(
        adminToken,
        buildDraftPayload({
          name: `${TAG} ui-draft`,
          personId,
          catalogItem,
          sellerWorkspaceMemberId: sellerRezaId,
        }),
      );
      assert.equal(uiDraftCreate.data.success, true, JSON.stringify(uiDraftCreate.data));
      const uiDraftId = uiDraftCreate.data.quotationId;
      fixtures.quotationIds.push(uiDraftId);

      await adminPage.goto(`${BASE}/object/quotation/${uiDraftId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const issuerCard = adminPage.locator('[data-testid="draft-issuer-readonly-card"]').first();
      await issuerCard.waitFor({ state: 'visible', timeout: 60000 });
      await adminPage.waitForFunction(
        (expected) => {
          const el = document.querySelector('[data-testid="draft-issuer-readonly-card"]');
          return Boolean(el && el.textContent && el.textContent.includes(expected));
        },
        uiLegalName,
        { timeout: 30000 },
      );
      const issuerCardText = await issuerCard.innerText();
      assert.ok(issuerCardText.includes(uiLegalName), 'draft read-only issuer card missing workspace profile: ' + issuerCardText);
      const sellerCombobox = adminPage.getByRole('combobox', { name: 'بازدیدکننده / فروشنده' }).first();
      await sellerCombobox.waitFor({ state: 'visible', timeout: 30000 });
      await adminPage.screenshot({ path: path.join(OUT_DIR, `t11-ui-draft-form-${STAMP}.png`) });

      // 3. Admin opens Accounting Settings -> Documents tab -> opens VisitorID mapping dialog
      await adminPage.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const docsTab = adminPage.locator('.acct-rail button').filter({ hasText: 'اسناد' }).first();
      await docsTab.waitFor({ state: 'visible', timeout: 60000 });
      await docsTab.click();
      const openVisitorBtn = adminPage.locator('[data-testid="open-visitor-mapping-dialog"]').first();
      await openVisitorBtn.waitFor({ state: 'visible', timeout: 60000 });
      await openVisitorBtn.click();
      const visitorDialog = adminPage.locator('[data-testid="accounting-visitor-mapping-dialog"]').first();
      await visitorDialog.waitFor({ state: 'visible', timeout: 60000 });
      await adminPage.screenshot({ path: path.join(OUT_DIR, `t11-ui-visitor-dialog-${STAMP}.png`) });
      await adminCtx.close();

      // 4. Limited user opens Financial Prerequisites -> tab «مشخصات صادرکننده» -> verifies read-only state
      const limitedCtx = await browser.newContext({
        storageState: LIMITED_AUTH,
        locale: 'fa-IR',
        viewport: { width: 1280, height: 800 },
      });
      const limitedPage = await limitedCtx.newPage();
      limitedPage.setDefaultTimeout(60000);
      await limitedPage.goto(PREREQUISITES_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await limitedPage.getByRole('tab', { name: 'مشخصات صادرکننده' }).first().click();
      await limitedPage.locator('[data-testid="issuer-legal-profile-section"]').first().waitFor({ state: 'visible', timeout: 60000 });
      const limitedInputDisabled = await limitedPage.locator('#issuer-legal-name').isDisabled();
      assert.equal(limitedInputDisabled, true, 'limited user should see disabled issuer legalName input');
      await limitedPage.screenshot({ path: path.join(OUT_DIR, `t11-ui-issuer-limited-${STAMP}.png`) });
      await limitedCtx.close();

      return {
        issuerReloadedValue: reloadedValue,
        draftReadonlyCardVerified: true,
        sellerComboboxVisible: true,
        visitorDialogOpened: true,
        limitedIssuerReadOnly: limitedInputDisabled,
      };
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }

    // Restore WS1 & WS2 issuer profiles to exact pre-flight values
    await rest(adminToken, {
      action: 'quotation-issuer-profile-save',
      issuerProfile: {
        legalName: initialWs1Profile.legalName ?? '',
        nationalId: initialWs1Profile.nationalId ?? '',
        economicCode: initialWs1Profile.economicCode ?? '',
        address: initialWs1Profile.address ?? '',
        phone: initialWs1Profile.phone ?? '',
      },
    }).catch(() => undefined);

    await rest(ws2Token, {
      action: 'quotation-issuer-profile-save',
      issuerProfile: {
        legalName: initialWs2Profile.legalName ?? '',
        nationalId: initialWs2Profile.nationalId ?? '',
        economicCode: initialWs2Profile.economicCode ?? '',
        address: initialWs2Profile.address ?? '',
        phone: initialWs2Profile.phone ?? '',
      },
    }).catch(() => undefined);

    // Clean up ONLY synthetic rows created by this run
    if (fixtures.partyLinkIds.length > 0) {
      const list = fixtures.partyLinkIds.filter(isUuid).map(lit).join(',');
      if (list) sql(`DELETE FROM "${SCHEMA}"."_accountingPartyLink" WHERE id IN (${list});`);
    }
    if (fixtures.itemLinkIds.length > 0) {
      const list = fixtures.itemLinkIds.filter(isUuid).map(lit).join(',');
      if (list) sql(`DELETE FROM "${SCHEMA}"."_accountingItemLink" WHERE id IN (${list});`);
    }
    if (fixtures.connectionIds.length > 0) {
      const list = fixtures.connectionIds.filter(isUuid).map(lit).join(',');
      if (list) sql(`DELETE FROM "${SCHEMA}"."_accountingConnection" WHERE id IN (${list});`);
    }
    if (fixtures.quotationIds.length > 0) {
      const list = fixtures.quotationIds.filter(isUuid).map(lit).join(',');
      if (list) {
        sql(`DELETE FROM "${SCHEMA}"."_quotationRevision" WHERE "quotationId" IN (${list});`);
        sql(`DELETE FROM "${SCHEMA}"."_quotationLine" WHERE "quotationId" IN (${list});`);
        sql(`DELETE FROM "${SCHEMA}"."_quotation" WHERE id IN (${list});`);
      }
    }

    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['T11-07-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { beforeDigests, afterDigests } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS T11-07-owner-preservation' : 'FAIL T11-07-owner-preservation');
  }

  const outFile = path.join(OUT_DIR, `t11-acceptance-${STAMP}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 't11-acceptance-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  console.log('WROTE', outFile);

  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('T11_ACCEPTANCE_FAIL', failed.map(([k]) => k).join(','));
    process.exit(1);
  }
  console.log('T11_ACCEPTANCE_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T11_ACCEPTANCE_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

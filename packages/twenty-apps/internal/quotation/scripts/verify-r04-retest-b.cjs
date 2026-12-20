// R04 retest follow-up: one Edge walkthrough on http://localhost:3001 against an isolated
// fixture Mock connection. The settings page always targets the workspace default
// connection (owner data), so every quotation action request is rewritten from the owner
// connection id to the fixture id, and responses back, before reaching the real server.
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
const ADMIN_AUTH = process.env.R04_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PERSON_FOR_DRAFT = 'f6cdd99e-6860-44d6-ba35-be89f3db9142';
const PERSON_SENDABLE = '0045b1c8-9197-439a-94d2-c6891d19fc5d';
const PERSON_NO_IDENTITY = '0553587b-04ff-5931-8193-9c2005abd73c';
const REP_UNUSED = { id: '9a0a0a0a-0000-4000-8000-000000009301', name: 'مسئول بدون سند', code: '9301', isActive: true };
const REP_USED = { id: '9a0a0a0a-0000-4000-8000-000000009302', name: 'مسئول دارای سند', code: '9302', isActive: true };
const CATALOG_ITEM = {
  id: '50f21a87-9a59-47be-9b48-2da9a47cce8f', name: 'کابل شبکه CAT6', kind: 'PRODUCT', unit: 'عدد',
  unitRecordId: '0dbc85f2-50ee-438b-864b-8c48895fa8a6', basePriceExact: '450000.000000',
};

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-r04');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `R04B${STAMP.slice(-6)}`;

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
    syncOperations: digest('_accountingSyncOperation', before),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t`),
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%'`),
  };
};

const draftPayload = (name) => {
  const unitPrice = CATALOG_ITEM.basePriceExact;
  return {
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: {
      name, customerType: 'PERSON', personId: PERSON_FOR_DRAFT, companyId: null, currencyCode: 'IRR', taxPolicy: 'IR_VAT_9',
      taxRateBasisPoints: '600', dutyRateBasisPoints: '300', paymentTerms: null, documentDiscountKind: 'NONE',
      documentDiscountInputExact: '0.000000', grossExact: unitPrice, lineDiscountExact: '0.000000',
      documentDiscountExact: '0.000000', netExact: unitPrice, taxExact: '40500.000000', dutyExact: '13500.000000',
      roundingExact: '0.000000', totalExact: '490500.000000', expiresAt: null, paymentDueDate: null, deliveryTerms: null,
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

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `r04b-failure-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 500));
  }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const fixtures = { connectionId: null, quotationId: null };
  let browser = null;

  try {
    const name = `${TAG} Mock`;
    const saved = await rest(adminToken, {
      action: 'accounting-connection-save', name, adapterId: 'mock',
      settings: { baseUrl: 'http://mock.invalid', remoteUserId: '1', defaultStorageId: '1', moneyUnit: 'RIAL', transportApproved: false,
        specialCodes: { discount: false, duty: false, tax: false },
        financial: { baseCurrency: 'IRR', currencyMappings: {}, conversionRate: '', mockProfile: 'PARTY_UAT' } },
    });
    const connR = (saved.connections || []).find((row) => row.name === name)?.recordId;
    assert.ok(isUuid(connR), JSON.stringify(saved).slice(0, 300));
    fixtures.connectionId = connR;
    const directory = await rest(adminToken, { action: 'accounting-connection-sales-representatives-get', connectionId: connR });
    const reps = await rest(adminToken, { action: 'accounting-connection-sales-representatives-save', connectionId: connR,
      expectedRevision: directory.revision, entries: [REP_UNUSED, REP_USED] });
    assert.equal(reps.success, true, JSON.stringify(reps).slice(0, 300));
    const draft = await rest(adminToken, draftPayload(`${TAG} draft`));
    assert.equal(draft.success, true, JSON.stringify(draft).slice(0, 300));
    fixtures.quotationId = draft.quotationId;
    // The quotation picker only resolves the workspace default directory, so the fixture
    // reference is placed directly on the fixture draft.
    sql(`UPDATE ${table('_quotation')} SET "salesRepresentativeId" = ${lit(REP_USED.id)}, "salesRepresentativeCode" = ${lit(REP_USED.code)},
      "salesRepresentativeConnectionId" = ${lit(connR)} WHERE id = ${lit(draft.quotationId)};`);

    await runCheck('R04B-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 } });
      const rewrites = { requests: 0, ownerTargeted: 0 };
      await context.route('**/rest/quotation/actions', async (route) => {
        const request = route.request();
        const body = request.postData() ?? '';
        if (request.method() !== 'POST' || !body.includes(OWNER_DEFAULT_CONN)) return route.continue();
        rewrites.requests += 1;
        const response = await route.fetch({ postData: body.replaceAll(OWNER_DEFAULT_CONN, connR) });
        const text = (await response.text()).replaceAll(connR, OWNER_DEFAULT_CONN);
        return route.fulfill({ response, body: text });
      });
      const page = await context.newPage();
      activePage = page;
      page.setDefaultTimeout(30000);
      const shot = (label) => page.screenshot({ path: path.join(OUT_DIR, `r04b-${label}-${STAMP}.png`) });
      const confirmHost = async () => page.getByRole('button', { name: 'تأیید', exact: true }).last().click();
      const detail = {};

      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();

      // Sales representatives: the fixture directory must be what the page shows before anything is written.
      await rail('مسئولان فروش').waitFor({ state: 'visible' });
      await rail('مسئولان فروش').click();
      const repGrid = page.getByLabel('مسئولان فروش', { exact: true }).first();
      await repGrid.getByText(REP_UNUSED.name).waitFor({ state: 'visible' });
      assert.ok(rewrites.requests > 0, 'fixture routing is not active');
      const repRow = (rep) => repGrid.locator('div').filter({ hasText: rep.name }).filter({ has: page.getByRole('button', { name: 'حذف' }) }).last();
      await repRow(REP_USED).getByRole('button', { name: 'حذف' }).click();
      await confirmHost();
      await page.getByText(/در پیش‌فاکتور استفاده شده است/).first().waitFor({ state: 'visible' });
      await shot('sales-representative-delete-refused');
      await repRow(REP_UNUSED).getByRole('button', { name: 'حذف' }).click();
      await confirmHost();
      await repGrid.getByText(REP_UNUSED.name).waitFor({ state: 'detached' });
      const stored = JSON.parse(sql(`SELECT "financialSettings"::jsonb -> 'salesRepresentatives' -> 'entries' FROM ${table('_accountingConnection')} WHERE id = ${lit(connR)}`));
      assert.deepEqual(stored.map((entry) => entry.id), [REP_USED.id], 'only the referenced representative must remain');
      detail.directoryAfterDelete = stored.map((entry) => `${entry.name}:${entry.code}`);

      // Receive table and pagination.
      await rail('مشتریان').click();
      const incoming = page.getByLabel('مشتریان نرم‌افزار حسابداری').first();
      await incoming.waitFor({ state: 'visible' });
      await incoming.getByText(/آزمون مشتری/).first().waitFor({ state: 'visible' });
      const nextPage = () => page.getByRole('button', { name: /^(صفحه بعدی|بعدی)$/ }).first();
      const incomingFirst = await incoming.innerText();
      await nextPage().click();
      await page.waitForFunction(([label, before]) => {
        const node = document.querySelector(`[aria-label="${label}"]`);
        return node !== null && node.textContent !== '' && node.innerText !== before && /آزمون مشتری/.test(node.innerText);
      }, ['مشتریان نرم‌افزار حسابداری', incomingFirst]);
      detail.incomingPaged = true;
      await shot('customer-receive-page-2');

      // Send table and pagination.
      await page.getByRole('tab', { name: /ارسال به حسابداری/ }).click();
      const outgoing = page.getByLabel('مشتریان CRM').first();
      await outgoing.waitFor({ state: 'visible' });
      await outgoing.getByRole('button', { name: /^ارسال$/ }).first().waitFor({ state: 'visible' });
      const outgoingFirst = await outgoing.innerText();
      await nextPage().click();
      await page.waitForFunction(([label, before]) => {
        const node = document.querySelector(`[aria-label="${label}"]`);
        return node !== null && node.innerText !== before && node.querySelectorAll('button').length > 0;
      }, ['مشتریان CRM', outgoingFirst]);
      detail.outgoingPaged = true;
      await shot('customer-send-page-2');

      // CRM search matches one name part at a time, so query by the last token.
      const search = async (label) => {
        await page.getByPlaceholder('نام شرکت، نام شخص یا ایمیل').first().fill(label.split(' ').at(-1));
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
        await page.waitForFunction((expected) => {
          const node = document.querySelector('[aria-label="مشتریان CRM"]');
          return node !== null && node.querySelectorAll('button').length > 0 && node.innerText.includes(expected);
        }, label);
      };
      const sendButtonFor = (label) => outgoing.locator('div').filter({ hasText: label })
        .filter({ has: page.getByRole('button', { name: /^ارسال$/ }) }).last().getByRole('button', { name: /^ارسال$/ });

      await page.getByRole('button', { name: 'اشخاص', exact: true }).first().click();

      // Single send without identity: inline reason, no review dialog.
      const noIdentityLabel = (await rest(adminToken, { action: 'accounting-import-search-party-candidates', connectionId: connR,
        partyType: 'PERSON', search: '', cursor: null, pageSize: 25 })).candidates.rows.find((row) => row.id === PERSON_NO_IDENTITY).label;
      await search(noIdentityLabel);
      await sendButtonFor(noIdentityLabel).click();
      await page.getByText(new RegExp(noIdentityLabel + ':')).first().waitFor({ state: 'visible' });
      assert.equal(await page.getByRole('dialog', { name: /ارسال به حسابداری —/ }).count(), 0, 'no review dialog for a customer that cannot be sent');
      detail.noIdentityMessage = (await page.getByText(new RegExp(noIdentityLabel + ':')).first().innerText()).slice(0, 200);

      // Single send of an eligible customer: a populated review, then a persisted link.
      const sendableLabel = 'فرید رفیعی';
      await search(sendableLabel);
      await sendButtonFor(sendableLabel).click();
      const review = page.getByRole('dialog', { name: new RegExp('ارسال به حسابداری — ' + sendableLabel) });
      await review.waitFor({ state: 'visible' });
      const reviewText = await review.innerText();
      assert.ok(reviewText.includes(sendableLabel) && reviewText.length > 60, 'review dialog must describe the customer');
      await shot('customer-single-send-review');
      await review.getByRole('button', { name: 'تأیید و ارسال' }).click();
      await page.getByRole('dialog', { name: 'نتیجه ارسال مشتریان' }).waitFor({ state: 'visible' });
      let link = '';
      for (let attempt = 0; attempt < 20 && link === ''; attempt += 1) {
        link = sql(`SELECT "syncStatus" || '|' || "externalPartyId" FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connR)} AND "internalPartyId" = ${lit(PERSON_SENDABLE)} AND "deletedAt" IS NULL`);
        if (link === '') await page.waitForTimeout(500);
      }
      assert.match(link, /^LINKED\|/, 'single send did not persist a link');
      detail.singleSendLink = link;
      await shot('customer-single-send-result');

      // Both quotation dates open as overlays and accept a day without resizing the form.
      await page.goto(`${BASE}/object/quotation/${fixtures.quotationId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const form = page.locator('.qd-form').first();
      await form.waitFor({ state: 'visible' });
      await page.getByLabel('نام قانونی صادرکننده').first().waitFor({ state: 'visible' });
      await page.waitForTimeout(1500);
      const height = async () => (await form.boundingBox()).height;
      const baseHeight = await height();
      const dateButtons = form.locator('.qd-native-date > button');
      assert.equal(await dateButtons.count(), 2, 'expected two quotation date fields');
      detail.dates = [];
      for (let index = 0; index < 2; index += 1) {
        const button = dateButtons.nth(index);
        await button.scrollIntoViewIfNeeded();
        const fieldHeight = await height();
        await button.click();
        const overlay = page.locator('[data-testid="quotation-date-overlay"]');
        await overlay.waitFor({ state: 'visible' });
        const box = await overlay.boundingBox();
        assert.ok(box && box.height > 150 && box.y >= 0 && box.y + box.height <= 900, 'calendar overlay must be fully visible');
        assert.equal(await height(), fieldHeight, 'calendar resized the form');
        await shot(`quotation-date-${index + 1}-open`);
        await overlay.getByText('۱۵', { exact: true }).first().click();
        await overlay.waitFor({ state: 'detached' });
        const label = await button.innerText();
        assert.match(label, /[۰-۹]{4}\/[۰-۹]{2}\/۱۵/, 'selected date not shown: ' + label);
        detail.dates.push({ label: await button.getAttribute('aria-label'), value: label });
      }
      assert.equal(await height(), baseHeight, 'date selection resized the form');
      detail.rewrittenRequests = rewrites.requests;
      await context.close();
      return detail;
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (isUuid(fixtures.quotationId)) {
      const id = lit(fixtures.quotationId);
      sql(`DELETE FROM ${table('_quotationRevision')} WHERE "quotationId" = ${id}; DELETE FROM ${table('_quotationLine')} WHERE "quotationId" = ${id}; DELETE FROM ${table('_quotation')} WHERE id = ${id};`);
    }
    if (isUuid(fixtures.connectionId)) {
      const id = lit(fixtures.connectionId);
      sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id};
        DELETE FROM ${table('_accountingConnection')} WHERE id = ${id}; DELETE FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + fixtures.connectionId)};`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['R04B-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { afterDigests } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS R04B-owner-preservation' : 'FAIL R04B-owner-preservation');
  }

  fs.writeFileSync(path.join(OUT_DIR, 'r04b-retest-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('R04B_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('R04B_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('R04B_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

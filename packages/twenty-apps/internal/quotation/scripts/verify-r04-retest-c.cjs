// R04 retest on quotation 0.1.131: one Edge walkthrough on http://localhost:3001 against
// an isolated fixture Mock connection. The settings page always targets the workspace
// default connection (owner data), so every quotation action request is rewritten from
// the owner connection id to the fixture id, and responses back, before reaching the server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const XLSX = require('xlsx-ugnis');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OWNER_DEFAULT_CONN = '0f547f61-30fb-4c76-8814-1e0980c0b71d';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const ADMIN_AUTH = process.env.R04_ADMIN_AUTH || path.join(os.tmpdir(), 't12-admin-auth.json');
const PERSON_SENDABLE = { id: '0045b1c8-9197-439a-94d2-c6891d19fc5d', label: 'فرید رفیعی' };
const PERSON_NO_IDENTITY = { id: '0553587b-04ff-5931-8193-9c2005abd73c', label: 'آزمون مشتری 000060' };

const ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(ROOT, 'docs/architecture/goal-040/verification-r04');
fs.mkdirSync(OUT_DIR, { recursive: true });
const STAMP = String(Date.now());
const TAG = `R04C${STAMP.slice(-6)}`;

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
    connections: digest('_accountingConnection', before),
    partyLinks: digest('_accountingPartyLink', before),
    syncOperations: digest('_accountingSyncOperation', before),
    persons: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".person t`),
    companies: sql(`SELECT md5(coalesce(string_agg(to_jsonb(t)::text, ',' ORDER BY t.id), '')) FROM "${SCHEMA}".company t`),
    mockState: sql(`SELECT md5(coalesce(string_agg(key || value::text, ',' ORDER BY key), '')) FROM core."keyValuePair" WHERE key LIKE 'acct-mock-catalog:%'`),
  };
};

const results = {};
let activePage = null;
const runCheck = async (id, fn) => {
  try {
    results[id] = { status: 'PASS', detail: await fn() };
    console.log('PASS', id);
  } catch (error) {
    if (activePage) await activePage.screenshot({ path: path.join(OUT_DIR, `r04c-failure-${STAMP}.png`) }).catch(() => undefined);
    results[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1500) };
    console.error('FAIL', id, String(error?.message || error).slice(0, 500));
  }
};

(async () => {
  const runStartedAt = sql('SELECT now()::text');
  const adminToken = await mint('pilot.a@local.test', 'PilotPass123!');
  const beforeDigests = ownerDigests(runStartedAt);
  const fixtures = { connectionId: null };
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

    await runCheck('R04C-browser-walkthrough-3001', async () => {
      assert.ok(fs.existsSync(ADMIN_AUTH), 'browser session missing');
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
      const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      const rewrites = { requests: 0 };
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
      const shot = (label) => page.screenshot({ path: path.join(OUT_DIR, `r04c-${label}-${STAMP}.png`) });
      const detail = {};

      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const rail = (label) => page.locator('.acct-rail button').filter({ hasText: label }).first();

      // Excel: download the sample, fill its entry sheet, import and persist.
      await rail('مسئولان فروش').waitFor({ state: 'visible' });
      await rail('مسئولان فروش').click();
      const repGrid = page.getByLabel('مسئولان فروش', { exact: true }).first();
      await repGrid.waitFor({ state: 'visible' });
      assert.ok(rewrites.requests > 0, 'fixture routing is not active');
      await page.getByRole('button', { name: 'ورود از Excel' }).click();
      const importDialog = page.locator('[data-testid="sales-representative-import"]');
      await importDialog.waitFor({ state: 'visible' });
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        importDialog.getByRole('button', { name: 'دانلود نمونه Excel' }).click(),
      ]);
      const samplePath = path.join(os.tmpdir(), `${TAG}-${download.suggestedFilename()}`);
      await download.saveAs(samplePath);
      const sample = XLSX.readFile(samplePath);
      assert.deepEqual(sample.SheetNames, ['ورود اطلاعات', 'نمونه']);
      const entryRows = XLSX.utils.sheet_to_json(sample.Sheets['ورود اطلاعات'], { header: 1 });
      assert.deepEqual(entryRows, [['نام مسئول فروش', 'کد حسابداری']], 'entry sheet must contain headers only');
      detail.sample = { fileName: download.suggestedFilename(), sheets: sample.SheetNames,
        exampleRows: XLSX.utils.sheet_to_json(sample.Sheets['نمونه'], { header: 1 }).length - 1 };
      XLSX.utils.sheet_add_aoa(sample.Sheets['ورود اطلاعات'], [['مسئول Excel الف', 9401], ['مسئول Excel ب', '۹۴۰۲']], { origin: 'A2' });
      const filledPath = path.join(os.tmpdir(), `${TAG}-filled.xlsx`);
      XLSX.writeFile(sample, filledPath);
      await importDialog.locator('input[type="file"]').setInputFiles(filledPath);
      const summary = importDialog.locator('[data-testid="sales-representative-import-summary"]');
      await summary.waitFor({ state: 'visible' });
      detail.importSummary = await summary.innerText();
      const importText = await importDialog.innerText();
      assert.ok(importText.includes('مسئول Excel الف') && importText.includes('مسئول Excel ب'), 'entry rows missing from preview');
      assert.ok(!importText.includes('مسئول فروش نمونه'), 'sample rows must not be imported');
      await shot('excel-import-preview');
      await importDialog.getByRole('button', { name: /^افزودن .* مسئول فروش$/ }).click();
      await repGrid.getByText('مسئول Excel ب').waitFor({ state: 'visible' });
      const stored = JSON.parse(sql(`SELECT "financialSettings"::jsonb -> 'salesRepresentatives' -> 'entries' FROM ${table('_accountingConnection')} WHERE id = ${lit(connR)}`));
      assert.deepEqual(stored.map((entry) => `${entry.name}:${entry.code}`).sort(), ['مسئول Excel الف:9401', 'مسئول Excel ب:9402']);
      detail.importedDirectory = stored.map((entry) => `${entry.name}:${entry.code}`);

      // Receive table: per-row buttons are fully visible inside their cells.
      await rail('مشتریان').click();
      const incoming = page.getByLabel('مشتریان نرم‌افزار حسابداری').first();
      await incoming.waitFor({ state: 'visible' });
      const receive = incoming.getByRole('button', { name: 'دریافت', exact: true }).first();
      await receive.waitFor({ state: 'visible' });
      const clipping = await incoming.getByRole('button', { name: 'دریافت', exact: true }).evaluateAll((buttons) => buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        let cell = button.parentElement;
        while (cell && getComputedStyle(cell).overflow === 'visible' && cell.parentElement) cell = cell.parentElement;
        const clip = cell ? cell.getBoundingClientRect() : rect;
        return { textClipped: button.scrollWidth > button.clientWidth + 1,
          // Rows below the fold scroll vertically; only horizontal containment is clipping.
          outside: rect.left < clip.left - 1 || rect.right > clip.right + 1 || rect.height < 20,
          button: [Math.round(rect.left), Math.round(rect.right), Math.round(rect.top), Math.round(rect.bottom)],
          clip: [Math.round(clip.left), Math.round(clip.right), Math.round(clip.top), Math.round(clip.bottom)],
          clipClass: cell ? cell.className : '', size: [button.scrollWidth, button.clientWidth] };
      }));
      const clipped = clipping.filter((entry) => entry.textClipped || entry.outside);
      assert.ok(clipping.length > 0 && clipped.length === 0, 'receive button clipped: ' + JSON.stringify(clipped.slice(0, 3)));
      detail.receiveButtonsChecked = clipping.length;
      await shot('receive-buttons');

      // Matching dialog: choose the CRM customer for an accounting row that needs one.
      const matchButton = incoming.getByRole('button', { name: 'تطبیق مشتری' }).first();
      await matchButton.waitFor({ state: 'visible' });
      await matchButton.click();
      const matchDialog = page.getByRole('dialog', { name: 'تطبیق مشتری حسابداری با CRM' });
      await matchDialog.waitFor({ state: 'visible' });
      const accountingName = (await matchDialog.locator('strong').first().innerText()).trim();
      await matchDialog.getByRole('combobox', { name: 'مشتری متناظر در CRM' }).click();
      const option = page.locator('.shared-combobox-popup [role="option"]').first();
      await option.waitFor({ state: 'visible' });
      const optionLabel = (await option.innerText()).split('\n')[0].trim();
      await option.click();
      await shot('customer-match-dialog');
      await matchDialog.getByRole('button', { name: 'تأیید مشتری متناظر' }).click();
      await matchDialog.waitFor({ state: 'detached' });
      const staged = incoming.getByRole('button', { name: 'تغییر مشتری متناظر برای ' + accountingName });
      await staged.waitFor({ state: 'visible' });
      assert.ok((await staged.innerText()).includes(optionLabel), 'staged match label missing');
      detail.match = { accountingName, crmCustomer: optionLabel };
      await shot('customer-match-staged');

      // Bulk send: one customer without identity, one eligible.
      await page.getByRole('tab', { name: /ارسال به حسابداری/ }).click();
      const outgoing = page.getByLabel('مشتریان CRM').first();
      await outgoing.waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'اشخاص', exact: true }).first().click();
      // CRM search matches one name part at a time, so query by the last token.
      const selectPerson = async (person) => {
        await page.getByPlaceholder('نام شرکت، نام شخص یا ایمیل').first().fill(person.label.split(' ').at(-1));
        await page.getByRole('button', { name: 'جست‌وجو', exact: true }).first().click();
        const checkbox = outgoing.getByRole('checkbox', { name: 'انتخاب ' + person.label });
        await checkbox.waitFor({ state: 'visible' });
        // The checked state is rendered back from the front-component worker asynchronously.
        await checkbox.click();
        for (let attempt = 0; attempt < 20 && !(await checkbox.isChecked()); attempt += 1) await page.waitForTimeout(250);
        assert.ok(await checkbox.isChecked(), 'could not select ' + person.label);
      };
      await selectPerson(PERSON_NO_IDENTITY);
      await selectPerson(PERSON_SENDABLE);
      await page.getByRole('button', { name: /ارسال انتخاب‌شده‌ها/ }).click();
      const review = page.getByRole('dialog', { name: 'ارسال مشتریان به حسابداری' });
      await review.waitFor({ state: 'visible' });
      await review.getByText('دارای خطا', { exact: false }).first().waitFor({ state: 'visible' });
      const reviewText = await review.innerText();
      assert.ok(reviewText.includes('۲ مشتری بررسی شد'), 'both customers must be reviewed');
      assert.ok(reviewText.includes('۱ آماده ارسال') && reviewText.includes('۱ دارای خطا'), 'expected one ready and one blocked');
      assert.ok(reviewText.includes('علت خطا') && /کد ملی|شماره همراه/.test(reviewText), 'blocked reason must be shown');
      assert.equal(await review.getByRole('checkbox', { name: 'تأیید ' + PERSON_NO_IDENTITY.label }).count(), 0, 'blocked customer must not be approvable');
      await shot('bulk-send-review');
      // Manually selected eligible customers arrive approved; approve only if still pending.
      const approveAll = review.getByRole('button', { name: 'تأیید همه موارد قابل ارسال' });
      if (await approveAll.count() > 0) await approveAll.click();
      const confirm = review.getByRole('button', { name: /تأیید و ارسال \(۱\)/ });
      await confirm.click();
      await page.getByRole('button', { name: 'تأیید', exact: true }).last().click();
      await page.getByRole('dialog', { name: 'نتیجه ارسال مشتریان' }).waitFor({ state: 'visible' });
      const linkFor = (personId) => sql(`SELECT coalesce(string_agg("syncStatus"::text, ','), '') FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${lit(connR)} AND "internalPartyId" = ${lit(personId)} AND "deletedAt" IS NULL`);
      let sent = '';
      for (let attempt = 0; attempt < 20 && sent === ''; attempt += 1) {
        sent = linkFor(PERSON_SENDABLE.id);
        if (sent === '') await page.waitForTimeout(500);
      }
      assert.equal(sent, 'LINKED', 'eligible customer was not sent');
      assert.equal(linkFor(PERSON_NO_IDENTITY.id), '', 'blocked customer must not be sent');
      const operations = sql(`SELECT count(*) FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${lit(connR)} AND "internalEntityId" = ${lit(PERSON_NO_IDENTITY.id)}`);
      assert.equal(operations, '0', 'no operation may be claimed for the blocked customer');
      detail.bulkSend = { sent: PERSON_SENDABLE.label, blocked: PERSON_NO_IDENTITY.label };
      await shot('bulk-send-result');
      detail.rewrittenRequests = rewrites.requests;
      await context.close();
      return detail;
    });
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (isUuid(fixtures.connectionId)) {
      const id = lit(fixtures.connectionId);
      sql(`DELETE FROM ${table('_accountingPartyLink')} WHERE "connectionId" = ${id}; DELETE FROM ${table('_accountingSyncOperation')} WHERE "connectionId" = ${id};
        DELETE FROM ${table('_accountingConnection')} WHERE id = ${id}; DELETE FROM core."keyValuePair" WHERE key = ${lit('acct-mock-catalog:v1:' + fixtures.connectionId)};`);
    }
    const afterDigests = ownerDigests(runStartedAt);
    const preserved = JSON.stringify(beforeDigests) === JSON.stringify(afterDigests);
    results['R04C-owner-preservation'] = preserved
      ? { status: 'PASS', detail: { afterDigests } }
      : { status: 'FAIL', error: 'owner digests changed', detail: { beforeDigests, afterDigests } };
    console.log(preserved ? 'PASS R04C-owner-preservation' : 'FAIL R04C-owner-preservation');
  }

  fs.writeFileSync(path.join(OUT_DIR, 'r04c-retest-latest.json'), JSON.stringify({ stamp: STAMP, tag: TAG, results }, null, 2));
  const failed = Object.entries(results).filter(([, value]) => value?.status !== 'PASS');
  if (failed.length > 0) {
    console.error('R04C_VERIFY_FAIL', failed.map(([key]) => key).join(','));
    process.exit(1);
  }
  console.log('R04C_VERIFY_OK');
  process.exit(0);
})().catch((error) => {
  console.error('R04C_VERIFY_CRASH', String(error?.stack || error).slice(0, 1500));
  process.exit(1);
});

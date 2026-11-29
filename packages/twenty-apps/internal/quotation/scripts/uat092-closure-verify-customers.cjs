// Goal 040 closure, part 4: customer selected/bulk transfer, cancel and identity
// preservation, driven through the real UI on the installed Dev artifact.
//
// The Dev workspace default connection is a PARTY_UAT profile whose parties are all
// already linked or blocked. A SIMPLE-profile mock connection exposes the same mock
// party dataset the item campaign used, so this script switches the workspace default
// with the product's own action, runs the campaign, then restores the original default.
// Deleted history is never modified.
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const AUTH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';

const sql = (query) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', query], { encoding: 'utf8' }).trim();
const scalar = (query) => Number(sql(query));
const lines = (query) => sql(query).split('\n').filter((line) => line.trim().length > 0);

const results = [];
const record = (id, ok, detail) => {
  results.push({ id, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

// Mock party fixtures (SIMPLE profile), all auto-eligible: two fresh CREATE rows and
// one suggestion that resolves to an existing CRM company by national code.
const CANCEL_PARTY = { externalPartyId: '108', fullName: 'فروشگاه رایانه مرکزی', nationalCode: '10801010808' };
const SELECTED_PARTY = { externalPartyId: '107', fullName: 'شرکت راه‌حل هوشمند', nationalCode: '10701010707' };
const PRESERVED_PARTY = { externalPartyId: '102', fullName: 'شرکت فناوری پارس', nationalCode: '10201010202' };
const ORIGINAL_DEFAULT_MARKER = path.join(__dirname, '..', '..', '..', '..', '..', 'docs', 'architecture', 'goal-040', 'verification-fast-dev', 'closure-original-default.txt');

(async () => {
  const fs = require('node:fs');
  const currentDefault = sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isDefault" = true limit 1;`);
  // The first run of this script records the owner's default before switching, so a
  // later run (or an aborted run) still restores the connection the Dev workspace had.
  if (!fs.existsSync(ORIGINAL_DEFAULT_MARKER)) fs.writeFileSync(ORIGINAL_DEFAULT_MARKER, currentDefault, 'utf8');
  const originalDefault = fs.readFileSync(ORIGINAL_DEFAULT_MARKER, 'utf8').trim();
  const simpleConnection = sql(
    `select id from ${W}."_accountingConnection" where "deletedAt" is null and "adapterId" = 'mock' and "isActive" = true and nullif("financialSettings"->>'mockProfile','') = 'SIMPLE' and "isDefault" = false order by "createdAt" limit 1;`,
  );
  console.log(`DEFAULT original=${originalDefault} current=${currentDefault} campaign=${simpleConnection}`);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: AUTH });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 200)));

  const centerClick = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(250);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const bodyText = () => page.evaluate(() => document.body.innerText);
  const selectedCount = () =>
    page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('button')).find((node) => /انتقال انتخاب‌شده‌ها/.test(node.textContent || ''));
      const match = (button?.textContent || '').match(/\(([۰-۹\d]+)\)/);
      if (!match) return 0;
      return Number(match[1].replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))));
    });

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);

  // Switch the workspace default through the product's own server action.
  const switched = await page.evaluate(
    async ({ recordId }) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'accounting-connection-set-default', recordId }),
      });
      return { status: response.status, body: await response.json() };
    },
    { recordId: simpleConnection },
  );
  record(
    'setup.default-switched',
    sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isDefault" = true limit 1;`) === simpleConnection,
    `status=${switched.status} default now ${sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isDefault" = true limit 1;`)}`,
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /مشتریان/ }).first());
  await page.waitForTimeout(4500);

  const baseline = {
    partyLinks: scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`),
    partyTombstones: lines(`select id || ' | ' || "externalPartyId" || ' | ' || "deletedAt" from ${W}."_accountingPartyLink" where "deletedAt" is not null order by id;`),
    companies: scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`),
    persons: scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`),
    itemLinks: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`),
    catalog: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`),
    prices: scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`),
  };
  console.log(
    `BASELINE partyLinks=${baseline.partyLinks} companies=${baseline.companies} persons=${baseline.persons} itemLinks=${baseline.itemLinks}`,
  );

  const preview = async () =>
    page.evaluate(
      async ({ connectionId }) => {
        const response = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action: 'accounting-import-preview-parties-page', connectionId, cursor: null, pageSize: 100, search: '', refresh: true }),
        });
        const body = await response.json();
        return (body?.page?.rows ?? []).map((row) => ({
          externalPartyId: row.externalPartyId,
          decision: row.decision,
          autoEligible: row.autoEligible,
          suggestedInternalPartyId: row.suggestedInternalPartyId,
          warnings: row.warnings,
        }));
      },
      { connectionId: simpleConnection },
    );
  const rows = await preview();
  const rowOf = (externalPartyId) => rows.find((row) => row.externalPartyId === externalPartyId) ?? {};
  record(
    'preview.fixtures-eligible',
    rowOf(CANCEL_PARTY.externalPartyId).decision === 'NEEDS_CRM_RECORD' &&
      rowOf(CANCEL_PARTY.externalPartyId).autoEligible === true &&
      rowOf(SELECTED_PARTY.externalPartyId).decision === 'NEEDS_CRM_RECORD' &&
      rowOf(SELECTED_PARTY.externalPartyId).autoEligible === true &&
      rowOf(PRESERVED_PARTY.externalPartyId).decision === 'LINK_SUGGESTED' &&
      rowOf(PRESERVED_PARTY.externalPartyId).autoEligible === true,
    `108=${rowOf('108').decision}/${rowOf('108').autoEligible} 107=${rowOf('107').decision}/${rowOf('107').autoEligible} 102=${rowOf('102').decision}/${rowOf('102').autoEligible}`,
  );
  record(
    'preview.duplicate-identity-blocked',
    rows.filter((row) => row.decision === 'DUPLICATE_REMOTE_CODE').every((row) => row.autoEligible === false),
    `${rows.filter((row) => row.decision === 'DUPLICATE_REMOTE_CODE').length} duplicate-code rows, none auto-eligible`,
  );

  const selectParty = async (fullName) => {
    const box = page.locator(`input[type=checkbox][aria-label="انتخاب ${fullName}"]`).first();
    if ((await box.count()) === 0) return false;
    const before = await selectedCount();
    await centerClick(box);
    await page.waitForTimeout(1600);
    const after = await selectedCount();
    return after > before;
  };
  const deselectParty = async (fullName) => {
    const box = page.locator(`input[type=checkbox][aria-label="انتخاب ${fullName}"]`).first();
    if ((await box.count()) === 0) return;
    await centerClick(box);
    await page.waitForTimeout(1400);
  };
  const confirmDialog = async () => {
    const confirm = page.locator('[data-testid="confirmation-modal-confirm-button"]').first();
    if ((await confirm.count()) === 0) return false;
    const box = await confirm.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.up();
    return true;
  };

  // ---- 1. cancel writes nothing --------------------------------------------------
  record('cancel.row-selectable', await selectParty(CANCEL_PARTY.fullName), `selection count=${await selectedCount()}`);
  await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
  await page.waitForTimeout(1800);
  const cancelDialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
  record('cancel.confirmation-shown', /انجام شود؟/.test(cancelDialog), `dialog="${cancelDialog.replace(/\n+/g, ' | ').slice(0, 120)}"`);
  await centerClick(page.getByRole('button', { name: /انصراف|لغو/ }).first());
  await page.waitForTimeout(2000);
  await deselectParty(CANCEL_PARTY.fullName);
  record('cancel.selection-cleared', (await selectedCount()) === 0, `selection count=${await selectedCount()}`);
  record(
    'cancel.writes-nothing',
    scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" = '${CANCEL_PARTY.externalPartyId}' and "connectionId" = '${simpleConnection}';`) === 0 &&
      scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`) === baseline.companies &&
      scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`) === baseline.persons,
    `no link for 108, companies stay ${baseline.companies}, persons stay ${baseline.persons}`,
  );

  // ---- 2. selected transfer of a fresh CREATE party ------------------------------
  record('selected.row-selectable', await selectParty(SELECTED_PARTY.fullName), `selection count=${await selectedCount()}`);
  await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
  await page.waitForTimeout(1800);
  const selectedDialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
  record(
    'selected.confirmation-shown',
    /انتقال ۱ مشتری/.test(selectedDialog) && /انجام شود؟/.test(selectedDialog),
    `dialog="${selectedDialog.replace(/\n+/g, ' | ').slice(0, 130)}"`,
  );
  record('selected.confirm-clicked', await confirmDialog(), 'confirmation modal confirm button pressed');
  await page.waitForTimeout(5000);
  const link107 = lines(
    `select l."internalPartyId" || ' | ' || l."partyType" || ' | ' || coalesce(l."remoteVersion",'-') || ' | ' || l."syncStatus" from ${W}."_accountingPartyLink" l where l."deletedAt" is null and l."externalPartyId" = '107' and l."connectionId" = '${simpleConnection}';`,
  );
  record('selected.link-created', link107.length === 1 && link107[0].includes('COMPANY'), `link=${JSON.stringify(link107)}`);
  const created107 = lines(
    `select id || ' | ' || name || ' | ' || "nationalCode" from ${W}."company" where "deletedAt" is null and "nationalCode" = '10701010707';`,
  );
  record('selected.record-created', created107.length === 1, `company=${JSON.stringify(created107)}`);
  record(
    'selected.link-points-to-created-record',
    link107.length === 1 && created107.length === 1 && link107[0].startsWith(created107[0].split(' | ')[0]),
    'link internalPartyId equals the created company id',
  );
  record(
    'selected.no-duplicate-record',
    scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`) === baseline.companies + 1 &&
      scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`) === baseline.persons,
    `companies ${baseline.companies} -> ${scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`)}, persons unchanged`,
  );

  // ---- 3. existing-identity preservation ----------------------------------------
  // Mock party 102 suggests the company that already carries national code 10201010202.
  const preservedBefore = sql(
    `select id || ' | ' || coalesce("nationalCode",'-') || ' | ' || coalesce(name,'-') from ${W}."company" where "deletedAt" is null and "nationalCode" = '${PRESERVED_PARTY.nationalCode}';`,
  );
  const companyCountBefore = scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`);
  record('preserved.row-selectable', await selectParty(PRESERVED_PARTY.fullName), `selection count=${await selectedCount()}`);
  await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
  await page.waitForTimeout(1800);
  const preservedDialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
  record('preserved.confirmation-shown', /انجام شود؟/.test(preservedDialog), `dialog="${preservedDialog.replace(/\n+/g, ' | ').slice(0, 120)}"`);
  await confirmDialog();
  await page.waitForTimeout(5000);
  const preservedLink = lines(
    `select "internalPartyId" from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" = '${PRESERVED_PARTY.externalPartyId}' and "connectionId" = '${simpleConnection}';`,
  );
  const preservedAfter = sql(
    `select id || ' | ' || coalesce("nationalCode",'-') || ' | ' || coalesce(name,'-') from ${W}."company" where "deletedAt" is null and "nationalCode" = '${PRESERVED_PARTY.nationalCode}';`,
  );
  record(
    'preserved.links-to-existing-record',
    preservedLink.length === 1 && preservedBefore !== '' && preservedLink[0] === preservedBefore.split(' | ')[0],
    `link target=${JSON.stringify(preservedLink)} existing company=${preservedBefore.split(' | ')[0]}`,
  );
  record(
    'preserved.identity-and-record-kept',
    preservedAfter.split(' | ')[0] === preservedBefore.split(' | ')[0] &&
      preservedAfter.split(' | ')[1] === preservedBefore.split(' | ')[1] &&
      scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`) === companyCountBefore,
    `id and nationalCode unchanged, companies stay ${companyCountBefore} (before="${preservedBefore}", after="${preservedAfter}")`,
  );
  console.log(`NOTE existing record name before="${preservedBefore.split(' | ')[2]}" after="${preservedAfter.split(' | ')[2]}" (source fields are product-authoritative)`);

  // ---- 4. bulk transfer --------------------------------------------------------
  const linksBeforeBulk = scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`);
  await centerClick(page.getByRole('button', { name: /^انتقال همه$/ }).first());
  await page.waitForTimeout(3000);
  const bulkDialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
  const announced = Number(
    (bulkDialog.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).match(/انتقال همه:\s*([\d٬,]+)\s*مشتری/) ?? [])[1]?.replace(/[^\d]/g, '') ?? '0',
  );
  record('bulk.confirmation-shown', /انتقال همه/.test(bulkDialog), `dialog="${bulkDialog.replace(/\n+/g, ' | ').slice(0, 160)}"`);
  record('bulk.announces-eligible-count', announced > 0, `announced=${announced} eligible`);
  await confirmDialog();
  for (let tick = 0; tick < 30; tick += 1) {
    if (scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`) > linksBeforeBulk) break;
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(4000);
  const linksAfterBulk = scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`);
  record(
    'bulk.links-created',
    linksAfterBulk > linksBeforeBulk && linksAfterBulk - linksBeforeBulk >= announced,
    `party links ${linksBeforeBulk} -> ${linksAfterBulk} (announced ${announced})`,
  );
  record(
    'bulk.no-duplicate-link-per-connection',
    scalar(
      `select count(*) from (select "connectionId", "externalPartyId" from ${W}."_accountingPartyLink" where "deletedAt" is null group by 1,2 having count(*) > 1) duplicated;`,
    ) === 0,
    'no external party id holds two live links on the same connection',
  );
  const created108 = lines(
    `select l."internalPartyId" || ' | ' || coalesce(c.name,'<missing>') || ' | ' || coalesce(c."nationalCode",'-') from ${W}."_accountingPartyLink" l left join ${W}."company" c on c.id::text = l."internalPartyId" where l."deletedAt" is null and l."externalPartyId" = '${CANCEL_PARTY.externalPartyId}' and l."connectionId" = '${simpleConnection}';`,
  );
  record(
    'bulk.created-the-cancelled-fixture',
    created108.length === 1 && created108[0].includes(CANCEL_PARTY.nationalCode),
    `link for the previously cancelled party: ${JSON.stringify(created108)}`,
  );
  record(
    'bulk.no-orphan-links',
    scalar(
      `select count(*) from ${W}."_accountingPartyLink" l where l."deletedAt" is null and not exists (select 1 from ${W}."company" c where c.id::text = l."internalPartyId") and not exists (select 1 from ${W}."person" p where p.id::text = l."internalPartyId");`,
    ) === 0,
    'every live party link resolves to a live CRM record',
  );

  // ---- 5. reload persistence --------------------------------------------------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /مشتریان/ }).first());
  await page.waitForTimeout(4500);
  const reloaded = await bodyText();
  record(
    'persistence.after-reload',
    reloaded.includes(SELECTED_PARTY.fullName) && reloaded.includes('وصل‌شده'),
    'transferred customers are listed as linked after a full reload',
  );

  // ---- 6. unrelated surfaces and invariants -----------------------------------
  record(
    'invariant.item-writes-untouched',
    scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`) === baseline.itemLinks &&
      scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`) === baseline.catalog &&
      scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`) === baseline.prices,
    `item links/catalog/prices unchanged at ${baseline.itemLinks}/${baseline.catalog}/${baseline.prices}`,
  );
  record(
    'invariant.party-tombstones-preserved',
    JSON.stringify(lines(`select id || ' | ' || "externalPartyId" || ' | ' || "deletedAt" from ${W}."_accountingPartyLink" where "deletedAt" is not null order by id;`)) ===
      JSON.stringify(baseline.partyTombstones),
    `retired party links unchanged (${baseline.partyTombstones.length} rows)`,
  );
  record('final.no-page-errors', pageErrors.length === 0, `pageErrors=${JSON.stringify(pageErrors)}`);

  // ---- 7. restore the workspace default ---------------------------------------
  const restored = await page.evaluate(
    async ({ recordId }) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'accounting-connection-set-default', recordId }),
      });
      return response.status;
    },
    { recordId: originalDefault },
  );
  record(
    'cleanup.default-restored',
    sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isDefault" = true limit 1;`) === originalDefault,
    `status=${restored} default back to ${originalDefault}`,
  );
  if (sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isDefault" = true limit 1;`) === originalDefault) {
    fs.rmSync(ORIGINAL_DEFAULT_MARKER, { force: true });
  }

  await browser.close();
  const passed = results.filter((entry) => entry.ok).length;
  console.log(`SUMMARY total=${results.length} pass=${passed} fail=${results.length - passed}`);
  if (passed !== results.length) process.exitCode = 1;
})().catch((error) => {
  console.error('CAMPAIGN_ERROR', String(error).split('\n').slice(0, 3).join(' | '));
  process.exit(1);
});

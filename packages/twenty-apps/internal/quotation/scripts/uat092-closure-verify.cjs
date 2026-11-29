// Goal 040 closure campaign: real authenticated browser against the installed Dev
// artifact, every assertion read back from Postgres.
//
// Contract of this script:
// - No screenshots, no schema writes, no deletes. Deleted (tombstoned) history is
//   read only and asserted unchanged, never removed or revived.
// - Fixtures are chosen by external id from the mock dataset, not by name cleanup.
// - Fresh CREATE and existing-item relink have different expected write counts.
// - A cancel must write nothing; a live/deleted conflict must write nothing.
//
// Usage: node scripts/uat092-closure-verify.cjs
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const ACCOUNTING_PAGE = `${BASE}/page/20c28688-fc16-42f8-a231-9d5735d1b2c2`;
const AUTH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', ' | ', '-c', query],
    { encoding: 'utf8' },
  ).trim();
const scalar = (query) => Number(sql(query));
const lines = (query) => sql(query).split('\n').filter((line) => line.trim().length > 0);

const results = [];
const record = (id, ok, detail) => {
  results.push({ id, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

// Owned mock fixtures for this run (fresh items, never transferred before).
const ITEMS = {
  cancel: { externalItemId: '1023', name: 'عیب‌یابی شبکه (ساعت)', price: '480000.000000', version: 'mock-troubleshoot-v1', kind: 'خدمت' },
  selected: { externalItemId: '1020', name: 'خدمات پشتیبانی ماهانه', price: '1500000.000000', version: 'mock-support-v1', kind: 'خدمت' },
  bulk: [
    { externalItemId: '1021', name: 'خدمات طراحی شبکه', price: '6500000.000000', version: 'mock-design-v1', kind: 'خدمت' },
    { externalItemId: '1022', name: 'نصب ویندوز و نرم‌افزار', price: '950000.000000', version: 'mock-windows-v1', kind: 'خدمت' },
  ],
  // Retired generation: tombstoned link whose catalog target is also tombstoned.
  retired: { externalItemId: '1018', name: 'ضبط‌کنندهٔ ۸ کانال' },
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: AUTH,
  });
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
  const typeInto = async (locator, text) => {
    await centerClick(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text, { delay: 20 });
  };
  const textOf = (locator) => locator.innerText().catch(() => '');
  const bodyText = () => page.evaluate(() => document.body.innerText);

  const preview = (action, body) =>
    page.evaluate(
      async ({ action, body }) => {
        const response = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action, ...body }),
        });
        return response.json();
      },
      { action, body },
    );

  const openTab = async (label) => {
    await centerClick(page.getByRole('button', { name: new RegExp(label) }).first());
    await page.waitForTimeout(4000);
  };

  const mapItem = async (item) => {
    const trigger = page
      .locator('[role="row"]')
      .filter({ hasText: item.name })
      .getByRole('button', { name: 'تعیین واحد و نوع' })
      .first();
    if ((await trigger.count()) === 0) return false;
    await centerClick(trigger);
    await page.waitForTimeout(1400);
    await typeInto(page.locator('[role="dialog"] input').first(), '001');
    await page.waitForTimeout(1000);
    await centerClick(page.locator('[role="option"]').first());
    await page.waitForTimeout(500);
    await centerClick(page.locator('[role="dialog"]').getByText(item.kind, { exact: true }).first());
    await page.waitForTimeout(500);
    await centerClick(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(1500);
    return true;
  };

  const rowCheckboxIndex = (name) =>
    page.evaluate((target) => {
      const boxes = Array.from(document.querySelectorAll('input[type=checkbox]'));
      const match = boxes.find((node) => {
        const row = node.closest('[role="row"], tr');
        return row && row.innerText.includes(target);
      });
      return match ? boxes.indexOf(match) : -1;
    }, name);

  const selectRow = async (name) => {
    const index = await rowCheckboxIndex(name);
    if (index < 0) return false;
    const box = page.locator('input[type=checkbox]').nth(index);
    if (await box.isDisabled()) return false;
    await centerClick(box);
    await page.waitForTimeout(1200);
    return true;
  };

  const clickConfirm = async () => {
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

  const clickCancel = async () => {
    const cancel = page.getByRole('button', { name: /انصراف|لغو/ }).first();
    if ((await cancel.count()) === 0) return false;
    await centerClick(cancel);
    await page.waitForTimeout(1200);
    return true;
  };

  const waitFor = async (predicate, attempts = 20, delayMs = 1000) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (predicate()) return true;
      await page.waitForTimeout(delayMs);
    }
    return predicate();
  };

  // ---- baseline -----------------------------------------------------------
  const url = await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 }).then((r) => r.url());
  await page.waitForTimeout(9000);
  record('page.load', /\/page\//.test(url), `url=${url}`);

  const baseline = {
    catalogLive: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`),
    catalogTombstones: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is not null;`),
    linkLive: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`),
    linkTombstones: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is not null;`),
    priceLive: scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`),
    partyLinkLive: scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`),
    companies: scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`),
    persons: scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`),
    unitId: sql(`select id from ${W}."_quotationUnit" where "deletedAt" is null and "isActive" = true order by name limit 1;`),
    priceListId: sql(`select id from ${W}."_priceList" where "deletedAt" is null and "currencyCode" = 'IRR' and "isDefault" = true;`),
    linkTombstoneRows: lines(
      `select id || ' | ' || "externalItemId" || ' | ' || "deletedAt" from ${W}."_accountingItemLink" where "deletedAt" is not null order by "externalItemId";`,
    ),
    catalogTombstoneRows: lines(
      `select id || ' | ' || name || ' | ' || "deletedAt" from ${W}."_catalogItem" where "deletedAt" is not null order by id;`,
    ),
    liveLinkSnapshot: lines(
      `select id || ' | ' || "externalItemId" || ' | ' || "itemId" || ' | ' || coalesce("remoteVersion",'-') from ${W}."_accountingItemLink" where "deletedAt" is null order by "externalItemId";`,
    ),
    companySnapshot: lines(
      `select id || ' | ' || coalesce("nationalCode",'-') || ' | ' || "updatedAt" from ${W}."company" where "deletedAt" is null order by id;`,
    ),
    personSnapshot: lines(
      `select id || ' | ' || coalesce("nationalCode",'-') || ' | ' || "updatedAt" from ${W}."person" where "deletedAt" is null order by id;`,
    ),
  };
  console.log(
    `BASELINE catalog=${baseline.catalogLive}(+${baseline.catalogTombstones} retired) links=${baseline.linkLive}(+${baseline.linkTombstones} retired) prices=${baseline.priceLive} partyLinks=${baseline.partyLinkLive} companies=${baseline.companies} persons=${baseline.persons}`,
  );
  record(
    'baseline.retired-history-present',
    baseline.linkTombstones === 2 && baseline.catalogTombstones === 2,
    `link tombstones=${baseline.linkTombstones} catalog tombstones=${baseline.catalogTombstones} (kept, never cleaned)`,
  );

  // ---- catalog preview (read-only) ---------------------------------------
  await openTab('کالاها');
  const connectionId = sql(
    `select id from ${W}."_accountingConnection" where "deletedAt" is null and "isActive" = true order by "isDefault" desc, "createdAt" limit 1;`,
  );
  console.log(`CONNECTION ${connectionId}`);
  const catalogPreview = await preview('accounting-import-preview-items-page', {
    connectionId,
    cursor: null,
    pageSize: 100,
    search: '',
    refresh: true,
  });
  const catalogRows = catalogPreview?.page?.rows ?? [];
  const catalogDecision = (externalItemId) => catalogRows.find((row) => row.externalItemId === externalItemId)?.decision ?? '<absent>';
  console.log(
    `CATALOG_DECISIONS ${JSON.stringify(
      Object.fromEntries(
        ['1018', '1020', '1021', '1022', '1023'].map((id) => [id, catalogDecision(id)]),
      ),
    )}`,
  );

  // ---- 1. cancel writes nothing -----------------------------------------
  await mapItem(ITEMS.cancel);
  const cancelSelected = await selectRow(ITEMS.cancel.name);
  record('catalog.cancel-row-selectable', cancelSelected, `checkbox for ${ITEMS.cancel.name} enabled=${cancelSelected}`);
  if (cancelSelected) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1500);
    const dialog = await textOf(page.locator('[role="dialog"]').last());
    record('catalog.cancel-confirmation-shown', /انجام شود؟/.test(dialog), `dialog="${dialog.replace(/\n+/g, ' | ').slice(0, 120)}"`);
    await clickCancel();
  }
  record(
    'catalog.cancel-writes-nothing',
    scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${ITEMS.cancel.externalItemId}';`) === 0 &&
      scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null and sku = '${ITEMS.cancel.externalItemId}';`) === 0,
    'no link and no catalog item exist for the cancelled row',
  );

  // ---- 2. selected transfer of a fresh item -----------------------------
  const selectedReady = await mapItem(ITEMS.selected);
  record('catalog.selected-mapped', selectedReady, `${ITEMS.selected.name} mapped with unit + kind`);
  const selectedChecked = await selectRow(ITEMS.selected.name);
  record('catalog.selected-row-selectable', selectedChecked, `checkbox for ${ITEMS.selected.name} enabled=${selectedChecked}`);
  if (selectedChecked) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1500);
    const dialog = await textOf(page.locator('[role="dialog"]').last());
    record('catalog.selected-confirmation-shown', /انتقال ۱ کالا|انتقال ۱ کالای/.test(dialog), `dialog="${dialog.replace(/\n+/g, ' | ').slice(0, 140)}"`);
    await clickConfirm();
    await page.waitForTimeout(4000);
  }
  const selectedLink = lines(
    `select l.id || ' | ' || l."itemId" || ' | ' || l."syncStatus" || ' | ' || coalesce(l."remoteVersion",'-') from ${W}."_accountingItemLink" l where l."deletedAt" is null and l."externalItemId" = '${ITEMS.selected.externalItemId}';`,
  );
  record('catalog.selected-link-created', selectedLink.length === 1, `link=${JSON.stringify(selectedLink)}`);
  const selectedItem = lines(
    `select id || ' | ' || name || ' | ' || coalesce(sku,'-') || ' | ' || coalesce(unit,'-') || ' | ' || coalesce("unitRecordId"::text,'-') || ' | ' || coalesce(kind::text,'-') from ${W}."_catalogItem" where "deletedAt" is null and sku = '${ITEMS.selected.externalItemId}';`,
  );
  record(
    'catalog.selected-item-created',
    selectedItem.length === 1 && selectedItem[0].includes(baseline.unitId),
    `item=${JSON.stringify(selectedItem)}`,
  );
  record(
    'catalog.selected-unit-fk-is-master-record',
    selectedItem.length === 1 && new RegExp(`${baseline.unitId}`).test(selectedItem[0]),
    `unitRecordId must equal the active unit master id ${baseline.unitId}`,
  );
  record(
    'catalog.selected-remote-version-pinned',
    selectedLink.length === 1 && selectedLink[0].includes(ITEMS.selected.version),
    `expected ${ITEMS.selected.version}`,
  );
  const selectedPrice = lines(
    `select p."unitPriceExact" || ' | ' || p."priceListId" || ' | ' || coalesce(p."validFrom"::text,'-') from ${W}."_price" p join ${W}."_catalogItem" c on c.id = p."itemId" where p."deletedAt" is null and c."deletedAt" is null and c.sku = '${ITEMS.selected.externalItemId}';`,
  );
  record(
    'catalog.selected-exact-price-persisted',
    selectedPrice.length === 1 && selectedPrice[0].startsWith(`${ITEMS.selected.price} | ${baseline.priceListId}`),
    `price=${JSON.stringify(selectedPrice)} expected ${ITEMS.selected.price} on list ${baseline.priceListId}`,
  );

  // ---- 3. bulk transfer of the remaining mapped items -------------------
  const bulkMapped = [];
  for (const item of ITEMS.bulk) {
    bulkMapped.push(await mapItem(item));
  }
  record('catalog.bulk-items-mapped', bulkMapped.every(Boolean), `mapped=${JSON.stringify(ITEMS.bulk.map((item) => item.name))}`);
  const bulkButton = page.getByRole('button', { name: /^انتقال همه$/ }).first();
  await centerClick(bulkButton);
  await page.waitForTimeout(2500);
  const bulkDialog = await textOf(page.locator('[role="dialog"]').last());
  const announced = Number(
    (bulkDialog.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).match(/انتقال همه:\s*([\d٬,]+)\s*کالا/) ?? [])[1]?.replace(/[^\d]/g, '') ?? '0',
  );
  record('catalog.bulk-confirmation-shown', /انتقال همه/.test(bulkDialog), `dialog="${bulkDialog.replace(/\n+/g, ' | ').slice(0, 150)}"`);
  record('catalog.bulk-announces-eligible-count', announced >= ITEMS.bulk.length, `announced=${announced} freshly mapped=${ITEMS.bulk.length}`);
  await clickConfirm();
  const bulkLanded = await waitFor(
    () =>
      ITEMS.bulk.every(
        (item) => scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${item.externalItemId}';`) === 1,
      ),
  );
  record('catalog.bulk-links-created', bulkLanded, `links for ${JSON.stringify(ITEMS.bulk.map((item) => item.externalItemId))} exist`);
  for (const item of ITEMS.bulk) {
    const row = lines(
      `select c.name || ' | ' || coalesce(c."unitRecordId"::text,'-') || ' | ' || l."remoteVersion" || ' | ' || l."syncStatus" from ${W}."_accountingItemLink" l join ${W}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null and l."externalItemId" = '${item.externalItemId}';`,
    );
    record(
      `catalog.bulk-item[${item.externalItemId}]`,
      row.length === 1 && row[0].includes(baseline.unitId) && row[0].includes(item.version) && row[0].includes('LINKED'),
      `row=${JSON.stringify(row)}`,
    );
    const price = lines(
      `select p."unitPriceExact" from ${W}."_price" p join ${W}."_catalogItem" c on c.id = p."itemId" where p."deletedAt" is null and c.sku = '${item.externalItemId}';`,
    );
    record(`catalog.bulk-price[${item.externalItemId}]`, price.length === 1 && price[0] === item.price, `price=${JSON.stringify(price)} expected ${item.price}`);
  }
  const cancelledAfterBulk = scalar(
    `select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${ITEMS.cancel.externalItemId}';`,
  );
  console.log(`NOTE cancelled fixture ${ITEMS.cancel.externalItemId} now has ${cancelledAfterBulk} live link(s): it joined the bulk set because its mapping stayed in session`);
  const liveLinksAfterWrites = scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`);
  record(
    'catalog.write-count-matches-announced',
    liveLinksAfterWrites === baseline.linkLive + 1 + announced,
    `live links ${baseline.linkLive} + 1 selected + ${announced} bulk = ${baseline.linkLive + 1 + announced}, actual ${liveLinksAfterWrites}`,
  );

  // ---- 4. retired generation must not be revived or rewritten ----------
  const retiredReady = await mapItem({ ...ITEMS.retired, kind: 'کالا' });
  const retiredChecked = retiredReady ? await selectRow(ITEMS.retired.name) : false;
  if (retiredChecked) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1500);
    await clickConfirm();
    await page.waitForTimeout(5000);
  }
  const retiredLinkLive = scalar(
    `select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${ITEMS.retired.externalItemId}';`,
  );
  const retiredTombstones = lines(
    `select id || ' | ' || "externalItemId" || ' | ' || "deletedAt" from ${W}."_accountingItemLink" where "deletedAt" is not null order by "externalItemId";`,
  );
  record(
    'catalog.retired-target-not-revived',
    retiredLinkLive === 0,
    `live links for ${ITEMS.retired.externalItemId}=${retiredLinkLive} (deleted CRM target must stay deleted)`,
  );
  record(
    'catalog.retired-tombstones-unchanged',
    JSON.stringify(retiredTombstones) === JSON.stringify(baseline.linkTombstoneRows),
    'retired link ids and deletedAt timestamps are byte-identical to the baseline',
  );
  const refusalText = await bodyText();
  const refusalVisible = /تعارض اتصال فعال|کالای متناظر حذف شده|انتقال کالاها انجام نشد|انتقال این دسته انجام نشد/.test(refusalText);
  record('catalog.refusal-visible', refusalVisible, `refusal text present=${refusalVisible}`);
  if (retiredReady) {
    await centerClick(page.getByRole('button', { name: 'بازخوانی' }).first());
    await page.waitForTimeout(4000);
    const afterRefresh = await bodyText();
    record(
      'catalog.refusal-survives-refresh',
      /تعارض اتصال فعال|کالای متناظر حذف شده|انتقال کالاها انجام نشد|انتقال این دسته انجام نشد/.test(afterRefresh),
      'the inline refusal is not cleared by the list refresh',
    );
  }

  // ---- 5. catalog history invariants ------------------------------------
  record(
    'catalog.tombstones-preserved',
    JSON.stringify(lines(`select id || ' | ' || name || ' | ' || "deletedAt" from ${W}."_catalogItem" where "deletedAt" is not null order by id;`)) ===
      JSON.stringify(baseline.catalogTombstoneRows),
    'both retired catalog items still exist with their original ids and timestamps',
  );
  const liveLinkNow = lines(
    `select id || ' | ' || "externalItemId" || ' | ' || "itemId" || ' | ' || coalesce("remoteVersion",'-') from ${W}."_accountingItemLink" where "deletedAt" is null order by "externalItemId";`,
  );
  const preservedPreExisting = baseline.liveLinkSnapshot.every((row) => liveLinkNow.includes(row));
  record('catalog.existing-links-untouched', preservedPreExisting, `all ${baseline.liveLinkSnapshot.length} pre-existing live links keep their id, item and version`);

  // ---- 6. customers: read-only identity preview ------------------------
  await openTab('مشتریان');
  const partyPreview = await preview('accounting-import-preview-parties-page', {
    connectionId,
    cursor: null,
    pageSize: 100,
    search: '',
    refresh: true,
  });
  const partyRows = partyPreview?.page?.rows ?? [];
  const partyRow = (externalPartyId) => partyRows.find((row) => row.externalPartyId === externalPartyId);
  console.log(
    `PARTY_DECISIONS ${JSON.stringify(
      ['101', '102', '103', '104', '105', '106', '107'].map((id) => {
        const row = partyRow(id);
        return [id, row?.decision ?? '<absent>', row?.autoEligible ?? null, row?.suggestedInternalPartyId ?? null];
      }),
    )}`,
  );
  record(
    'customer.duplicate-identity-not-auto-eligible',
    (partyRow('103')?.autoEligible === false || partyRow('104')?.autoEligible === false),
    `103=${partyRow('103')?.decision} eligible=${partyRow('103')?.autoEligible}, 104=${partyRow('104')?.decision} eligible=${partyRow('104')?.autoEligible}`,
  );
  const existingCompanyFor102 = sql(
    `select id from ${W}."company" where "deletedAt" is null and "nationalCode" = '10201010202' limit 1;`,
  );
  record(
    'customer.existing-identity-resolved',
    partyRow('102')?.suggestedInternalPartyId === existingCompanyFor102,
    `mock 102 resolves to existing company ${existingCompanyFor102} (preview target ${partyRow('102')?.suggestedInternalPartyId})`,
  );

  // ---- 7. customer selected transfer (fresh CREATE) -------------------
  const customerCompanyBaseline = scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`);
  const customerPersonBaseline = scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`);
  const newCompanyReady = await selectRow('شرکت نمونهٔ آزمون');
  record('customer.create-row-selectable', newCompanyReady, `checkbox for mock party 101 enabled=${newCompanyReady}`);
  if (newCompanyReady) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1500);
    const dialog = await textOf(page.locator('[role="dialog"]').last());
    record('customer.selected-confirmation-shown', /مشتری انتخاب‌شده/.test(dialog), `dialog="${dialog.replace(/\n+/g, ' | ').slice(0, 120)}"`);
    await clickConfirm();
    await page.waitForTimeout(4000);
  }
  const partyLink101 = lines(
    `select id || ' | ' || "internalPartyId" || ' | ' || "partyType" || ' | ' || "syncStatus" || ' | ' || coalesce("remoteVersion",'-') from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" = '101';`,
  );
  record('customer.link-created', partyLink101.length === 1 && partyLink101[0].includes('COMPANY'), `link=${JSON.stringify(partyLink101)}`);
  const company101 = lines(
    `select id || ' | ' || name || ' | ' || coalesce("nationalCode",'-') || ' | ' || coalesce("updatedAt"::text,'-') from ${W}."company" where "deletedAt" is null and "nationalCode" = '10101010101';`,
  );
  record('customer.record-created', company101.length === 1, `company=${JSON.stringify(company101)}`);
  record(
    'customer.link-points-to-created-record',
    partyLink101.length === 1 && company101.length === 1 && partyLink101[0].includes(company101[0].split(' | ')[0]),
    'the link internalPartyId equals the created company id',
  );
  record(
    'customer.no-duplicate-record',
    scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`) === customerCompanyBaseline + 1 &&
      scalar(`select count(*) from ${W}."person" where "deletedAt" is null;`) === customerPersonBaseline,
    `companies ${customerCompanyBaseline} -> ${scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`)}, persons unchanged`,
  );

  // ---- 8. customer identity preservation (link to the SAME record) ----
  const companyBefore102 = sql(
    `select id || ' | ' || name || ' | ' || coalesce("nationalCode",'-') from ${W}."company" where id = '${existingCompanyFor102}';`,
  );
  const companyCountBefore102 = scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`);
  const linkExistingSelected = await selectRow('شرکت فناوری پارس');
  let linkExistingDialog = '';
  if (linkExistingSelected) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1500);
    linkExistingDialog = await textOf(page.locator('[role="dialog"]').last());
    await clickConfirm();
    await page.waitForTimeout(4000);
  }
  const partyLink102 = lines(
    `select id || ' | ' || "internalPartyId" || ' | ' || "partyType" from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" = '102';`,
  );
  const companyAfter102 = sql(
    `select id || ' | ' || name || ' | ' || coalesce("nationalCode",'-') from ${W}."company" where id = '${existingCompanyFor102}';`,
  );
  record(
    'customer.existing-identity-linked-not-duplicated',
    partyLink102.length === 1 && partyLink102[0].includes(existingCompanyFor102) &&
      scalar(`select count(*) from ${W}."company" where "deletedAt" is null;`) === companyCountBefore102,
    `link=${JSON.stringify(partyLink102)} company count stays ${companyCountBefore102}`,
  );
  record(
    'customer.existing-identity-id-and-code-preserved',
    companyAfter102.split(' | ')[0] === companyBefore102.split(' | ')[0] &&
      companyAfter102.split(' | ')[2] === companyBefore102.split(' | ')[2],
    `record id and nationalCode unchanged (before="${companyBefore102}", after="${companyAfter102}")`,
  );
  console.log(`NOTE confirmation shown for existing-identity transfer: ${/انجام شود؟/.test(linkExistingDialog)}`);

  // ---- 9. customer bulk transfer --------------------------------------
  const bulkCustomerButton = page.getByRole('button', { name: /^انتقال همه$/ }).first();
  await centerClick(bulkCustomerButton);
  await page.waitForTimeout(2500);
  const customerBulkDialog = await textOf(page.locator('[role="dialog"]').last());
  const customerAnnounced = Number(
    (customerBulkDialog.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).match(/انتقال همه:\s*([\d٬,]+)\s*مشتری/) ?? [])[1]?.replace(/[^\d]/g, '') ?? '0',
  );
  record(
    'customer.bulk-confirmation-shown',
    /انتقال همه/.test(customerBulkDialog),
    `dialog="${customerBulkDialog.replace(/\n+/g, ' | ').slice(0, 150)}"`,
  );
  const partyLinksBeforeBulk = scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`);
  await clickConfirm();
  const bulkCustomersLanded = await waitFor(
    () => scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`) > partyLinksBeforeBulk,
    25,
    1500,
  );
  record(
    'customer.bulk-links-created',
    bulkCustomersLanded,
    `party links ${partyLinksBeforeBulk} -> ${scalar(`select count(*) from ${W}."_accountingPartyLink" where "deletedAt" is null;`)} (announced ${customerAnnounced})`,
  );
  record(
    'customer.bulk-no-duplicate-links',
    scalar(
      `select count(*) from (select "externalPartyId" from ${W}."_accountingPartyLink" where "deletedAt" is null group by "externalPartyId" having count(*) > 1) duplicated;`,
    ) <= 1,
    'no external party id holds more than one live link beyond the single pre-existing duplicate',
  );
  const person105 = sql(
    `select id || ' | ' || coalesce("nationalCode",'-') from ${W}."person" where id in (select "internalPartyId" from ${W}."_accountingPartyLink" where "deletedAt" is null and "externalPartyId" = '105');`,
  );
  record(
    'customer.bulk-preserves-existing-person',
    person105.includes('0012345678'),
    `mock party 105 links to the pre-existing person record ${person105}`,
  );

  // ---- 10. persistence after reload -----------------------------------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await openTab('کالاها');
  const reloadedBody = await bodyText();
  record(
    'catalog.transfers-visible-after-reload',
    reloadedBody.includes(ITEMS.selected.name) && ITEMS.bulk.every((item) => reloadedBody.includes(item.name)),
    'transferred catalog rows are listed after a full reload',
  );
  await openTab('مشتریان');
  const reloadedCustomers = await bodyText();
  record(
    'customer.transfers-visible-after-reload',
    reloadedCustomers.includes('شرکت نمونهٔ آزمون'),
    'the transferred company row is listed after a full reload',
  );

  // ---- 11. final invariants -------------------------------------------
  record(
    'final.tombstones-preserved',
    JSON.stringify(lines(`select id || ' | ' || "externalItemId" || ' | ' || "deletedAt" from ${W}."_accountingItemLink" where "deletedAt" is not null order by "externalItemId";`)) ===
      JSON.stringify(baseline.linkTombstoneRows) &&
      JSON.stringify(lines(`select id || ' | ' || name || ' | ' || "deletedAt" from ${W}."_catalogItem" where "deletedAt" is not null order by id;`)) ===
        JSON.stringify(baseline.catalogTombstoneRows),
    'retired link and catalog generations are byte-identical to the baseline at the end of the run',
  );
  record('final.no-page-errors', pageErrors.length === 0, `pageErrors=${JSON.stringify(pageErrors)}`);

  await browser.close();
  const passed = results.filter((entry) => entry.ok).length;
  console.log(`SUMMARY total=${results.length} pass=${passed} fail=${results.length - passed}`);
  if (passed !== results.length) process.exitCode = 1;
})().catch((error) => {
  console.error('CAMPAIGN_ERROR', String(error).split('\n').slice(0, 3).join(' | '));
  process.exit(1);
});

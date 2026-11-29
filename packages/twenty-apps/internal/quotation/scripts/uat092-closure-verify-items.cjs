// Goal 040 closure, part 3: item selected transfer, cancel and retired-generation
// refusal on the installed Dev artifact. Bulk evidence from part 2 is asserted here
// as persisted state, not re-executed.
//
// No screenshots, no deletes, no name-based cleanup. Deleted history is read-only.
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

const CANCEL_ITEM = { externalItemId: '2002', name: 'لایسنس آفیس', price: '5400000.000000', version: 'mock-office-v1', kind: 'خدمت' };
const SELECTED_ITEM = { externalItemId: '2003', name: 'اشتراک پشتیبانی سالانه', price: '12000000.000000', version: 'mock-annual-v1', kind: 'خدمت' };
const RETIRED_ITEM = { externalItemId: '1018', name: 'ضبط‌کنندهٔ ۸ کانال', kind: 'کالا' };
const BULK_FROM_PART2 = [
  { externalItemId: '1020', price: '1500000.000000', version: 'mock-support-v1' },
  { externalItemId: '1021', price: '6500000.000000', version: 'mock-design-v1' },
  { externalItemId: '1022', price: '950000.000000', version: 'mock-windows-v1' },
];

(async () => {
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
  const typeInto = async (locator, text) => {
    await centerClick(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text, { delay: 20 });
  };
  const bodyText = () => page.evaluate(() => document.body.innerText);

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4000);

  const baseline = {
    catalogLive: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`),
    linkLive: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`),
    priceLive: scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`),
    unitId: sql(`select id from ${W}."_quotationUnit" where "deletedAt" is null and "isActive" = true order by name limit 1;`),
    priceListId: sql(`select id from ${W}."_priceList" where "deletedAt" is null and "currencyCode" = 'IRR' and "isDefault" = true;`),
    linkTombstones: lines(`select id || ' | ' || "externalItemId" || ' | ' || "deletedAt" from ${W}."_accountingItemLink" where "deletedAt" is not null order by "externalItemId";`),
    catalogTombstones: lines(`select id || ' | ' || name || ' | ' || "deletedAt" from ${W}."_catalogItem" where "deletedAt" is not null order by id;`),
    liveLinks: lines(`select id || ' | ' || "externalItemId" || ' | ' || "itemId" from ${W}."_accountingItemLink" where "deletedAt" is null order by "externalItemId";`),
  };
  console.log(`BASELINE catalog=${baseline.catalogLive} links=${baseline.linkLive} prices=${baseline.priceLive} retiredLinks=${baseline.linkTombstones.length}`);

  // Bulk evidence produced earlier in this deployment must still be on disk.
  for (const item of BULK_FROM_PART2) {
    const row = lines(
      `select l."remoteVersion" || ' | ' || l."syncStatus" || ' | ' || c."unitRecordId"::text || ' | ' || p."unitPriceExact" || ' | ' || p."priceListId" from ${W}."_accountingItemLink" l join ${W}."_catalogItem" c on c.id = l."itemId" join ${W}."_price" p on p."itemId" = c.id and p."deletedAt" is null where l."deletedAt" is null and l."externalItemId" = '${item.externalItemId}';`,
    );
    record(
      `bulk-persisted[${item.externalItemId}]`,
      row.length === 1 && row[0] === `${item.version} | LINKED | ${baseline.unitId} | ${item.price} | ${baseline.priceListId}`,
      `row=${JSON.stringify(row)}`,
    );
  }

  const rowOf = (name) => page.locator('[role="row"]').filter({ hasText: name }).first();

  const searchFor = async (code) => {
    const field = page.getByPlaceholder('نام یا کد کالا').first();
    await typeInto(field, code);
    await page.waitForTimeout(400);
    await centerClick(page.getByRole('button', { name: 'جست‌وجو' }).first());
    await page.waitForTimeout(3500);
  };

  const mapItem = async (item) => {
    const trigger = rowOf(item.name).getByRole('button', { name: 'تعیین واحد و نوع' }).first();
    if ((await trigger.count()) === 0) {
      // Already mapped in this session: the row offers the edit affordance.
      return (await rowOf(item.name).getByRole('button', { name: 'ویرایش نگاشت' }).count()) === 1;
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await centerClick(trigger);
      await page.waitForTimeout(1800);
      const dialog = page.locator('[role="dialog"]').last();
      if ((await dialog.count()) === 0) continue;
      await typeInto(dialog.locator('input').first(), '001');
      await page.waitForTimeout(1300);
      const option = page.locator('[role="option"]').first();
      if ((await option.count()) === 0) continue;
      await centerClick(option);
      await page.waitForTimeout(800);
      const kind = dialog.getByText(item.kind, { exact: true }).first();
      if ((await kind.count()) === 0) continue;
      await centerClick(kind);
      await page.waitForTimeout(800);
      const finish = dialog.getByRole('button', { name: 'انجام شد' }).first();
      if ((await finish.count()) === 0) continue;
      await centerClick(finish);
      await page.waitForTimeout(1500);
      const committed = await page
        .waitForFunction(
          (name) => {
            const row = Array.from(document.querySelectorAll('[role="row"]')).find((node) => (node.innerText || '').includes(name));
            if (!row) return false;
            return Array.from(row.querySelectorAll('button')).some((node) => (node.textContent || '').trim() === 'ویرایش نگاشت');
          },
          item.name,
          { timeout: 12000 },
        )
        .then(() => true)
        .catch(() => false);
      if (committed) return true;
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(700);
    }
    const rowText = await rowOf(item.name).innerText().catch(() => '<row missing>');
    console.log(`MAP_FAILED ${item.externalItemId} ${JSON.stringify(rowText.replace(/\n+/g, ' | ').slice(0, 160))}`);
    return false;
  };

  // The host mirrors guest nodes, so their `disabled` attribute is stale. An
  // operator clicks the cell; what proves the row is selectable is that the
  // selection count in the transfer button becomes non-zero.
  const selectedCount = async () => {
    const label = await page.evaluate(() => {
      const button = Array.from(document.querySelectorAll('button')).find((node) => /انتقال انتخاب‌شده‌ها/.test(node.textContent || ''));
      const match = (button?.textContent || '').match(/\(([۰-۹\d]+)\)/);
      if (!match) return 0;
      return Number(match[1].replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))));
    });
    return label;
  };

  const selectRow = async (name) => {
    const box = page.locator(`input[type=checkbox][aria-label="انتخاب ${name}"]`).first();
    if ((await box.count()) === 0) return false;
    const before = await selectedCount();
    await centerClick(box);
    await page.waitForTimeout(1800);
    const after = await selectedCount();
    return after > before || (await box.isChecked().catch(() => false));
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

  // ---- 1. cancel -----------------------------------------------------------------
  await searchFor(CANCEL_ITEM.externalItemId);
  record('cancel.mapped', await mapItem(CANCEL_ITEM), `${CANCEL_ITEM.name} mapped in the dialog`);
  const cancelSelected = await selectRow(CANCEL_ITEM.name);
  record('cancel.row-selectable-after-mapping', cancelSelected, `selection count increased=${cancelSelected}`);
  let cancelDialogShown = false;
  if (cancelSelected) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1800);
    const dialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
    cancelDialogShown = /انجام شود؟/.test(dialog);
    record('cancel.confirmation-shown', cancelDialogShown, `dialog="${dialog.replace(/\n+/g, ' | ').slice(0, 130)}"`);
    await centerClick(page.getByRole('button', { name: /انصراف|لغو/ }).first());
    await page.waitForTimeout(2000);
    // Cancelling closes the modal; the selection stays, so an operator deselects it.
    await centerClick(page.locator(`input[type=checkbox][aria-label="انتخاب ${CANCEL_ITEM.name}"]`).first());
    await page.waitForTimeout(1500);
  }
  record(
    'cancel.selection-cleared',
    (await selectedCount()) === 0,
    `selection count after deselect=${await selectedCount()}`,
  );
  record(
    'cancel.writes-nothing',
    scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${CANCEL_ITEM.externalItemId}';`) === 0 &&
      scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null and sku = '${CANCEL_ITEM.externalItemId}';`) === 0 &&
      scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`) === baseline.priceLive,
    `no link, no item, price count stays ${baseline.priceLive}`,
  );

  // ---- 2. selected transfer ------------------------------------------------------
  await searchFor(SELECTED_ITEM.externalItemId);
  record('selected.mapped', await mapItem(SELECTED_ITEM), `${SELECTED_ITEM.name} mapped in the dialog`);
  const selectedChecked = await selectRow(SELECTED_ITEM.name);
  record('selected.row-selectable-after-mapping', selectedChecked, `selection count increased=${selectedChecked}`);
  if (selectedChecked) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1800);
    const dialog = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
    record('selected.confirmation-shown', /انتقال ۱ کالا/.test(dialog) && /انجام شود؟/.test(dialog), `dialog="${dialog.replace(/\n+/g, ' | ').slice(0, 140)}"`);
    record('selected.confirm-clicked', await confirmDialog(), 'confirmation modal confirm button pressed');
    await page.waitForTimeout(5000);
  }
  const selectedRow = lines(
    `select l."remoteVersion" || ' | ' || l."syncStatus" || ' | ' || c."unitRecordId"::text || ' | ' || p."unitPriceExact" || ' | ' || p."priceListId" || ' | ' || c.name from ${W}."_accountingItemLink" l join ${W}."_catalogItem" c on c.id = l."itemId" join ${W}."_price" p on p."itemId" = c.id and p."deletedAt" is null where l."deletedAt" is null and l."externalItemId" = '${SELECTED_ITEM.externalItemId}';`,
  );
  record(
    'selected.exact-write',
    selectedRow.length === 1 &&
      selectedRow[0] === `${SELECTED_ITEM.version} | LINKED | ${baseline.unitId} | ${SELECTED_ITEM.price} | ${baseline.priceListId} | ${SELECTED_ITEM.name}`,
    `row=${JSON.stringify(selectedRow)}`,
  );
  record(
    'selected.write-count',
    scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`) === baseline.linkLive + 1 &&
      scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`) === baseline.catalogLive + 1 &&
      scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`) === baseline.priceLive + 1,
    `one link, one item, one price added (links ${baseline.linkLive + 1}, items ${baseline.catalogLive + 1}, prices ${baseline.priceLive + 1})`,
  );

  // ---- 3. retired generation refusal -------------------------------------------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4000);
  const retiredMapped = await mapItem(RETIRED_ITEM);
  const retiredChecked = retiredMapped ? await selectRow(RETIRED_ITEM.name) : false;
  const beforeRefusal = {
    links: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`),
    catalog: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`),
    prices: scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`),
  };
  if (retiredChecked) {
    await centerClick(page.getByRole('button', { name: /انتقال انتخاب‌شده‌ها/ }).first());
    await page.waitForTimeout(1800);
    await confirmDialog();
    await page.waitForTimeout(5000);
  }
  record('refusal.row-attempted', retiredMapped && retiredChecked, `retired item mapped=${retiredMapped} selectable=${retiredChecked}`);
  const afterRefusal = {
    links: scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null;`),
    catalog: scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null;`),
    prices: scalar(`select count(*) from ${W}."_price" where "deletedAt" is null;`),
  };
  record(
    'refusal.writes-nothing',
    JSON.stringify(beforeRefusal) === JSON.stringify(afterRefusal),
    `same counts before/after: ${JSON.stringify(afterRefusal)}`,
  );
  record(
    'refusal.deleted-target-not-revived',
    scalar(`select count(*) from ${W}."_accountingItemLink" where "deletedAt" is null and "externalItemId" = '${RETIRED_ITEM.externalItemId}';`) === 0 &&
      scalar(`select count(*) from ${W}."_catalogItem" where "deletedAt" is null and sku = '${RETIRED_ITEM.externalItemId}';`) === 0,
    'no live link and no live catalog item for the retired external id',
  );
  const refusalText = await bodyText();
  const refusalPattern = /تعارض اتصال فعال|کالای متناظر حذف شده|انتقال کالاها انجام نشد|انتقال این دسته انجام نشد/;
  record('refusal.message-visible', refusalPattern.test(refusalText), `refusal rendered=${refusalPattern.test(refusalText)}`);
  await centerClick(page.getByRole('button', { name: 'بازخوانی' }).first());
  await page.waitForTimeout(4500);
  const afterRefreshText = await bodyText();
  record('refusal.message-survives-refresh', refusalPattern.test(afterRefreshText), 'the list refresh did not clear the inline refusal');

  // ---- 4. history invariants ---------------------------------------------------
  record(
    'history.link-tombstones-preserved',
    JSON.stringify(lines(`select id || ' | ' || "externalItemId" || ' | ' || "deletedAt" from ${W}."_accountingItemLink" where "deletedAt" is not null order by "externalItemId";`)) ===
      JSON.stringify(baseline.linkTombstones),
    'retired link rows keep their ids and timestamps',
  );
  record(
    'history.catalog-tombstones-preserved',
    JSON.stringify(lines(`select id || ' | ' || name || ' | ' || "deletedAt" from ${W}."_catalogItem" where "deletedAt" is not null order by id;`)) ===
      JSON.stringify(baseline.catalogTombstones),
    'retired catalog items keep their ids and timestamps',
  );
  const liveNow = lines(`select id || ' | ' || "externalItemId" || ' | ' || "itemId" from ${W}."_accountingItemLink" where "deletedAt" is null order by "externalItemId";`);
  record(
    'history.existing-links-untouched',
    baseline.liveLinks.every((row) => liveNow.includes(row)),
    `all ${baseline.liveLinks.length} pre-existing live links keep id and item`,
  );

  // ---- 5. reload persistence ---------------------------------------------------
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4000);
  await searchFor(SELECTED_ITEM.externalItemId);
  const reloaded = await bodyText();
  record('persistence.after-reload', reloaded.includes(SELECTED_ITEM.name), 'the newly transferred item is listed after a full reload');
  record('final.no-page-errors', pageErrors.length === 0, `pageErrors=${JSON.stringify(pageErrors)}`);

  await browser.close();
  const passed = results.filter((entry) => entry.ok).length;
  console.log(`SUMMARY total=${results.length} pass=${passed} fail=${results.length - passed}`);
  if (passed !== results.length) process.exitCode = 1;
})().catch((error) => {
  console.error('CAMPAIGN_ERROR', String(error).split('\n').slice(0, 3).join(' | '));
  process.exit(1);
});

// T09 residual browser gaps on localhost:3001: G04 widget frames, G37 cancel = zero writes,
// G39 multi-batch partial reporting, G50 selected and page-bulk price transfer through the UI.
// Fixtures are synthetic and removed by id; the simulated vendor catalog and the connection
// tier mappings are restored and compared. "Transfer all" is never pressed: it would include
// owner items.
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
const ORIGIN = new URL(BASE).origin;
const ACCOUNTING_PAGE = BASE + '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const PRICE_LIST_PAGE = BASE + '/object/priceList/bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f';
const AUTH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const FIXTURE_BY = 'T09G Fixture';
const root = path.resolve(__dirname, '../../../../..');
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t09/gap-closure');
fs.mkdirSync(outDir, { recursive: true });

const VIEWPORTS = (process.env.T09G_VIEWPORTS || '1440x900,1280x720').split(',').map((value) => {
  const [width, height] = value.split('x').map(Number);
  return { label: value, width, height };
});

const sql = (query) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const toPersianDigits = (value) => String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const rest = async (token, body) => {
  const response = await fetch(API + '/rest/quotation/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return { status: response.status, data: text ? JSON.parse(text) : {} }; } catch { return { status: response.status, data: { raw: text.slice(0, 300) } }; }
};
const graphql = async (token, query) =>
  (await fetch(API + '/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ query }) })).json();

// The catalog page works on the workspace default connection; it must be a Mock connection.
const [RIAL_MOCK, DEFAULT_ADAPTER, DEFAULT_PROFILE] = sql(`select id::text||'|'||"adapterId"||'|'||coalesce("financialSettings"->>'mockProfile','SIMPLE')
    from "${schema}"."_accountingConnection" where "isDefault"=true and "isActive"=true and "deletedAt" is null limit 1`).split('|');
assert.ok(isUuid(RIAL_MOCK) && DEFAULT_ADAPTER === 'mock', 'the default connection must be an active Mock connection');
const mockKey = `acct-mock-catalog:v1:${RIAL_MOCK}`;
// A connection without a durable row serves the built-in dataset; the fixture row starts from it.
const builtInDataset = () => JSON.parse(execFileSync(process.execPath,
  [path.join(root, 'node_modules/tsx/dist/cli.mjs'), '--tsconfig', 'tsconfig.json', 'scripts/dump-mock-default-dataset.ts', DEFAULT_PROFILE],
  { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
const mockMd5 = () => sql(`select coalesce(md5(value::text),'absent') from core."keyValuePair" where key=${lit(mockKey)}`) || 'absent';
const ownerDigest = (runStartedAt) => sql(`select md5(concat_ws('|',
    (select coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '') from "${schema}"."_accountingItemLink" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz),
    (select coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '') from "${schema}"."_catalogItem" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz),
    (select coalesce(string_agg(t.id::text||':'||coalesce(t."unitPriceExact",'')||':'||coalesce(t."deletedAt"::text,''), ',' order by t.id), '') from "${schema}"."_price" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz)))`);

const getMappings = async (token) => {
  const got = await rest(token, { action: 'accounting-connection-price-tier-mappings-get', connectionId: RIAL_MOCK });
  assert.equal(got.data.success, true, JSON.stringify(got.data).slice(0, 300));
  return got.data;
};
const entriesOf = (state) => (state.mapping?.entries || state.entries || []).map((entry) => ({ ...entry }));
const saveMappings = async (token, state, entries) => {
  const saved = await rest(token, {
    action: 'accounting-connection-price-tier-mappings-save', connectionId: RIAL_MOCK,
    expectedAdapterVersion: state.adapterVersion ?? '', expectedDatasetBindingId: state.datasetBindingId ?? '',
    expectedMappingRevision: state.mappingRevision,
    mapping: { datasetBindingId: state.datasetBindingId ?? null, adapterVersion: state.adapterVersion, entries, updatedAt: new Date().toISOString() },
  });
  assert.equal(saved.data.success, true, 'mapping save failed: ' + JSON.stringify(saved.data).slice(0, 300));
};

// The catalog list reads a cached vendor snapshot; seeding and cleanup both refresh it so the
// UI never shows stale fixture rows.
const refreshSnapshot = async (token) => {
  const result = await rest(token, { action: 'accounting-import-preview-items-page', connectionId: RIAL_MOCK, search: '', cursor: null, pageSize: 25, refresh: true });
  assert.equal(result.data.success, true, 'snapshot refresh failed: ' + JSON.stringify(result.data).slice(0, 200));
};

const runViewport = async (browser, token, viewport, results) => {
  const stamp = String(Date.now());
  const tag = stamp.slice(-7);
  const runStartedAt = sql('select now()::text');
  const unit = sql(`select id from "${schema}"."_quotationUnit" where "deletedAt" is null and "isActive"=true order by (name='عدد') desc, name limit 1`);
  const fixtures = { itemIds: [], listId: null, versionId: null, codes: [] };
  const before = { mock: mockMd5(), mapping: await getMappings(token), owner: ownerDigest(runStartedAt) };
  const out = { viewport: viewport.label, stamp, gates: {} };
  results.push(out);
  const gate = async (id, fn) => {
    try { out.gates[id] = { status: 'PASS', detail: await fn() }; console.log(`[${viewport.label}] PASS ${id}`); }
    catch (error) {
      await page.screenshot({ path: path.join(outDir, `t09g-${viewport.label}-fail-${id}-${stamp}.png`), fullPage: true }).catch(() => undefined);
      const visible = await page.locator('table, [role="table"], [role="grid"]').last().innerText().then((text) => text.slice(0, 1500)).catch(() => '');
      const boxes = await page.locator('input[type=checkbox]').evaluateAll((nodes) => nodes.map((node) => `${node.getAttribute('aria-label')}|disabled=${node.disabled}|checked=${node.checked}`)).catch(() => []);
      out.gates[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1200), visible, boxes };
      console.error(`[${viewport.label}] FAIL ${id}`, String(error?.message || error).slice(0, 400));
    }
  };

  // Synthetic vendor items, each with a CRM item of the same code, so every row is LINK_SUGGESTED.
  const codeBase = 930000000 + (Number(stamp) % 90000) * 100;
  const make = (group, index, price) => ({
    code: String(codeBase + fixtures.codes.length + 1),
    name: `T09G${group}${tag} ${String(index).padStart(2, '0')}`,
    stock: null, isActive: true, remoteVersion: `t09g-${group.toLowerCase()}-${index}-${tag}`, secondaryName: null,
    sellPriceUnits: price, salesPriceUnits: [],
  });
  const vendor = {
    cancel: [],
    selected: [],
    bulk: [],
  };
  const addVendor = (list, group, count, priceBase) => {
    for (let index = 1; index <= count; index += 1) {
      const item = make(group, index, priceBase + index * 10);
      item.externalItemId = item.code;
      fixtures.codes.push(item.code);
      list.push(item);
    }
  };
  addVendor(vendor.cancel, 'C', 1, 3000);
  addVendor(vendor.selected, 'S', 2, 4000);
  addVendor(vendor.bulk, 'K', 26, 5000);
  const allVendor = [...vendor.cancel, ...vendor.selected, ...vendor.bulk];
  const crmItemByCode = new Map();

  const page = await (await browser.newContext({ storageState: AUTH, locale: 'fa-IR', viewport: { width: viewport.width, height: viewport.height } })).newPage();
  page.setDefaultTimeout(60000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 200)));
  const shot = (name) => page.screenshot({ path: path.join(outDir, `t09g-${viewport.label}-${name}-${stamp}.png`) }).catch(() => undefined);
  const assertLocal = () => assert.equal(new URL(page.url()).origin, ORIGIN, 'left localhost: ' + page.url());
  // Remote-rendered controls do not always pass Playwright's actionability probe; click the
  // element's centre like a user would.
  const centerClick = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 60000 });
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    const box = await locator.boundingBox();
    assert.ok(box, 'no bounding box for click target');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const waitFor = async (predicate, label, timeout = 60000) => {
    const started = Date.now();
    for (;;) {
      if (await predicate()) return;
      if (Date.now() - started > timeout) throw new Error('timeout: ' + label);
      await page.waitForTimeout(400);
    }
  };
  const linkCount = (codes) => Number(sql(`select count(*) from "${schema}"."_accountingItemLink" where "connectionId"=${lit(RIAL_MOCK)}
      and "externalItemId" = any(array[${codes.map(lit).join(',')}]::text[]) and "deletedAt" is null`));
  const versionPrices = () => sql(`select coalesce(string_agg(i.sku||'='||p."unitPriceExact", ',' order by i.sku), '') from "${schema}"."_price" p
      join "${schema}"."_catalogItem" i on i.id=p."itemId" where p."priceListVersionId"=${lit(fixtures.versionId)} and p."deletedAt" is null`);

  try {
    if (before.mock === 'absent') {
      const dataset = builtInDataset();
      dataset.items = [...dataset.items, ...allVendor];
      sql(`insert into core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
           select gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey)}, ${lit(JSON.stringify(dataset))}::jsonb, type, now(), now()
           from core."keyValuePair" where key like 'acct-mock-catalog:v1:%' limit 1`);
      assert.notEqual(mockMd5(), 'absent', 'fixture vendor row not created');
    } else {
      sql(`update core."keyValuePair" set value=jsonb_set(value,'{items}',(value->'items')||${lit(JSON.stringify(allVendor))}::jsonb) where key=${lit(mockKey)}`);
    }
    for (const item of allVendor) {
      const id = randomUUID();
      sql(`insert into "${schema}"."_catalogItem" (id, name, kind, sku, unit, "unitRecordId", "isActive", position, "basePriceCurrencyCode",
            "createdBySource", "createdByName", "updatedBySource", "updatedByName", "createdAt", "updatedAt")
           values (${lit(id)}::uuid, ${lit(item.name + ' CRM')}, 'PRODUCT', ${lit(item.code)}, 'عدد', ${lit(unit)}::uuid, true, 0, 'IRR',
             'MANUAL', ${lit(FIXTURE_BY)}, 'MANUAL', ${lit(FIXTURE_BY)}, now(), now())`);
      fixtures.itemIds.push(id);
      crmItemByCode.set(item.code, id);
    }
    const created = await graphql(token, `mutation { createPriceList(data: { name: ${JSON.stringify(`T09G UI ${tag}`)}, code: ${JSON.stringify(`TGU${tag}`)},
        currencyCode: "IRR", isDefault: false, isActive: true }) { id } }`);
    fixtures.listId = created.data?.createPriceList?.id;
    assert.ok(isUuid(fixtures.listId), 'fixture list: ' + JSON.stringify(created).slice(0, 200));
    let workspace = await rest(token, { action: 'price-list-workspace', priceListId: fixtures.listId });
    fixtures.versionId = workspace.data?.currentVersionId;
    if (!fixtures.versionId) {
      workspace = await rest(token, { action: 'price-list-version-create', priceListId: fixtures.listId, copyFromVersionId: null, mode: 'empty' });
      fixtures.versionId = workspace.data?.currentVersionId;
    }
    assert.ok(isUuid(fixtures.versionId), 'fixture draft missing');
    const state = await getMappings(token);
    // The dialog requires a draft for every writable destination; owner destinations are left
    // out for the duration of the run so no owner list can be targeted, then restored.
    await saveMappings(token, state, [
      { id: randomUUID(), sourceKind: 'SellPrice', sourcePosition: null, destinationKind: 'PRICE_LIST', priceListId: fixtures.listId, label: `T09G UI ${tag}` },
    ]);
    await refreshSnapshot(token);

    await gate('G04-widget-frames', async () => {
      const measure = async (url, selector) => {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        assertLocal();
        await page.locator(selector).first().waitFor({ state: 'visible', timeout: 90000 });
        await page.waitForTimeout(1500);
        return page.evaluate((css) => {
          const start = document.querySelector(css);
          const widget = start.closest('.widget');
          const chain = [];
          for (let node = start; node && node !== widget.parentElement; node = node.parentElement) {
            const style = getComputedStyle(node);
            chain.push({ tag: node.tagName, className: String(node.className).slice(0, 40), border: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth], radius: style.borderRadius });
          }
          return { widgetId: widget.getAttribute('data-testid'), chain };
        }, selector);
      };
      const pricing = await measure(PRICE_LIST_PAGE, '[data-testid="price-list-members-panel"]');
      await shot('g04-pricing');
      const accounting = await measure(ACCOUNTING_PAGE, '.acct-root');
      await shot('g04-accounting');
      const px = (value) => Number.parseFloat(value) || 0;
      const bordered = (entry) => entry.border.some((side) => px(side) >= 0.5);
      assert.ok(!pricing.chain.some(bordered), 'pricing widget on the price-list page must be unframed: ' + JSON.stringify(pricing.chain));
      const accountingFrames = accounting.chain.filter(bordered);
      assert.ok(accountingFrames.length >= 1, 'non-pricing widget lost its frame: ' + JSON.stringify(accounting.chain));
      return { pricing: { widgetId: pricing.widgetId, borderedAncestors: 0 }, accounting: { widgetId: accounting.widgetId, borderedAncestors: accountingFrames.map((entry) => ({ className: entry.className, border: entry.border, radius: entry.radius })) } };
    });

    // Open the catalog tab of the accounting page and search the fixture token.
    const openCatalog = async (token) => {
      await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 120000 });
      assertLocal();
      const tab = page.locator('.acct-rail button').filter({ hasText: 'کالاها' }).first();
      await tab.waitFor({ state: 'visible', timeout: 90000 });
      await centerClick(tab);
      const field = page.getByPlaceholder('نام یا کد کالا').first();
      await field.waitFor({ state: 'visible', timeout: 90000 });
      await centerClick(field);
      await page.keyboard.press('Control+A');
      await page.keyboard.type(token, { delay: 15 });
      await centerClick(page.getByRole('button', { name: 'جست‌وجو', exact: true }).first());
      await waitFor(async () => (await page.locator('input[type=checkbox][aria-label^="انتخاب T09G"]').count()) > 0, 'fixture rows for ' + token, 90000);
    };
    const rowBox = (name) => page.locator(`input[type=checkbox][aria-label="انتخاب ${name}"]`).first();
    const openPriceDialog = async (count) => {
      await centerClick(page.getByRole('button', { name: `دریافت از حسابداری (${toPersianDigits(count)})` }).first());
      const mode = page.getByRole('dialog', { name: 'دریافت کالا از حسابداری' });
      await mode.waitFor({state:'visible'});
      await centerClick(mode.getByRole('button',{name:'ادامه',exact:true}));
      const dialog = page.getByRole('dialog',{name:'دریافت اطلاعات و قیمت کالاها'});
      await dialog.waitFor({ state: 'visible' });
      return dialog;
    };
    const chooseDraft = async (dialog) => {
      const select = dialog.locator('select').first();
      await select.waitFor({ state: 'visible' });
      await select.selectOption(fixtures.versionId);
    };
    const confirmModal = () => page.getByRole('dialog',{name:'بررسی تغییرات قیمت'});

    await gate('G37-cancel-zero-writes', async () => {
      await openCatalog(`T09GC${tag}`);
      const name = vendor.cancel[0].name;
      const pricesBefore = versionPrices();
      await centerClick(rowBox(name));
      let dialog = await openPriceDialog(1);
      await shot('g37-dialog');
      await centerClick(dialog.getByRole('button', { name: 'انصراف', exact: true }));
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(linkCount([vendor.cancel[0].code]), 0, 'dialog cancel wrote a link');
      assert.equal(versionPrices(), pricesBefore, 'dialog cancel wrote a price');
      dialog = await openPriceDialog(1);
      await chooseDraft(dialog);
      await centerClick(dialog.getByRole('button', { name: 'پیش‌نمایش انتقال', exact: true }));
      const modal = confirmModal();
      await modal.waitFor({ state: 'visible' });
      const modalText = await modal.innerText();
      assert.match(modalText, /تغییرات قیمت\s*۱/);
      await shot('g37-confirm');
      await centerClick(modal.getByRole('button', { name: /^(انصراف|لغو|Cancel)$/ }).first());
      await modal.waitFor({ state: 'hidden' });
      await page.waitForTimeout(2500);
      assert.equal(linkCount([vendor.cancel[0].code]), 0, 'confirmation cancel wrote a link');
      assert.equal(versionPrices(), pricesBefore, 'confirmation cancel wrote a price');
      return { dialogCancel: 'zero writes', confirmationCancel: 'zero writes', preview: modalText.slice(0, 200) };
    });

    await gate('G50-selected-transfer', async () => {
      await openCatalog(`T09GS${tag}`);
      for (const item of vendor.selected) await centerClick(rowBox(item.name));
      const dialog = await openPriceDialog(vendor.selected.length);
      await chooseDraft(dialog);
      await centerClick(dialog.getByRole('button', { name: 'پیش‌نمایش انتقال', exact: true }));
      const modal = confirmModal();
      await modal.waitFor({ state: 'visible' });
      await centerClick(modal.getByRole('button', { name: 'تأیید و دریافت', exact: true }).first());
      await waitFor(async () => linkCount(vendor.selected.map((item) => item.code)) === vendor.selected.length, 'selected links');
      await page.waitForTimeout(1500);
      await shot('g50-selected-done');
      const expected = vendor.selected.map((item) => `${item.code}=${item.sellPriceUnits}.000000`).sort().join(',');
      assert.equal(versionPrices(), expected, 'selected transfer prices differ');
      for (const item of vendor.selected) {
        assert.equal(sql(`select "itemId"::text from "${schema}"."_accountingItemLink" where "connectionId"=${lit(RIAL_MOCK)} and "externalItemId"=${lit(item.code)} and "deletedAt" is null`), crmItemByCode.get(item.code), 'linked to the wrong CRM item');
      }
      return { links: vendor.selected.length, prices: expected };
    });

    await gate('G39-G50-page-bulk-multibatch-partial', async () => {
      await openCatalog(`T09GK${tag}`);
      const header = page.locator('input[type=checkbox][aria-label="انتخاب همه کالاهای مجاز این صفحه"]').first();
      await centerClick(header);
      const firstPage = await page.locator('input[type=checkbox][aria-label^="انتخاب T09GK"]').evaluateAll((boxes) => boxes.filter((box) => box.checked).map((box) => box.getAttribute('aria-label').replace('انتخاب ', '')));
      assert.equal(firstPage.length, 25, 'page select did not select a full page: ' + firstPage.length);
      // A numbered vendor list is paged by the host-native pager; a cursor list by the component.
      const nativeNext = page.getByRole('button', { name: 'صفحه بعدی', exact: true }).first();
      await centerClick((await nativeNext.count()) > 0 ? nativeNext : page.getByRole('button', { name: 'بعدی', exact: true }).first());
      await waitFor(async () => (await page.locator('input[type=checkbox][aria-label^="انتخاب T09GK"]').count()) === 1, 'second page');
      const lastName = (await page.locator('input[type=checkbox][aria-label^="انتخاب T09GK"]').first().getAttribute('aria-label')).replace('انتخاب ', '');
      assert.ok(!firstPage.includes(lastName));
      await centerClick(rowBox(lastName));
      const dialog = await openPriceDialog(26);
      await chooseDraft(dialog);
      await centerClick(dialog.getByRole('button', { name: 'پیش‌نمایش انتقال', exact: true }));
      const modal = confirmModal();
      await modal.waitFor({ state: 'visible' });
      const preview = await modal.innerText();
      assert.match(preview, /تعداد انتخاب‌شده: ۲۶/);
      assert.match(preview, /تغییرات قیمت\s*۲۶/);
      // Between the reviewed preview and the write, the CRM target of the 26th item is retired,
      // so the second batch must be refused while the first batch stays committed.
      const lastItem = vendor.bulk.find((item) => item.name === lastName);
      sql(`update "${schema}"."_catalogItem" set "deletedAt"=now() where id=${lit(crmItemByCode.get(lastItem.code))}`);
      await centerClick(modal.getByRole('button', { name: 'تأیید و دریافت', exact: true }).first());
      const alert = page.getByText('دسته قبلاً ثبت شده و بازگردانی نشده است', { exact: false }).first();
      await alert.waitFor({ state: 'visible', timeout: 90000 });
      const alertText = await alert.innerText();
      await shot('g39-partial');
      assert.match(alertText, /۱ دسته قبلاً ثبت شده و بازگردانی نشده است/);
      const committedCodes = vendor.bulk.filter((item) => item.name !== lastName).map((item) => item.code);
      assert.equal(linkCount(committedCodes), 25, 'first batch links missing');
      assert.equal(linkCount([lastItem.code]), 0, 'refused batch wrote a link');
      const bulkPrices = versionPrices().split(',').filter((entry) => vendor.bulk.some((item) => entry.startsWith(item.code + '=')));
      assert.equal(bulkPrices.length, 25, 'first batch prices missing');
      for (const item of vendor.bulk.filter((row) => row.name !== lastName)) {
        assert.ok(bulkPrices.includes(`${item.code}=${item.sellPriceUnits}.000000`), 'price mismatch for ' + item.code);
      }
      return { selected: 26, batches: 2, committedBatch: 25, refusedBatch: 1, message: alertText.slice(0, 300) };
    });
    out.pageErrors = pageErrors;
  } finally {
    await page.context().close().catch(() => undefined);
    const cleanup = {};
    try {
      const state = await getMappings(token);
      await saveMappings(token, state, entriesOf(before.mapping));
    } catch (error) { cleanup.mappingError = String(error?.message || error); }
    if (before.mock === 'absent') {
      sql(`delete from core."keyValuePair" where key=${lit(mockKey)}`);
    } else {
      sql(`update core."keyValuePair" set value=jsonb_set(value,'{items}',coalesce((select jsonb_agg(i order by o) from jsonb_array_elements(value->'items') with ordinality as e(i,o)
          where not (i->>'code' = any(array[${fixtures.codes.map(lit).join(',')}]))),'[]'::jsonb)) where key=${lit(mockKey)}`);
    }
    const ids = fixtures.itemIds.map(lit).join(',');
    if (ids) {
      sql(`delete from "${schema}"."_accountingSyncOperation" where "internalEntityId" in (${ids})`);
      sql(`delete from "${schema}"."_price" where "itemId" in (${ids})`);
      sql(`delete from "${schema}"."_accountingItemLink" where "itemId" in (${ids})`);
      cleanup.items = sql(`delete from "${schema}"."_catalogItem" where id in (${ids}) returning id`).split('\n').filter(Boolean).length;
    }
    if (isUuid(fixtures.versionId)) {
      sql(`delete from "${schema}"."_price" where "priceListVersionId"=${lit(fixtures.versionId)}`);
      sql(`update "${schema}"."_priceListVersion" set "deletedAt"=now() where id=${lit(fixtures.versionId)}`);
    }
    if (isUuid(fixtures.listId)) sql(`update "${schema}"."_priceList" set "deletedAt"=now() where id=${lit(fixtures.listId)}`);
    await refreshSnapshot(token).catch((error) => { cleanup.snapshotError = String(error?.message || error); });
    const after = { mock: mockMd5(), mappingEntries: entriesOf(await getMappings(token)).length, owner: ownerDigest(runStartedAt) };
    out.preservation = { mockBefore: before.mock, mockAfter: after.mock, mappingEntriesBefore: entriesOf(before.mapping).length, mappingEntriesAfter: after.mappingEntries, ownerBefore: before.owner, ownerAfter: after.owner, cleanup };
    const ok = after.mock === before.mock && after.mappingEntries === entriesOf(before.mapping).length && after.owner === before.owner && !cleanup.mappingError;
    out.gates.PRESERVATION = ok ? { status: 'PASS', detail: out.preservation } : { status: 'FAIL', detail: out.preservation };
    console.log(`[${viewport.label}] ${ok ? 'PASS' : 'FAIL'} PRESERVATION`);
  }
};

(async () => {
  assert.ok(fs.existsSync(AUTH), 'auth state missing — run crm129-login-3001.cjs first');
  const token = await mint('pilot.a@local.test', 'PilotPass123!');
  const browser = await chromium.launch({ headless: true, channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge' });
  const results = [];
  try {
    for (const viewport of VIEWPORTS) await runViewport(browser, token, viewport, results);
  } finally {
    await browser.close();
  }
  const stamp = String(Date.now());
  fs.writeFileSync(path.join(outDir, `t09-gap-closure-browser-${stamp}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(outDir, 't09-gap-closure-browser-latest.json'), JSON.stringify(results, null, 2));
  const failed = results.flatMap((run) => Object.entries(run.gates).filter(([, value]) => value.status !== 'PASS').map(([key]) => `${run.viewport}:${key}`));
  if (failed.length) { console.error('BROWSER_GAP_FAIL', failed.join(',')); process.exit(1); }
  console.log('T09_GAP_CLOSURE_BROWSER_OK');
  process.exit(0);
})().catch((error) => { console.error('T09_GAP_BROWSER_CRASH', String(error?.stack || error).slice(0, 1500)); process.exit(1); });

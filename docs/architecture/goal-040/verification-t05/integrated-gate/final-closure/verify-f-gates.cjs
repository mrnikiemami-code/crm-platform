// CRM-G040-T05 targeted F01–F08 closure. Evidence only; no product source edits.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const OUT = __dirname;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const EXPECTED_HEAD = '7eba0228a49140bd415a62e29d2c07b0f6273256';
const EXPECTED_IMAGE = 'twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c';
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH =
  process.env.CRM129_LIMITED_AUTH_STATE ||
  path.join(os.tmpdir(), 'crm129-limited-auth.json');
const PRESERVE_SCRIPT = path.resolve(__dirname, '..', '..', 'capture-preservation-digests.cjs');
const PRIOR_RESULTS = path.resolve(__dirname, '..', 'resume', 'results.json');
const STAMP = `T05C-${Date.now()}`;

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

const results = [];
const fixtureIds = {
  priceListIds: [],
  priceIds: [],
  catalogItemIds: [],
  currencyIds: [],
};
const evidence = {
  startedAt: new Date().toISOString(),
  stamp: STAMP,
  head: null,
  image: null,
  revision: null,
  previewUrl: BASE,
  sdk: null,
  typecheck: null,
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  const text =
    typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 1200);
  console.log(`${status} ${id} :: ${text}`);
};

const runSql = (sql) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'twenty-db-1',
      'psql',
      '-U',
      'postgres',
      '-d',
      'default',
      '-v',
      'ON_ERROR_STOP=1',
      '-t',
      '-A',
    ],
    { input: sql, encoding: 'utf8' },
  ).trim();

const softDelete = (table, ids) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return { requested: 0, remainingActive: '0' };
  const list = unique.map((id) => `'${id}'`).join(',');
  runSql(
    `update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null;`,
  );
  const remaining = runSql(
    `select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`,
  );
  return { requested: unique.length, remainingActive: remaining };
};

const gqlLiteral = (value) => {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(gqlLiteral).join(', ')}]`;
  if (typeof value === 'object') {
    return `{${Object.entries(value)
      .map(([key, entry]) => `${key}: ${gqlLiteral(entry)}`)
      .join(', ')}}`;
  }
  throw new Error(`unsupported ${typeof value}`);
};

const errorText = (json) =>
  (json?.errors || []).map((entry) => entry.message || '').join(' | ');

const mintApplicationToken = async () => {
  const response = await fetch(`${apiBase}/metadata`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remote.apiKey}`,
    },
    body: JSON.stringify({
      query: `mutation($applicationId:UUID!){
        generateApplicationToken(applicationId:$applicationId){
          applicationAccessToken{token}
        }
      }`,
      variables: { applicationId: APPLICATION_ID },
    }),
  });
  const json = await response.json();
  const token =
    json?.data?.generateApplicationToken?.applicationAccessToken?.token || null;
  if (!token) throw new Error('mint app token failed');
  return token;
};

const measurePanel = async (page) =>
  page.evaluate(() => {
    const panel = document.querySelector('[data-testid="price-list-members-panel"]');
    if (!panel) return null;
    const host =
      panel.closest('[class*="CommandMenu"]') ||
      panel.closest('[role="dialog"]') ||
      panel.parentElement;
    const rect = panel.getBoundingClientRect();
    const hostRect = host ? host.getBoundingClientRect() : null;
    const controls = [...panel.querySelectorAll('button,input')].slice(0, 12).map((el) => {
      const box = el.getBoundingClientRect();
      return {
        tag: el.tagName,
        text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
        left: box.left,
        right: box.right,
        width: box.width,
        overflowX: el.scrollWidth > el.clientWidth + 1,
      };
    });
    return {
      present: true,
      dir: panel.getAttribute('dir'),
      lang: panel.getAttribute('lang'),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      panel: {
        left: rect.left,
        right: rect.right,
        width: rect.width,
        clientWidth: panel.clientWidth,
        scrollWidth: panel.scrollWidth,
        clipped: panel.scrollWidth > panel.clientWidth + 2,
        outsideViewport:
          rect.left < -1 || rect.right > window.innerWidth + 1,
      },
      host: hostRect
        ? {
            left: hostRect.left,
            right: hostRect.right,
            width: hostRect.width,
            clientWidth: host.clientWidth,
            scrollWidth: host.scrollWidth,
            clipped: host.scrollWidth > host.clientWidth + 2,
            outsideViewport:
              hostRect.left < -1 || hostRect.right > window.innerWidth + 1,
          }
        : null,
      controls,
      textSample: (panel.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
      hasPicker: Boolean(
        document.querySelector('[data-testid="price-list-candidate-picker"]'),
      ),
      hasEditor: Boolean(
        document.querySelector('[data-testid="price-list-member-editor"]'),
      ),
      hasRows: Boolean(
        document.querySelector('[data-testid="price-list-member-rows"]'),
      ),
    };
  });

const openMembersPanel = async (page, listLabel) => {
  await page.goto(`${BASE}/objects/priceLists`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    (label) => (document.body?.innerText || '').includes(label),
    listLabel,
    { timeout: 90000 },
  );
  // Select the row via the name cell offset (single selection), then activate the
  // visible contextual command without force-click.
  const label = page.getByText(listLabel, { exact: false }).first();
  const box = await label.boundingBox();
  if (!box) return { clicked: false, clickPath: null, visible: false, reason: 'label-box-missing' };
  await page.mouse.click(box.x + box.width + 20, box.y + box.height / 2);
  await page.waitForTimeout(1000);
  const handles = page.locator('text=مدیریت قیمت‌ها');
  const count = await handles.count();
  let clicked = false;
  let clickPath = null;
  for (let i = 0; i < count; i++) {
    const handle = handles.nth(i);
    const visibleHandle = await handle.isVisible().catch(() => false);
    const bounds = await handle.boundingBox().catch(() => null);
    if (!visibleHandle || !bounds || bounds.y < 0) continue;
    await handle.click({ timeout: 8000 });
    clicked = true;
    clickPath = `visible-label-${i}`;
    break;
  }
  await page
    .getByTestId('price-list-members-panel')
    .waitFor({ state: 'visible', timeout: 30000 })
    .catch(() => null);
  const visible = await page.getByTestId('price-list-members-panel').isVisible().catch(() => false);
  return { clicked, clickPath, visible, commandCount: count };
};

const main = async () => {
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  evidence.image = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}}'],
    { encoding: 'utf8' },
  ).trim();
  evidence.revision = evidence.image.replace(/^.*:/, '');
  evidence.typecheck = {
    front: fs
      .readFileSync(path.join(OUT, 'typecheck-front.log'), 'utf8')
      .includes('FRONT_TYPECHECK=PASS'),
    quotation: fs
      .readFileSync(path.join(OUT, 'typecheck-quotation.log'), 'utf8')
      .includes('QUOTATION_TYPECHECK=PASS'),
  };
  evidence.sdk = {
    planSafe: fs
      .readFileSync(path.join(OUT, 'sdk-plan.log'), 'utf8')
      .includes('Plan: 0 to add, 1 to change, 0 to destroy.'),
    applySynced: fs
      .readFileSync(path.join(OUT, 'sdk-plan-after-apply.log'), 'utf8')
      .includes('No changes. Twenty metadata matches your manifest.'),
    apiClientWarning: fs
      .readFileSync(path.join(OUT, 'sdk-apply.log'), 'utf8')
      .includes('applicationCoreGraphqlSchema'),
  };

  if (evidence.head !== EXPECTED_HEAD) {
    throw new Error(`HEAD mismatch ${evidence.head}`);
  }
  if (evidence.image !== EXPECTED_IMAGE) {
    throw new Error(`Image mismatch ${evidence.image}`);
  }

  const prior = JSON.parse(fs.readFileSync(PRIOR_RESULTS, 'utf8'));
  const recordedFixtureIds = [
    ...(prior.evidence?.fixtureIds?.priceListIds || []),
    ...(prior.evidence?.fixtureIds?.priceIds || []),
    ...(prior.evidence?.fixtureIds?.catalogItemIds || []),
    '0f0841dd-d118-4a42-941e-ced729ef31b7',
  ];
  const uniqueRecorded = [...new Set(recordedFixtureIds)];

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1000);

  const sessionGql = async (query) => {
    const response = await page.evaluate(async (body) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return JSON.parse(await res.text());
    }, { query });
    return response;
  };
  const sessionAction = async (body) => {
    const response = await page.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return JSON.parse(await res.text());
    }, body);
    return response;
  };

  // Temporary active USD + inactive currency fixtures (cleaned later).
  const usdCurrencyId = runSql('select gen_random_uuid();');
  const inactiveCurrencyId = runSql('select gen_random_uuid();');
  const inactiveCurrencyCode = runSql(
    `select candidate from unnest(array['XUA','XBA','XBB','XBC','XBD']) as candidate
      where not exists (select 1 from "${SCHEMA}"."_quotationCurrency" where code=candidate and "deletedAt" is null) limit 1;`,
  );
  runSql(
    `insert into "${SCHEMA}"."_quotationCurrency"
      (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
       "createdBySource", "createdByName", "createdByContext",
       "updatedBySource", "updatedByName", "updatedByContext")
     values
      ('${usdCurrencyId}', '${STAMP}-USD', 'USD', true, false, now(), now(), 97,
       'MANUAL', 'T05C', '{}', 'MANUAL', 'T05C', '{}'),
      ('${inactiveCurrencyId}', '${STAMP}-INACTIVE-CUR', '${inactiveCurrencyCode}', false, false, now(), now(), 96,
       'MANUAL', 'T05C', '{}', 'MANUAL', 'T05C', '{}');`,
  );
  fixtureIds.currencyIds.push(usdCurrencyId, inactiveCurrencyId);

  // -------- F02 native create / edit / reopen --------
  const createList = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-USD-LIST`)}, code: ${gqlLiteral(`${STAMP}-USD`)}, currencyCode: "USD", isActive: true, isDefault: false }) { id name code currencyCode isActive } }`,
  );
  const listId = createList?.data?.createPriceList?.id || null;
  if (listId) fixtureIds.priceListIds.push(listId);
  const rename = listId
    ? await sessionGql(
        `mutation { updatePriceList(id: ${gqlLiteral(listId)}, data:{ name: ${gqlLiteral(`${STAMP}-USD-LIST-EDITED`)} }) { id name code currencyCode isActive } }`,
      )
    : null;
  const reopen = listId
    ? await sessionGql(
        `query { priceList(filter:{ id: { eq: ${gqlLiteral(listId)} } }) { id name code currencyCode isActive } }`,
      )
    : null;
  const reopenRow = reopen?.data?.priceList;
  const f02 =
    Boolean(listId) &&
    rename?.data?.updatePriceList?.name === `${STAMP}-USD-LIST-EDITED` &&
    reopenRow?.id === listId &&
    reopenRow?.code === `${STAMP}-USD` &&
    reopenRow?.currencyCode === 'USD' &&
    reopenRow?.isActive === true &&
    reopenRow?.name === `${STAMP}-USD-LIST-EDITED`;
  record('F02', f02 ? 'PASS' : 'FAIL', {
    create: createList?.data?.createPriceList || errorText(createList),
    rename: rename?.data?.updatePriceList || errorText(rename),
    reopen: reopenRow || errorText(reopen),
  });

  const item = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-کالا AB-120/7`)}, sku: "AB-120/7", kind: PRODUCT, isActive: true }) { id name sku } }`,
  );
  const itemId = item?.data?.createCatalogItem?.id || null;
  if (itemId) fixtureIds.catalogItemIds.push(itemId);

  const listB = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-IRR-B`)}, code: ${gqlLiteral(`${STAMP}-IRB`)}, currencyCode: "IRR", isActive: true, isDefault: false }) { id } }`,
  );
  const listBId = listB?.data?.createPriceList?.id || null;
  if (listBId) fixtureIds.priceListIds.push(listBId);

  // Seed USD member for UI + amount proof
  const saveUsd = listId && itemId
    ? await sessionAction({
        action: 'price-list-member-save',
        priceListId: listId,
        priceId: null,
        itemId,
        unitPriceExact: '12.345678',
        validFrom: '2026-03-21',
        validTo: '2026-03-21',
      })
    : { success: false };
  if (saveUsd?.priceId) fixtureIds.priceIds.push(saveUsd.priceId);

  // -------- F01 RTL panel bounds --------
  let f01Detail = { reason: 'panel not opened' };
  let panelOpen = { visible: false };
  if (listId) {
    panelOpen = await openMembersPanel(page, `${STAMP}-USD-LIST-EDITED`);
    const measures = {};
    for (const width of [1440, 480, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(700);
      measures[width] = await measurePanel(page);
      await page.screenshot({
        path: path.join(OUT, `f01-panel-${width}.png`),
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const okWidths = [1440, 480, 360].every((width) => {
      const m = measures[width];
      return (
        m &&
        m.present &&
        m.hasRows &&
        m.dir === 'rtl' &&
        !m.panel.clipped &&
        !m.panel.outsideViewport &&
        (!m.host || (!m.host.clipped && !m.host.outsideViewport))
      );
    });
    f01Detail = { panelOpen, measures, screenshots: ['f01-panel-1440.png', 'f01-panel-480.png', 'f01-panel-360.png'] };
    record('F01', panelOpen.visible && okWidths ? 'PASS' : 'FAIL', f01Detail);
  } else {
    record('F01', 'NOT_RUN', { reason: 'list create failed' });
  }

  // -------- F03 picker / search / pagination / add-edit-remove (UI) --------
  let f03Detail = {};
  const addItem = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-ADD-ITEM`)}, sku: ${gqlLiteral(`${STAMP}-ADD`)}, kind: SERVICE, isActive: true }) { id name sku } }`,
  );
  const addItemId = addItem?.data?.createCatalogItem?.id || null;
  if (addItemId) fixtureIds.catalogItemIds.push(addItemId);
  if (panelOpen.visible) {
    await page.getByTestId('price-list-members-panel').getByRole('button', { name: 'افزودن کالا / خدمت' }).click();
    await page.getByTestId('price-list-candidate-picker').waitFor({ state: 'visible', timeout: 15000 });
    const search = page.getByTestId('price-list-candidate-picker').getByLabel('جستجوی کالا یا کد');
    await search.fill(`${STAMP}-ADD`);
    await search.press('Enter');
    await page.waitForTimeout(1500);
    const pickerText = await page.getByTestId('price-list-candidate-picker').innerText();
    const pager = page.getByTestId('price-list-candidate-picker').getByRole('navigation', { name: 'صفحه‌بندی قیمت‌ها' });
    const hasPager = (await pager.count()) > 0;
    let paged = false;
    if (hasPager) {
      const next = pager.getByRole('button', { name: 'بعدی' });
      if (await next.isEnabled().catch(() => false)) {
        await next.click();
        await page.waitForTimeout(1000);
        paged = true;
        await pager.getByRole('button', { name: 'قبلی' }).click().catch(() => null);
        await page.waitForTimeout(800);
      }
    }
    // Broad empty search to exercise pager pages when catalog is large
    if (!paged) {
      await search.fill('');
      await search.press('Enter');
      await page.waitForTimeout(1200);
      const next = pager.getByRole('button', { name: 'بعدی' });
      if (await next.isEnabled().catch(() => false)) {
        await next.click();
        await page.waitForTimeout(1000);
        paged = true;
        await pager.getByRole('button', { name: 'قبلی' }).click().catch(() => null);
        await page.waitForTimeout(600);
      }
      await search.fill(`${STAMP}-ADD`);
      await search.press('Enter');
      await page.waitForTimeout(1200);
    }
    const selectBtn = page.getByTestId('price-list-candidate-picker').getByRole('button', { name: 'انتخاب' }).first();
    await selectBtn.click();
    await page.getByTestId('price-list-member-editor').waitFor({ state: 'visible', timeout: 15000 });
    const amount = page.getByTestId('price-list-member-editor').getByLabel('مبلغ قیمت');
    await amount.click();
    await amount.fill('98.765432');
    // Leave dates empty (null range) for first price on this item.
    await page.getByTestId('price-list-member-editor').getByRole('button', { name: 'ذخیره قیمت' }).click();
    await page.waitForTimeout(2500);
    const saveAlert = await page
      .getByTestId('price-list-members-panel')
      .locator('[role="alert"]')
      .innerText()
      .catch(() => null);
    const membersAfterAdd = await sessionAction({
      action: 'price-list-members-page',
      priceListId: listId,
      page: 1,
    });
    const added = (membersAfterAdd?.rows || []).find((row) => row.itemId === addItemId);
    if (added?.id) fixtureIds.priceIds.push(added.id);

    // Edit only the newly added SERVICE row (matched by its SKU), not the USD seed.
    let editedAmount = null;
    if (added?.id) {
      const editAdded = page
        .getByTestId('price-list-member-rows')
        .locator('.plm-row.plm-member')
        .filter({ hasText: `${STAMP}-ADD` })
        .getByRole('button', { name: 'ویرایش' });
      if ((await editAdded.count()) > 0) {
        await editAdded.first().click();
        await page.getByTestId('price-list-member-editor').waitFor({ state: 'visible', timeout: 10000 });
        const editAmount = page.getByTestId('price-list-member-editor').getByLabel('مبلغ قیمت');
        await editAmount.fill('97.000001');
        await page.getByTestId('price-list-member-editor').getByRole('button', { name: 'ذخیره قیمت' }).click();
        await page.waitForTimeout(2000);
        editedAmount = runSql(
          `select "unitPriceExact" from "${SCHEMA}"."_price" where id='${added.id}' and "deletedAt" is null`,
        );
      }
    }

    const rowsVisible = await page.getByTestId('price-list-member-rows').isVisible();
    const dbAmount = added?.id
      ? runSql(
          `select "unitPriceExact" from "${SCHEMA}"."_price" where id='${added.id}' and "deletedAt" is null`,
        )
      : null;
    const seedIntact = saveUsd?.priceId
      ? runSql(
          `select "unitPriceExact" from "${SCHEMA}"."_price" where id='${saveUsd.priceId}' and "deletedAt" is null`,
        )
      : null;
    f03Detail = {
      pickerText: pickerText.replace(/\s+/g, ' ').slice(0, 300),
      hasPager,
      paged,
      added,
      dbAmount,
      editedAmount,
      seedIntact,
      saveAlert,
      rowsVisible,
      searchHit: pickerText.includes(`${STAMP}-ADD`) || pickerText.includes('AB-120/7'),
    };
    const f03 =
      rowsVisible &&
      f03Detail.searchHit &&
      Boolean(added?.id) &&
      editedAmount === '97.000001' &&
      seedIntact === '12.345678';
    record('F03', f03 ? 'PASS' : 'FAIL', f03Detail);
  } else {
    record('F03', 'NOT_RUN', { reason: 'panel not visible' });
  }

  // -------- F04 persian digits / USD exact / Jalali / date clear --------
  let f04Detail = {};
  if (panelOpen.visible && saveUsd?.priceId) {
    // Re-assert seed exact amount + dates via membership API, then prove UI presentation/clear.
    const membersFresh = await sessionAction({
      action: 'price-list-members-page',
      priceListId: listId,
      page: 1,
    });
    const seedRow = (membersFresh?.rows || []).find((row) => row.id === saveUsd.priceId);
    const restoreSeed = await sessionAction({
      action: 'price-list-member-save',
      priceListId: listId,
      priceId: saveUsd.priceId,
      expectedVersion: seedRow?.version,
      itemId,
      unitPriceExact: '12.345678',
      validFrom: '2026-03-21',
      validTo: '2026-03-21',
    });
    await page.getByTestId('price-list-members-panel').getByRole('button', { name: 'بارگذاری مجدد' }).click();
    await page.waitForTimeout(1500);
    const panelText = await page.getByTestId('price-list-members-panel').innerText();
    const hasPersian = /[۰-۹]/.test(panelText);
    const hasUsdAmount = /۱۲[٫.]۳۴۵۶۷۸/.test(panelText);
    const hasJalali = /۱۴۰[۰-۹]/.test(panelText);
    const seedRowEdit = page
      .getByTestId('price-list-member-rows')
      .locator('.plm-row.plm-member')
      .filter({ hasText: '۱۲٫۳۴۵۶۷۸' })
      .getByRole('button', { name: 'ویرایش' })
      .first();
    await seedRowEdit.click();
    await page.getByTestId('price-list-member-editor').waitFor({ state: 'visible', timeout: 10000 });
    const readDateLabels = async () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-testid="price-list-member-editor"] .qd-native-date > button[aria-label]')].map(
          (el) => ({
            aria: el.getAttribute('aria-label'),
            text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
          }),
        ),
      );
    const beforeClear = await readDateLabels();
    const clearDate = async (ariaLabel) => {
      await page
        .getByTestId('price-list-member-editor')
        .getByRole('button', { name: ariaLabel })
        .click();
      await page.waitForTimeout(600);
      const clearCandidates = [
        page.getByText('Clear', { exact: true }),
        page.getByText('پاک کردن', { exact: true }),
        page.getByText('پاکسازی', { exact: true }),
      ];
      let cleared = false;
      for (const locator of clearCandidates) {
        const count = await locator.count();
        for (let i = 0; i < count; i++) {
          const handle = locator.nth(i);
          if (await handle.isVisible().catch(() => false)) {
            await handle.click();
            cleared = true;
            break;
          }
        }
        if (cleared) break;
      }
      await page.waitForTimeout(500);
      return cleared;
    };
    const clearedTo = await clearDate('معتبر تا');
    const afterClearTo = await readDateLabels();
    const clearedFrom = await clearDate('معتبر از');
    const afterClearBoth = await readDateLabels();
    await page.getByTestId('price-list-member-editor').getByLabel('مبلغ قیمت').focus();
    await page.keyboard.press('Tab');
    await page.getByTestId('price-list-member-editor').getByRole('button', { name: 'انصراف' }).click();
    const dbExact = runSql(
      `select "unitPriceExact" from "${SCHEMA}"."_price" where id='${saveUsd.priceId}'`,
    );
    const toCleared = (afterClearTo || []).some(
      (entry) => entry.aria === 'معتبر تا' && /انتخاب تاریخ/.test(entry.text),
    );
    const fromStillSetAfterToClear = (afterClearTo || []).some(
      (entry) => entry.aria === 'معتبر از' && !/انتخاب تاریخ/.test(entry.text),
    );
    const bothCleared = (afterClearBoth || [])
      .filter((entry) => entry.aria === 'معتبر از' || entry.aria === 'معتبر تا')
      .every((entry) => /انتخاب تاریخ/.test(entry.text));
    f04Detail = {
      restoreSeed,
      hasPersian,
      hasUsdAmount,
      hasJalali,
      beforeClear,
      afterClearTo,
      afterClearBoth,
      clearedTo,
      clearedFrom,
      toCleared,
      fromStillSetAfterToClear,
      bothCleared,
      dbExact,
      panelSnippet: panelText.replace(/\s+/g, ' ').slice(0, 400),
    };
    const f04 =
      restoreSeed?.success === true &&
      hasPersian &&
      hasUsdAmount &&
      hasJalali &&
      dbExact === '12.345678' &&
      (beforeClear || []).some((entry) => entry.aria === 'معتبر از' && !/انتخاب تاریخ/.test(entry.text)) &&
      toCleared &&
      fromStillSetAfterToClear &&
      bothCleared;
    record('F04', f04 ? 'PASS' : 'FAIL', f04Detail);
  } else {
    record('F04', 'NOT_RUN', { reason: 'panel/seed unavailable' });
  }

  // -------- F05 remaining negatives --------
  const wrongListRemove = saveUsd?.priceId && listBId
    ? await sessionAction({
        action: 'price-list-member-remove',
        priceListId: listBId,
        priceId: saveUsd.priceId,
        expectedVersion: new Date().toISOString(),
      })
    : { success: false, code: 'SKIP' };
  const membersForStale = listId
    ? await sessionAction({ action: 'price-list-members-page', priceListId: listId, page: 1 })
    : null;
  const target = (membersForStale?.rows || []).find((row) => row.id === saveUsd?.priceId);
  const staleDelete = target
    ? await sessionAction({
        action: 'price-list-member-remove',
        priceListId: listId,
        priceId: target.id,
        expectedVersion: '2000-01-01T00:00:00.000Z',
      })
    : { success: false, code: 'SKIP' };
  const inactiveCurrencyCreate = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-BAD-INACT`)}, code: ${gqlLiteral(`${STAMP}-XI`)}, currencyCode: ${gqlLiteral(inactiveCurrencyCode)}, isActive: true, isDefault: false }) { id } }`,
  );
  if (inactiveCurrencyCreate?.data?.createPriceList?.id) {
    fixtureIds.priceListIds.push(inactiveCurrencyCreate.data.createPriceList.id);
  }
  const upsert = await sessionGql(
    `mutation { createPriceLists(data: [{ name: ${gqlLiteral(`${STAMP}-UPS`)}, code: ${gqlLiteral(`${STAMP}-UP`)}, currencyCode: "IRR", isActive: true, isDefault: false }], upsert: true) { id } }`,
  );
  const restore = listId
    ? await sessionGql(`mutation { restorePriceList(id: ${gqlLiteral(listId)}) { id } }`)
    : null;
  const inverse = listId && itemId
    ? await sessionGql(
        `mutation { updateCatalogItem(id: ${gqlLiteral(itemId)}, data:{ prices: [{ create: { priceListId: ${gqlLiteral(listId)}, unitPriceExact: "1.000000" } }] }) { id } }`,
      )
    : null;
  // limited actor read/write if available
  let limitedDetail = { present: fs.existsSync(LIMITED_STATE_PATH) };
  if (fs.existsSync(LIMITED_STATE_PATH)) {
    const limitedBrowser = await chromium.launch({ headless: true, channel: 'msedge' });
    const limitedContext = await limitedBrowser.newContext({
      storageState: LIMITED_STATE_PATH,
      locale: 'fa-IR',
    });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
    const limitedWrite = await limitedPage.evaluate(async (payload) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query: payload }),
      });
      return JSON.parse(await res.text());
    }, `mutation { createPriceList(data:{ name: "${STAMP}-LIM", code: "${STAMP}-LM", currencyCode: "IRR", isActive: true, isDefault: false }) { id } }`);
    if (limitedWrite?.data?.createPriceList?.id) {
      fixtureIds.priceListIds.push(limitedWrite.data.createPriceList.id);
    }
    const limitedRead = listId
      ? await limitedPage.evaluate(async (id) => {
          const res = await fetch('/rest/quotation/actions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              action: 'price-list-members-page',
              priceListId: id,
              page: 1,
            }),
          });
          return JSON.parse(await res.text());
        }, listId)
      : null;
    limitedDetail = {
      present: true,
      writeRefused:
        !limitedWrite?.data?.createPriceList?.id &&
        /permission|forbidden|not authorized/i.test(errorText(limitedWrite) || ''),
      writeErrors: errorText(limitedWrite),
      read: limitedRead,
    };
    await limitedBrowser.close();
  }
  const appToken = await mintApplicationToken();
  const appAction = await fetch(`${apiBase}/rest/quotation/actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${appToken}`,
    },
    body: JSON.stringify({
      action: 'price-list-member-save',
      priceListId: listId,
      priceId: null,
      itemId,
      unitPriceExact: '1.000000',
      validFrom: null,
      validTo: null,
    }),
  }).then((res) => res.json());
  if (appAction?.priceId) fixtureIds.priceIds.push(appAction.priceId);

  const f05 =
    wrongListRemove?.success === false &&
    /PRICE_MEMBER_STALE|PERMISSION_MISSING|FORBIDDEN/i.test(
      String(wrongListRemove?.code || wrongListRemove?.message || ''),
    ) &&
    staleDelete?.success === false &&
    staleDelete?.code === 'PRICE_MEMBER_STALE' &&
    !inactiveCurrencyCreate?.data?.createPriceList?.id &&
    /PRICE_LIST_CURRENCY_INVALID|CURRENCY/i.test(errorText(inactiveCurrencyCreate) || '') &&
    /PRICE_UNSAFE_OPERATION|upsert|Unsafe|forbidden/i.test(
      errorText(upsert) || JSON.stringify(upsert),
    ) &&
    /PRICE_UNSAFE_OPERATION|forbidden|Unsafe/i.test(
      errorText(restore) || JSON.stringify(restore),
    ) &&
    (inverse == null ||
      /PRICE_UNSAFE|FORBIDDEN|permission|relation/i.test(
        errorText(inverse) || JSON.stringify(inverse),
      )) &&
    appAction?.success === false &&
    (limitedDetail.present === false || limitedDetail.writeRefused === true);
  record('F05', f05 ? 'PASS' : 'FAIL', {
    wrongListRemove,
    staleDelete,
    inactiveCurrency: errorText(inactiveCurrencyCreate) || inactiveCurrencyCreate,
    upsert: errorText(upsert) || upsert,
    restore: errorText(restore) || restore,
    inverse: errorText(inverse) || inverse,
    appAction,
    limitedDetail,
  });

  // -------- F06 outstanding concurrency --------
  const page2 = await context.newPage();
  await page2.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page2.waitForTimeout(600);
  const sessionAction2 = async (body) => {
    const response = await page2.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return JSON.parse(await res.text());
    }, body);
    return response;
  };
  const sessionGql2 = async (query) => {
    const response = await page2.evaluate(async (body) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return JSON.parse(await res.text());
    }, { query });
    return response;
  };

  const disjointItem = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-DISJOINT`)}, sku: ${gqlLiteral(`${STAMP}-DJ`)}, kind: PRODUCT, isActive: true }) { id } }`,
  );
  const disjointItemId = disjointItem?.data?.createCatalogItem?.id || null;
  if (disjointItemId) fixtureIds.catalogItemIds.push(disjointItemId);
  const [d1, d2] = await Promise.all([
    sessionAction({
      action: 'price-list-member-save',
      priceListId: listId,
      priceId: null,
      itemId: disjointItemId,
      unitPriceExact: '1.000000',
      validFrom: '2029-01-01',
      validTo: '2029-01-31',
    }),
    sessionAction2({
      action: 'price-list-member-save',
      priceListId: listBId,
      priceId: null,
      itemId: disjointItemId,
      unitPriceExact: '2.000000',
      validFrom: '2029-02-01',
      validTo: '2029-02-28',
    }),
  ]);
  if (d1?.priceId) fixtureIds.priceIds.push(d1.priceId);
  if (d2?.priceId) fixtureIds.priceIds.push(d2.priceId);

  // Native createPrice vs member endpoint race on same list/item/overlap window
  const raceItem = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-RACE`)}, sku: ${gqlLiteral(`${STAMP}-RC`)}, kind: PRODUCT, isActive: true }) { id } }`,
  );
  const raceItemId = raceItem?.data?.createCatalogItem?.id || null;
  if (raceItemId) fixtureIds.catalogItemIds.push(raceItemId);
  const nativeMutation = `mutation { createPrice(data:{ itemId: ${gqlLiteral(raceItemId)}, priceListId: ${gqlLiteral(listBId)}, unitPriceExact: "3.000000", validFrom: "2030-01-01", validTo: "2030-01-31" }) { id unitPriceExact } }`;
  const [nativeRace, memberRace] = await Promise.all([
    sessionGql(nativeMutation),
    sessionAction2({
      action: 'price-list-member-save',
      priceListId: listBId,
      priceId: null,
      itemId: raceItemId,
      unitPriceExact: '4.000000',
      validFrom: '2030-01-01',
      validTo: '2030-01-31',
    }),
  ]);
  const nativeId = nativeRace?.data?.createPrice?.id || null;
  if (nativeId) fixtureIds.priceIds.push(nativeId);
  if (memberRace?.priceId) fixtureIds.priceIds.push(memberRace.priceId);
  const raceAlive = raceItemId
    ? runSql(
        `select count(*) from "${SCHEMA}"."_price" where "itemId"='${raceItemId}' and "priceListId"='${listBId}' and "deletedAt" is null`,
      )
    : '0';

  // Mock/direct writer rollback: overlapping save must refuse with no partial second row.
  const rollbackItem = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-ROLL`)}, sku: ${gqlLiteral(`${STAMP}-RL`)}, kind: PRODUCT, isActive: true }) { id } }`,
  );
  const rollbackItemId = rollbackItem?.data?.createCatalogItem?.id || null;
  if (rollbackItemId) fixtureIds.catalogItemIds.push(rollbackItemId);
  const seedRoll = await sessionAction({
    action: 'price-list-member-save',
    priceListId: listBId,
    priceId: null,
    itemId: rollbackItemId,
    unitPriceExact: '5.000000',
    validFrom: '2031-01-01',
    validTo: '2031-01-31',
  });
  if (seedRoll?.priceId) fixtureIds.priceIds.push(seedRoll.priceId);
  const beforeOverlap = rollbackItemId
    ? runSql(
        `select count(*) from "${SCHEMA}"."_price" where "itemId"='${rollbackItemId}' and "priceListId"='${listBId}' and "deletedAt" is null`,
      )
    : '0';
  // Direct native createPrice as second writer against existing overlapping membership window
  const directOverlap = await sessionGql(
    `mutation { createPrice(data:{ itemId: ${gqlLiteral(rollbackItemId)}, priceListId: ${gqlLiteral(listBId)}, unitPriceExact: "6.000000", validFrom: "2031-01-15", validTo: "2031-01-20" }) { id } }`,
  );
  if (directOverlap?.data?.createPrice?.id) {
    fixtureIds.priceIds.push(directOverlap.data.createPrice.id);
  }
  const memberOverlap = await sessionAction({
    action: 'price-list-member-save',
    priceListId: listBId,
    priceId: null,
    itemId: rollbackItemId,
    unitPriceExact: '7.000000',
    validFrom: '2031-01-10',
    validTo: '2031-01-12',
  });
  if (memberOverlap?.priceId) fixtureIds.priceIds.push(memberOverlap.priceId);
  const rollAlive = rollbackItemId
    ? runSql(
        `select count(*) from "${SCHEMA}"."_price" where "itemId"='${rollbackItemId}' and "priceListId"='${listBId}' and "deletedAt" is null`,
      )
    : '0';
  const nativeRaceOk =
    raceAlive === '1' &&
    ((Boolean(nativeId) ? 1 : 0) + (memberRace?.success === true ? 1 : 0) === 1 ||
      (!nativeId && memberRace?.success === true));
  const rollbackOk =
    seedRoll?.success === true &&
    beforeOverlap === '1' &&
    rollAlive === '1' &&
    !directOverlap?.data?.createPrice?.id &&
    memberOverlap?.success === false;
  const f06 =
    d1?.success === true &&
    d2?.success === true &&
    nativeRaceOk &&
    rollbackOk;
  record('F06', f06 ? 'PASS' : 'FAIL', {
    disjoint: { d1, d2 },
    nativeMemberRace: {
      native: nativeRace?.data?.createPrice || errorText(nativeRace),
      member: memberRace,
      raceAlive,
      nativeRaceOk,
    },
    rollback: {
      seedRoll,
      beforeOverlap,
      directOverlap: directOverlap?.data?.createPrice || errorText(directOverlap),
      memberOverlap,
      rollAlive,
      rollbackOk,
    },
  });

  // -------- F07 confirm cancel + fixture cleanup --------
  let f07Detail = {};
  if (panelOpen.visible) {
    await openMembersPanel(page, `${STAMP}-USD-LIST-EDITED`);
    const removeBtn = page.getByTestId('price-list-member-rows').getByRole('button', { name: 'حذف' }).first();
    const beforeIds = (await sessionAction({
      action: 'price-list-members-page',
      priceListId: listId,
      page: 1,
    }))?.rows?.map((row) => row.id) || [];
    if ((await removeBtn.count()) > 0) {
      await removeBtn.click();
      await page.waitForTimeout(800);
      // Cancel confirmation if modal present
      const cancelCandidates = [
        page.getByRole('button', { name: /انصراف|لغو|Cancel/i }),
        page.getByRole('button', { name: /بستن|Close/i }),
      ];
      let cancelled = false;
      for (const locator of cancelCandidates) {
        if ((await locator.count()) > 0 && (await locator.first().isVisible().catch(() => false))) {
          await locator.first().click();
          cancelled = true;
          break;
        }
      }
      if (!cancelled) {
        await page.keyboard.press('Escape');
        cancelled = true;
      }
      await page.waitForTimeout(1000);
      const afterCancel = await sessionAction({
        action: 'price-list-members-page',
        priceListId: listId,
        page: 1,
      });
      const afterIds = (afterCancel?.rows || []).map((row) => row.id);
      const stillPresent =
        beforeIds.length > 0 && beforeIds.every((id) => afterIds.includes(id));
      f07Detail.cancel = { cancelled, stillPresent, beforeIds, afterIds };
    } else {
      f07Detail.cancel = { cancelled: false, reason: 'no remove button' };
    }
  } else {
    f07Detail.cancel = { cancelled: false, reason: 'panel not visible' };
  }

  await browser.close();

  const cleanup = {
    prices: softDelete('_price', fixtureIds.priceIds),
    priceLists: softDelete('_priceList', fixtureIds.priceListIds),
    catalogItems: softDelete('_catalogItem', fixtureIds.catalogItemIds),
    currencies: softDelete('_quotationCurrency', fixtureIds.currencyIds),
  };

  const allKnown = [...new Set([...uniqueRecorded, ...fixtureIds.priceIds, ...fixtureIds.priceListIds, ...fixtureIds.catalogItemIds])];
  const activeCounts = {
    price: runSql(
      `select count(*) from "${SCHEMA}"."_price" where id in (${allKnown.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null`,
    ),
    priceList: runSql(
      `select count(*) from "${SCHEMA}"."_priceList" where id in (${allKnown.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null`,
    ),
    catalogItem: runSql(
      `select count(*) from "${SCHEMA}"."_catalogItem" where id in (${allKnown.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null`,
    ),
  };
  const recordedActive = runSql(
    `select count(*) from (
       select id from "${SCHEMA}"."_price" where id in (${uniqueRecorded.map((id) => `'${id}'`).join(',')}) and "deletedAt" is null
       union all
       select id from "${SCHEMA}"."_priceList" where id in (${uniqueRecorded.map((id) => `'${id}'`).join(',')}) and "deletedAt" is null
       union all
       select id from "${SCHEMA}"."_catalogItem" where id in (${uniqueRecorded.map((id) => `'${id}'`).join(',')}) and "deletedAt" is null
     ) t`,
  );
  const thisRunActive = runSql(
    `select count(*) from (
       select id from "${SCHEMA}"."_price" where id in (${(fixtureIds.priceIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`)}) and "deletedAt" is null
       union all
       select id from "${SCHEMA}"."_priceList" where id in (${(fixtureIds.priceListIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`)}) and "deletedAt" is null
       union all
       select id from "${SCHEMA}"."_catalogItem" where id in (${(fixtureIds.catalogItemIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`)}) and "deletedAt" is null
       union all
       select id from "${SCHEMA}"."_quotationCurrency" where id in (${(fixtureIds.currencyIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`)}) and "deletedAt" is null
     ) t`,
  );

  f07Detail.cleanup = cleanup;
  f07Detail.recordedActive = recordedActive;
  f07Detail.thisRunActive = thisRunActive;
  f07Detail.recordedCount = uniqueRecorded.length;
  const f07 =
    f07Detail.cancel?.stillPresent === true &&
    recordedActive === '0' &&
    thisRunActive === '0';
  record('F07', f07 ? 'PASS' : 'FAIL', f07Detail);

  // -------- F08 preservation vs prior baseline (original rows) --------
  const afterPath = path.join(OUT, 'preservation-after.json');
  if (fs.existsSync(afterPath)) fs.unlinkSync(afterPath);
  const capture = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'capture', SCHEMA, afterPath],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (capture.status !== 0) {
    throw new Error(capture.stderr || capture.stdout || 'capture failed');
  }
  const resumeBefore = path.resolve(__dirname, '..', 'resume', 'preservation-before.json');
  const beforePath = fs.existsSync(resumeBefore)
    ? resumeBefore
    : path.join(OUT, 'preservation-before.json');
  const before = JSON.parse(fs.readFileSync(beforePath, 'utf8'));
  const after = JSON.parse(fs.readFileSync(afterPath, 'utf8'));
  const perTable = {};
  let originalsOk = true;
  for (const key of ['price', 'priceList', 'catalogBasePrices', 'quotationRevision']) {
    const left = new Map(before.tables[key].rows.map((row) => [row.id, row.sha]));
    const right = new Map(after.tables[key].rows.map((row) => [row.id, row.sha]));
    const missing = [...left.keys()].filter((id) => !right.has(id));
    const changed = [...left.keys()].filter(
      (id) => right.has(id) && right.get(id) !== left.get(id),
    );
    // Soft-deleted test artifacts may remain as extras; originals must be unchanged.
    const extra = [...right.keys()].filter((id) => !left.has(id));
    const pass = missing.length === 0 && changed.length === 0;
    originalsOk = originalsOk && pass;
    perTable[key] = {
      pass,
      before: before.tables[key].count,
      after: after.tables[key].count,
      missing,
      changed,
      extraCount: extra.length,
      note: 'extras allowed as soft-deleted test artifacts; original SHA map must match',
    };
  }
  const legacyDefaults = runSql(
    `select id || '|' || coalesce(code,'<NULL>') || '|' || "isActive"::text
       from "${SCHEMA}"."_priceList"
      where id in ('b2ab658c-7972-4a81-9ae8-3e38cbd93ff2','cb52d556-f32e-493a-982f-78bd3f36f0ba')
      order by id;`,
  );
  const f08 =
    originalsOk &&
    recordedActive === '0' &&
    /b2ab658c-7972-4a81-9ae8-3e38cbd93ff2\|<NULL>\|true/.test(legacyDefaults) &&
    /cb52d556-f32e-493a-982f-78bd3f36f0ba\|<NULL>\|true/.test(legacyDefaults);
  record('F08', f08 ? 'PASS' : 'FAIL', {
    perTable,
    recordedActive,
    thisRunActive,
    legacyDefaults,
    baseline: path.relative(OUT, beforePath),
  });

  const stimulsoft = await fetch('http://127.0.0.2:3001/')
    .then((res) => res.status)
    .catch(() => 0);

  const summary = {
    stamp: STAMP,
    head: evidence.head,
    image: evidence.image,
    results,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    notRun: results.filter((row) => row.status === 'NOT_RUN').length,
    fixtureIds,
    stimulsoft,
    previewUrl: BASE,
    typecheck: evidence.typecheck,
    sdk: evidence.sdk,
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT, 'SUMMARY.md'),
    [
      '# T05 targeted final closure (F01–F08)',
      '',
      `- HEAD: \`${summary.head}\``,
      `- Image: \`${summary.image}\``,
      `- Preview: ${summary.previewUrl}`,
      `- Stimulsoft HTTP: ${summary.stimulsoft}`,
      `- Totals: ${summary.pass} PASS / ${summary.fail} FAIL / ${summary.notRun} NOT_RUN`,
      '',
      '| ID | Result |',
      '| --- | --- |',
      ...results.map((row) => `| ${row.id} | ${row.status} |`),
      '',
    ].join('\n'),
  );
  console.log(JSON.stringify({ pass: summary.pass, fail: summary.fail, notRun: summary.notRun }, null, 2));
};

main().catch((error) => {
  console.error(error);
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify({ error: String(error?.stack || error), results }, null, 2),
  );
  process.exit(1);
});

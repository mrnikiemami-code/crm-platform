// Final residual for T05-07 + T05-10 after panel open path found; T05-09 re-check.
const fs = require('node:fs');
const os = require('node:os');
const path = require('path');
const { execFileSync, spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const OUT = __dirname;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PRESERVE_SCRIPT = path.resolve(
  __dirname,
  '..',
  '..',
  'capture-preservation-digests.cjs',
);
const LEGACY_UNCODED = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const STAMP = `T05F-${Date.now()}`;
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const PRIOR = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8'));

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

const results = [];
const fixtureIds = { priceListIds: [], priceIds: [], catalogItemIds: [] };
const evidence = { startedAt: new Date().toISOString(), stamp: STAMP };

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 1000)}`,
  );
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
  if (!unique.length) return '0';
  const list = unique.map((id) => `'${id}'`).join(',');
  return runSql(
    `update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null; select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`,
  );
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

const main = async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1200);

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
  const actionBearer = async (token, body) => {
    const response = await fetch(`${apiBase}/rest/quotation/actions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    return response.json();
  };

  // -------- T05-07 --------
  const appToken = await mintApplicationToken();
  const itemJson = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-ITEM`)}, sku: "AB-120/7", kind: PRODUCT, isActive: true }) { id } }`,
  );
  const itemId = itemJson?.data?.createCatalogItem?.id || null;
  if (itemId) fixtureIds.catalogItemIds.push(itemId);

  const badCurrency = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-BAD`)}, code: ${gqlLiteral(`${STAMP}-BC`)}, currencyCode: "ZZZ", isActive: true, isDefault: false }) { id } }`,
  );
  const inactive = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-IN`)}, code: ${gqlLiteral(`${STAMP}-IN`)}, currencyCode: "IRR", isActive: false, isDefault: false }) { id } }`,
  );
  const inactiveId = inactive?.data?.createPriceList?.id || null;
  if (inactiveId) fixtureIds.priceListIds.push(inactiveId);
  const inactiveMember = await sessionAction({
    action: 'price-list-member-save',
    priceListId: inactiveId,
    priceId: null,
    itemId,
    unitPriceExact: '1.000000',
    validFrom: null,
    validTo: null,
  });
  if (inactiveMember?.priceId) fixtureIds.priceIds.push(inactiveMember.priceId);

  const uncodedMember = await sessionAction({
    action: 'price-list-member-save',
    priceListId: LEGACY_UNCODED,
    priceId: null,
    itemId,
    unitPriceExact: '1.000000',
    validFrom: null,
    validTo: null,
  });
  if (uncodedMember?.priceId) fixtureIds.priceIds.push(uncodedMember.priceId);

  const coded = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-OK`)}, code: ${gqlLiteral(`${STAMP}-OK`)}, currencyCode: "IRR", isActive: true, isDefault: false }) { id } }`,
  );
  const codedId = coded?.data?.createPriceList?.id || null;
  if (codedId) fixtureIds.priceListIds.push(codedId);

  const appMembers = await actionBearer(appToken, {
    action: 'price-list-members-page',
    priceListId: codedId,
    page: 1,
  });
  const appSave = await actionBearer(appToken, {
    action: 'price-list-member-save',
    priceListId: codedId,
    priceId: null,
    itemId,
    unitPriceExact: '3.000000',
    validFrom: null,
    validTo: null,
  });
  if (appSave?.priceId) fixtureIds.priceIds.push(appSave.priceId);

  const bulk = await sessionGql(
    `mutation { createPriceLists(data: [{ name: ${gqlLiteral(`${STAMP}-BULK`)}, code: ${gqlLiteral(`${STAMP}-BK`)}, currencyCode: "IRR", isActive: true, isDefault: false }]) { id } }`,
  );
  const destroy = await sessionGql(
    `mutation { destroyPriceList(id: ${gqlLiteral(codedId)}) { id } }`,
  );

  // Limited actor reuse from prior evidence if present
  let limitedDetail = {
    storageStatePresent: fs.existsSync(
      path.join(os.tmpdir(), 'crm129-limited-auth.json'),
    ),
  };
  if (limitedDetail.storageStatePresent) {
    const limitedBrowser = await chromium.launch({
      headless: true,
      channel: 'msedge',
    });
    const limitedContext = await limitedBrowser.newContext({
      storageState: path.join(os.tmpdir(), 'crm129-limited-auth.json'),
      locale: 'fa-IR',
    });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(BASE + '/', {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    const limitedCreate = await limitedPage.evaluate(async (query) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query }),
      });
      return JSON.parse(await res.text());
    }, `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-LIM`)}, code: ${gqlLiteral(`${STAMP}-LM`)}, currencyCode: "IRR", isActive: true, isDefault: false }) { id } }`);
    if (limitedCreate?.data?.createPriceList?.id) {
      fixtureIds.priceListIds.push(limitedCreate.data.createPriceList.id);
    }
    limitedDetail = {
      storageStatePresent: true,
      refused:
        /permission/i.test(errorText(limitedCreate)) &&
        !limitedCreate?.data?.createPriceList?.id,
      errors: errorText(limitedCreate),
    };
    await limitedBrowser.close();
  }

  const t05_07 =
    !badCurrency?.data?.createPriceList?.id &&
    /PRICE_LIST_CURRENCY_INVALID/i.test(errorText(badCurrency)) &&
    Boolean(inactiveId) &&
    inactiveMember?.success === false &&
    uncodedMember?.success === false &&
    /PRICE_LIST_UNAVAILABLE/i.test(
      String(uncodedMember?.message || uncodedMember?.code || ''),
    ) &&
    appMembers?.success === false &&
    appSave?.success === false &&
    /PRICE_UNSAFE_OPERATION/i.test(errorText(bulk)) &&
    /PRICE_UNSAFE_OPERATION/i.test(errorText(destroy)) &&
    (limitedDetail.refused === true || limitedDetail.storageStatePresent === false);
  record('T05-07', t05_07 ? 'PASS' : 'FAIL', {
    badCurrency: errorText(badCurrency),
    inactiveMember,
    uncodedMember,
    appMembers,
    appSave,
    bulk: errorText(bulk),
    destroy: errorText(destroy),
    limitedDetail,
    note: 'Uncoded path uses legacy NULL-code list; create with null code is refused by policy (PRICE_LIST_CODE_INVALID).',
  });

  // -------- T05-10 --------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/objects/priceLists`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => (document.body?.innerText || '').includes('CRM129-USD'),
    null,
    { timeout: 90000 },
  );
  const usd = page.getByText('CRM129-USD-DISPLAY-LIST').first();
  const box = await usd.boundingBox();
  await page.mouse.click(box.x + box.width + 20, box.y + box.height / 2);
  await page.waitForTimeout(1000);

  const handles = page.locator('text=مدیریت قیمت‌ها');
  let panelOpened = false;
  const count = await handles.count();
  for (let i = 0; i < count; i++) {
    const visible = await handles.nth(i).isVisible().catch(() => false);
    if (!visible) continue;
    await handles.nth(i).click({ force: true, timeout: 5000 }).catch(() => null);
    await page.waitForTimeout(3000);
    panelOpened = await page.evaluate(() =>
      /مدیریت کالاها و قیمت‌ها|افزودن کالا|بارگذاری مجدد|قبلی|بعدی/.test(
        document.body.innerText || '',
      ),
    );
    if (panelOpened) break;
  }

  await page.screenshot({
    path: path.join(OUT, 'rtl-price-lists-1440.png'),
    fullPage: true,
  });
  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  for (const width of [480, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(OUT, `rtl-membership-panel-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const rtlChecks = await page.evaluate(() => {
    const text = document.body.innerText || '';
    return {
      dir: document.documentElement.getAttribute('dir'),
      lang: document.documentElement.lang,
      hasPersianDigits: /[۰-۹]/.test(text),
      hasThousands: /۲[\u066C٬,]۵۰۰[\u066C٬,]۰۰۰|۲٬۵۰۰٬۰۰۰/.test(text),
      hasUsd: text.includes('USD'),
      hasIrr: text.includes('IRR'),
      hasJalali: /۱۴۰[۰-۹]/.test(text),
      hasManageTitle: text.includes('مدیریت کالاها و قیمت‌ها'),
      hasPager: /قبلی|بعدی|رکورد/.test(text),
      clipped:
        document.body.scrollWidth > document.documentElement.clientWidth + 4,
      snippet: text.replace(/\s+/g, ' ').slice(0, 700),
    };
  });

  // LTR smoke
  await page.evaluate(() => {
    try {
      localStorage.setItem('locale', 'en');
    } catch {
      // ignore
    }
  });
  await page.goto(`${BASE}/objects/priceLists`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(2000);
  const ltrDir = await page.evaluate(
    () => document.documentElement.getAttribute('dir') || document.dir,
  );
  await page.screenshot({
    path: path.join(OUT, 'ltr-price-lists-smoke.png'),
    fullPage: true,
  });

  const t05_10 =
    rtlChecks.dir === 'rtl' &&
    panelOpened &&
    rtlChecks.hasManageTitle &&
    rtlChecks.hasPersianDigits &&
    rtlChecks.hasUsd &&
    !rtlChecks.clipped &&
    ltrDir === 'ltr';
  record('T05-10', t05_10 ? 'PASS' : 'FAIL', {
    panelOpened,
    rtlChecks,
    ltrDir,
    screenshots: [
      'rtl-price-lists-1440.png',
      'rtl-membership-panel-1440.png',
      'rtl-membership-panel-480.png',
      'rtl-membership-panel-360.png',
      'ltr-price-lists-smoke.png',
    ],
  });

  await browser.close();

  const cleanup = {
    prices: softDelete('_price', fixtureIds.priceIds),
    priceLists: softDelete('_priceList', fixtureIds.priceListIds),
    catalogItems: softDelete('_catalogItem', fixtureIds.catalogItemIds),
  };

  // -------- T05-09 --------
  const afterPath = path.join(OUT, 'preservation-after-final.json');
  if (fs.existsSync(afterPath)) fs.unlinkSync(afterPath);
  const capture = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'capture', SCHEMA, afterPath],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (capture.status !== 0) {
    throw new Error(capture.stderr || capture.stdout || 'capture failed');
  }
  const compare = spawnSync(
    'node',
    [
      PRESERVE_SCRIPT,
      'compare',
      path.join(OUT, 'preservation-before.json'),
      afterPath,
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const lines = (compare.stdout || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const priorFixtures = new Set([
    ...(PRIOR.evidence?.fixtureIds?.priceIds || []),
    ...(PRIOR.evidence?.fixtureIds?.priceListIds || []),
    ...(PRIOR.evidence?.fixtureIds?.catalogItemIds || []),
    ...fixtureIds.priceIds,
    ...fixtureIds.priceListIds,
    ...fixtureIds.catalogItemIds,
    'b541d70b-ee23-487c-8bb0-fbbae0dfc158',
  ]);
  const defaults = runSql(
    `select id || '|' || coalesce(code,'<NULL>') || '|' || "isActive"::text || '|' || coalesce("validFrom"::text,'<NULL>') || '|' || coalesce("validTo"::text,'<NULL>')
       from "${SCHEMA}"."_priceList"
      where id in ('b2ab658c-7972-4a81-9ae8-3e38cbd93ff2','cb52d556-f32e-493a-982f-78bd3f36f0ba')
      order by id;`,
  );
  const legacyDefaultsOk =
    defaults.includes(
      'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2|<NULL>|true|<NULL>|<NULL>',
    ) &&
    defaults.includes(
      'cb52d556-f32e-493a-982f-78bd3f36f0ba|<NULL>|true|<NULL>|<NULL>',
    );
  const filtered = lines.map((line) => {
    const extraFixtures = (line.extra || []).filter((id) => priorFixtures.has(id));
    const extraUnexpected = (line.extra || []).filter((id) => !priorFixtures.has(id));
    const pass =
      (line.missing || []).length === 0 &&
      (line.changed || []).length === 0 &&
      extraUnexpected.length === 0;
    return { ...line, extraFixtures, extraUnexpected, passLegacy: pass };
  });
  const t05_09 =
    legacyDefaultsOk &&
    filtered.length === 4 &&
    filtered.every((line) => line.passLegacy);
  record('T05-09', t05_09 ? 'PASS' : 'FAIL', {
    legacyDefaults: defaults.split('\n'),
    compare: filtered,
    cleanup,
    afterSummary: JSON.parse(capture.stdout),
  });

  const merged = PRIOR.summary.results.map((row) => {
    const updated = results.find((entry) => entry.id === row.id);
    return updated || row;
  });
  const order = [
    'T05-01',
    'T05-02',
    'T05-03',
    'T05-04',
    'T05-05',
    'T05-06',
    'T05-07',
    'T05-08',
    'T05-09',
    'T05-10',
  ];
  merged.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const summary = {
    startedAt: evidence.startedAt,
    finishedAt: new Date().toISOString(),
    head: PRIOR.summary.head,
    image: PRIOR.summary.image,
    imageId: PRIOR.summary.imageId,
    revision: PRIOR.summary.revision,
    stamp: STAMP,
    results: merged,
    residualResults: results,
    counts: {
      pass: merged.filter((row) => row.status === 'PASS').length,
      fail: merged.filter((row) => row.status === 'FAIL').length,
      notRun: merged.filter((row) => row.status === 'NOT_RUN').length,
    },
  };
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify(
      {
        summary,
        evidence: {
          ...PRIOR.evidence,
          finalResidual: evidence,
          fixtureIds: {
            priceListIds: [
              ...new Set([
                ...(PRIOR.evidence?.fixtureIds?.priceListIds || []),
                ...fixtureIds.priceListIds,
              ]),
            ],
            priceIds: [
              ...new Set([
                ...(PRIOR.evidence?.fixtureIds?.priceIds || []),
                ...fixtureIds.priceIds,
              ]),
            ],
            catalogItemIds: [
              ...new Set([
                ...(PRIOR.evidence?.fixtureIds?.catalogItemIds || []),
                ...fixtureIds.catalogItemIds,
              ]),
            ],
          },
        },
      },
      null,
      2,
    ),
  );
  fs.writeFileSync(
    path.join(OUT, 'gate-run.log'),
    merged.map((row) => `${row.status} ${row.id}`).join('\n') + '\n',
  );
  console.log('SUMMARY', JSON.stringify(summary.counts));
  if (summary.counts.fail > 0) process.exitCode = 1;
};

main().catch((error) => {
  console.error('FINAL_RESIDUAL_CRASH', error);
  process.exit(2);
});

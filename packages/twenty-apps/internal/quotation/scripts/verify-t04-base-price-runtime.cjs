// T04 — CatalogItem independent base price gate (session GraphQL + DB readback).
// No product source edits. Cleanup only rows created by this harness (id prefix / name stamp).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH =
  process.env.CRM129_LIMITED_AUTH_STATE || path.join(os.tmpdir(), 'crm129-limited-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(REPO_ROOT, 'docs/architecture/goal-040/verification-t04');
const STAMP = `T04-${Date.now()}`;

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  head: null,
  image: null,
  stamp: STAMP,
  createdIds: [],
  http: [],
  db: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 420)}`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-t04-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const gql = async (page, query, variables) => {
  const payload = { query, ...(variables ? { variables } : {}) };
  const response = await page.evaluate(async (body) => {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  }, payload);
  let json = null;
  try {
    json = response.text ? JSON.parse(response.text) : null;
  } catch {
    json = { parseError: true, raw: response.text.slice(0, 400) };
  }
  evidence.http.push({
    at: new Date().toISOString(),
    status: response.status,
    hasErrors: Boolean(json?.errors?.length),
    message: json?.errors?.[0]?.message?.slice?.(0, 240) || null,
  });
  return { status: response.status, json };
};

const createItem = async (page, { name, kind, basePriceExact, basePriceCurrencyCode }) => {
  const data = {
    name,
    kind,
    isActive: true,
    ...(basePriceExact !== undefined ? { basePriceExact } : {}),
    ...(basePriceCurrencyCode !== undefined ? { basePriceCurrencyCode } : {}),
  };
  const result = await gql(
    page,
    `mutation CreateOneCatalogItem($data: CatalogItemCreateInput!) {
      createCatalogItem(data: $data) { id name kind basePriceExact basePriceCurrencyCode }
    }`,
    { data },
  );
  const row = result.json?.data?.createCatalogItem || null;
  if (row?.id) evidence.createdIds.push(row.id);
  return { ...result, row };
};

const updateItem = async (page, id, data) => {
  const result = await gql(
    page,
    `mutation UpdateOneCatalogItem($id: UUID!, $data: CatalogItemUpdateInput!) {
      updateCatalogItem(id: $id, data: $data) { id name kind basePriceExact basePriceCurrencyCode }
    }`,
    { id, data },
  );
  return { ...result, row: result.json?.data?.updateCatalogItem || null };
};

const findItem = async (page, id) => {
  const result = await gql(
    page,
    `query FindCatalogItem($filter: CatalogItemFilterInput) {
      catalogItems(filter: $filter, first: 1) {
        edges { node { id name kind basePriceExact basePriceCurrencyCode } }
      }
    }`,
    { filter: { id: { eq: id } } },
  );
  return result.json?.data?.catalogItems?.edges?.[0]?.node || null;
};

const dbItem = (id) =>
  runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem" where id='${id}' and "deletedAt" is null;`,
  );

const dbPriceCounts = () => ({
  price: Number(runSql(`select count(*) from "${SCHEMA}"."_price" where "deletedAt" is null;`)),
  priceList: Number(
    runSql(`select count(*) from "${SCHEMA}"."_priceList" where "deletedAt" is null;`),
  ),
});

const dbSeal = (quotationId) =>
  runSql(
    `select id || '|' || coalesce("snapshotHash",'') || '|' || length(coalesce("snapshotJson"::text,'')) || '|' || coalesce("totalExact",'')
       from "${SCHEMA}"."_quotationRevision"
      where "quotationId"='${quotationId}' and "deletedAt" is null
      order by version desc limit 1;`,
  );

const errorText = (result) =>
  (result.json?.errors || []).map((entry) => entry.message || '').join(' | ');

const looksRefused = (result) =>
  Boolean(result.json?.errors?.length) || result.json?.data?.createCatalogItem == null && result.json?.data?.updateCatalogItem == null;

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trim();
  evidence.image = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}} {{.Image}}'],
    { encoding: 'utf8' },
  ).trim();

  const priceBefore = dbPriceCounts();
  const sealQuotationId = 'f06aab96-f5ed-4948-988b-03b96b7be316';
  const sealBefore = dbSeal(sealQuotationId);

  // Isolated inactive currency fixture for T04-09 (cleanup by id).
  const inactiveCurrencyId = runSql(`select gen_random_uuid();`);
  const inactiveCurrencyCode = runSql(`select candidate from unnest(array['XTS','XUA','XBA','XBB','XBC','XBD']) as candidate
    where not exists (select 1 from "${SCHEMA}"."_quotationCurrency" where code=candidate and "deletedAt" is null) limit 1;`);
  if (!/^[A-Z]{3}$/.test(inactiveCurrencyCode)) throw new Error('No unused inactive fixture currency code');
  runSql(
    `insert into "${SCHEMA}"."_quotationCurrency"
      (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
       "createdBySource", "createdByName", "createdByContext",
       "updatedBySource", "updatedByName", "updatedByContext")
     values
      ('${inactiveCurrencyId}', 'T04 Inactive Fixture', '${inactiveCurrencyCode}', false, false, now(), now(), 99,
       'MANUAL', 'T04', '{}', 'MANUAL', 'T04', '{}');`,
  );

  const inactiveFixture = runSql(`select code || '|' || "isActive"::text from "${SCHEMA}"."_quotationCurrency" where id='${inactiveCurrencyId}' and "deletedAt" is null;`);
  if (inactiveFixture !== inactiveCurrencyCode + '|false') throw new Error('Inactive currency fixture not established');
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);

  // --- T04-01 product create ---
  const product = await createItem(page, {
    name: `${STAMP}-PRODUCT`,
    kind: 'PRODUCT',
    basePriceExact: '17500.000000',
    basePriceCurrencyCode: 'IRR',
  });
  const productDb = product.row?.id ? dbItem(product.row.id) : '';
  record(
    'T04-01',
    product.row?.id && productDb.includes('17500.000000') && productDb.includes('IRR')
      ? 'PASS'
      : 'FAIL',
    {
      id: product.row?.id || null,
      gql: product.row,
      db: productDb,
      errors: errorText(product),
    },
  );

  // --- T04-02 service create ---
  const service = await createItem(page, {
    name: `${STAMP}-SERVICE`,
    kind: 'SERVICE',
    basePriceExact: '250000.500000',
    basePriceCurrencyCode: 'IRR',
  });
  const serviceDb = service.row?.id ? dbItem(service.row.id) : '';
  record(
    'T04-02',
    service.row?.id && serviceDb.includes('250000.500000') ? 'PASS' : 'FAIL',
    { id: service.row?.id || null, db: serviceDb, errors: errorText(service) },
  );

  // --- T04-03 edit ---
  let edited = { row: null, json: { errors: [{ message: 'no product' }] } };
  if (product.row?.id) {
    edited = await updateItem(page, product.row.id, {
      basePriceExact: '18000.250000',
      basePriceCurrencyCode: 'IRR',
    });
  }
  const editedDb = product.row?.id ? dbItem(product.row.id) : '';
  record(
    'T04-03',
    edited.row?.basePriceExact === '18000.250000' && editedDb.includes('18000.250000')
      ? 'PASS'
      : 'FAIL',
    { gql: edited.row, db: editedDb, errors: errorText(edited) },
  );

  // --- T04-04 reload / DB parity ---
  const reloaded = product.row?.id ? await findItem(page, product.row.id) : null;
  record(
    'T04-04',
    reloaded?.basePriceExact === '18000.250000' &&
      reloaded?.basePriceCurrencyCode === 'IRR' &&
      editedDb.includes('18000.250000')
      ? 'PASS'
      : 'FAIL',
    { reloaded, db: editedDb },
  );

  // --- T04-05 explicit zero ---
  const zero = await createItem(page, {
    name: `${STAMP}-ZERO`,
    kind: 'PRODUCT',
    basePriceExact: '0',
    basePriceCurrencyCode: 'IRR',
  });
  const zeroDb = zero.row?.id ? dbItem(zero.row.id) : '';
  record(
    'T04-05',
    zero.row?.id && /\|0(\.0+)?\|IRR/.test(zeroDb.replace('<NULL>', ''))
      ? 'PASS'
      : zero.row?.id && zeroDb.includes('0.000000')
        ? 'PASS'
        : 'FAIL',
    { id: zero.row?.id || null, db: zeroDb, gql: zero.row, errors: errorText(zero) },
  );

  // --- T04-06 missing NULL ---
  const missing = await createItem(page, {
    name: `${STAMP}-MISSING`,
    kind: 'PRODUCT',
    basePriceExact: null,
    basePriceCurrencyCode: 'IRR',
  });
  const missingDb = missing.row?.id ? dbItem(missing.row.id) : '';
  record(
    'T04-06',
    missing.row?.id && missingDb.includes('<NULL>') ? 'PASS' : 'FAIL',
    { id: missing.row?.id || null, db: missingDb, gql: missing.row, errors: errorText(missing) },
  );

  // --- T04-07 negative refusal ---
  const negative = await createItem(page, {
    name: `${STAMP}-NEG`,
    kind: 'PRODUCT',
    basePriceExact: '-1',
    basePriceCurrencyCode: 'IRR',
  });
  record(
    'T04-07',
    looksRefused(negative) && !negative.row?.id ? 'PASS' : 'FAIL',
    { errors: errorText(negative), row: negative.row },
  );

  // --- T04-08 invalid amount ---
  const invalid = await createItem(page, {
    name: `${STAMP}-BAD`,
    kind: 'PRODUCT',
    basePriceExact: '12.1234567',
    basePriceCurrencyCode: 'IRR',
  });
  record(
    'T04-08',
    looksRefused(invalid) && !invalid.row?.id ? 'PASS' : 'FAIL',
    { errors: errorText(invalid), row: invalid.row },
  );

  // --- T04-09 currency active / unknown / inactive ---
  const unknown = await createItem(page, {
    name: `${STAMP}-UNK`,
    kind: 'PRODUCT',
    basePriceExact: '10',
    basePriceCurrencyCode: 'ZZZ',
  });
  const inactive = await createItem(page, {
    name: `${STAMP}-EUR`,
    kind: 'PRODUCT',
    basePriceExact: '10',
    basePriceCurrencyCode: inactiveCurrencyCode,
  });
  const irrOk = await createItem(page, {
    name: `${STAMP}-IRR-OK`,
    kind: 'PRODUCT',
    basePriceExact: '11',
    basePriceCurrencyCode: 'irr',
  });
  record(
    'T04-09',
    errorText(unknown).includes('BASE_PRICE_CURRENCY_INVALID') && !unknown.row &&
      errorText(inactive).includes('BASE_PRICE_CURRENCY_INVALID') && !inactive.row &&
      irrOk.row?.id &&
      dbItem(irrOk.row.id).includes('IRR')
      ? 'PASS'
      : 'FAIL',
    {
      inactiveFixture, unknown: errorText(unknown),
      inactive: errorText(inactive),
      irr: { id: irrOk.row?.id || null, db: irrOk.row?.id ? dbItem(irrOk.row.id) : '' },
    },
  );

  // --- T04-10 display IRR (foreign NOT_RUN — no active non-IRR fixture authorized beyond inactive EUR) ---
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3500);
  // Search stamp product
  const search = page.getByPlaceholder(/جستجو|Search|Filter/i).first();
  if (await search.count()) {
    await search.fill(`${STAMP}-PRODUCT`);
    await page.waitForTimeout(1500);
  }
  const bodyText = await page.evaluate(() => document.body.innerText || '');
  const showsIrrAmount =
    bodyText.includes('۱۸٬۰۰۰') ||
    bodyText.includes('18,000') ||
    bodyText.includes('18000');
  record('T04-10', showsIrrAmount ? 'NOT_RUN' : 'FAIL', {
    showsIrrAmount,
    foreignCurrency: 'NOT_RUN_NO_ACTIVE_FOREIGN_FIXTURE',
    snippet: bodyText.replace(/\s+/g, ' ').slice(0, 280),
  });

  // --- T04-11 limited-role rejection ---
  let limitedStatus = 'FAIL';
  let limitedDetail = {};
  if (fs.existsSync(LIMITED_STATE_PATH)) {
    const limitedBrowser = await chromium.launch({ headless: true, channel: 'msedge' });
    const limitedContext = await limitedBrowser.newContext({
      storageState: LIMITED_STATE_PATH,
      locale: 'fa-IR',
      viewport: { width: 1280, height: 800 },
    });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(`${BASE}/objects/catalogItems`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await limitedPage.waitForTimeout(3500);
    const limitedCreate = await createItem(limitedPage, {
      name: `${STAMP}-LIMITED`,
      kind: 'PRODUCT',
      basePriceExact: '99',
      basePriceCurrencyCode: 'IRR',
    });
    // App-only path: call save-catalog-item logic function if exposed; otherwise session GraphQL refusal is the native proof.
    const appOnly = await limitedPage.evaluate(async (stamp) => {
      try {
        const res = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            action: 'save-catalog-item',
            payload: {
              name: `${stamp}-APP`,
              kind: 'PRODUCT',
              basePriceExact: '99',
              basePriceCurrencyCode: 'IRR',
            },
          }),
        });
        return { status: res.status, body: await res.text() };
      } catch (error) {
        return { status: 0, body: String(error) };
      }
    }, STAMP);
    const nativeRefused = /permission/i.test(errorText(limitedCreate)) && !limitedCreate.row?.id;
    let appRefused = true;
    try {
      const parsed = JSON.parse(appOnly.body || '{}');
      appRefused = parsed.success !== true && !parsed.id;
    } catch {
      appRefused = appOnly.status >= 400 || !/success"\s*:\s*true/.test(appOnly.body || '');
    }
    // This request uses a limited user session and is not an application-token proof.
    limitedStatus = nativeRefused ? 'NOT_RUN' : 'FAIL';
    limitedDetail = {
      nativeErrors: errorText(limitedCreate),
      nativeRow: limitedCreate.row,
      appOnly, nativeRefused, appRefused, applicationTokenProof: 'NOT_RUN',
    };
    await limitedBrowser.close();
  } else {
    limitedStatus = 'FAIL';
    limitedDetail = { error: 'CRM129_LIMITED_AUTH_STATE missing' };
  }
  record('T04-11', limitedStatus, limitedDetail);

  // --- T04-12 Price/PriceList unchanged ---
  const priceAfter = dbPriceCounts();
  record(
    'T04-12',
    priceBefore.price === priceAfter.price && priceBefore.priceList === priceAfter.priceList
      ? 'PASS'
      : 'FAIL',
    { priceBefore, priceAfter },
  );

  // --- T04-13 issued seals unchanged ---
  const sealAfter = dbSeal(sealQuotationId);
  record('T04-13', sealBefore === sealAfter && sealBefore.length > 0 ? 'PASS' : 'FAIL', {
    sealQuotationId,
    sealBefore,
    sealAfter,
  });

  // --- T04-14 native create/edit/grid surface ---
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3000);
  const ui = await page.evaluate((stamp) => {
    const text = document.body.innerText || '';
    return {
      hasBasePriceLabel: /قیمت پایه/.test(text),
      hasCurrencyLabel: /ارز قیمت پایه/.test(text),
      hasStamp: text.includes(stamp),
      newButton: [...document.querySelectorAll('button, a')].some((el) =>
        /جدید|New|ایجاد/.test(el.innerText || ''),
      ),
    };
  }, STAMP);
  await page.screenshot({
    path: path.join(OUT_DIR, 't04-catalog-grid.png'),
    fullPage: false,
  });
  record(
    'T04-14',
    ui.hasBasePriceLabel && ui.hasCurrencyLabel && ui.newButton ? 'NOT_RUN' : 'FAIL',
    { ...ui, actualNativeCreateEdit: 'NOT_RUN' },
  );

  await browser.close();

  // Cleanup harness rows + inactive currency fixture
  for (const id of evidence.createdIds) {
    runSql(
      `update "${SCHEMA}"."_catalogItem" set "deletedAt" = now() where id = '${id}' and name like 'T04-%';`,
    );
  }
  runSql(
    `update "${SCHEMA}"."_quotationCurrency" set "deletedAt" = now() where id = '${inactiveCurrencyId}';`,
  );

  const summary = {
    finishedAt: new Date().toISOString(),
    head: evidence.head,
    image: evidence.image,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    notRun: results.filter((row) => row.status === 'NOT_RUN').length,
    results,
    evidence,
  };
  fs.writeFileSync(path.join(OUT_DIR, 't04-results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'TEST-RESULTS.md'),
    [
      '# T04 base-price runtime gate',
      '',
      `- HEAD: \`${summary.head}\``,
      `- Image: \`${summary.image}\``,
      `- Finished: ${summary.finishedAt}`,
      `- PASS: ${summary.pass} / FAIL: ${summary.fail} / NOT_RUN: ${summary.notRun}`,
      '',
      ...results.map(
        (row) =>
          `- **${row.id}**: ${row.status} — \`${
            typeof row.detail === 'string'
              ? row.detail
              : JSON.stringify(row.detail).slice(0, 220)
          }\``,
      ),
      '',
    ].join('\n'),
  );
  console.log(
    `\nSUMMARY pass=${summary.pass} fail=${summary.fail} notRun=${summary.notRun}`,
  );
  process.exit(summary.fail > 0 || summary.notRun > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, 't04-crash.json'),
    JSON.stringify({ error: String(error.stack || error) }, null, 2),
  );
  process.exit(2);
});

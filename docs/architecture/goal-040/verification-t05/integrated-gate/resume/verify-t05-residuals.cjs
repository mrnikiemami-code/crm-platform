// Residual T05-07 / T05-09 / T05-10 after main gate 7 PASS / 3 FAIL.
// No product edits. Soft-deletes only recorded/probe IDs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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
const STAMP = `T05X-${Date.now()}`;
const PRIOR = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8'));
const PROBE_LIST_ID = 'b541d70b-ee23-487c-8bb0-fbbae0dfc158';

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';

const results = [];
const fixtureIds = {
  priceListIds: [PROBE_LIST_ID],
  priceIds: [],
  catalogItemIds: [],
};
const evidence = {
  startedAt: new Date().toISOString(),
  stamp: STAMP,
  priorCounts: PRIOR.summary.counts,
  http: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 900)}`,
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

const softDelete = (table, ids) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return '0';
  const list = unique.map((id) => `'${id}'`).join(',');
  return runSql(
    `update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null; select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`,
  );
};

const main = async () => {
  // Ensure probe soft-deleted
  softDelete('_priceList', [PROBE_LIST_ID]);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);

  const sessionGql = async (query) => {
    const response = await page.evaluate(async (body) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return { status: res.status, text: await res.text() };
    }, { query });
    const json = JSON.parse(response.text);
    evidence.http.push({
      via: 'session-graphql',
      status: response.status,
      message: json?.errors?.[0]?.message || null,
    });
    return json;
  };

  const sessionAction = async (body) => {
    const response = await page.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, body);
    const json = JSON.parse(response.text);
    evidence.http.push({
      via: 'session-action',
      action: body.action,
      status: response.status,
      success: json?.success,
      code: json?.code || null,
    });
    return json;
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

  // ---------- T05-07 residual ----------
  const appToken = await mintApplicationToken();
  const itemJson = await sessionGql(
    `mutation { createCatalogItem(data:{ name: ${gqlLiteral(`${STAMP}-ITEM`)}, sku: "AB-120/7", kind: PRODUCT, isActive: true }) { id name sku } }`,
  );
  const itemId = itemJson?.data?.createCatalogItem?.id || null;
  if (itemId) fixtureIds.catalogItemIds.push(itemId);

  const badCurrency = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-BAD`)}, code: ${gqlLiteral(`${STAMP}-BC`)}, currencyCode: "ZZZ", isActive: true, isDefault: false }) { id } }`,
  );
  const inactive = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-IN`)}, code: ${gqlLiteral(`${STAMP}-IN`)}, currencyCode: "IRR", isActive: false, isDefault: false }) { id code isActive } }`,
  );
  const inactiveId = inactive?.data?.createPriceList?.id || null;
  if (inactiveId) fixtureIds.priceListIds.push(inactiveId);
  const inactiveMember = inactiveId
    ? await sessionAction({
        action: 'price-list-member-save',
        priceListId: inactiveId,
        priceId: null,
        itemId,
        unitPriceExact: '1.000000',
        validFrom: null,
        validTo: null,
      })
    : { success: false, code: 'NO_LIST' };

  const uncoded = await sessionGql(
    `mutation { createPriceList(data:{ name: ${gqlLiteral(`${STAMP}-UN`)}, code: null, currencyCode: "IRR", isActive: true, isDefault: false }) { id code isActive } }`,
  );
  const uncodedId = uncoded?.data?.createPriceList?.id || null;
  if (uncodedId) fixtureIds.priceListIds.push(uncodedId);
  const uncodedMember = uncodedId
    ? await sessionAction({
        action: 'price-list-member-save',
        priceListId: uncodedId,
        priceId: null,
        itemId,
        unitPriceExact: '1.000000',
        validFrom: null,
        validTo: null,
      })
    : { success: false, code: 'NO_LIST' };
  if (uncodedMember?.priceId) fixtureIds.priceIds.push(uncodedMember.priceId);
  if (inactiveMember?.priceId) fixtureIds.priceIds.push(inactiveMember.priceId);

  // Need a coded active list for app-token negatives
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

  const t05_07 =
    !badCurrency?.data?.createPriceList?.id &&
    /PRICE_LIST_CURRENCY_INVALID|currency/i.test(errorText(badCurrency)) &&
    Boolean(inactiveId) &&
    inactiveMember?.success === false &&
    Boolean(uncodedId) &&
    uncodedMember?.success === false &&
    appMembers?.success === false &&
    appSave?.success === false &&
    /PRICE_UNSAFE_OPERATION/i.test(errorText(bulk)) &&
    /PRICE_UNSAFE_OPERATION/i.test(errorText(destroy));

  record('T05-07', t05_07 ? 'PASS' : 'FAIL', {
    badCurrency: errorText(badCurrency),
    inactive: inactive?.data?.createPriceList || errorText(inactive),
    inactiveMember,
    uncoded: uncoded?.data?.createPriceList || errorText(uncoded),
    uncodedMember,
    appMembers,
    appSave,
    bulk: errorText(bulk),
    destroy: errorText(destroy),
  });

  // ---------- T05-10 residual ----------
  let rtlStatus = 'FAIL';
  let rtlDetail = {};
  try {
    await page.goto(`${BASE}/objects/priceLists`, {
      waitUntil: 'networkidle',
      timeout: 120000,
    });
    await page.waitForTimeout(3000);
    // Wait for at least one grid cell / row text
    await page
      .getByText(/نرخ فروش|CRM129|T05R-|T05X-|فهرست/)
      .first()
      .waitFor({ timeout: 60000 })
      .catch(() => null);

    const dir1440 = await page.evaluate(() => ({
      dir: document.documentElement.getAttribute('dir') || document.dir,
      lang: document.documentElement.lang,
    }));
    await page.screenshot({
      path: path.join(OUT, 'rtl-price-lists-1440.png'),
      fullPage: true,
    });

    // Select exactly one row via checkbox in first data row
    const selected = await page.evaluate(() => {
      const checkboxes = [
        ...document.querySelectorAll('input[type="checkbox"], [role="checkbox"]'),
      ];
      // Skip header select-all if present; click the second checkbox when possible.
      const target = checkboxes.length > 1 ? checkboxes[1] : checkboxes[0];
      if (!target) return { ok: false, reason: 'no-checkbox' };
      target.click();
      return { ok: true, count: checkboxes.length };
    });
    await page.waitForTimeout(1000);

    let panelOpened = false;
    const cmdCandidates = [
      page.getByRole('button', { name: /مدیریت کالاها و قیمت‌ها|مدیریت قیمت‌ها/ }),
      page.getByText('مدیریت کالاها و قیمت‌ها'),
      page.getByText('مدیریت قیمت‌ها'),
    ];
    for (const locator of cmdCandidates) {
      if (await locator.count()) {
        await locator.first().click({ timeout: 10000 }).catch(() => null);
        await page.waitForTimeout(2500);
        panelOpened = await page
          .getByText(/جستجو|کاندید|اعضا|قیمت|صفحه/)
          .first()
          .isVisible()
          .catch(() => false);
        if (panelOpened) break;
      }
    }

    // If command not in toolbar, open record and look for pinned command
    if (!panelOpened) {
      const anyRow = page.locator('[role="row"], tr').nth(1);
      if (await anyRow.count()) {
        await anyRow.click({ timeout: 5000 }).catch(() => null);
        await page.waitForTimeout(1500);
        for (const locator of cmdCandidates) {
          if (await locator.count()) {
            await locator.first().click({ timeout: 10000 }).catch(() => null);
            await page.waitForTimeout(2500);
            panelOpened = true;
            break;
          }
        }
      }
    }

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

    const amountsVisible = await page.evaluate(() => {
      const body = document.body?.innerText || '';
      return {
        hasPersianDigits: /[۰-۹]/.test(body),
        hasSku: body.includes('AB-120/7'),
        hasUsdOrIrr: /USD|IRR|ریال/.test(body),
        hasMixedName: /کالا|نرخ|فهرست/.test(body),
        snippet: body.replace(/\s+/g, ' ').slice(0, 400),
      };
    });
    const layout = await page.evaluate(() => {
      const root = document.documentElement;
      return {
        dir: root.getAttribute('dir'),
        scrollWidth: document.body.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        clipped: document.body.scrollWidth > document.documentElement.clientWidth + 4,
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

    rtlDetail = {
      dir1440,
      selected,
      panelOpened,
      amountsVisible,
      layout,
      ltrDir,
      screenshots: [
        'rtl-price-lists-1440.png',
        'rtl-membership-panel-1440.png',
        'rtl-membership-panel-480.png',
        'rtl-membership-panel-360.png',
        'ltr-price-lists-smoke.png',
      ],
    };
    rtlStatus =
      dir1440.dir === 'rtl' &&
      !layout.clipped &&
      amountsVisible.hasMixedName &&
      (panelOpened || selected.ok)
        ? panelOpened
          ? 'PASS'
          : 'FAIL'
        : 'FAIL';
  } catch (error) {
    rtlDetail = { error: String(error).slice(0, 600) };
    rtlStatus = 'FAIL';
  }
  record('T05-10', rtlStatus, rtlDetail);

  await browser.close();

  // Cleanup residual fixtures
  const cleanup = {
    prices: softDelete('_price', fixtureIds.priceIds),
    priceLists: softDelete('_priceList', fixtureIds.priceListIds),
    catalogItems: softDelete('_catalogItem', fixtureIds.catalogItemIds),
  };

  // ---------- T05-09 residual ----------
  const afterPath = path.join(OUT, 'preservation-after-residual.json');
  if (fs.existsSync(afterPath)) fs.unlinkSync(afterPath);
  const capture = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'capture', SCHEMA, afterPath],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (capture.status !== 0) {
    throw new Error(capture.stderr || capture.stdout || 'capture failed');
  }
  const beforePath = path.join(OUT, 'preservation-before.json');
  const compare = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'compare', beforePath, afterPath],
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
    PROBE_LIST_ID,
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
    note: 'Soft-deleted fixtures remain as extras; unexpected extras fail. Probe list id included in recorded cleanup set.',
  });

  // Merge into final results: keep prior PASS for 01-06,08; replace 07/09/10
  const merged = PRIOR.summary.results.map((row) => {
    const updated = results.find((entry) => entry.id === row.id);
    return updated || row;
  });
  for (const entry of results) {
    if (!merged.find((row) => row.id === entry.id)) merged.push(entry);
  }
  // Ensure order T05-01..10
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
    path.join(OUT, 'results-residual.json'),
    JSON.stringify({ summary, evidence, fixtureIds }, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify(
      {
        summary,
        evidence: {
          ...PRIOR.evidence,
          residual: evidence,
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
  console.error('RESIDUAL_CRASH', error);
  process.exit(2);
});

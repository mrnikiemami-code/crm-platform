// T05 integrated runtime gate — resume after preflight fixes.
// Evidence only under integrated-gate/resume/. No product source edits.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const OUT = __dirname;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const EXPECTED_HEAD = '1c6346fb7343d8ad154f70406e80f6c91628e97c';
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH =
  process.env.CRM129_LIMITED_AUTH_STATE ||
  path.join(os.tmpdir(), 'crm129-limited-auth.json');
const STAMP = `T05R-${Date.now()}`;
const PRESERVE_SCRIPT = path.resolve(
  __dirname,
  '..',
  '..',
  'capture-preservation-digests.cjs',
);

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  stamp: STAMP,
  head: null,
  image: null,
  imageId: null,
  revision: null,
  fixtureIds: {
    priceListIds: [],
    priceIds: [],
    catalogItemIds: [],
  },
  http: [],
  concurrency: null,
  rtl: null,
  cleanup: null,
  preservationCompare: null,
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  const text =
    typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 900);
  console.log(`${status} ${id} :: ${text}`);
};

const runSql = (sql) => {
  const file = path.join(
    os.tmpdir(),
    `t05r-${Date.now()}-${Math.random().toString(16).slice(2)}.sql`,
  );
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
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
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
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
  throw new Error(`unsupported literal ${typeof value}`);
};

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
  if (!token) {
    throw new Error(`mintApplicationToken failed: ${JSON.stringify(json).slice(0, 400)}`);
  }
  return token;
};

const graphqlBearer = async (token, query) => {
  const response = await fetch(`${apiBase}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query }),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { parseError: true, raw: text.slice(0, 400) };
  }
  evidence.http.push({
    at: new Date().toISOString(),
    via: 'bearer-graphql',
    status: response.status,
    hasErrors: Boolean(json?.errors?.length),
    message: json?.errors?.[0]?.message?.slice?.(0, 240) || null,
  });
  return { status: response.status, json, text };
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
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { parseError: true, raw: text.slice(0, 400) };
  }
  evidence.http.push({
    at: new Date().toISOString(),
    via: 'bearer-action',
    action: body.action,
    status: response.status,
    success: json?.success,
    code: json?.code || null,
  });
  return { status: response.status, json, text };
};

const errorText = (result) =>
  (result.json?.errors || []).map((entry) => entry.message || '').join(' | ');

const softDeleteByIds = (table, ids) => {
  if (!ids.length) return '0';
  const list = ids.map((id) => `'${id}'`).join(',');
  return runSql(
    `update "${SCHEMA}"."${table}" set "deletedAt" = now() where id in (${list}) and "deletedAt" is null; select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`,
  );
};

const captureAfter = (fileName) => {
  const out = path.join(OUT, fileName);
  if (fs.existsSync(out)) fs.unlinkSync(out);
  const run = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'capture', SCHEMA, out],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  if (run.status !== 0) {
    throw new Error(`capture failed: ${run.stderr || run.stdout || run.status}`);
  }
  return { file: out, summary: JSON.parse(run.stdout) };
};

const comparePreservation = (beforePath, afterPath) => {
  const run = spawnSync(
    'node',
    [PRESERVE_SCRIPT, 'compare', beforePath, afterPath],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const lines = (run.stdout || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { ok: run.status === 0, lines, stderr: run.stderr || '' };
};

const ensureAuthState = async () => {
  if (fs.existsSync(STATE_PATH)) return;
  execFileSync(
    'node',
    [
      path.join(
        ROOT,
        'packages/twenty-apps/internal/quotation/scripts/crm129-login-3001.cjs',
      ),
      'pilot.b@local.test',
      'PilotPass123!',
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, CRM129_AUTH_STATE: STATE_PATH, CRM129_DEV_URL: BASE },
      stdio: 'inherit',
    },
  );
};

const openSession = async () => {
  await ensureAuthState();
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);
  return { browser, context, page };
};

const sessionGql = async (page, query) => {
  const response = await page.evaluate(async (body) => {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  }, { query });
  let json = null;
  try {
    json = response.text ? JSON.parse(response.text) : null;
  } catch {
    json = { parseError: true, raw: String(response.text).slice(0, 400) };
  }
  evidence.http.push({
    at: new Date().toISOString(),
    via: 'session-graphql',
    status: response.status,
    hasErrors: Boolean(json?.errors?.length),
    message: json?.errors?.[0]?.message?.slice?.(0, 240) || null,
  });
  return { status: response.status, json, text: response.text };
};

const sessionAction = async (page, body) => {
  const response = await page.evaluate(async (payload) => {
    const res = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return { status: res.status, text: await res.text() };
  }, body);
  let json = null;
  try {
    json = response.text ? JSON.parse(response.text) : null;
  } catch {
    json = { parseError: true, raw: String(response.text).slice(0, 400) };
  }
  evidence.http.push({
    at: new Date().toISOString(),
    via: 'session-action',
    action: body.action,
    status: response.status,
    success: json?.success,
    code: json?.code || null,
  });
  return { status: response.status, json, text: response.text };
};

const createPriceList = async (page, data) => {
  const mutation = `mutation CreatePriceList { createPriceList(data: ${gqlLiteral(data)}) { id code name currencyCode isActive isDefault validFrom validTo } }`;
  const result = await sessionGql(page, mutation);
  const id = result.json?.data?.createPriceList?.id || null;
  if (id) evidence.fixtureIds.priceListIds.push(id);
  return { ...result, id, row: result.json?.data?.createPriceList || null };
};

const createCatalogItem = async (page, data) => {
  const mutation = `mutation CreateCatalogItem { createCatalogItem(data: ${gqlLiteral(data)}) { id name sku kind } }`;
  const result = await sessionGql(page, mutation);
  const id = result.json?.data?.createCatalogItem?.id || null;
  if (id) evidence.fixtureIds.catalogItemIds.push(id);
  return { ...result, id, row: result.json?.data?.createCatalogItem || null };
};

const trackPriceId = (result) => {
  if (result?.json?.priceId) evidence.fixtureIds.priceIds.push(result.json.priceId);
};

const main = async () => {
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
  const inspect = JSON.parse(
    execFileSync('docker', ['inspect', 'twenty-server-1'], { encoding: 'utf8' }),
  )[0];
  evidence.image = inspect.Config.Image;
  evidence.imageId = inspect.Image;
  evidence.revision = inspect.Config.Labels['org.opencontainers.image.revision'];

  const health = await fetch(`${apiBase}/healthz`)
    .then((response) => response.status)
    .catch(() => null);

  const { browser, context, page } = await openSession();
  const appToken = await mintApplicationToken();

  try {
    // T05-01
    const membersProbe = await sessionAction(page, {
      action: 'price-list-members-page',
      priceListId: '00000000-0000-0000-0000-000000000000',
      page: 1,
    });
    const wired =
      (membersProbe.status === 200 || membersProbe.status === 201) &&
      membersProbe.json &&
      typeof membersProbe.json.success === 'boolean';
    const diOk =
      evidence.head === EXPECTED_HEAD &&
      evidence.revision === EXPECTED_HEAD &&
      String(evidence.image).includes(EXPECTED_HEAD) &&
      health === 200 &&
      wired;
    record('T05-01', diOk ? 'PASS' : 'FAIL', {
      head: evidence.head,
      revision: evidence.revision,
      image: evidence.image,
      health,
      membershipStatus: membersProbe.status,
      membershipBody: membersProbe.json,
      reusedFocusedTests:
        'prior integrated-gate focused server/quotation/front allowlist PASS; front typecheck re-PASS in resume/',
    });

    // T05-02
    const wholesale = await createPriceList(page, {
      name: `${STAMP}-WHOLESALE`,
      code: `${STAMP}-WH`,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    });
    const representative = await createPriceList(page, {
      name: `${STAMP}-REP`,
      code: `${STAMP}-RP`,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    });
    const duplicate = await createPriceList(page, {
      name: `${STAMP}-DUP`,
      code: `${STAMP}-WH`,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    });
    const reloadWh = await sessionGql(
      page,
      `query { priceList(filter:{id:{eq:"${wholesale.id}"}}){ id code name currencyCode isActive isDefault validFrom validTo } }`,
    );
    const whRow = reloadWh.json?.data?.priceList;
    const t05_02 =
      Boolean(wholesale.id) &&
      Boolean(representative.id) &&
      whRow?.code === `${STAMP}-WH` &&
      whRow?.currencyCode === 'IRR' &&
      whRow?.isActive === true &&
      !duplicate.id &&
      Boolean(errorText(duplicate));
    record('T05-02', t05_02 ? 'PASS' : 'FAIL', {
      wholesale: wholesale.row || errorText(wholesale),
      representative: representative.row || errorText(representative),
      duplicateError: errorText(duplicate) || duplicate.json,
      reload: whRow,
    });

    const item = await createCatalogItem(page, {
      name: `${STAMP}-کالا AB-120/7`,
      sku: 'AB-120/7',
      kind: 'PRODUCT',
      isActive: true,
    });

    // T05-03
    const saveA = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '2500000.000000',
      validFrom: null,
      validTo: null,
    });
    const saveB = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: representative.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '12.345678',
      validFrom: null,
      validTo: null,
    });
    trackPriceId(saveA);
    trackPriceId(saveB);
    const pageA = await sessionAction(page, {
      action: 'price-list-members-page',
      priceListId: wholesale.id,
      page: 1,
    });
    const pageB = await sessionAction(page, {
      action: 'price-list-members-page',
      priceListId: representative.id,
      page: 1,
    });
    const amountA = pageA.json?.rows?.find((row) => row.itemId === item.id)?.unitPriceExact;
    const amountB = pageB.json?.rows?.find((row) => row.itemId === item.id)?.unitPriceExact;
    const basePrice = item.id
      ? runSql(
          `select coalesce("basePriceExact",'<NULL>') from "${SCHEMA}"."_catalogItem" where id='${item.id}'`,
        )
      : '<NOITEM>';
    const t05_03 =
      saveA.json?.success === true &&
      saveB.json?.success === true &&
      amountA === '2500000.000000' &&
      amountB === '12.345678' &&
      amountA !== amountB &&
      basePrice === '<NULL>';
    record('T05-03', t05_03 ? 'PASS' : 'FAIL', {
      item: item.row || errorText(item),
      saveA: saveA.json,
      saveB: saveB.json,
      amountA,
      amountB,
      basePrice,
    });

    // T05-04
    const cand1 = await sessionAction(page, {
      action: 'price-list-candidates-page',
      priceListId: wholesale.id,
      page: 1,
      search: '',
    });
    const cand2 = await sessionAction(page, {
      action: 'price-list-candidates-page',
      priceListId: wholesale.id,
      page: 2,
      search: '',
    });
    const searchSku = await sessionAction(page, {
      action: 'price-list-candidates-page',
      priceListId: wholesale.id,
      page: 1,
      search: 'AB-120/7',
    });
    const ids1 = (cand1.json?.rows || []).map((row) => row.id);
    const ids2 = (cand2.json?.rows || []).map((row) => row.id);
    const overlap = ids1.filter((id) => ids2.includes(id));
    const t05_04 =
      cand1.json?.success === true &&
      cand2.json?.success === true &&
      cand1.json?.pageSize === 20 &&
      cand2.json?.pageSize === 20 &&
      (cand1.json?.rows?.length || 0) <= 20 &&
      (cand2.json?.rows?.length || 0) <= 20 &&
      cand1.json?.total > 20 &&
      cand1.json?.page === 1 &&
      cand2.json?.page === 2 &&
      overlap.length === 0 &&
      (searchSku.json?.rows || []).some((row) => row.sku === 'AB-120/7');
    record('T05-04', t05_04 ? 'PASS' : 'FAIL', {
      page1: {
        page: cand1.json?.page,
        pageSize: cand1.json?.pageSize,
        total: cand1.json?.total,
        rows: cand1.json?.rows?.length,
      },
      page2: {
        page: cand2.json?.page,
        pageSize: cand2.json?.pageSize,
        total: cand2.json?.total,
        rows: cand2.json?.rows?.length,
      },
      overlap,
      searchHits: (searchSku.json?.rows || []).map((row) => ({
        id: row.id,
        sku: row.sku,
        name: row.name,
      })),
    });

    // T05-05
    const memberA = (pageA.json?.rows || []).find((row) => row.itemId === item.id);
    const staleEdit = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: memberA?.id,
      expectedVersion: '2000-01-01T00:00:00.000Z',
      itemId: item.id,
      unitPriceExact: '111.000000',
      validFrom: null,
      validTo: null,
    });
    const exactEdit = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: memberA?.id,
      expectedVersion: memberA?.version,
      itemId: item.id,
      unitPriceExact: '2500000.000000',
      validFrom: '2027-03-21',
      validTo: '2027-03-21',
    });
    const afterExact = await sessionAction(page, {
      action: 'price-list-members-page',
      priceListId: wholesale.id,
      page: 1,
    });
    const exactRow = (afterExact.json?.rows || []).find((row) => row.id === memberA?.id);
    const overlapSave = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '9.000000',
      validFrom: '2027-03-21',
      validTo: '2027-03-22',
    });
    trackPriceId(overlapSave);
    const reversed = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '8.000000',
      validFrom: '2027-04-02',
      validTo: '2027-04-01',
    });
    trackPriceId(reversed);
    const adjacent = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '7.000000',
      validFrom: '2027-03-22',
      validTo: '2027-03-22',
    });
    trackPriceId(adjacent);
    const t05_05 =
      staleEdit.json?.success === false &&
      staleEdit.json?.code === 'PRICE_MEMBER_STALE' &&
      exactEdit.json?.success === true &&
      exactRow?.unitPriceExact === '2500000.000000' &&
      exactRow?.validFrom === '2027-03-21' &&
      exactRow?.validTo === '2027-03-21' &&
      overlapSave.json?.success === false &&
      reversed.json?.success === false &&
      adjacent.json?.success === true;
    record('T05-05', t05_05 ? 'PASS' : 'FAIL', {
      staleEdit: staleEdit.json,
      exactEdit: exactEdit.json,
      exactRow,
      overlapSave: overlapSave.json,
      reversed: reversed.json,
      adjacent: adjacent.json,
    });

    // T05-06
    const beforeRemoveMembers = await sessionAction(page, {
      action: 'price-list-members-page',
      priceListId: representative.id,
      page: 1,
    });
    const removeTarget = (beforeRemoveMembers.json?.rows || []).find(
      (row) => row.itemId === item.id,
    );
    const remove = await sessionAction(page, {
      action: 'price-list-member-remove',
      priceListId: representative.id,
      priceId: removeTarget?.id,
      expectedVersion: removeTarget?.version,
    });
    const itemAlive = runSql(
      `select count(*) from "${SCHEMA}"."_catalogItem" where id='${item.id}' and "deletedAt" is null`,
    );
    const priceSoft = runSql(
      `select count(*) from "${SCHEMA}"."_price" where id='${removeTarget?.id}' and "deletedAt" is not null`,
    );
    const otherAlive = runSql(
      `select count(*) from "${SCHEMA}"."_price" where id='${memberA?.id}' and "deletedAt" is null`,
    );
    const sealCount = runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null`,
    );
    const t05_06 =
      remove.json?.success === true &&
      itemAlive === '1' &&
      priceSoft === '1' &&
      otherAlive === '1';
    record('T05-06', t05_06 ? 'PASS' : 'FAIL', {
      remove: remove.json,
      itemAlive,
      priceSoft,
      otherAlive,
      sealCount,
    });

    // T05-07
    const badCurrency = await createPriceList(page, {
      name: `${STAMP}-BADCUR`,
      code: `${STAMP}-BC`,
      currencyCode: 'ZZZ',
      isActive: true,
      isDefault: false,
    });
    const inactiveList = await createPriceList(page, {
      name: `${STAMP}-INACTIVE`,
      code: `${STAMP}-IN`,
      currencyCode: 'IRR',
      isActive: false,
      isDefault: false,
    });
    const inactiveMember = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: inactiveList.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '1.000000',
      validFrom: null,
      validTo: null,
    });
    trackPriceId(inactiveMember);
    const uncoded = await createPriceList(page, {
      name: `${STAMP}-UNCODED`,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    });
    const uncodedMember = await sessionAction(page, {
      action: 'price-list-member-save',
      priceListId: uncoded.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '1.000000',
      validFrom: null,
      validTo: null,
    });
    trackPriceId(uncodedMember);
    const appMembers = await actionBearer(appToken, {
      action: 'price-list-members-page',
      priceListId: wholesale.id,
      page: 1,
    });
    const appSave = await actionBearer(appToken, {
      action: 'price-list-member-save',
      priceListId: wholesale.id,
      priceId: null,
      itemId: item.id,
      unitPriceExact: '3.000000',
      validFrom: null,
      validTo: null,
    });
    trackPriceId(appSave);
    const bulk = await sessionGql(
      page,
      `mutation { createPriceLists(data: [{ name: "${STAMP}-BULK", code: "${STAMP}-BK", currencyCode: "IRR", isActive: true, isDefault: false }]) { id } }`,
    );
    const destroy = await sessionGql(
      page,
      `mutation { destroyPriceList(id: "${wholesale.id}") { id } }`,
    );
    let limitedDetail = { storageStatePresent: fs.existsSync(LIMITED_STATE_PATH) };
    if (fs.existsSync(LIMITED_STATE_PATH)) {
      const limitedBrowser = await chromium.launch({
        headless: true,
        channel: 'msedge',
      });
      const limitedContext = await limitedBrowser.newContext({
        storageState: LIMITED_STATE_PATH,
        locale: 'fa-IR',
      });
      const limitedPage = await limitedContext.newPage();
      await limitedPage.goto(BASE + '/', {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      const limitedCreate = await sessionGql(
        limitedPage,
        `mutation { createPriceList(data: { name: "${STAMP}-LIMITED", code: "${STAMP}-LM", currencyCode: "IRR", isActive: true, isDefault: false }) { id } }`,
      );
      if (limitedCreate.json?.data?.createPriceList?.id) {
        evidence.fixtureIds.priceListIds.push(
          limitedCreate.json.data.createPriceList.id,
        );
      }
      limitedDetail = {
        storageStatePresent: true,
        errors: errorText(limitedCreate),
        refused:
          /permission/i.test(errorText(limitedCreate)) &&
          !limitedCreate.json?.data?.createPriceList?.id,
        row: limitedCreate.json?.data?.createPriceList || null,
      };
      await limitedBrowser.close();
    }
    const t05_07 =
      !badCurrency.id &&
      Boolean(errorText(badCurrency)) &&
      Boolean(inactiveList.id) &&
      inactiveMember.json?.success === false &&
      Boolean(uncoded.id) &&
      uncodedMember.json?.success === false &&
      appMembers.json?.success === false &&
      appSave.json?.success === false &&
      Boolean(errorText(bulk) || bulk.json?.data?.createPriceLists == null) &&
      Boolean(errorText(destroy) || destroy.json?.data?.destroyPriceList == null);
    record('T05-07', t05_07 ? 'PASS' : 'FAIL', {
      badCurrency: errorText(badCurrency) || badCurrency.json,
      inactiveMember: inactiveMember.json,
      uncodedMember: uncodedMember.json,
      appMembers: appMembers.json,
      appSave: appSave.json,
      bulk: errorText(bulk) || bulk.json,
      destroy: errorText(destroy) || destroy.json,
      limitedDetail,
    });

    // T05-08 concurrency — two pages, same storage, parallel GraphQL/REST
    const page2 = await context.newPage();
    await page2.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page2.waitForTimeout(800);
    const codeRace = `${STAMP}-RACE`;
    const racePayload = {
      name: `${STAMP}-RACE-LIST`,
      code: codeRace,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    };
    const raceMutation = `mutation CreatePriceList { createPriceList(data: ${gqlLiteral(racePayload)}) { id code } }`;
    const raceStarted = Date.now();
    const [race1, race2] = await Promise.all([
      sessionGql(page, raceMutation),
      sessionGql(page2, raceMutation),
    ]);
    const raceIds = [
      race1.json?.data?.createPriceList?.id,
      race2.json?.data?.createPriceList?.id,
    ].filter(Boolean);
    for (const id of raceIds) evidence.fixtureIds.priceListIds.push(id);
    const dbRaceCount = runSql(
      `select count(*) from "${SCHEMA}"."_priceList" where code='${codeRace}' and "deletedAt" is null`,
    );
    const winners = raceIds.length;
    const losers = [race1, race2].filter(
      (result) => !result.json?.data?.createPriceList?.id,
    ).length;

    const raceList = await createPriceList(page, {
      name: `${STAMP}-RACE-MEM`,
      code: `${STAMP}-RM`,
      currencyCode: 'IRR',
      isActive: true,
      isDefault: false,
    });
    const raceItem = await createCatalogItem(page, {
      name: `${STAMP}-RACE-ITEM`,
      sku: `${STAMP}-SKU`,
      kind: 'PRODUCT',
      isActive: true,
    });
    const memBody = {
      action: 'price-list-member-save',
      priceListId: raceList.id,
      priceId: null,
      itemId: raceItem.id,
      unitPriceExact: '5.000000',
      validFrom: '2028-01-01',
      validTo: '2028-01-31',
    };
    const [mem1, mem2] = await Promise.all([
      sessionAction(page, memBody),
      sessionAction(page2, { ...memBody, unitPriceExact: '6.000000' }),
    ]);
    trackPriceId(mem1);
    trackPriceId(mem2);
    const memAlive = runSql(
      `select count(*) from "${SCHEMA}"."_price" where "priceListId"='${raceList.id}' and "itemId"='${raceItem.id}' and "deletedAt" is null`,
    );
    const memWinners = [mem1, mem2].filter((result) => result.json?.success === true)
      .length;
    const memLosers = [mem1, mem2].filter((result) => result.json?.success === false)
      .length;
    const [ind1, ind2] = await Promise.all([
      createPriceList(page, {
        name: `${STAMP}-IND1`,
        code: `${STAMP}-I1`,
        currencyCode: 'IRR',
        isActive: true,
        isDefault: false,
      }),
      createPriceList(page2, {
        name: `${STAMP}-IND2`,
        code: `${STAMP}-I2`,
        currencyCode: 'IRR',
        isActive: true,
        isDefault: false,
      }),
    ]);
    evidence.concurrency = {
      elapsedMs: Date.now() - raceStarted,
      duplicateCode: {
        winners,
        losers,
        dbRaceCount,
        race1: race1.json?.data?.createPriceList || errorText(race1),
        race2: race2.json?.data?.createPriceList || errorText(race2),
      },
      overlapMembership: {
        memWinners,
        memLosers,
        memAlive,
        mem1: mem1.json,
        mem2: mem2.json,
      },
      independentLists: {
        ind1: ind1.id || errorText(ind1),
        ind2: ind2.id || errorText(ind2),
      },
    };
    const t05_08 =
      dbRaceCount === '1' &&
      winners === 1 &&
      losers === 1 &&
      memAlive === '1' &&
      memWinners === 1 &&
      memLosers === 1 &&
      Boolean(ind1.id) &&
      Boolean(ind2.id);
    record('T05-08', t05_08 ? 'PASS' : 'FAIL', evidence.concurrency);

    // T05-10 RTL
    let rtlStatus = 'FAIL';
    let rtlDetail = {};
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${BASE}/objects/priceLists`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await page.waitForTimeout(2500);
      const dir1440 = await page.evaluate(() => ({
        dir: document.documentElement.getAttribute('dir') || document.dir || null,
        lang: document.documentElement.lang || null,
      }));
      await page.screenshot({
        path: path.join(OUT, 'rtl-price-lists-1440.png'),
        fullPage: true,
      });

      let panelOpened = false;
      const row = page.getByText(`${STAMP}-WHOLESALE`).first();
      if (await row.count()) {
        await row.click({ timeout: 15000 }).catch(() => null);
        await page.waitForTimeout(1200);
        const cmd = page.getByText('مدیریت کالاها و قیمت‌ها').first();
        if (await cmd.count()) {
          await cmd.click({ timeout: 15000 }).catch(() => null);
          await page.waitForTimeout(2500);
          panelOpened = true;
          await page.screenshot({
            path: path.join(OUT, 'rtl-membership-panel-1440.png'),
            fullPage: true,
          });
        }
      }
      for (const width of [480, 360]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(700);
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
          hasAmountLike:
            /۲[\u066C,]?۵۰۰[\u066C,]?۰۰۰|12[٫.]345678|۱۲[٫.]۳۴۵۶۷۸|2[\u066C,]?500[\u066C,]?000/.test(
              body,
            ),
          hasSku: body.includes('AB-120/7'),
          hasUsdOrIrr: /USD|IRR|ریال/.test(body),
          hasMixedName: /کالا/.test(body),
        };
      });
      const layout = await page.evaluate(() => {
        const root = document.documentElement;
        const panel =
          [...document.querySelectorAll('div,aside,section')].find((el) =>
            (el.innerText || '').includes('مدیریت'),
          ) || document.body;
        const style = window.getComputedStyle(panel);
        return {
          dir: root.getAttribute('dir'),
          overflowX: style.overflowX,
          clientWidth: panel.clientWidth,
          scrollWidth: panel.scrollWidth,
          clipped: panel.scrollWidth > panel.clientWidth + 4,
        };
      });

      // LTR smoke: set localStorage locale if present and reload once
      await page.evaluate(() => {
        try {
          localStorage.setItem('locale', 'en');
          localStorage.setItem('twenty-locale', 'en');
        } catch {
          // ignore
        }
      });
      await page.goto(`${BASE}/objects/priceLists`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await page.waitForTimeout(1500);
      const ltrDir = await page.evaluate(
        () => document.documentElement.getAttribute('dir') || document.dir,
      );
      await page.screenshot({
        path: path.join(OUT, 'ltr-price-lists-smoke.png'),
        fullPage: true,
      });

      rtlDetail = {
        dir1440,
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
        panelOpened &&
        amountsVisible.hasSku &&
        !layout.clipped
          ? 'PASS'
          : 'FAIL';
      if (!panelOpened) rtlDetail.reason = 'membership panel command not observed';
    } catch (error) {
      rtlStatus = 'FAIL';
      rtlDetail = { error: String(error).slice(0, 600) };
    }
    evidence.rtl = rtlDetail;
    record('T05-10', rtlStatus, rtlDetail);

    await page2.close();
  } finally {
    await browser.close();
  }

  // Cleanup fixtures (soft-delete recorded IDs only)
  const cleanup = {
    prices: softDeleteByIds('_price', [...new Set(evidence.fixtureIds.priceIds)]),
    priceLists: softDeleteByIds(
      '_priceList',
      [...new Set(evidence.fixtureIds.priceListIds)],
    ),
    catalogItems: softDeleteByIds(
      '_catalogItem',
      [...new Set(evidence.fixtureIds.catalogItemIds)],
    ),
  };
  evidence.cleanup = cleanup;

  // T05-09 preservation
  const beforePath = path.join(OUT, 'preservation-before.json');
  let afterCapture = null;
  let compare = { ok: false, lines: [], stderr: '' };
  try {
    afterCapture = captureAfter('preservation-after.json');
    compare = comparePreservation(beforePath, afterCapture.file);
    evidence.preservationCompare = compare;
  } catch (error) {
    compare = { ok: false, lines: [], stderr: String(error) };
    evidence.preservationCompare = compare;
  }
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
  const fixtureSet = new Set([
    ...evidence.fixtureIds.priceIds,
    ...evidence.fixtureIds.priceListIds,
    ...evidence.fixtureIds.catalogItemIds,
  ]);
  const filtered = (compare.lines || []).map((line) => {
    const extraFixtures = (line.extra || []).filter((id) => fixtureSet.has(id));
    const extraUnexpected = (line.extra || []).filter((id) => !fixtureSet.has(id));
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
    afterSummary: afterCapture?.summary || null,
  });

  const summary = {
    startedAt: evidence.startedAt,
    finishedAt: new Date().toISOString(),
    head: evidence.head,
    image: evidence.image,
    imageId: evidence.imageId,
    revision: evidence.revision,
    stamp: STAMP,
    results,
    counts: {
      pass: results.filter((row) => row.status === 'PASS').length,
      fail: results.filter((row) => row.status === 'FAIL').length,
      notRun: results.filter((row) => row.status === 'NOT_RUN').length,
    },
  };
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify({ summary, evidence }, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT, 'gate-run.log'),
    results.map((row) => `${row.status} ${row.id}`).join('\n') + '\n',
  );
  console.log('SUMMARY', JSON.stringify(summary.counts));
  if (summary.counts.fail > 0) process.exitCode = 1;
};

main().catch((error) => {
  console.error('GATE_CRASH', error);
  fs.writeFileSync(
    path.join(OUT, 'results.json'),
    JSON.stringify({ crash: String(error), stack: error?.stack, results, evidence }, null, 2),
  );
  process.exit(2);
});

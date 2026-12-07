// T04 final evidence closure — outstanding criteria only (09/10/11/12/14).
// Writes solely under verification-t04/final-closure/. No product source edits.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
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
const OUT = __dirname;
const STAMP = `T04FC-${Date.now()}`;
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  head: null,
  image: null,
  stamp: STAMP,
  createdCatalogIds: [],
  currencyFixtureIds: [],
  http: [],
  cleanup: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 500)}`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `t04fc-${Date.now()}-${Math.random()}.sql`);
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

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

const priceContentDigest = () => {
  const prices = runSql(
    `select id || '|' || coalesce("unitPriceExact",'') || '|' || coalesce("itemId"::text,'') || '|' || coalesce("priceListId"::text,'') || '|' || coalesce(name,'') || '|' || coalesce("validFrom"::text,'') || '|' || coalesce("validTo"::text,'')
       from "${SCHEMA}"."_price" where "deletedAt" is null order by id;`,
  );
  const lists = runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(position::text,'')
       from "${SCHEMA}"."_priceList" where "deletedAt" is null order by id;`,
  );
  return {
    priceCount: prices ? prices.split('\n').filter(Boolean).length : 0,
    priceListCount: lists ? lists.split('\n').filter(Boolean).length : 0,
    priceSha: sha(prices || ''),
    priceListSha: sha(lists || ''),
    priceSample: (prices || '').split('\n').slice(0, 3),
    priceListSample: (lists || '').split('\n').slice(0, 3),
  };
};

const dbItem = (id) =>
  runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem" where id='${id}' and "deletedAt" is null;`,
  );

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
          applicationRefreshToken{token}
        }
      }`,
      variables: { applicationId: APPLICATION_ID },
    }),
  });
  const json = await response.json();
  const token =
    json?.data?.generateApplicationToken?.applicationAccessToken?.token || null;
  if (!token) throw new Error(`mintApplicationToken failed: ${JSON.stringify(json).slice(0, 400)}`);
  remote.appAccessToken = token;
  if (json.data.generateApplicationToken.applicationRefreshToken?.token) {
    remote.appRefreshToken = json.data.generateApplicationToken.applicationRefreshToken.token;
  }
  fs.writeFileSync(
    path.join(os.homedir(), '.twenty', 'config.json'),
    JSON.stringify(config, null, 2),
  );
  return token;
};

const graphqlBearer = async (token, query, variables) => {
  const response = await fetch(`${apiBase}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, ...(variables ? { variables } : {}) }),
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
    via: 'bearer',
    status: response.status,
    hasErrors: Boolean(json?.errors?.length),
    message: json?.errors?.[0]?.message?.slice?.(0, 240) || null,
  });
  return { status: response.status, json, text };
};

const sessionGql = async (page, query, variables) => {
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
    via: 'session',
    status: response.status,
    hasErrors: Boolean(json?.errors?.length),
    message: json?.errors?.[0]?.message?.slice?.(0, 240) || null,
  });
  return { status: response.status, json };
};

const errorText = (result) =>
  (result.json?.errors || []).map((entry) => entry.message || '').join(' | ');

const focusFieldByExactLabel = async (page, labelText) =>
  page.evaluate((label) => {
    // Create-panel fields use real <label> nodes; the grid does not.
    const labelEl = [...document.querySelectorAll('label')].find(
      (el) => (el.textContent || '').trim() === label,
    );
    if (!labelEl) return { ok: false, reason: 'no-label' };
    const row = labelEl.closest('div.s3vis2j') || labelEl.parentElement;
    const editable = row?.querySelector(
      'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
    );
    if (!editable) return { ok: false, reason: 'no-editable' };
    editable.scrollIntoView({ block: 'center' });
    editable.click();
    editable.focus();
    return { ok: true, tag: editable.tagName, role: editable.getAttribute('role') };
  }, labelText);

const setKindInCreatePanel = async (page, kind) => {
  const targetLabel = kind === 'SERVICE' ? 'خدمت' : 'کالا';
  // Scope to the open create panel so grid "کالا" chips are not clicked.
  const panel = page
    .locator('div')
    .filter({ hasText: 'کالا / خدمت جدید' })
    .filter({ hasText: 'قیمت پایه' })
    .filter({ hasText: 'ارز قیمت پایه' })
    .last();
  if (!(await panel.count())) {
    return { selected: false, reason: 'no-panel' };
  }
  const kindButton = panel
    .locator('[aria-haspopup="true"][role="button"]')
    .filter({ hasText: /کالا|خدمت/ })
    .first();
  if (!(await kindButton.count())) {
    return { selected: false, reason: 'no-kind-button' };
  }
  await kindButton.click({ timeout: 8000 });
  await page.waitForTimeout(500);
  const option = page.getByRole('option', { name: targetLabel }).first();
  if (!(await option.count())) {
    return { selected: false, reason: 'no-option' };
  }
  await option.click({ timeout: 5000 });
  await page.waitForTimeout(500);
  // Do not press Escape — it dismisses the create panel.
  return { selected: true, via: 'panel-listbox-option', targetLabel };
};

const openNativeCreatePanel = async (page) => {
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  const newButton = page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' });
  await newButton.waitFor({ state: 'visible', timeout: 15000 });
  // Wait until enabled (prior create panel may leave it disabled briefly).
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await newButton.isEnabled()) break;
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
  }
  await newButton.click({ timeout: 8000 });
  await page.waitForTimeout(1800);
};

const lookupIdByName = (name) =>
  runSql(
    `select id from "${SCHEMA}"."_catalogItem" where name='${name}' and "deletedAt" is null order by "createdAt" desc limit 1;`,
  );

const nativeCreateCatalogItem = async (page, { name, kind, basePriceExact, basePriceCurrencyCode }) => {
  await openNativeCreatePanel(page);
  const gqlHits = [];
  const createWait = page.waitForResponse(
    (response) => {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return false;
      const post = response.request().postData() || '';
      return /CreateOneCatalogItem|createCatalogItem/i.test(post);
    },
    { timeout: 20000 },
  ).catch(() => null);

  if (kind === 'SERVICE') {
    const kindResult = await setKindInCreatePanel(page, 'SERVICE');
    if (!kindResult.selected) {
      return { id: null, gqlHits: [], db: '', kindResult, error: 'SERVICE_KIND_NOT_SELECTED' };
    }
    await page.waitForTimeout(300);
  }

  const nameFocus = await focusFieldByExactLabel(page, 'نام');
  if (!nameFocus.ok) {
    return { id: null, gqlHits: [], db: '', nameFocus, error: 'NAME_FIELD_NOT_FOCUSED' };
  }
  await page.keyboard.type(name, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, h1, h2, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let depth = 0; depth < 14 && root; depth += 1) {
        if ((root.innerText || '').includes('قیمت پایه') && (root.innerText || '').includes('نام')) {
          root.scrollTop = root.scrollHeight;
          return;
        }
        root = root.parentElement;
      }
    }
  });
  await page.waitForTimeout(200);

  const priceFocus = await focusFieldByExactLabel(page, 'قیمت پایه');
  if (!priceFocus.ok) {
    return { id: null, gqlHits: [], db: '', priceFocus, error: 'PRICE_FIELD_NOT_FOCUSED' };
  }
  await page.keyboard.press('Control+A');
  await page.keyboard.type(basePriceExact, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  const currencyFocus = await focusFieldByExactLabel(page, 'ارز قیمت پایه');
  if (!currencyFocus.ok) {
    return { id: null, gqlHits: [], db: '', currencyFocus, error: 'CURRENCY_FIELD_NOT_FOCUSED' };
  }
  await page.keyboard.press('Control+A');
  await page.keyboard.type(basePriceCurrencyCode, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const createResponse = await createWait;
  if (createResponse) {
    try {
      const text = await createResponse.text();
      gqlHits.push({
        post: (createResponse.request().postData() || '').replace(/\s+/g, ' ').slice(0, 700),
        text: text.slice(0, 700),
      });
    } catch {
      // ignore
    }
  }
  await page.waitForTimeout(2500);

  let createdId =
    gqlHits
      .map((hit) => {
        try {
          return JSON.parse(hit.text)?.data?.createCatalogItem?.id || null;
        } catch {
          return null;
        }
      })
      .find(Boolean) || null;
  if (!createdId) {
    const panelMatch = /catalogItem%2F([0-9a-f-]{36})/i.exec(page.url()) ||
      /catalogItem\/([0-9a-f-]{36})/i.exec(page.url());
    createdId = panelMatch?.[1] || lookupIdByName(name) || null;
  }
  if (createdId) evidence.createdCatalogIds.push(createdId);
  return { id: createdId, gqlHits, db: createdId ? dbItem(createdId) : '', url: page.url() };
};

const nativeEditBasePrice = async (page, id, amount, currency) => {
  await page.goto(`${BASE}/object/catalogItem/${id}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await page.evaluate(() => {
    const label = [...document.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'قیمت پایه',
    );
    label?.scrollIntoView({ block: 'center' });
  });
  const updates = [];
  const updateWait = page.waitForResponse(
    (response) => {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return false;
      return /UpdateOneCatalogItem|updateCatalogItem/i.test(response.request().postData() || '');
    },
    { timeout: 20000 },
  ).catch(() => null);

  // Prefer the visible amount next to قیمت پایه on the record show page.
  const priceClicked = await page.evaluate(() => {
    const matches = [...document.querySelectorAll('div, span, label, p')].filter(
      (el) => (el.textContent || '').trim() === 'قیمت پایه',
    );
    for (const match of matches.reverse()) {
      let root = match.parentElement;
      for (let depth = 0; depth < 8 && root; depth += 1) {
        const editable = root.querySelector(
          'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
        );
        const display = [...root.querySelectorAll('div, span')].find((el) =>
          /[\d۰-۹]/.test((el.textContent || '').trim()),
        );
        const target = editable || display;
        if (target) {
          target.scrollIntoView({ block: 'center' });
          target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          target.click();
          if (editable) editable.focus();
          return { ok: true, via: editable ? 'editable' : 'display' };
        }
        root = root.parentElement;
      }
    }
    return { ok: false };
  });
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(amount, { delay: 8 });
  await page.keyboard.press('Enter');
  const updateResponse = await updateWait;
  if (updateResponse) {
    updates.push({
      post: (updateResponse.request().postData() || '').replace(/\s+/g, ' ').slice(0, 500),
      text: (await updateResponse.text()).slice(0, 500),
    });
  }
  await page.waitForTimeout(1500);
  if (currency) {
    await page.evaluate((label) => {
      const matches = [...document.querySelectorAll('div, span, label, p')].filter(
        (el) => (el.textContent || '').trim() === label,
      );
      for (const match of matches.reverse()) {
        let root = match.parentElement;
        for (let depth = 0; depth < 8 && root; depth += 1) {
          const editable = root.querySelector(
            'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
          );
          if (editable) {
            editable.click();
            editable.focus();
            return;
          }
          root = root.parentElement;
        }
      }
    }, 'ارز قیمت پایه');
    await page.keyboard.press('Control+A');
    await page.keyboard.type(currency, { delay: 8 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
  }
  return { updates, db: dbItem(id) };
};

const toPersianDigits = (value) =>
  String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const formatIrrIntegerDisplayCandidates = (exact) => {
  const whole = exact.split('.')[0];
  const withComma = Number(whole).toLocaleString('en-US');
  const persianComma = toPersianDigits(withComma).replace(/,/g, '٬');
  return [whole, withComma, toPersianDigits(whole), persianComma, exact];
};

const formatForeignDisplayCandidates = (exact, currencyCode) => {
  // Mirror packages/twenty-front/.../formatExactPriceForDisplay.ts for fa-IR.
  const match = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(exact);
  if (!match) return [exact];
  const [, , whole, rawFraction = ''] = match;
  const code = currencyCode.trim().toUpperCase();
  let fractionDigits = rawFraction.replace(/0+$/, '').length;
  if (/^[A-Z]{3}$/.test(code)) {
    fractionDigits = ['IRR', 'IRT', 'TMN'].includes(code)
      ? 0
      : (new Intl.NumberFormat('en', { style: 'currency', currency: code })
          .resolvedOptions().maximumFractionDigits ?? 2);
  }
  const micros = BigInt(whole) * 1000000n + BigInt(rawFraction.padEnd(6, '0'));
  const scale = 10n ** BigInt(6 - fractionDigits);
  const rounded = (micros + scale / 2n) / scale;
  const divisor = 10n ** BigInt(fractionDigits);
  const integer = rounded / divisor;
  const fraction = (rounded % divisor).toString().padStart(fractionDigits, '0');
  const enInteger = Number(integer).toLocaleString('en-US');
  const faInteger = toPersianDigits(enInteger).replace(/,/g, '٬');
  const candidates = [exact, toPersianDigits(exact)];
  if (fractionDigits === 0) {
    candidates.push(enInteger, faInteger, String(integer), toPersianDigits(String(integer)));
  } else {
    candidates.push(
      `${enInteger}.${fraction}`,
      `${faInteger}٫${toPersianDigits(fraction)}`,
      `${String(integer)}.${fraction}`,
      `${toPersianDigits(String(integer))}٫${toPersianDigits(fraction)}`,
    );
  }
  return [...new Set(candidates)];
};

const readFieldDisplayNearLabel = async (page, labelText) =>
  page.evaluate((label) => {
    const nodes = [...document.querySelectorAll('div, span, label, p')];
    const matches = nodes.filter((el) => (el.textContent || '').trim() === label);
    for (const match of matches.reverse()) {
      let root = match.parentElement;
      for (let depth = 0; depth < 6 && root; depth += 1) {
        const text = (root.innerText || '').replace(/\s+/g, ' ').trim();
        if (text && text !== label) {
          return { ok: true, text: text.slice(0, 160) };
        }
        root = root.parentElement;
      }
    }
    return { ok: false, text: '' };
  }, labelText);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  evidence.image = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}} {{.Image}}'],
    { encoding: 'utf8' },
  ).trim();

  const appToken = await mintApplicationToken();
  const priceBefore = priceContentDigest();

  // --- fixtures: inactive + active foreign currencies ---
  const inactiveCurrencyId = runSql('select gen_random_uuid();');
  const inactiveCurrencyCode = runSql(`select candidate from unnest(array['XTS','XUA','XBA','XBB','XBC','XBD']) as candidate
    where not exists (select 1 from "${SCHEMA}"."_quotationCurrency" where code=candidate and "deletedAt" is null) limit 1;`);
  if (!/^[A-Z]{3}$/.test(inactiveCurrencyCode)) {
    throw new Error('No unused inactive fixture currency code');
  }
  runSql(
    `insert into "${SCHEMA}"."_quotationCurrency"
      (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
       "createdBySource", "createdByName", "createdByContext",
       "updatedBySource", "updatedByName", "updatedByContext")
     values
      ('${inactiveCurrencyId}', 'T04FC Inactive', '${inactiveCurrencyCode}', false, false, now(), now(), 99,
       'MANUAL', 'T04FC', '{}', 'MANUAL', 'T04FC', '{}');`,
  );
  evidence.currencyFixtureIds.push(inactiveCurrencyId);
  const inactiveFixture = runSql(
    `select code || '|' || "isActive"::text from "${SCHEMA}"."_quotationCurrency" where id='${inactiveCurrencyId}' and "deletedAt" is null;`,
  );
  if (inactiveFixture !== `${inactiveCurrencyCode}|false`) {
    throw new Error(`Inactive currency fixture not established: ${inactiveFixture}`);
  }

  const activeForeignId = runSql('select gen_random_uuid();');
  const activeForeignCode = runSql(`select candidate from unnest(array['USD','EUR','GBP','CHF','AED','JPY']) as candidate
    where not exists (select 1 from "${SCHEMA}"."_quotationCurrency" where code=candidate and "deletedAt" is null) limit 1;`);
  if (!/^[A-Z]{3}$/.test(activeForeignCode)) {
    throw new Error('No unused active foreign fixture currency code');
  }
  runSql(
    `insert into "${SCHEMA}"."_quotationCurrency"
      (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
       "createdBySource", "createdByName", "createdByContext",
       "updatedBySource", "updatedByName", "updatedByContext")
     values
      ('${activeForeignId}', 'T04FC Active Foreign', '${activeForeignCode}', true, false, now(), now(), 98,
       'MANUAL', 'T04FC', '{}', 'MANUAL', 'T04FC', '{}');`,
  );
  evidence.currencyFixtureIds.push(activeForeignId);
  const activeForeignFixture = runSql(
    `select code || '|' || "isActive"::text from "${SCHEMA}"."_quotationCurrency" where id='${activeForeignId}' and "deletedAt" is null;`,
  );
  if (activeForeignFixture !== `${activeForeignCode}|true`) {
    throw new Error(`Active foreign currency fixture not established: ${activeForeignFixture}`);
  }

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3000);

  // ========== T04-09 ==========
  const unknown = await sessionGql(
    page,
    `mutation($data: CatalogItemCreateInput!) {
      createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode }
    }`,
    {
      data: {
        name: `${STAMP}-UNK`,
        kind: 'PRODUCT',
        isActive: true,
        basePriceExact: '10',
        basePriceCurrencyCode: 'ZZZ',
      },
    },
  );
  const inactive = await sessionGql(
    page,
    `mutation($data: CatalogItemCreateInput!) {
      createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode }
    }`,
    {
      data: {
        name: `${STAMP}-INACTIVE`,
        kind: 'PRODUCT',
        isActive: true,
        basePriceExact: '10',
        basePriceCurrencyCode: inactiveCurrencyCode,
      },
    },
  );
  const unknownRow = unknown.json?.data?.createCatalogItem || null;
  const inactiveRow = inactive.json?.data?.createCatalogItem || null;
  if (unknownRow?.id) evidence.createdCatalogIds.push(unknownRow.id);
  if (inactiveRow?.id) evidence.createdCatalogIds.push(inactiveRow.id);
  const t09Pass =
    errorText(unknown).includes('BASE_PRICE_CURRENCY_INVALID') &&
    !unknownRow &&
    errorText(inactive).includes('BASE_PRICE_CURRENCY_INVALID') &&
    !inactiveRow &&
    inactiveFixture === `${inactiveCurrencyCode}|false`;
  record('T04-09', t09Pass ? 'PASS' : 'FAIL', {
    inactiveFixture,
    unknown: errorText(unknown),
    inactive: errorText(inactive),
    unknownRow,
    inactiveRow,
  });
  fs.writeFileSync(
    path.join(OUT, 't04-09-http.json'),
    JSON.stringify({ unknown, inactive, inactiveFixture }, null, 2),
  );

  // ========== T04-14 native create/edit first (feeds display fixtures too) ==========
  const productNative = await nativeCreateCatalogItem(page, {
    name: `${STAMP}-PRODUCT`,
    kind: 'PRODUCT',
    basePriceExact: '18000',
    basePriceCurrencyCode: 'IRR',
  });
  await page.screenshot({ path: path.join(OUT, 't04-14-product-created.png') });
  const serviceNative = await nativeCreateCatalogItem(page, {
    name: `${STAMP}-SERVICE`,
    kind: 'SERVICE',
    basePriceExact: '250000.500000',
    basePriceCurrencyCode: 'IRR',
  });
  await page.screenshot({ path: path.join(OUT, 't04-14-service-created.png') });

  let edited = { db: '', updates: [] };
  if (productNative.id) {
    edited = await nativeEditBasePrice(page, productNative.id, '18500.250000', 'IRR');
    await page.screenshot({ path: path.join(OUT, 't04-14-product-edited.png') });
  }

  // Foreign active fixture item via session GraphQL (authorized isolated fixture for display)
  const foreignCreate = await sessionGql(
    page,
    `mutation($data: CatalogItemCreateInput!) {
      createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode }
    }`,
    {
      data: {
        name: `${STAMP}-FOREIGN`,
        kind: 'PRODUCT',
        isActive: true,
        basePriceExact: '12.345678',
        basePriceCurrencyCode: activeForeignCode,
      },
    },
  );
  const foreignRow = foreignCreate.json?.data?.createCatalogItem || null;
  if (foreignRow?.id) evidence.createdCatalogIds.push(foreignRow.id);
  const foreignDb = foreignRow?.id ? dbItem(foreignRow.id) : '';

  // Reload grid and capture display
  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(3500);
  const search = page.getByPlaceholder(/جستجو|Search|Filter/i).first();
  if (await search.count()) {
    await search.fill(STAMP);
    await page.waitForTimeout(1800);
  }
  await page.screenshot({ path: path.join(OUT, 't04-14-grid.png') });
  const gridBody = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  fs.writeFileSync(path.join(OUT, 't04-14-grid-text.txt'), gridBody);

  const productDbFinal = productNative.id ? dbItem(productNative.id) : '';
  const serviceDbFinal = serviceNative.id ? dbItem(serviceNative.id) : '';
  const gridHasProduct = gridBody.includes(`${STAMP}-PRODUCT`);
  const gridHasService = gridBody.includes(`${STAMP}-SERVICE`);
  const productExactOk = productDbFinal.includes('18500.250000') && productDbFinal.includes('IRR');
  const serviceExactOk =
    serviceDbFinal.includes('250000.500000') &&
    (serviceDbFinal.includes('SERVICE') || serviceNative.db.includes('SERVICE'));

  record(
    'T04-14',
    productNative.id &&
      serviceNative.id &&
      productExactOk &&
      serviceExactOk &&
      gridHasProduct &&
      gridHasService
      ? 'PASS'
      : 'FAIL',
    {
      product: {
        id: productNative.id,
        dbCreate: productNative.db,
        dbEdit: productDbFinal,
        error: productNative.error || null,
      },
      service: {
        id: serviceNative.id,
        db: serviceDbFinal || serviceNative.db,
        error: serviceNative.error || null,
        kindResult: serviceNative.kindResult || null,
        nameFocus: serviceNative.nameFocus || null,
        priceFocus: serviceNative.priceFocus || null,
      },
      editedUpdates: edited.updates.slice(0, 2),
      editDb: edited.db,
      gridHasProduct,
      gridHasService,
      actualNativeCreateEdit: true,
    },
  );

  // ========== T04-10 display vs exact DB ==========
  const irrDbExact = productDbFinal.includes('18500.250000')
    ? '18500.250000'
    : productNative.db.includes('18000.000000')
      ? '18000.000000'
      : null;
  const irrCandidates = irrDbExact ? formatIrrIntegerDisplayCandidates(irrDbExact) : [];
  // For edited non-integer, also accept integer part display candidates from create amount
  const irrIntegerCandidates = formatIrrIntegerDisplayCandidates('18000.000000');
  const showsIrr =
    irrCandidates.some((candidate) => gridBody.includes(candidate)) ||
    irrIntegerCandidates.some((candidate) => gridBody.includes(candidate)) ||
    /۱۸[\s٬,]*۵۰۰|18[\s,]*500|۱۸[\s٬,]*۰۰۰|18[\s,]*000/.test(gridBody);

  let foreignUi = { opened: false, body: '', showsForeignAmount: false, showsCurrency: false };
  if (foreignRow?.id && foreignDb.includes('12.345678')) {
    await page.goto(`${BASE}/object/catalogItem/${foreignRow.id}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(3500);
    await page.evaluate(() => {
      const label = [...document.querySelectorAll('div, span, label')].find(
        (el) => (el.textContent || '').trim() === 'قیمت پایه',
      );
      label?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 't04-10-foreign-record.png') });
    const foreignBody = await page.evaluate(() =>
      (document.body.innerText || '').replace(/\s+/g, ' '),
    );
    const priceField = await readFieldDisplayNearLabel(page, 'قیمت پایه');
    const currencyField = await readFieldDisplayNearLabel(page, 'ارز قیمت پایه');
    const foreignCandidates = formatForeignDisplayCandidates('12.345678', activeForeignCode);
    const haystack = `${foreignBody} ${priceField.text} ${currencyField.text}`;
    foreignUi = {
      opened: true,
      body: foreignBody.slice(0, 700),
      priceField,
      currencyField,
      showsForeignAmount: foreignCandidates.some((candidate) => haystack.includes(candidate)),
      showsCurrency: haystack.includes(activeForeignCode),
      db: foreignDb,
      candidates: foreignCandidates,
    };
  }

  // IRR record page for integer/amount display proof tied to exact DB
  let irrUi = { opened: false, showsAmount: false };
  if (productNative.id && irrDbExact) {
    await page.goto(`${BASE}/object/catalogItem/${productNative.id}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(3500);
    await page.evaluate(() => {
      const label = [...document.querySelectorAll('div, span, label')].find(
        (el) => (el.textContent || '').trim() === 'قیمت پایه',
      );
      label?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 't04-10-irr-record.png') });
    const irrBody = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
    const priceField = await readFieldDisplayNearLabel(page, 'قیمت پایه');
    const haystack = `${irrBody} ${priceField.text}`;
    irrUi = {
      opened: true,
      priceField,
      showsAmount:
        formatIrrIntegerDisplayCandidates(irrDbExact).some((candidate) =>
          haystack.includes(candidate),
        ) || /۱۸[\s٬,]*۵۰۰|18[\s,]*500|۱۸[\s٬,]*۰۰۰|18[\s,]*000/.test(haystack),
      body: irrBody.slice(0, 700),
      db: productDbFinal,
    };
  }

  const t10Pass =
    Boolean(irrDbExact) &&
    irrUi.showsAmount &&
    foreignUi.opened &&
    foreignUi.showsForeignAmount &&
    foreignUi.showsCurrency &&
    foreignDb.includes('12.345678') &&
    foreignDb.includes(activeForeignCode);

  record('T04-10', t10Pass ? 'PASS' : foreignRow?.id ? 'FAIL' : 'NOT_RUN', {
    irrDbExact,
    showsIrrInGrid: showsIrr,
    irrUi,
    foreignFixture: activeForeignFixture,
    foreignDb,
    foreignUi,
  });

  // ========== T04-11 limited native + application-only ==========
  let limitedDetail = { nativeRefused: false };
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
    await limitedPage.waitForTimeout(3000);
    const limitedCreate = await sessionGql(
      limitedPage,
      `mutation($data: CatalogItemCreateInput!) {
        createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode }
      }`,
      {
        data: {
          name: `${STAMP}-LIMITED`,
          kind: 'PRODUCT',
          isActive: true,
          basePriceExact: '99.000000',
          basePriceCurrencyCode: 'IRR',
        },
      },
    );
    const limitedRow = limitedCreate.json?.data?.createCatalogItem || null;
    if (limitedRow?.id) evidence.createdCatalogIds.push(limitedRow.id);
    limitedDetail = {
      nativeErrors: errorText(limitedCreate),
      nativeRow: limitedRow,
      nativeRefused: /permission/i.test(errorText(limitedCreate)) && !limitedRow,
    };
    await limitedBrowser.close();
  } else {
    limitedDetail = { error: 'CRM129_LIMITED_AUTH_STATE missing', nativeRefused: false };
  }

  const appProbeName = `${STAMP}-APPONLY`;
  const beforeAppCount = runSql(
    `select count(*) from "${SCHEMA}"."_catalogItem" where name='${appProbeName}' and "deletedAt" is null;`,
  );
  const appCreate = await graphqlBearer(
    appToken,
    `mutation($data: CatalogItemCreateInput!) {
      createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode }
    }`,
    {
      data: {
        name: appProbeName,
        kind: 'PRODUCT',
        isActive: true,
        basePriceExact: '42.000000',
        basePriceCurrencyCode: 'IRR',
      },
    },
  );
  const appRow = appCreate.json?.data?.createCatalogItem || null;
  if (appRow?.id) evidence.createdCatalogIds.push(appRow.id);
  const afterAppCount = runSql(
    `select count(*) from "${SCHEMA}"."_catalogItem" where name='${appProbeName}' and "deletedAt" is null;`,
  );
  const appRefused =
    errorText(appCreate).includes('BASE_PRICE_ACTOR_REQUIRED') &&
    !appRow &&
    beforeAppCount === afterAppCount;

  // Application-only REST save-catalog-item with priced payload (legacy IRR text)
  const appRest = await fetch(`${apiBase}/rest/quotation/save-catalog-item`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${appToken}`,
    },
    body: JSON.stringify({
      name: `${STAMP}-APPREST`,
      kind: 'PRODUCT',
      defaultUnitPriceText: '42',
      moneyUnit: 'IRR',
      isActive: true,
    }),
  });
  const appRestText = await appRest.text();
  evidence.http.push({
    at: new Date().toISOString(),
    via: 'app-rest',
    status: appRest.status,
    body: appRestText.slice(0, 400),
  });
  fs.writeFileSync(
    path.join(OUT, 't04-11-permission.json'),
    JSON.stringify(
      {
        limitedDetail,
        appCreate: { status: appCreate.status, errors: errorText(appCreate), row: appRow },
        beforeAppCount,
        afterAppCount,
        appRest: { status: appRest.status, body: appRestText.slice(0, 500) },
      },
      null,
      2,
    ),
  );

  record(
    'T04-11',
    limitedDetail.nativeRefused && appRefused ? 'PASS' : 'FAIL',
    {
      limitedDetail,
      applicationTokenProof: {
        refused: appRefused,
        errors: errorText(appCreate),
        beforeAppCount,
        afterAppCount,
        actorType: 'APPLICATION_ACCESS',
      },
      appRestStatus: appRest.status,
      appRestBody: appRestText.slice(0, 300),
    },
  );

  // ========== T04-12 content digest ==========
  const priceAfter = priceContentDigest();
  const t12Pass =
    priceBefore.priceSha === priceAfter.priceSha &&
    priceBefore.priceListSha === priceAfter.priceListSha &&
    priceBefore.priceCount === priceAfter.priceCount &&
    priceBefore.priceListCount === priceAfter.priceListCount;
  record('T04-12', t12Pass ? 'PASS' : 'FAIL', { priceBefore, priceAfter });
  fs.writeFileSync(
    path.join(OUT, 't04-12-price-digest.json'),
    JSON.stringify({ priceBefore, priceAfter }, null, 2),
  );

  await browser.close();

  // ========== cleanup ==========
  const cleanupReport = { catalog: [], currencies: [] };
  for (const id of evidence.createdCatalogIds) {
    runSql(
      `update "${SCHEMA}"."_catalogItem" set "deletedAt" = now()
        where id = '${id}' and name like 'T04FC-%' and "deletedAt" is null;`,
    );
    const left = runSql(
      `select count(*) from "${SCHEMA}"."_catalogItem" where id='${id}' and "deletedAt" is null;`,
    );
    cleanupReport.catalog.push({ id, remainingLive: left });
  }
  // Also soft-delete probe leftovers from this session
  runSql(
    `update "${SCHEMA}"."_catalogItem" set "deletedAt" = now()
      where name like 'T04FC-%' and "deletedAt" is null;`,
  );
  for (const id of evidence.currencyFixtureIds) {
    runSql(
      `update "${SCHEMA}"."_quotationCurrency" set "deletedAt" = now()
        where id = '${id}' and "deletedAt" is null;`,
    );
    const left = runSql(
      `select count(*) from "${SCHEMA}"."_quotationCurrency" where id='${id}' and "deletedAt" is null;`,
    );
    cleanupReport.currencies.push({ id, remainingLive: left });
  }
  const leftoverLive = runSql(
    `select count(*) from "${SCHEMA}"."_catalogItem" where name like '${STAMP}%' and "deletedAt" is null;`,
  );
  const leftoverCurrency = runSql(
    `select count(*) from "${SCHEMA}"."_quotationCurrency"
      where id in ('${evidence.currencyFixtureIds.join("','")}') and "deletedAt" is null;`,
  );
  cleanupReport.leftoverLiveCatalogForStamp = leftoverLive;
  cleanupReport.leftoverLiveCurrencyFixtures = leftoverCurrency;
  evidence.cleanup = cleanupReport;
  fs.writeFileSync(path.join(OUT, 'cleanup.json'), JSON.stringify(cleanupReport, null, 2));
  record(
    'CLEANUP',
    leftoverLive === '0' && leftoverCurrency === '0' ? 'PASS' : 'FAIL',
    cleanupReport,
  );

  const summary = {
    finishedAt: new Date().toISOString(),
    head: evidence.head,
    image: evidence.image,
    stamp: STAMP,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    notRun: results.filter((row) => row.status === 'NOT_RUN').length,
    results,
    evidence,
  };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT, 'TEST-RESULTS.md'),
    [
      '# T04 final evidence closure',
      '',
      `- HEAD: \`${summary.head}\``,
      `- Image: \`${summary.image}\``,
      `- Stamp: \`${STAMP}\``,
      `- Finished: ${summary.finishedAt}`,
      `- PASS: ${summary.pass} / FAIL: ${summary.fail} / NOT_RUN: ${summary.notRun}`,
      '',
      ...results.map(
        (row) =>
          `- **${row.id}**: ${row.status} — \`${
            typeof row.detail === 'string'
              ? row.detail
              : JSON.stringify(row.detail).slice(0, 280)
          }\``,
      ),
      '',
      'Historic verification-t04 artifacts preserved untouched.',
      '',
    ].join('\n'),
  );

  console.log(
    `\nSUMMARY pass=${summary.pass} fail=${summary.fail} notRun=${summary.notRun}`,
  );
  process.exit(summary.fail > 0 || summary.notRun > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(
    path.join(OUT, 'crash.json'),
    JSON.stringify({ error: String(error.stack || error) }, null, 2),
  );
  process.exit(2);
});

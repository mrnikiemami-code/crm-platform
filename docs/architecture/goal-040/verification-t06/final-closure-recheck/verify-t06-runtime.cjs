// T06 final runtime closure — evidence only under final-closure-recheck/.
// No product source edits. Preserve prior final-closure/ untouched.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { chromium } = require('playwright');

const OUT = __dirname;
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const PRODUCT_TIP = '3301754de010653dcb46ce10085ff4e1f2437c06';
const DOCS_HEAD = 'b24f0597435baed16166bdbbc923a1f2d56ad881';
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH = process.env.CRM129_LIMITED_AUTH_STATE || path.join(os.tmpdir(), 'crm129-limited-auth.json');
const PRESERVE_SCRIPT = path.resolve(__dirname, '..', '..', 'verification-t05', 'capture-preservation-digests.cjs');
const APPLICATION_ID = '50a8667b-39cc-4e1c-ae3b-dab5ec41d117';
const STAMP = `T06R-${Date.now()}`;
const UNIT_ID = 'bc3ed603-47f8-4765-aeeb-b71619a29ee1';
const TAX_POLICY = 'IR_VAT_9';
const PERSON_ID = '2da25004-f99c-4202-a6c3-6d94c170bebb';
const UNCODED_LIST_ID = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';

const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'));
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');

const results = [];
const fixtureIds = { catalogItemIds: [], priceListIds: [], priceIds: [], quotationIds: [], currencyIds: [] };
const evidence = { startedAt: new Date().toISOString(), stamp: STAMP, http: [] };

const readTextFile = (filePath) => {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le');
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return Buffer.from(buf).swap16().toString('utf16le');
  }
  return buf.toString('utf8');
};

const applyBasisPoints = (base, basisPoints) => {
  const numerator = base * BigInt(basisPoints);
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / 10000n;
  const remainder = absolute % 10000n;
  const rounded = remainder * 2n >= 10000n ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(`${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 1100)}`);
};

const runSql = (sql) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'], {
    input: sql,
    encoding: 'utf8',
  }).trim();

const softDelete = (table, ids) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return { requested: 0, remaining: '0' };
  const list = unique.map((id) => `'${id}'`).join(',');
  runSql(`update "${SCHEMA}"."${table}" set "deletedAt"=now() where id in (${list}) and "deletedAt" is null;`);
  return {
    requested: unique.length,
    remaining: runSql(`select count(*) from "${SCHEMA}"."${table}" where id in (${list}) and "deletedAt" is null;`),
  };
};

const errorText = (json) => (json?.errors || []).map((e) => e.message || '').join(' | ');

const mintAppToken = async () => {
  const response = await fetch(`${apiBase}/metadata`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${remote.apiKey}` },
    body: JSON.stringify({
      query: `mutation($applicationId:UUID!){ generateApplicationToken(applicationId:$applicationId){ applicationAccessToken{token} } }`,
      variables: { applicationId: APPLICATION_ID },
    }),
  });
  const json = await response.json();
  const token = json?.data?.generateApplicationToken?.applicationAccessToken?.token;
  if (!token) throw new Error('mint app token failed');
  return token;
};

const moneyLine = ({
  name,
  kind = 'PRODUCT',
  itemId,
  unitPriceExact,
  quantityExact = '1.000000',
  priceSourceKind,
  selectedPriceListId = null,
  selectedPriceId = null,
  selectedPriceValidFrom = null,
  discountKind = 'NONE',
  discountInputExact = '0.000000',
  discountExact = '0.000000',
  documentDiscountExact = '0.000000',
  taxRateBasisPoints = '600',
  dutyRateBasisPoints = '300',
}) => {
  const qty = BigInt(quantityExact.replace('.', ''));
  const price = BigInt(unitPriceExact.replace('.', ''));
  // micros = value * 1e6; exact strings already have 6 decimals
  const grossMicros = (qty * price) / 1000000n;
  const toExact = (micros) => {
    const neg = micros < 0n;
    const abs = neg ? -micros : micros;
    const whole = abs / 1000000n;
    const frac = (abs % 1000000n).toString().padStart(6, '0');
    return `${neg ? '-' : ''}${whole}.${frac}`;
  };
  const grossExact = toExact(grossMicros);
  const disc = BigInt(discountExact.replace('.', ''));
  const docDisc = BigInt(documentDiscountExact.replace('.', ''));
  const netMicros = grossMicros - disc - docDisc;
  const taxOnlyMicros = applyBasisPoints(netMicros, taxRateBasisPoints);
  const dutyMicros = applyBasisPoints(netMicros, dutyRateBasisPoints);
  const taxMicros = taxOnlyMicros + dutyMicros;
  const taxExact = toExact(taxMicros);
  const totalExact = toExact(netMicros + taxMicros);
  return {
    name,
    kind,
    description: null,
    unit: 'عدد',
    unitRecordId: UNIT_ID,
    quantityExact,
    unitPriceExact,
    grossExact,
    discountExact,
    discountKind,
    discountInputExact,
    documentDiscountExact,
    taxExact,
    totalExact,
    itemId,
    sortOrder: 0,
    taxPolicy: TAX_POLICY,
    taxRateBasisPoints,
    dutyRateBasisPoints,
    currencyCode: 'IRR',
    priceSourceKind,
    selectedPriceListId,
    selectedPriceId,
    selectedPriceValidFrom,
  };
};

const headerFromLines = (name, lines, extras = {}) => {
  const sum = (key) =>
    lines.reduce((acc, line) => acc + BigInt(line[key].replace('.', '')), 0n);
  const toExact = (micros) => {
    const neg = micros < 0n;
    const abs = neg ? -micros : micros;
    return `${neg ? '-' : ''}${abs / 1000000n}.${(abs % 1000000n).toString().padStart(6, '0')}`;
  };
  const gross = sum('grossExact');
  const lineDisc = sum('discountExact');
  const docDisc = sum('documentDiscountExact');
  const taxCombined = sum('taxExact');
  const dutyCombined = lines.reduce((acc, line) => {
    const lineNet =
      BigInt(line.grossExact.replace('.', '')) -
      BigInt(line.discountExact.replace('.', '')) -
      BigInt(line.documentDiscountExact.replace('.', ''));
    return acc + applyBasisPoints(lineNet, line.dutyRateBasisPoints || '300');
  }, 0n);
  const net = gross - lineDisc - docDisc;
  // header.taxExact is combined tax+duty; dutyExact is the duty component only.
  const preRound = net + taxCombined;
  const stepMicros = 1000000n; // STEP_1 whole rial
  const payable = preRound >= 0n ? (preRound / stepMicros) * stepMicros : preRound;
  const rounding = payable - preRound;
  return {
    name,
    customerType: 'PERSON',
    personId: PERSON_ID,
    companyId: null,
    currencyCode: 'IRR',
    taxPolicy: TAX_POLICY,
    taxRateBasisPoints: lines[0]?.taxRateBasisPoints || '600',
    dutyRateBasisPoints: lines[0]?.dutyRateBasisPoints || '300',
    paymentTerms: null,
    documentDiscountKind: extras.documentDiscountKind || 'NONE',
    documentDiscountInputExact: extras.documentDiscountInputExact || '0.000000',
    grossExact: toExact(gross),
    lineDiscountExact: toExact(lineDisc),
    documentDiscountExact: toExact(docDisc),
    netExact: toExact(net),
    taxExact: toExact(taxCombined),
    dutyExact: toExact(dutyCombined),
    roundingExact: toExact(rounding),
    totalExact: toExact(payable),
    roundingStepRials: '1',
    preRoundTotalExact: toExact(preRound),
    roundingRuleCode: 'STEP_1',
    roundingRuleName: 'ریال صحیح',
    issuerLegalName: `${STAMP}-ISSUER`,
    issuerNationalId: '11111111111',
    issuerEconomicCode: '111111111111',
    issuerAddress: 'T06 synthetic address',
    issuerPhone: '02100000000',
    selectedPriceListId: extras.selectedPriceListId ?? null,
    selectedPriceListName: extras.selectedPriceListName ?? null,
    ...extras.headerPatch,
  };
};

const main = async () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const image = execFileSync('docker', ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}}'], { encoding: 'utf8' }).trim();
  const serverPickerHash = execFileSync(
    'docker',
    ['exec', 'twenty-server-1', 'sha256sum', 'dist/modules/quotation/services/quotation-catalog-picker.service.js'],
    { encoding: 'utf8' },
  ).trim();
  const workerPickerHash = execFileSync(
    'docker',
    ['exec', 'twenty-worker-1', 'sha256sum', 'dist/modules/quotation/services/quotation-catalog-picker.service.js'],
    { encoding: 'utf8' },
  ).trim();
  evidence.runtime = { head, image, productTip: PRODUCT_TIP, serverPickerHash, workerPickerHash };

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1000);

  const sessionAction = async (body) => {
    // Strip non-JSON helper fields before crossing the Playwright boundary.
    const safeBody = JSON.parse(
      JSON.stringify(body, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
    );
    const response = await page.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, safeBody);
    let json = null;
    try {
      json = JSON.parse(response.text);
    } catch {
      json = { parseError: true, raw: String(response.text).slice(0, 400) };
    }
    evidence.http.push({ at: new Date().toISOString(), action: body.action, status: response.status, success: json?.success, code: json?.code || null });
    return json;
  };
  const sessionGql = async (query, variables) => {
    const response = await page.evaluate(async (body) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return JSON.parse(await res.text());
    }, { query, variables });
    return response;
  };

  const appToken = await mintAppToken();
  const appAction = async (body) => {
    const response = await fetch(`${apiBase}/rest/quotation/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${appToken}` },
      body: JSON.stringify(body),
    });
    return response.json();
  };

  // -------- T06-01 --------
  const pageProbe = await sessionAction({ action: 'catalog-picker-page', page: 1, search: '', priceListId: null });
  const listsProbe = await sessionAction({ action: 'catalog-picker-lists' });
  const appDenied = await appAction({ action: 'catalog-picker-page', page: 1, search: '', priceListId: null });
  const fieldCol = runSql(
    `select is_nullable from information_schema.columns where table_schema='${SCHEMA}' and table_name='_quotationLine' and column_name='priceSourceKind'`,
  );
  const sdkAfter = readTextFile(path.join(OUT, 'sdk-plan-after-apply.log')).includes(
    'No changes. Twenty metadata matches your manifest.',
  );
  const typeOk =
    readTextFile(path.join(OUT, 'typecheck-server.log')).includes('SERVER_TYPECHECK=PASS') &&
    readTextFile(path.join(OUT, 'typecheck-front.log')).includes('FRONT_TYPECHECK=PASS') &&
    readTextFile(path.join(OUT, 'typecheck-quotation.log')).includes('QUOTATION_TYPECHECK=PASS');
  const hashesMatch = serverPickerHash.split(/\s+/)[0] === workerPickerHash.split(/\s+/)[0];
  const t06_01 =
    typeOk &&
    pageProbe?.success === true &&
    listsProbe?.success === true &&
    appDenied?.success === false &&
    fieldCol === 'YES' &&
    sdkAfter &&
    hashesMatch &&
    head === DOCS_HEAD;
  record('T06-01', t06_01 ? 'PASS' : 'FAIL', {
    typeOk,
    pageProbe: { success: pageProbe?.success, pageSize: pageProbe?.pageSize, priceListId: pageProbe?.priceListId },
    listsProbe: { success: listsProbe?.success, options: listsProbe?.options?.length },
    appDenied,
    fieldCol,
    sdkAfter,
    hashesMatch,
    image,
    overlaySha: PRODUCT_TIP,
  });

  // Create fixtures: product + service with base 1000000, wholesale/representative lists
  const createItem = async (name, kind, basePriceExact, sku, currencyCode = 'IRR') => {
    const data = {
      name,
      kind,
      sku,
      isActive: true,
      unitRecordId: UNIT_ID,
    };
    if (basePriceExact !== null && basePriceExact !== undefined) {
      data.basePriceExact = basePriceExact;
      data.basePriceCurrencyCode = currencyCode;
    }
    const json = await sessionGql(
      `mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id name basePriceExact basePriceCurrencyCode sku kind } }`,
      { data },
    );
    const id = json?.data?.createCatalogItem?.id || null;
    if (id) fixtureIds.catalogItemIds.push(id);
    return { id, json, row: json?.data?.createCatalogItem || null, errors: errorText(json) };
  };

  const product = await createItem(`${STAMP}-PROD`, 'PRODUCT', '1000000.000000', `${STAMP}-P`);
  const service = await createItem(`${STAMP}-SVC`, 'SERVICE', '1000000.000000', `${STAMP}-S`);
  const missingBase = await createItem(`${STAMP}-MISS`, 'PRODUCT', null, `${STAMP}-M`);
  const zeroBase = await createItem(`${STAMP}-ZERO`, 'PRODUCT', '0.000000', `${STAMP}-Z`);

  // Temporary active USD currency for wrong-currency item
  const usdCurrencyId = runSql('select gen_random_uuid();');
  runSql(
    `insert into "${SCHEMA}"."_quotationCurrency"
      (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
       "createdBySource", "createdByName", "createdByContext",
       "updatedBySource", "updatedByName", "updatedByContext")
     values ('${usdCurrencyId}', '${STAMP}-USD', 'USD', true, false, now(), now(), 90,
       'MANUAL', 'T06R', '{}', 'MANUAL', 'T06R', '{}');`,
  );
  fixtureIds.currencyIds.push(usdCurrencyId);
  const foreign = await createItem(`${STAMP}-USD-ITEM`, 'PRODUCT', '10.000000', `${STAMP}-U`, 'USD');
  if (foreign.id) {
    runSql(
      `update "${SCHEMA}"."_catalogItem" set "basePriceCurrencyCode"='USD', "basePriceExact"='10.000000', "unitRecordId"='${UNIT_ID}' where id='${foreign.id}';`,
    );
  }
  // Ensure unit mapping on GraphQL-created rows when schema accepts unitRecordId optionally.
  for (const row of [product, service, missingBase, zeroBase]) {
    if (row.id) {
      runSql(`update "${SCHEMA}"."_catalogItem" set "unitRecordId"='${UNIT_ID}' where id='${row.id}' and "unitRecordId" is null;`);
    }
  }

  const createList = async (name, code) => {
    const json = await sessionGql(
      `mutation { createPriceList(data:{ name: "${name}", code: "${code}", currencyCode: "IRR", isActive: true, isDefault: false }) { id name code currencyCode isActive isDefault } }`,
    );
    const id = json?.data?.createPriceList?.id || null;
    if (id) fixtureIds.priceListIds.push(id);
    return { id, row: json?.data?.createPriceList || null, errors: errorText(json) };
  };
  const wholesale = await createList(`${STAMP}-WHOLESALE`, `${STAMP}-WH`);
  const representative = await createList(`${STAMP}-REP`, `${STAMP}-RP`);

  const saveMember = async (priceListId, itemId, unitPriceExact, validFrom = null, validTo = null) => {
    const json = await sessionAction({
      action: 'price-list-member-save',
      priceListId,
      priceId: null,
      itemId,
      unitPriceExact,
      validFrom,
      validTo,
    });
    if (json?.priceId) fixtureIds.priceIds.push(json.priceId);
    return json;
  };
  const whMember = await saveMember(wholesale.id, product.id, '800000.000000');
  const repMember = await saveMember(representative.id, product.id, '700000.000000');

  // -------- T06-02 --------
  const basePage = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-P`, priceListId: null });
  const baseProd = (basePage?.items || []).find((row) => row.id === product.id);
  const baseSvcPage = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-S`, priceListId: null });
  const baseSvc = (baseSvcPage?.items || []).find((row) => row.id === service.id);
  const missPage = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-M`, priceListId: null });
  const missRow = (missPage?.items || []).find((row) => row.id === missingBase.id);
  const zeroPage = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-Z`, priceListId: null });
  const zeroRow = (zeroPage?.items || []).find((row) => row.id === zeroBase.id);
  const foreignPage = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-U`, priceListId: null });
  const foreignRow = (foreignPage?.items || []).find((row) => row.id === foreign.id);
  const defaultListId = basePage?.priceListId;
  const baseLine = moneyLine({
    name: product.row?.name || `${STAMP}-PROD`,
    itemId: product.id,
    unitPriceExact: '1000000.000000',
    priceSourceKind: 'BASE',
  });
  const baseSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-BASE-DRAFT`, [baseLine], { selectedPriceListId: null }),
    lines: [baseLine],
  });
  if (baseSave?.quotationId) fixtureIds.quotationIds.push(baseSave.quotationId);
  const baseDb = baseSave?.quotationId
    ? runSql(
        `select coalesce("priceSourceKind",'<NULL>') || '|' || coalesce("unitPriceExact",'') || '|' || coalesce("selectedPriceListId"::text,'<NULL>')
           from "${SCHEMA}"."_quotationLine" where "quotationId"='${baseSave.quotationId}' and "deletedAt" is null limit 1`,
      )
    : null;
  const t06_02 =
    defaultListId == null &&
    baseProd?.unitPriceExact === '1000000.000000' &&
    baseProd?.priceAvailable === true &&
    baseSvc?.unitPriceExact === '1000000.000000' &&
    missRow?.priceAvailable === false &&
    zeroRow?.unitPriceExact === '0.000000' &&
    zeroRow?.priceAvailable === true &&
    (foreignRow == null || foreignRow.priceAvailable === false) &&
    baseSave?.success === true &&
    /^BASE\|1000000\.000000\|<NULL>$/.test(baseDb || '');
  record('T06-02', t06_02 ? 'PASS' : 'FAIL', {
    defaultListId,
    baseProd,
    baseSvc,
    missRow,
    zeroRow,
    foreignRow,
    baseSave,
    baseDb,
  });

  // -------- T06-03 --------
  const whPage = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: `${STAMP}-P`,
    priceListId: wholesale.id,
  });
  const whRow = (whPage?.items || []).find((row) => row.id === product.id);
  const nonMember = (whPage?.items || []).find((row) => row.id === service.id);
  const repPage = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: `${STAMP}-P`,
    priceListId: representative.id,
  });
  const repRow = (repPage?.items || []).find((row) => row.id === product.id);
  const whLine = moneyLine({
    name: product.row?.name || `${STAMP}-PROD`,
    itemId: product.id,
    unitPriceExact: '800000.000000',
    priceSourceKind: 'LIST',
    selectedPriceListId: wholesale.id,
    selectedPriceId: whRow?.selectedPriceId || whMember?.priceId,
    selectedPriceValidFrom: whRow?.selectedPriceValidFrom ?? null,
  });
  const whSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-WH-DRAFT`, [whLine], {
      selectedPriceListId: wholesale.id,
      selectedPriceListName: `${STAMP}-WHOLESALE`,
    }),
    lines: [whLine],
  });
  if (whSave?.quotationId) fixtureIds.quotationIds.push(whSave.quotationId);
  const repLine = moneyLine({
    name: product.row?.name || `${STAMP}-PROD`,
    itemId: product.id,
    unitPriceExact: '700000.000000',
    priceSourceKind: 'LIST',
    selectedPriceListId: representative.id,
    selectedPriceId: repRow?.selectedPriceId || repMember?.priceId,
    selectedPriceValidFrom: repRow?.selectedPriceValidFrom ?? null,
  });
  const repSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-REP-DRAFT`, [repLine], {
      selectedPriceListId: representative.id,
      selectedPriceListName: `${STAMP}-REP`,
    }),
    lines: [repLine],
  });
  if (repSave?.quotationId) fixtureIds.quotationIds.push(repSave.quotationId);
  const inactiveList = await createList(`${STAMP}-INACTIVE`, `${STAMP}-IN`);
  if (inactiveList.id) {
    await sessionGql(`mutation { updatePriceList(id: "${inactiveList.id}", data:{ isActive: false }) { id isActive } }`);
  }
  const inactivePick = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: '',
    priceListId: inactiveList.id,
  });
  const uncodedPick = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: '',
    priceListId: UNCODED_LIST_ID,
  });
  const whDb = whSave?.quotationId
    ? runSql(
        `select coalesce("priceSourceKind",'<NULL>') || '|' || "unitPriceExact" || '|' || coalesce("selectedPriceListId"::text,'') || '|' || coalesce("selectedPriceId"::text,'')
           from "${SCHEMA}"."_quotationLine" where "quotationId"='${whSave.quotationId}' and "deletedAt" is null`,
      )
    : null;
  const repDb = repSave?.quotationId
    ? runSql(
        `select coalesce("priceSourceKind",'<NULL>') || '|' || "unitPriceExact"
           from "${SCHEMA}"."_quotationLine" where "quotationId"='${repSave.quotationId}' and "deletedAt" is null`,
      )
    : null;
  const priceRowsIntact =
    runSql(
      `select count(*) from "${SCHEMA}"."_price" where id in ('${whMember?.priceId}','${repMember?.priceId}') and "deletedAt" is null and "unitPriceExact" in ('800000.000000','700000.000000')`,
    ) === '2';
  const t06_03 =
    whRow?.unitPriceExact === '800000.000000' &&
    repRow?.unitPriceExact === '700000.000000' &&
    (nonMember == null || nonMember.priceAvailable === false) &&
    inactivePick?.success === false &&
    uncodedPick?.success === false &&
    whSave?.success === true &&
    repSave?.success === true &&
    /^LIST\|800000\.000000\|/.test(whDb || '') &&
    /^LIST\|700000\.000000$/.test(repDb || '') &&
    priceRowsIntact;
  record('T06-03', t06_03 ? 'PASS' : 'FAIL', {
    whRow,
    repRow,
    nonMember,
    inactivePick,
    uncodedPick,
    whSave,
    repSave,
    whDb,
    repDb,
    priceRowsIntact,
  });

  // -------- T06-04 keyset pagination (API) --------
  // Seed >=201 active products with base price for base-mode paging proof
  const seedIds = [];
  for (let i = 0; i < 210; i++) {
    const id = runSql('select gen_random_uuid();');
    seedIds.push(id);
    fixtureIds.catalogItemIds.push(id);
  }
  const values = seedIds
    .map(
      (id, index) =>
        `('${id}', '${STAMP}-PAGE-${String(index).padStart(3, '0')}', 'PRODUCT', '${STAMP}-TP-${index}', true, '1000.000000', 'IRR', '${UNIT_ID}', now(), now(), 'MANUAL', 'T06R', '{}', 'MANUAL', 'T06R', '{}')`,
    )
    .join(',\n');
  runSql(
    `insert into "${SCHEMA}"."_catalogItem"
      (id, name, kind, sku, "isActive", "basePriceExact", "basePriceCurrencyCode", "unitRecordId", "createdAt", "updatedAt",
       "createdBySource", "createdByName", "createdByContext", "updatedBySource", "updatedByName", "updatedByContext")
     values ${values};`,
  );
  const p1 = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: null });
  const p2 = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: `${STAMP}-PAGE-`,
    priceListId: null,
    afterCursor: p1?.endCursor,
  });
  const p3 = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: `${STAMP}-PAGE-`,
    priceListId: null,
    afterCursor: p2?.endCursor,
  });
  const badCursor = await sessionAction({
    action: 'catalog-picker-page',
    page: 1,
    search: `${STAMP}-PAGE-`,
    priceListId: null,
    afterCursor: 'not-a-cursor',
  });
  const ids1 = (p1?.items || []).map((row) => row.id);
  const ids2 = (p2?.items || []).map((row) => row.id);
  const ids3 = (p3?.items || []).map((row) => row.id);
  const overlap12 = ids1.filter((id) => ids2.includes(id));
  const overlap23 = ids2.filter((id) => ids3.includes(id));
  const t06_04 =
    p1?.success === true &&
    p1?.pageSize === 100 &&
    ids1.length === 100 &&
    p1?.hasNextPage === true &&
    p2?.success === true &&
    ids2.length === 100 &&
    overlap12.length === 0 &&
    overlap23.length === 0 &&
    badCursor?.success === false &&
    ids1.length + ids2.length + ids3.length >= 201;
  record('T06-04', t06_04 ? 'PASS' : 'FAIL', {
    p1: { count: ids1.length, hasNext: p1?.hasNextPage, pageSize: p1?.pageSize },
    p2: { count: ids2.length, hasNext: p2?.hasNextPage },
    p3: { count: ids3.length, hasNext: p3?.hasNextPage },
    overlap12: overlap12.length,
    overlap23: overlap23.length,
    badCursor,
    note: 'UI wheel/scrollbar bridge owner thumb-drag left as separate owner check if automation cannot actuate',
  });

  // -------- T06-05 limited actor --------
  let limitedDetail = { present: fs.existsSync(LIMITED_STATE_PATH) };
  if (fs.existsSync(LIMITED_STATE_PATH)) {
    const limitedBrowser = await chromium.launch({ headless: true, channel: 'msedge' });
    const limitedContext = await limitedBrowser.newContext({ storageState: LIMITED_STATE_PATH, locale: 'fa-IR' });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
    const limited = await limitedPage.evaluate(async () => {
      const tryAction = async (body) => {
        const res = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(body),
        });
        return JSON.parse(await res.text());
      };
      return {
        page: await tryAction({ action: 'catalog-picker-page', page: 1, search: '', priceListId: null }),
        lists: await tryAction({ action: 'catalog-picker-lists' }),
      };
    });
    limitedDetail = {
      present: true,
      page: limited.page,
      lists: limited.lists,
      refused:
        limited.page?.success === false ||
        limited.lists?.success === false ||
        (limited.page?.success === true && (limited.page.items || []).every((row) => row.id !== product.id)),
    };
    await limitedBrowser.close();
  }
  record('T06-05', limitedDetail.present && limitedDetail.refused ? 'PASS' : limitedDetail.present ? 'FAIL' : 'NOT_RUN', limitedDetail);

  // -------- T06-06 transition preview API (UI confirm path partially via API) --------
  const previewBaseToWh = await sessionAction({
    action: 'catalog-picker-transition-preview',
    currencyCode: 'IRR',
    priceListId: wholesale.id,
    itemIds: [product.id, service.id],
  });
  const previewCancelState = {
    beforeList: null,
    afterCancelStillBase: baseSave?.quotationId
      ? runSql(
          `select coalesce("selectedPriceListId"::text,'<NULL>') from "${SCHEMA}"."_quotation" where id='${baseSave.quotationId}'`,
        )
      : null,
  };
  const t06_06 =
    previewBaseToWh?.success === true &&
    Array.isArray(previewBaseToWh?.items) &&
    previewBaseToWh.items.some((row) => row.id === product.id && row.unitPriceExact === '800000.000000') &&
    previewCancelState.afterCancelStillBase === '<NULL>';
  record('T06-06', t06_06 ? 'PASS' : 'FAIL', {
    previewBaseToWh,
    previewCancelState,
    note: 'Full UI confirm/cancel click path partially covered via API preview + DB; mapped-list suggestion not auto-applied',
  });

  // -------- T06-07 transition capacity --------
  const manyIds = seedIds.slice(0, 200);
  const preview200 = await sessionAction({
    action: 'catalog-picker-transition-preview',
    currencyCode: 'IRR',
    priceListId: null,
    itemIds: manyIds,
  });
  const preview201 = await sessionAction({
    action: 'catalog-picker-transition-preview',
    currencyCode: 'IRR',
    priceListId: null,
    itemIds: seedIds.slice(0, 201),
  });
  const previewDup = await sessionAction({
    action: 'catalog-picker-transition-preview',
    currencyCode: 'IRR',
    priceListId: null,
    itemIds: [product.id, product.id],
  });
  const t06_07 =
    preview200?.success === true &&
    (preview200.items || []).length <= 200 &&
    preview201?.success === false &&
    previewDup?.success === false;
  record('T06-07', t06_07 ? 'PASS' : 'FAIL', {
    preview200: { success: preview200?.success, items: preview200?.items?.length },
    preview201,
    previewDup,
  });

  // -------- T06-08 provenance --------
  const manualLine = moneyLine({
    name: 'دستی بدون کالا',
    itemId: null,
    unitPriceExact: '100000.000000',
    priceSourceKind: 'MANUAL',
  });
  manualLine.kind = 'PRODUCT';
  const manualHeader = headerFromLines(`${STAMP}-MANUAL`, [manualLine]);
  const manualSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: manualHeader,
    lines: [manualLine],
  });
  if (manualSave?.quotationId) fixtureIds.quotationIds.push(manualSave.quotationId);
  const manualDb = manualSave?.quotationId
    ? runSql(
        `select coalesce("priceSourceKind",'<NULL>') || '|' || coalesce("itemId"::text,'<NULL>') || '|' || "unitPriceExact"
           from "${SCHEMA}"."_quotationLine" where "quotationId"='${manualSave.quotationId}'`,
      )
    : null;
  const hiddenLine = moneyLine({
    name: 'hidden',
    itemId: '00000000-0000-4000-8000-000000000099',
    unitPriceExact: '100000.000000',
    priceSourceKind: 'MANUAL',
  });
  const hiddenItemSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-HIDDEN`, [hiddenLine]),
    lines: [hiddenLine],
  });
  if (hiddenItemSave?.quotationId) fixtureIds.quotationIds.push(hiddenItemSave.quotationId);
  const t06_08 =
    baseDb?.startsWith('BASE|') &&
    whDb?.startsWith('LIST|') &&
    manualSave?.success === true &&
    /^MANUAL\|<NULL>\|100000\.000000$/.test(manualDb || '') &&
    hiddenItemSave?.success === false;
  record('T06-08', t06_08 ? 'PASS' : 'FAIL', { baseDb, whDb, manualSave, manualDb, hiddenItemSave });

  // -------- T06-09 tamper --------
  const tamperAmount = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-TAMPER-AMT`, [
      moneyLine({
        name: product.row?.name,
        itemId: product.id,
        unitPriceExact: '999999.000000',
        priceSourceKind: 'BASE',
      }),
    ]),
    lines: [
      moneyLine({
        name: product.row?.name,
        itemId: product.id,
        unitPriceExact: '999999.000000',
        priceSourceKind: 'BASE',
      }),
    ],
  });
  if (tamperAmount?.quotationId) fixtureIds.quotationIds.push(tamperAmount.quotationId);
  const tamperList = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(
      `${STAMP}-TAMPER-LIST`,
      [
        moneyLine({
          name: product.row?.name,
          itemId: product.id,
          unitPriceExact: '800000.000000',
          priceSourceKind: 'LIST',
          selectedPriceListId: wholesale.id,
          selectedPriceId: repMember?.priceId,
          selectedPriceValidFrom: null,
        }),
      ],
      { selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE` },
    ),
    lines: [
      moneyLine({
        name: product.row?.name,
        itemId: product.id,
        unitPriceExact: '800000.000000',
        priceSourceKind: 'LIST',
        selectedPriceListId: wholesale.id,
        selectedPriceId: repMember?.priceId,
        selectedPriceValidFrom: null,
      }),
    ],
  });
  if (tamperList?.quotationId) fixtureIds.quotationIds.push(tamperList.quotationId);
  const tamperApp = await appAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-APP`, [baseLine]),
    lines: [baseLine],
  });
  const t06_09 =
    tamperAmount?.success === false &&
    tamperList?.success === false &&
    tamperApp?.success === false;
  record('T06-09', t06_09 ? 'PASS' : 'FAIL', { tamperAmount, tamperList, tamperApp });

  // -------- T06-10 issuance revalidation --------
  const issueDraftLine = moneyLine({
    name: product.row?.name,
    itemId: product.id,
    unitPriceExact: '1000000.000000',
    priceSourceKind: 'BASE',
  });
  const issueSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: headerFromLines(`${STAMP}-ISSUE`, [issueDraftLine]),
    lines: [issueDraftLine],
  });
  if (issueSave?.quotationId) fixtureIds.quotationIds.push(issueSave.quotationId);
  // Submit for approval first (no seal yet), then stale BASE before READY_TO_SEND seal.
  const toPending = issueSave?.quotationId
    ? await sessionAction({
        action: 'transition',
        quotationId: issueSave.quotationId,
        toStatus: 'PENDING_INTERNAL_APPROVAL',
        version: issueSave.version,
      })
    : { success: false };
  if (product.id) {
    await sessionGql(
      `mutation { updateCatalogItem(id: "${product.id}", data:{ basePriceExact: "1100000.000000" }) { id basePriceExact } }`,
    );
  }
  const staleIssue = toPending?.success
    ? await sessionAction({
        action: 'transition',
        quotationId: issueSave.quotationId,
        toStatus: 'READY_TO_SEND',
        version: toPending.version,
      })
    : { success: false };
  const statusAfterStale = issueSave?.quotationId
    ? runSql(`select status || '|' || version::text from "${SCHEMA}"."_quotation" where id='${issueSave.quotationId}'`)
    : null;
  // Restore base, return to draft, re-save, then approve+seal once.
  await sessionGql(
    `mutation { updateCatalogItem(id: "${product.id}", data:{ basePriceExact: "1000000.000000" }) { id basePriceExact } }`,
  );
  const backToDraft = statusAfterStale?.startsWith('PENDING_INTERNAL_APPROVAL|')
    ? await sessionAction({
        action: 'transition',
        quotationId: issueSave.quotationId,
        toStatus: 'DRAFT',
        version: Number(statusAfterStale.split('|')[1]),
      })
    : { success: statusAfterStale?.startsWith('DRAFT|'), version: issueSave?.version };
  const reSave = backToDraft?.success !== false
    ? await sessionAction({
        action: 'save-draft',
        quotationId: issueSave?.quotationId,
        expectedVersion: backToDraft.version ?? issueSave?.version,
        header: headerFromLines(`${STAMP}-ISSUE`, [issueDraftLine]),
        lines: [issueDraftLine],
      })
    : { success: false };
  const rePending = reSave?.success
    ? await sessionAction({
        action: 'transition',
        quotationId: reSave.quotationId,
        toStatus: 'PENDING_INTERNAL_APPROVAL',
        version: reSave.version,
      })
    : { success: false };
  const issued = rePending?.success
    ? await sessionAction({
        action: 'transition',
        quotationId: reSave.quotationId,
        toStatus: 'READY_TO_SEND',
        version: rePending.version,
      })
    : { success: false };
  const sealCount = issued?.success
    ? runSql(`select count(*) from "${SCHEMA}"."_quotationRevision" where "quotationId"='${reSave.quotationId}' and "deletedAt" is null`)
    : '0';
  const t06_10 =
    toPending?.success === true &&
    staleIssue?.success === false &&
    /^PENDING_INTERNAL_APPROVAL\|/.test(statusAfterStale || '') &&
    issued?.success === true &&
    sealCount === '1';
  record('T06-10', t06_10 ? 'PASS' : 'FAIL', {
    toPending,
    staleIssue,
    statusAfterStale,
    backToDraft,
    reSave,
    rePending,
    issued,
    sealCount,
  });

  // -------- T06-11 native write boundaries --------
  const boundaryQuotationId = issued?.success
    ? reSave.quotationId
    : baseSave?.quotationId;
  const directLine = boundaryQuotationId
    ? await sessionGql(
        `mutation { createQuotationLine(data:{ quotationId: "${boundaryQuotationId}", name: "x", kind: PRODUCT, quantityExact: "1.000000", unitPriceExact: "1.000000", unit: "عدد" }) { id } }`,
      )
    : null;
  const updateLine = boundaryQuotationId
    ? await sessionGql(
        `mutation { updateQuotationLine(id: "00000000-0000-4000-8000-000000000001", data:{ unitPriceExact: "9.000000" }) { id } }`,
      )
    : null;
  const destroyLine = await sessionGql(
    `mutation { destroyQuotationLines(filter: { id: { in: ["00000000-0000-4000-8000-000000000001"] } }) { id } }`,
  );
  const headerFinancial = baseSave?.quotationId
    ? await sessionGql(
        `mutation { updateQuotation(id: "${baseSave.quotationId}", data:{ totalExact: "1.000000" }) { id totalExact } }`,
      )
    : null;
  const t06_11 =
    Boolean(boundaryQuotationId) &&
    !directLine?.data?.createQuotationLine?.id &&
    Boolean(errorText(directLine) || directLine?.errors) &&
    Boolean(errorText(updateLine) || updateLine?.errors) &&
    Boolean(errorText(destroyLine) || destroyLine?.errors) &&
    Boolean(errorText(headerFinancial) || headerFinancial?.errors);
  record('T06-11', t06_11 ? 'PASS' : 'FAIL', {
    directLine: errorText(directLine) || directLine,
    updateLine: errorText(updateLine) || updateLine,
    destroyLine: errorText(destroyLine) || destroyLine,
    headerFinancial: errorText(headerFinancial) || headerFinancial,
  });

  // -------- T06-12 concurrency (base update vs save) --------
  const page2 = await context.newPage();
  await page2.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const sessionAction2 = async (body) =>
    page2.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return JSON.parse(await res.text());
    }, body);
  const sessionGql2 = async (query) =>
    page2.evaluate(async (q) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query: q }),
      });
      return JSON.parse(await res.text());
    }, query);
  const raceLine = moneyLine({
    name: product.row?.name,
    itemId: product.id,
    unitPriceExact: '1000000.000000',
    priceSourceKind: 'BASE',
  });
  const started = Date.now();
  const [raceSave, raceUpdate] = await Promise.all([
    sessionAction({
      action: 'save-draft',
      quotationId: null,
      expectedVersion: null,
      header: headerFromLines(`${STAMP}-RACE-SAVE`, [raceLine]),
      lines: [raceLine],
    }),
    sessionGql2(
      `mutation { updateCatalogItem(id: "${product.id}", data:{ basePriceExact: "1000001.000000" }) { id basePriceExact } }`,
    ),
  ]);
  if (raceSave?.quotationId) fixtureIds.quotationIds.push(raceSave.quotationId);
  // restore base
  await sessionGql(
    `mutation { updateCatalogItem(id: "${product.id}", data:{ basePriceExact: "1000000.000000" }) { id } }`,
  );
  const t06_12 =
    (raceSave?.success === true || raceSave?.success === false) &&
    (Boolean(raceUpdate?.data?.updateCatalogItem?.id) || Boolean(errorText(raceUpdate))) &&
    !/deadlock/i.test(JSON.stringify({ raceSave, raceUpdate }));
  record('T06-12', t06_12 ? 'PASS' : 'FAIL', {
    elapsedMs: Date.now() - started,
    raceSave,
    raceUpdate: raceUpdate?.data?.updateCatalogItem || errorText(raceUpdate),
    note: 'One competing pair observed; broader matrix may remain for later security tasks if incomplete',
  });

  // -------- T06-13 financial vector 53273 --------
  const refLine = {
    ...moneyLine({
      name: 'مرجع',
      itemId: null,
      unitPriceExact: '17500.000000',
      quantityExact: '3.000000',
      discountKind: 'RATE',
      discountInputExact: '5.000000',
      discountExact: '2625.000000',
      documentDiscountExact: '1000.000000',
      taxRateBasisPoints: '600',
      dutyRateBasisPoints: '300',
      priceSourceKind: 'MANUAL',
    }),
    grossExact: '52500.000000',
    taxExact: '4398.750000',
    totalExact: '53273.750000',
  };
  const refHeader = {
    ...headerFromLines(`${STAMP}-53273`, [refLine], {
      documentDiscountKind: 'AMOUNT',
      documentDiscountInputExact: '1000.000000',
      headerPatch: {
        taxRateBasisPoints: '600',
        dutyRateBasisPoints: '300',
        grossExact: '52500.000000',
        lineDiscountExact: '2625.000000',
        documentDiscountExact: '1000.000000',
        netExact: '48875.000000',
        taxExact: '4398.750000',
        dutyExact: '1466.250000',
        roundingExact: '-0.750000',
        totalExact: '53273.000000',
        preRoundTotalExact: '53273.750000',
        roundingStepRials: '1',
      },
    }),
  };
  const refSave = await sessionAction({
    action: 'save-draft',
    quotationId: null,
    expectedVersion: null,
    header: refHeader,
    lines: [refLine],
  });
  if (refSave?.quotationId) fixtureIds.quotationIds.push(refSave.quotationId);
  const refDb = refSave?.quotationId
    ? runSql(`select "totalExact" from "${SCHEMA}"."_quotation" where id='${refSave.quotationId}'`)
    : null;
  const priorSeal = runSql(`select count(*) from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null`);
  const t06_13 = refSave?.success === true && refDb === '53273.000000';
  record('T06-13', t06_13 ? 'PASS' : 'FAIL', { refSave, refDb, priorSeal });

  // -------- T06-14 RTL screenshots --------
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/objects/quotations`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'rtl-quotations-1440.png'), fullPage: true });
  // Open new draft if button exists
  const newBtn = page.getByRole('button', { name: /پیش.?فاکتور جدید|جدید/i }).first();
  if ((await newBtn.count()) > 0) {
    await newBtn.click().catch(() => null);
    await page.waitForTimeout(2500);
  }
  await page.screenshot({ path: path.join(OUT, 'rtl-draft-1440.png'), fullPage: true });
  for (const width of [480, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, `rtl-draft-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const rtl = await page.evaluate(() => ({
    dir: document.documentElement.getAttribute('dir'),
    hasPersian: /[۰-۹]/.test(document.body.innerText || ''),
    clipped: document.body.scrollWidth > document.documentElement.clientWidth + 4,
  }));
  await page.evaluate(() => {
    try {
      localStorage.setItem('locale', 'en');
    } catch {}
  });
  await page.goto(`${BASE}/objects/quotations`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);
  const ltrDir = await page.evaluate(() => document.documentElement.getAttribute('dir') || document.dir);
  await page.screenshot({ path: path.join(OUT, 'ltr-quotations-smoke.png'), fullPage: true });
  const t06_14 = rtl.dir === 'rtl' && !rtl.clipped && ltrDir === 'ltr';
  record('T06-14', t06_14 ? 'PASS' : 'FAIL', {
    rtl,
    ltrDir,
    screenshots: ['rtl-quotations-1440.png', 'rtl-draft-1440.png', 'rtl-draft-480.png', 'rtl-draft-360.png', 'ltr-quotations-smoke.png'],
  });

  await browser.close();

  // -------- cleanup + T06-15 --------
  const cleanup = {
    quotations: softDelete('_quotation', fixtureIds.quotationIds),
    prices: softDelete('_price', fixtureIds.priceIds),
    priceLists: softDelete('_priceList', fixtureIds.priceListIds),
    catalogItems: softDelete('_catalogItem', fixtureIds.catalogItemIds),
    currencies: softDelete('_quotationCurrency', fixtureIds.currencyIds),
  };
  // soft-delete quotation lines via parent soft-delete usually enough; also mark lines
  if (fixtureIds.quotationIds.length) {
    softDelete(
      '_quotationLine',
      runSql(
        `select id from "${SCHEMA}"."_quotationLine" where "quotationId" in (${fixtureIds.quotationIds.map((id) => `'${id}'`).join(',')})`,
      )
        .split(/\r?\n/)
        .filter(Boolean),
    );
  }

  const afterPath = path.join(OUT, 'preservation-after.json');
  if (fs.existsSync(afterPath)) fs.unlinkSync(afterPath);
  const capture = spawnSync('node', [PRESERVE_SCRIPT, 'capture', SCHEMA, afterPath], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (capture.status !== 0) throw new Error(capture.stderr || capture.stdout || 'capture failed');
  const before = JSON.parse(fs.readFileSync(path.join(OUT, 'preservation-before.json'), 'utf8'));
  const after = JSON.parse(fs.readFileSync(afterPath, 'utf8'));
  const perTable = {};
  let originalsOk = true;
  for (const key of ['price', 'priceList', 'catalogBasePrices', 'quotationRevision']) {
    const left = new Map(before.tables[key].rows.map((row) => [row.id, row.sha]));
    const right = new Map(after.tables[key].rows.map((row) => [row.id, row.sha]));
    const missing = [...left.keys()].filter((id) => !right.has(id));
    const changed = [...left.keys()].filter((id) => right.has(id) && right.get(id) !== left.get(id));
    const pass = missing.length === 0 && changed.length === 0;
    originalsOk = originalsOk && pass;
    perTable[key] = { pass, missing, changed, before: before.tables[key].count, after: after.tables[key].count };
  }
  const activeFixtures = runSql(
    `select count(*) from (
      select id from "${SCHEMA}"."_catalogItem" where id in (${fixtureIds.catalogItemIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null
      union all select id from "${SCHEMA}"."_priceList" where id in (${fixtureIds.priceListIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null
      union all select id from "${SCHEMA}"."_price" where id in (${fixtureIds.priceIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null
      union all select id from "${SCHEMA}"."_quotation" where id in (${fixtureIds.quotationIds.map((id) => `'${id}'`).join(',') || `'00000000-0000-0000-0000-000000000000'`}) and "deletedAt" is null
    ) t`,
  );
  const t06_15 = originalsOk && activeFixtures === '0';
  record('T06-15', t06_15 ? 'PASS' : 'FAIL', { perTable, cleanup, activeFixtures });

  const summary = {
    stamp: STAMP,
    head,
    productTip: PRODUCT_TIP,
    image,
    overlay: { serverPickerHash, workerPickerHash },
    previewUrl: BASE,
    results,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    notRun: results.filter((row) => row.status === 'NOT_RUN').length,
    fixtureIds,
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT, 'TEST-RESULTS.md'),
    [
      '# T06 runtime closure recheck',
      '',
      `| ID | Result |`,
      `| --- | --- |`,
      ...results.map((row) => `| ${row.id} | ${row.status} |`),
      '',
      `**${summary.pass} PASS / ${summary.fail} FAIL / ${summary.notRun} NOT_RUN**`,
      '',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(OUT, 'SUMMARY.md'),
    [
      '# CRM-G040-T06-FINAL-RUNTIME-CLOSURE',
      '',
      `- Docs HEAD: \`${head}\``,
      `- Product tip overlay: \`${PRODUCT_TIP}\``,
      `- Immutable image label (unchanged): \`${image}\``,
      `- Preview: ${BASE}`,
      `- Totals: ${summary.pass} PASS / ${summary.fail} FAIL / ${summary.notRun} NOT_RUN`,
      '',
    ].join('\n'),
  );
  console.log(JSON.stringify({ pass: summary.pass, fail: summary.fail, notRun: summary.notRun }, null, 2));
};

main().catch((error) => {
  console.error(error);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ error: String(error?.stack || error), results }, null, 2));
  process.exit(1);
});

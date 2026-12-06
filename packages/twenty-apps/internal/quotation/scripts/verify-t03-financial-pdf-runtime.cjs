// T03 — financial integrity & historical PDF gate (session + Nest authority).
// Credentials and fixture IDs from env. Synthetic Dev fixtures only.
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
const apiKey = remote.apiKey;

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH = process.env.CRM129_LIMITED_AUTH_STATE || '';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(REPO_ROOT, 'docs/architecture/goal-040/verification-t03/final-closure');
const APP_ROOT = path.resolve(__dirname, '..');
const EXPECTED_IMAGE = process.env.CRM129_T03_EXPECTED_IMAGE || '';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  base: BASE,
  fixtureNote:
    'Synthetic Dev fixtures via CRM129_T01_TEST_PERSON_ID / CRM129_T02_TEST_PRICE_ID; ids only.',
  http: [],
  db: [],
  hashes: [],
  pdf: [],
  financial: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 420)}`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-t03-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A', '-v', 'ON_ERROR_STOP=1'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const redact = (value) => {
  if (value === null || value === undefined) return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/"apiKey"\s*:\s*"[^"]+"/gi, '"apiKey":"[REDACTED]"')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]')
    .replace(/token=[A-Za-z0-9_-]+/gi, 'token=[REDACTED]');
};

const parseJson = (body) => {
  if (body !== null && typeof body === 'object') return body;
  try {
    return JSON.parse(String(body));
  } catch {
    return null;
  }
};

const fixtureId = (key, table) => {
  const id = process.env[key] || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error(`${key} must identify a confirmed synthetic Dev fixture`);
  }
  return runSql(
    `select id from "${SCHEMA}".${table} where id = '${id}' and "deletedAt" is null;`,
  );
};

const postAction = (page, body) =>
  page.evaluate(async (payload) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return { status: response.status, body: await response.text() };
  }, body);

const postActionApiKey = async (body) => {
  const response = await fetch(`${apiBase}/rest/quotation/actions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.text() };
};

const canonicalize = (value) => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalize(entry)).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([leftKey], [rightKey]) => (leftKey < rightKey ? -1 : 1))
      .map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}:${canonicalize(entryValue)}`,
      );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
};

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

const dbQuotation = (quotationId) =>
  runSql(
    `select id || '|' || status::text || '|' || version::text || '|' || coalesce("quotationNumber",'') || '|' || coalesce("totalExact",'') || '|' || coalesce("grossExact",'') || '|' || coalesce("netExact",'') || '|' || coalesce("taxExact",'') || '|' || coalesce("dutyExact",'') || '|' || coalesce("roundingExact",'') || '|' || coalesce("personId"::text,'')
       from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
  );

const dbRevisionJson = (quotationId) =>
  runSql(
    `select "snapshotJson"::text || E'\\n---\\n' || coalesce("snapshotHash",'') || E'\\n---\\n' || coalesce("issuedAt"::text,'') || E'\\n---\\n' || coalesce("totalExact",'')
       from "${SCHEMA}"."_quotationRevision"
      where "quotationId" = '${quotationId}' and "deletedAt" is null
      order by version desc limit 1;`,
  );

const catalogFixtures = (priceId) => {
  const pricedRow = runSql(
    `select p."itemId" || '|' || p."unitPriceExact" || '|' || i.name || '|' || i.kind || '|' || coalesce(i."unitRecordId"::text, '')
       from "${SCHEMA}"."_price" p
       join "${SCHEMA}"."_catalogItem" i on i.id = p."itemId"
      where p.id = '${priceId}' and p."deletedAt" is null and p."unitPriceExact" is not null
        and i."isActive" is true and i."unitRecordId" is not null
        and (p."validFrom" is null or p."validFrom" <= now())
        and (p."validTo" is null or p."validTo" >= now())
      order by p."updatedAt" desc limit 1;`,
  );
  const [itemId, unitPriceExact, itemName, itemKind, itemUnitRecordId] =
    pricedRow.split('|');
  const taxRow = runSql(
    `select code || '|' || "rateBasisPoints"::text || '|' || coalesce("dutyRateBasisPoints"::text,'0')
       from "${SCHEMA}"."_taxPolicy"
      where "isActive" is true order by "isDefault" desc, "updatedAt" desc limit 1;`,
  );
  const [taxPolicy, rateBasisPoints, dutyRateBasisPoints] = taxRow.split('|');
  const unitRow = runSql(
    `select id || '|' || name from "${SCHEMA}"."_quotationUnit"
      where id = '${itemUnitRecordId}' and "isActive" is true;`,
  );
  const [unitRecordId, unitLabel] = unitRow.split('|');
  if (!itemId || !taxPolicy || !unitRecordId) {
    throw new Error('missing catalog fixtures for T03');
  }
  return {
    itemId,
    unitPriceExact,
    itemName,
    itemKind,
    unitRecordId,
    unitLabel,
    taxPolicy,
    rateBasisPoints,
    dutyRateBasisPoints: dutyRateBasisPoints || '0',
  };
};

const buildScenarioPayload = (scenario, personId, fixtures) => {
  const payloadPath = path.join(os.tmpdir(), `crm129-t03-${scenario}-${Date.now()}.json`);
  execFileSync(
    process.execPath,
    [
      path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
      '--tsconfig',
      'tsconfig.json',
      'scripts/generate-t03-payload.ts',
      scenario,
      personId,
      fixtures.taxPolicy,
      fixtures.rateBasisPoints,
      fixtures.dutyRateBasisPoints,
      fixtures.itemId,
      fixtures.itemName,
      fixtures.itemKind,
      fixtures.unitRecordId,
      fixtures.unitLabel,
      payloadPath,
    ],
    { cwd: APP_ROOT, stdio: 'inherit' },
  );
  return JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
};

const inspectPdf = (buffer) => {
  const latin = buffer.toString('latin1');
  const hasMagic = buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  const hasFontFile = /\/FontFile2?\b/.test(latin);
  const hasVazir =
    /Vazirmatn/i.test(latin) || /\/BaseFont\s*\/[^\s]*Vazir/i.test(latin);
  const hasPersianDigits = /[\u06F0-\u06F9]/.test(buffer.toString('utf8')) ||
    /\\\\u06[fF][0-9a-fA-F]/.test(latin);
  // Embedded CID fonts often store Persian as shaped glyphs; look for ToUnicode/Identity-H.
  const hasIdentityH = /Identity-H/.test(latin);
  const hasToUnicode = /ToUnicode/.test(latin);
  return {
    bytes: buffer.length,
    hasMagic,
    hasFontFile,
    hasVazir,
    hasIdentityH,
    hasToUnicode,
    hasPersianDigits,
  };
};

// Poppler is an independent evidence reader, not a product rendering engine.
const pdfTool = (name, args) => execFileSync(
  process.env['CRM129_' + name.toUpperCase()] || name, args,
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
);
const normalizeText = (value) => String(value ?? '').normalize('NFKC')
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[٬,](?=\d)/g, '').replace(/٫/g, '.')
  .replace(/[ك]/g, 'ک').replace(/[يى]/g, 'ی')
  .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  .replace(/\s+/g, ' ').trim();
const containsText = (text, expected) => {
  const value = normalizeText(expected);
  if (!value) return false;
  // Some PDF extraction libraries output Persian visual order. Permit only
  // reversal of Persian words, never of numbers or mixed identifiers.
  const reverse = value.replace(/[\u0600-\u06ff]+/g, (word) => [...word].reverse().join(''));
  return text.includes(value) || text.includes(reverse);
};
// Poppler emits a trailing minus for negative amounts in RTL text. Preserve
// the sign, but only accept that form at a token boundary.
const amountTokens = (text) => (normalizeText(text).match(/-?\d+(?:\.\d+)?(?:-(?=\s|$))?/g) || [])
  .map((token) => token.endsWith('-') && !token.startsWith('-') ? '-' + token.slice(0, -1) : token);
const containsQuantityUnit = (rendered, line) => {
  const unit = normalizeText(line.unit);
  if (!unit) return false;
  if (containsText(rendered.text, unit)) return true;
  // In raw mode the quantity can appear after the first RTL word, while
  // remaining unit words wrap. Require the complete adjacent sequence.
  const [first, ...rest] = unit.split(' ');
  const quantity = microsDisplay(line.quantityScaled);
  const sequence = [first, quantity, ...rest].join(' ');
  return (' ' + rendered.raw + ' ').includes(' ' + sequence + ' ');
};
const microsDisplay = (value) => {
  const n = BigInt(value);
  const magnitude = n < 0n ? -n : n;
  const fraction = (magnitude % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return (n < 0n ? '-' : '') + (magnitude / 1000000n).toString() + (fraction ? '.' + fraction : '');
};
const inspectRenderedPdf = (buffer, stem) => {
  if (!inspectPdf(buffer).hasMagic) throw new Error(stem + ': invalid PDF bytes');
  const prefix = path.join(OUT_DIR, stem);
  const pdf = prefix + '.pdf';
  fs.writeFileSync(pdf, buffer);
  const layout = pdfTool('pdftotext', ['-enc', 'UTF-8', '-layout', pdf, '-']);
  const raw = pdfTool('pdftotext', ['-enc', 'UTF-8', '-raw', pdf, '-']);
  const fonts = pdfTool('pdffonts', [pdf]);
  fs.writeFileSync(prefix + '.layout.txt', layout);
  fs.writeFileSync(prefix + '.raw.txt', raw);
  fs.writeFileSync(prefix + '.fonts.txt', fonts);
  pdfTool('pdftoppm', ['-r', '144', '-png', pdf, prefix + '-page']);
  const pages = fs.readdirSync(OUT_DIR).filter((file) =>
    file.startsWith(stem + '-page-') && file.endsWith('.png')).sort();
  if (!pages.length) throw new Error(stem + ': PDF rasterization produced no pages');
  return {
    text: normalizeText(layout + '\n' + raw),
    layout: normalizeText(layout),
    raw: normalizeText(raw),
    fontEmbedded: fonts.split(/\r?\n/).some((row) =>
      /Vazirmatn/i.test(row) && /\byes\s+yes\s+yes\s+\d+\s+\d+\s*$/.test(row)),
    persianText: /[\u0600-\u06ff]/.test(layout + raw),
    persianDigits: /[۰-۹]/.test(layout + raw),
    rasterHashes: pages.map((file) => sha256(fs.readFileSync(path.join(OUT_DIR, file)))),
    pageFiles: pages,
  };
};
const pdfFacts = (rendered, seal) => {
  const t = seal.totals;
  const expectedAmounts = [t.grossMicros, t.lineDiscountMicros,
    t.documentDiscountMicros, t.netMicros, t.taxOnlyMicros,
    t.dutyMicros, t.roundingMicros, t.totalMicros,
    ...seal.lines.flatMap((line) => [line.quantityScaled, line.unitPriceMicros,
      (BigInt(line.discountMicros) + BigInt(line.documentDiscountMicros)).toString(),
      line.taxMicros, line.totalMicros])].map(microsDisplay);
  const dateParts = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
    timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(seal.issuedAt));
  const date = ['year', 'month', 'day'].map((key) => dateParts.find((p) => p.type === key).value).join('/');
  const identity = [seal.documentTitle, seal.quotationNumber, seal.customerSnapshot?.name,
    seal.issuerSnapshot?.legalName, seal.issuerSnapshot?.nationalId,
    seal.issuerSnapshot?.economicCode, seal.issuerSnapshot?.address,
    seal.issuerSnapshot?.phone, date,
    ...seal.lines.map((line) => line.name)];
  const missingIdentity = identity.filter((value) => !containsText(rendered.text, value));
  for (const line of seal.lines) if (!containsQuantityUnit(rendered, line)) missingIdentity.push(line.unit);
  const tokens = amountTokens(rendered.text);
  const missingAmounts = expectedAmounts.filter((value) => !tokens.includes(value));
  return { missingIdentity, missingAmounts, ok: !missingIdentity.length && !missingAmounts.length };
};
const sameRenderedPdf = (a, b) => a.layout === b.layout &&
  JSON.stringify(a.rasterHashes) === JSON.stringify(b.rasterHashes);

const runtimeIdentity = () => {
  const inspect = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{json .Config.Labels}}'],
    { encoding: 'utf8' },
  );
  const labels = JSON.parse(inspect);
  const revision = labels['org.opencontainers.image.revision'] || '';
  const image = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Image}}'],
    { encoding: 'utf8' },
  ).trim();
  const tag = EXPECTED_IMAGE;
  const tagId = tag
    ? execFileSync('docker', ['image', 'inspect', tag, '--format', '{{.Id}}'], {
        encoding: 'utf8',
      }).trim()
    : '';
  return {
    revision,
    image,
    expectedImage: tag,
    tagId,
    match: Boolean(tag && image === tagId && tag.endsWith(revision)),
  };
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(path.join(OUT_DIR, 't03-results.json'))) throw new Error('closure evidence already exists; preserve it and stop');
  for (const tool of ['pdftotext', 'pdffonts', 'pdftoppm']) pdfTool(tool, ['-v']);
  if (!fs.existsSync(STATE_PATH)) throw new Error(`CRM129_AUTH_STATE missing: ${STATE_PATH}`);
  if (!LIMITED_STATE_PATH || !fs.existsSync(LIMITED_STATE_PATH)) {
    throw new Error('CRM129_LIMITED_AUTH_STATE required');
  }
  if (!EXPECTED_IMAGE) throw new Error('CRM129_T03_EXPECTED_IMAGE required');

  const identity = runtimeIdentity();
  fs.writeFileSync(
    path.join(OUT_DIR, 'runtime-identity.json'),
    JSON.stringify(identity, null, 2),
  );
  if (!identity.match) {
    record('T03-RUNTIME', 'FAIL', identity);
    throw new Error('runtime image does not match CRM129_T03_EXPECTED_IMAGE');
  }

  const personId = fixtureId('CRM129_T01_TEST_PERSON_ID', 'person');
  const companyId = fixtureId('CRM129_T01_TEST_COMPANY_ID', 'company');
  const priceId = fixtureId('CRM129_T02_TEST_PRICE_ID', '"_price"');
  if (!personId || !companyId || !priceId) {
    throw new Error('confirmed synthetic fixtures missing in DB');
  }
  const fixtures = catalogFixtures(priceId);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/people`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(2500);

  const saveScenario = async (scenario, overrides = {}) => {
    const payload = buildScenarioPayload(scenario, personId, fixtures);
    if (payload.refused) {
      return {
        refused: true,
        refusal: payload.refusal,
        body: { success: false, code: payload.refusal?.code, message: payload.refusal?.detail },
        payload,
      };
    }
    const merged = {
      ...payload,
      header: {
        ...payload.header,
        ...overrides.header,
        issuerLegalName: 'T03 synthetic issuer',
        issuerNationalId: '11111111111',
        issuerEconomicCode: '111111111111',
        issuerAddress: 'T03 synthetic address',
        issuerPhone: '02100000000',
      },
    };
    if (overrides.mutate) overrides.mutate(merged);
    const result = await postAction(page, { action: 'save-draft', ...merged });
    return { payload: merged, ...result, body: parseJson(result.body) };
  };

  const microsFromExact = (exact) => {
    const text = String(exact || '0').trim();
    const negative = text.startsWith('-');
    const unsigned = negative ? text.slice(1) : text;
    const [whole, fraction = ''] = unsigned.split('.');
    const micros = BigInt(whole || '0') * 1000000n + BigInt((fraction + '000000').slice(0, 6));
    return negative ? -micros : micros;
  };

  const exactFromMicros = (micros) => {
    const negative = micros < 0n;
    const absolute = negative ? -micros : micros;
    const whole = absolute / 1000000n;
    const fraction = (absolute % 1000000n).toString().padStart(6, '0');
    return `${negative ? '-' : ''}${whole}.${fraction}`;
  };

  const applyBp = (base, bp) => {
    const numerator = base * BigInt(bp);
    const negative = numerator < 0n;
    const absolute = negative ? -numerator : numerator;
    const quotient = absolute / 10000n;
    const remainder = absolute % 10000n;
    const rounded = remainder * 2n >= 10000n ? quotient + 1n : quotient;
    return negative ? -rounded : rounded;
  };

  // --- T03-01 independent 53273 ---
  const ref = await saveScenario('REF_53273');
  const refOk =
    ref.body?.success === true &&
    ref.body?.quotationId &&
    ref.payload.header.totalExact === '53273.000000' &&
    ref.payload.header.grossExact === '52500.000000' &&
    ref.payload.header.netExact === '48875.000000' &&
    ref.payload.header.taxExact === '4398.750000' &&
    (ref.payload.header.dutyExact === '1466.250000' ||
      ref.body?.plan?.dutyExact === '1466.250000');
  const refRow = refOk ? dbQuotation(ref.body.quotationId).split('|') : [];
  record(
    'T03-01',
    refOk && refRow[4] === '53273.000000' ? 'PASS' : 'FAIL',
    {
      planned: ref.payload?.header?.totalExact,
      persisted: refRow[4] || null,
      quotationId: ref.body?.quotationId || null,
    },
  );
  evidence.financial.push({
    id: 'T03-01',
    planned: ref.payload?.header,
    persisted: refRow,
  });

  // --- T03-02 no discount ---
  const noDisc = await saveScenario('NO_DISCOUNT');
  record(
    'T03-02',
    noDisc.body?.success === true &&
      noDisc.payload.header.documentDiscountExact === '0.000000' &&
      noDisc.payload.header.lineDiscountExact === '0.000000' &&
      noDisc.payload.header.totalExact ===
        dbQuotation(noDisc.body.quotationId).split('|')[4]
      ? 'PASS'
      : 'FAIL',
    {
      total: noDisc.payload?.header?.totalExact,
      quotationId: noDisc.body?.quotationId || null,
    },
  );

  // --- T03-03 line percent + fixed ---
  const lineDisc = await saveScenario('LINE_PERCENT_FIXED');
  record(
    'T03-03',
    lineDisc.body?.success === true &&
      Number(lineDisc.payload.header.lineDiscountExact) > 0 &&
      lineDisc.payload.header.documentDiscountExact === '0.000000'
      ? 'PASS'
      : 'FAIL',
    {
      lineDiscountExact: lineDisc.payload?.header?.lineDiscountExact,
      total: lineDisc.payload?.header?.totalExact,
    },
  );

  // --- T03-04 independent percent and fixed allocation ---
  const docDisc = await saveScenario('DOC_PERCENT_FIXED');
  const fixedDisc = await saveScenario('DOC_FIXED_ONLY');
  const fixedShares = fixedDisc.payload?.lines?.map((line) => line.documentDiscountExact).sort();
  const docDb = docDisc.body?.success ? dbQuotation(docDisc.body.quotationId).split('|') : [];
  const fixedDb = fixedDisc.body?.success ? dbQuotation(fixedDisc.body.quotationId).split('|') : [];
  const storedShares = fixedDisc.body?.success ? runSql(
    `select "documentDiscountExact" from "${SCHEMA}"."_quotationLine" where "quotationId" = '${fixedDisc.body.quotationId}' and "deletedAt" is null order by "documentDiscountExact"::numeric;`
  ).split('\n') : [];
  record('T03-04',
    docDisc.body?.success === true && fixedDisc.body?.success === true &&
    docDisc.payload.header.documentDiscountExact === '20000.000000' &&
    fixedDisc.payload.header.documentDiscountExact === '1000.000000' &&
    docDb[6] === '180000.000000' && fixedDb[6] === '39000.000000' &&
    JSON.stringify(fixedShares) === JSON.stringify(['250.000000', '750.000000']) &&
    JSON.stringify(storedShares) === JSON.stringify(['250.000000', '750.000000'])
      ? 'PASS' : 'FAIL',
    { percentNet: docDb[6], fixedNet: fixedDb[6], fixedShares, storedShares });

  // --- T03-05 combined ---
  const combined = await saveScenario('COMBINED');
  record(
    'T03-05',
    combined.body?.success === true &&
      Number(combined.payload.header.lineDiscountExact) > 0 &&
      Number(combined.payload.header.documentDiscountExact) > 0
      ? 'PASS'
      : 'FAIL',
    {
      lineDiscountExact: combined.payload?.header?.lineDiscountExact,
      documentDiscountExact: combined.payload?.header?.documentDiscountExact,
      total: combined.payload?.header?.totalExact,
    },
  );

  // --- T03-06 tax/duty independent ---
  const taxDuty = await saveScenario('TAX_DUTY');
  const taxDutyOk =
    taxDuty.body?.success === true &&
    taxDuty.payload.header.taxRateBasisPoints === '600' &&
    taxDuty.payload.header.dutyRateBasisPoints === '300' &&
    taxDuty.payload.header.dutyExact === '30000.000000' &&
    taxDuty.payload.header.taxExact === '90000.000000';
  record('T03-06', taxDutyOk ? 'PASS' : 'FAIL', {
    taxExact: taxDuty.payload?.header?.taxExact,
    dutyExact: taxDuty.payload?.header?.dutyExact,
  });

  // --- T03-07 exempt/zero/invalid ---
  const invalidPolicy = await saveScenario('NO_DISCOUNT', {
    mutate: (payload) => {
      payload.header.taxPolicy = 'NOT_A_REAL_POLICY';
      payload.header.taxRateBasisPoints = '0';
      payload.header.dutyRateBasisPoints = '0';
      payload.header.dutyExact = '0.000000';
      payload.header.taxExact = '0.000000';
      let net = 0n;
      for (const line of payload.lines) {
        const taxable =
          microsFromExact(line.grossExact) -
          microsFromExact(line.discountExact) -
          microsFromExact(line.documentDiscountExact);
        net += taxable;
        line.taxPolicy = 'NOT_A_REAL_POLICY';
        line.taxRateBasisPoints = '0';
        line.dutyRateBasisPoints = '0';
        line.taxExact = '0.000000';
        line.totalExact = exactFromMicros(taxable);
      }
      payload.header.netExact = exactFromMicros(net);
      payload.header.roundingExact = '0.000000';
      payload.header.totalExact = exactFromMicros(net);
      payload.header.preRoundTotalExact = exactFromMicros(net);
    },
  });
  const zeroPlan = buildScenarioPayload('ZERO_TAX', personId, {
    ...fixtures,
    rateBasisPoints: '0',
    dutyRateBasisPoints: '0',
  });
  const mismatch = await saveScenario('NO_DISCOUNT', {
    mutate: (payload) => {
      payload.header.taxRateBasisPoints = '900';
      payload.header.dutyRateBasisPoints = '0';
      let taxSum = 0n;
      let dutySum = 0n;
      let net = 0n;
      for (const line of payload.lines) {
        const taxable =
          microsFromExact(line.grossExact) -
          microsFromExact(line.discountExact) -
          microsFromExact(line.documentDiscountExact);
        const taxOnly = applyBp(taxable, 900n);
        const duty = 0n;
        line.taxRateBasisPoints = '900';
        line.dutyRateBasisPoints = '0';
        line.taxExact = exactFromMicros(taxOnly + duty);
        line.totalExact = exactFromMicros(taxable + taxOnly + duty);
        taxSum += taxOnly + duty;
        dutySum += duty;
        net += taxable;
      }
      payload.header.taxExact = exactFromMicros(taxSum);
      payload.header.dutyExact = exactFromMicros(dutySum);
      payload.header.netExact = exactFromMicros(net);
      payload.header.roundingExact = '0.000000';
      payload.header.totalExact = exactFromMicros(net + taxSum);
      payload.header.preRoundTotalExact = exactFromMicros(net + taxSum);
    },
  });
  const t03_07 =
    invalidPolicy.body?.success === false &&
    /TAX_POLICY|UNKNOWN|INACTIVE|MISMATCH|INVALID/i.test(
      String(invalidPolicy.body?.code || invalidPolicy.body?.message || ''),
    ) &&
    mismatch.body?.success === false &&
    /TAX_POLICY_RATE_MISMATCH|TAX_POLICY/i.test(
      String(mismatch.body?.code || ''),
    ) &&
    zeroPlan.header?.taxExact === '0.000000' &&
    zeroPlan.header?.totalExact === '25000.000000';
  record('T03-07', t03_07 ? 'PASS' : 'FAIL', {
    invalid: redact(invalidPolicy.body),
    mismatch: redact(mismatch.body),
    zeroPlanTotal: zeroPlan.header?.totalExact || zeroPlan.refusal || null,
  });

  // --- T03-08 rounding / payable (53273 floors .75) ---
  record(
    'T03-08',
    refOk &&
      ref.payload.header.roundingExact === '-0.750000' &&
      ref.payload.header.totalExact === '53273.000000'
      ? 'PASS'
      : 'FAIL',
    {
      roundingExact: ref.payload?.header?.roundingExact,
      totalExact: ref.payload?.header?.totalExact,
    },
  );

  // --- T03-09 six-decimal / micros parity ---
  const microsParity =
    refOk &&
    ref.payload.header.totalExact === '53273.000000' &&
    [ref.payload.header, ...ref.payload.lines].every((row) =>
      Object.entries(row).filter(([key, value]) => key.endsWith('Exact') && value != null)
        .every(([, value]) => typeof value === 'string' && /^-?\d+\.\d{6}$/.test(value)),
    );
  // Stronger: sealed micros after issue for ref quote.
  let sealedMicrosOk = false;
  let issuedRef = null;
  if (refOk) {
    const uiQuoteId = ref.body.quotationId;
    await page.goto(`${BASE}/object/quotation/${uiQuoteId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const actions = page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' });
    await actions.waitFor({ state: 'visible', timeout: 90000 });
    await actions.click();
    const clickTransition = async (label, toStatus) => {
      const button = page.locator('button', { hasText: label }).first();
      await button.waitFor({ state: 'visible', timeout: 45000 });
      await page.waitForFunction((label) => [...document.querySelectorAll('button')].some(
        (node) => node.textContent.trim() === label && !node.disabled && node.getClientRects().length > 0), label);
      const responsePromise = page.waitForResponse((response) => {
        const request = response.request();
        if (!response.url().includes('/rest/quotation/actions') || request.method() !== 'POST') return false;
        try { const body = request.postDataJSON(); return body.action === 'transition' &&
          body.quotationId === uiQuoteId && body.toStatus === toStatus; } catch { return false; }
      }, { timeout: 45000 });
      const [response] = await Promise.all([responsePromise, button.evaluate((node) => {
        node.scrollIntoView({ block: 'center' }); node.click();
      })]);
      const body = parseJson(await response.text());
      if (body?.success !== true || body.status !== toStatus) throw new Error('UI transition failed: ' + toStatus);
      return body;
    };
    await clickTransition('ارسال برای تأیید', 'PENDING_INTERNAL_APPROVAL');
    issuedRef = await clickTransition('تأیید و آماده ارسال', 'READY_TO_SEND');
    await page.screenshot({ path: path.join(OUT_DIR, 't03-ui-issued.png'), fullPage: true });
    const revBlob = dbRevisionJson(ref.body.quotationId);
    const [snapText, snapHash] = revBlob.split('\n---\n');
    const snapshot = parseJson(snapText);
    const independentHash = sha256(canonicalize(snapshot));
    sealedMicrosOk =
      issuedRef?.success === true &&
      snapshot?.totals?.totalMicros === '53273000000' &&
      snapshot?.totals?.grossMicros === '52500000000' &&
      snapshot?.totals?.netMicros === '48875000000' &&
      snapshot?.totals?.taxMicros === '4398750000' &&
      independentHash === snapHash;
    evidence.hashes.push({
      id: 'T03-09',
      snapHash,
      independentHash,
      totals: snapshot?.totals || null,
    });
  }
  record('T03-09', microsParity && sealedMicrosOk ? 'PASS' : 'FAIL', {
    plannedTotal: ref.payload?.header?.totalExact,
    sealedMicrosOk,
  });

  // --- T03-10 currency / inconsistent ---
  const badCurrency = await saveScenario('BAD_CURRENCY');
  const inconsistent = await saveScenario('INCONSISTENT_TOTALS');
  record(
    'T03-10',
    badCurrency.body?.success === false &&
      /CURRENCY|IRR|OPERATIONAL/i.test(
        String(badCurrency.body?.code || badCurrency.refusal?.code || ''),
      ) &&
      inconsistent.body?.success === false &&
      /TOTALS_INCONSISTENT|INCONSISTENT/i.test(String(inconsistent.body?.code || ''))
      ? 'PASS'
      : 'FAIL',
    {
      badCurrency: redact(badCurrency.body),
      inconsistent: redact(inconsistent.body),
    },
  );

  // Primary issued quotation for PDF gates — prefer 53273 sealed doc.
  const quotationId = ref.body?.quotationId;
  if (!quotationId || issuedRef?.success !== true) {
    throw new Error('reference quotation was not issued; cannot continue PDF gates');
  }

  // Capture person name before mutation for T03-15.
  const personBefore = runSql(
    `select coalesce("nameFirstName",'') || '|' || coalesce("nameLastName",'') from "${SCHEMA}".person where id = '${personId}';`,
  );
  const sealBefore = dbRevisionJson(quotationId);
  const [snapBeforeText, snapBeforeHash] = sealBefore.split('\n---\n');
  const snapBefore = parseJson(snapBeforeText);

  // --- T03-11 real PDF ---
  const pdfResult = await postAction(page, {
    action: 'generate-pdf',
    quotationId,
  });
  const pdfBody = parseJson(pdfResult.body);
  const pdfBuffer =
    typeof pdfBody?.pdfBase64 === 'string'
      ? Buffer.from(pdfBody.pdfBase64, 'base64')
      : Buffer.alloc(0);
  const pdfMeta = inspectPdf(pdfBuffer);
  const pdfPath = path.join(OUT_DIR, 't03-reference-53273.pdf');
  if (pdfBuffer.length > 0) fs.writeFileSync(pdfPath, pdfBuffer);
  record(
    'T03-11',
    pdfBody?.success === true && pdfMeta.hasMagic && pdfMeta.bytes > 1000
      ? 'PASS'
      : 'FAIL',
    { ...pdfMeta, fileName: pdfBody?.fileName || null },
  );
  evidence.pdf.push({ id: 'T03-11', ...pdfMeta, fileName: pdfBody?.fileName });

  // --- T03-12/13 actual decoded text, embedded font and rendered pages ---
  const rendered = inspectRenderedPdf(pdfBuffer, 't03-reference-53273');
  record('T03-12', rendered.fontEmbedded && rendered.persianText && rendered.persianDigits &&
    pdfMeta.hasIdentityH && pdfMeta.hasToUnicode ? 'PASS' : 'FAIL',
    { fontEmbedded: rendered.fontEmbedded, persianText: rendered.persianText,
      persianDigits: rendered.persianDigits, pages: rendered.pageFiles,
      visualReview: 'required by architect on rendered pages' });
  const facts = pdfFacts(rendered, snapBefore);
  const pdfAgainBody = parseJson((await postAction(page, { action: 'generate-pdf', quotationId })).body);
  const pdfAgainBuf = Buffer.from(pdfAgainBody?.pdfBase64 || '', 'base64');
  const renderedAgain = inspectRenderedPdf(pdfAgainBuf, 't03-repeat');
  record('T03-13', pdfAgainBody?.success === true && facts.ok &&
    sameRenderedPdf(rendered, renderedAgain) ? 'PASS' : 'FAIL',
    { facts, rasterHashes: rendered.rasterHashes, repeatRasterHashes: renderedAgain.rasterHashes });
  evidence.pdf.push({ id: 'T03-13', facts, rasterHashes: rendered.rasterHashes, pages: rendered.pageFiles });

  // --- T03-14 customer-facing parity ---
  const link = await postAction(page, {
    action: 'create-customer-link',
    quotationId,
    ttlHours: 24,
  });
  const linkBody = parseJson(link.body);
  let customerHtml = '';
  let customerViewOk = false;
  let customerViewFacts = null;
  if (linkBody?.success === true && typeof linkBody.viewUrl === 'string') {
    const viewResponse = await fetch(linkBody.viewUrl);
    customerHtml = await viewResponse.text();
    const viewPage = await context.newPage();
    try {
      await viewPage.setContent(customerHtml);
      const payable = await viewPage.locator('.row.payable strong').innerText();
      const lines = await viewPage.locator('tbody tr').allTextContents();
      const meta = await viewPage.locator('.meta').innerText();
      customerViewFacts = { payable: normalizeText(payable), lineCount: lines.length,
        customer: containsText(normalizeText(meta), snapBefore.customerSnapshot.name),
        issuer: containsText(normalizeText(meta), snapBefore.issuerSnapshot.legalName),
        linesMatch: lines.length === snapBefore.lines.length && lines.every((row, index) => {
          const line = snapBefore.lines[index];
          const text = normalizeText(row);
          const amounts = amountTokens(text);
          return containsText(text, line.name) && containsText(text, line.unit) &&
            [line.quantityScaled, line.unitPriceMicros, line.totalMicros].map(microsDisplay)
              .every((amount) => amounts.includes(amount));
        }) };
      customerViewOk = viewResponse.status === 200 &&
        customerViewFacts.payable === microsDisplay(snapBefore.totals.totalMicros) + ' ریال' &&
        customerViewFacts.customer && customerViewFacts.issuer && customerViewFacts.linesMatch && facts.ok;
    } finally { await viewPage.close(); }
    fs.writeFileSync(
      path.join(OUT_DIR, 't03-customer-view.html'),
      customerHtml.slice(0, 200000),
      'utf8',
    );
  }
  record('T03-14', customerViewOk ? 'PASS' : 'FAIL', {
    linkSuccess: linkBody?.success === true,
    facts: customerViewFacts,
  });
  evidence.http.push({ id: 'T03-14', link: redact(linkBody) });

  // --- T03-15 historical content AND raster unchanged after live mutation ---
  const stamp = `T03MUT-${Date.now()}`;
  const sqlLiteral = (value) => "'" + String(value).replace(/'/g, "''") + "'";
  let historicalOk = false;
  let historicalDetail = {};
  try {
    runSql(
      `update "${SCHEMA}".person set "nameFirstName" = '${stamp}', "nameLastName" = 'MUTATED' where id = '${personId}';`
    );
    runSql(
      `update "${SCHEMA}"."_catalogItem" set name = '${stamp}-ITEM' where id = '${fixtures.itemId}';`
    );
    runSql(
      `update "${SCHEMA}"."_price" set "unitPriceExact" = '999999.000000' where id = '${priceId}';`
    );
    const pdfAfterBody = parseJson((await postAction(page, { action: 'generate-pdf', quotationId })).body);
    const pdfAfterBuf = Buffer.from(pdfAfterBody?.pdfBase64 || '', 'base64');
    const renderedAfter = inspectRenderedPdf(pdfAfterBuf, 't03-after-live-mutation');
    const [snapAfterText, snapAfterHash] = dbRevisionJson(quotationId).split('\n---\n');
    const afterFacts = pdfFacts(renderedAfter, snapBefore);
    const rasterAndTextUnchanged = sameRenderedPdf(rendered, renderedAfter);
    historicalOk = snapAfterHash === snapBeforeHash && snapAfterText === snapBeforeText &&
      pdfAfterBody?.success === true && afterFacts.ok && rasterAndTextUnchanged &&
      !renderedAfter.text.includes(stamp);
    historicalDetail = { sealHashBefore: snapBeforeHash, sealHashAfter: snapAfterHash,
      rasterAndTextUnchanged, beforeRaster: rendered.rasterHashes, afterRaster: renderedAfter.rasterHashes,
      afterFacts, rawBytesUnchanged: sha256(pdfAfterBuf) === sha256(pdfBuffer) };
  } finally {
    const [firstName, lastName] = personBefore.split('|');
    runSql(
      `update "${SCHEMA}".person set "nameFirstName" = ${sqlLiteral(firstName)}, "nameLastName" = ${sqlLiteral(lastName)} where id = '${personId}';`
    );
    runSql(
      `update "${SCHEMA}"."_catalogItem" set name = ${sqlLiteral(fixtures.itemName)} where id = '${fixtures.itemId}';`
    );
    runSql(
      `update "${SCHEMA}"."_price" set "unitPriceExact" = ${sqlLiteral(fixtures.unitPriceExact)} where id = '${priceId}';`
    );
  }
  record('T03-15', historicalOk ? 'PASS' : 'FAIL', historicalDetail);

  // --- T03-16 dedicated disposable synthetic seal; never modify reference/history ---
  const negative = await saveScenario('NO_DISCOUNT');
  const negativeId = negative.body?.quotationId;
  if (!negative.body?.success || !negativeId || negativeId === quotationId) throw new Error('negative fixture creation failed');
  const pending = parseJson((await postAction(page, { action: 'transition', quotationId: negativeId,
    toStatus: 'PENDING_INTERNAL_APPROVAL', version: negative.body.version })).body);
  if (!pending?.success) throw new Error('negative fixture pending failed');
  const issued = parseJson((await postAction(page, { action: 'transition', quotationId: negativeId,
    toStatus: 'READY_TO_SEND', version: pending.version })).body);
  if (!issued?.success) throw new Error('negative fixture issuance failed');
  const original = dbRevisionJson(negativeId);
  const [negativeJson, negativeHash] = original.split('\n---\n');
  if (!negativeJson || !negativeHash) throw new Error('negative seal missing');
  const where = ` where "quotationId" = '${negativeId}' and "deletedAt" is null`;
  const updateRevision = (assign) => runSql(`update "${SCHEMA}"."_quotationRevision" set ${assign}${where};`);
  const requestNegative = async () => parseJson((await postAction(page, { action: 'generate-pdf', quotationId: negativeId })).body);
  let tamperedBody, incompleteBody;
  try {
    updateRevision('"snapshotHash" = ' + sqlLiteral('0'.repeat(64)));
    tamperedBody = await requestNegative();
    const incomplete = { ...JSON.parse(negativeJson), lines: [] };
    updateRevision('"snapshotJson" = ' + sqlLiteral(JSON.stringify(incomplete)) +
      ', "snapshotHash" = ' + sqlLiteral(sha256(canonicalize(incomplete))));
    incompleteBody = await requestNegative();
  } finally {
    updateRevision('"snapshotJson" = ' + sqlLiteral(negativeJson) + ', "snapshotHash" = ' + sqlLiteral(negativeHash));
  }
  record('T03-16', tamperedBody?.success === false && tamperedBody.code === 'REVISION_MISMATCH' &&
    incompleteBody?.success === false && incompleteBody.code === 'REVISION_MISMATCH' &&
    dbRevisionJson(negativeId) === original && dbRevisionJson(quotationId) === sealBefore ? 'PASS' : 'FAIL',
    { tampered: redact(tamperedBody), incomplete: redact(incompleteBody),
      isolatedFixture: negativeId, restored: dbRevisionJson(negativeId) === original });

  // --- T03-17 unauthorized ---
  const limitedContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'fa-IR',
    storageState: LIMITED_STATE_PATH,
  });
  const limitedPage = await limitedContext.newPage();
  await limitedPage.goto(`${BASE}/objects/people`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await limitedPage.waitForTimeout(2000);
  const denied = await postAction(limitedPage, {
    action: 'generate-pdf',
    quotationId,
  });
  const deniedBody = parseJson(denied.body);
  const badToken = await fetch(
    `${apiBase}/s/quotation/customer-view?token=not-a-real-token`,
  );
  const badTokenText = await badToken.text();
  const unauthorizedOk =
    deniedBody?.success === false &&
    badToken.status >= 400 &&
    !/53273/.test(badTokenText);
  record('T03-17', unauthorizedOk ? 'PASS' : 'FAIL', {
    denied: redact(deniedBody),
    badTokenStatus: badToken.status,
  });
  await limitedContext.close();

  // --- T03-18 UI issue / PDF / history ---
  await page.goto(`${BASE}/object/quotation/${quotationId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  const actionsTab = page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' });
  await actionsTab.waitFor({ state: 'visible', timeout: 60000 });
  await actionsTab.click({ timeout: 30000 });
  await page.waitForTimeout(1500);
  const historyVisible = await page
    .locator('text=تاریخچه')
    .first()
    .isVisible()
    .catch(() => false);
  const hashVisible = await page
    .locator(`text=${snapBeforeHash.slice(0, 12)}`)
    .first()
    .isVisible()
    .catch(() => false);
  const downloadBtn = page.locator('button', { hasText: 'دانلود PDF' }).first();
  let downloadOk = false;
  if (await downloadBtn.count()) {
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await downloadBtn.evaluate((node) => {
      node.scrollIntoView({ block: 'center' });
      node.click();
    });
    const download = await downloadPromise;
    if (download) {
      const downloadPath = path.join(OUT_DIR, 't03-ui-download.pdf');
      await download.saveAs(downloadPath);
      const uiPdf = fs.readFileSync(downloadPath);
      const uiRendered = inspectRenderedPdf(uiPdf, 't03-ui-download');
      downloadOk = pdfFacts(uiRendered, snapBefore).ok && sameRenderedPdf(rendered, uiRendered);
    } else {
      downloadOk = false;
    }
  }
  await page.screenshot({
    path: path.join(OUT_DIR, 't03-ui-history-pdf.png'),
    fullPage: true,
  });
  record(
    'T03-18',
    issuedRef?.success === true && issuedRef.status === 'READY_TO_SEND' && historyVisible && hashVisible && downloadOk
      ? 'PASS'
      : 'FAIL',
    { uiIssued: issuedRef?.status, historyVisible, hashVisible, downloadOk },
  );

  await browser.close();

  const passed = results.filter((row) => row.status === 'PASS').length;
  const failed = results.filter((row) => row.status === 'FAIL').length;
  const summary = {
    finishedAt: new Date().toISOString(),
    passed,
    failed,
    total: results.length,
    results,
    identity,
  };
  fs.writeFileSync(path.join(OUT_DIR, 't03-results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'http-evidence.json'), JSON.stringify(evidence.http, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'db-evidence.json'), JSON.stringify(evidence.db, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, 'hash-evidence.json'), JSON.stringify(evidence.hashes, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'financial-evidence.json'),
    JSON.stringify(evidence.financial, null, 2),
  );
  fs.writeFileSync(path.join(OUT_DIR, 'pdf-evidence.json'), JSON.stringify(evidence.pdf, null, 2));
  console.log(`T03 SUMMARY ${passed}/${results.length} PASS (${failed} FAIL)`);
  process.exit(failed === 0 && passed === 18 ? 0 : 1);
})().catch((error) => {
  console.error('T03 HARNESS ERROR', error);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, 'harness-error.json'),
    JSON.stringify({ message: String(error?.message || error), stack: error?.stack }, null, 2),
  );
  process.exit(2);
});

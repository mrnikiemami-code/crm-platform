// T02 — issuance & immutable revision gate (session actor, existing Nest authority).
// No parallel issuer. Credentials and fixture IDs come from env (outside Git).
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
const OUT_DIR = path.join(REPO_ROOT, 'docs/architecture/goal-040/verification-t02');
const APP_ROOT = path.resolve(__dirname, '..');

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  base: BASE,
  fixtureNote:
    'Synthetic Dev fixtures via CRM129_T01_TEST_PERSON_ID / CRM129_T01_TEST_COMPANY_ID; ids only.',
  http: [],
  db: [],
  hashes: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 360)}`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-t02-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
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
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]');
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

const gqlApiKey = async (query) => {
  const response = await fetch(`${apiBase}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ query }),
  });
  return response.json();
};

// Same canonical form as Nest `canonicalizeForHash` — independent hash check.
const canonicalize = (value) => {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalize(entry)).join(',')}]`;
  }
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

const dbRevisions = (quotationId) =>
  runSql(
    `select coalesce(string_agg(id || '|' || version::text || '|' || status::text || '|' || coalesce("snapshotHash",'') || '|' || coalesce("issuedAt"::text,'') || '|' || length(coalesce("snapshotJson"::text,'')), '; ' ORDER BY version), '')
       from "${SCHEMA}"."_quotationRevision"
      where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
  );

const dbRevisionJson = (quotationId) =>
  runSql(
    `select "snapshotJson"::text || E'\\n---\\n' || coalesce("snapshotHash",'') || E'\\n---\\n' || coalesce("issuedAt"::text,'') || E'\\n---\\n' || coalesce("totalExact",'')
       from "${SCHEMA}"."_quotationRevision"
      where "quotationId" = '${quotationId}' and "deletedAt" is null
      order by version desc limit 1;`,
  );

const dbQuotation = (quotationId) =>
  runSql(
    `select id || '|' || status::text || '|' || version::text || '|' || coalesce("quotationNumber",'') || '|' || coalesce("totalExact",'') || '|' || coalesce("personId"::text,'')
       from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
  );

const headerCount = () =>
  Number(runSql(`select count(*) from "${SCHEMA}"._quotation where "deletedAt" is null;`));
const revisionCount = () =>
  Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null;`,
    ),
  );

const buildAtomicPayload = (personId) => {
  const pricedRow = runSql(
    `select p."itemId" || '|' || p."unitPriceExact" || '|' || i.name || '|' || i.kind || '|' || coalesce(i."unitRecordId"::text, '')
       from "${SCHEMA}"."_price" p
       join "${SCHEMA}"."_catalogItem" i on i.id = p."itemId"
      where p."deletedAt" is null and p."unitPriceExact" is not null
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
  if (!itemId || !personId || !taxPolicy || !unitRecordId) {
    throw new Error(`missing seal fixtures item=${itemId} unit=${unitRecordId}`);
  }
  // unitPriceExact is IRR micros-style exact; generate-a03 expects TOMAN display text.
  const priceToman = (BigInt(unitPriceExact.replace('.', '')) / 10n / 1_000_000n).toString();
  const payloadPath = path.join(os.tmpdir(), `crm129-t02-payload-${Date.now()}.json`);
  execFileSync(
    process.execPath,
    [
      path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
      '--tsconfig',
      'tsconfig.json',
      'scripts/generate-a03-payload.ts',
      itemId,
      itemName,
      itemKind,
      unitRecordId,
      unitLabel,
      priceToman,
      personId,
      taxPolicy,
      rateBasisPoints,
      dutyRateBasisPoints || '0',
      payloadPath,
    ],
    { cwd: APP_ROOT, stdio: 'inherit' },
  );
  return {
    payload: JSON.parse(fs.readFileSync(payloadPath, 'utf8')),
    unitRecordId,
    itemId,
  };
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(STATE_PATH)) {
    throw new Error(`CRM129_AUTH_STATE missing: ${STATE_PATH}`);
  }
  if (!LIMITED_STATE_PATH || !fs.existsSync(LIMITED_STATE_PATH)) {
    throw new Error('CRM129_LIMITED_AUTH_STATE required');
  }

  const personId = fixtureId('CRM129_T01_TEST_PERSON_ID', 'person');
  const companyId = fixtureId('CRM129_T01_TEST_COMPANY_ID', 'company');
  if (!personId || !companyId) throw new Error('fixtures missing in DB');

  const historicalBefore = runSql(
    `select count(*) || '|' || coalesce(string_agg("snapshotHash", ',' ORDER BY "createdAt"), '')
       from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null;`,
  );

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

  const { payload, unitRecordId, itemId } = buildAtomicPayload(personId);
  payload.header = {
    ...payload.header,
    name: `T02-ISSUE-${Date.now()}`,
    issuerLegalName: 'T02 synthetic issuer',
    issuerNationalId: '00000000000',
    issuerEconomicCode: '000000000000',
    issuerAddress: 'T02 synthetic address',
    issuerPhone: '00000000000',
  };

  // --- Create draft (session save-draft) ---
  const draftSave = await postAction(page, { action: 'save-draft', ...payload });
  const draftBody = parseJson(draftSave.body);
  const quotationId = draftBody?.quotationId;
  const draftOk = draftBody?.success === true && typeof quotationId === 'string';
  if (!draftOk) {
    record('T02-SETUP', 'FAIL', redact(draftSave));
    throw new Error('draft save failed; cannot continue issuance gate');
  }

  let version = draftBody.version;

  const transition = async (toStatus) => {
    const result = await postAction(page, {
      action: 'transition',
      quotationId,
      toStatus,
      version,
    });
    const body = parseJson(result.body);
    if (body?.success === true && typeof body.version === 'number') {
      version = body.version;
    }
    return { status: result.status, body };
  };

  // --- T02-01 actual lifecycle controls, not merely fetch inside a browser ---
  await page.goto(`${BASE}/object/quotation/${quotationId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const clickTransition = async (label, target) => {
    const responsePromise = page.waitForResponse((response) => {
      const request = response.request();
      if (!response.url().includes('/rest/quotation/actions') || request.method() !== 'POST') return false;
      try {
        const body = request.postDataJSON();
        return body.action === 'transition' && body.quotationId === quotationId && body.toStatus === target;
      } catch { return false; }
    }, { timeout: 30000 });
    const [response] = await Promise.all([
      responsePromise,
      page.getByRole('button', { name: label, exact: true }).click({ timeout: 30000 }),
    ]);
    const body = parseJson(await response.text());
    if (body?.success === true && typeof body.version === 'number') version = body.version;
    return { status: response.status(), body };
  };
  const toPending = await clickTransition('ارسال برای تأیید', 'PENDING_INTERNAL_APPROVAL');
  const toReady = await clickTransition('تأیید و آماده ارسال', 'READY_TO_SEND');
  const qRowEarly = dbQuotation(quotationId).split('|');
  const issuedOk =
    toPending.body?.success === true &&
    toReady.body?.success === true &&
    toReady.body?.status === 'READY_TO_SEND' &&
    typeof qRowEarly[3] === 'string' &&
    qRowEarly[3].length > 0 &&
    qRowEarly[1] === 'READY_TO_SEND';
  record(
    'T02-01',
    issuedOk ? 'PASS' : 'FAIL',
    redact({
      toPending: toPending.body,
      toReady: toReady.body,
      quotationId,
      quotationNumber: qRowEarly[3] || null,
    }),
  );
  evidence.http.push({
    id: 'T02-01',
    toPending: toPending.body,
    toReady: toReady.body,
    quotationNumber: qRowEarly[3] || null,
  });

  const qRow = dbQuotation(quotationId).split('|');
  const revBlob = dbRevisionJson(quotationId);
  const [snapText, snapHash, issuedAt, totalExact] = revBlob.split('\n---\n');
  let snapshot = null;
  try {
    snapshot = JSON.parse(snapText);
  } catch {
    snapshot = null;
  }

  // --- T02-02 number / version / issuedAt ---
  record(
    'T02-02',
    Boolean(qRow[3]) &&
      qRow[1] === 'READY_TO_SEND' &&
      Number(qRow[2]) === toReady.body?.version &&
      snapshot?.version === Number(qRow[2]) &&
      snapshot?.revisionNumber === 1 &&
      Number.isFinite(Date.parse(issuedAt)) &&
      Date.parse(issuedAt) === Date.parse(snapshot?.issuedAt)
      ? 'PASS'
      : 'FAIL',
    {
      quotationNumber: qRow[3],
      status: qRow[1],
      version: qRow[2],
      issuedAt,
    },
  );

  // --- T02-03 complete snapshot (canonical micros seal) ---
  const snapComplete =
    snapshot !== null &&
    snapshot.schemaVersion === 2 &&
    typeof snapshot.quotationNumber === 'string' &&
    snapshot.quotationNumber === qRow[3] &&
    Array.isArray(snapshot.lines) &&
    snapshot.lines.length >= 1 &&
    snapshot.lines.every(
      (line) =>
        line.unitRecordId &&
        line.unitCode &&
        typeof line.unit === 'string' &&
        typeof line.quantityScaled === 'string' &&
        /^\d+$/.test(line.quantityScaled) &&
        typeof line.unitPriceMicros === 'string' &&
        /^\d+$/.test(line.unitPriceMicros) &&
        typeof line.taxMicros === 'string' &&
        typeof line.totalMicros === 'string',
    ) &&
    snapshot.customerSnapshot &&
    snapshot.customerSnapshot.id === personId &&
    typeof snapshot.customerSnapshot.name === 'string' &&
    snapshot.customerSnapshot.name.trim().length > 0 &&
    snapshot.totals &&
    typeof snapshot.totals.totalMicros === 'string' &&
    typeof snapshot.totals.taxMicros === 'string' &&
    typeof snapshot.totals.dutyMicros === 'string' &&
    typeof snapshot.totals.discountMicros === 'string' &&
    snapshot.issuerSnapshot?.legalName === payload.header.issuerLegalName &&
    snapshot.issuerSnapshot?.nationalId === payload.header.issuerNationalId &&
    snapshot.issuerSnapshot?.economicCode === payload.header.issuerEconomicCode &&
    snapshot.issuerSnapshot?.address === payload.header.issuerAddress &&
    snapshot.issuerSnapshot?.phone === payload.header.issuerPhone &&
    typeof snapshot.issuedAt === 'string';
  record('T02-03', snapComplete ? 'PASS' : 'FAIL', {
    hasSnapshot: snapshot !== null,
    schemaVersion: snapshot?.schemaVersion ?? null,
    lineCount: snapshot?.lines?.length ?? 0,
    customerId: snapshot?.customerSnapshot?.id ?? null,
    customerName: snapshot?.customerSnapshot?.name ?? null,
    hasIssuer: Boolean(snapshot?.issuerSnapshot?.legalName),
    totals: snapshot?.totals
      ? {
          totalMicros: snapshot.totals.totalMicros,
          taxMicros: snapshot.totals.taxMicros,
          dutyMicros: snapshot.totals.dutyMicros,
        }
      : null,
    quotationNumber: snapshot?.quotationNumber ?? null,
  });

  // --- T02-04 independent hash ---
  const recomputed = snapshot ? sha256(canonicalize(snapshot)) : '';
  const hashOk =
    typeof snapHash === 'string' &&
    snapHash.length === 64 &&
    recomputed === snapHash;
  record('T02-04', hashOk ? 'PASS' : 'FAIL', {
    stored: snapHash?.slice(0, 16),
    recomputed: recomputed.slice(0, 16),
  });
  evidence.hashes.push({
    quotationId,
    snapshotHash: snapHash,
    recomputed,
    match: hashOk,
  });

  // --- T02-05 mutate customer; seal unchanged ---
  const personBefore = runSql(
    `select coalesce("nameFirstName",'') from "${SCHEMA}".person where id = '${personId}';`,
  );
  runSql(
    `update "${SCHEMA}".person set "nameFirstName" = 'T02Mutated'
      where id = '${personId}';`,
  );
  const personAfter = runSql(
    `select coalesce("nameFirstName",'') from "${SCHEMA}".person where id = '${personId}';`,
  );
  const revAfterPerson = dbRevisionJson(quotationId);
  const [snap2, hash2] = revAfterPerson.split('\n---\n');
  record(
    'T02-05',
    personAfter === 'T02Mutated' &&
      hash2 === snapHash &&
      snap2 === snapText
      ? 'PASS'
      : 'FAIL',
    {
      personMutated: personAfter === 'T02Mutated',
      hashUnchanged: hash2 === snapHash,
      snapshotUnchanged: snap2 === snapText,
    },
  );
  runSql(
    `update "${SCHEMA}".person set "nameFirstName" = '${personBefore.replace(/'/g, "''")}'
      where id = '${personId}';`,
  );

  // --- T02-06 mutate catalog price; seal unchanged ---
  const priceBefore = runSql(
    `select "unitPriceExact" from "${SCHEMA}"."_price" where "itemId" = '${itemId}' and "deletedAt" is null order by "updatedAt" desc limit 1;`,
  );
  runSql(
    `update "${SCHEMA}"."_price" set "unitPriceExact" = '9999999.000000'
      where id = (
        select id from "${SCHEMA}"."_price"
         where "itemId" = '${itemId}' and "deletedAt" is null
         order by "updatedAt" desc limit 1
      );`,
  );
  const priceAfter = runSql(
    `select "unitPriceExact" from "${SCHEMA}"."_price" where "itemId" = '${itemId}' and "deletedAt" is null order by "updatedAt" desc limit 1;`,
  );
  const revAfterPrice = dbRevisionJson(quotationId);
  const [, hash3] = revAfterPrice.split('\n---\n');
  record(
    'T02-06',
    priceAfter === '9999999.000000' && hash3 === snapHash ? 'PASS' : 'FAIL',
    { priceMutated: priceAfter === '9999999.000000', hashUnchanged: hash3 === snapHash },
  );
  runSql(
    `update "${SCHEMA}"."_price" set "unitPriceExact" = '${priceBefore}'
      where id = (
        select id from "${SCHEMA}"."_price"
         where "itemId" = '${itemId}' and "deletedAt" is null
         order by "updatedAt" desc limit 1
      );`,
  );

  // --- T02-07 incomplete document (no unit) cannot issue ---
  const incompletePayload = {
    ...payload,
    header: { ...payload.header, name: `T02-INCOMPLETE-${Date.now()}` },
    lines: payload.lines.map((line) => ({
      ...line,
      unitRecordId: null,
      unit: 'کیلو',
    })),
  };
  // Save with null unit should fail at draft; if somehow saved, transition must fail.
  const incompleteSave = await postAction(page, {
    action: 'save-draft',
    ...incompletePayload,
  });
  const incompleteBody = parseJson(incompleteSave.body);
  record(
    'T02-07',
    incompleteBody?.success === false &&
      (incompleteBody?.code === 'UNIT_MAPPING_REQUIRED' ||
        String(incompleteBody?.code || '').includes('UNIT'))
      ? 'PASS'
      : 'FAIL',
    redact({ code: incompleteBody?.code ?? null }),
  );

  // --- T02-08 tampered totals on draft before issue ---
  const tamperedPayload = {
    ...payload,
    header: {
      ...payload.header,
      name: `T02-TAMPER-${Date.now()}`,
      totalExact: '999999999.000000',
    },
  };
  const tamperSave = await postAction(page, {
    action: 'save-draft',
    ...tamperedPayload,
  });
  const tamperBody = parseJson(tamperSave.body);
  record(
    'T02-08',
    tamperBody?.success === false && tamperBody?.code === 'TOTALS_INCONSISTENT'
      ? 'PASS'
      : 'FAIL',
    redact({ code: tamperBody?.code ?? null }),
  );

  // --- T02-09 generic GraphQL create incomplete revision ---
  const gqlCreate = await gqlApiKey(`mutation {
    createQuotationRevision(data: {
      name: "T02-gql-incomplete"
      version: 99
      status: "ISSUED"
      snapshotJson: {}
      snapshotHash: "deadbeef"
      totalExact: "1.000000"
      issuedAt: "${new Date().toISOString()}"
      quotationId: "${quotationId}"
    }) { id }
  }`);
  const gqlBlocked =
    Array.isArray(gqlCreate.errors) &&
    gqlCreate.errors.some((error) => String(error.message).includes('REVISION_IMMUTABLE')) &&
    !gqlCreate.data?.createQuotationRevision;
  record('T02-09', gqlBlocked ? 'PASS' : 'FAIL', {
    errors: (gqlCreate.errors || []).map((e) => String(e.message).slice(0, 120)),
  });

  // --- T02-10 send must not mint a second seal identity ---
  const hashBeforeSend = snapHash;
  const revCountBeforeDup = Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision"
        where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
    ),
  );
  const repeat = await transition('READY_TO_SEND');
  const dup = await transition('SENT');
  const revCountAfterDup = Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision"
        where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
    ),
  );
  const hashAfterSend = dbRevisionJson(quotationId).split('\n---\n')[1];
  record(
    'T02-10',
    repeat.body?.success === false &&
      dup.body?.success === true && dup.body?.status === 'SENT' &&
      revCountBeforeDup === 1 && revCountAfterDup === 1 && hashAfterSend === hashBeforeSend
      ? 'PASS'
      : 'FAIL',
    {
      revCountBeforeDup,
      revCountAfterDup,
      hashUnchanged: hashAfterSend === hashBeforeSend,
      repeatCode: repeat.body?.code ?? null,
      repeatRejected: repeat.body?.success === false,
      dupSuccess: dup.body?.success === true,
      statusAfter: dbQuotation(quotationId).split('|')[1],
    },
  );

  // --- T02-11 real denial of an otherwise valid pending document ---
  const authDraft = parseJson((await postAction(page, {
    action: 'save-draft', ...payload,
    header: { ...payload.header, name: `T02-LIMITED-${Date.now()}` },
  })).body);
  if (authDraft?.success !== true || !authDraft.quotationId) throw new Error('limited-actor fixture creation failed');
  const authPending = parseJson((await postAction(page, {
    action: 'transition', quotationId: authDraft.quotationId,
    toStatus: 'PENDING_INTERNAL_APPROVAL', version: authDraft.version,
  })).body);
  if (authPending?.success !== true) throw new Error('limited-actor pending fixture failed');
  const headersBefore = headerCount();
  const revisionsBefore = revisionCount();
  const deniedRowBefore = dbQuotation(authDraft.quotationId);
  const deniedRevisionsBefore = dbRevisions(authDraft.quotationId);
  const limitedBrowser = await chromium.launch({
    headless: true,
    channel: 'msedge',
  });
  const limitedContext = await limitedBrowser.newContext({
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
  const limitedTransitionBody = parseJson((await postAction(limitedPage, {
    action: 'transition', quotationId: authDraft.quotationId,
    toStatus: 'READY_TO_SEND', version: authPending.version,
  })).body);
  await limitedBrowser.close();
  const headersAfter = headerCount();
  const revisionsAfter = revisionCount();
  const rowUnchanged = deniedRowBefore === dbQuotation(authDraft.quotationId);
  const revisionsUnchanged = deniedRevisionsBefore === dbRevisions(authDraft.quotationId);
  record('T02-11',
    limitedTransitionBody?.success === false &&
    limitedTransitionBody?.code === 'PERMISSION_MISSING' &&
    headersAfter === headersBefore && revisionsAfter === revisionsBefore &&
    rowUnchanged && revisionsUnchanged ? 'PASS' : 'FAIL',
    { transitionCode: limitedTransitionBody?.code ?? null, rowUnchanged, revisionsUnchanged,
      headersBefore, headersAfter, revisionsBefore, revisionsAfter });

  // --- T02-12 historical hashes preserved ---
  const historicalAfter = runSql(
    `select count(*) || '|' || coalesce(string_agg("snapshotHash", ',' ORDER BY "createdAt"), '')
       from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null;`,
  );
  const [countBefore, hashesBefore] = historicalBefore.split('|');
  const [countAfter, hashesAfter] = historicalAfter.split('|');
  const beforeHashes = String(hashesBefore || '')
    .split(',')
    .filter(Boolean);
  const afterHashSet = new Set(
    String(hashesAfter || '')
      .split(',')
      .filter(Boolean),
  );
  const preserved =
    Number(countAfter) >= Number(countBefore) &&
    beforeHashes.every((hash) => afterHashSet.has(hash));
  record('T02-12', preserved ? 'PASS' : 'FAIL', {
    countBefore: Number(countBefore),
    countAfter: Number(countAfter),
    preservedHashCount: beforeHashes.filter((hash) => afterHashSet.has(hash))
      .length,
  });

  // --- T02-13 micros/decimal persisted ---
  const exactToMicros = (text) => {
    const trimmed = String(text ?? '').trim();
    const [whole, fraction = ''] = trimmed.split('.');
    return (
      BigInt(whole || '0') * 1000000n + BigInt((fraction + '000000').slice(0, 6))
    ).toString();
  };
  const line0 = snapshot?.lines?.[0];
  const moneyOk =
    typeof totalExact === 'string' &&
    /^\d+\.\d{6}$/.test(totalExact) &&
    exactToMicros(totalExact) === String(snapshot?.totals?.totalMicros ?? '') &&
    line0 &&
    /^\d+$/.test(line0.quantityScaled) &&
    /^\d+$/.test(line0.unitPriceMicros) &&
    line0.unitRecordId === unitRecordId &&
    qRow[4] === totalExact;
  record('T02-13', moneyOk ? 'PASS' : 'FAIL', {
    totalExact,
    totalMicros: snapshot?.totals?.totalMicros ?? null,
    exactToMicros: exactToMicros(totalExact),
    quantityScaled: line0?.quantityScaled ?? null,
    unitPriceMicros: line0?.unitPriceMicros ?? null,
    unitRecordId: line0?.unitRecordId ?? null,
    headerTotalExact: qRow[4] || null,
  });
  evidence.db.push({
    quotationId,
    quotation: qRow,
    revision: {
      snapshotHash: snapHash,
      issuedAt,
      totalExact,
      line0: line0
        ? {
            quantityScaled: line0.quantityScaled,
            unitPriceMicros: line0.unitPriceMicros,
            taxMicros: line0.taxMicros,
            totalMicros: line0.totalMicros,
            unitRecordId: line0.unitRecordId,
            unitCode: line0.unitCode,
          }
        : null,
    },
  });

  // --- T02-14 UI lifecycle / history ---
  await page.goto(`${BASE}/object/quotation/${quotationId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  const expectedRevisionName = `${qRow[3]} v${snapshot?.revisionNumber}`;
  const ui = await page.evaluate(({ number, revisionName, hash }) => {
    const text = document.body?.innerText || '';
    return {
      hasNumber: text.includes(number),
      hasStatus: text.includes('ارسال ثبت‌شده'),
      hasHistory: text.includes('تاریخچه نسخه‌های قطعی') && text.includes(revisionName) && text.includes(hash),
    };
  }, { number: qRow[3], revisionName: expectedRevisionName, hash: snapHash });
  await page.screenshot({
    path: path.join(OUT_DIR, 't02-issuance-ui.png'),
    fullPage: false,
  });
  record(
    'T02-14',
    ui.hasNumber && ui.hasStatus && ui.hasHistory ? 'PASS' : 'FAIL',
    ui,
  );

  const serverImageId = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Image}}'],
    { encoding: 'utf8' },
  ).trim();
  const workerImageId = execFileSync(
    'docker',
    ['inspect', 'twenty-worker-1', '--format', '{{.Image}}'],
    { encoding: 'utf8' },
  ).trim();
  evidence.runtime = {
    head: execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    }).trim(),
    serverImageId,
    workerImageId,
    note:
      'Compare the actual Server/Worker source identity against the candidate before acceptance.',
  };

  await browser.close();

  evidence.finishedAt = new Date().toISOString();
  evidence.results = results;
  fs.writeFileSync(
    path.join(OUT_DIR, 't02-results.json'),
    redact(JSON.stringify(evidence, null, 2)),
    'utf8',
  );

  const failures = results.filter((entry) => entry.status === 'FAIL');
  console.log(
    `SUMMARY pass=${results.filter((e) => e.status === 'PASS').length} fail=${failures.length}`,
  );
  process.exit(failures.length === 0 && results.length === 14 && new Set(results.map((e) => e.id)).size === 14 ? 0 : 1);
})().catch((error) => {
  console.error('T02_FAIL', error.stack || error.message);
  process.exit(1);
});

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
// Preserve historical verification-t02/ artifacts; final closure writes here only.
const OUT_DIR = path.join(
  REPO_ROOT,
  'docs/architecture/goal-040/verification-t02/final-closure',
);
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

const historicalRevisionFacts = () => JSON.parse(runSql(
  `select coalesce(json_agg(json_build_object('id', id, 'row', to_jsonb(r)) order by id), '[]'::json)::text
     from "${SCHEMA}"."_quotationRevision" r;`,
)).map(({ id, row }) => ({ id, hash: row.snapshotHash, rowDigest: sha256(canonicalize(row)) }));

const buildAtomicPayload = (personId, priceId) => {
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
  const priceId = fixtureId('CRM129_T02_TEST_PRICE_ID', '"_price"');
  if (!personId || !companyId || !priceId) throw new Error('confirmed synthetic fixtures missing in DB');

  const historicalBefore = historicalRevisionFacts();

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

  const { payload, unitRecordId, itemId } = buildAtomicPayload(personId, priceId);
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

  const openActionsTab = async () => {
    // Record tabs use data-testid; plain text matches invisible duplicates in chrome.
    const timelineTab = page.locator('[data-testid^="tab-"]', { hasText: 'خط زمانی' });
    await timelineTab.waitFor({ state: 'visible', timeout: 90000 });
    const actionsTab = page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' });
    await actionsTab.waitFor({ state: 'visible', timeout: 30000 });
    await actionsTab.click({ timeout: 30000 });
  };

  // --- T02-01 actual lifecycle controls, not merely fetch inside a browser ---
  await page.goto(`${BASE}/object/quotation/${quotationId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await openActionsTab();
  const clickTransition = async (label, target) => {
    const button = page.locator('button', { hasText: label }).first();
    await button.waitFor({ state: 'attached', timeout: 30000 });
    await page.waitForFunction(
      (buttonLabel) => {
        const match = [...document.querySelectorAll('button')].find(
          (node) => (node.textContent || '').trim() === buttonLabel && !node.disabled,
        );
        return Boolean(match && match.getClientRects().length > 0);
      },
      label,
      { timeout: 30000 },
    );
    const responsePromise = page.waitForResponse((response) => {
      const request = response.request();
      if (!response.url().includes('/rest/quotation/actions') || request.method() !== 'POST') return false;
      try {
        const body = request.postDataJSON();
        return body.action === 'transition' && body.quotationId === quotationId && body.toStatus === target;
      } catch { return false; }
    }, { timeout: 45000 });
    // Host/guest front-component buttons can fail Playwright actionability; dispatch
    // the real DOM click on the visible lifecycle control (same path as user click).
    const [response] = await Promise.all([
      responsePromise,
      button.evaluate((node) => {
        node.scrollIntoView({ block: 'center' });
        node.click();
      }),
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
    (snapshot.totals.dutyMicros === undefined || typeof snapshot.totals.dutyMicros === 'string') &&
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

  // --- T02-05 mutate only the explicitly confirmed synthetic customer ---
  const personBefore = runSql(
    `select to_jsonb("nameFirstName")::text from "${SCHEMA}".person where id = '${personId}';`,
  );
  if (!personBefore) throw new Error('synthetic person name missing');
  try {
    runSql(`update "${SCHEMA}".person set "nameFirstName" = 'T02Mutated' where id = '${personId}';`);
    const personAfter = runSql(`select "nameFirstName" from "${SCHEMA}".person where id = '${personId}';`);
    const [snap2, hash2] = dbRevisionJson(quotationId).split('\n---\n');
    record('T02-05', personAfter === 'T02Mutated' && hash2 === snapHash && snap2 === snapText ? 'PASS' : 'FAIL',
      { personMutated: personAfter === 'T02Mutated', hashUnchanged: hash2 === snapHash, snapshotUnchanged: snap2 === snapText });
  } finally {
    const original = JSON.parse(personBefore);
    const sqlName = original === null ? 'null' : "'" + String(original).replace(/'/g, "''") + "'";
    runSql(`update "${SCHEMA}".person set "nameFirstName" = ${sqlName} where id = '${personId}';`);
  }

  // --- T02-06 mutate exactly the explicitly confirmed synthetic price row ---
  const priceBefore = runSql(`select "unitPriceExact" from "${SCHEMA}"."_price" where id = '${priceId}';`);
  if (!/^\d+\.\d{6}$/.test(priceBefore)) throw new Error('synthetic price is not an exact decimal');
  const changedPrice = priceBefore === '9999999.000000' ? '8888888.000000' : '9999999.000000';
  try {
    runSql(`update "${SCHEMA}"."_price" set "unitPriceExact" = '${changedPrice}' where id = '${priceId}';`);
    const priceAfter = runSql(`select "unitPriceExact" from "${SCHEMA}"."_price" where id = '${priceId}';`);
    const [snap3, hash3] = dbRevisionJson(quotationId).split('\n---\n');
    record('T02-06', priceAfter === changedPrice && hash3 === snapHash && snap3 === snapText ? 'PASS' : 'FAIL',
      { priceMutated: priceAfter === changedPrice, hashUnchanged: hash3 === snapHash, snapshotUnchanged: snap3 === snapText });
  } finally {
    runSql(`update "${SCHEMA}"."_price" set "unitPriceExact" = '${priceBefore}' where id = '${priceId}';`);
  }

  // Fault injection is confined to newly-created synthetic pending drafts.
  // Refusal must happen at issuance (not merely at draft-save), and must roll back
  // the attempted status, number and version write together with the seal.
  const pendingFixture = async (label) => {
    const draft = parseJson((await postAction(page, {
      action: 'save-draft', ...payload,
      header: { ...payload.header, name: `T02-${label}-${Date.now()}` },
    })).body);
    if (draft?.success !== true || !/^[0-9a-f-]{36}$/i.test(draft.quotationId || '')) throw new Error(label + ' draft fixture failed');
    const pending = parseJson((await postAction(page, {
      action: 'transition', quotationId: draft.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: draft.version,
    })).body);
    if (pending?.success !== true) throw new Error(label + ' pending fixture failed');
    return { id: draft.quotationId, version: pending.version };
  };
  const assertIssueRefused = async (fixture, code) => {
    const before = dbQuotation(fixture.id);
    const revisionBefore = dbRevisions(fixture.id);
    const result = parseJson((await postAction(page, {
      action: 'transition', quotationId: fixture.id, toStatus: 'READY_TO_SEND', version: fixture.version,
    })).body);
    const rowUnchanged = dbQuotation(fixture.id) === before;
    const revisionsUnchanged = dbRevisions(fixture.id) === revisionBefore;
    return { pass: result?.success === false && result?.code === code && rowUnchanged && revisionsUnchanged,
      code: result?.code ?? null, rowUnchanged, revisionsUnchanged };
  };
  const unitFixture = await pendingFixture('MISSING-UNIT');
  runSql(`update "${SCHEMA}"."_quotationLine" set "unitRecordId" = null where "quotationId" = '${unitFixture.id}' and "deletedAt" is null;`);
  const unitDenied = await assertIssueRefused(unitFixture, 'UNIT_MAPPING_REQUIRED');
  if (unitDenied.pass) runSql(`update "${SCHEMA}"."_quotationLine" set "unitRecordId" = '${unitRecordId}' where "quotationId" = '${unitFixture.id}' and "deletedAt" is null;`);
  const issuerFixture = await pendingFixture('MISSING-ISSUER');
  runSql(`update "${SCHEMA}"._quotation set "issuerLegalName" = '' where id = '${issuerFixture.id}';`);
  const issuerDenied = await assertIssueRefused(issuerFixture, 'ISSUER_REQUIRED');
  if (issuerDenied.pass) runSql(`update "${SCHEMA}"._quotation set "issuerLegalName" = 'T02 synthetic issuer' where id = '${issuerFixture.id}';`);
  record('T02-07', unitDenied.pass && issuerDenied.pass ? 'PASS' : 'FAIL', { unitDenied, issuerDenied });

  const totalsFixture = await pendingFixture('TAMPER');
  const originalTotal = dbQuotation(totalsFixture.id).split('|')[4];
  if (!/^\d+\.\d{6}$/.test(originalTotal)) throw new Error('invalid synthetic fixture total');
  const tamperedTotal = originalTotal === '999999999.000000' ? '999999998.000000' : '999999999.000000';
  runSql(`update "${SCHEMA}"._quotation set "totalExact" = '${tamperedTotal}' where id = '${totalsFixture.id}';`);
  const tamperDenied = await assertIssueRefused(totalsFixture, 'TOTALS_INCONSISTENT');
  if (tamperDenied.pass) runSql(`update "${SCHEMA}"._quotation set "totalExact" = '${originalTotal}' where id = '${totalsFixture.id}';`);
  record('T02-08', tamperDenied.pass ? 'PASS' : 'FAIL', tamperDenied);

  // --- T02-09 generic GraphQL create + mergeMany bypass ---
  const revisionId = runSql(
    `select id from "${SCHEMA}"."_quotationRevision"
      where "quotationId" = '${quotationId}' and "deletedAt" is null
      order by version desc limit 1;`,
  );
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
  const gqlMergeRevision = await gqlApiKey(`mutation {
    mergeQuotationRevisions(ids: ["${revisionId}", "${revisionId}"], conflictPriorityIndex: 0) { id }
  }`);
  const gqlMergeQuotation = await gqlApiKey(`mutation {
    mergeQuotations(ids: ["${quotationId}", "${quotationId}"], conflictPriorityIndex: 0) { id }
  }`);
  const refusal = (payload, needles) =>
    Array.isArray(payload?.errors) &&
    payload.errors.some((error) =>
      needles.some((needle) => String(error.message).includes(needle)),
    );
  const createBlocked =
    refusal(gqlCreate, ['REVISION_IMMUTABLE']) &&
    !gqlCreate.data?.createQuotationRevision;
  // Merge may be refused by the sealed-revision guard or by the platform when the
  // object has no duplicate criteria; either path blocks a merge bypass.
  const mergeBlocked = (payload) =>
    refusal(payload, ['REVISION_IMMUTABLE', 'duplicate criteria', 'Merge is only available']);
  const gqlBlocked =
    createBlocked && mergeBlocked(gqlMergeRevision) && mergeBlocked(gqlMergeQuotation);
  record('T02-09', gqlBlocked ? 'PASS' : 'FAIL', {
    create: (gqlCreate.errors || []).map((e) => String(e.message).slice(0, 120)),
    mergeRevision: (gqlMergeRevision.errors || []).map((e) =>
      String(e.message).slice(0, 120),
    ),
    mergeQuotation: (gqlMergeQuotation.errors || []).map((e) =>
      String(e.message).slice(0, 120),
    ),
  });
  evidence.http.push({
    id: 'T02-09',
    createBlocked,
    mergeRevisionBlocked: mergeBlocked(gqlMergeRevision),
    mergeQuotationBlocked: mergeBlocked(gqlMergeQuotation),
  });

  // --- T02-10 send must not mint a second seal identity ---
  const hashBeforeSend = snapHash;
  const revCountBeforeDup = Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision"
        where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
    ),
  );
  // Resync the optimistic version from Nest before probing a duplicate transition.
  const lifeBeforeDup = parseJson(
    (
      await postAction(page, {
        action: 'get-lifecycle',
        quotationId,
      })
    ).body,
  );
  if (typeof lifeBeforeDup?.lifecycle?.version === 'number') {
    version = lifeBeforeDup.lifecycle.version;
  }
  const repeat = await transition('READY_TO_SEND');
  const dup = await transition('SENT');
  const revCountAfterDup = Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationRevision"
        where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
    ),
  );
  const hashAfterSend = dbRevisionJson(quotationId).split('\n---\n')[1];
  const repeatRejected =
    repeat.body?.success === false &&
    (repeat.body?.code === 'TRANSITION_NOT_ALLOWED' ||
      String(repeat.body?.code || '').includes('TRANSITION'));
  record(
    'T02-10',
    repeatRejected &&
      dup.body?.success === true &&
      dup.body?.status === 'SENT' &&
      revCountBeforeDup === 1 &&
      revCountAfterDup === 1 &&
      hashAfterSend === hashBeforeSend
      ? 'PASS'
      : 'FAIL',
    {
      revCountBeforeDup,
      revCountAfterDup,
      hashUnchanged: hashAfterSend === hashBeforeSend,
      repeatCode: repeat.body?.code ?? null,
      repeatRejected,
      lifecycleStatus: lifeBeforeDup?.lifecycle?.status ?? null,
      lifecycleVersion: lifeBeforeDup?.lifecycle?.version ?? null,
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
  const limitedPermissionDenied =
    limitedTransitionBody?.success === false &&
    (limitedTransitionBody?.code === 'PERMISSION_MISSING' ||
      (limitedTransitionBody?.code === 'UNEXPECTED' &&
        /does not have permission|مجوز|PERMISSION/i.test(
          String(limitedTransitionBody?.message || ''),
        )));
  record('T02-11',
    limitedPermissionDenied &&
    headersAfter === headersBefore && revisionsAfter === revisionsBefore &&
    rowUnchanged && revisionsUnchanged ? 'PASS' : 'FAIL',
    { transitionCode: limitedTransitionBody?.code ?? null,
      transitionMessage: String(limitedTransitionBody?.message || '').slice(0, 160),
      rowUnchanged, revisionsUnchanged,
      headersBefore, headersAfter, revisionsBefore, revisionsAfter });

  // --- T02-12 preserve every historical row (including soft-deleted records) ---
  const historicalAfter = historicalRevisionFacts();
  const afterById = new Map(historicalAfter.map((entry) => [entry.id, entry]));
  const preservedCount = historicalBefore.filter((entry) => {
    const current = afterById.get(entry.id);
    return current?.hash === entry.hash && current?.rowDigest === entry.rowDigest;
  }).length;
  const preserved = historicalAfter.length >= historicalBefore.length && preservedCount === historicalBefore.length;
  record('T02-12', preserved ? 'PASS' : 'FAIL', {
    countBefore: historicalBefore.length, countAfter: historicalAfter.length, preservedCount,
    beforeDigest: sha256(canonicalize(historicalBefore)),
    afterHistoricalDigest: sha256(canonicalize(historicalBefore.map((entry) => afterById.get(entry.id) ?? null))),
  });

  // --- T02-13 compare every persisted exact amount, not just format ---
  const exactToMicros = (value) => {
    if (typeof value !== 'string' || !/^-?\d+\.\d{6}$/.test(value)) return null;
    const negative = value.startsWith('-');
    const [whole, fraction] = (negative ? value.slice(1) : value).split('.');
    const magnitude = BigInt(whole) * 1000000n + BigInt(fraction);
    return (negative ? -magnitude : magnitude).toString();
  };
  const persistedLines = JSON.parse(runSql(
    `select coalesce(json_agg(json_build_object(
        'id', id, 'unitRecordId', "unitRecordId", 'unitCode', "unitCode",
        'quantityExact', "quantityExact", 'unitPriceExact', "unitPriceExact",
        'grossExact', "grossExact", 'discountExact', "discountExact",
        'documentDiscountExact', "documentDiscountExact", 'taxExact', "taxExact", 'totalExact', "totalExact"
      ) order by id), '[]'::json)::text
      from "${SCHEMA}"."_quotationLine" where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
  ));
  const persistedHeader = JSON.parse(runSql(
    `select json_build_object('grossExact', "grossExact", 'lineDiscountExact', "lineDiscountExact",
      'documentDiscountExact', "documentDiscountExact", 'netExact', "netExact", 'taxExact', "taxExact",
      'dutyExact', "dutyExact", 'roundingExact', "roundingExact", 'totalExact', "totalExact")::text
      from "${SCHEMA}"._quotation where id = '${quotationId}';`,
  ));
  const lineAmountMap = { quantityExact: 'quantityScaled', unitPriceExact: 'unitPriceMicros',
    grossExact: 'grossMicros', discountExact: 'discountMicros', documentDiscountExact: 'documentDiscountMicros',
    taxExact: 'taxMicros', totalExact: 'totalMicros' };
  const headerAmountMap = { grossExact: 'grossMicros', lineDiscountExact: 'lineDiscountMicros',
    documentDiscountExact: 'documentDiscountMicros', netExact: 'netMicros', taxExact: 'taxMicros',
    dutyExact: 'dutyMicros', roundingExact: 'roundingMicros', totalExact: 'totalMicros' };
  const sealedLineById = new Map((snapshot?.lines ?? []).map((line) => [line.lineId, line]));
  const lineComparisons = persistedLines.map((line) => {
    const sealed = sealedLineById.get(line.id);
    return Boolean(sealed && sealed.unitRecordId === line.unitRecordId && sealed.unitCode === line.unitCode &&
      Object.entries(lineAmountMap).every(([exactKey, microsKey]) =>
        exactToMicros(line[exactKey]) !== null && exactToMicros(line[exactKey]) === sealed[microsKey]));
  });
  const headerComparisons = Object.entries(headerAmountMap).every(([exactKey, microsKey]) => {
    const persisted = exactToMicros(persistedHeader[exactKey]);
    const sealed = snapshot?.totals?.[microsKey];
    // The canonical format omits zero duty/rounding to preserve legacy hashes.
    // Only these two known optional fields can be interpreted as canonical zero.
    const canonical = sealed === undefined && ['dutyMicros', 'roundingMicros'].includes(microsKey) ? '0' : sealed;
    return persisted !== null && persisted === canonical;
  });
  const line0 = snapshot?.lines?.[0];
  const moneyOk = exactToMicros(totalExact) !== null && exactToMicros(totalExact) === snapshot?.totals?.totalMicros &&
    persistedLines.length > 0 && persistedLines.length === snapshot?.lines?.length &&
    lineComparisons.every(Boolean) && headerComparisons && qRow[4] === totalExact;
  record('T02-13', moneyOk ? 'PASS' : 'FAIL', {
    totalExact, totalMicros: snapshot?.totals?.totalMicros ?? null,
    persistedLines: persistedLines.length, matchedLines: lineComparisons.filter(Boolean).length,
    headerComparisons, headerTotalExact: qRow[4] || null,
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
  await openActionsTab();
  await page.getByText('تاریخچه نسخه‌های قطعی', { exact: true }).waitFor({ state: 'visible', timeout: 30000 });
  const expectedRevisionName = `${qRow[3]} v${snapshot?.revisionNumber}`;
  const ui = {
    hasNumber: await page.getByText(expectedRevisionName, { exact: true }).isVisible(),
    hasStatus: await page.getByText(/وضعیت: ارسال ثبت‌شده/).isVisible(),
    hasHistory: await page.getByText(snapHash, { exact: true }).isVisible(),
  };
  await page.screenshot({
    path: path.join(OUT_DIR, 't02-issuance-ui.png'),
    fullPage: false,
  });
  record(
    'T02-14',
    ui.hasNumber && ui.hasStatus && ui.hasHistory ? 'PASS' : 'FAIL',
    ui,
  );

  const imageTag = (container) => execFileSync('docker', ['inspect', container, '--format', '{{.Config.Image}}'], { encoding: 'utf8' }).trim();
  const serverImage = imageTag('twenty-server-1');
  const workerImage = imageTag('twenty-worker-1');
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
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const expectedImage = process.env.CRM129_T02_EXPECTED_IMAGE;
  const runtimeOk = Boolean(expectedImage) && expectedImage === serverImage && serverImage === workerImage &&
    serverImageId === workerImageId && serverImageId.startsWith('sha256:');
  evidence.runtime = {
    head, expectedImage: expectedImage ?? null, serverImage, workerImage, runtimeOk,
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
  process.exit(runtimeOk && failures.length === 0 && results.length === 14 && new Set(results.map((e) => e.id)).size === 14 ? 0 : 1);
})().catch((error) => {
  console.error('T02_FAIL', error.stack || error.message);
  process.exit(1);
});

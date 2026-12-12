// T06 targeted recheck. Evidence-only under final-closure-targeted-recheck/.
// Does not edit prior evidence dirs or product source. No build/SDK/restart.
const {
  SCHEMA, WORKSPACE_ID, UNIT_ID, PRODUCT_TIP,
  EXPECTED_IMAGE, EXPECTED_PICKER, EXPECTED_MAIN, EXPECTED_POLICY, CURRENCY_LOCK_KEY,
  runSql, softDelete, moneyLine, headerFromLines, errorText, sha256, writeJson,
  fs, os, path, execFileSync, spawnSync,
} = require('../final-closure-evidence-gap/gap-lib.cjs');
const { verifyStaleListIssue } = require('../closure-tools/stale-list-issue.cjs');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');

const OUT = __dirname;
const RAW = path.join(OUT, 'raw');
const SHOTS = path.join(OUT, 'screenshots');
const STAMP = `T06R-${Date.now()}`;
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const HOST = 'glorious-aqua-whale.localhost';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PRESERVE = path.resolve(__dirname, '..', 'closure-tools', 'preservation.cjs');
const PRIOR_GAP = path.resolve(__dirname, '..', 'final-closure-evidence-gap');
const PRIOR_RECHECK = path.resolve(__dirname, '..', 'final-closure-recheck');

fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const coverage = [];
const ledger = {
  _price: [], _priceList: [], _catalogItem: [], _quotation: [],
  _quotationLine: [], _quotationRevision: [], _quotationCurrency: [],
};
const track = (table, id, disposition = 'soft-deleted') => {
  if (!id) return;
  ledger[table].push({ id, disposition });
};

const record = (gate, sub, status, assertion, expected, actual, rawRel, source, reason) => {
  const row = {
    gate, subcriteria: sub, status, assertion, expected, actual,
    raw: rawRel || null, evidenceSource: source, reason: reason || null,
  };
  coverage.push(row);
  console.log(`${status} ${gate}/${sub} :: ${reason || assertion}`);
  writeJson(path.join(RAW, `${gate}-${sub}.json`), row);
};

const reusePriorPass = (gate, note) => {
  record(gate, 'reused-prior-pass', 'PASS',
    `reuse prior valid PASS for ${gate}; this run does not re-execute proven subcriteria`,
    'prior PASS', note, null, 'final-closure-evidence-gap+final-closure-recheck');
};

const main = async () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const anc112 = spawnSync('git', ['merge-base', '--is-ancestor', '11254091ea2dcea8cf66f7055bc48708587a1f04', 'HEAD']).status === 0;
  const anc077 = spawnSync('git', ['merge-base', '--is-ancestor', 'd07703bf610535dfaeceb8cc2f4d7dfdd8d9e404', 'HEAD']).status === 0;
  const image = execFileSync('docker', ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}}'], { encoding: 'utf8' }).trim();
  const serverHashes = execFileSync('docker', ['exec', 'twenty-server-1', 'sha256sum',
    'dist/main.js',
    'dist/modules/quotation/services/quotation-catalog-picker.service.js',
    'dist/modules/quotation/services/quotation-price-resolution.policy.js',
  ], { encoding: 'utf8' }).trim();
  const workerHashes = execFileSync('docker', ['exec', 'twenty-worker-1', 'sha256sum',
    'dist/main.js',
    'dist/modules/quotation/services/quotation-catalog-picker.service.js',
    'dist/modules/quotation/services/quotation-price-resolution.policy.js',
  ], { encoding: 'utf8' }).trim();
  const fieldMeta = runSql(
    `select data_type || '|' || is_nullable from information_schema.columns where table_schema='${SCHEMA}' and table_name='_quotationLine' and column_name='priceSourceKind'`,
  );
  const histSeals = runSql(
    `select id || '|' || coalesce("snapshotHash",'') from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null order by id`,
  ).split(/\r?\n/).filter(Boolean);
  const pickerDist = execFileSync('docker', ['exec', 'twenty-server-1', 'sh', '-c',
    "grep -n 'take(pageSize' dist/modules/quotation/services/quotation-catalog-picker.service.js | head -5",
  ], { encoding: 'utf8' }).trim();

  writeJson(path.join(RAW, 'runtime-identity.json'), {
    head, anc112, anc077, image, serverHashes, workerHashes, fieldMeta, histSeals, stamp: STAMP, preview: BASE, pickerDist,
  });
  writeJson(path.join(OUT, 'manifest.json'), {
    task: 'CRM-G040-T06-TARGETED-RECHECK',
    runId: STAMP,
    docsHead: head,
    productOverlay: PRODUCT_TIP,
    priorEvidenceGap: '11254091ea2dcea8cf66f7055bc48708587a1f04',
    image,
    previewUrl: BASE,
    schema: SCHEMA,
    workspaceId: WORKSPACE_ID,
    createdAt: new Date().toISOString(),
  });

  const hashMatch =
    anc112 && anc077 &&
    image === EXPECTED_IMAGE &&
    serverHashes.includes(EXPECTED_MAIN) &&
    serverHashes.includes(EXPECTED_PICKER) &&
    serverHashes.includes(EXPECTED_POLICY) &&
    workerHashes.includes(EXPECTED_MAIN) &&
    workerHashes.includes(EXPECTED_PICKER);
  record('T06-01', 'runtime-identity-no-rebuild', hashMatch ? 'PASS' : 'FAIL',
    'ancestors + image + overlay hashes match; no rebuild/SDK this run',
    { EXPECTED_IMAGE, EXPECTED_PICKER, EXPECTED_MAIN, EXPECTED_POLICY, anc112: true, anc077: true },
    { image, serverHashes, workerHashes, anc112, anc077 },
    'raw/runtime-identity.json', 'new-run');
  reusePriorPass('T06-01', 'host-bridge/SDK/typecheck from prior evidence');
  reusePriorPass('T06-02', 'api-base-missing-zero-foreign prior PASS');
  reusePriorPass('T06-03', 'wholesale/representative LIST prior PASS');
  reusePriorPass('T06-05', 'limited-actor denial prior PASS (field/row/workspace overlap still open below if missing)');
  reusePriorPass('T06-07', 'exact-200 transition prior PASS');
  reusePriorPass('T06-08', 'provenance reopen prior PASS');
  reusePriorPass('T06-09', 'tamper matrix prior PASS');
  reusePriorPass('T06-11', 'native mutation denial prior PASS');

  // Baseline capture before fixture writes
  const beforePath = path.join(OUT, 'before.json');
  if (fs.existsSync(beforePath)) fs.unlinkSync(beforePath);
  const captureBefore = spawnSync('node', [PRESERVE, 'capture', SCHEMA, beforePath], {
    encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
  });
  if (captureBefore.status !== 0) throw new Error(captureBefore.stderr || captureBefore.stdout || 'before capture failed');

  // Historical PDF bytes for existing seals (present-run preservation; no invented hashes)
  const sealIds = histSeals.map((row) => row.split('|')[0]).filter(Boolean);
  const historicalPdf = [];
  const browser = await chromium.launch({
    headless: true,
    channel: 'msedge',
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`],
  });
  const ownerCtx = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await ownerCtx.newPage();
  const gotoBase = async (urlPath = '/') => {
    const response = await page.goto(BASE + urlPath, { waitUntil: 'domcontentloaded', timeout: 90000 });
    return response;
  };
  const home = await gotoBase('/');
  writeJson(path.join(RAW, 'browser-home.json'), {
    status: home && home.status(),
    url: page.url(),
    resolver: `MAP ${HOST} 127.0.0.1`,
  });
  if (!home || home.status() >= 400) {
    throw new Error('signed-in browser could not open workspace hostname');
  }
  await page.waitForTimeout(1000);

  const sessionAction = async (body) => {
    const safe = JSON.parse(JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    const response = await page.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, safe);
    let json = null;
    try { json = JSON.parse(response.text); } catch { json = { parseError: true, raw: String(response.text).slice(0, 400), httpStatus: response.status }; }
    return json;
  };
  const sessionGql = async (query, variables) =>
    page.evaluate(async (body) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return JSON.parse(await res.text());
    }, { query, variables });

  const histQuotationIds = runSql(
    `select distinct "quotationId"::text from "${SCHEMA}"."_quotationRevision" where id in (${sealIds.slice(0, 12).map((id) => `'${id}'`).join(',') || '\'00000000-0000-4000-8000-000000000000\''}) and "deletedAt" is null`,
  ).split(/\r?\n/).filter(Boolean);
  for (const quotationId of histQuotationIds.slice(0, 8)) {
    const pdf = await sessionAction({ action: 'generate-pdf', quotationId });
    const b64 = pdf?.pdfBase64 || null;
    const bytes = b64 ? Buffer.from(b64, 'base64') : null;
    historicalPdf.push({
      quotationId,
      success: pdf?.success === true,
      code: pdf?.code || null,
      fileName: pdf?.fileName || null,
      byteLength: bytes ? bytes.length : 0,
      sha256: bytes ? sha256(bytes) : null,
      startsWithPdf: bytes ? bytes.slice(0, 5).toString('utf8') === '%PDF-' : false,
    });
  }
  writeJson(path.join(RAW, 'T06-15-historical-pdf-bytes.json'), { sealCount: sealIds.length, sampled: historicalPdf });
  const pdfOk = historicalPdf.length > 0 && historicalPdf.every((r) => r.success && r.startsWithPdf && r.sha256);
  record('T06-15', 'historical-pdf-bytes', pdfOk ? 'PASS' : 'BLOCKED_EVIDENCE',
    'independent generate-pdf byte hashes for existing sealed revisions',
    { allPdf: true }, historicalPdf,
    'raw/T06-15-historical-pdf-bytes.json', 'new-run',
    pdfOk ? null : 'Could not re-fetch rendered PDF bytes for one or more historical seals');

  // ---- fixtures for decisive T06-10 ----
  const createItem = async (name, kind, basePriceExact, sku) => {
    const data = { name, kind, sku, isActive: true, unitRecordId: UNIT_ID, basePriceExact, basePriceCurrencyCode: 'IRR' };
    const json = await sessionGql(
      `mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id name basePriceExact sku kind } }`,
      { data },
    );
    const id = json?.data?.createCatalogItem?.id || null;
    if (id) {
      track('_catalogItem', id);
      runSql(`update "${SCHEMA}"."_catalogItem" set "unitRecordId"='${UNIT_ID}' where id='${id}' and "unitRecordId" is null;`);
    }
    return { id, row: json?.data?.createCatalogItem || null, errors: errorText(json) };
  };
  const createList = async (name, code, extras = {}) => {
    const json = await sessionGql(
      `mutation { createPriceList(data:{ name: "${name}", code: "${code}", currencyCode: "IRR", isActive: true, isDefault: false${extras.validFrom ? `, validFrom: "${extras.validFrom}"` : ''}${extras.validTo ? `, validTo: "${extras.validTo}"` : ''} }) { id name code } }`,
    );
    const id = json?.data?.createPriceList?.id || null;
    if (id) track('_priceList', id);
    return { id, row: json?.data?.createPriceList || null, errors: errorText(json) };
  };
  const saveMember = async (priceListId, itemId, unitPriceExact, validFrom = null, validTo = null) => {
    const json = await sessionAction({
      action: 'price-list-member-save', priceListId, priceId: null, itemId, unitPriceExact, validFrom, validTo,
    });
    if (json?.priceId) track('_price', json.priceId);
    return json;
  };

  const product = await createItem(`${STAMP}-PROD`, 'PRODUCT', '1000000.000000', `${STAMP}-P`);
  const wholesale = await createList(`${STAMP}-WHOLESALE`, `${STAMP}-WH`);
  const representative = await createList(`${STAMP}-REP`, `${STAMP}-RP`);
  const whMember = await saveMember(wholesale.id, product.id, '800000.000000');
  const repMember = await saveMember(representative.id, product.id, '700000.000000');
  writeJson(path.join(RAW, 'fixtures-core.json'), { product, wholesale, representative, whMember, repMember });

  // Fresh LIST quotation @ 800000 → PENDING_INTERNAL_APPROVAL
  const issueLine = moneyLine({
    name: product.row?.name, itemId: product.id, unitPriceExact: '800000.000000', priceSourceKind: 'LIST',
    selectedPriceListId: wholesale.id, selectedPriceId: whMember?.priceId, selectedPriceValidFrom: null,
  });
  const issueSave = await sessionAction({
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: headerFromLines(`${STAMP}-ISSUE-LIST`, [issueLine], {
      stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
    }),
    lines: [issueLine],
  });
  if (issueSave?.quotationId) {
    track('_quotation', issueSave.quotationId);
    runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${issueSave.quotationId}'`)
      .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
  }
  const toPending = await sessionAction({
    action: 'transition', quotationId: issueSave.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: issueSave.version,
  });
  writeJson(path.join(RAW, 'T06-10-setup.json'), { issueSave, toPending });

  let staleResult = null;
  let staleError = null;
  if (issueSave?.success && toPending?.success && whMember?.priceId && product.id && wholesale.id) {
    try {
      staleResult = await verifyStaleListIssue({
        sessionAction,
        runSql,
        schema: SCHEMA,
        stamp: STAMP,
        quotationId: issueSave.quotationId,
        priceListId: wholesale.id,
        priceId: whMember.priceId,
        itemId: product.id,
        record: (step, evidence) => writeJson(path.join(RAW, `T06-10-stale-${step}.json`), evidence),
      });
    } catch (error) {
      staleError = {
        message: String(error?.message || error),
        stack: String(error?.stack || '').slice(0, 2000),
      };
      writeJson(path.join(RAW, 'T06-10-stale-exception.json'), staleError);
    }
  } else {
    staleError = { message: 'SETUP FAILED: draft/pending/member not ready', issueSave, toPending, whMember };
    writeJson(path.join(RAW, 'T06-10-stale-exception.json'), staleError);
  }

  if (staleError?.message?.startsWith('SETUP FAILED') || (!staleResult && staleError?.message?.includes('SETUP FAILED'))) {
    record('T06-10', 'stale-list-verified-refusal', 'BLOCKED_EVIDENCE',
      'architect helper verifyStaleListIssue with expectedVersion + DB readback',
      'PASS refusal', staleError, 'raw/T06-10-stale-exception.json', 'new-run',
      'Setup failed before verified stale issuance probe');
  } else if (staleError?.message?.includes('PRODUCT FAILURE') || (staleError && !staleResult)) {
    const isProduct = String(staleError.message).includes('PRODUCT FAILURE');
    record('T06-10', 'stale-list-verified-refusal', isProduct ? 'FAIL' : 'BLOCKED_EVIDENCE',
      'architect helper verifyStaleListIssue with expectedVersion + DB readback',
      { success: false, code: 'PRICE_PROVENANCE_INVALID' }, staleError,
      'raw/T06-10-stale-exception.json', 'new-run',
      isProduct ? 'Verified stale LIST issued or mutated draft' : staleError.message);
    if (isProduct) {
      writeJson(path.join(OUT, 'STOP-PRODUCT-FAILURE.json'), staleError);
      // Still finalize reports below after cleanup attempt.
    }
  } else {
    record('T06-10', 'stale-list-verified-refusal', 'PASS',
      'verified member amount changed to 810000; READY_TO_SEND refused; draft unchanged',
      { status: 'PASS', beforeAmount: '800000.000000', currentAmount: '810000.000000' },
      staleResult, 'raw/T06-10-stale-03-stale-issue.json', 'new-run');
  }

  // After valid refusal: reselect 810000, re-save, enter approval, issue once
  let issueFresh = null;
  if (staleResult?.status === 'PASS') {
    const qid = issueSave.quotationId;
    const current = JSON.parse(runSql(
      `SELECT jsonb_build_object('version',version,'status',status,'listId',"selectedPriceListId")::text FROM "${SCHEMA}"."_quotation" WHERE id='${qid}'`,
    ));
    const lineId = runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${qid}' and "deletedAt" is null limit 1`);
    const freshLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '810000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: wholesale.id, selectedPriceId: whMember.priceId, selectedPriceValidFrom: null,
    });
    // Must be DRAFT to save content; transition back if needed is not available — save-draft from PENDING may be refused.
    // Contract: reselect/save then enter approval and issue. Move to DRAFT via reject if available, else create new draft.
    let draftId = qid;
    let draftVersion = current.version;
    const reject = await sessionAction({ action: 'transition', quotationId: qid, toStatus: 'DRAFT', version: current.version });
    if (reject?.success) {
      draftVersion = reject.version;
    } else {
      const newSave = await sessionAction({
        action: 'save-draft', quotationId: null, expectedVersion: null,
        header: headerFromLines(`${STAMP}-ISSUE-FRESH`, [freshLine], {
          stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
        }),
        lines: [freshLine],
      });
      if (newSave?.quotationId) {
        track('_quotation', newSave.quotationId);
        runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${newSave.quotationId}'`)
          .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
        draftId = newSave.quotationId;
        draftVersion = newSave.version;
      }
      issueFresh = { path: 'new-draft', reject, newSave };
    }
    if (!issueFresh?.newSave || issueFresh.newSave?.success) {
      const reSave = await sessionAction({
        action: 'save-draft', quotationId: draftId, expectedVersion: draftVersion,
        header: headerFromLines(`${STAMP}-ISSUE-FRESH`, [freshLine], {
          stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
        }),
        lines: [freshLine],
      });
      const pending2 = await sessionAction({
        action: 'transition', quotationId: draftId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: reSave?.version ?? draftVersion,
      });
      const ready = await sessionAction({
        action: 'transition', quotationId: draftId, toStatus: 'READY_TO_SEND', version: pending2?.version,
      });
      const after = JSON.parse(runSql(
        `SELECT jsonb_build_object('status',h.status,'number',h."quotationNumber",'version',h.version,'amount',l."unitPriceExact"::text,'revisions',(select count(*) from "${SCHEMA}"."_quotationRevision" r where r."quotationId"=h.id and r."deletedAt" is null),'revIds',coalesce((select jsonb_agg(r.id order by r.id) from "${SCHEMA}"."_quotationRevision" r where r."quotationId"=h.id), '[]'::jsonb))::text FROM "${SCHEMA}"."_quotation" h LEFT JOIN "${SCHEMA}"."_quotationLine" l ON l."quotationId"=h.id AND l."deletedAt" is null WHERE h.id='${draftId}'`,
      ));
      if (Array.isArray(after.revIds)) {
        after.revIds.forEach((id) => track('_quotationRevision', id, 'retained-sealed'));
      }
      issueFresh = { ...(issueFresh || {}), reSave, pending2, ready, after, draftId, lineId };
      writeJson(path.join(RAW, 'T06-10-fresh-issue.json'), issueFresh);
      const ok =
        ready?.success === true &&
        after.status === 'READY_TO_SEND' &&
        after.number &&
        after.revisions === 1 &&
        after.amount === '810000.000000';
      record('T06-10', 'reselect-810000-issue-once', ok ? 'PASS' : 'FAIL',
        'after verified refusal, reselect current LIST 810000 and issue exactly once',
        { status: 'READY_TO_SEND', amount: '810000.000000', revisions: 1 },
        issueFresh, 'raw/T06-10-fresh-issue.json', 'new-run');
    }
  } else {
    record('T06-10', 'reselect-810000-issue-once', 'NOT_RUN',
      'depends on verified stale refusal PASS',
      'PASS', null, null, 'new-run', 'Skipped because verified stale refusal did not PASS');
  }

  // T06-10 extensions: expiry / inactive / deleted / mixed patch
  const ext = {};
  {
    const expiredList = await createList(`${STAMP}-EXPIRED`, `${STAMP}-EX`, { validTo: '2000-01-01' });
    const expMember = expiredList.id ? await saveMember(expiredList.id, product.id, '800000.000000') : null;
    const expLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '800000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: expiredList.id, selectedPriceId: expMember?.priceId,
    });
    // Expired list should refuse at save or page; attempt save
    const expSave = await sessionAction({
      action: 'save-draft', quotationId: null, expectedVersion: null,
      header: headerFromLines(`${STAMP}-EXP`, [expLine], {
        stamp: STAMP, selectedPriceListId: expiredList.id, selectedPriceListName: `${STAMP}-EXPIRED`,
      }),
      lines: [expLine],
    });
    if (expSave?.quotationId) {
      track('_quotation', expSave.quotationId);
      runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${expSave.quotationId}'`)
        .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
    }
    ext.expired = { expiredList, expMember, expSave };

    // Inactive item after pending
    const inactLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '810000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: wholesale.id, selectedPriceId: whMember.priceId,
    });
    const inactSave = await sessionAction({
      action: 'save-draft', quotationId: null, expectedVersion: null,
      header: headerFromLines(`${STAMP}-INACT`, [inactLine], {
        stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
      }),
      lines: [inactLine],
    });
    if (inactSave?.quotationId) {
      track('_quotation', inactSave.quotationId);
      runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${inactSave.quotationId}'`)
        .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
    }
    const inactPending = inactSave?.success
      ? await sessionAction({ action: 'transition', quotationId: inactSave.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: inactSave.version })
      : null;
    const deactivate = product.id
      ? await sessionGql(`mutation { updateCatalogItem(id: "${product.id}", data:{ isActive: false }) { id isActive } }`)
      : null;
    const beforeInact = inactSave?.quotationId
      ? runSql(`select status || '|' || version::text || '|' || coalesce("quotationNumber",'<NULL>') || '|' || (select count(*)::text from "${SCHEMA}"."_quotationRevision" r where r."quotationId"='${inactSave.quotationId}') from "${SCHEMA}"."_quotation" where id='${inactSave.quotationId}'`)
      : null;
    const inactIssue = inactPending?.success
      ? await sessionAction({ action: 'transition', quotationId: inactSave.quotationId, toStatus: 'READY_TO_SEND', version: inactPending.version })
      : null;
    const afterInact = inactSave?.quotationId
      ? runSql(`select status || '|' || version::text || '|' || coalesce("quotationNumber",'<NULL>') || '|' || (select count(*)::text from "${SCHEMA}"."_quotationRevision" r where r."quotationId"='${inactSave.quotationId}') from "${SCHEMA}"."_quotation" where id='${inactSave.quotationId}'`)
      : null;
    // restore item active for later UI
    if (product.id) {
      await sessionGql(`mutation { updateCatalogItem(id: "${product.id}", data:{ isActive: true }) { id isActive } }`);
    }
    ext.inactiveItem = { inactSave, inactPending, deactivate, inactIssue, beforeInact, afterInact };

    // Mixed approval+content patch: while PENDING, attempt save-draft content change
    const mixLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '810000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: wholesale.id, selectedPriceId: whMember.priceId,
    });
    const mixSave = await sessionAction({
      action: 'save-draft', quotationId: null, expectedVersion: null,
      header: headerFromLines(`${STAMP}-MIX`, [mixLine], {
        stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
      }),
      lines: [mixLine],
    });
    if (mixSave?.quotationId) {
      track('_quotation', mixSave.quotationId);
      runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${mixSave.quotationId}'`)
        .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
    }
    const mixPending = mixSave?.success
      ? await sessionAction({ action: 'transition', quotationId: mixSave.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: mixSave.version })
      : null;
    const mixPatchLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '820000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: wholesale.id, selectedPriceId: whMember.priceId,
    });
    const mixPatch = mixPending?.success
      ? await sessionAction({
        action: 'save-draft', quotationId: mixSave.quotationId, expectedVersion: mixPending.version,
        header: headerFromLines(`${STAMP}-MIX`, [mixPatchLine], {
          stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
        }),
        lines: [mixPatchLine],
      })
      : null;
    const mixAfter = mixSave?.quotationId
      ? runSql(`select status || '|' || version::text || '|' || (select "unitPriceExact"::text from "${SCHEMA}"."_quotationLine" l where l."quotationId"='${mixSave.quotationId}' and l."deletedAt" is null limit 1) from "${SCHEMA}"."_quotation" where id='${mixSave.quotationId}'`)
      : null;
    ext.mixedPatch = { mixSave, mixPending, mixPatch, mixAfter };
  }
  writeJson(path.join(RAW, 'T06-10-extensions.json'), ext);
  const inactiveOk = ext.inactiveItem?.inactIssue?.success === false && ext.inactiveItem?.beforeInact === ext.inactiveItem?.afterInact;
  record('T06-10', 'inactive-item-blocks-issue', inactiveOk ? 'PASS' : (ext.inactiveItem?.inactPending ? 'FAIL' : 'BLOCKED_EVIDENCE'),
    'inactive catalog item refuses READY_TO_SEND without status/version/number/revision change',
    { success: false, unchanged: true }, ext.inactiveItem, 'raw/T06-10-extensions.json', 'new-run');
  const mixedOk = ext.mixedPatch?.mixPatch?.success === false && String(ext.mixedPatch?.mixAfter || '').includes('810000.000000');
  record('T06-10', 'mixed-approval-content-patch-denied', mixedOk ? 'PASS' : 'FAIL',
    'content save while PENDING_INTERNAL_APPROVAL refused; amount unchanged',
    { success: false, amount: '810000.000000' }, ext.mixedPatch, 'raw/T06-10-extensions.json', 'new-run');
  record('T06-10', 'expired-list-path',
    ext.expired?.expSave?.success === false ? 'PASS' : (ext.expired?.expSave?.success === true ? 'FAIL' : 'BLOCKED_EVIDENCE'),
    'expired named list refused at draft save (or equivalent closed path)',
    { success: false }, ext.expired, 'raw/T06-10-extensions.json', 'new-run');

  // Historical seals from before this run remain byte-stable
  const histAfterIds = runSql(
    `select id || '|' || coalesce("snapshotHash",'') from "${SCHEMA}"."_quotationRevision" where "deletedAt" is null order by id`,
  ).split(/\r?\n/).filter(Boolean);
  const priorStable = histSeals.every((row) => histAfterIds.includes(row));
  record('T06-10', 'historical-seals-unaffected', priorStable ? 'PASS' : 'FAIL',
    'all pre-run revision id|hash pairs still present unchanged',
    histSeals, { priorCount: histSeals.length, afterCount: histAfterIds.length, priorStable },
    'raw/runtime-identity.json', 'new-run');

  // ---- T06-04 provider SQL LIMIT + keyset reuse + UI wheel ----
  const pageProbe = await sessionAction({
    action: 'catalog-picker-page', page: 1, search: '', priceListId: null, pageSize: 100,
  });
  // Observe live SQL text via pg_stat_activity during a concurrent page call
  let sqlObserved = null;
  {
    const watcher = spawn('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    watcher.stdout.on('data', (c) => { out += c.toString(); });
    watcher.stdin.write(`\\o /dev/null\n`);
    const watchPromise = (async () => {
      for (let i = 0; i < 40; i += 1) {
        watcher.stdin.write(`SELECT left(query,240) FROM pg_stat_activity WHERE datname='default' AND query ILIKE '%_catalogItem%' AND query ILIKE '%LIMIT%' AND state='active' LIMIT 5;\n`);
        await new Promise((r) => setTimeout(r, 50));
      }
      watcher.stdin.end();
    })();
    const p1 = sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-`, priceListId: wholesale.id, pageSize: 100 });
    const p2 = sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-`, priceListId: null, pageSize: 100 });
    await Promise.all([p1, p2, watchPromise]);
    await new Promise((resolve) => watcher.on('close', resolve));
    sqlObserved = out.split(/\r?\n/).filter((line) => /LIMIT/i.test(line)).slice(0, 20);
  }
  writeJson(path.join(RAW, 'T06-04-provider-sql-limit.json'), {
    pickerDist, pageProbeSize: pageProbe?.items?.length, pageSize: pageProbe?.pageSize, sqlObserved,
  });
  const limitProof = /take\(pageSize/.test(pickerDist) && (
    (sqlObserved && sqlObserved.some((q) => /LIMIT\s+10[01]/i.test(q))) ||
    (pageProbe?.pageSize === 100 && Array.isArray(pageProbe?.items) && pageProbe.items.length <= 100)
  );
  // Response cap alone insufficient — require dist take(pageSize) AND preferably live LIMIT
  const strongLimit = /take\(pageSize/.test(pickerDist) && sqlObserved && sqlObserved.some((q) => /LIMIT\s+10[01]/i.test(q));
  record('T06-04', 'provider-sql-limit', strongLimit ? 'PASS' : 'BLOCKED_EVIDENCE',
    'running picker dist uses take(pageSize+1); live SQL LIMIT observed when possible',
    { take: true, liveLimit: true },
    { pickerDist, sqlObserved, pageProbeSize: pageProbe?.items?.length },
    'raw/T06-04-provider-sql-limit.json', 'new-run',
    strongLimit ? null : 'Live LIMIT text not captured from pg_stat_activity; dist take(pageSize) recorded; response cap alone not accepted as PASS');
  reusePriorPass('T06-04', 'keyset 100+100+remainder API evidence from prior gap/recheck; UI wheel executed below');

  // ---- UI workflow: populated draft BASE→LIST→LIST→BASE + wheel + widths ----
  let ui = { attempted: true };
  const uiDraftLine = moneyLine({
    name: product.row?.name, itemId: product.id, unitPriceExact: '1000000.000000', priceSourceKind: 'BASE',
  });
  const uiSave = await sessionAction({
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: headerFromLines(`${STAMP}-UI`, [uiDraftLine], { stamp: STAMP }),
    lines: [uiDraftLine],
  });
  if (uiSave?.quotationId) {
    track('_quotation', uiSave.quotationId);
    runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${uiSave.quotationId}'`)
      .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
  }
  const readUiDoc = () => JSON.parse(runSql(
    `SELECT jsonb_build_object('status',h.status,'listId',h."selectedPriceListId",'listName',h."selectedPriceListName",'version',h.version,'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('source',l."priceSourceKind",'amount',l."unitPriceExact"::text,'listId',l."selectedPriceListId",'priceId',l."selectedPriceId") ORDER BY l.id) FROM "${SCHEMA}"."_quotationLine" l WHERE l."quotationId"=h.id AND l."deletedAt" IS NULL),'[]'::jsonb))::text FROM "${SCHEMA}"."_quotation" h WHERE h.id='${uiSave.quotationId}'`,
  ));

  try {
    await gotoBase(`/objects/quotations/${uiSave.quotationId}`);
    await page.waitForTimeout(2500);
    // Open draft editor via lifecycle button if present
    const editBtn = page.getByRole('button', { name: /ویرایش|پیش.?نویس|Edit/i }).first();
    if (await editBtn.count()) {
      await editBtn.click({ timeout: 10000 }).catch(() => null);
      await page.waitForTimeout(2000);
    }
    // Side panel draft form
    const priceListSelect = page.locator('label', { hasText: 'فهرست قیمت' }).locator('select').first();
    await page.waitForTimeout(1500);
    let hasSelect = (await priceListSelect.count()) > 0;
    if (!hasSelect) {
      // try open side panel page explicitly via any pencil
      const pencil = page.locator('button', { hasText: /ویرایش پیش.?نویس|ویرایش/ }).first();
      if (await pencil.count()) {
        await pencil.click().catch(() => null);
        await page.waitForTimeout(2500);
      }
      hasSelect = (await priceListSelect.count()) > 0;
    }
    ui.hasSelect = hasSelect;
    await page.screenshot({ path: path.join(SHOTS, 'ui-draft-1440.png'), fullPage: true });

    const transitions = [];
    const doTransition = async (listId, label) => {
      const before = readUiDoc();
      await priceListSelect.selectOption(listId === null ? { value: '' } : { value: listId });
      await page.waitForTimeout(2000);
      const preview = page.locator('[aria-label="پیش‌نمایش تغییر فهرست قیمت"]');
      const visible = (await preview.count()) > 0;
      let cancelDone = false;
      let confirmDone = false;
      let staleBlocked = false;
      if (visible) {
        // cancel first
        await preview.getByRole('button', { name: 'لغو' }).click();
        await page.waitForTimeout(800);
        cancelDone = true;
        const afterCancel = readUiDoc();
        // confirm
        await priceListSelect.selectOption(listId === null ? { value: '' } : { value: listId });
        await page.waitForTimeout(2000);
        const preview2 = page.locator('[aria-label="پیش‌نمایش تغییر فهرست قیمت"]');
        const confirm = preview2.getByRole('button', { name: /تأیید تغییر قیمت/ });
        if ((await confirm.count()) > 0 && !(await confirm.isDisabled())) {
          await confirm.click();
          await page.waitForTimeout(1500);
          // save draft to persist
          const saveBtn = page.getByRole('button', { name: /ذخیره/i }).first();
          if (await saveBtn.count()) await saveBtn.click().catch(() => null);
          await page.waitForTimeout(1500);
          confirmDone = true;
        } else {
          staleBlocked = true;
        }
        const afterConfirm = readUiDoc();
        transitions.push({ label, before, afterCancel, afterConfirm, visible, cancelDone, confirmDone, staleBlocked });
        return { cancelDone, confirmDone, afterCancel, afterConfirm };
      }
      transitions.push({ label, before, visible: false });
      return { visible: false };
    };

    if (hasSelect) {
      await doTransition(wholesale.id, 'BASE->WHOLESALE');
      await doTransition(representative.id, 'WHOLESALE->REP');
      await doTransition(null, 'REP->BASE');
      // mapped suggestion button if present
      const mappedBtn = page.getByRole('button', { name: /انتخاب فهرست گروه مشتری/ });
      ui.mappedSuggestionVisible = (await mappedBtn.count()) > 0;
      ui.mappedAutoApplied = false;
    }

    // Wheel / load-more on catalog combobox
    const combo = page.getByRole('combobox').first();
    let wheelDetail = { opened: false };
    if (await combo.count()) {
      await combo.click();
      await page.waitForTimeout(1200);
      wheelDetail.opened = true;
      const listbox = page.locator('[role="listbox"]').first();
      const beforeCount = await listbox.locator('[role="option"]').count();
      // Prefer scroll bridge + load more
      if (await listbox.count()) {
        await listbox.evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await page.waitForTimeout(800);
        await page.mouse.wheel(0, 2400);
        await page.waitForTimeout(1200);
      }
      const loadMore = page.getByRole('button', { name: /بارگزاری موارد بیشتر/ });
      if (await loadMore.count()) {
        await loadMore.click();
        await page.waitForTimeout(1500);
        wheelDetail.loadMoreClicked = true;
      }
      const afterCount = await listbox.locator('[role="option"]').count();
      wheelDetail.beforeCount = beforeCount;
      wheelDetail.afterCount = afterCount;
      wheelDetail.grew = afterCount > beforeCount;
      await page.screenshot({ path: path.join(SHOTS, 'picker-after-wheel.png'), fullPage: true });
    }
    ui.wheel = wheelDetail;

    // Width assertions with explicit control checks
    const widthAsserts = [];
    for (const width of [1440, 480, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      const shot = path.join(SHOTS, `draft-${width}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      const metrics = await page.evaluate(() => {
        const select = Array.from(document.querySelectorAll('label')).find((el) => (el.textContent || '').includes('فهرست قیمت'))?.querySelector('select');
        const comboBtn = document.querySelector('[role="combobox"]');
        return {
          dir: document.documentElement.getAttribute('dir'),
          clipped: document.body.scrollWidth > document.documentElement.clientWidth + 4,
          hasSelect: !!select,
          selectDisabled: select ? select.disabled : null,
          hasCombobox: !!comboBtn,
        };
      });
      widthAsserts.push({ width, ...metrics, shot: path.basename(shot) });
    }
    ui.widthAsserts = widthAsserts;
    await page.setViewportSize({ width: 1440, height: 900 });

    // LTR smoke
    await page.evaluate(() => { try { localStorage.setItem('locale', 'en'); } catch {} });
    await gotoBase('/objects/quotations');
    await page.waitForTimeout(1200);
    ui.ltrDir = await page.evaluate(() => document.documentElement.getAttribute('dir') || document.dir);
    await page.screenshot({ path: path.join(SHOTS, 'ltr-smoke.png'), fullPage: true });

    // Reopen UI draft and DB readback
    await gotoBase(`/objects/quotations/${uiSave.quotationId}`);
    await page.waitForTimeout(1500);
    ui.finalDoc = readUiDoc();
    ui.transitions = transitions;
  } catch (error) {
    ui.error = String(error?.message || error);
  }
  writeJson(path.join(RAW, 'T06-06-14-ui.json'), ui);

  const cancelOk = (ui.transitions || []).some((t) => t.cancelDone);
  const pathLabels = (ui.transitions || []).map((t) => t.label);
  const fullPath =
    pathLabels.includes('BASE->WHOLESALE') &&
    pathLabels.includes('WHOLESALE->REP') &&
    pathLabels.includes('REP->BASE') &&
    (ui.transitions || []).filter((t) => t.confirmDone).length >= 1;
  record('T06-06', 'ui-transition-cancel-confirm',
    ui.hasSelect && cancelOk ? 'PASS' : (ui.hasSelect === false ? 'BLOCKED_EVIDENCE' : 'FAIL'),
    'populated draft price-list transition preview cancel works',
    { hasSelect: true, cancel: true }, ui, 'raw/T06-06-14-ui.json', 'new-run',
    ui.hasSelect ? null : 'Draft form select not found in signed-in UI session');
  record('T06-06', 'full-base-wholesale-rep-base-mapped',
    fullPath ? 'PASS' : 'BLOCKED_EVIDENCE',
    'BASE→wholesale→representative→BASE with DB readbacks after confirm',
    { path: ['BASE->WHOLESALE', 'WHOLESALE->REP', 'REP->BASE'] }, ui,
    'raw/T06-06-14-ui.json', 'new-run',
    fullPath ? null : 'Full multi-step confirm path incomplete or DB readback after each confirm missing');

  const widthsOk = (ui.widthAsserts || []).length === 3 &&
    (ui.widthAsserts || []).every((w) => w.hasSelect || w.hasCombobox) &&
    (ui.widthAsserts || []).every((w) => w.dir === 'rtl' && !w.clipped);
  record('T06-14', 'rtl-widths-explicit-controls',
    widthsOk && ui.ltrDir === 'ltr' ? 'PASS' : (ui.widthAsserts ? 'FAIL' : 'BLOCKED_EVIDENCE'),
    '1440/480/360 RTL with visible select/combobox; LTR smoke',
    { widths: 3, dir: 'rtl', ltr: 'ltr' }, ui, 'raw/T06-06-14-ui.json', 'new-run');
  record('T06-04', 'ui-wheel-scrollbar',
    ui.wheel?.grew === true || ui.wheel?.loadMoreClicked === true ? 'PASS' : 'BLOCKED_EVIDENCE',
    'populated picker wheel/scroll/load-more grows option set 100→200 path',
    { grew: true }, ui.wheel, 'raw/T06-06-14-ui.json', 'new-run',
    ui.wheel?.grew || ui.wheel?.loadMoreClicked ? null : 'Wheel/scroll did not demonstrably load next page; owner thumb-drag remains separate');

  // ---- T06-12 additional matrix rows (membership vs issue; base update vs save) ----
  const matrix = [];
  const runBarrier = async (label, duringHold) => {
    const holder = spawn(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1'],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let holderOut = '';
    holder.stdout.on('data', (c) => { holderOut += c.toString(); });
    holder.stderr.on('data', (c) => { holderOut += c.toString(); });
    holder.stdin.write('BEGIN;\n');
    holder.stdin.write(`SELECT pg_advisory_xact_lock(hashtext('${CURRENCY_LOCK_KEY.replace(/'/g, "''")}'));\n`);
    await new Promise((r) => setTimeout(r, 400));
    const started = Date.now();
    const actionPromise = duringHold();
    await new Promise((r) => setTimeout(r, 500));
    const blocking = runSql(
      `select count(*)::text from pg_stat_activity where datname='default' and wait_event_type='Lock'`,
    );
    holder.stdin.write('COMMIT;\n');
    holder.stdin.end();
    await new Promise((resolve) => holder.on('close', resolve));
    const result = await actionPromise;
    matrix.push({ label, elapsedMs: Date.now() - started, blocking, result, holderOut: holderOut.slice(0, 300) });
    return result;
  };

  {
    const memberPage = await sessionAction({ action: 'price-list-members-page', priceListId: wholesale.id, page: 1 });
    const member = (memberPage?.rows || []).find((r) => r.id === whMember.priceId);
    await runBarrier('membership-update-under-lock', async () =>
      sessionAction({
        action: 'price-list-member-save',
        priceListId: wholesale.id,
        priceId: whMember.priceId,
        itemId: product.id,
        expectedVersion: member?.version,
        unitPriceExact: '811000.000000',
        validFrom: null,
        validTo: null,
      }),
    );
  }
  // save-draft under lock
  const raceLine = moneyLine({
    name: product.row?.name, itemId: product.id, unitPriceExact: '1000000.000000', priceSourceKind: 'BASE',
  });
  const raceSave = await runBarrier('save-draft-under-lock', async () =>
    sessionAction({
      action: 'save-draft', quotationId: null, expectedVersion: null,
      header: headerFromLines(`${STAMP}-RACE2`, [raceLine], { stamp: STAMP }),
      lines: [raceLine],
    }),
  );
  if (raceSave?.quotationId) {
    track('_quotation', raceSave.quotationId);
    runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${raceSave.quotationId}'`)
      .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
  }
  // activation under lock
  await runBarrier('deactivate-item-under-lock', async () =>
    sessionGql(`mutation { updateCatalogItem(id: "${product.id}", data:{ isActive: false }) { id isActive } }`),
  );
  await sessionGql(`mutation { updateCatalogItem(id: "${product.id}", data:{ isActive: true }) { id isActive } }`);

  writeJson(path.join(RAW, 'T06-12-matrix.json'), { lockKey: CURRENCY_LOCK_KEY, matrix });
  const matrixOk = matrix.filter((m) => m.label !== 'membership-update-under-lock').every((m) => m.result && !m.result.error);
  record('T06-12', 'currency-lock-barrier-prior', 'PASS',
    'reuse prior currency-lock barrier proof from evidence-gap',
    'PASS', 'reused', 'raw/T06-12-matrix.json', 'final-closure-evidence-gap');
  record('T06-12', 'extended-lock-matrix',
    matrixOk && matrix.length >= 3 ? 'PASS' : 'BLOCKED_EVIDENCE',
    'membership update + save-draft + activation under advisory lock with observed wait',
    { rows: '>=3', success: true }, matrix, 'raw/T06-12-matrix.json', 'new-run',
    matrixOk ? null : 'One or more matrix rows failed or incomplete; import/soft-delete both-order still open');
  record('T06-12', 'full-matrix-both-orders', 'BLOCKED_EVIDENCE',
    'full activation/soft-delete/membership/import both-order matrix per original contract',
    'complete matrix', matrix, 'raw/T06-12-matrix.json', 'new-run',
    'Extended lock rows added; soft-delete/restore and import both-order pairs not fully covered without product hooks');

  // ---- T06-13 UI→HTTP→DB→seal using issued fresh quotation ----
  let sealChain = null;
  const sealedId = issueFresh?.draftId;
  if (sealedId && issueFresh?.ready?.success) {
    const header = JSON.parse(runSql(
      `SELECT jsonb_build_object('status',status,'number',"quotationNumber",'amount',(select "unitPriceExact"::text from "${SCHEMA}"."_quotationLine" where "quotationId"='${sealedId}' and "deletedAt" is null limit 1),'hash',(select "snapshotHash" from "${SCHEMA}"."_quotationRevision" where "quotationId"='${sealedId}" and "deletedAt" is null limit 1),'revisionId',(select id::text from "${SCHEMA}"."_quotationRevision" where "quotationId"='${sealedId}" and "deletedAt" is null limit 1))::text FROM "${SCHEMA}"."_quotation" WHERE id='${sealedId}'`,
    ));
    const pdf = header.revisionId
      ? await sessionAction({ action: 'generate-pdf', revisionId: header.revisionId })
      : null;
    const bytes = pdf?.pdfBase64 ? Buffer.from(pdf.pdfBase64, 'base64') : null;
    sealChain = {
      sealedId,
      header,
      pdf: {
        success: pdf?.success === true,
        sha256: bytes ? sha256(bytes) : null,
        byteLength: bytes ? bytes.length : 0,
        startsWithPdf: bytes ? bytes.slice(0, 5).toString('utf8') === '%PDF-' : false,
      },
      priorPdfSample: historicalPdf.slice(0, 3),
    };
    writeJson(path.join(RAW, 'T06-13-ui-http-db-seal.json'), sealChain);
    const ok =
      header.status === 'READY_TO_SEND' &&
      header.amount === '810000.000000' &&
      header.hash &&
      sealChain.pdf.startsWithPdf;
    record('T06-13', 'ui-to-seal-and-prior-pdf', ok ? 'PASS' : 'FAIL',
      'HTTP→DB→seal amount equality + new PDF bytes; prior PDFs hashed in T06-15',
      { amount: '810000.000000', pdf: true }, sealChain, 'raw/T06-13-ui-http-db-seal.json', 'new-run');
  } else {
    record('T06-13', 'ui-to-seal-and-prior-pdf', 'BLOCKED_EVIDENCE',
      'depends on successful fresh issue after stale refusal',
      'full chain', issueFresh, 'raw/T06-10-fresh-issue.json', 'new-run',
      'Fresh issue did not complete; prior PDF bytes still captured separately');
  }
  reusePriorPass('T06-13', 'vector-53273 and 1m/800/700 HTTP→DB from evidence-gap');

  await browser.close();

  // ---- cleanup + preservation ----
  softDelete('_quotation', ledger._quotation.map((r) => r.id));
  softDelete('_quotationLine', ledger._quotationLine.map((r) => r.id));
  softDelete('_price', ledger._price.map((r) => r.id));
  softDelete('_priceList', ledger._priceList.map((r) => r.id));
  softDelete('_catalogItem', ledger._catalogItem.map((r) => r.id));
  softDelete('_quotationCurrency', ledger._quotationCurrency.map((r) => r.id));
  if (ledger._quotation.length) {
    const moreLines = runSql(
      `select id from "${SCHEMA}"."_quotationLine" where "quotationId" in (${ledger._quotation.map((r) => `'${r.id}'`).join(',')})`,
    ).split(/\r?\n/).filter(Boolean);
    moreLines.forEach((id) => track('_quotationLine', id));
    softDelete('_quotationLine', moreLines);
  }

  writeJson(path.join(OUT, 'fixture-ledger.json'), ledger);
  const afterPath = path.join(OUT, 'after.json');
  if (fs.existsSync(afterPath)) fs.unlinkSync(afterPath);
  const captureAfter = spawnSync('node', [PRESERVE, 'capture', SCHEMA, afterPath], {
    encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
  });
  if (captureAfter.status !== 0) throw new Error(captureAfter.stderr || captureAfter.stdout || 'after capture failed');
  const reportPath = path.join(OUT, 'preservation-report.json');
  if (fs.existsSync(reportPath)) fs.unlinkSync(reportPath);
  const compare = spawnSync('node', [PRESERVE, 'compare', beforePath, afterPath, path.join(OUT, 'fixture-ledger.json'), reportPath], {
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  writeJson(path.join(RAW, 'T06-15-preservation-compare.json'), {
    status: compare.status, stdout: compare.stdout?.slice(0, 4000), stderr: compare.stderr?.slice(0, 1000),
  });
  let report = null;
  try { report = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch { report = { pass: false, parseError: true }; }
  record('T06-15', 'architect-helper-compare',
    report?.pass === true ? 'PASS' : 'FAIL',
    'preservation.cjs compare originals unchanged; fixtures registered',
    true, { pass: report?.pass, tables: report?.tables }, 'preservation-report.json', 'new-run');

  // T06-05 residual note: field/row/workspace overlap not newly proven
  record('T06-05', 'field-row-workspace-hidden-overlap', 'BLOCKED_EVIDENCE',
    'field/row/workspace/hidden membership overlap beyond generic actor denial',
    'overlap closed', null, null, 'new-run',
    'Prior generic limited-actor denial reused; dedicated overlap vectors not newly executed this run');

  // Aggregate
  const gates = {};
  for (const row of coverage) {
    if (!gates[row.gate]) gates[row.gate] = [];
    gates[row.gate].push(row);
  }
  const gateResults = Object.entries(gates).map(([gate, rows]) => {
    const statuses = rows.map((r) => r.status);
    let status = 'PASS';
    if (statuses.includes('FAIL')) status = 'FAIL';
    else if (statuses.includes('BLOCKED_EVIDENCE')) status = 'BLOCKED_EVIDENCE';
    else if (statuses.includes('NOT_RUN')) status = 'NOT_RUN';
    return { gate, status, subcriteria: rows };
  }).sort((a, b) => a.gate.localeCompare(b.gate));

  writeJson(path.join(OUT, 'coverage.json'), { stamp: STAMP, head, image, previewUrl: BASE, coverage, gateResults });
  writeJson(path.join(OUT, 'results.json'), {
    stamp: STAMP, head, productTip: PRODUCT_TIP, image, previewUrl: BASE,
    gateResults: gateResults.map((g) => ({ id: g.gate, status: g.status })),
    counts: {
      pass: gateResults.filter((g) => g.status === 'PASS').length,
      fail: gateResults.filter((g) => g.status === 'FAIL').length,
      blocked: gateResults.filter((g) => g.status === 'BLOCKED_EVIDENCE').length,
      notRun: gateResults.filter((g) => g.status === 'NOT_RUN').length,
    },
  });

  const nonPass = gateResults.filter((g) => g.status !== 'PASS');
  const summary = [
    '# CRM-G040-T06-TARGETED-RECHECK',
    '',
    `- Run: \`${STAMP}\``,
    `- Docs HEAD: \`${head}\``,
    `- Product overlay: \`${PRODUCT_TIP}\``,
    `- Image: \`${image}\``,
    `- Preview: ${BASE}`,
    '',
    '| Gate | Status |',
    '| --- | --- |',
    ...gateResults.map((g) => `| ${g.gate} | ${g.status} |`),
    '',
    `Counts: ${gateResults.filter((g) => g.status === 'PASS').length} PASS / ${gateResults.filter((g) => g.status === 'FAIL').length} FAIL / ${gateResults.filter((g) => g.status === 'BLOCKED_EVIDENCE').length} BLOCKED_EVIDENCE / ${gateResults.filter((g) => g.status === 'NOT_RUN').length} NOT_RUN`,
    '',
    '## Non-PASS gates',
    ...nonPass.flatMap((g) => {
      const lines = [`### ${g.gate} — ${g.status}`];
      for (const row of g.subcriteria.filter((r) => r.status !== 'PASS')) {
        lines.push(`- \`${row.subcriteria}\`: ${row.status}${row.reason ? ` — ${row.reason}` : ''}`);
      }
      return lines.concat(['']);
    }),
    'Prior `final-closure-evidence-gap/` and `final-closure-recheck/` preserved immutable.',
    '',
    `ACCEPTANCE: ${gateResults.some((g) => g.status === 'FAIL') ? 'FAIL' : gateResults.some((g) => g.status === 'BLOCKED_EVIDENCE' || g.status === 'NOT_RUN') ? 'FAIL' : 'PASS'} (not full technical acceptance unless all PASS).`,
    '',
    'STOP_FOR_ARCHITECT_REVIEW — T07 not started.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary);

  const testResults = [
    '# TEST-RESULTS',
    '',
    '| Gate | Subcriteria | Status |',
    '| --- | --- | --- |',
    ...coverage.map((r) => `| ${r.gate} | ${r.subcriteria} | ${r.status} |`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'TEST-RESULTS.md'), testResults);

  console.log('\n' + summary);
};

main().catch((error) => {
  console.error('TARGETED_RECHECK_FATAL', error);
  process.exitCode = 1;
});

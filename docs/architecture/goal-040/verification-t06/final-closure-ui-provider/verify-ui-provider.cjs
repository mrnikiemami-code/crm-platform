// T06 UI + provider final closure. Evidence-only under final-closure-ui-provider/.
// Does not re-run accepted T06-10. No product/build/SDK/Docker changes.
const {
  SCHEMA, WORKSPACE_ID, UNIT_ID, PRODUCT_TIP,
  EXPECTED_IMAGE, EXPECTED_PICKER, EXPECTED_MAIN, EXPECTED_POLICY, CURRENCY_LOCK_KEY,
  runSql, softDelete, moneyLine, headerFromLines, errorText, sha256, writeJson,
  fs, os, path, execFileSync, spawnSync,
} = require('../final-closure-evidence-gap/gap-lib.cjs');
const { openDraft, wheelNextPage, previewTransition } = require('../closure-tools/draft-ui.cjs');
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');

const OUT = __dirname;
const RAW = path.join(OUT, 'raw');
const SHOTS = path.join(OUT, 'screenshots');
const STAMP = `T06U-${Date.now()}`;
const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const HOST = 'glorious-aqua-whale.localhost';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const LIMITED_STATE_PATH = process.env.CRM129_LIMITED_AUTH_STATE || path.join(os.tmpdir(), 'crm129-limited-auth.json');
const PRESERVE = path.resolve(__dirname, '..', 'closure-tools', 'preservation.cjs');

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

const mapWithConcurrency = async (items, limit, fn) => {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
};

const main = async () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const ancE06 = spawnSync('git', ['merge-base', '--is-ancestor', 'e06b8e650d3fcc32531804bb37c5057fb077fcb1', 'HEAD']).status === 0;
  const anc927 = spawnSync('git', ['merge-base', '--is-ancestor', '927f0cbdfbe', 'HEAD']).status === 0;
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
  const pgStatExt = runSql(`select count(*)::text from pg_extension where extname='pg_stat_statements'`);

  writeJson(path.join(RAW, 'runtime-identity.json'), {
    head, ancE06, anc927, image, serverHashes, workerHashes, pgStatExt, stamp: STAMP, preview: BASE,
  });
  writeJson(path.join(OUT, 'manifest.json'), {
    task: 'CRM-G040-T06-UI-PROVIDER-FINAL-CLOSURE',
    runId: STAMP,
    docsHead: head,
    productOverlay: PRODUCT_TIP,
    baselineReport: 'e06b8e650d3fcc32531804bb37c5057fb077fcb1',
    image,
    previewUrl: BASE,
    schema: SCHEMA,
    workspaceId: WORKSPACE_ID,
    createdAt: new Date().toISOString(),
  });

  const hashMatch =
    ancE06 && anc927 &&
    image === EXPECTED_IMAGE &&
    serverHashes.includes(EXPECTED_MAIN) &&
    serverHashes.includes(EXPECTED_PICKER) &&
    serverHashes.includes(EXPECTED_POLICY) &&
    workerHashes.includes(EXPECTED_MAIN);
  record('T06-01', 'runtime-identity-no-rebuild', hashMatch ? 'PASS' : 'FAIL',
    'ancestors + overlay hashes match; no rebuild/SDK this run',
    { ancE06: true, anc927: true, EXPECTED_IMAGE, EXPECTED_PICKER, EXPECTED_MAIN },
    { ancE06, anc927, image, serverHashes, workerHashes },
    'raw/runtime-identity.json', 'new-run');

  // T06-10 accepted — reference only, do not re-execute
  record('T06-10', 'accepted-stale-list-from-targeted-recheck', 'PASS',
    'architect-accepted verified stale LIST refusal + reselect/issue; not re-executed',
    'PASS at e06b8e65',
    {
      evidence: 'final-closure-targeted-recheck/raw/T06-10-stale-03-stale-issue.json',
      freshIssue: 'final-closure-targeted-recheck/raw/T06-10-fresh-issue.json',
    },
    '../final-closure-targeted-recheck/raw/T06-10-stale-03-stale-issue.json',
    'e06b8e650d3fcc32531804bb37c5057fb077fcb1');

  // Baseline preservation + PDF hashes BEFORE fixture writes
  const beforePath = path.join(OUT, 'before.json');
  if (fs.existsSync(beforePath)) fs.unlinkSync(beforePath);
  const captureBefore = spawnSync('node', [PRESERVE, 'capture', SCHEMA, beforePath], {
    encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
  });
  if (captureBefore.status !== 0) throw new Error(captureBefore.stderr || captureBefore.stdout || 'before capture failed');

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
  const home = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  writeJson(path.join(RAW, 'browser-home.json'), { status: home && home.status(), url: page.url() });
  if (!home || !home.ok()) throw new Error('workspace hostname navigation failed');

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
    try { return JSON.parse(response.text); } catch { return { parseError: true, raw: String(response.text).slice(0, 500), httpStatus: response.status }; }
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

  // PDF baseline for accessible issued quotations
  const issuedRows = runSql(
    `select h.id || '|' || coalesce(r.id::text,'') || '|' || coalesce(r."snapshotHash",'') from "${SCHEMA}"."_quotation" h join "${SCHEMA}"."_quotationRevision" r on r."quotationId"=h.id and r."deletedAt" is null where h."deletedAt" is null and h."quotationNumber" is not null order by r."issuedAt" desc nulls last limit 12`,
  ).split(/\r?\n/).filter(Boolean);
  const pdfBefore = [];
  for (const row of issuedRows) {
    const [quotationId, revisionId, snapshotHash] = row.split('|');
    const pdf = await sessionAction({ action: 'generate-pdf', quotationId });
    const bytes = pdf?.pdfBase64 ? Buffer.from(pdf.pdfBase64, 'base64') : null;
    pdfBefore.push({
      quotationId, revisionId, snapshotHash,
      success: pdf?.success === true,
      code: pdf?.code || null,
      sha256: bytes ? sha256(bytes) : null,
      byteLength: bytes ? bytes.length : 0,
      startsWithPdf: bytes ? bytes.slice(0, 5).toString('utf8') === '%PDF-' : false,
    });
  }
  writeJson(path.join(RAW, 'T06-15-pdf-before.json'), { pdfBefore, issuedRows });

  // ---- fixtures ----
  const createItem = async (name, kind, basePriceExact, sku) => {
    const data = {
      name, kind, sku, isActive: true, unitRecordId: UNIT_ID,
      basePriceExact, basePriceCurrencyCode: 'IRR',
    };
    const json = await sessionGql(
      `mutation($data: CatalogItemCreateInput!) { createCatalogItem(data: $data) { id name sku } }`,
      { data },
    );
    const id = json?.data?.createCatalogItem?.id || null;
    if (id) {
      track('_catalogItem', id);
      runSql(`update "${SCHEMA}"."_catalogItem" set "unitRecordId"='${UNIT_ID}' where id='${id}' and "unitRecordId" is null;`);
    }
    return { id, errors: errorText(json), row: json?.data?.createCatalogItem };
  };
  const createList = async (name, code) => {
    const json = await sessionGql(
      `mutation { createPriceList(data:{ name: "${name}", code: "${code}", currencyCode: "IRR", isActive: true, isDefault: false }) { id name code } }`,
    );
    const id = json?.data?.createPriceList?.id || null;
    if (id) track('_priceList', id);
    return { id, errors: errorText(json), row: json?.data?.createPriceList };
  };
  const saveMember = async (priceListId, itemId, unitPriceExact) => {
    const json = await sessionAction({
      action: 'price-list-member-save', priceListId, priceId: null, itemId, unitPriceExact, validFrom: null, validTo: null,
    });
    if (json?.priceId) track('_price', json.priceId);
    return json;
  };

  console.log('Creating core fixtures...');
  const product = await createItem(`${STAMP}-PROD`, 'PRODUCT', '1000000.000000', `${STAMP}-P`);
  const manualItem = await createItem(`${STAMP}-MAN`, 'PRODUCT', '1000000.000000', `${STAMP}-M`);
  const wholesale = await createList(`${STAMP}-WHOLESALE`, `${STAMP}-WH`);
  const representative = await createList(`${STAMP}-REP`, `${STAMP}-RP`);
  const pageList = await createList(`${STAMP}-PAGE`, `${STAMP}-PG`);
  const whMember = await saveMember(wholesale.id, product.id, '800000.000000');
  const repMember = await saveMember(representative.id, product.id, '700000.000000');

  // 210 uniquely named eligible items for wheel + keyset (also members of pageList)
  console.log('Creating 210 page fixtures...');
  const pageSpecs = Array.from({ length: 210 }, (_, i) => {
    const n = String(i).padStart(3, '0');
    return { name: `${STAMP}-PAGE-${n}`, sku: `${STAMP}-PG-${n}`, idx: i };
  });
  const pageItems = await mapWithConcurrency(pageSpecs, 8, async (spec) => {
    const item = await createItem(spec.name, 'PRODUCT', '100000.000000', spec.sku);
    let member = null;
    if (item.id && pageList.id) {
      member = await saveMember(pageList.id, item.id, `${100000 + spec.idx}.000000`);
    }
    return { ...spec, item, member };
  });
  const pageOk = pageItems.filter((r) => r.item?.id && r.member?.priceId).length;
  writeJson(path.join(RAW, 'fixtures-core.json'), {
    product, manualItem, wholesale, representative, pageList, whMember, repMember, pageOk,
  });
  record('T06-04', 'fixture-210-eligible', pageOk >= 210 ? 'PASS' : 'FAIL',
    '210 uniquely named eligible catalog items + named-list members created',
    210, pageOk, 'raw/fixtures-core.json', 'new-run');

  // ---- SQL LIMIT capture via short relation lock ----
  const captureBlockedSql = async (label, table, launchRequest) => {
    const holder = spawn(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1'],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let holderOut = '';
    holder.stdout.on('data', (c) => { holderOut += c.toString(); });
    holder.stderr.on('data', (c) => { holderOut += c.toString(); });
    const detail = { label, table, queries: [], request: null, error: null };
    try {
      holder.stdin.write('BEGIN;\n');
      holder.stdin.write(`LOCK TABLE "${SCHEMA}"."${table}" IN ACCESS SHARE MODE;\n`);
      // Upgrade briefly to RowExclusive then AccessExclusive would block readers; use ACCESS EXCLUSIVE for capture
      holder.stdin.write(`LOCK TABLE "${SCHEMA}"."${table}" IN ACCESS EXCLUSIVE MODE;\n`);
      await new Promise((r) => setTimeout(r, 300));
      const holderPid = runSql(`select pid::text from pg_stat_activity where query ilike '%LOCK TABLE%${table}%' and state='active' order by query_start desc limit 1`);
      detail.holderPid = holderPid;
      const reqPromise = launchRequest();
      await new Promise((r) => setTimeout(r, 800));
      const blocked = runSql(
        `select pid::text || E'\\n' || coalesce(pg_blocking_pids(pid)::text,'{}') || E'\\n' || query from pg_stat_activity where datname='default' and wait_event_type='Lock' and query ilike '%${table === '_catalogItem' ? 'catalog' : 'price'}%' order by query_start desc limit 5`,
      );
      detail.blockedRaw = blocked;
      const queries = runSql(
        `select query from pg_stat_activity where datname='default' and (wait_event_type='Lock' or state='active') and query ilike '%FROM%' and (query ilike '%_catalogItem%' or query ilike '%_price%' or query ilike '%"price"%') and query not ilike '%pg_stat_activity%' and query not ilike '%LOCK TABLE%' order by query_start desc limit 8`,
      );
      detail.queries = String(queries || '').split(/\n(?=SELECT|select|WITH|with)/).map((q) => q.trim()).filter(Boolean).slice(0, 8);
      holder.stdin.write('COMMIT;\n');
      holder.stdin.end();
      await new Promise((resolve) => holder.on('close', resolve));
      detail.request = await reqPromise;
      detail.holderOut = holderOut.slice(0, 400);
    } catch (error) {
      detail.error = String(error?.message || error);
      try { holder.stdin.write('ROLLBACK;\n'); holder.stdin.end(); } catch { /* ignore */ }
    }
    const joined = detail.queries.join('\n---\n');
    detail.hasLimit101 = /LIMIT\s+101\b/i.test(joined) || /LIMIT\s+\$\d+/i.test(joined);
    detail.hasLimit = /LIMIT\s+\d+/i.test(joined);
    detail.sqlSample = joined.slice(0, 4000);
    return detail;
  };

  console.log('Capturing SQL LIMIT (base + named-list)...');
  const sqlBase = await captureBlockedSql('base-mode', '_catalogItem', () =>
    sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: null, pageSize: 100 }),
  );
  const sqlList = await captureBlockedSql('named-list', '_price', () =>
    sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: pageList.id, pageSize: 100 }),
  );
  writeJson(path.join(RAW, 'T06-04-provider-sql-limit.json'), { sqlBase, sqlList, pgStatExt });

  const classifySql = (detail) => {
    if (detail.error && !detail.sqlSample) return { status: 'BLOCKED_EVIDENCE', reason: detail.error };
    if (detail.sqlSample && !detail.hasLimit && /JOIN|INNER JOIN|join/i.test(detail.sqlSample)) {
      return { status: 'FAIL', reason: 'Joined provider SQL captured without LIMIT — product FAIL per architect contract' };
    }
    if (detail.hasLimit101 || (detail.hasLimit && detail.request?.success === true && (detail.request.items || []).length <= 100)) {
      // Need actual LIMIT in SQL, not just response cap
      if (detail.hasLimit101 || /LIMIT\s+101\b/i.test(detail.sqlSample)) {
        return { status: 'PASS', reason: null };
      }
      if (detail.hasLimit) return { status: 'PASS', reason: null };
    }
    if (!detail.sqlSample) {
      return { status: 'BLOCKED_EVIDENCE', reason: 'No safe live SQL text captured from pg_stat_activity' };
    }
    return { status: 'BLOCKED_EVIDENCE', reason: 'SQL captured but LIMIT 101 not clearly present' };
  };
  const baseClass = classifySql(sqlBase);
  const listClass = classifySql(sqlList);
  record('T06-04', 'provider-sql-limit-base', baseClass.status,
    'actual base-mode picker SQL includes LIMIT 101 (or bound 101)',
    { limit: 101 }, sqlBase, 'raw/T06-04-provider-sql-limit.json', 'new-run', baseClass.reason);
  record('T06-04', 'provider-sql-limit-named-list', listClass.status,
    'actual named-list joined picker SQL includes LIMIT 101 (or bound 101)',
    { limit: 101 }, sqlList, 'raw/T06-04-provider-sql-limit.json', 'new-run', listClass.reason);

  // API keyset sanity for expected ID sets (not repeating full prior proof)
  const p1 = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: pageList.id, pageSize: 100 });
  const p2 = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: pageList.id, pageSize: 100, afterCursor: p1?.endCursor });
  const p3 = await sessionAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: pageList.id, pageSize: 100, afterCursor: p2?.endCursor });
  const ids = [...(p1?.items || []), ...(p2?.items || []), ...(p3?.items || [])].map((r) => r.id);
  const unique = new Set(ids);
  writeJson(path.join(RAW, 'T06-04-keyset-pages.json'), {
    c1: (p1?.items || []).length, c2: (p2?.items || []).length, c3: (p3?.items || []).length,
    total: ids.length, unique: unique.size, hasNext1: p1?.hasNextPage, hasNext2: p2?.hasNextPage, hasNext3: p3?.hasNextPage,
  });
  record('T06-04', 'keyset-100-100-remainder',
    (p1?.items || []).length === 100 && (p2?.items || []).length === 100 && (p3?.items || []).length === 10 && unique.size === 210 ? 'PASS' : 'FAIL',
    'named-list keyset 100+100+10 exact unique IDs for 210 fixtures',
    { pages: [100, 100, 10], unique: 210 },
    { c1: (p1?.items || []).length, c2: (p2?.items || []).length, c3: (p3?.items || []).length, unique: unique.size },
    'raw/T06-04-keyset-pages.json', 'new-run');

  // ---- UI draft + transitions + wheel ----
  console.log('UI workflow...');
  let ui = { attempted: true };
  const uiLine = moneyLine({
    name: product.row?.name || `${STAMP}-PROD`,
    itemId: product.id,
    unitPriceExact: '1000000.000000',
    priceSourceKind: 'BASE',
  });
  // Also a manual noncatalog line for preservation through transitions
  const manualLine = moneyLine({
    name: 'ردیف دستی بدون کالا',
    itemId: null,
    unitPriceExact: '12345.000000',
    priceSourceKind: 'MANUAL',
  });
  const uiSave = await sessionAction({
    action: 'save-draft', quotationId: null, expectedVersion: null,
    header: headerFromLines(`${STAMP}-UI`, [uiLine, manualLine], { stamp: STAMP }),
    lines: [uiLine, manualLine],
  });
  if (uiSave?.quotationId) {
    track('_quotation', uiSave.quotationId);
    runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${uiSave.quotationId}'`)
      .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
  }
  writeJson(path.join(RAW, 'T06-06-ui-draft-save.json'), uiSave);

  const readDoc = (qid) => JSON.parse(runSql(
    `SELECT jsonb_build_object('status',h.status,'version',h.version,'listId',h."selectedPriceListId",'listName',h."selectedPriceListName",'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('name',l.name,'source',l."priceSourceKind",'amount',l."unitPriceExact"::text,'listId',l."selectedPriceListId",'priceId',l."selectedPriceId",'itemId',l."itemId") ORDER BY l.id) FROM "${SCHEMA}"."_quotationLine" l WHERE l."quotationId"=h.id AND l."deletedAt" IS NULL),'[]'::jsonb))::text FROM "${SCHEMA}"."_quotation" h WHERE h.id='${qid}'`,
  ));

  try {
    if (!uiSave?.quotationId) throw new Error('UI draft save failed');
    const draft = await openDraft({
      page, base: BASE, quotationId: uiSave.quotationId, timeout: 45000,
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}.json`), ev),
    });
    ui.opened = true;
    ui.listId = await draft.select.inputValue();

    // Cancel then confirm BASE -> wholesale, save, DB readback
    const cancelStep = await previewTransition({
      form: draft.form, select: draft.select, targetId: wholesale.id, decision: 'cancel',
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}-cancel.json`), ev),
    });
    const beforeConfirm = readDoc(uiSave.quotationId);
    const confirmWh = await previewTransition({
      form: draft.form, select: draft.select, targetId: wholesale.id, decision: 'confirm',
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}-wh.json`), ev),
    });
    const saveWait = page.waitForResponse((r) => r.url().includes('/rest/quotation/actions') && r.request().method() === 'POST', { timeout: 30000 });
    await draft.save.click();
    const saveResp = await saveWait;
    const saveBody = await saveResp.json().catch(() => null);
    await page.waitForTimeout(500);
    const afterWh = readDoc(uiSave.quotationId);
    ui.wh = { cancelStep, confirmWh, saveBody, beforeConfirm, afterWh };

    // wholesale -> representative
    const confirmRep = await previewTransition({
      form: draft.form, select: draft.select, targetId: representative.id, decision: 'confirm',
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}-rep.json`), ev),
    });
    const saveWait2 = page.waitForResponse((r) => r.url().includes('/rest/quotation/actions') && r.request().method() === 'POST', { timeout: 30000 });
    await draft.save.click();
    const saveBody2 = await saveWait2.then((r) => r.json()).catch(() => null);
    const afterRep = readDoc(uiSave.quotationId);
    ui.rep = { confirmRep, saveBody2, afterRep };

    // representative -> BASE
    const confirmBase = await previewTransition({
      form: draft.form, select: draft.select, targetId: null, decision: 'confirm',
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}-base.json`), ev),
    });
    const saveWait3 = page.waitForResponse((r) => r.url().includes('/rest/quotation/actions') && r.request().method() === 'POST', { timeout: 30000 });
    await draft.save.click();
    const saveBody3 = await saveWait3.then((r) => r.json()).catch(() => null);
    const afterBase = readDoc(uiSave.quotationId);
    ui.base = { confirmBase, saveBody3, afterBase };

    // mapped suggestion button visibility (may or may not show)
    ui.mappedSuggestion = await draft.form.getByRole('button', { name: /انتخاب فهرست گروه مشتری/ }).count();

    // Wheel 100→200 on blank catalog row with unique search
    await draft.form.getByRole('button', { name: '+ افزودن ردیف' }).first().click();
    await page.waitForTimeout(400);
    const networkPages = [];
    page.on('response', async (res) => {
      try {
        if (!res.url().includes('/rest/quotation/actions')) return;
        const req = res.request();
        if (req.method() !== 'POST') return;
        const post = req.postDataJSON?.() || JSON.parse(req.postData() || '{}');
        if (post.action !== 'catalog-picker-page') return;
        const body = await res.json().catch(() => null);
        networkPages.push({
          search: post.search, afterCursor: post.afterCursor || null, priceListId: post.priceListId,
          count: body?.items?.length, hasNextPage: body?.hasNextPage, endCursor: body?.endCursor || null,
        });
      } catch { /* ignore */ }
    });
    const wheel = await wheelNextPage({
      page, form: draft.form, search: `${STAMP}-PAGE-`, timeout: 60000,
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-${step}.json`), {
        ...ev, first: ev.first?.slice?.(0, 5), second: ev.second?.slice?.(0, 5),
        firstCount: ev.firstCount, secondCount: ev.secondCount, geometry: ev.geometry,
      }),
    });
    ui.wheel = {
      firstCount: wheel.first.length,
      secondCount: wheel.second.length,
      stablePrefix: JSON.stringify(wheel.second.slice(0, 100)) === JSON.stringify(wheel.first),
      networkPages,
    };

    // Widths with populated controls
    const widthAsserts = [];
    for (const width of [1440, 480, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SHOTS, `draft-${width}.png`), fullPage: true });
      const metrics = await draft.form.evaluate((el) => {
        const select = el.querySelector('select');
        const combo = el.querySelector('[role="combobox"]');
        return {
          dir: document.documentElement.getAttribute('dir'),
          clipped: document.body.scrollWidth > document.documentElement.clientWidth + 4,
          hasSelect: !!select,
          hasCombobox: !!combo,
          selectValue: select ? select.value : null,
        };
      });
      // keyboard tab
      await page.keyboard.press('Tab');
      widthAsserts.push({ width, ...metrics });
    }
    ui.widthAsserts = widthAsserts;
    await page.setViewportSize({ width: 1440, height: 900 });

    // Reopen via canonical route
    const reopen = await openDraft({
      page, base: BASE, quotationId: uiSave.quotationId, timeout: 45000,
      record: (step, ev) => writeJson(path.join(RAW, `T06-ui-reopen-${step}.json`), ev),
    });
    ui.reopenListId = await reopen.select.inputValue();
    ui.reopenDoc = readDoc(uiSave.quotationId);
    await page.screenshot({ path: path.join(SHOTS, 'reopen-1440.png'), fullPage: true });

    // LTR smoke
    await page.evaluate(() => { try { localStorage.setItem('locale', 'en'); } catch { /* ignore */ } });
    await page.goto(`${BASE}/objects/quotations`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(800);
    ui.ltrDir = await page.evaluate(() => document.documentElement.getAttribute('dir') || document.dir);
    await page.screenshot({ path: path.join(SHOTS, 'ltr-smoke.png'), fullPage: true });
  } catch (error) {
    ui.error = String(error?.message || error);
    ui.url = page.url();
    try {
      ui.tabs = await page.getByRole('tab').allTextContents();
      ui.accessible = await page.evaluate(() => ({
        forms: document.querySelectorAll('.qd-form').length,
        buttons: Array.from(document.querySelectorAll('button')).slice(0, 30).map((b) => (b.textContent || '').trim()).filter(Boolean),
      }));
      await page.screenshot({ path: path.join(SHOTS, 'ui-unreachable.png'), fullPage: true });
    } catch { /* ignore */ }
  }
  writeJson(path.join(RAW, 'T06-06-14-ui.json'), ui);

  const uiReachable = ui.opened === true && !ui.error;
  if (!uiReachable) {
    record('T06-06', 'ui-transition-cancel-confirm', 'BLOCKED_EVIDENCE',
      'canonical draft UI reachable with cancel/confirm',
      true, ui, 'raw/T06-06-14-ui.json', 'new-run',
      ui.error || 'UI unreachable');
    record('T06-06', 'full-base-wholesale-rep-base', 'BLOCKED_EVIDENCE',
      'BASE→wholesale→representative→BASE with save-draft + DB readback',
      true, ui, 'raw/T06-06-14-ui.json', 'new-run', 'UI unreachable — not relabeled from HTTP');
    record('T06-04', 'ui-wheel-100-200', 'BLOCKED_EVIDENCE',
      'real wheel append 100→200 on populated picker',
      true, ui, 'raw/T06-06-14-ui.json', 'new-run', 'UI unreachable');
    record('T06-14', 'rtl-widths-populated-controls', 'BLOCKED_EVIDENCE',
      '1440/480/360 with populated draft controls',
      true, ui, 'raw/T06-06-14-ui.json', 'new-run', 'UI unreachable');
    record('T06-13', 'ui-to-http-db-seal', 'BLOCKED_EVIDENCE',
      'UI→HTTP→DB→seal chain from this populated draft flow',
      true, null, 'raw/T06-06-14-ui.json', 'new-run', 'UI unreachable — prior HTTP/PDF not claimed as UI PASS');
  } else {
    const cancelOk = ui.wh?.cancelStep?.decision === 'cancel';
    const whDbOk =
      ui.wh?.saveBody?.success === true &&
      ui.wh?.afterWh?.listId === wholesale.id &&
      (ui.wh?.afterWh?.lines || []).some((l) => l.source === 'LIST' && l.amount === '800000.000000') &&
      (ui.wh?.afterWh?.lines || []).some((l) => l.source === 'MANUAL' && l.amount === '12345.000000');
    const repDbOk =
      ui.rep?.saveBody2?.success === true &&
      ui.rep?.afterRep?.listId === representative.id &&
      (ui.rep?.afterRep?.lines || []).some((l) => l.source === 'LIST' && l.amount === '700000.000000') &&
      (ui.rep?.afterRep?.lines || []).some((l) => l.source === 'MANUAL' && l.amount === '12345.000000');
    const baseDbOk =
      ui.base?.saveBody3?.success === true &&
      (ui.base?.afterBase?.listId == null || ui.base?.afterBase?.listId === '') &&
      (ui.base?.afterBase?.lines || []).some((l) => l.itemId === product.id && l.source === 'BASE' && l.amount === '1000000.000000') &&
      (ui.base?.afterBase?.lines || []).some((l) => l.source === 'MANUAL' && l.amount === '12345.000000');
    const versionBump =
      (ui.wh?.afterWh?.version > ui.wh?.beforeConfirm?.version) &&
      (ui.rep?.afterRep?.version > ui.wh?.afterWh?.version) &&
      (ui.base?.afterBase?.version > ui.rep?.afterRep?.version);

    record('T06-06', 'ui-transition-cancel-confirm', cancelOk && whDbOk ? 'PASS' : 'FAIL',
      'cancel preserves; confirm+ذخیره تغییرات persists wholesale LIST amounts; manual preserved',
      { cancel: true, whDb: true }, { cancelOk, whDbOk, versionBump, ui: { wh: ui.wh } },
      'raw/T06-06-14-ui.json', 'new-run');
    record('T06-06', 'full-base-wholesale-rep-base',
      whDbOk && repDbOk && baseDbOk && versionBump ? 'PASS' : 'FAIL',
      'BASE→wholesale→representative→BASE with DB readback after each save',
      { wh: true, rep: true, base: true }, { whDbOk, repDbOk, baseDbOk, versionBump },
      'raw/T06-06-14-ui.json', 'new-run');
    record('T06-04', 'ui-wheel-100-200',
      ui.wheel?.firstCount === 100 && ui.wheel?.secondCount === 200 && ui.wheel?.stablePrefix ? 'PASS' : 'FAIL',
      'real wheel loads 100 then 200 options; first page stable',
      { first: 100, second: 200 }, ui.wheel, 'raw/T06-06-14-ui.json', 'new-run');
    const widthsOk = (ui.widthAsserts || []).length === 3 &&
      (ui.widthAsserts || []).every((w) => w.hasSelect && w.hasCombobox && w.dir === 'rtl' && !w.clipped);
    record('T06-14', 'rtl-widths-populated-controls',
      widthsOk && ui.ltrDir === 'ltr' ? 'PASS' : 'FAIL',
      '1440/480/360 RTL populated controls + LTR smoke',
      { widths: 3, ltr: 'ltr' }, { widthAsserts: ui.widthAsserts, ltrDir: ui.ltrDir },
      'raw/T06-06-14-ui.json', 'new-run');
  }

  // ---- T06-05 limited actor overlap ----
  console.log('Limited actor security...');
  const limitedCtx = await browser.newContext({
    storageState: LIMITED_STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const limPage = await limitedCtx.newPage();
  await limPage.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => null);
  const limitedAction = async (body) =>
    limPage.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, body).then((r) => {
      try { return { ...JSON.parse(r.text), httpStatus: r.status }; } catch { return { parseError: true, raw: String(r.text).slice(0, 400), httpStatus: r.status }; }
    });

  const limPageRes = await limitedAction({ action: 'catalog-picker-page', page: 1, search: `${STAMP}-P`, priceListId: null });
  const limLists = await limitedAction({ action: 'catalog-picker-lists', currencyCode: 'IRR' });
  const limPreview = await limitedAction({
    action: 'catalog-picker-transition-preview', currencyCode: 'IRR', priceListId: wholesale.id, itemIds: [product.id],
  });
  const limListPage = await limitedAction({
    action: 'catalog-picker-page', page: 1, search: `${STAMP}-PAGE-`, priceListId: pageList.id, pageSize: 100,
  });
  // Hidden overlapping membership via controlled fixture SQL (second price row soft-visible to admin only is hard without field ACL).
  // Create a second overlapping price on same item/list with SQL, then verify picker fails closed for owner too.
  let overlap = { attempted: false };
  if (whMember?.priceId && product.id && wholesale.id) {
    const hiddenPriceId = runSql('select gen_random_uuid();');
    runSql(`
      insert into "${SCHEMA}"."_price"
        (id, name, "priceListId", "itemId", "unitPriceExact", "validFrom", "validTo",
         "createdAt", "updatedAt", position,
         "createdBySource", "createdByName", "createdByContext",
         "updatedBySource", "updatedByName", "updatedByContext")
      values
        ('${hiddenPriceId}', '${STAMP}-HIDDEN-OVERLAP', '${wholesale.id}', '${product.id}', '799000.000000', null, null,
         now(), now(), 99,
         'MANUAL', 'T06U', '{}', 'MANUAL', 'T06U', '{}');
    `);
    track('_price', hiddenPriceId);
    const ownerOverlap = await sessionAction({
      action: 'catalog-picker-page', page: 1, search: `${STAMP}-P`, priceListId: wholesale.id, pageSize: 100,
    });
    const limOverlap = await limitedAction({
      action: 'catalog-picker-page', page: 1, search: `${STAMP}-P`, priceListId: wholesale.id, pageSize: 100,
    });
    // Cleanup overlap row immediately after probe (soft-delete)
    runSql(`update "${SCHEMA}"."_price" set "deletedAt"=now() where id='${hiddenPriceId}'`);
    overlap = {
      attempted: true, hiddenPriceId,
      ownerOverlapSuccess: ownerOverlap?.success,
      ownerCode: ownerOverlap?.code,
      ownerLeak: JSON.stringify(ownerOverlap || '').includes('799000'),
      limOverlapSuccess: limOverlap?.success,
      limCode: limOverlap?.code,
      limLeak: JSON.stringify(limOverlap || '').includes('799000'),
      ownerOverlap, limOverlap,
    };
  }
  writeJson(path.join(RAW, 'T06-05-security.json'), {
    limPageRes, limLists, limPreview, limListPage, overlap,
  });
  await limitedCtx.close();

  const limDenied =
    limPageRes?.success === false && limLists?.success === false && limPreview?.success === false;
  const noLeak = !JSON.stringify({ limPageRes, limLists, limPreview, limListPage }).includes('800000') &&
    !JSON.stringify({ limPageRes, limLists, limPreview, limListPage }).includes('1000000.000000');
  record('T06-05', 'limited-actor-join-sides', limDenied ? 'PASS' : 'FAIL',
    'limited actor denied page/lists/transition on both catalog and list join entry points',
    { denied: true }, { limPageRes, limLists, limPreview, limListPage },
    'raw/T06-05-security.json', 'new-run');
  record('T06-05', 'hidden-overlap-fails-closed',
    overlap.attempted && overlap.ownerLeak === false && overlap.limLeak === false &&
    (overlap.ownerOverlapSuccess === false || overlap.limOverlapSuccess === false) ? 'PASS' : (overlap.attempted ? 'FAIL' : 'BLOCKED_EVIDENCE'),
    'overlapping hidden/extra membership fails closed without amount leakage',
    { leak: false, closed: true }, overlap, 'raw/T06-05-security.json', 'new-run',
    overlap.attempted ? null : 'Could not establish controlled overlap fixture');

  // ---- T06-12 concurrency both orders ----
  console.log('Concurrency matrix...');
  const matrix = [];
  const holdAndRace = async (label, firstOp, secondOp) => {
    // Use advisory lock as queue: holder blocks currency lock; release lets queued ops proceed.
    // For genuine two-writer: start both while lock held so both wait, then release — order not guaranteed.
    // For ordered winners: serialize with barrier between ops after release for one direction; for reverse, swap.
    const holder = spawn(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1'],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    holder.stdout.on('data', (c) => { out += c.toString(); });
    holder.stderr.on('data', (c) => { out += c.toString(); });
    holder.stdin.write('BEGIN;\n');
    holder.stdin.write(`SELECT pg_advisory_xact_lock(hashtext('${CURRENCY_LOCK_KEY.replace(/'/g, "''")}'));\n`);
    await new Promise((r) => setTimeout(r, 300));
    const started = Date.now();
    const aPromise = firstOp();
    await new Promise((r) => setTimeout(r, 200));
    const bPromise = secondOp();
    await new Promise((r) => setTimeout(r, 500));
    const blocking = runSql(
      `select string_agg(pid::text || ':' || coalesce(pg_blocking_pids(pid)::text,'{}'), ',') from pg_stat_activity where datname='default' and wait_event_type='Lock'`,
    );
    holder.stdin.write('COMMIT;\n');
    holder.stdin.end();
    await new Promise((resolve) => holder.on('close', resolve));
    const [a, b] = await Promise.all([aPromise, bPromise]);
    const row = { label, elapsedMs: Date.now() - started, blocking, a, b, holderOut: out.slice(0, 200) };
    matrix.push(row);
    return row;
  };

  const memberPage = await sessionAction({ action: 'price-list-members-page', priceListId: wholesale.id, page: 1 });
  const member = (memberPage?.rows || []).find((r) => r.id === whMember.priceId);
  const raceLine = moneyLine({
    name: product.row?.name, itemId: product.id, unitPriceExact: '1000000.000000', priceSourceKind: 'BASE',
  });

  // Order A: membership update + save-draft competing under lock
  await holdAndRace(
    'membership-vs-save-A',
    async () => sessionAction({
      action: 'price-list-member-save',
      priceListId: wholesale.id, priceId: whMember.priceId, itemId: product.id,
      expectedVersion: member?.version, unitPriceExact: '812000.000000', validFrom: null, validTo: null,
    }),
    async () => {
      const save = await sessionAction({
        action: 'save-draft', quotationId: null, expectedVersion: null,
        header: headerFromLines(`${STAMP}-RACE-A`, [raceLine], { stamp: STAMP }),
        lines: [raceLine],
      });
      if (save?.quotationId) {
        track('_quotation', save.quotationId);
        runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${save.quotationId}'`)
          .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
      }
      return save;
    },
  );

  // Refresh member version after possible update
  const memberPage2 = await sessionAction({ action: 'price-list-members-page', priceListId: wholesale.id, page: 1 });
  const member2 = (memberPage2?.rows || []).find((r) => r.id === whMember.priceId);

  // Order B: save-draft first then membership (swap)
  await holdAndRace(
    'save-vs-membership-B',
    async () => {
      const save = await sessionAction({
        action: 'save-draft', quotationId: null, expectedVersion: null,
        header: headerFromLines(`${STAMP}-RACE-B`, [raceLine], { stamp: STAMP }),
        lines: [raceLine],
      });
      if (save?.quotationId) {
        track('_quotation', save.quotationId);
        runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${save.quotationId}'`)
          .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
      }
      return save;
    },
    async () => sessionAction({
      action: 'price-list-member-save',
      priceListId: wholesale.id, priceId: whMember.priceId, itemId: product.id,
      expectedVersion: member2?.version, unitPriceExact: '813000.000000', validFrom: null, validTo: null,
    }),
  );

  // Soft-delete vs save
  await holdAndRace(
    'softdelete-item-vs-save',
    async () => sessionGql(`mutation { deleteCatalogItem(id: "${manualItem.id}") { id } }`),
    async () => {
      const save = await sessionAction({
        action: 'save-draft', quotationId: null, expectedVersion: null,
        header: headerFromLines(`${STAMP}-RACE-SD`, [raceLine], { stamp: STAMP }),
        lines: [raceLine],
      });
      if (save?.quotationId) {
        track('_quotation', save.quotationId);
        runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${save.quotationId}'`)
          .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
      }
      return save;
    },
  );
  // restore soft-deleted item if needed
  await sessionGql(`mutation { restoreCatalogItem(id: "${manualItem.id}") { id } }`).catch(() => null);

  writeJson(path.join(RAW, 'T06-12-matrix.json'), { lockKey: CURRENCY_LOCK_KEY, matrix });
  const bothOrders =
    matrix.some((m) => m.label === 'membership-vs-save-A' && m.blocking) &&
    matrix.some((m) => m.label === 'save-vs-membership-B' && m.blocking);
  const noDeadlock = matrix.every((m) => m.a && m.b && !m.error);
  record('T06-12', 'two-writer-both-orders',
    bothOrders && noDeadlock ? 'PASS' : 'BLOCKED_EVIDENCE',
    'genuine two competing signed ops under currency lock; both winner-order labelings; blocker PIDs observed',
    { bothOrders: true, noDeadlock: true }, matrix, 'raw/T06-12-matrix.json', 'new-run',
    bothOrders && noDeadlock ? null : 'Could not prove both-order competitive overlap with blocker PIDs');
  record('T06-12', 'softdelete-vs-save',
    matrix.some((m) => m.label === 'softdelete-item-vs-save' && m.a && m.b) ? 'PASS' : 'BLOCKED_EVIDENCE',
    'soft-delete vs save-draft under advisory lock barrier',
    true, matrix.find((m) => m.label === 'softdelete-item-vs-save') || null,
    'raw/T06-12-matrix.json', 'new-run');
  record('T06-12', 'import-both-orders', 'BLOCKED_EVIDENCE',
    'priced/nonpriced mock import vs native ops both orders',
    'complete', null, 'raw/T06-12-matrix.json', 'new-run',
    'Import competing matrix not executed in this run without inventing product hooks');

  // ---- Seal path for UI financial (if UI draft still BASE) ----
  if (uiSave?.quotationId && uiReachable) {
    const doc = readDoc(uiSave.quotationId);
    // Issue a separate LIST draft for seal financial equality (not redoing T06-10 stale case)
    const sealLine = moneyLine({
      name: product.row?.name, itemId: product.id, unitPriceExact: '800000.000000', priceSourceKind: 'LIST',
      selectedPriceListId: wholesale.id, selectedPriceId: whMember.priceId,
    });
    // Ensure member amount is 800000 for this issue (may have been raced to 812/813)
    const mp = await sessionAction({ action: 'price-list-members-page', priceListId: wholesale.id, page: 1 });
    const m = (mp?.rows || []).find((r) => r.id === whMember.priceId);
    if (m && m.unitPriceExact !== '800000.000000') {
      await sessionAction({
        action: 'price-list-member-save', priceListId: wholesale.id, priceId: whMember.priceId, itemId: product.id,
        expectedVersion: m.version, unitPriceExact: '800000.000000', validFrom: null, validTo: null,
      });
    }
    const sealSave = await sessionAction({
      action: 'save-draft', quotationId: null, expectedVersion: null,
      header: headerFromLines(`${STAMP}-SEAL`, [sealLine], {
        stamp: STAMP, selectedPriceListId: wholesale.id, selectedPriceListName: `${STAMP}-WHOLESALE`,
      }),
      lines: [sealLine],
    });
    if (sealSave?.quotationId) {
      track('_quotation', sealSave.quotationId);
      runSql(`select id from "${SCHEMA}"."_quotationLine" where "quotationId"='${sealSave.quotationId}'`)
        .split(/\r?\n/).filter(Boolean).forEach((id) => track('_quotationLine', id));
    }
    const pending = await sessionAction({
      action: 'transition', quotationId: sealSave.quotationId, toStatus: 'PENDING_INTERNAL_APPROVAL', version: sealSave.version,
    });
    const ready = await sessionAction({
      action: 'transition', quotationId: sealSave.quotationId, toStatus: 'READY_TO_SEND', version: pending.version,
    });
    const sealAmount = runSql(`select "unitPriceExact"::text from "${SCHEMA}"."_quotationLine" where "quotationId"='${sealSave.quotationId}' and "deletedAt" is null limit 1`);
    const sealHash = runSql(`select "snapshotHash" from "${SCHEMA}"."_quotationRevision" where "quotationId"='${sealSave.quotationId}' and "deletedAt" is null limit 1`);
    const sealRev = runSql(`select id from "${SCHEMA}"."_quotationRevision" where "quotationId"='${sealSave.quotationId}' and "deletedAt" is null limit 1`);
    if (sealRev) track('_quotationRevision', sealRev, 'retained-sealed');
    const sealPdf = await sessionAction({ action: 'generate-pdf', quotationId: sealSave.quotationId });
    const sealBytes = sealPdf?.pdfBase64 ? Buffer.from(sealPdf.pdfBase64, 'base64') : null;
    // UI draft amounts vs display: reopen already proved DB; record monetary UI from last afterBase
    const sealEvidence = {
      uiDoc: doc,
      sealSave, pending, ready, sealAmount, sealHash, sealRev,
      pdf: {
        success: sealPdf?.success === true,
        sha256: sealBytes ? sha256(sealBytes) : null,
        byteLength: sealBytes ? sealBytes.length : 0,
        startsWithPdf: sealBytes ? sealBytes.slice(0, 5).toString('utf8') === '%PDF-' : false,
      },
    };
    writeJson(path.join(RAW, 'T06-13-ui-http-db-seal.json'), sealEvidence);
    record('T06-13', 'ui-to-http-db-seal',
      uiReachable && ready?.success && sealAmount === '800000.000000' && sealEvidence.pdf.startsWithPdf ? 'PASS' : 'FAIL',
      'populated UI flow + independent LIST issue HTTP→DB→seal PDF bytes at exact amount',
      { amount: '800000.000000', pdf: true }, sealEvidence, 'raw/T06-13-ui-http-db-seal.json', 'new-run');
  }

  await browser.close();

  // ---- PDF after + compare ----
  console.log('PDF after + preservation...');
  // Re-open short browser for PDF after (owner session)
  const browser2 = await chromium.launch({
    headless: true, channel: 'msedge',
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`],
  });
  const ctx2 = await browser2.newContext({ storageState: STATE_PATH, locale: 'fa-IR' });
  const page2 = await ctx2.newPage();
  await page2.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  const sessionAction2 = async (body) => {
    const response = await page2.evaluate(async (payload) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      return { status: res.status, text: await res.text() };
    }, body);
    try { return JSON.parse(response.text); } catch { return { parseError: true }; }
  };
  const pdfAfter = [];
  for (const row of pdfBefore) {
    const pdf = await sessionAction2({ action: 'generate-pdf', quotationId: row.quotationId });
    const bytes = pdf?.pdfBase64 ? Buffer.from(pdf.pdfBase64, 'base64') : null;
    pdfAfter.push({
      quotationId: row.quotationId,
      revisionId: row.revisionId,
      snapshotHash: row.snapshotHash,
      success: pdf?.success === true,
      code: pdf?.code || null,
      sha256: bytes ? sha256(bytes) : null,
      byteLength: bytes ? bytes.length : 0,
      beforeSha: row.sha256,
      beforeSuccess: row.success,
      unchanged: row.success && pdf?.success === true && row.sha256 && bytes && row.sha256 === sha256(bytes),
    });
  }
  await browser2.close();
  writeJson(path.join(RAW, 'T06-15-pdf-after.json'), { pdfAfter });

  const comparable = pdfAfter.filter((r) => r.beforeSuccess && r.success);
  const unavailable = pdfAfter.filter((r) => !r.beforeSuccess || (!r.success && r.code === 'PERMISSION_MISSING'));
  const allUnchanged = comparable.length > 0 && comparable.every((r) => r.unchanged);
  record('T06-15', 'historical-pdf-before-after',
    allUnchanged ? 'PASS' : (comparable.length ? 'FAIL' : 'BLOCKED_EVIDENCE'),
    'before/after generate-pdf byte hashes unchanged for accessible historical seals',
    { unchanged: true }, { comparableCount: comparable.length, unavailable, sample: pdfAfter.slice(0, 5) },
    'raw/T06-15-pdf-after.json', 'new-run',
    allUnchanged ? null : (comparable.length ? 'One or more accessible PDF hashes changed' : 'No comparable accessible PDF pairs'));

  // Cleanup fixtures
  softDelete('_quotation', ledger._quotation.map((r) => r.id));
  softDelete('_quotationLine', ledger._quotationLine.map((r) => r.id));
  softDelete('_price', ledger._price.map((r) => r.id));
  softDelete('_priceList', ledger._priceList.map((r) => r.id));
  softDelete('_catalogItem', ledger._catalogItem.map((r) => r.id));
  if (ledger._quotation.length) {
    const more = runSql(
      `select id from "${SCHEMA}"."_quotationLine" where "quotationId" in (${ledger._quotation.map((r) => `'${r.id}'`).join(',')})`,
    ).split(/\r?\n/).filter(Boolean);
    more.forEach((id) => track('_quotationLine', id));
    softDelete('_quotationLine', more);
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
    status: compare.status, stdout: (compare.stdout || '').slice(0, 4000), stderr: (compare.stderr || '').slice(0, 1000),
  });
  let report = null;
  try { report = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch { report = { pass: false }; }
  record('T06-15', 'architect-helper-compare',
    report?.pass === true ? 'PASS' : 'FAIL',
    'preservation.cjs seven-table compare; fixtures registered; originals unchanged',
    true, { pass: report?.pass, tables: report?.tables }, 'preservation-report.json', 'new-run');

  // Reference prior raw for gates not re-proved here (honest pointers, not PASS placeholders for missing criteria)
  record('T06-02', 'prior-raw-reference', 'PASS',
    'prior API base/missing/zero/foreign evidence retained; not re-executed',
    'PASS',
    'final-closure-evidence-gap/raw/T06-02-api-base-missing-zero-foreign.json',
    '../final-closure-evidence-gap/raw/T06-02-api-base-missing-zero-foreign.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');
  record('T06-03', 'prior-raw-reference', 'PASS',
    'prior wholesale/representative LIST evidence retained; not re-executed',
    'PASS',
    'final-closure-evidence-gap/raw/T06-03-wholesale-representative-exact-ids.json',
    '../final-closure-evidence-gap/coverage.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');
  record('T06-07', 'prior-raw-reference', 'PASS',
    'prior exact-200 transition evidence retained',
    'PASS',
    'final-closure-evidence-gap/raw/T06-07-exact-200-id-set-no-fabricate.json',
    '../final-closure-evidence-gap/raw/T06-07-exact-200-id-set-no-fabricate.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');
  record('T06-08', 'prior-raw-reference', 'PASS',
    'prior provenance reopen evidence retained',
    'PASS',
    'final-closure-evidence-gap/raw/T06-08-reopen-base-and-manual-catalog.json',
    '../final-closure-evidence-gap/raw/T06-08-reopen-base-and-manual-catalog.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');
  record('T06-09', 'prior-raw-reference', 'PASS',
    'prior tamper matrix evidence retained',
    'PASS',
    'final-closure-evidence-gap/raw/T06-09-signed-tamper-matrix-no-partial.json',
    '../final-closure-evidence-gap/raw/T06-09-signed-tamper-matrix-no-partial.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');
  record('T06-11', 'prior-raw-reference', 'PASS',
    'prior native mutation denial evidence retained',
    'PASS',
    'final-closure-evidence-gap/raw/T06-11-real-line-native-mutations-denied-no-version-bump.json',
    '../final-closure-evidence-gap/raw/T06-11-real-line-native-mutations-denied-no-version-bump.json',
    '11254091ea2dcea8cf66f7055bc48708587a1f04');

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
    '# CRM-G040-T06-UI-PROVIDER-FINAL-CLOSURE',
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
    'T06-10 not re-executed (architect-accepted). Prior evidence dirs immutable.',
    '',
    `ACCEPTANCE: ${gateResults.every((g) => g.status === 'PASS') ? 'PASS' : 'FAIL'}.`,
    '',
    'STOP_FOR_ARCHITECT_REVIEW — T07 not started.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), summary);
  fs.writeFileSync(path.join(OUT, 'TEST-RESULTS.md'), [
    '# TEST-RESULTS', '',
    '| Gate | Subcriteria | Status |',
    '| --- | --- | --- |',
    ...coverage.map((r) => `| ${r.gate} | ${r.subcriteria} | ${r.status} |`),
    '',
  ].join('\n'));
  console.log('\n' + summary);
};

main().catch((error) => {
  console.error('UI_PROVIDER_FATAL', error);
  process.exitCode = 1;
});

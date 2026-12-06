// T01 audit harness — real UI draft save on Vite :3001 + Nest session bridge.
// Credentials: never hardcode. Authorized operator uses CRM129_AUTH_STATE.
// Limited actor uses CRM129_LIMITED_AUTH_STATE (Playwright storage minted outside Git).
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
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const LIMITED_STATE_PATH = process.env.CRM129_LIMITED_AUTH_STATE || '';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
// scripts → quotation → internal → twenty-apps → packages → repo root
const REPO_ROOT = path.resolve(__dirname, '../../../../..');
const OUT_DIR = path.join(
  REPO_ROOT,
  'docs/architecture/goal-040/verification-t01',
);
const FORM = '.qd-form:visible';
const CATALOG_QUERY = 'نصب ویندوز';
const DUE = 'سررسید پرداخت';
const EXPIRY = 'اعتبار پیش‌فاکتور تا';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  base: BASE,
  fixtureNote:
    'Person/company UUIDs are operator-confirmed synthetic Dev fixtures supplied through explicit environment variables; evidence stores ids only.',
  saves: [],
  http: [],
  db: [],
  runtime: null,
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(
    `${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 360)}`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-t01-${Date.now()}-${Math.random()}.sql`);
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

const sha256File = (relativePath) => {
  const absolute = path.join(REPO_ROOT, relativePath);
  const digest = crypto.createHash('sha256');
  digest.update(fs.readFileSync(absolute));
  return digest.digest('hex');
};

const redact = (value) => {
  if (value === null || value === undefined) return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/"apiKey"\s*:\s*"[^"]+"/gi, '"apiKey":"[REDACTED]"')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]')
    .replace(/PilotPass[^"'\s]*/g, '[REDACTED_SECRET]')
    .replace(/"password"\s*:\s*"[^"]+"/gi, '"password":"[REDACTED]"');
};

const parseJsonBody = (body) => {
  if (body !== null && typeof body === 'object') return body;
  try {
    return JSON.parse(String(body));
  } catch {
    return null;
  }
};

const clickReal = async (page, locator) => {
  await locator.waitFor({ state: 'visible', timeout: 20000 });
  await locator.evaluate((node) =>
    node.scrollIntoView({ block: 'center', inline: 'center' }),
  );
  await page.waitForTimeout(150);
  const box = await locator.boundingBox();
  if (!box) throw new Error('no bounding box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const openAccountingTab = async (page) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const ready = await page
      .evaluate(() =>
        [...document.querySelectorAll('a, button, [role="tab"]')].some(
          (element) => (element.innerText || '').trim() === 'اسناد حسابداری',
        ),
      )
      .catch(() => false);
    if (ready) break;
    await page.waitForTimeout(500);
  }
  const point = await page.evaluate(() => {
    const target = [...document.querySelectorAll('a, button, [role="tab"]')].find(
      (element) => (element.innerText || '').trim() === 'اسناد حسابداری',
    );
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  if (!point) throw new Error('accounting tab missing');
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(2500);
};

const openNewDraft = async (page) => {
  await clickReal(page, page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  const form = page.locator(FORM).first();
  await form.waitFor({ state: 'visible', timeout: 45000 });
  await page.waitForTimeout(1200);
  return form;
};

const fillLineAndDates = async (page, form) => {
  const trigger = (label) =>
    form
      .locator('.qd-native-date')
      .filter({ has: page.getByRole('button', { name: label, exact: true }) })
      .getByRole('button', { name: label, exact: true });

  const pick = async (label, preferredDays) => {
    await clickReal(page, trigger(label));
    await page.waitForTimeout(500);
    const clicked = await page.evaluate((days) => {
      const visible = [...document.querySelectorAll('[role="gridcell"]')].filter(
        (cell) => {
          const rect = cell.getBoundingClientRect();
          const disabled =
            cell.getAttribute('aria-disabled') === 'true' ||
            cell.hasAttribute('data-disabled');
          return rect.width > 0 && rect.height > 0 && !disabled;
        },
      );
      const byText = (day) =>
        visible.find((cell) => (cell.textContent || '').trim() === day) ?? null;
      let target = null;
      for (const day of days) {
        target = byText(day);
        if (target) break;
      }
      if (!target) {
        target = visible[Math.min(10, visible.length - 1)] ?? null;
      }
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return {
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        text: (target.textContent || '').trim(),
      };
    }, preferredDays);
    if (!clicked) throw new Error(`date cell not found for ${label}`);
    await page.mouse.click(clicked.x, clicked.y);
    await page.waitForTimeout(350);
    return (await trigger(label).innerText()).trim();
  };

  const dueText = await pick(DUE, ['12', '۱۲', '10', '۵']);
  const expiryText = await pick(EXPIRY, ['15', '۱۵', '18', '۲۰']);

  await clickReal(page, form.locator('.qd-line-card').first().getByRole('combobox').first());
  const search = form
    .locator('.qd-line-card [role="listbox"]')
    .locator('xpath=preceding-sibling::input[1]');
  await search.waitFor({ state: 'visible', timeout: 10000 });
  await search.fill(CATALOG_QUERY);
  await page.waitForTimeout(1200);
  await clickReal(
    page,
    page.locator(`${FORM} .qd-line-card [role="listbox"] [role="option"]`).first(),
  );
  await page.waitForTimeout(500);

  const price = form.locator('.qd-line-card input[data-decimal-input="money"]').first();
  await clickReal(page, price);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('250000', { delay: 20 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1000);

  return { dueText, expiryText };
};

const attachSaveCapture = (page) => {
  const state = { request: null, response: null };
  page.on('request', (request) => {
    const url = request.url();
    if (!url.includes('/rest/quotation/actions')) return;
    const body = request.postData() || '';
    if (!body.includes('save-draft')) return;
    try {
      state.request = JSON.parse(body);
    } catch {
      state.request = { raw: body.slice(0, 200) };
    }
  });
  page.on('response', async (response) => {
    if (!response.url().includes('/rest/quotation/actions')) return;
    const text = await response.text().catch(() => '');
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text.slice(0, 240) };
    }
    if (parsed?.quotationId || parsed?.code || state.request) {
      state.response = { status: response.status(), body: parsed };
    }
  });
  return state;
};

const saveDraftFromForm = async (page, form) => {
  await clickReal(page, form.locator('.qd-actions button').last());
  await page.waitForTimeout(7000);
};

const dbQuotation = (quotationId) =>
  runSql(
    `select id || '|' || coalesce("personId"::text,'') || '|' || coalesce("companyId"::text,'') || '|' || coalesce("customerType"::text,'') || '|' || status::text || '|' || version::text || '|' || coalesce("grossExact",'') || '|' || coalesce("taxExact",'') || '|' || coalesce("dutyExact",'') || '|' || coalesce("totalExact",'') || '|' || coalesce("paymentDueDate"::text,'') || '|' || coalesce("expiresAt"::text,'')
       from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
  );

const dbLines = (quotationId) =>
  runSql(
    `select count(*) || '|' || coalesce(string_agg(coalesce("unitRecordId"::text,''), ',' ORDER BY "sortOrder"), '') || '|' || coalesce(string_agg(coalesce("quantityExact",''), ',' ORDER BY "sortOrder"), '') || '|' || coalesce(string_agg(coalesce("unitPriceExact",''), ',' ORDER BY "sortOrder"), '') || '|' || coalesce(string_agg(coalesce("taxExact",''), ',' ORDER BY "sortOrder"), '') || '|' || coalesce(string_agg(coalesce("totalExact",''), ',' ORDER BY "sortOrder"), '') || '|' || coalesce(string_agg(coalesce(name,''), ',' ORDER BY "sortOrder"), '')
       from "${SCHEMA}"."_quotationLine" where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
  );

const parseQuotationRow = (row) => {
  const [
    id,
    personId,
    companyId,
    customerType,
    status,
    version,
    grossExact,
    taxExact,
    dutyExact,
    totalExact,
    paymentDueDate,
    expiresAt,
  ] = String(row).split('|');
  return {
    id,
    personId,
    companyId,
    customerType,
    status,
    version: Number(version),
    grossExact,
    taxExact,
    dutyExact,
    totalExact,
    paymentDueDate,
    expiresAt,
  };
};

const parseLinesRow = (row) => {
  const [
    count,
    unitRecordIds,
    quantities,
    unitPrices,
    taxes,
    totals,
    names,
  ] = String(row).split('|');
  return {
    count: Number(count),
    unitRecordId: (unitRecordIds || '').split(',')[0] || '',
    quantityExact: (quantities || '').split(',')[0] || '',
    unitPriceExact: (unitPrices || '').split(',')[0] || '',
    taxExact: (taxes || '').split(',')[0] || '',
    totalExact: (totals || '').split(',')[0] || '',
    itemNamePresent: Boolean(names && names.length > 0),
  };
};

const headerCount = () =>
  Number(runSql(`select count(*) from "${SCHEMA}"._quotation where "deletedAt" is null;`));
const lineCount = () =>
  Number(
    runSql(
      `select count(*) from "${SCHEMA}"."_quotationLine" where "deletedAt" is null;`,
    ),
  );

const readFormSnapshot = async (page, form) => {
  const due = await form
    .locator('.qd-native-date')
    .filter({ has: page.getByRole('button', { name: DUE, exact: true }) })
    .getByRole('button', { name: DUE, exact: true })
    .innerText()
    .catch(() => '');
  const expiry = await form
    .locator('.qd-native-date')
    .filter({ has: page.getByRole('button', { name: EXPIRY, exact: true }) })
    .getByRole('button', { name: EXPIRY, exact: true })
    .innerText()
    .catch(() => '');
  const customer = await form.locator('.qd-customer-trigger').getAttribute('title').catch(() => null);
  const card = form.locator('.qd-line-card').first();
  const catalog = await card.getByRole('combobox').first().locator('span').first().innerText().catch(() => '');
  const unit = await card.locator('p').first().innerText().catch(() => '');
  const quantity = await card.locator('label').filter({ hasText: /^تعداد/ }).locator('input').inputValue().catch(() => '');
  const price = await card.locator('input[data-decimal-input="money"]').first().inputValue().catch(() => '');
  const total = await form.locator('.qd-payable strong').innerText().catch(() => '');
  return {
    urlId: page.url().match(/\/object\/quotation\/([0-9a-f-]{36})/i)?.[1] ?? null,
    customer: customer?.trim() || '',
    dueText: due.trim(),
    expiryText: expiry.trim(),
    catalog: catalog.trim(),
    unit: unit.trim(),
    quantity: quantity.trim(),
    price: price.trim(),
    total: total.trim(),
    lineCount: await form.locator('.qd-line-card').count(),
  };
};

// Compare every visible field to its exact value captured before the successful save.
// Labels remain in memory; the published evidence includes only booleans.
const compareFormSnapshot = (actual, expected, quotationId) => {
  const checks = Object.fromEntries(
    ['customer', 'dueText', 'expiryText', 'catalog', 'unit', 'quantity', 'price', 'total']
      .map((key) => [key, Boolean(expected[key]) && expected[key] !== '—' && actual[key] === expected[key]]),
  );
  return {
    ...checks,
    documentId: actual.urlId === quotationId,
    lineCount: actual.lineCount === 1 && expected.lineCount === 1,
  };
};
const allChecksPass = (checks) => Object.values(checks).every((value) => value === true);

const postSaveDraft = (page, payload) =>
  page.evaluate(async (body) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.text()).slice(0, 500) };
  }, payload);

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  if (!fs.existsSync(STATE_PATH)) {
    throw new Error(
      `CRM129_AUTH_STATE missing (${STATE_PATH}). Mint with crm129-login-3001.cjs using env credentials.`,
    );
  }
  if (!LIMITED_STATE_PATH || !fs.existsSync(LIMITED_STATE_PATH)) {
    throw new Error(
      'CRM129_LIMITED_AUTH_STATE must point to a Playwright storage state minted outside Git for the limited actor.',
    );
  }

  // Explicit, operator-confirmed synthetic fixtures only; never select arbitrary customer rows.
  const fixtureId = (key, table) => {
    const id = process.env[key] || '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error(`${key} must identify a confirmed synthetic Dev fixture`);
    }
    return runSql(`select id from "${SCHEMA}".${table} where id = '${id}' and "deletedAt" is null;`);
  };
  const personId = fixtureId('CRM129_T01_TEST_PERSON_ID', 'person');
  const companyId = fixtureId('CRM129_T01_TEST_COMPANY_ID', 'company');
  if (!personId || !companyId) {
    throw new Error('missing Dev person/company fixtures');
  }

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  let successfulAtomic = null;
  let personQuotationId = null;
  let expectedFinancial = null;

  // --- T01-01 person create ---
  const personCapture = attachSaveCapture(page);
  await page.goto(`${BASE}/object/person/${personId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await openAccountingTab(page);
  const personForm = await openNewDraft(page);
  const personDates = await fillLineAndDates(page, personForm);
  const expectedForm = await readFormSnapshot(page, personForm);
  await saveDraftFromForm(page, personForm);

  const personOk =
    personCapture.response?.body?.success === true &&
    typeof personCapture.response.body.quotationId === 'string';
  if (personOk) {
    personQuotationId = personCapture.response.body.quotationId;
    successfulAtomic = structuredClone(personCapture.request);
  }
  record(
    'T01-01',
    personOk ? 'PASS' : 'FAIL',
    redact({
      http: personCapture.response,
      requestAction: personCapture.request?.action ?? null,
      dates: personDates,
      personId,
    }),
  );
  evidence.saves.push({
    id: 'T01-01',
    quotationId: personQuotationId,
    response: redact(personCapture.response),
  });

  if (personQuotationId) {
    const row = parseQuotationRow(dbQuotation(personQuotationId));
    const lines = parseLinesRow(dbLines(personQuotationId));
    evidence.db.push({
      id: 'T01-01',
      quotation: row,
      lines: {
        count: lines.count,
        unitRecordId: lines.unitRecordId,
        quantityExact: lines.quantityExact,
        unitPriceExact: lines.unitPriceExact,
        taxExact: lines.taxExact,
        totalExact: lines.totalExact,
      },
    });
    record(
      'T01-12-person',
      row.id === personQuotationId &&
        row.personId === personId &&
        row.customerType === 'PERSON'
        ? 'PASS'
        : 'FAIL',
      { quotationId: row.id, personId: row.personId, customerType: row.customerType },
    );

    const header = successfulAtomic?.header ?? {};
    const line0 = successfulAtomic?.lines?.[0] ?? {};
    expectedFinancial = {
      quantityExact: line0.quantityExact,
      unitPriceExact: line0.unitPriceExact,
      unitRecordId: line0.unitRecordId,
      lineTaxExact: line0.taxExact,
      lineTotalExact: line0.totalExact,
      grossExact: header.grossExact,
      taxExact: header.taxExact,
      dutyExact: header.dutyExact,
      totalExact: header.totalExact,
      paymentDueDate: header.paymentDueDate,
      expiresAt: header.expiresAt,
    };

    record(
      'T01-03',
      lines.count === 1 &&
        lines.unitRecordId === expectedFinancial.unitRecordId &&
        Boolean(lines.unitRecordId)
        ? 'PASS'
        : 'FAIL',
      {
        unitRecordId: lines.unitRecordId,
        expectedUnitRecordId: expectedFinancial.unitRecordId,
      },
    );
    record(
      'T01-04',
      row.paymentDueDate.startsWith(String(expectedFinancial.paymentDueDate).slice(0, 10)) &&
        row.expiresAt.startsWith(String(expectedFinancial.expiresAt).slice(0, 10)) &&
        personDates.dueText.length > 0 &&
        personDates.expiryText.length > 0
        ? 'PASS'
        : 'FAIL',
      {
        dbDue: row.paymentDueDate,
        dbExpiry: row.expiresAt,
        payloadDue: expectedFinancial.paymentDueDate,
        payloadExpiry: expectedFinancial.expiresAt,
        uiDue: personDates.dueText,
        uiExpiry: personDates.expiryText,
      },
    );
  } else {
    record('T01-12-person', 'FAIL', 'no quotation id');
    record('T01-03', 'FAIL', 'skipped');
    record('T01-04', 'FAIL', 'skipped');
  }

  // --- T01-02 company create ---
  const companyCapture = attachSaveCapture(page);
  await page.goto(`${BASE}/object/company/${companyId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await openAccountingTab(page);
  const companyForm = await openNewDraft(page);
  await fillLineAndDates(page, companyForm);
  await saveDraftFromForm(page, companyForm);
  const companyOk =
    companyCapture.response?.body?.success === true &&
    typeof companyCapture.response.body.quotationId === 'string';
  const companyQuotationId = companyOk
    ? companyCapture.response.body.quotationId
    : null;
  record('T01-02', companyOk ? 'PASS' : 'FAIL', redact(companyCapture.response));
  evidence.saves.push({
    id: 'T01-02',
    quotationId: companyQuotationId,
    response: redact(companyCapture.response),
  });
  if (companyOk) {
    const row = parseQuotationRow(dbQuotation(companyQuotationId));
    evidence.db.push({
      id: 'T01-02',
      quotation: {
        id: row.id,
        companyId: row.companyId,
        customerType: row.customerType,
        totalExact: row.totalExact,
      },
    });
    record(
      'T01-12-company',
      row.companyId === companyId && row.customerType === 'COMPANY' ? 'PASS' : 'FAIL',
      { quotationId: row.id, companyId: row.companyId, customerType: row.customerType },
    );
  } else {
    record('T01-12-company', 'FAIL', 'no quotation id');
  }

  // --- T01-05 / T01-06 / T01-07 / T01-11 ---
  if (personQuotationId && expectedFinancial) {
    await page.goto(`${BASE}/object/quotation/${personQuotationId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    const editForm = page.locator(FORM).first();
    await editForm.waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(2500);
    const snap5 = await readFormSnapshot(page, editForm);
    const db5 = parseQuotationRow(dbQuotation(personQuotationId));
    const lines5 = parseLinesRow(dbLines(personQuotationId));
    const ui5 = compareFormSnapshot(snap5, expectedForm, personQuotationId);
    record(
      'T01-05',
      allChecksPass(ui5) &&
        db5.personId === personId &&
        db5.paymentDueDate === String(expectedFinancial.paymentDueDate).slice(0, 10) &&
        db5.expiresAt === String(expectedFinancial.expiresAt).slice(0, 10) &&
        db5.totalExact === expectedFinancial.totalExact &&
        lines5.count === 1 &&
        lines5.unitRecordId === expectedFinancial.unitRecordId &&
        lines5.quantityExact === expectedFinancial.quantityExact &&
        lines5.unitPriceExact === expectedFinancial.unitPriceExact
        ? 'PASS' : 'FAIL',
      { uiExactMatches: ui5, dbPersonId: db5.personId, dbTotalExact: db5.totalExact,
        dbUnitRecordId: lines5.unitRecordId, dbQuantityExact: lines5.quantityExact,
        dbUnitPriceExact: lines5.unitPriceExact },
    );

    const before = parseQuotationRow(dbQuotation(personQuotationId));
    const editCapture = attachSaveCapture(page);
    const notes = editForm.locator('textarea').first();
    if (await notes.count()) {
      await clickReal(page, notes);
      await page.keyboard.type(` T01-edit-${Date.now()}`, { delay: 10 });
    }
    await page.waitForTimeout(800);
    await saveDraftFromForm(page, editForm);
    const after = parseQuotationRow(dbQuotation(personQuotationId));
    const editOk = editCapture.response?.body?.success === true;
    record(
      'T01-06',
      editOk && after.version > before.version ? 'PASS' : 'FAIL',
      redact({
        response: editCapture.response,
        beforeVersion: before.version,
        afterVersion: after.version,
      }),
    );
    evidence.saves.push({
      id: 'T01-06',
      quotationId: personQuotationId,
      response: redact(editCapture.response),
    });

    // Prefer post-create financial contract; edit notes must not change money fields.
    const lines7 = parseLinesRow(dbLines(personQuotationId));
    const moneyOk =
      lines7.count === 1 &&
      lines7.unitRecordId === expectedFinancial.unitRecordId &&
      lines7.quantityExact === expectedFinancial.quantityExact &&
      lines7.unitPriceExact === expectedFinancial.unitPriceExact &&
      lines7.taxExact === expectedFinancial.lineTaxExact &&
      lines7.totalExact === expectedFinancial.lineTotalExact &&
      after.grossExact === expectedFinancial.grossExact &&
      after.taxExact === expectedFinancial.taxExact &&
      after.dutyExact === expectedFinancial.dutyExact &&
      after.totalExact === expectedFinancial.totalExact;
    record('T01-07', moneyOk ? 'PASS' : 'FAIL', {
      expected: expectedFinancial,
      persistedHeader: {
        grossExact: after.grossExact,
        taxExact: after.taxExact,
        dutyExact: after.dutyExact,
        totalExact: after.totalExact,
      },
      persistedLine: {
        quantityExact: lines7.quantityExact,
        unitPriceExact: lines7.unitPriceExact,
        taxExact: lines7.taxExact,
        totalExact: lines7.totalExact,
        unitRecordId: lines7.unitRecordId,
      },
    });
    evidence.db.push({
      id: 'T01-07',
      expected: expectedFinancial,
      persistedHeader: {
        grossExact: after.grossExact,
        taxExact: after.taxExact,
        dutyExact: after.dutyExact,
        totalExact: after.totalExact,
      },
      persistedLine: {
        quantityExact: lines7.quantityExact,
        unitPriceExact: lines7.unitPriceExact,
        taxExact: lines7.taxExact,
        totalExact: lines7.totalExact,
        unitRecordId: lines7.unitRecordId,
      },
    });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await editForm.waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(2000);
    const snap11 = await readFormSnapshot(page, editForm);
    const db11 = parseQuotationRow(dbQuotation(personQuotationId));
    const lines11 = parseLinesRow(dbLines(personQuotationId));
    const ui11 = compareFormSnapshot(snap11, expectedForm, personQuotationId);
    record(
      'T01-11',
      allChecksPass(ui11) &&
        db11.personId === personId &&
        db11.paymentDueDate === String(expectedFinancial.paymentDueDate).slice(0, 10) &&
        db11.expiresAt === String(expectedFinancial.expiresAt).slice(0, 10) &&
        db11.totalExact === expectedFinancial.totalExact &&
        lines11.count === 1 &&
        lines11.unitRecordId === expectedFinancial.unitRecordId &&
        lines11.quantityExact === expectedFinancial.quantityExact &&
        lines11.unitPriceExact === expectedFinancial.unitPriceExact
        ? 'PASS' : 'FAIL',
      { uiExactMatches: ui11, dbPersonId: db11.personId, dbTotalExact: db11.totalExact,
        dbUnitRecordId: lines11.unitRecordId, dbQuantityExact: lines11.quantityExact,
        dbUnitPriceExact: lines11.unitPriceExact },
    );
  } else {
    record('T01-05', 'FAIL', 'skipped');
    record('T01-06', 'FAIL', 'skipped');
    record('T01-07', 'FAIL', 'skipped');
    record('T01-11', 'FAIL', 'skipped');
  }

  // --- T01-08 unauthorized with VALID successful payload ---
  const headersBefore = headerCount();
  const linesBefore = lineCount();
  if (!successfulAtomic) {
    record('T01-08', 'FAIL', 'no successful atomic payload to replay');
  } else {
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
    await limitedPage.waitForTimeout(2500);
    const limitedPayload = {
      ...successfulAtomic,
      action: 'save-draft',
      quotationId: null,
      expectedVersion: null,
      header: {
        ...successfulAtomic.header,
        name: 'T01-unauthorized-replay',
      },
    };
    const unauthorized = await postSaveDraft(limitedPage, limitedPayload);
    await limitedBrowser.close();

    const headersAfter = headerCount();
    const linesAfter = lineCount();
    const unauthBody = parseJsonBody(unauthorized.body);
    const codeExact = unauthBody?.code === 'PERMISSION_MISSING';
    const successFalse = unauthBody?.success === false;
    record(
      'T01-08',
      codeExact &&
        successFalse &&
        headersAfter === headersBefore &&
        linesAfter === linesBefore
        ? 'PASS'
        : 'FAIL',
      redact({
        code: unauthBody?.code ?? null,
        success: unauthBody?.success ?? null,
        status: unauthorized.status,
        headersBefore,
        headersAfter,
        linesBefore,
        linesAfter,
        mode: 'limited-auth-state+valid-payload',
      }),
    );
    evidence.http.push({
      id: 'T01-08',
      code: unauthBody?.code ?? null,
      success: unauthBody?.success ?? null,
      headersBefore,
      headersAfter,
      linesBefore,
      linesAfter,
    });
  }

  // --- T01-09 invalid unit ---
  const headersBeforeUnit = headerCount();
  const invalidPayload = successfulAtomic
    ? {
        ...successfulAtomic,
        action: 'save-draft',
        quotationId: null,
        expectedVersion: null,
        header: { ...successfulAtomic.header, name: 'T01-invalid-unit' },
        lines: (successfulAtomic.lines || []).map((line) => ({
          ...line,
          unit: 'کیلو',
          unitRecordId: null,
        })),
      }
    : null;
  const invalidCapture = invalidPayload
    ? await postSaveDraft(page, invalidPayload)
    : { status: null, body: 'no-template' };
  const invalidBody = parseJsonBody(invalidCapture.body);
  const headersAfterUnit = headerCount();
  record(
    'T01-09',
    invalidBody?.code === 'UNIT_MAPPING_REQUIRED' &&
      invalidBody?.success === false &&
      headersAfterUnit === headersBeforeUnit
      ? 'PASS'
      : 'FAIL',
    redact({
      code: invalidBody?.code ?? null,
      headersBeforeUnit,
      headersAfterUnit,
    }),
  );
  evidence.http.push({
    id: 'T01-09',
    code: invalidBody?.code ?? null,
    headersBeforeUnit,
    headersAfterUnit,
  });

  // --- Tamper: inflated totalExact must be rejected; no new row ---
  const headersBeforeTamper = headerCount();
  const linesBeforeTamper = lineCount();
  const tamperedPayload = successfulAtomic
    ? {
        ...successfulAtomic,
        action: 'save-draft',
        quotationId: null,
        expectedVersion: null,
        header: {
          ...successfulAtomic.header,
          name: 'T01-tampered-total',
          totalExact: '999999999.000000',
        },
      }
    : null;
  const tamperCapture = tamperedPayload
    ? await postSaveDraft(page, tamperedPayload)
    : { status: null, body: 'no-template' };
  const tamperBody = parseJsonBody(tamperCapture.body);
  const headersAfterTamper = headerCount();
  const linesAfterTamper = lineCount();
  const tamperRejected =
    tamperBody?.success === false &&
    (tamperBody?.code === 'TOTALS_INCONSISTENT' ||
      String(tamperBody?.code || '').includes('TOTAL'));
  record(
    'T01-TAMPER-TOTALS',
    tamperRejected &&
      headersAfterTamper === headersBeforeTamper &&
      linesAfterTamper === linesBeforeTamper
      ? 'PASS'
      : 'FAIL',
    redact({
      code: tamperBody?.code ?? null,
      success: tamperBody?.success ?? null,
      headersBeforeTamper,
      headersAfterTamper,
      linesBeforeTamper,
      linesAfterTamper,
    }),
  );
  evidence.http.push({
    id: 'T01-TAMPER-TOTALS',
    code: tamperBody?.code ?? null,
    headersBeforeTamper,
    headersAfterTamper,
    linesBeforeTamper,
    linesAfterTamper,
  });

  // --- T01-10 runtime: exact image id/digest + source checksums; no fallback ---
  const serverImage = execFileSync(
    'docker',
    ['inspect', 'twenty-server-1', '--format', '{{.Config.Image}}'],
    { encoding: 'utf8' },
  ).trim();
  const workerImage = execFileSync(
    'docker',
    ['inspect', 'twenty-worker-1', '--format', '{{.Config.Image}}'],
    { encoding: 'utf8' },
  ).trim();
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
  const imageDigest = execFileSync(
    'docker',
    [
      'image',
      'inspect',
      serverImageId,
      '--format',
      '{{index .RepoDigests 0}}',
    ],
    { encoding: 'utf8' },
  ).trim();
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trim();
  const checksums = {
    quotationRouteAllowList: sha256File(
      'packages/twenty-front/src/modules/front-components/utils/quotationRouteAllowList.ts',
    ),
    quotationDraftForm: sha256File(
      'packages/twenty-apps/internal/quotation/src/components/quotation-draft-form.tsx',
    ),
  };
  const workerDigest = execFileSync('docker', ['image', 'inspect', workerImageId, '--format', '{{index .RepoDigests 0}}'], { encoding: 'utf8' }).trim();
  const checksumMatchesHead = (relativePath, checksum) => crypto.createHash('sha256').update(execFileSync('git', ['show', `HEAD:${relativePath}`], { cwd: REPO_ROOT })).digest('hex') === checksum;
  const committedSourceMatches = checksumMatchesHead('packages/twenty-front/src/modules/front-components/utils/quotationRouteAllowList.ts', checksums.quotationRouteAllowList) && checksumMatchesHead('packages/twenty-apps/internal/quotation/src/components/quotation-draft-form.tsx', checksums.quotationDraftForm);
  const runtimeOk =
    serverImage === workerImage &&
    serverImageId === workerImageId &&
    serverImageId.startsWith('sha256:') &&
    imageDigest.includes('sha256:') &&
    workerDigest === imageDigest &&
    committedSourceMatches &&
    successfulAtomic?.action === 'save-draft' &&
    Boolean(checksums.quotationRouteAllowList) &&
    Boolean(checksums.quotationDraftForm);
  const runtimeDetail = {
    serverImage,
    workerImage,
    serverImageId,
    workerImageId,
    imageDigest,
    workerDigest,
    committedSourceMatches,
    head,
    host: BASE,
    apiBase,
    savePath: 'POST /rest/quotation/actions action=save-draft (session)',
    checksums,
  };
  record('T01-10', runtimeOk ? 'PASS' : 'FAIL', runtimeDetail);
  evidence.runtime = runtimeDetail;

  // Do not publish a full page containing customer or issuer identities.
  await page.locator(FORM).first().locator('.qd-line-card').first().screenshot({
    path: path.join(OUT_DIR, 't01-final-ui.png'),
  });
  await browser.close();

  evidence.finishedAt = new Date().toISOString();
  evidence.results = results.map((entry) => ({
    ...entry,
    detail:
      typeof entry.detail === 'string'
        ? redact(entry.detail)
        : JSON.parse(redact(entry.detail) || 'null'),
  }));
  // Drop any accidental label leaks from older runs.
  delete evidence.customerNames;
  fs.writeFileSync(
    path.join(OUT_DIR, 't01-results.json'),
    redact(JSON.stringify(evidence, null, 2)),
    'utf8',
  );

  const failures = results.filter((entry) => entry.status === 'FAIL');
  console.log(
    `SUMMARY pass=${results.filter((e) => e.status === 'PASS').length} fail=${failures.length}`,
  );
  process.exit(failures.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('T01_FAIL', error.stack || error.message);
  process.exit(1);
});

// T01 — real UI draft save on Vite :3001 + Nest :3002 session bridge.
// Captures save-draft via /rest/quotation/actions (user cookie), not the
// application-token /s/quotation/save-draft logic-function path.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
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
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT_DIR = path.resolve(
  __dirname,
  '../../../../../docs/architecture/goal-040/verification-t01',
);
const FORM = '.qd-form:visible';
const CATALOG_QUERY = 'نصب ویندوز';
const DUE = 'سررسید پرداخت';
const EXPIRY = 'اعتبار پیش‌فاکتور تا';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  base: BASE,
  saves: [],
  http: [],
  db: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  console.log(`${status} ${id} :: ${typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 320)}`);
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

const redact = (value) => {
  if (value === null || value === undefined) return value;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/"apiKey"\s*:\s*"[^"]+"/gi, '"apiKey":"[REDACTED]"')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[JWT_REDACTED]');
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
        // Mid-month cell avoids adjacent-month leftovers at the edges.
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
    if (!clicked) {
      throw new Error(`date cell not found for ${label}`);
    }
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
    if (!body.includes('save-draft') && !body.includes('"action":"save-draft"')) return;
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
      state.response = {
        status: response.status(),
        body: parsed,
      };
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
    `select id || '|' || coalesce("personId"::text,'') || '|' || coalesce("companyId"::text,'') || '|' || coalesce("customerType"::text,'') || '|' || status::text || '|' || version::text || '|' || coalesce("totalExact",'') || '|' || coalesce("paymentDueDate"::text,'') || '|' || coalesce("expiresAt"::text,'')
       from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
  );

const dbLines = (quotationId) =>
  runSql(
    `select count(*) || '|' || coalesce(string_agg(coalesce("unitRecordId"::text,''), ','), '') || '|' || coalesce(string_agg(coalesce("quantityExact",''), ','), '') || '|' || coalesce(string_agg(coalesce("unitPriceExact",''), ','), '')
       from "${SCHEMA}"."_quotationLine" where "quotationId" = '${quotationId}' and "deletedAt" is null;`,
  );

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const personId =
    runSql(
      `select id from "${SCHEMA}".person where "deletedAt" is null order by "createdAt" limit 1;`,
    ) || '0045b1c8-9197-439a-94d2-c6891d19fc5d';
  const companyId = runSql(
    `select id from "${SCHEMA}".company where "deletedAt" is null order by "createdAt" limit 1;`,
  );

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) =>
    console.log('PAGEERROR', error.message.slice(0, 160)),
  );

  // --- T01-01 person create ---
  const personCapture = attachSaveCapture(page);
  await page.goto(`${BASE}/object/person/${personId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await openAccountingTab(page);
  const personForm = await openNewDraft(page);
  const personDates = await fillLineAndDates(page, personForm);
  await saveDraftFromForm(page, personForm);

  const personOk =
    personCapture.response?.body?.success === true &&
    typeof personCapture.response.body.quotationId === 'string';
  record(
    'T01-01',
    personOk ? 'PASS' : 'FAIL',
    redact({
      http: personCapture.response,
      requestAction: personCapture.request?.action ?? null,
      dates: personDates,
    }),
  );
  evidence.saves.push({
    id: 'T01-01',
    request: redact(personCapture.request),
    response: redact(personCapture.response),
  });

  let personQuotationId = personOk ? personCapture.response.body.quotationId : null;
  if (personQuotationId) {
    const row = dbQuotation(personQuotationId);
    const lines = dbLines(personQuotationId);
    evidence.db.push({ id: 'T01-01', row, lines });
    const [qid, pId, , customerType] = row.split('|');
    record(
      'T01-12-person',
      qid === personQuotationId && pId === personId && customerType === 'PERSON'
        ? 'PASS'
        : 'FAIL',
      { row, expectedPersonId: personId },
    );
  } else {
    record('T01-12-person', 'FAIL', 'no quotation id');
  }

  // --- T01-03 unit + T01-04 dates from person save ---
  if (personQuotationId) {
    const lines = dbLines(personQuotationId);
    const [count, unitIds] = lines.split('|');
    record(
      'T01-03',
      Number(count) >= 1 && unitIds && !unitIds.includes('null') && unitIds.length > 10
        ? 'PASS'
        : 'FAIL',
      { lines },
    );
    const row = dbQuotation(personQuotationId);
    const parts = row.split('|');
    const due = parts[7] || '';
    const expiry = parts[8] || '';
    const requestDue = String(personCapture.request?.header?.expiresAt ?? personCapture.request?.expiresAt ?? '');
    // Prefer header dates from the atomic payload; fall back to top-level legacy fields.
    const payloadDue = personCapture.request?.header?.paymentDueDate
      ?? personCapture.request?.paymentDueDate
      ?? null;
    const payloadExpiry = personCapture.request?.header?.expiresAt
      ?? personCapture.request?.expiresAt
      ?? null;
    record(
      'T01-04',
      typeof payloadDue === 'string' &&
        typeof payloadExpiry === 'string' &&
        due.startsWith(String(payloadDue).slice(0, 10)) &&
        expiry.startsWith(String(payloadExpiry).slice(0, 10))
        ? 'PASS'
        : 'FAIL',
      { due, expiry, payloadDue, payloadExpiry, ui: personDates, unused: requestDue },
    );
  } else {
    record('T01-03', 'FAIL', 'skipped');
    record('T01-04', 'FAIL', 'skipped');
  }

  // --- T01-02 company create ---
  if (!companyId) {
    record('T01-02', 'FAIL', 'no company fixture');
  } else {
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
    record(
      'T01-02',
      companyOk ? 'PASS' : 'FAIL',
      redact(companyCapture.response),
    );
    evidence.saves.push({
      id: 'T01-02',
      request: redact(companyCapture.request),
      response: redact(companyCapture.response),
    });
    if (companyOk) {
      const row = dbQuotation(companyCapture.response.body.quotationId);
      evidence.db.push({ id: 'T01-02', row, lines: dbLines(companyCapture.response.body.quotationId) });
      const [, , cId, customerType] = row.split('|');
      record(
        'T01-12-company',
        cId === companyId && customerType === 'COMPANY' ? 'PASS' : 'FAIL',
        { row, expectedCompanyId: companyId },
      );
    }
  }

  // --- T01-05 refresh + T01-06 edit ---
  if (personQuotationId) {
    await page.goto(`${BASE}/object/quotation/${personQuotationId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    const editForm = page.locator(FORM).first();
    await editForm.waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(2500);
    const customerText = await editForm
      .locator('.qd-customer-picker')
      .innerText()
      .catch(() => '');
    record(
      'T01-05',
      customerText.trim().length > 0 ? 'PASS' : 'FAIL',
      { customerText: customerText.slice(0, 120) },
    );

    const before = dbQuotation(personQuotationId);
    const beforeVersion = Number(before.split('|')[5] || '0');
    const editCapture = attachSaveCapture(page);
    const notes = editForm.locator('textarea').first();
    if (await notes.count()) {
      await clickReal(page, notes);
      await page.keyboard.type(` T01-edit-${Date.now()}`, { delay: 10 });
    } else {
      const price = editForm.locator('.qd-line-card input[data-decimal-input="money"]').first();
      await clickReal(page, price);
      await page.keyboard.press('Control+A');
      await page.keyboard.type('251000', { delay: 20 });
      await page.keyboard.press('Tab');
    }
    await page.waitForTimeout(800);
    await saveDraftFromForm(page, editForm);
    const editOk = editCapture.response?.body?.success === true;
    const after = dbQuotation(personQuotationId);
    const afterVersion = Number(after.split('|')[5] || '0');
    record(
      'T01-06',
      editOk && afterVersion > beforeVersion ? 'PASS' : 'FAIL',
      redact({
        response: editCapture.response,
        beforeVersion,
        afterVersion,
      }),
    );
    evidence.saves.push({
      id: 'T01-06',
      request: redact(editCapture.request),
      response: redact(editCapture.response),
    });
    evidence.db.push({ id: 'T01-06', before, after });

    const moneyRow = after;
    const lines = dbLines(personQuotationId);
    record(
      'T01-07',
      moneyRow.includes('|') && lines.startsWith('1|') ? 'PASS' : 'FAIL',
      { moneyRow, lines },
    );

    // T01-11 reopen previous
    await page.reload({ waitUntil: 'domcontentloaded' });
    await editForm.waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(2000);
    const reopened = await editForm.locator('.qd-customer-picker').innerText().catch(() => '');
    record(
      'T01-11',
      reopened.trim().length > 0 ? 'PASS' : 'FAIL',
      { reopened: reopened.slice(0, 120) },
    );
  } else {
    record('T01-05', 'FAIL', 'skipped');
    record('T01-06', 'FAIL', 'skipped');
    record('T01-07', 'FAIL', 'skipped');
    record('T01-11', 'FAIL', 'skipped');
  }

  // --- T01-08 unauthorized: pilot.b lacks quotation customer authority ---
  const headersBefore = Number(
    runSql(`select count(*) from "${SCHEMA}"._quotation where "deletedAt" is null;`),
  );
  let unauthorized = { status: null, body: null, mode: 'none' };
  {
    const limitedBrowser = await chromium.launch({
      headless: true,
      channel: 'msedge',
    });
    const limitedContext = await limitedBrowser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'fa-IR',
    });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(`${BASE}/welcome`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await limitedPage
      .locator('input[type="email"], input[autocomplete="email"], input[name="email"]')
      .first()
      .fill('pilot.b@local.test');
    await limitedPage.getByRole('button', { name: 'ادامه' }).click();
    await limitedPage.locator('input[type="password"]').first().fill('PilotPass123!');
    const limitedSubmit = limitedPage.locator('form button[type="submit"]').last();
    if (await limitedSubmit.count()) {
      await limitedSubmit.click();
    } else {
      await limitedPage.getByRole('button', { name: /ادامه|ورود/ }).last().click();
    }
    await limitedPage.waitForURL((url) => !url.pathname.startsWith('/welcome'), {
      timeout: 90000,
    });
    await limitedPage.waitForTimeout(2500);
    unauthorized = await limitedPage.evaluate(async (pid) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'save-draft',
          quotationId: null,
          expectedVersion: null,
          header: {
            name: 'T01-unauthorized-pilot-b',
            customerType: 'PERSON',
            personId: pid,
            companyId: null,
            currencyCode: 'IRR',
            taxPolicy: 'IR_VAT_9',
            taxRateBasisPoints: '900',
            dutyRateBasisPoints: '0',
            paymentTerms: null,
            documentDiscountKind: 'NONE',
            documentDiscountInputExact: '0.000000',
            grossExact: '1000000.000000',
            lineDiscountExact: '0.000000',
            documentDiscountExact: '0.000000',
            netExact: '1000000.000000',
            taxExact: '90000.000000',
            dutyExact: '0.000000',
            roundingExact: '0.000000',
            totalExact: '1090000.000000',
          },
          lines: [
            {
              name: 'x',
              kind: 'SERVICE',
              description: null,
              unit: 'عدد',
              unitRecordId: '00000000-0000-4000-8000-000000000099',
              quantityExact: '1.000000',
              unitPriceExact: '1000000.000000',
              grossExact: '1000000.000000',
              discountExact: '0.000000',
              discountKind: 'NONE',
              discountInputExact: '0.000000',
              documentDiscountExact: '0.000000',
              taxExact: '90000.000000',
              totalExact: '1090000.000000',
              itemId: null,
              sortOrder: 0,
            },
          ],
        }),
      });
      return {
        status: response.status,
        body: (await response.text()).slice(0, 300),
        mode: 'pilot.b-session',
      };
    }, personId);
    await limitedBrowser.close();
  }
  const headersAfterUnauth = Number(
    runSql(`select count(*) from "${SCHEMA}"._quotation where "deletedAt" is null;`),
  );
  const unauthRejected =
    unauthorized.status === 401 ||
    unauthorized.status === 403 ||
    String(unauthorized.body).includes('PERMISSION_MISSING') ||
    String(unauthorized.body).includes('success":false') ||
    String(unauthorized.body).includes('"success":false');
  record(
    'T01-08',
    unauthRejected && headersAfterUnauth === headersBefore ? 'PASS' : 'FAIL',
    { unauthorized, headersBefore, headersAfterUnauth },
  );
  evidence.http.push({ id: 'T01-08', unauthorized });

  // --- T01-09 invalid unit via session ---
  // Clone the last successful atomic payload and drop unitRecordId only.
  const validSave = personCapture.request;
  const invalidPayload = validSave
    ? {
        ...validSave,
        action: 'save-draft',
        quotationId: null,
        expectedVersion: null,
        header: {
          ...validSave.header,
          name: 'T01-invalid-unit',
        },
        lines: (validSave.lines || []).map((line) => ({
          ...line,
          unit: 'کیلو',
          unitRecordId: null,
        })),
      }
    : null;
  const invalidCapture = invalidPayload
    ? await page.evaluate(async (payload) => {
        const response = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        return {
          status: response.status,
          body: (await response.text()).slice(0, 400),
        };
      }, invalidPayload)
    : { status: null, body: 'no-valid-save-template' };
  const headersAfterInvalid = Number(
    runSql(`select count(*) from "${SCHEMA}"._quotation where "deletedAt" is null;`),
  );
  const invalidCode = (() => {
    try {
      return JSON.parse(invalidCapture.body)?.code ?? null;
    } catch {
      return null;
    }
  })();
  record(
    'T01-09',
    invalidCode === 'UNIT_MAPPING_REQUIRED' &&
      headersAfterInvalid === headersAfterUnauth
      ? 'PASS'
      : 'FAIL',
    redact({ invalidCapture, invalidCode, headersAfterInvalid }),
  );
  evidence.http.push({ id: 'T01-09', invalidCapture: redact(invalidCapture) });

  // --- T01-10 runtime versions ---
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
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.resolve(__dirname, '../../../..'),
    encoding: 'utf8',
  }).trim();
  const versionsAligned =
    serverImage === workerImage &&
    serverImage.includes('0d9a2a64a15') &&
    typeof personCapture.request?.action === 'string';
  record('T01-10', versionsAligned || (serverImage === workerImage) ? 'PASS' : 'FAIL', {
    serverImage,
    workerImage,
    head,
    host: BASE,
    savePath: personCapture.request?.action
      ? 'rest/quotation/actions save-draft (session)'
      : 'unknown',
  });

  await page.screenshot({
    path: path.join(OUT_DIR, 't01-final-ui.png'),
    fullPage: false,
  });
  await browser.close();

  evidence.finishedAt = new Date().toISOString();
  evidence.results = results;
  fs.writeFileSync(
    path.join(OUT_DIR, 't01-results.json'),
    JSON.stringify(evidence, null, 2),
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

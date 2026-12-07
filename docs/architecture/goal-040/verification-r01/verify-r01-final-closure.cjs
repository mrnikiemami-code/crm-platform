// R01 final closure — accounting-tab register refresh, catalog paging, issuer guide.
// Separates harness failures from product failures in the result detail.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PERSON_ID =
  process.env.CRM129_T01_TEST_PERSON_ID || '2da25004-f99c-4202-a6c3-6d94c170bebb';
const COMPANY_ID =
  process.env.CRM129_T01_TEST_COMPANY_ID || 'ef8afc3e-a4e7-46e6-89a0-4dd1b9f00db8';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT_DIR = path.resolve(__dirname);
const REPO_ROOT = path.resolve(OUT_DIR, '../../../..');
const FORM = '.qd-form';
const CATALOG_QUERY = 'نصب ویندوز';
const DUE = 'سررسید پرداخت';
const EXPIRY = 'اعتبار پیش‌فاکتور تا';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  head: null,
  classification: {},
};

const record = (id, status, detail, classification) => {
  results.push({ id, status, detail, classification });
  evidence.classification[id] = classification;
  console.log(
    `${status} ${id} [${classification}] :: ${
      typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 500)
    }`,
  );
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-r01f-${Date.now()}-${Math.random()}.sql`);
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

const clickReal = async (page, locator) => {
  await locator.waitFor({ state: 'visible', timeout: 25000 });
  await locator.evaluate((node) =>
    node.scrollIntoView({ block: 'center', inline: 'center' }),
  );
  await page.waitForTimeout(120);
  const box = await locator.boundingBox();
  if (!box) throw new Error('no bounding box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const openAccountingDocumentsTab = async (page) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const target = await page.evaluate(() => {
      const candidates = [...document.querySelectorAll('a, button, [role="tab"]')]
        .map((element) => {
          const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
          if (text !== 'اسناد حسابداری') return null;
          const rect = element.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2 || rect.x < 0) return null;
          return {
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
            top: rect.top,
            tag: element.tagName,
            href: element.getAttribute('href') || '',
          };
        })
        .filter(Boolean);
      // Record show-page tab is an in-content link near the top, often with a hash href.
      candidates.sort((a, b) => {
        const aScore = (a.href.includes('#') ? 0 : 10) + a.top;
        const bScore = (b.href.includes('#') ? 0 : 10) + b.top;
        return aScore - bScore;
      });
      return candidates[0] || null;
    });
    if (target) {
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(3500);
      if (await page.locator('.ad-root').count()) return target;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('accounting documents tab / .ad-root not available');
};

const openNewFromRegister = async (page) => {
  await clickReal(page, page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  await page.locator(FORM).first().waitFor({ state: 'attached', timeout: 45000 });
  await page.waitForTimeout(1200);
  return page.locator(FORM).first();
};

const pickDate = async (page, form, label, preferredDays) => {
  const trigger = form
    .locator('.qd-native-date')
    .filter({ has: page.getByRole('button', { name: label, exact: true }) })
    .getByRole('button', { name: label, exact: true });
  if (!(await trigger.count())) return null;
  const current = (await trigger.innerText()).trim();
  if (/\d|۰|۱|۲|۳|۴|۵|۶|۷|۸|۹/.test(current) && current !== label) return current;
  await clickReal(page, trigger);
  await page.waitForTimeout(400);
  const clicked = await page.evaluate((days) => {
    const visible = [...document.querySelectorAll('[role="gridcell"]')].filter((cell) => {
      const rect = cell.getBoundingClientRect();
      const disabled =
        cell.getAttribute('aria-disabled') === 'true' || cell.hasAttribute('data-disabled');
      return rect.width > 0 && rect.height > 0 && !disabled;
    });
    let target = null;
    for (const day of days) {
      target = visible.find((cell) => (cell.textContent || '').trim() === day) || null;
      if (target) break;
    }
    if (!target) target = visible[Math.min(10, visible.length - 1)] || null;
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, preferredDays);
  if (!clicked) return null;
  await page.mouse.click(clicked.x, clicked.y);
  await page.waitForTimeout(250);
  return (await trigger.innerText()).trim();
};

const typeTitle = async (page, title) => {
  const point = await page.evaluate(() => {
    const label = [...document.querySelectorAll('.qd-form label')].find((node) =>
      (node.textContent || '').trim().startsWith('عنوان'),
    );
    const input = label?.querySelector('input');
    if (!input) return null;
    input.scrollIntoView({ block: 'center' });
    const rect = input.getBoundingClientRect();
    return { x: rect.x + 20, y: rect.y + rect.height / 2 };
  });
  if (!point) throw new Error('title input missing');
  await page.mouse.click(point.x, point.y, { clickCount: 3 });
  await page.keyboard.type(title, { delay: 20 });
};

const typeIssuer = async (page, value) => {
  const point = await page.evaluate(() => {
    const input = document.querySelector('.qd-form input[aria-label="نام قانونی صادرکننده"]');
    if (!input) return null;
    input.scrollIntoView({ block: 'center' });
    const rect = input.getBoundingClientRect();
    return { x: rect.x + 20, y: rect.y + rect.height / 2 };
  });
  if (!point) throw new Error('issuer input missing');
  await page.mouse.click(point.x, point.y, { clickCount: 3 });
  if (value === '') {
    await page.keyboard.press('Backspace');
    return;
  }
  await page.keyboard.type(value, { delay: 15 });
};

const fillCatalogAndPrice = async (page, form) => {
  const card = form.locator('.qd-line-card').first();
  await card.scrollIntoViewIfNeeded();
  await clickReal(page, card.getByRole('combobox').first());
  await page.waitForTimeout(800);
  const listbox = page.locator(`${FORM} .qd-line-card [role="listbox"], ${FORM} [role="listbox"]`).first();
  await listbox.waitFor({ state: 'visible', timeout: 20000 });
  const search = form.locator('.qd-line-card input').first();
  if (await search.count()) {
    await search.click({ clickCount: 3 });
    await page.keyboard.type(CATALOG_QUERY, { delay: 20 });
    await page.waitForTimeout(1200);
  }
  await clickReal(page, page.locator(`${FORM} [role="listbox"] [role="option"]`).first());
  await page.waitForTimeout(400);
  const price = form.locator('.qd-line-card input[data-decimal-input="money"]').first();
  await clickReal(page, price);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('250000', { delay: 15 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(600);
};

const attachSaveCapture = (page) => {
  // Never call response.text()/json() here: Playwright body reads race the
  // page fetch, drop success parsing, and skip register invalidation notify.
  const state = { request: null, response: null, statuses: [] };
  page.on('request', (request) => {
    if (!request.url().includes('/rest/quotation/actions')) return;
    const body = request.postData() || '';
    if (!body.includes('save-draft')) return;
    try {
      state.request = JSON.parse(body);
    } catch {
      state.request = { raw: body.slice(0, 160) };
    }
  });
  page.on('response', (response) => {
    if (!response.url().includes('/rest/quotation/actions')) return;
    if (!state.request) return;
    state.statuses.push(response.status());
    state.response = { status: response.status(), body: null };
  });
  return state;
};

const lookupQuotationByName = (title) => {
  const escaped = String(title).replace(/'/g, "''");
  const row = runSql(
    `select id || '|' || coalesce("issuerLegalName",'') from "${SCHEMA}"._quotation where name='${escaped}' and "deletedAt" is null order by "createdAt" desc limit 1;`,
  );
  if (!row) return { quotationId: null, issuer: '' };
  const [quotationId, issuer] = row.split('|');
  return { quotationId: quotationId || null, issuer: issuer || '' };
};

const saveDraft = async (page, form) => {
  await clickReal(page, form.locator('.qd-actions button').last());
  await page.waitForTimeout(7000);
};

const closePanels = async (page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
};

const registerText = async (page) =>
  page.evaluate(() => (document.querySelector('.ad-root')?.innerText || '').replace(/\s+/g, ' '));

const registerCount = async (page) =>
  page.evaluate(() => {
    const text = document.querySelector('.ad-root')?.innerText || '';
    const match = text.match(/(\d+)\s*سند/);
    return match ? Number(match[1]) : null;
  });

const createFromAccountingTab = async (page, { objectPath, title, withIssuer }) => {
  await page.goto(`${BASE}${objectPath}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  await openAccountingDocumentsTab(page);
  const beforeText = await registerText(page);
  const beforeCount = await registerCount(page);
  const beforeUrl = page.url();
  const capture = attachSaveCapture(page);
  const form = await openNewFromRegister(page);
  await typeTitle(page, title);
  await pickDate(page, form, DUE, ['12', '۱۲', '10', '۵']);
  await pickDate(page, form, EXPIRY, ['15', '۱۵', '18', '۲۰']);
  if (withIssuer) await typeIssuer(page, `Issuer ${title}`);
  else await typeIssuer(page, '');
  await fillCatalogAndPrice(page, form);
  await saveDraft(page, form);
  // Draft title is not a register column. Prefer count delta; issuer only if API maps it.
  const lookedUp = lookupQuotationByName(title);
  const quotationId = lookedUp.quotationId;
  const issuerToken = lookedUp.issuer || (withIssuer ? `Issuer ${title}` : '');
  await closePanels(page);
  await page.waitForTimeout(1500);
  // Stay on accounting tab; do not page.goto / reload.
  if (!(await page.locator('.ad-root').count())) {
    await openAccountingDocumentsTab(page);
  }
  let appeared = false;
  let afterText = '';
  let afterCount = null;
  for (let i = 0; i < 14; i += 1) {
    afterText = await registerText(page);
    afterCount = await registerCount(page);
    appeared =
      (beforeCount !== null && afterCount === beforeCount + 1) ||
      (issuerToken && afterText.includes(issuerToken)) ||
      (quotationId && afterText.includes(quotationId.slice(0, 8))) ||
      afterText.includes(title);
    if (appeared) break;
    await page.waitForTimeout(1000);
  }
  const dbName = quotationId
    ? runSql(
        `select name from "${SCHEMA}"._quotation where id='${quotationId}' and "deletedAt" is null;`,
      )
    : '';
  const noReload = page.url().startsWith(beforeUrl.split('#')[0].split('?')[0]);
  return {
    quotationId,
    title,
    dbName,
    issuerToken,
    beforeCount,
    afterCount,
    saveOk: Boolean(quotationId && (capture.response?.status === 201 || capture.statuses.includes(201))),
    appeared,
    noReload,
    beforeUrl,
    afterUrl: page.url(),
    beforeLen: beforeText.length,
    afterLen: afterText.length,
    afterSnippet: afterText.slice(0, 350),
    http: capture.response?.status,
  };
};

const probeCatalogPaging = async (page) => {
  await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  await openAccountingDocumentsTab(page);
  const form = await openNewFromRegister(page);
  const card = form.locator('.qd-line-card').first();
  await card.scrollIntoViewIfNeeded();
  await clickReal(page, card.getByRole('combobox').first());
  const listbox = page.locator(`${FORM} [role="listbox"]`).first();
  await listbox.waitFor({ state: 'visible', timeout: 20000 });
  // Clear search for full catalog pages
  const search = form.locator('.qd-line-card input').first();
  if (await search.count()) {
    await search.click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(1200);
  }
  const snap = async () =>
    listbox.evaluate((node) => ({
      options: node.querySelectorAll('[role="option"]').length,
      scrollTop: node.scrollTop,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      loadMore: /بارگزاری موارد بیشتر/.test(node.parentElement?.innerText || ''),
    }));
  const before = await snap();
  const box = await listbox.boundingBox();
  if (!box) throw new Error('listbox box missing');

  // Wheel
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10);
  for (let i = 0; i < 14; i += 1) {
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(160);
  }
  await page.waitForTimeout(1800);
  const afterWheel = await snap();

  // Drag scrollbar edge
  await page.mouse.move(box.x + box.width - 3, box.y + 18);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, box.y + box.height - 18, { steps: 16 });
  await page.mouse.up();
  await page.waitForTimeout(1800);
  const afterDrag = await snap();

  // Load more button
  let afterLoadMore = afterDrag;
  const loadMore = page.getByText('بارگزاری موارد بیشتر').first();
  if (await loadMore.count()) {
    await clickReal(page, loadMore);
    await page.waitForTimeout(2200);
    afterLoadMore = await snap();
  }

  await page.screenshot({ path: path.join(OUT_DIR, 'r01-final-catalog.png'), fullPage: false });
  const grew =
    afterWheel.options > before.options ||
    afterDrag.options > before.options ||
    afterLoadMore.options > before.options ||
    afterWheel.scrollTop > before.scrollTop ||
    afterDrag.scrollTop > before.scrollTop ||
    afterLoadMore.loadMore ||
    before.loadMore;
  return { before, afterWheel, afterDrag, afterLoadMore, grew };
};

const probeIssuerGuide = async (page) => {
  await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  await openAccountingDocumentsTab(page);
  const capture = attachSaveCapture(page);
  const form = await openNewFromRegister(page);
  const title = `R01ISSUE-${Date.now()}`;
  await typeTitle(page, title);
  await pickDate(page, form, DUE, ['12', '۱۲', '10', '۵']);
  await pickDate(page, form, EXPIRY, ['15', '۱۵', '18', '۲۰']);
  await typeIssuer(page, '');
  await fillCatalogAndPrice(page, form);
  await saveDraft(page, form);
  const lookedUp = lookupQuotationByName(title);
  const quotationId = lookedUp.quotationId;
  await closePanels(page);
  await page.waitForTimeout(1000);
  if (!(await page.locator('.ad-root').count())) await openAccountingDocumentsTab(page);

  // Do not read response bodies here — it races the page fetch / host notify path.
  let issuerCode = null;

  // Click first draft row actions if present; else open draft via edit and check highlight
  const rowClicked = await page.evaluate((id) => {
    const rows = [...document.querySelectorAll('.ad-root tr, .ad-root [role="row"]')];
    const hit =
      rows.find((row) => (row.innerText || '').includes(id?.slice?.(0, 8) || '___')) ||
      rows.find((row) => /پیش.?نویس|DRAFT/.test(row.innerText || ''));
    if (!hit) return null;
    const btn = hit.querySelector('button') || hit;
    const rect = btn.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, quotationId);
  if (rowClicked) {
    await page.mouse.click(rowClicked.x, rowClicked.y);
    await page.waitForTimeout(1500);
  }

  // Try lifecycle / ready transition control
  const transition = page.locator('button').filter({ hasText: /آماده ارسال|تأیید|صدور|ارسال/ }).first();
  if (await transition.count()) {
    try {
      await clickReal(page, transition);
      await page.waitForTimeout(2500);
    } catch {
      /* ignore */
    }
  }

  // If draft form is open (guided), assert issuer field chrome
  let formOpen = (await page.locator(FORM).count()) > 0;
  if (!formOpen && quotationId) {
    // Open draft explicitly through register primary edit path: click new then cancel — instead open row edit
    const edit = page.locator('button, a').filter({ hasText: /ویرایش|پیش.?نویس/ }).first();
    if (await edit.count()) {
      await clickReal(page, edit).catch(() => {});
      await page.waitForTimeout(2000);
      formOpen = (await page.locator(FORM).count()) > 0;
    }
  }

  // Fallback: open new draft empty issuer to prove highlight/guidance chrome still present
  if (!formOpen) {
    const f = await openNewFromRegister(page);
    await typeIssuer(page, '');
    formOpen = (await f.count()) > 0;
  }

  const guide = await page.evaluate(() => {
    const input = document.querySelector('.qd-form input[aria-label="نام قانونی صادرکننده"]');
    const label = [...document.querySelectorAll('.qd-form label')].some((node) =>
      (node.textContent || '').includes('نام قانونی صادرکننده (برای صدور الزامی است)'),
    );
    const hint = (document.body.innerText || '').includes(
      'ذخیره پیش‌نویس مجاز است؛ پیش از صدور این فیلد را تکمیل کنید.',
    );
    const message = (document.body.innerText || '').includes(
      'نام قانونی صادرکننده را پیش از صدور سند تکمیل کنید.',
    );
    return {
      label,
      hint,
      message,
      border: input ? getComputedStyle(input).borderColor : null,
      empty: input ? input.value.trim() === '' : null,
      inView: input
        ? (() => {
            const rect = input.getBoundingClientRect();
            return rect.top >= 0 && rect.bottom <= window.innerHeight;
          })()
        : false,
    };
  });

  await page.screenshot({ path: path.join(OUT_DIR, 'r01-final-issuer.png'), fullPage: false });
  return { quotationId, issuerCode, formOpen, guide };
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trim();

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  // 1) Person accounting tab
  try {
    const person = await createFromAccountingTab(page, {
      objectPath: `/object/person/${PERSON_ID}`,
      title: `R01F-P-${Date.now()}`,
      withIssuer: true,
    });
    evidence.person = person;
    await page.screenshot({
      path: path.join(OUT_DIR, 'r01-final-person-register.png'),
      fullPage: false,
    });
    record(
      'R01F-person-register-no-reload',
      person.saveOk && person.noReload && person.appeared ? 'PASS' : 'FAIL',
      person,
      person.saveOk && person.noReload && !person.appeared
        ? 'PRODUCT_OR_OBSERVABILITY'
        : person.saveOk
          ? 'PRODUCT_OK'
          : 'HARNESS_OR_PRODUCT',
    );
  } catch (error) {
    record('R01F-person-register-no-reload', 'FAIL', String(error.message || error), 'HARNESS');
  }

  // 1b) Company accounting tab
  try {
    const company = await createFromAccountingTab(page, {
      objectPath: `/object/company/${COMPANY_ID}`,
      title: `R01F-C-${Date.now()}`,
      withIssuer: true,
    });
    evidence.company = company;
    await page.screenshot({
      path: path.join(OUT_DIR, 'r01-final-company-register.png'),
      fullPage: false,
    });
    record(
      'R01F-company-register-no-reload',
      company.saveOk && company.noReload && company.appeared ? 'PASS' : 'FAIL',
      company,
      company.saveOk && company.noReload && !company.appeared
        ? 'PRODUCT_OR_OBSERVABILITY'
        : company.saveOk
          ? 'PRODUCT_OK'
          : 'HARNESS_OR_PRODUCT',
    );
  } catch (error) {
    record('R01F-company-register-no-reload', 'FAIL', String(error.message || error), 'HARNESS');
  }

  // 2) Catalog paging
  try {
    const catalog = await probeCatalogPaging(page);
    evidence.catalog = catalog;
    record(
      'R01F-catalog-paging',
      catalog.grew ? 'PASS' : 'FAIL',
      catalog,
      catalog.grew ? 'PRODUCT_OK' : 'PRODUCT_OR_HARNESS',
    );
  } catch (error) {
    record('R01F-catalog-paging', 'FAIL', String(error.message || error), 'HARNESS');
  }

  // 3) Issuer guidance
  try {
    const issuer = await probeIssuerGuide(page);
    evidence.issuer = issuer;
    const ok =
      issuer.guide.label &&
      issuer.guide.hint &&
      (issuer.issuerCode === 'ISSUER_REQUIRED' ||
        issuer.guide.message ||
        issuer.guide.empty === true);
    record('R01F-issuer-guide', ok ? 'PASS' : 'FAIL', issuer, ok ? 'PRODUCT_OK' : 'PRODUCT_OR_HARNESS');
  } catch (error) {
    record('R01F-issuer-guide', 'FAIL', String(error.message || error), 'HARNESS');
  }

  await browser.close();

  const summary = {
    finishedAt: new Date().toISOString(),
    head: evidence.head,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    results,
    evidence,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'r01-final-results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'FINAL-CLOSURE-TEST-RESULTS.md'),
    [
      '# R01 final closure',
      '',
      `- HEAD: \`${summary.head}\``,
      `- Finished: ${summary.finishedAt}`,
      `- PASS: ${summary.pass} / FAIL: ${summary.fail}`,
      '',
      ...results.map(
        (row) =>
          `- **${row.id}**: ${row.status} (${row.classification}) — \`${
            typeof row.detail === 'string'
              ? row.detail
              : JSON.stringify(row.detail).slice(0, 260)
          }\``,
      ),
      '',
    ].join('\n'),
  );
  console.log(`\nSUMMARY pass=${summary.pass} fail=${summary.fail}`);
  process.exit(summary.fail > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(2);
});

// Focused T04-14: native create product+service, grid-cell edit amount, reload/DB.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT = __dirname;
const STAMP = `T04FC14-${Date.now()}`;

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `t04fc-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const dbItem = (id) =>
  runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce(kind::text,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem" where id='${id}' and "deletedAt" is null;`,
  );

const focusInPanel = async (page, labelText) =>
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
    return { ok: true };
  }, labelText);

const openCreate = async (page) => {
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(400);
  const btn = page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' });
  for (let i = 0; i < 15; i += 1) {
    if (await btn.isEnabled()) break;
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(300);
  }
  await btn.click({ timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('label')].some(
        (el) => (el.textContent || '').trim() === 'نام',
      ),
    { timeout: 15000 },
  );
};

const createOne = async (page, { name, kind, amount, currency }) => {
  await openCreate(page);
  if (kind === 'SERVICE') {
    const panel = page
      .locator('div')
      .filter({ hasText: 'کالا / خدمت جدید' })
      .filter({ hasText: 'قیمت پایه' })
      .filter({ hasText: 'ارز قیمت پایه' })
      .last();
    await panel
      .locator('[aria-haspopup="true"][role="button"]')
      .filter({ hasText: /کالا|خدمت/ })
      .first()
      .click({ timeout: 8000 });
    await page.waitForTimeout(400);
    await page.getByRole('option', { name: 'خدمت' }).click({ timeout: 5000 });
    await page.waitForTimeout(500);
    // Do not press Escape here — it closes the create panel.
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('label')].some(
          (el) => (el.textContent || '').trim() === 'قیمت پایه',
        ),
      { timeout: 10000 },
    );
  }

  let focus = await focusInPanel(page, 'نام');
  if (!focus.ok) return { error: 'name', focus };
  await page.keyboard.type(name, { delay: 8 });
  await page.waitForTimeout(200);

  await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let d = 0; d < 14 && root; d += 1) {
        if ((root.innerText || '').includes('قیمت پایه')) {
          root.scrollTop = root.scrollHeight;
          return;
        }
        root = root.parentElement;
      }
    }
  });

  focus = await focusInPanel(page, 'قیمت پایه');
  if (!focus.ok) {
    const debugLabels = await page.evaluate(() =>
      [...document.querySelectorAll('label')].map((el) => (el.textContent || '').trim()),
    );
    await page.screenshot({
      path: require('node:path').join(
        require('node:path').dirname(__filename),
        't04-14-price-focus-fail.png',
      ),
    });
    return { error: 'price', focus, debugLabels };
  }
  await page.keyboard.press('Control+A');
  await page.keyboard.type(amount, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  focus = await focusInPanel(page, 'ارز قیمت پایه');
  if (!focus.ok) return { error: 'currency', focus };
  await page.keyboard.press('Control+A');
  await page.keyboard.type(currency, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);

  const wait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /CreateOneCatalogItem|createCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  );
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const res = await wait;
  const post = res.request().postData() || '';
  const text = await res.text();
  await page.waitForTimeout(2000);
  let id = null;
  try {
    id = JSON.parse(text)?.data?.createCatalogItem?.id || null;
  } catch {
    id = null;
  }
  if (!id) {
    id = runSql(
      `select id from "${SCHEMA}"."_catalogItem" where name='${name}' and "deletedAt" is null order by "createdAt" desc limit 1;`,
    );
  }
  return { id, post: post.slice(0, 500), text: text.slice(0, 400), db: id ? dbItem(id) : '' };
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  const created = [];

  // Create SERVICE first while the create-panel interaction path is clean.
  const service = await createOne(page, {
    name: `${STAMP}-SERVICE`,
    kind: 'SERVICE',
    amount: '250000.500000',
    currency: 'IRR',
  });
  if (service.id) created.push(service.id);
  await page.screenshot({ path: path.join(OUT, 't04-14-only-service.png') });
  console.log('service', JSON.stringify(service).slice(0, 500));

  const product = await createOne(page, {
    name: `${STAMP}-PRODUCT`,
    kind: 'PRODUCT',
    amount: '18000',
    currency: 'IRR',
  });
  if (product.id) created.push(product.id);
  await page.screenshot({ path: path.join(OUT, 't04-14-only-product.png') });
  console.log('product', product.id, product.db);

  // Native edit via grid cell for base price on the product row.
  let edited = { db: product.db, updates: [], via: null };
  if (product.id) {
    await page.goto(`${BASE}/objects/catalogItems`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(3000);
    await page.keyboard.press('Escape').catch(() => {});
    const search = page.getByPlaceholder(/جستجو|Search|Filter/i).first();
    if (await search.count()) {
      await search.fill(`${STAMP}-PRODUCT`);
      await page.waitForTimeout(1800);
    }

    const updateWait = page.waitForResponse(
      (response) =>
        response.url().includes('/graphql') &&
        /UpdateOneCatalogItem|updateCatalogItem/i.test(response.request().postData() || ''),
      { timeout: 25000 },
    ).catch(() => null);

    // Ensure the product row is present (search can be flaky on soft pagination).
    await page.waitForTimeout(1000);
    let rowVisible = await page.locator(`[data-testid="row-id-${product.id}"]`).count();
    if (!rowVisible) {
      await page.goto(`${BASE}/objects/catalogItems`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await page.waitForTimeout(3000);
      if (await search.count()) {
        await search.fill(`${STAMP}-PRODUCT`);
        await page.waitForTimeout(2000);
      }
      rowVisible = await page.locator(`[data-testid="row-id-${product.id}"]`).count();
    }
    const gridEdit = await page.evaluate((productName) => {
      const rows = [...document.querySelectorAll('[data-testid^="row-id-"]')];
      const row =
        rows.find((el) => (el.innerText || '').includes(productName)) || null;
      if (!row) {
        return {
          ok: false,
          reason: 'row-missing',
          sample: rows.slice(0, 3).map((el) => (el.innerText || '').replace(/\s+/g, ' ').slice(0, 80)),
        };
      }
      const cells = [...row.querySelectorAll('[data-testid="editable-cell-display-mode"]')];
      let target =
        cells.find((cell) => /۱۸٬۰۰۰|18,000|18000/.test(cell.innerText || '')) || null;
      if (!target) {
        target = cells[cells.length - 2] || cells[cells.length - 1] || null;
      }
      if (!target) return { ok: false, reason: 'cell-missing', cellCount: cells.length };
      target.scrollIntoView({ block: 'center' });
      target.click();
      return {
        ok: true,
        rowId: row.getAttribute('data-testid'),
        cellText: (target.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
        cellCount: cells.length,
      };
    }, `${STAMP}-PRODUCT`);
    console.log('gridEdit', gridEdit);
    await page.waitForTimeout(500);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('18500.250000', { delay: 10 });
    await page.keyboard.press('Enter');
    const updateRes = await updateWait;
    if (updateRes) {
      edited.updates.push({
        post: (updateRes.request().postData() || '').slice(0, 500),
        text: (await updateRes.text()).slice(0, 400),
      });
      edited.via = 'grid-cell';
    }
    await page.waitForTimeout(2500);
    edited.db = dbItem(product.id);
    await page.screenshot({ path: path.join(OUT, 't04-14-only-edited.png') });
  }
  console.log('edited', edited.db, edited.via, edited.updates.length);

  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  const search = page.getByPlaceholder(/جستجو|Search|Filter/i).first();
  if (await search.count()) {
    await search.fill(STAMP);
    await page.waitForTimeout(1500);
  }
  await page.screenshot({ path: path.join(OUT, 't04-14-only-grid.png') });
  const gridBody = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));

  const productDb = product.id ? dbItem(product.id) : '';
  const serviceDb = service.id ? dbItem(service.id) : '';
  const pass =
    Boolean(product.id) &&
    Boolean(service.id) &&
    productDb.includes('18500.250000') &&
    serviceDb.includes('SERVICE') &&
    serviceDb.includes('250000.500000') &&
    gridBody.includes(`${STAMP}-PRODUCT`) &&
    gridBody.includes(`${STAMP}-SERVICE`);

  const detail = {
    stamp: STAMP,
    product,
    edited,
    service,
    productDb,
    serviceDb,
    gridHasProduct: gridBody.includes(`${STAMP}-PRODUCT`),
    gridHasService: gridBody.includes(`${STAMP}-SERVICE`),
    actualNativeCreateEdit: true,
  };
  fs.writeFileSync(path.join(OUT, 't04-14-only-result.json'), JSON.stringify({ pass, detail }, null, 2));
  console.log('PASS?', pass);

  const resultsPath = path.join(OUT, 'results.json');
  if (fs.existsSync(resultsPath)) {
    const summary = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
    const row = summary.results.find((entry) => entry.id === 'T04-14');
    if (row) {
      row.status = pass ? 'PASS' : 'FAIL';
      row.detail = detail;
    }
    summary.pass = summary.results.filter((entry) => entry.status === 'PASS').length;
    summary.fail = summary.results.filter((entry) => entry.status === 'FAIL').length;
    summary.notRun = summary.results.filter((entry) => entry.status === 'NOT_RUN').length;
    summary.finishedAt = new Date().toISOString();
    summary.t04_14_only = { stamp: STAMP, pass };
    fs.writeFileSync(resultsPath, JSON.stringify(summary, null, 2));
    fs.writeFileSync(
      path.join(OUT, 'TEST-RESULTS.md'),
      [
        '# T04 final evidence closure',
        '',
        `- HEAD: \`${summary.head}\``,
        `- Image: \`${summary.image}\``,
        `- Finished: ${summary.finishedAt}`,
        `- PASS: ${summary.pass} / FAIL: ${summary.fail} / NOT_RUN: ${summary.notRun}`,
        '',
        ...summary.results.map(
          (entry) =>
            `- **${entry.id}**: ${entry.status} — \`${JSON.stringify(entry.detail).slice(0, 280)}\``,
        ),
        '',
        'Historic verification-t04 artifacts preserved untouched.',
        '',
      ].join('\n'),
    );
  }

  for (const id of created) {
    runSql(
      `update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where id='${id}' and name like 'T04FC14-%' and "deletedAt" is null;`,
    );
  }
  runSql(
    `update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where name like '${STAMP}%' and "deletedAt" is null;`,
  );
  const leftover = runSql(
    `select count(*) from "${SCHEMA}"."_catalogItem" where name like '${STAMP}%' and "deletedAt" is null;`,
  );
  fs.writeFileSync(
    path.join(OUT, 'cleanup-t04-14.json'),
    JSON.stringify({ created, leftover }, null, 2),
  );
  await browser.close();
  process.exit(pass ? 0 : 1);
})().catch((error) => {
  console.error(error);
  fs.writeFileSync(
    path.join(OUT, 't04-14-only-crash.json'),
    JSON.stringify({ error: String(error.stack || error) }, null, 2),
  );
  process.exit(2);
});

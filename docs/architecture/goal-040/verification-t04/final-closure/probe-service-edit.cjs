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
const STAMP = `T04FC-SE-${Date.now()}`;

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `t04fc-${Date.now()}.sql`);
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

const focusFieldByExactLabel = async (page, labelText) =>
  page.evaluate((label) => {
    const nodes = [...document.querySelectorAll('div, span, label, p')];
    const matches = nodes.filter((el) => (el.textContent || '').trim() === label);
    for (const match of matches.reverse()) {
      let root = match.parentElement;
      for (let depth = 0; depth < 6 && root; depth += 1) {
        const editable = root.querySelector(
          'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
        );
        if (editable) {
          editable.scrollIntoView({ block: 'center' });
          editable.click();
          editable.focus();
          return { ok: true };
        }
        root = root.parentElement;
      }
    }
    return { ok: false };
  }, labelText);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();

  // Create SERVICE
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1500);

  await focusFieldByExactLabel(page, 'نام');
  await page.keyboard.type(`${STAMP}-SERVICE`, { delay: 10 });
  await page.keyboard.press('Tab');

  // Open kind select
  const kindClicked = await page.evaluate(() => {
    const label = [...document.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'نوع کالا / خدمت',
    );
    let root = label?.parentElement;
    for (let i = 0; i < 6 && root; i += 1) {
      const control =
        root.querySelector('[role="combobox"], button, [aria-haspopup="listbox"], select') ||
        root.querySelector('[contenteditable="true"], [role="textbox"]');
      if (control) {
        control.click();
        return { ok: true, tag: control.tagName, role: control.getAttribute('role') };
      }
      root = root.parentElement;
    }
    return { ok: false };
  });
  console.log('kindClicked', kindClicked);
  await page.waitForTimeout(500);
  // Prefer listbox option
  const options = await page.evaluate(() =>
    [...document.querySelectorAll('[role="option"], li, button, div')]
      .map((el) => (el.innerText || '').trim())
      .filter((text) => text === 'خدمت' || text === 'کالا')
      .slice(0, 10),
  );
  console.log('options', options);
  const serviceOpt = page.getByRole('option', { name: 'خدمت' }).first();
  if (await serviceOpt.count()) {
    await serviceOpt.click({ timeout: 5000 });
  } else {
    await page.getByText('خدمت', { exact: true }).last().click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(400);

  await page.evaluate(() => {
    const title = [...document.querySelectorAll('div, span')].find(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    const panel = title?.closest('aside, [role="dialog"], div');
    if (panel) panel.scrollTop = panel.scrollHeight;
  });
  await focusFieldByExactLabel(page, 'قیمت پایه');
  await page.keyboard.type('250000.500000', { delay: 8 });
  await page.keyboard.press('Tab');
  await focusFieldByExactLabel(page, 'ارز قیمت پایه');
  await page.keyboard.type('IRR', { delay: 8 });
  await page.keyboard.press('Tab');
  await page.screenshot({ path: path.join(OUT, 'probe-service-before-create.png') });

  const createWait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const createRes = await createWait;
  const createText = createRes ? await createRes.text() : '';
  await page.waitForTimeout(2500);
  let serviceId =
    (() => {
      try {
        return JSON.parse(createText)?.data?.createCatalogItem?.id || null;
      } catch {
        return null;
      }
    })() ||
    runSql(
      `select id from "${SCHEMA}"."_catalogItem" where name='${STAMP}-SERVICE' and "deletedAt" is null order by "createdAt" desc limit 1;`,
    );
  const serviceDb = serviceId
    ? runSql(
        `select id || '|' || name || '|' || kind::text || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>') from "${SCHEMA}"."_catalogItem" where id='${serviceId}';`,
      )
    : '';
  console.log('service', serviceId, serviceDb);
  await page.screenshot({ path: path.join(OUT, 'probe-service-created.png') });

  // Create product then edit
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1200);
  await focusFieldByExactLabel(page, 'نام');
  await page.keyboard.type(`${STAMP}-PRODUCT`, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.evaluate(() => {
    const title = [...document.querySelectorAll('div, span')].find(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    const panel = title?.closest('aside, [role="dialog"], div');
    if (panel) panel.scrollTop = panel.scrollHeight;
  });
  await focusFieldByExactLabel(page, 'قیمت پایه');
  await page.keyboard.type('18000', { delay: 8 });
  await page.keyboard.press('Tab');
  await focusFieldByExactLabel(page, 'ارز قیمت پایه');
  await page.keyboard.type('IRR', { delay: 8 });
  await page.keyboard.press('Tab');
  const createWait2 = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  await createWait2;
  await page.waitForTimeout(2500);
  const productId = runSql(
    `select id from "${SCHEMA}"."_catalogItem" where name='${STAMP}-PRODUCT' and "deletedAt" is null order by "createdAt" desc limit 1;`,
  );
  console.log('productId', productId);

  // Edit on record show
  await page.goto(`${BASE}/object/catalogItem/${productId}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await page.evaluate(() => {
    const label = [...document.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'قیمت پایه',
    );
    label?.scrollIntoView({ block: 'center' });
  });
  const updateWait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /updateCatalogItem|UpdateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);
  await focusFieldByExactLabel(page, 'قیمت پایه');
  await page.waitForTimeout(200);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('18500.250000', { delay: 10 });
  await page.keyboard.press('Enter');
  const updateRes = await updateWait;
  const updateText = updateRes ? await updateRes.text() : '';
  await page.waitForTimeout(2500);
  const productDb = runSql(
    `select id || '|' || name || '|' || coalesce("basePriceExact",'<NULL>') from "${SCHEMA}"."_catalogItem" where id='${productId}';`,
  );
  await page.screenshot({ path: path.join(OUT, 'probe-product-edited.png') });
  const result = { stamp: STAMP, serviceId, serviceDb, productId, productDb, updateText: updateText.slice(0, 500) };
  fs.writeFileSync(path.join(OUT, 'probe-service-edit.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));

  // cleanup
  runSql(
    `update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where name like '${STAMP}%' and "deletedAt" is null;`,
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

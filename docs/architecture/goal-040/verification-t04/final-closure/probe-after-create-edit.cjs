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
const STAMP = `T04FC-ED-${Date.now()}`;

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

const focusInCreatePanel = async (page, label) =>
  page.evaluate((labelText) => {
    const titles = [...document.querySelectorAll('div, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let d = 0; d < 14 && root; d += 1) {
        if ((root.innerText || '').includes('قیمت پایه') && (root.innerText || '').includes('نام')) {
          panel = root;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
    const labelEl = [...(panel || document).querySelectorAll('label')].find(
      (el) => (el.textContent || '').trim() === labelText,
    );
    const row = labelEl?.closest('div.s3vis2j') || labelEl?.parentElement;
    const editable = row?.querySelector('[contenteditable="true"], input, textarea, [role="textbox"]');
    if (!editable) return { ok: false };
    editable.scrollIntoView({ block: 'center' });
    editable.click();
    editable.focus();
    return { ok: true };
  }, label);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1200);
  await focusInCreatePanel(page, 'نام');
  await page.keyboard.type(`${STAMP}-PRODUCT`, { delay: 8 });
  await page.keyboard.press('Tab');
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
  await focusInCreatePanel(page, 'قیمت پایه');
  await page.keyboard.type('18000', { delay: 8 });
  await page.keyboard.press('Tab');
  await focusInCreatePanel(page, 'ارز قیمت پایه');
  await page.keyboard.type('IRR', { delay: 8 });
  await page.keyboard.press('Tab');
  const wait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  );
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const res = await wait;
  const id = JSON.parse(await res.text()).data.createCatalogItem.id;
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(OUT, 'probe-after-create.png') });

  const labelsAfter = await page.evaluate(() => ({
    url: location.href,
    labels: [...document.querySelectorAll('label')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) => /نام|قیمت|ارز|نوع/.test(text))
      .slice(0, 30),
    hasBase: (document.body.innerText || '').includes('قیمت پایه'),
    bodySlice: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
  }));
  console.log(JSON.stringify(labelsAfter, null, 2));

  // Try edit using any label قیمت پایه on page
  const updateWait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /updateCatalogItem|UpdateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);
  const clicked = await page.evaluate(() => {
    const labelEl = [...document.querySelectorAll('label')].find(
      (el) => (el.textContent || '').trim() === 'قیمت پایه',
    );
    if (labelEl) {
      const row = labelEl.closest('div.s3vis2j') || labelEl.parentElement;
      const editable = row?.querySelector('[contenteditable="true"], [role="textbox"], input');
      if (editable) {
        editable.click();
        editable.focus();
        return { via: 'label-editable' };
      }
    }
    // Fallback: click text node showing ۱۸٬۰۰۰ or 18,000 near قیمت پایه
    const all = [...document.querySelectorAll('div, span')];
    const amount = all.find((el) => /^(۱۸٬۰۰۰|18,000|18000)$/.test((el.textContent || '').trim()));
    if (amount) {
      amount.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      amount.click();
      return { via: 'amount-text', text: amount.textContent.trim() };
    }
    return { via: 'none' };
  });
  console.log('clicked', clicked);
  await page.waitForTimeout(300);
  await page.keyboard.press('Control+A');
  await page.keyboard.type('18500.250000', { delay: 10 });
  await page.keyboard.press('Enter');
  const updateRes = await updateWait;
  const updateText = updateRes ? await updateRes.text() : '';
  await page.waitForTimeout(2000);
  const db = runSql(
    `select id || '|' || name || '|' || coalesce("basePriceExact",'<NULL>') from "${SCHEMA}"."_catalogItem" where id='${id}';`,
  );
  console.log({ db, updateText: updateText.slice(0, 300) });
  await page.screenshot({ path: path.join(OUT, 'probe-after-edit.png') });

  // Service create fresh
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1200);
  const panel = page
    .locator('div')
    .filter({ hasText: 'کالا / خدمت جدید' })
    .filter({ hasText: 'قیمت پایه' })
    .last();
  await panel.locator('[aria-haspopup="true"][role="button"]').filter({ hasText: /کالا|خدمت/ }).first().click();
  await page.waitForTimeout(400);
  await page.getByRole('option', { name: 'خدمت' }).click();
  await page.waitForTimeout(300);
  const labelsService = await page.evaluate(() =>
    [...document.querySelectorAll('label')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) => /نام|قیمت|ارز|نوع/.test(text)),
  );
  console.log('labelsService', labelsService);
  await focusInCreatePanel(page, 'نام');
  await page.keyboard.type(`${STAMP}-SERVICE`, { delay: 8 });
  await page.keyboard.press('Tab');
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
  const priceFocus = await focusInCreatePanel(page, 'قیمت پایه');
  console.log('servicePriceFocus', priceFocus);
  if (priceFocus.ok) {
    await page.keyboard.type('250000.500000', { delay: 8 });
    await page.keyboard.press('Tab');
    await focusInCreatePanel(page, 'ارز قیمت پایه');
    await page.keyboard.type('IRR', { delay: 8 });
    await page.keyboard.press('Tab');
    const wait2 = page.waitForResponse(
      (response) =>
        response.url().includes('/graphql') &&
        /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
      { timeout: 20000 },
    );
    await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
    const res2 = await wait2;
    const post2 = res2.request().postData() || '';
    await page.waitForTimeout(2000);
    const db2 = runSql(
      `select id || '|' || name || '|' || kind::text || '|' || coalesce("basePriceExact",'<NULL>')
         from "${SCHEMA}"."_catalogItem" where name='${STAMP}-SERVICE' and "deletedAt" is null;`,
    );
    console.log({ post2: post2.slice(0, 350), db2 });
  }
  await page.screenshot({ path: path.join(OUT, 'probe-service-final.png') });
  runSql(`update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where name like '${STAMP}%' and "deletedAt" is null;`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const runSql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: sql, encoding: 'utf8' },
  ).trim();

(async () => {
  // Ensure active USD currency for create
  const currencyId = runSql('select gen_random_uuid();');
  runSql(`insert into "${SCHEMA}"."_quotationCurrency"
    (id, name, code, "isActive", "isDefault", "createdAt", "updatedAt", position,
     "createdBySource", "createdByName", "createdByContext",
     "updatedBySource", "updatedByName", "updatedByContext")
   values ('${currencyId}', 'PROBE-USD', 'USD', true, false, now(), now(), 95,
     'MANUAL', 'PROBE', '{}', 'MANUAL', 'PROBE', '{}');`);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-pilot-a-auth.json'),
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3001/', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  const stamp = `PROBE-${Date.now()}`;
  const create = await page.evaluate(async (payload) => {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: payload }),
    });
    return JSON.parse(await res.text());
  }, `mutation { createPriceList(data:{ name: "${stamp}", code: "${stamp}", currencyCode: "USD", isActive: true, isDefault: false }) { id name } }`);
  const listId = create?.data?.createPriceList?.id;
  const item = await page.evaluate(async (payload) => {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: payload }),
    });
    return JSON.parse(await res.text());
  }, `mutation { createCatalogItem(data:{ name: "${stamp}-item", sku: "AB-120/7", kind: PRODUCT, isActive: true }) { id } }`);
  const itemId = item?.data?.createCatalogItem?.id;
  const save = await page.evaluate(async (body) => {
    const res = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    return JSON.parse(await res.text());
  }, {
    action: 'price-list-member-save',
    priceListId: listId,
    priceId: null,
    itemId,
    unitPriceExact: '12.345678',
    validFrom: '2026-03-21',
    validTo: '2026-03-21',
  });
  console.log({ listId, itemId, save });

  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction((label) => (document.body?.innerText || '').includes(label), stamp, {
    timeout: 90000,
  });
  const label = page.getByText(stamp).first();
  const box = await label.boundingBox();
  await page.mouse.click(box.x + box.width + 20, box.y + box.height / 2);
  await page.waitForTimeout(800);
  const handles = page.locator('text=مدیریت قیمت‌ها');
  for (let i = 0; i < (await handles.count()); i++) {
    const handle = handles.nth(i);
    const bounds = await handle.boundingBox();
    if (!bounds || bounds.y < 0) continue;
    await handle.click();
    break;
  }
  await page.getByTestId('price-list-members-panel').waitFor({ state: 'visible', timeout: 30000 });
  await page.getByTestId('price-list-members-panel').getByRole('button', { name: 'افزودن کالا / خدمت' }).click();
  await page.getByTestId('price-list-candidate-picker').waitFor({ state: 'visible' });
  await page.getByTestId('price-list-candidate-picker').getByLabel('جستجوی کالا یا کد').fill('AB-120/7');
  await page.getByTestId('price-list-candidate-picker').getByLabel('جستجوی کالا یا کد').press('Enter');
  await page.waitForTimeout(1500);
  await page.getByTestId('price-list-candidate-picker').getByRole('button', { name: 'انتخاب' }).first().click();
  await page.getByTestId('price-list-member-editor').waitFor({ state: 'visible', timeout: 15000 });
  const editorDom = await page.evaluate(() => {
    const editor = document.querySelector('[data-testid="price-list-member-editor"]');
    return {
      html: editor?.innerHTML?.slice(0, 2000),
      inputs: [...(editor?.querySelectorAll('input,textarea,button,div') || [])].map((el) => ({
        tag: el.tagName,
        type: el.getAttribute('type'),
        className: el.className,
        aria: el.getAttribute('aria-label'),
        title: el.getAttribute('title'),
        text: (el.textContent || '').trim().slice(0, 40),
      })),
    };
  });
  console.log(JSON.stringify(editorDom, null, 2));

  const amount = page.getByTestId('price-list-member-editor').getByLabel('مبلغ قیمت');
  await amount.click();
  await amount.fill('98.765432');
  await page.waitForTimeout(300);
  const amountValue = await amount.inputValue().catch(() => null);
  console.log('amountValue', amountValue);

  await page.getByTestId('price-list-member-editor').getByRole('button', { name: 'ذخیره قیمت' }).click();
  await page.waitForTimeout(2500);
  const alert = await page.getByTestId('price-list-members-panel').locator('[role="alert"]').innerText().catch(() => null);
  console.log('alert', alert);
  const members = await page.evaluate(async (id) => {
    const res = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'price-list-members-page', priceListId: id, page: 1 }),
    });
    return JSON.parse(await res.text());
  }, listId);
  console.log('members', JSON.stringify(members, null, 2));

  // cleanup
  runSql(`update "${SCHEMA}"."_price" set "deletedAt"=now() where "priceListId"='${listId}' and "deletedAt" is null;`);
  runSql(`update "${SCHEMA}"."_priceList" set "deletedAt"=now() where id='${listId}';`);
  runSql(`update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where id='${itemId}';`);
  runSql(`update "${SCHEMA}"."_quotationCurrency" set "deletedAt"=now() where id='${currencyId}';`);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

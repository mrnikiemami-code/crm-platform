// T08 combined close: native catalog accounting tab + isolated publication. SQL is read-only except stale fixture restore.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-t08-close', 'browser-' + stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const limitedState = process.env.CRM129_LIMITED_AUTH_STATE || path.join(os.tmpdir(), 'crm129-limited-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const irrDefaultId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const product1001 = '50f21a87-9a59-47be-9b48-2da9a47cce8f';
const product1003 = '44fb2db9-c19a-55e9-8420-0c67ce8b2b22';
const service1020 = 'fd0ab3ef-d41c-5ab5-8627-313b0e406c91';
const productSku = 'R02F-1797256542955';
const productId = '2a237045-c683-4036-83a3-8f835274913f';
const sentId = 'f06aab96-f5ed-4948-988b-03b96b7be316';
const results = {};

fs.mkdirSync(out, { recursive: true });

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();
const wait = async (fn, message, timeout = 45000) => {
  const end = Date.now() + timeout;
  do {
    const result = await fn();
    if (result) return result;
    await new Promise((r) => setTimeout(r, 300));
  } while (Date.now() < end);
  throw Error(message);
};
const fa = (v) => String(v).replace(/\d/g, (x) => '۰۱۲۳۴۵۶۷۸۹'[Number(x)]);
const pass = (id, detail) => {
  results[id] = { status: 'PASS', detail };
  console.log('PASS', id);
};
const run = async (id, fn) => {
  try {
    pass(id, await fn());
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.message || error) };
    console.error('FAIL', id, error);
    throw error;
  }
};
const rest = async (token, body) => {
  const response = await fetch(API + '/rest/quotation/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
};

(async () => {
  assert.ok(fs.existsSync(state), 'admin auth state required');
  const irrHashBefore = sql(
    `select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber")) from "${schema}"."_priceListVersion" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );
  const mappingBefore = sql(
    `select md5(coalesce("financialSettings"::text,'')) from "${schema}"."_accountingConnection" where id='0f547f61-30fb-4c76-8814-1e0980c0b71d'`,
  );
  const sentSealBefore = sql(
    `select md5(coalesce("totalExact"::text,'')||'|'||coalesce("selectedPriceListId"::text,'')||'|'||status||'|'||coalesce("quotationNumberLabel",'')) from "${schema}"."_quotation" where id='${sentId}'`,
  );
  const otherItem = sql(
    `select count(*) from "workspace_cdf5hcf9jhvle5ny43t2hpkxx"."_catalogItem" where id='${product1001}'`,
  );
  assert.equal(otherItem, '0');

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });
  const context = await browser.newContext({
    storageState: state,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  const shot = async (name) => page.screenshot({ path: path.join(out, name + '.png'), fullPage: false });

  const openAccounting = async (itemId) => {
    await page.goto(BASE + '/object/catalogItem/' + itemId, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const tab = page.locator('button, a').filter({ hasText: /^اطلاعات حسابداری$/ }).filter({ visible: true }).first();
    await tab.waitFor({ state: 'visible', timeout: 60000 });
    await tab.click();
    await wait(async () => /اطلاعات حسابداری کالا|دسترسی کافی ندارید|خوانده نشد/.test(await page.locator('body').innerText()), 'accounting panel', 60000);
  };

  try {
    await run('accounting-tab-1001', async () => {
      await openAccounting(product1001);
      const body = await page.locator('body').innerText();
      assert.match(body, /اطلاعات حسابداری کالا/);
      assert.match(body, /1001/);
      await page.getByRole('button', { name: 'دریافت موجودی' }).click();
      await wait(async () => /انبار مرکزی/.test(await page.locator('body').innerText()) && /انبار دوم/.test(await page.locator('body').innerText()), 'warehouses');
      const text = await page.locator('body').innerText();
      assert.match(text, /انبار مرکزی \(آزمایشی\)/);
      assert.match(text, /انبار دوم \(آزمایشی\)/);
      assert.match(text, /۰|0/);
      assert.match(text, /۱۲|12/);
      assert.equal(/serial|purchasePrice|secret/i.test(text), false);
      await shot('accounting-1001');
      const persisted = sql(
        `select "observationJson" from "${schema}"."_accountingItemLink" where "itemId"='${product1001}' and "deletedAt" is null`,
      );
      const parsed = JSON.parse(persisted);
      assert.equal(parsed.verifiedInventory.externalItemId, '1001');
      assert.equal(parsed.verifiedInventory.inventory.stores[0].quantity, 0);
      assert.equal(parsed.verifiedInventory.inventory.stores[1].quantity, 12);
      return { capturedAt: parsed.verifiedInventory.inventory.capturedAt };
    });

    await run('accounting-tab-1003-unavailable', async () => {
      await openAccounting(product1003);
      await page.getByRole('button', { name: 'دریافت موجودی' }).click();
      await wait(async () => {
        const text = await page.locator('body').innerText();
        return /دریافت ناقص/.test(text) && /انبار مرکزی \(آزمایشی\)/.test(text) && /انبار دوم \(آزمایشی\)/.test(text);
      }, 'partial stock table');
      const text = await page.locator('body').innerText();
      assert.match(text, /انبار مرکزی \(آزمایشی\)[\s\S]*نامشخص/);
      assert.match(text, /انبار دوم \(آزمایشی\)[\s\S]*(۴|4)/);
      await shot('accounting-1003');
      return { excerpt: text.slice(text.indexOf('موجودی به تفکیک انبار'), text.indexOf('موجودی به تفکیک انبار') + 280) };
    });

    await run('accounting-tab-service', async () => {
      await openAccounting(service1020);
      await wait(async () => /موجودی انبار برای خدمت کاربرد ندارد/.test(await page.locator('body').innerText()), 'service copy');
      const buttons = await page.getByRole('button', { name: 'دریافت موجودی' }).count();
      assert.equal(buttons, 0);
      await shot('accounting-service');
      return { stockButton: buttons };
    });

    await run('stale-observation', async () => {
      const original = sql(
        `select "observationJson" from "${schema}"."_accountingItemLink" where "itemId"='${product1001}' and "deletedAt" is null`,
      );
      const parsed = JSON.parse(original);
      const staleAt = new Date(Date.now() - 16 * 60_000).toISOString();
      parsed.verifiedInventory.inventory.capturedAt = staleAt;
      const staleJson = JSON.stringify(parsed).replace(/'/g, "''");
      sql(
        `update "${schema}"."_accountingItemLink" set "observationJson"='${staleJson}' where "itemId"='${product1001}' and "deletedAt" is null`,
      );
      const stored = sql(
        `select "observationJson" from "${schema}"."_accountingItemLink" where "itemId"='${product1001}' and "deletedAt" is null`,
      );
      assert.match(stored, new RegExp(staleAt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      await openAccounting(product1001);
      await wait(async () => {
        const text = await page.locator('body').innerText();
        const start = text.indexOf('موجودی به تفکیک انبار');
        if (start < 0) return false;
        const inventory = text.slice(start, start + 280);
        return /زمان دریافت:/.test(inventory) && /قدیمی/.test(inventory);
      }, 'stale inventory timestamp');
      const staleText = await page.locator('body').innerText();
      const inventorySlice = staleText.slice(staleText.indexOf('موجودی به تفکیک انبار'), staleText.indexOf('موجودی به تفکیک انبار') + 280);
      assert.match(inventorySlice, /قدیمی/);
      assert.equal(/تازه/.test(inventorySlice), false);
      await shot('accounting-stale');
      const restored = original.replace(/'/g, "''");
      sql(
        `update "${schema}"."_accountingItemLink" set "observationJson"='${restored}' where "itemId"='${product1001}' and "deletedAt" is null`,
      );
      return { staleAt };
    });

    if (fs.existsSync(limitedState)) {
      await run('limited-browser-denied', async () => {
        const limited = await browser.newContext({
          storageState: limitedState,
          locale: 'fa-IR',
          viewport: { width: 1440, height: 900 },
        });
        const limitedPage = await limited.newPage();
        await limitedPage.goto(BASE + '/object/catalogItem/' + product1001, { waitUntil: 'domcontentloaded', timeout: 120000 });
        const tab = limitedPage.locator('button, a').filter({ hasText: /^اطلاعات حسابداری$/ }).filter({ visible: true }).first();
        await tab.waitFor({ state: 'visible', timeout: 60000 });
        await tab.click();
        await wait(async () => /دسترسی کافی ندارید|خوانده نشد/.test(await limitedPage.locator('body').innerText()), 'limited accounting denial', 60000);
        const text = await limitedPage.locator('body').innerText();
        await limitedPage.screenshot({ path: path.join(out, 'limited-accounting.png') });
        await limited.close();
        assert.match(text, /دسترسی کافی ندارید|خوانده نشد/);
        assert.equal(/انبار مرکزی/.test(text), false);
        return { excerpt: text.slice(0, 240) };
      });
    } else {
      results['limited-browser-denied'] = { status: 'FAIL', error: 'limited auth state missing' };
    }

    const listName = 'T08-CLOSE-' + stamp;
    const listCode = stamp.slice(-10);
    await run('isolated-create-publish', async () => {
      await page.goto(BASE + '/objects/priceLists', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await wait(async () => /فهرست قیمت جدید/.test(await page.locator('body').innerText()), 'list index');
      await page.getByRole('button', { name: /فهرست قیمت جدید/ }).filter({ hasText: /\S/ }).first().click();
      const form = page.getByTestId('record-creation-form');
      await form.waitFor({ state: 'visible' });
      const field = async (label) => {
        const heading = form.getByText(label, { exact: true }).first();
        await heading.waitFor({ state: 'visible' });
        return heading.locator('..').locator('input:not([type=hidden]),[contenteditable=true]').first();
      };
      await (await field('نام')).fill(listName);
      await (await field('کد فهرست')).fill(fa(listCode));
      await form.getByText('ریال ایران', { exact: true }).waitFor({ state: 'visible' });
      await page.getByTestId('record-creation-form-create-button').click();
      const listId = await wait(() => {
        const row = sql(
          `select id from "${schema}"."_priceList" where name='${listName.replace(/'/g, "''")}' and "deletedAt" is null limit 1`,
        );
        return /^[0-9a-f-]{36}$/i.test(row) ? row : null;
      }, 'isolated list not persisted');
      await page.goto(BASE + '/object/priceList/' + listId, { waitUntil: 'domcontentloaded', timeout: 120000 });
      const manage = page.locator('button').filter({ hasText: 'مدیریت قیمت‌ها' }).filter({ visible: true });
      if (await manage.count()) await manage.first().click();
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel.waitFor({ state: 'visible', timeout: 60000 });
      const add = panel.getByRole('button', { name: /افزودن کالاها و خدمات/ });
      if (!(await add.isVisible().catch(() => false))) {
        await panel.getByRole('button', { name: '＋ نسخه جدید' }).click();
        await panel.getByRole('button', { name: 'ایجاد پیش‌نویس' }).click();
        await add.waitFor({ state: 'visible', timeout: 60000 });
      }
      await add.click();
      const picker = page.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible' });
      await picker.getByLabel(/جستجوی/).fill(productSku);
      const choice = picker.locator('tbody tr').filter({ hasText: productSku });
      await wait(async () => (await choice.count()) > 0, 'sku row');
      await choice.getByRole('checkbox').click();
      await picker.getByRole('button', { name: /افزودن موارد/ }).click();
      await picker.waitFor({ state: 'hidden' });
      const row = panel.getByTestId('price-list-member-rows').locator('.plm-member').filter({ hasText: productSku });
      await row.waitFor({ state: 'visible' });
      const input = row.getByRole('textbox').first();
      await input.click();
      await input.fill('2500');
      await input.blur();
      await panel.getByRole('button', { name: 'ذخیره قیمت‌ها' }).click();
      await panel.getByText('قیمت‌ها ذخیره شد').waitFor({ state: 'visible', timeout: 60000 });
      await panel.getByRole('button', { name: 'انتشار نسخه' }).click();
      await page.getByRole('button', { name: 'شروع اعتبار' }).click();
      await page.locator('[role=gridcell][aria-current="date"]').click();
      await shot('publish-dialog');
      await page.getByRole('button', { name: 'تأیید و انتشار' }).click();
      await wait(() => {
        const published = sql(
          `select count(*) from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and state='PUBLISHED' and "deletedAt" is null`,
        );
        return published === '1' ? published : null;
      }, 'publish not persisted');
      const identity = sql(`select id||'|'||code from "${schema}"."_priceList" where id='${listId}'`);
      assert.match(identity, new RegExp('^' + listId));
      await shot('isolated-published');
      return { listId, identity };
    });

    const listId = results['isolated-create-publish'].detail.listId;
    await run('copy-edit-second-publish', async () => {
      await page.goto(BASE + '/object/priceList/' + listId, { waitUntil: 'domcontentloaded', timeout: 120000 });
      const manage = page.locator('button').filter({ hasText: 'مدیریت قیمت‌ها' }).filter({ visible: true });
      if (await manage.count()) await manage.first().click();
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel.waitFor({ state: 'visible', timeout: 60000 });
      await panel.getByRole('button', { name: '＋ نسخه جدید' }).click();
      await panel.getByRole('button', { name: 'ایجاد پیش‌نویس' }).click();
      const row = panel.getByTestId('price-list-member-rows').locator('.plm-member').filter({ hasText: productSku });
      await row.waitFor({ state: 'visible', timeout: 60000 });
      const input = row.getByRole('textbox').first();
      await input.click();
      await input.fill('2600');
      await input.blur();
      await panel.getByRole('button', { name: 'ذخیره قیمت‌ها' }).click();
      await panel.getByText('قیمت‌ها ذخیره شد').waitFor({ state: 'visible', timeout: 60000 });
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const tomorrowDay = new Date(Date.now() + 86400000).toLocaleDateString('fa-IR', { day: 'numeric' });
      await panel.getByRole('button', { name: 'انتشار نسخه' }).click();
      await page.getByRole('button', { name: 'شروع اعتبار' }).click();
      await page.locator('[role=gridcell][aria-current="date"]').waitFor({ state: 'visible' });
      await page.locator('[role=gridcell]').filter({ hasText: new RegExp('^' + tomorrowDay + '$') }).click();
      const confirm = page.locator('label.choice').filter({ hasText: 'تغییر بازه اعتبار' }).locator('input[type=checkbox]');
      await confirm.waitFor({ state: 'visible', timeout: 15000 });
      await confirm.click({ force: true });
      await wait(async () => (await confirm.isChecked()) && (await page.getByRole('button', { name: 'تأیید و انتشار' }).isEnabled()), 'native publish still disabled');
      await shot('second-publish-dialog');
      await page.getByRole('button', { name: 'تأیید و انتشار' }).click();
      await wait(() => {
        const published = sql(
          `select count(*) from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and state='PUBLISHED' and "deletedAt" is null`,
        );
        return published === '2' ? published : null;
      }, 'second native publish not persisted');
      const versions = sql(
        `select "versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,'') from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and "deletedAt" is null order by "versionNumber"`,
      );
      const prices = sql(
        `select "unitPriceExact"||'|'||"priceListVersionId" from "${schema}"."_price" where "priceListId"='${listId}' and "deletedAt" is null order by "createdAt"`,
      );
      assert.equal(sql(`select id from "${schema}"."_priceList" where id='${listId}'`), listId);
      await shot('second-publish');
      return { versions, prices, tomorrow, native: true };
    });

    const token = await mint('pilot.a@local.test', 'PilotPass123!');
    await run('picker-today-and-overlap-duplicate', async () => {
      const todayPick = await rest(token, {
        action: 'catalog-picker-page',
        priceListId: listId,
        currencyCode: 'IRR',
        search: productSku,
        pageSize: 20,
      });
      assert.equal(todayPick.data.success, true, JSON.stringify(todayPick));
      const amount = JSON.stringify(todayPick.data);
      assert.match(amount, /2500/);
      const workspace = await rest(token, { action: 'price-list-workspace', priceListId: listId });
      const created = await rest(token, {
        action: 'price-list-version-create',
        priceListId: listId,
        copyFromVersionId: workspace.data.currentVersionId || null,
        mode: 'copy',
      });
      const draftId = created.data.currentVersionId || sql(
        `select id from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and state='DRAFT' and "deletedAt" is null`,
      );
      const again = await rest(token, { action: 'price-list-workspace', priceListId: listId, versionId: draftId });
      const expectedUpdatedAt = (again.data.versions || []).find((row) => row.id === draftId)?.updatedAt;
      const saved = await rest(token, {
        action: 'price-list-version-save',
        priceListId: listId,
        versionId: draftId,
        expectedUpdatedAt,
        rows: [{ itemId: productId, unitPriceExact: '2600' }],
      });
      assert.equal(saved.data.success, true, JSON.stringify(saved));
      const overlapResult = await rest(token, {
        action: 'price-list-version-publish',
        priceListId: listId,
        versionId: draftId,
        effectiveFrom: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        effectiveTo: null,
        confirmTransition: true,
      });
      assert.equal(overlapResult.data.success, false, JSON.stringify(overlapResult));
      assert.equal(overlapResult.data.code, 'PRICE_VERSION_OVERLAP', JSON.stringify(overlapResult));
      return { todayPick: todayPick.data.success, overlap: overlapResult.data };
    });

    await run('no-version-refusal', async () => {
      const futureName = listName + '-FUTURE';
      const futureCode = stamp.slice(-9) + '9';
      await page.goto(BASE + '/objects/priceLists', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.getByRole('button', { name: /فهرست قیمت جدید/ }).filter({ hasText: /\S/ }).first().click();
      const form = page.getByTestId('record-creation-form');
      await form.waitFor({ state: 'visible' });
      const field = async (label) => {
        const heading = form.getByText(label, { exact: true }).first();
        return heading.locator('..').locator('input:not([type=hidden]),[contenteditable=true]').first();
      };
      await (await field('نام')).fill(futureName);
      await (await field('کد فهرست')).fill(fa(futureCode));
      await page.getByTestId('record-creation-form-create-button').click();
      const futureId = await wait(() => {
        const row = sql(
          `select id from "${schema}"."_priceList" where name='${futureName.replace(/'/g, "''")}' and "deletedAt" is null limit 1`,
        );
        return /^[0-9a-f-]{36}$/i.test(row) ? row : null;
      }, 'future list');
      const created = await rest(token, { action: 'price-list-workspace', priceListId: futureId });
      assert.equal(created.data.success, true, JSON.stringify(created));
      let versionId = created.data.currentVersionId;
      if (!versionId) {
        const draft = await rest(token, {
          action: 'price-list-version-create',
          priceListId: futureId,
          copyFromVersionId: null,
          mode: 'empty',
        });
        versionId = draft.data.currentVersionId || sql(
          `select id from "${schema}"."_priceListVersion" where "priceListId"='${futureId}' and state='DRAFT' and "deletedAt" is null`,
        );
      }
      const workspace = await rest(token, { action: 'price-list-workspace', priceListId: futureId, versionId });
      const expectedUpdatedAt = (workspace.data.versions || []).find((row) => row.id === versionId)?.updatedAt;
      const saved = await rest(token, {
        action: 'price-list-version-save',
        priceListId: futureId,
        versionId,
        expectedUpdatedAt,
        rows: [{ itemId: productId, unitPriceExact: '2700' }],
      });
      assert.equal(saved.data.success, true, JSON.stringify(saved));
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const published = await rest(token, {
        action: 'price-list-version-publish',
        priceListId: futureId,
        versionId,
        effectiveFrom: tomorrow,
        effectiveTo: null,
        confirmTransition: true,
      });
      assert.equal(published.data.success, true, JSON.stringify(published));
      const pick = await rest(token, {
        action: 'catalog-picker-page',
        priceListId: futureId,
        currencyCode: 'IRR',
        search: productSku,
        pageSize: 20,
      });
      assert.equal(pick.data.success, false, JSON.stringify(pick));
      return { futureId, pick: pick.data };
    });

    await run('duplicate-price-refused', async () => {
      const workspace = await rest(token, { action: 'price-list-workspace', priceListId: listId });
      const draft = await rest(token, {
        action: 'price-list-version-create',
        priceListId: listId,
        copyFromVersionId: workspace.data.currentVersionId || null,
        mode: 'copy',
      });
      const versionId = draft.data.currentVersionId || sql(
        `select id from "${schema}"."_priceListVersion" where "priceListId"='${listId}' and state='DRAFT' and "deletedAt" is null`,
      );
      const again = await rest(token, { action: 'price-list-workspace', priceListId: listId, versionId });
      const expectedUpdatedAt = (again.data.versions || []).find((row) => row.id === versionId)?.updatedAt;
      const dup = await rest(token, {
        action: 'price-list-version-save',
        priceListId: listId,
        versionId,
        expectedUpdatedAt,
        rows: [
          { itemId: productId, unitPriceExact: '1' },
          { itemId: productId, unitPriceExact: '2' },
        ],
      });
      assert.equal(dup.data.success, false, JSON.stringify(dup));
      return { code: dup.data.code };
    });
  } finally {
    await browser.close();
  }

  const irrHashAfter = sql(
    `select md5(string_agg(id::text||'|'||"versionNumber"||'|'||state||'|'||coalesce("effectiveFrom"::text,'')||'|'||coalesce("effectiveTo"::text,''), ',' order by "versionNumber")) from "${schema}"."_priceListVersion" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );
  const mappingAfter = sql(
    `select md5(coalesce("financialSettings"::text,'')) from "${schema}"."_accountingConnection" where id='0f547f61-30fb-4c76-8814-1e0980c0b71d'`,
  );
  const sentSealAfter = sql(
    `select md5(coalesce("totalExact"::text,'')||'|'||coalesce("selectedPriceListId"::text,'')||'|'||status||'|'||coalesce("quotationNumberLabel",'')) from "${schema}"."_quotation" where id='${sentId}'`,
  );
  if (irrHashBefore === irrHashAfter) pass('irr-default-untouched', { irrHashAfter });
  else results['irr-default-untouched'] = { status: 'FAIL', error: irrHashBefore + ' -> ' + irrHashAfter };
  if (mappingBefore === mappingAfter) pass('mapping-preserved', { mappingAfter });
  else results['mapping-preserved'] = { status: 'FAIL', error: mappingBefore + ' -> ' + mappingAfter };
  if (sentSealBefore === sentSealAfter) pass('historical-sent-unchanged', { sentSealAfter });
  else results['historical-sent-unchanged'] = { status: 'FAIL', error: sentSealBefore + ' -> ' + sentSealAfter };

  const summary = {
    sha: git('rev-parse', 'HEAD'),
    stamp,
    results,
  };
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  const failed = Object.values(results).filter((row) => row.status !== 'PASS');
  console.log('BROWSER_GATE', failed.length ? 'FAIL' : 'PASS', out);
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

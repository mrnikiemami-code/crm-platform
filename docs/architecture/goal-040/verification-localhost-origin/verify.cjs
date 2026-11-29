// Goal 040 acceptance on the deployed Dev artifact, through the app origin.
// Every interaction is a real mouse press on the host document, because the
// front component runs in a worker and only receives host presses through the
// boundary bridge.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PREREQ_PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const STATE_PATH =
  process.env.CRM_STATE ??
  path.join(os.tmpdir(), `crm129-origin-auth-${CHANNEL}.json`);
const STAMP = `UX${Date.now().toString(36).toUpperCase()}`;

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', '|'],
    { input: query, encoding: 'utf8' },
  ).trim();

// Mutations travel worker -> host -> server, so the row state lands well after
// the click returns; poll the ledger instead of guessing a single sleep.
const waitForSql = async (query, expected, timeoutMs = 30000) => {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    last = sql(query);
    if (last === expected) return last;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return last;
};

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};
// The ledger renders Persian digits while Postgres keeps ASCII, so compare the
// two sides in the same alphabet before calling a name different.
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const asciiDigits = (value) =>
  value.replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)));

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  let guest = null;
  page.on('worker', (worker) => { guest = worker; });

  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    // The ledger scrolls, and a row below the fold has no on-screen centre to
    // press; bring the target into the viewport before reading its rect.
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(200);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const typeInto = async (locator, text) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      await press(locator);
      await page.keyboard.press('Control+A');
      await page.keyboard.type(text, { delay: 18 });
      await page.waitForTimeout(500);
      if ((await locator.inputValue()) === text) return true;
    }
    return false;
  };
  const workerAlive = async () => {
    if (!guest) return 'no-worker';
    try {
      return await Promise.race([
        guest.evaluate(() => 1 + 1),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
      ]);
    } catch {
      return 'HUNG';
    }
  };
  const alive = async (id) => {
    const value = await workerAlive();
    check(id, value !== 'HUNG' && value !== 'no-worker', `worker=${value}`);
  };
  const menuCount = () => page.locator('[role="menu"]').count();
  const dialogCount = () => page.locator('[role="dialog"]').count();
  const openRowMenuOn = async (locator) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      await press(locator);
      try {
        await page.locator('[role="menu"]').first().waitFor({ state: 'visible', timeout: 5000 });
        return;
      } catch {
        // A press that lands between hover paint and the bridged event is a no-op
        // in the guest; bring the row up again and retry rather than fail.
        await page.waitForTimeout(400);
      }
    }
    await page.locator('[role="menu"]').first().waitFor({ state: 'visible', timeout: 10000 });
  };
  const openTab = async (label) => {
    await press(page.getByRole('tab', { name: new RegExp(label) }).first());
    await page.waitForTimeout(3000);
  };
  const rowMenu = (rowSelector, name) =>
    page.locator(rowSelector, { hasText: name }).first().locator('button.fs-menu-trigger');
  const dismissByEscape = async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);
  };

  // ---- A. app origin ----
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);
  const rootUrl = new URL(page.url());
  check('origin.root-stays-on-app-origin', rootUrl.hostname === 'localhost', `landed on ${rootUrl.hostname}${rootUrl.pathname}`);
  check('origin.no-subdomain-hop', !rootUrl.hostname.endsWith('.localhost'), `hostname=${rootUrl.hostname}`);

  await page.goto(`${BASE}${PREREQ_PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(12000);
  const pageUrl = new URL(page.url());
  check('origin.direct-page-navigation', pageUrl.pathname === PREREQ_PAGE, `pathname=${pageUrl.pathname} host=${pageUrl.hostname}`);
  check('origin.worker-mounted', guest !== null, `worker=${guest ? 'yes' : 'no'}`);

  // ---- B. units ----
  await openTab('واحدهای اندازه');
  check('units.ledger-renders', (await page.locator('.ul-register').count()) === 1, 'ul-register present');
  await alive('units.worker-alive');

  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1300);
  check('units.dialog-opens', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);
  await dismissByEscape();
  check('units.dialog-closes-on-escape', (await dialogCount()) === 0, 'dialog dismissed');
  await alive('units.worker-alive-after-escape');

  const unitsBefore = Number(sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where "deletedAt" is null;`));
  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1200);
  const unitName = `کیلوگرم ${STAMP}`;
  const unitAccountingCode = `7${STAMP.replace(/[^0-9A-Z]/g, '').slice(-5)}`;
  check('units.name-typed', await typeInto(page.locator('#unit-name'), unitName), unitName);
  check('units.accounting-code-typed', await typeInto(page.locator('#unit-accounting-code'), unitAccountingCode), unitAccountingCode);
  await press(page.getByRole('button', { name: 'ایجاد' }).first());
  await page.waitForTimeout(3000);
  if ((await dialogCount()) === 1) {
    check('units.dialog-left-open-diagnostic', false, (await page.locator('[role="dialog"]').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  }
  check('units.dialog-closed-after-save', (await dialogCount()) === 0, 'dialog gone');
  const unitsAfter = Number(sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where "deletedAt" is null;`));
  const unitRow = sql(`select id, "accountingCode", "isActive" from "${SCHEMA}"."_quotationUnit" where name = '${unitName}' and "deletedAt" is null;`);
  check('units.create-persisted', unitRow !== '' && unitsAfter === unitsBefore + 1, `count ${unitsBefore}->${unitsAfter} row=${unitRow}`);
  check('units.create-once', unitRow.split('\n').filter(Boolean).length === 1, `rows=${unitRow.split('\n').filter(Boolean).length}`);
  check('units.accounting-code-saved', unitRow.endsWith(`|${unitAccountingCode}|t`) || unitRow.includes(`|${unitAccountingCode}|`), `row=${unitRow}`);

  // a press on the row body must close the menu without freezing the worker
  await openRowMenuOn(rowMenu('.ul-row', unitName));
  await page.waitForTimeout(900);
  check('units.menu-opens', (await menuCount()) === 1, `menus=${await menuCount()}`);
  await press(page.locator('.ul-row', { hasText: unitName }).first().locator('.ul-name'));
  await page.waitForTimeout(1600);
  check('units.menu-closes-on-row-press', (await menuCount()) === 0, `menus=${await menuCount()}`);
  await alive('units.worker-alive-after-row-press');
  await press(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1300);
  check('units.page-interactive-after-row-press', (await dialogCount()) === 1, 'dialog reopened');
  await dismissByEscape();

  await openRowMenuOn(rowMenu('.ul-row', unitName));
  await dismissByEscape();
  check('units.menu-closes-on-escape', (await menuCount()) === 0, `menus=${await menuCount()}`);
  await alive('units.worker-alive-after-menu-escape');

  // edit dialog: prefilled, Escape and backdrop both dismiss
  await openRowMenuOn(rowMenu('.ul-row', unitName));
  await press(page.getByRole('menuitem', { name: 'ویرایش' }).first());
  await page.waitForTimeout(1400);
  check('units.edit-dialog-opens', (await dialogCount()) === 1, 'dialog present');
  check('units.edit-dialog-prefilled', (await page.locator('#unit-name').inputValue()) === unitName, `value=${await page.locator('#unit-name').inputValue()}`);
  await dismissByEscape();
  check('units.edit-dialog-closes-on-escape', (await dialogCount()) === 0, 'dismissed');

  await openRowMenuOn(rowMenu('.ul-row', unitName));
  await press(page.getByRole('menuitem', { name: 'ویرایش' }).first());
  await page.waitForTimeout(1400);
  const backdropBox = await page.locator('button.fs-dialog-backdrop').evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
  });
  // The backdrop is full-bleed and the panel sits on top of its centre, so the
  // press has to land on the strip the panel does not cover.
  await page.mouse.click(backdropBox.x + 40, backdropBox.y + backdropBox.h / 2);
  await page.waitForTimeout(1400);
  check('units.dialog-closes-on-backdrop', (await dialogCount()) === 0, `dialogs=${await dialogCount()}`);
  await alive('units.worker-alive-after-backdrop');

  // edit and save a changed name
  const renamedUnit = `${unitName} ویرایش`;
  await openRowMenuOn(rowMenu('.ul-row', unitName));
  await press(page.getByRole('menuitem', { name: 'ویرایش' }).first());
  await page.waitForTimeout(1400);
  check('units.rename-typed', await typeInto(page.locator('#unit-name'), renamedUnit), renamedUnit);
  await press(page.getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(3000);
  const renamed = sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where name = '${renamedUnit}' and "deletedAt" is null;`);
  check('units.edit-persisted', renamed === '1', `rows=${renamed}`);

  // deactivate / reactivate
  await openRowMenuOn(rowMenu('.ul-row', renamedUnit));
  await press(page.getByRole('menuitem', { name: 'غیرفعال', exact: true }).first());
  const inactive = await waitForSql(
    `select "isActive" from "${SCHEMA}"."_quotationUnit" where name = '${renamedUnit}' and "deletedAt" is null;`,
    'f',
  );
  check('units.deactivate-persisted', inactive === 'f', `isActive=${inactive}`);
  await page.waitForTimeout(2000);
  check('units.deactivated-row-shows-inactive', /غیرفعال/.test(await page.locator('.ul-row', { hasText: renamedUnit }).first().innerText()), 'badge غیرفعال');
  await alive('units.worker-alive-after-deactivate');

  await openRowMenuOn(rowMenu('.ul-row', renamedUnit));
  await press(page.getByRole('menuitem', { name: 'فعال', exact: true }).first());
  const reactivated = await waitForSql(
    `select "isActive" from "${SCHEMA}"."_quotationUnit" where name = '${renamedUnit}' and "deletedAt" is null;`,
    't',
  );
  check('units.reactivate-persisted', reactivated === 't', `isActive=${reactivated}`);

  // ---- C. rapid menu switching, no duplicate execution ----
  await openRowMenuOn(rowMenu('.ul-row', renamedUnit));
  await page.waitForTimeout(600);
  const otherRow = page.locator('.ul-row').filter({ hasNotText: renamedUnit }).first();
  if ((await otherRow.count()) > 0) {
    await press(otherRow.locator('button.fs-menu-trigger'));
    await page.waitForTimeout(600);
  }
  await openRowMenuOn(rowMenu('.ul-row', renamedUnit));
  await page.waitForTimeout(700);
  check('rapid.single-menu-open', (await menuCount()) === 1, `menus=${await menuCount()}`);
  await alive('rapid.worker-alive');
  await dismissByEscape();
  const duplicates = sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where name like '${unitName}%' and "deletedAt" is null;`);
  check('rapid.no-duplicate-execution', duplicates === '1', `rows=${duplicates}`);

  // ---- D. persistence across reload ----
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(12000);
  await openTab('واحدهای اندازه');
  const afterReload = await page.getByText(renamedUnit, { exact: false }).count();
  check('persist.units-survives-reload', afterReload > 0, `matches=${afterReload}`);
  await alive('persist.worker-alive-after-reload');

  // ---- E. taxes ----
  await openTab('مالیات و عوارض');
  check('taxes.panel-renders', (await page.locator('.tl-row').count()) > 0, `rows=${await page.locator('.tl-row').count()}`);
  const taxBefore = Number(sql(`select count(*) from "${SCHEMA}"."_taxPolicy" where "deletedAt" is null;`));
  await press(page.getByRole('button', { name: /سیاست جدید|ساخت سیاست پایه/ }).first());
  await page.waitForTimeout(1600);
  check('taxes.dialog-opens', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);
  await dismissByEscape();
  check('taxes.dialog-closes-on-escape', (await dialogCount()) === 0, 'dismissed');
  await alive('taxes.worker-alive-after-escape');

  const taxFirstRow = page.locator('.tl-row').first();
  const taxFirstName = (await taxFirstRow.locator('.tl-name').innerText()).trim();
  await openRowMenuOn(taxFirstRow.locator('button.fs-menu-trigger'));
  await page.waitForTimeout(900);
  check('taxes.menu-opens', (await menuCount()) === 1, `menus=${await menuCount()}`);
  await press(taxFirstRow.locator('.tl-name'));
  await page.waitForTimeout(1600);
  check('taxes.menu-closes-on-row-press', (await menuCount()) === 0, `menus=${await menuCount()}`);
  await alive('taxes.worker-alive-after-row-press');
  const taxAfter = Number(sql(`select count(*) from "${SCHEMA}"."_taxPolicy" where "deletedAt" is null;`));
  check('taxes.no-accidental-write', taxAfter === taxBefore, `count ${taxBefore}->${taxAfter} (first row: ${taxFirstName})`);

  // default round trip, driven by what the ledger actually shows
  const defaultRow = page.locator('.tl-row').filter({ has: page.locator('.tl-badge-def') }).first();
  const nonDefaultRow = page.locator('.tl-row').filter({ hasNot: page.locator('.tl-badge-def') }).first();
  if ((await defaultRow.count()) === 1 && (await nonDefaultRow.count()) === 1) {
    const defaultName = (await defaultRow.locator('.tl-name').innerText()).trim();
    const nonDefaultName = (await nonDefaultRow.locator('.tl-name').innerText()).trim();

    await openRowMenuOn(nonDefaultRow.locator('button.fs-menu-trigger'));
    await press(page.getByRole('menuitem', { name: 'پیش‌فرض' }).first());
    await page.waitForTimeout(3200);
    const newDefault = sql(`select name from "${SCHEMA}"."_taxPolicy" where "isDefault" is true and "deletedAt" is null limit 1;`);
    check('taxes.set-default-persisted', asciiDigits(newDefault) === asciiDigits(nonDefaultName), `${defaultName} -> ${newDefault}`);
    const defaultCount = sql(`select count(*) from "${SCHEMA}"."_taxPolicy" where "isDefault" is true and "deletedAt" is null;`);
    check('taxes.single-default', defaultCount === '1', `defaults=${defaultCount}`);

    const restoredRow = page.locator('.tl-row').filter({ hasText: defaultName }).first();
    await openRowMenuOn(restoredRow.locator('button.fs-menu-trigger'));
    await press(page.getByRole('menuitem', { name: 'پیش‌فرض' }).first());
    await page.waitForTimeout(3200);
    const restored = sql(`select name from "${SCHEMA}"."_taxPolicy" where "isDefault" is true and "deletedAt" is null limit 1;`);
    check('taxes.default-restored', restored === defaultName, `default=${restored}`);
  }

  // ---- F. currencies ----
  await openTab('ارزها');
  await page.waitForTimeout(2000);
  check('currencies.hero-renders', (await page.locator('.ch-root').count()) === 1, 'ch-root present');
  const editControl = page.locator('.ch-root button.ch-btn-edit').first();
  check('currencies.edit-control-labelled', (await editControl.count()) === 1 && (await editControl.innerText()).trim() === 'ویرایش', 'labelled ویرایش');
  const currencyCodeBefore = sql(`select "accountingCode" from "${SCHEMA}"."_quotationCurrency" where "deletedAt" is null limit 1;`);
  await press(editControl);
  await page.waitForTimeout(1500);
  check('currencies.dialog-opens', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);
  check('currencies.dialog-states-iso-fixed', /ISO/.test(await page.locator('[role="dialog"]').innerText()), 'dialog explains the fixed ISO code');
  check('currencies.code-field-prefilled', (await page.locator('#currency-accounting-code').inputValue()) === currencyCodeBefore, `value=${await page.locator('#currency-accounting-code').inputValue()}`);

  // The operational currency is already on quotations, so its accounting code is
  // locked by design; the save must refuse and say why rather than pretend.
  const newCurrencyCode = `N${STAMP.slice(-5)}`;
  check('currencies.new-code-typed', await typeInto(page.locator('#currency-accounting-code'), newCurrencyCode), newCurrencyCode);
  await press(page.getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(3200);
  const lockedMessage = (await page.locator('[role="dialog"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('currencies.locked-code-refused', (await dialogCount()) === 1 && /قفل/.test(lockedMessage), lockedMessage.slice(-90));
  check('currencies.locked-code-unchanged', sql(`select "accountingCode" from "${SCHEMA}"."_quotationCurrency" where "deletedAt" is null limit 1;`) === currencyCodeBefore, `code=${currencyCodeBefore}`);

  await press(page.getByRole('button', { name: 'انصراف' }).first());
  await page.waitForTimeout(1600);
  check('currencies.cancel-closes-dialog', (await dialogCount()) === 0, `dialogs=${await dialogCount()}`);

  await press(editControl);
  await page.waitForTimeout(1500);
  check('currencies.second-open', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);
  await dismissByEscape();
  check('currencies.dialog-closes-on-escape', (await dialogCount()) === 0, `dialogs=${await dialogCount()}`);

  await press(editControl);
  await page.waitForTimeout(1500);
  await typeInto(page.locator('#currency-accounting-code'), currencyCodeBefore);
  await press(page.getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(3200);
  check('currencies.unchanged-save-closes-dialog', (await dialogCount()) === 0, `dialogs=${await dialogCount()}`);
  check('currencies.original-code-restored', sql(`select "accountingCode" from "${SCHEMA}"."_quotationCurrency" where "deletedAt" is null limit 1;`) === currencyCodeBefore, 'original code back');
  await alive('currencies.worker-alive');

  // ---- G. rounding ----
  await openTab('قواعد رُند');
  await page.waitForTimeout(2000);
  check('rounding.list-renders', (await page.locator('.rl-step').count()) > 0, `rows=${await page.locator('.rl-step').count()}`);
  const roundBefore = Number(sql(`select count(*) from "${SCHEMA}"."_roundingRule" where "deletedAt" is null;`));
  await press(page.getByRole('button', { name: 'قاعده جدید' }).first());
  await page.waitForTimeout(1600);
  check('rounding.dialog-opens', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);

  const roundName = `قاعده ${STAMP}`;
  await press(page.getByLabel('نام قاعده'));
  await page.keyboard.type(roundName, { delay: 12 });
  await press(page.getByLabel('مبنای رُند (ریال)'));
  await page.keyboard.type('100', { delay: 20 });
  await press(page.getByRole('button', { name: 'ایجاد' }).first());
  await page.waitForTimeout(3200);
  const roundAfter = Number(sql(`select count(*) from "${SCHEMA}"."_roundingRule" where "deletedAt" is null;`));
  const roundRow = sql(`select id, "stepRials", "isActive" from "${SCHEMA}"."_roundingRule" where name = '${roundName}' and "deletedAt" is null;`);
  check('rounding.create-persisted', roundRow !== '' && roundAfter === roundBefore + 1, `count ${roundBefore}->${roundAfter} row=${roundRow}`);

  // A rounding rule carries no active flag; its row menu offers edit, set-default
  // and a guarded delete, so the row-level round trip is edit + dismissal.
  await page.waitForTimeout(2500);
  const roundId = roundRow.split('|')[0];
  const roundRowLocator = page.locator(`.rl-step[data-record-id="${roundId}"]`).first();
  await roundRowLocator.scrollIntoViewIfNeeded().catch(() => {});
  const roundMenu = roundRowLocator.locator('button.fs-menu-trigger');
  check('rounding.row-present', (await roundRowLocator.count()) === 1, `id=${roundId} rows=${await roundRowLocator.count()}`);
  if ((await roundMenu.count()) > 0) {
    await openRowMenuOn(roundMenu);
    check('rounding.menu-opens', (await menuCount()) === 1, `menus=${await menuCount()}`);
    const roundItems = await page.getByRole('menuitem').evaluateAll((nodes) =>
      nodes.map((node) => (node.innerText || '').trim()),
    );
    check(
      'rounding.menu-offers-edit',
      roundItems.includes('ویرایش'),
      `items=${roundItems.join(' / ')}`,
    );
    await dismissByEscape();
    check('rounding.menu-closes-on-escape', (await menuCount()) === 0, `menus=${await menuCount()}`);
    await alive('rounding.worker-alive-after-menu');

    await openRowMenuOn(page.locator(`.rl-step[data-record-id="${roundId}"]`).first().locator('button.fs-menu-trigger'));
    await press(page.getByRole('menuitem', { name: 'ویرایش', exact: true }).first());
    await page.waitForTimeout(1600);
    check('rounding.edit-dialog-opens', (await dialogCount()) === 1, `dialogs=${await dialogCount()}`);
    const roundNameValue = await page.getByLabel('نام قاعده').first().inputValue().catch(() => '');
    const roundStepValue = await page
      .getByLabel('مبنای رُند (ریال)')
      .first()
      .inputValue()
      .catch(() => '');
    check(
      'rounding.edit-dialog-prefilled',
      roundNameValue.includes(roundName) && asciiDigits(roundStepValue) === '100',
      `name=${roundNameValue} step=${roundStepValue}`,
    );
    await dismissByEscape();
    check('rounding.edit-dialog-closes-on-escape', (await dialogCount()) === 0, `dialogs=${await dialogCount()}`);
  }
  await alive('rounding.worker-alive');

  // ---- H. session survives refresh on the app origin ----
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(11000);
  const reloadUrl = new URL(page.url());
  check('session.refresh-keeps-app-origin', reloadUrl.hostname === 'localhost', `host=${reloadUrl.hostname}`);
  check('session.refresh-not-on-welcome', !reloadUrl.pathname.startsWith('/welcome'), `path=${reloadUrl.pathname}`);
  await alive('session.worker-alive-after-refresh');

  // ---- I. a limited member stays refused for financial settings ----
  const limitedState = process.env.CRM_LIMITED_STATE;
  if (limitedState && fs.existsSync(limitedState)) {
    const limitedContext = await browser.newContext({
      viewport: { width: 1660, height: 1000 },
      locale: 'fa-IR',
      storageState: limitedState,
    });
    const limitedPage = await limitedContext.newPage();
    await limitedPage.goto(`${BASE}${PREREQ_PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await limitedPage.waitForTimeout(12000);
    const limitedTabs = await limitedPage.getByRole('tab').evaluateAll((nodes) => nodes.map((node) => (node.innerText || '').trim()));
    check('limited.member-lands-on-app-origin', new URL(limitedPage.url()).hostname === 'localhost', `host=${new URL(limitedPage.url()).hostname}`);
    check('limited.ledger-visible-but-read-only', limitedTabs.length >= 4, `tabs=${limitedTabs.join(' / ')}`);
    const unitCreate = limitedPage.getByRole('button', { name: 'واحد جدید' }).first();
    const unitsBeforeLimited = Number(sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where "deletedAt" is null;`));
    const createVisible = (await unitCreate.count()) > 0 && (await unitCreate.isVisible());
    check('limited.create-control-not-offered', !createVisible, `visible=${createVisible}`);
    if (createVisible) {
      const box = await unitCreate.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      });
      await limitedPage.mouse.click(box.x, box.y);
      await limitedPage.waitForTimeout(1200);
      const nameField = limitedPage.locator('#unit-name');
      if ((await nameField.count()) > 0) {
        const nameBox = await nameField.boundingBox();
        await limitedPage.mouse.click(nameBox.x + 40, nameBox.y + 12);
        await limitedPage.keyboard.type(`محدود ${STAMP}`, { delay: 15 });
        const save = limitedPage.getByRole('button', { name: 'ایجاد' }).first();
        const saveBox = await save.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
        });
        await limitedPage.mouse.click(saveBox.x, saveBox.y);
        await limitedPage.waitForTimeout(4000);
      }
    }
    const unitsAfterLimited = Number(sql(`select count(*) from "${SCHEMA}"."_quotationUnit" where "deletedAt" is null;`));
    check('limited.settings-write-refused', unitsAfterLimited === unitsBeforeLimited, `count ${unitsBeforeLimited}->${unitsAfterLimited}`);
    await limitedContext.close();
  }

  const failed = results.filter((entry) => !entry.ok);
  console.log(`SUMMARY channel=${CHANNEL} base=${BASE} pass=${results.length - failed.length} fail=${failed.length}`);
  if (failed.length > 0) console.log('FAILED_IDS', failed.map((entry) => entry.id).join(','));
  fs.writeFileSync(
    path.join(__dirname, `result-${CHANNEL}.json`),
    JSON.stringify({ channel: CHANNEL, base: BASE, stamp: STAMP, results }, null, 2),
  );
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  // A hard timeout still has to leave the evidence behind.
  try {
    fs.writeFileSync(
      path.join(__dirname, `result-${CHANNEL}.json`),
      JSON.stringify(
        { channel: CHANNEL, base: BASE, stamp: STAMP, fatal: String(error).split('\n')[0], results },
        null,
        2,
      ),
    );
  } catch {}
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});



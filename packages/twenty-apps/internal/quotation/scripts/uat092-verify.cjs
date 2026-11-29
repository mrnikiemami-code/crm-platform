// Real authenticated browser regression run for Goal 040 UAT-092 closure.
//
// Every assertion below drives the deployed Dev app in a real Chromium browser
// (Edge channel: Chrome on this host refuses *.localhost subdomains) and reads
// the workspace database directly for persistence proof. No screenshots.
//
// Usage: node scripts/uat092-verify.cjs
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const PAGE = `${BASE}/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d`;
const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const STAMP = `UAT097-${Date.now().toString(36)}`;

const results = [];
const record = (id, ok, detail) => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

const sql = (statement) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', '|', '-c', statement], {
    encoding: 'utf8',
  }).trim();

const rows = (statement) => sql(statement).split('\n').filter((line) => line.length > 0);

// Guest nodes are mirrored into the host document, so Playwright's actionability
// probe misreads several of them as disabled; a coordinate click is what an
// operator performs and is what these checks must exercise.
const clickCenter = async (page, locator) => {
  const box = await locator.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
};

const typeInto = async (page, locator, text) => {
  await clickCenter(page, locator);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 15 });
};

const openMenuOn = async (page, rowName) => {
  const row = page.locator('.tl-row, tr, [role="row"]').filter({ hasText: rowName }).first();
  const trigger = row.locator('button[aria-haspopup="menu"]').first();
  const box = await trigger.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(600);
  return page.locator('[role="menu"]').count();
};

const clickMenuItem = async (page, label) => {
  const item = page.locator('[role="menuitem"]').filter({ hasText: label }).first();
  const box = await item.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(1500);
};

const main = async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 200)));

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const initialMenuCount = await page.locator('[role="menu"]').count();
  const triggerCount = await page.locator('button[aria-haspopup="menu"]').count();
  record('uat097.page.load', initialMenuCount === 0 && triggerCount >= 3, `menus=${initialMenuCount} triggers=${triggerCount}`);

  const dir = await page.evaluate(() => {
    const ledger = document.querySelector('.tax-root');
    return {
      html: document.documentElement.getAttribute('dir'),
      ledger: ledger ? getComputedStyle(ledger).direction : null,
    };
  });
  record('uat097.rtl.preserved', dir.html === 'rtl' && dir.ledger === 'rtl', `html dir=${dir.html} ledger direction=${dir.ledger}`);

  // 1. Outside click closes.
  let opened = await openMenuOn(page, 'مالیات ۹.۴');
  record('uat097.menu.open', opened === 1, `menus after trigger click=${opened}`);
  await page.mouse.click(1400, 780);
  await page.waitForTimeout(700);
  record('uat097.menu.outside-close', (await page.locator('[role="menu"]').count()) === 0, 'menu closed by outside pointerdown');

  // 2. Escape closes.
  opened = await openMenuOn(page, 'مالیات ۹.۴');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  record('uat097.menu.escape-close', opened === 1 && (await page.locator('[role="menu"]').count()) === 0, 'menu closed by Escape');

  // 3. Action selection closes and runs the guest handler.
  opened = await openMenuOn(page, 'مالیات ۹.۴');
  await clickMenuItem(page, 'ویرایش');
  const dialogs = await page.locator('[role="dialog"]').count();
  record('uat097.menu.action-edit', opened === 1 && dialogs === 1, `menus=${await page.locator('[role="menu"]').count()} dialogs=${dialogs}`);
  const dialogInputs = page.locator('[role="dialog"] input');
  const dialogName = await dialogInputs.first().inputValue().catch(() => '');
  record('uat097.menu.action-edit-prefilled', dialogName.length > 0, `dialog name field="${dialogName}"`);
  const cancelButton = page.getByRole('button', { name: 'انصراف' }).first();
  if (await cancelButton.count()) {
    // Playwright's actionability probe misreads these mirrored guest buttons as
    // disabled; a coordinate click is what an operator actually performs.
    const cancelBox = await cancelButton.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(cancelBox.x, cancelBox.y);
    await page.waitForTimeout(1000);
  }
  record('uat097.menu.action-cancel', (await page.locator('[role="dialog"]').count()) === 0, 'cancel closed the editor without saving');

  // 4. Tax default persists through the real Nest route.
  const persianDigits = (value) =>
    value.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
  const policyRow = (name) =>
    rows(
      `select id, name from "${SCHEMA}"."_taxPolicy" where name = '${name}' and "deletedAt" is null;`,
    )[0] ?? '';
  const beforeDefault = rows(`select id from "${SCHEMA}"."_taxPolicy" where "isDefault" = true and "deletedAt" is null;`)[0];
  const activePolicies = rows(
    `select id, name, "isDefault" from "${SCHEMA}"."_taxPolicy" where "deletedAt" is null order by name;`,
  ).map((line) => line.split('|'));
  const targetPolicy = activePolicies.find((policy) => policy[2] === 'f');
  if (!targetPolicy) throw new Error('no non-default tax policy to promote');
  const targetName = targetPolicy[1];
  const targetId = targetPolicy[0];
  opened = await openMenuOn(page, persianDigits(targetName));
  await clickMenuItem(page, 'پیش‌فرض');
  const afterDefault = rows(`select id from "${SCHEMA}"."_taxPolicy" where "isDefault" = true and "deletedAt" is null;`);
  record(
    'uat097.tax.set-default-persisted',
    afterDefault.length === 1 && afterDefault[0] === targetId,
    `default before=${beforeDefault || 'none'} after=${afterDefault.join(',') || 'none'} target=${targetId}`,
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);
  const defaultRowText = await page.locator('.fs-reg-list li, .tl-row').filter({ hasText: persianDigits(targetName) }).first().innerText().catch(() => '');
  record('uat097.tax.set-default-reload', defaultRowText.includes('پیش‌فرض'), `reloaded default row="${defaultRowText.replace(/\n/g, ' ').slice(0, 90)}"`);
  // Restore the pre-run default so Dev is left as the owner had it.
  const previousDefaultName = rows(`select name from "${SCHEMA}"."_taxPolicy" where id = '${beforeDefault}';`)[0] ?? '';
  if (previousDefaultName !== '' && beforeDefault !== targetId) {
    opened = await openMenuOn(page, persianDigits(previousDefaultName));
    await clickMenuItem(page, 'پیش‌فرض');
    const restored = rows(`select id from "${SCHEMA}"."_taxPolicy" where "isDefault" = true and "deletedAt" is null;`);
    record('uat097.tax.default-restored', restored.length === 1 && restored[0] === beforeDefault, `restored default=${restored.join(',')}`);
  }

  // 5. Units prerequisite: real count, create with a leading-zero code, persist,
  // reload, then remove the fixture so Dev keeps its own data.
  const fixtureCode = `00${String(Date.now()).slice(-5)}`;
  await clickCenter(page, page.getByRole('tab', { name: /واحد/ }).first());
  await page.waitForTimeout(2500);
  const unitsBadge = (await page.getByRole('tab', { name: /واحد/ }).first().innerText()).replace(/\s/g, '');
  const unitRowsDb = rows(`select id from "${SCHEMA}"."_quotationUnit" where "deletedAt" is null and "isActive" = true;`);
  record('uat097.units.badge', unitsBadge.includes(String(unitRowsDb.length)), `badge="${unitsBadge}" active units in db=${unitRowsDb.length}`);

  await clickCenter(page, page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(900);
  const unitDialog = page.locator('[role="dialog"]').first();
  await typeInto(page, unitDialog.locator('input').first(), STAMP);
  await typeInto(page, unitDialog.locator('input').nth(1), fixtureCode);
  const typedName = await unitDialog.locator('input').first().inputValue();
  record('uat097.units.typing-survives', typedName === STAMP, `dialog stayed open and kept "${typedName}"`);
  await clickCenter(page, unitDialog.getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(3000);
  const createdUnit = rows(`select id, name, code, "accountingCode" from "${SCHEMA}"."_quotationUnit" where name = '${STAMP}' and "deletedAt" is null;`);
  record('uat097.units.create-persisted', createdUnit.length === 1, `db row=${createdUnit.join(',') || 'none'}`);
  const createdAccountingCode = createdUnit[0] ? createdUnit[0].split('|')[3] : '';
  record('uat097.units.code-leading-zeros', createdAccountingCode === fixtureCode && createdAccountingCode.startsWith('00'), `accountingCode="${createdAccountingCode}" expected="${fixtureCode}"`);
  const paintedText = await page.locator('body').innerText();
  record('uat097.units.create-visible', paintedText.includes(STAMP) && paintedText.includes(fixtureCode), `unit row painted with its code`);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(9000);
  await clickCenter(page, page.getByRole('tab', { name: /واحد/ }).first());
  await page.waitForTimeout(2500);
  record('uat097.units.reload', (await page.locator('body').innerText()).includes(STAMP), 'unit survived a full reload');

  // 6. Rounding tab loads through the same Nest route.
  await clickCenter(page, page.getByRole('tab', { name: /رُند/ }).first());
  await page.waitForTimeout(2500);
  const roundingErrors = await page.locator('.tl-err, [role="alert"]').count();
  record('uat097.rounding.tab', roundingErrors === 0, `alerts on rounding tab=${roundingErrors}`);

  // 7. Preserved behaviour: native quotation table with pagination and RTL.
  await page.goto(`${BASE}/objects/quotations`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const indexState = await page.evaluate(() => ({
    path: location.pathname,
    dir: document.documentElement.getAttribute('dir'),
    lang: document.documentElement.getAttribute('lang'),
    shell: document.querySelectorAll('nav, [class*="navigation"]').length,
    errorText: /خطایی رخ داد|Something went wrong/.test(document.body.innerText),
  }));
  record(
    'uat097.preserved.native-index',
    indexState.path === '/objects/quotations' && indexState.dir === 'rtl' && indexState.shell > 0 && indexState.errorText === false,
    `path=${indexState.path} dir=${indexState.dir} lang=${indexState.lang} navNodes=${indexState.shell} errorText=${indexState.errorText}`,
  );

  record('uat097.no-page-errors', pageErrors.length === 0, `pageErrors=${JSON.stringify(pageErrors)}`);

  await context.storageState({ path: STATE });
  await browser.close();

  // Clean up the fixture unit so Dev keeps its own data.
  sql(`update "${SCHEMA}"."_quotationUnit" set "deletedAt" = now() where name = '${STAMP}';`);

  const failed = results.filter((entry) => !entry.ok);
  console.log(`\nSUMMARY total=${results.length} pass=${results.length - failed.length} fail=${failed.length}`);
  process.exit(failed.length === 0 ? 0 : 1);
};

main().catch((error) => {
  console.error('UAT_RUN_FAIL', String(error).slice(0, 600));
  process.exit(2);
});

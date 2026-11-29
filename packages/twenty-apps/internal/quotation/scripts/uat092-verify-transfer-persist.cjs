// Real-browser proof that a catalog transfer persists: the item, its unit foreign
// key and the item link all have to survive a full reload of the Dev workspace.
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const ACCOUNTING_PAGE =
  'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const WORKSPACE = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const SEPARATOR = '\u0009';

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', SEPARATOR, '-c', query],
    { encoding: 'utf8' },
  ).trim();

const results = [];
const check = (id, passed, detail) => {
  results.push(passed);
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();

  const centerClick = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(300);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const fillField = async (locator, value) => {
    await centerClick(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(value, { delay: 20 });
  };
  const openCatalog = async () => {
    await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
    await page.waitForTimeout(4500);
  };

  await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await openCatalog();

  const target = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll('button')).find(
      (node) => node.textContent.trim() === 'تعیین واحد و نوع',
    );
    const lines = button
      .closest('[role="row"], tr')
      .innerText.split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return { code: lines[0], name: lines[1] };
  });
  console.log('TARGET', JSON.stringify(target));

  await centerClick(page.getByRole('button', { name: 'تعیین واحد و نوع' }).first());
  await page.waitForTimeout(1500);
  await fillField(page.locator('[role="dialog"] input').first(), '001');
  await page.waitForTimeout(1000);
  await centerClick(page.locator('[role="option"]').first());
  await page.waitForTimeout(500);
  await centerClick(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(500);
  await centerClick(page.getByRole('button', { name: 'انجام شد' }).first());
  await page.waitForTimeout(2000);

  const rowCheckbox = page.locator(`input[type=checkbox][aria-label="انتخاب ${target.name}"]`).first();
  const selectable = await rowCheckbox.evaluate((node) => !node.disabled);
  check('transfer.mapped-row-selectable', selectable, `"${target.name}" checkbox enabled=${selectable}`);

  const catalogBefore = Number(
    sql(`select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`),
  );
  const linksBefore = Number(
    sql(`select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`),
  );

  await centerClick(rowCheckbox);
  await page.waitForTimeout(1200);
  await centerClick(page.getByRole('button', { name: /انتقال انتخاب/ }).first());
  await page.waitForTimeout(1600);
  const confirmButton = page.getByRole('button', { name: /^بله$|^تأیید$|انتقال کن|^ادامه$/ }).first();
  const confirmShown = (await confirmButton.count()) > 0;
  check('transfer.confirm-shown', confirmShown, `confirm control present=${confirmShown}`);
  if (confirmShown) await centerClick(confirmButton);
  await page.waitForTimeout(12000);

  const catalogAfter = Number(
    sql(`select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`),
  );
  const linksAfter = Number(
    sql(`select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`),
  );
  check(
    'transfer.catalog-item-created',
    catalogAfter === catalogBefore + 1,
    `catalog items ${catalogBefore} -> ${catalogAfter}`,
  );
  check(
    'transfer.link-created',
    linksAfter === linksBefore + 1,
    `item links ${linksBefore} -> ${linksAfter}`,
  );

  const latest = sql(
    `select coalesce(c."name", '-'), coalesce(l."remoteVersion", '-'), coalesce(c."unit", '-'), coalesce(c."unitRecordId"::text, '-') from ${WORKSPACE}."_accountingItemLink" l left join ${WORKSPACE}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null order by l."createdAt" desc limit 1;`,
  );
  const [linkName, linkVersion, linkUnit, linkUnitId] = latest.split(SEPARATOR).map((part) => part.trim());
  check('transfer.link-binds-created-item', linkName === target.name, `link -> "${linkName}"`);
  check('transfer.link-pins-remote-version', Boolean(linkVersion) && linkVersion !== '-', `remoteVersion=${linkVersion}`);
  check('transfer.item-keeps-unit-name', linkUnit !== '-', `catalog item unit="${linkUnit}"`);
  check(
    'transfer.unit-stored-as-master-fk',
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(linkUnitId),
    `unitRecordId=${linkUnitId}`,
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(10000);
  await openCatalog();
  const survivesReload = await page.evaluate((name) => document.body.innerText.includes(name), target.name);
  check('transfer.survives-reload', survivesReload, `"${target.name}" still listed after reload`);

  sql(
    `update ${WORKSPACE}."_accountingItemLink" set "deletedAt" = now() where "itemId" in (select id from ${WORKSPACE}."_catalogItem" where "name" = '${target.name}');`,
  );
  sql(`update ${WORKSPACE}."_catalogItem" set "deletedAt" = now() where "name" = '${target.name}';`);

  await browser.close();
  console.log(`SUMMARY pass=${results.filter(Boolean).length} fail=${results.filter((value) => !value).length}`);
})();

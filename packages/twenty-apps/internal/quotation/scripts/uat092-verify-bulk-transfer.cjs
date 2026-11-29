// Bulk catalog transfer ("انتقال همه") must actually move every eligible item and
// persist it. The probe maps two brand-new items through the searchable combobox,
// runs the bulk action, and then checks the catalog, the unit foreign key and the
// item links in Postgres before cleaning its own rows up.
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

const toNumber = (persianDigits) =>
  Number(
    String(persianDigits)
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[^\d]/g, ''),
  );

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
  const translateCounts = (query) => Number(sql(query));

  await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);

  async function mapOneNewItem() {
    const trigger = page.getByRole('button', { name: 'تعیین واحد و نوع' }).first();
    if ((await trigger.count()) === 0) {
      return null;
    }
    const name = await trigger.evaluate(
      (node) =>
        node
          .closest('[role="row"], tr')
          .innerText.split('\n')
          .map((line) => line.trim())
          .filter(Boolean)[1],
    );
    await centerClick(trigger);
    await page.waitForTimeout(1400);
    await fillField(page.locator('[role="dialog"] input').first(), '001');
    await page.waitForTimeout(1000);
    await centerClick(page.locator('[role="option"]').first());
    await page.waitForTimeout(500);
    await centerClick(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
    await page.waitForTimeout(500);
    await centerClick(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(1500);
    return name;
  }

  const firstTarget = await mapOneNewItem();
  const secondTarget = await mapOneNewItem();
  const targets = [firstTarget, secondTarget].filter(Boolean);
  check('bulk.two-items-mapped', targets.length === 2, `mapped=${JSON.stringify(targets)}`);

  const startedAt = new Date().toISOString();
  const catalogBefore = translateCounts(
    `select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`,
  );
  const linksBefore = translateCounts(
    `select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`,
  );

  await centerClick(page.getByRole('button', { name: /^انتقال همه$/ }).first());
  await page.waitForTimeout(2500);

  const confirmButton = page.locator('[data-testid="confirmation-modal-confirm-button"]');
  const confirmShown = (await confirmButton.count()) > 0;
  const confirmText = confirmShown
    ? await page.locator('[role="dialog"]').last().innerText().catch(() => '')
    : '';
  check(
    'bulk.confirmation-shown',
    confirmShown && /انتقال همه/.test(confirmText),
    `confirmation="${confirmText.replace(/\n+/g, ' ').slice(0, 120)}"`,
  );

  const announcedCount = toNumber((confirmText.match(/انتقال همه:\s*([۰-۹0-9٬,]+)\s*کالا/) ?? [])[1] ?? '0');
  check(
    'bulk.announces-eligible-count',
    announcedCount >= targets.length,
    `announced=${announcedCount} mapped=${targets.length}`,
  );

  if (!confirmShown) {
    await browser.close();
    console.log(`SUMMARY pass=${results.filter(Boolean).length} fail=${results.filter((value) => !value).length}`);
    return;
  }

  const confirmBox = await confirmButton.first().evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.move(confirmBox.x, confirmBox.y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(4000);

  let linksAfter = linksBefore;
  for (let attempt = 0; attempt < 20 && linksAfter <= linksBefore; attempt += 1) {
    await page.waitForTimeout(3000);
    linksAfter = translateCounts(
      `select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`,
    );
  }
  const catalogAfter = translateCounts(
    `select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`,
  );

  check(
    'bulk.links-created',
    linksAfter >= linksBefore + targets.length,
    `item links ${linksBefore} -> ${linksAfter}`,
  );
  check(
    'bulk.items-created',
    catalogAfter >= catalogBefore + targets.length,
    `catalog items ${catalogBefore} -> ${catalogAfter}`,
  );

  for (const target of targets) {
    const row = sql(
      `select coalesce(c."unit", '-'), coalesce(c."unitRecordId"::text, '-'), coalesce(l."remoteVersion", '-') from ${WORKSPACE}."_accountingItemLink" l join ${WORKSPACE}."_catalogItem" c on c.id = l."itemId" where l."deletedAt" is null and c."name" = '${target}' order by l."createdAt" desc limit 1;`,
    );
    const [unit, unitRecordId, remoteVersion] = row.split(SEPARATOR).map((part) => part.trim());
    check(
      `bulk.item-persisted[${target}]`,
      unit !== '-' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(unitRecordId) && remoteVersion !== '-',
      `unit=${unit} unitRecordId=${unitRecordId} remoteVersion=${remoteVersion}`,
    );
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(10000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(5000);
  const bodyText = await page.evaluate(() => document.body.innerText);
  check(
    'bulk.linked-items-shown-after-reload',
    targets.every((target) => bodyText.includes(target)),
    `names still rendered: ${targets.map((target) => `${target}=${bodyText.includes(target)}`).join(', ')}`,
  );

  for (const target of targets) {
    sql(
      `update ${WORKSPACE}."_accountingItemLink" set "deletedAt" = now() where "itemId" in (select id from ${WORKSPACE}."_catalogItem" where "name" = '${target}');`,
    );
    sql(`update ${WORKSPACE}."_catalogItem" set "deletedAt" = now() where "name" = '${target}';`);
  }
  const leftovers = sql(
    `select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null and "createdAt" >= '${startedAt}';`,
  );
  check('bulk.cleanup-complete', Number(leftovers) === 0, `rows created during run still live=${leftovers}`);

  await browser.close();
  console.log(`SUMMARY pass=${results.filter(Boolean).length} fail=${results.filter((value) => !value).length}`);
})();

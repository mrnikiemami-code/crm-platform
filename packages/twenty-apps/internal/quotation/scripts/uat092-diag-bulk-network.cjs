// Second-stage probe: after the host dispatches a valid "confirm", does the guest
// reach the import route at all? Records every app-route request/response that
// follows the confirmation click and the snackbar text as rendered.
//
// Usage: node scripts/uat092-diag-bulk-network.cjs
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const ACCOUNTING_PAGE =
  'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const WORKSPACE = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';

const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-t', '-c', query],
    { encoding: 'utf8' },
  ).trim();

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();
  const trace = [];
  page.on('request', (request) => {
    const url = request.url();
    if (/quotation|import|execute|graphql/i.test(url)) {
      trace.push({ kind: 'request', url: url.replace('http://glorious-aqua-whale.localhost:3002', '').slice(0, 90), body: (request.postData() ?? '').slice(0, 220) });
    }
  });
  page.on('response', async (response) => {
    const url = response.url();
    if (/quotation|import|execute/i.test(url)) {
      let body = '';
      try {
        body = (await response.text()).slice(0, 220);
      } catch {
        body = '<unreadable>';
      }
      trace.push({ kind: 'response', status: response.status(), url: url.replace('http://glorious-aqua-whale.localhost:3002', '').slice(0, 90), body });
    }
  });

  const centerClick = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(250);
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

  await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);

  const mapOneNewItem = async () => {
    const trigger = page.getByRole('button', { name: 'تعیین واحد و نوع' }).first();
    if ((await trigger.count()) === 0) return null;
    const name = await trigger.evaluate((node) =>
      node.closest('[role="row"], tr').innerText.split('\n').map((line) => line.trim()).filter(Boolean)[1],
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
  };

  const first = await mapOneNewItem();
  const second = await mapOneNewItem();
  const before = await page.evaluate(() => document.body.innerText);
  trace.length = 0;

  await centerClick(page.getByRole('button', { name: /^انتقال همه$/ }).first());
  await page.waitForTimeout(2500);
  const confirmButton = page.locator('[data-testid="confirmation-modal-confirm-button"]').first();
  if ((await confirmButton.count()) === 0) {
    console.log('NO_CONFIRM');
  } else {
    const box = await confirmButton.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.up();
  }
  const seen = new Set();
  for (let tick = 0; tick < 60; tick += 1) {
    await page.waitForTimeout(250);
    const lines = await page.evaluate(() => document.body.innerText.split('\n').map((line) => line.trim()).filter(Boolean));
    for (const line of lines) {
      if (/(انتقال|ثبت ناقص|تعارض|خطا|انجام نشد)/.test(line) && !seen.has(line) && !line.startsWith('انتقال همه')) {
        seen.add(line);
        console.log('TOAST_T+' + (tick * 0.25).toFixed(2) + 's ' + line.slice(0, 160));
      }
    }
  }

  const after = await page.evaluate(() => document.body.innerText);
  const added = after
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !before.includes(line))
    .slice(0, 12);
  console.log(`NEW_TEXT ${JSON.stringify(added)}`);
  console.log('TRACE');
  for (const entry of trace.slice(-24)) console.log(` ${JSON.stringify(entry)}`);

  await page.screenshot({ path: 'D:/CrmSource/twenty-g040-phase1/docs/architecture/goal-040/verification-fast-dev/bulk-confirm-after.png', fullPage: false });
  const sectionText = await page.evaluate(() => { const section = document.querySelector('.acct-list-section'); return section ? section.innerText.replace(/\s+/g, ' ').slice(0, 400) : 'no-section'; });
  console.log('SECTION_TEXT ' + sectionText);
  const catalogAfter = Number(sql(`select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`));
  console.log(`DB_CATALOG_AFTER ${catalogAfter}`);

  for (const name of [first, second].filter(Boolean)) {
    sql(`update ${WORKSPACE}."_accountingItemLink" set "deletedAt" = now() where "itemId" in (select id from ${WORKSPACE}."_catalogItem" where "name" = '${name}');`);
    sql(`update ${WORKSPACE}."_catalogItem" set "deletedAt" = now() where "name" = '${name}';`);
  }

  await browser.close();
})().catch((error) => {
  console.error('DIAG_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});




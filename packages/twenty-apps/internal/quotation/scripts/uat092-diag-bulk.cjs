// Root-cause probe for the bulk catalog transfer: records the host confirmation
// result event detail, every console line, the snackbar text and the section
// button state after confirming, so a hang (no event) is distinguishable from a
// rejection (event delivered but no writes).
//
// Usage: node scripts/uat092-diag-bulk.cjs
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

  await context.addInitScript(() => {
    window.__diag = { events: [], console: [] };
    window.addEventListener('command-menu-item-confirmation-modal-result', (event) => {
      window.__diag.events.push({
        at: Date.now(),
        detail: JSON.parse(JSON.stringify(event.detail ?? null)),
      });
    });
    const originalConsoleError = console.error;
    console.error = (...args) => {
      window.__diag.console.push(String(args.map(String).join(' ')).slice(0, 400));
      originalConsoleError.apply(console, args);
    };
  });

  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      console.log(`CONSOLE ${message.type()} :: ${message.text().slice(0, 220)}`);
    }
  });
  page.on('pageerror', (error) => console.log(`PAGEERROR :: ${String(error).slice(0, 220)}`));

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
  console.log(`MAPPED ${JSON.stringify([first, second])}`);

  const catalogBefore = Number(sql(`select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`));
  const linksBefore = Number(
    sql(`select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`),
  );

  const bulkButton = page.getByRole('button', { name: /^انتقال همه$/ }).first();
  await centerClick(bulkButton);
  await page.waitForTimeout(2500);

  const dialogText = await page.locator('[role="dialog"]').last().innerText().catch(() => '');
  console.log(`CONFIRM_DIALOG "${dialogText.replace(/\n+/g, ' | ').slice(0, 200)}"`);

  const confirmButton = page.locator('[data-testid="confirmation-modal-confirm-button"]').first();
  const confirmCount = await confirmButton.count();
  console.log(`CONFIRM_BUTTON_COUNT ${confirmCount}`);
  if (confirmCount > 0) {
    const box = await confirmButton.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down();
    await page.mouse.up();
  }

  for (let attempt = 0; attempt < 6; attempt += 1) {
    await page.waitForTimeout(2000);
    const state = await page.evaluate(() => {
      const snackbars = Array.from(
        document.querySelectorAll('[data-testid="snack-bar"], .snackbar, [role="alert"]'),
      ).map((node) => (node.textContent || '').trim().slice(0, 200));
      const buttons = Array.from(document.querySelectorAll('button')).map((node) =>
        (node.textContent || '').trim(),
      );
      return {
        events: window.__diag.events.length,
        consoleErrors: window.__diag.console.slice(-4),
        snackbars: snackbars.filter(Boolean),
        bulkLabel: buttons.find((label) => label.includes('انتقال')) ?? null,
        dialogsOpen: document.querySelectorAll('[role="dialog"]').length,
      };
    });
    console.log(`T+${(attempt + 1) * 2}s ${JSON.stringify(state)}`);
  }

  const events = await page.evaluate(() => window.__diag.events);
  console.log(`RESULT_EVENTS ${JSON.stringify(events)}`);

  const catalogAfter = Number(sql(`select count(*) from ${WORKSPACE}."_catalogItem" where "deletedAt" is null;`));
  const linksAfter = Number(
    sql(`select count(*) from ${WORKSPACE}."_accountingItemLink" where "deletedAt" is null;`),
  );
  console.log(`DB catalog ${catalogBefore} -> ${catalogAfter}; links ${linksBefore} -> ${linksAfter}`);

  for (const name of [first, second].filter(Boolean)) {
    sql(`update ${WORKSPACE}."_accountingItemLink" set "deletedAt" = now() where "itemId" in (select id from ${WORKSPACE}."_catalogItem" where "name" = '${name}');`);
    sql(`update ${WORKSPACE}."_catalogItem" set "deletedAt" = now() where "name" = '${name}';`);
  }

  await browser.close();
})().catch((error) => {
  console.error('DIAG_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

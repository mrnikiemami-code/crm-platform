#!/usr/bin/env node
// EPI POC browser proof on the :3001 Vite host with fixture users only.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const { EVIDENCE_DIR, loadLedger, loadSecrets, psql, WORKSPACE_SCHEMA } = require('./epi-poc-lib.cjs');

const FRONT = process.env.EPI_POC_FRONT_URL || 'http://localhost:3001';

const recordIdByName = (name) => psql(`select id from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where name = '${name}';`);

const login = async (browser, email, password) => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();

  await page.goto(`${FRONT}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const emailInput = page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
  await emailInput.waitFor({ state: 'visible', timeout: 30000 });
  await emailInput.fill(email);
  await page.getByRole('button', { name: /Continue|ادامه/ }).first().click();

  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
  await passwordInput.fill(password);
  await page.locator('form button[type="submit"]').last().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 90000 });
  await page.waitForTimeout(2000);

  // fresh fixture members land on native onboarding steps first
  for (let step = 0; step < 4 && /\/create\/|\/invite-team|\/sync\//.test(new URL(page.url()).pathname); step += 1) {
    const pathname = new URL(page.url()).pathname;

    if (pathname.startsWith('/create/profile')) {
      await page.getByPlaceholder('Tim').fill('EPI');
      await page.getByPlaceholder('Apple').fill(email.split('@')[0].replace('epi.', ''));
    }

    const skip = page.getByRole('button', { name: /Skip|رد شدن|بعدا|بعداً/ });
    const next = (await skip.count()) > 0 ? skip.first() : page.getByRole('button', { name: /Continue|ادامه/ }).last();

    await next.click();
    await page.waitForURL((url) => url.pathname !== pathname, { timeout: 30000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }

  return { context, page };
};

const visibleRecordNames = (page) =>
  page.evaluate(() => [...new Set((document.body.innerText.match(/EPI-[TE]-\d{4}/g) ?? []))]);

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const esfahanRecordId = recordIdByName('EPI-E-0001');
  const tehranRecordId = recordIdByName('EPI-T-0001');
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const results = {};
  const checks = [];

  try {
    for (const [userKey, ownPrefix, otherPrefix, otherRecordId] of [
      ['tehran', 'EPI-T-', 'EPI-E-', esfahanRecordId],
      ['esfahan', 'EPI-E-', 'EPI-T-', tehranRecordId],
    ]) {
      const { context, page } = await login(browser, secrets.users[userKey].email, secrets.users[userKey].password);

      await page.goto(`${FRONT}/objects/epiWorkRecords`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => /EPI-[TE]-\d{4}/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => undefined);
      await page.waitForTimeout(1500);
      const tableNames = await visibleRecordNames(page);
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `ui-${userKey}-table.png`) });

      await page.goto(`${FRONT}/object/${ledger.objects.workRecord.nameSingular}/${otherRecordId}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(5000);
      const otherRecordNames = await visibleRecordNames(page);
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `ui-${userKey}-other-record.png`) });

      results[userKey] = {
        tableRows: tableNames.length,
        tableOwnRows: tableNames.filter((name) => name.startsWith(ownPrefix)).length,
        tableOtherRows: tableNames.filter((name) => name.startsWith(otherPrefix)).length,
        otherRecordVisibleNames: otherRecordNames,
      };
      checks.push({
        name: `ui.${userKey}.table-only-own-scope`,
        passed: results[userKey].tableOwnRows > 0 && results[userKey].tableOtherRows === 0,
      });
      checks.push({
        name: `ui.${userKey}.other-scope-record-url-not-rendered`,
        passed: !otherRecordNames.some((name) => name.startsWith(otherPrefix)),
      });

      await context.close();
    }
  } finally {
    await browser.close();
  }

  const evidence = { front: FRONT, generatedAt: new Date().toISOString(), results, checks };

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'ui-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  checks.forEach((check) => console.log(check.passed ? 'PASS' : 'FAIL', check.name));
  console.log(JSON.stringify(results));

  if (!checks.every((check) => check.passed)) process.exit(1);
};

main().catch((error) => {
  console.error('UI_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

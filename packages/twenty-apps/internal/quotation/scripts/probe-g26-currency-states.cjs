// G26 residual: authorized active vs unavailable currency catalog states.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../../../..');
const outDir = path.join(
  root,
  'docs/architecture/goal-040/verification-r02-owner-readiness',
  'g26-currency-states-' + Date.now(),
);
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const state =
  process.env.CRM129_AUTH_STATE ||
  path.join(os.tmpdir(), 'crm129-uat3001-auth.json');

const select = (query) => {
  assert.match(query.trim(), /^select\s/i);
  return execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const catalog = JSON.parse(
    select(
      'select coalesce(json_agg(x),\'[]\'::json)::text from (select code, name, "isActive", "isDefault" from "' +
        schema +
        '"."_quotationCurrency" where "deletedAt" is null order by code) x',
    ),
  );
  const active = catalog.filter((row) => row.isActive === true);
  const inactive = catalog.filter((row) => row.isActive !== true);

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
  await page.goto('http://localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page
    .getByRole('button', { name: /فهرست قیمت جدید/ })
    .filter({ hasText: /\S/ })
    .first()
    .click();
  const form = page.getByTestId('record-creation-form');
  await form.waitFor({ state: 'visible' });
  await form.getByText('ریال ایران', { exact: true }).waitFor({ state: 'visible' });
  await form.getByText('ریال ایران', { exact: true }).click();
  await page.getByText('ریال ایران', { exact: true }).filter({ visible: true }).last().waitFor({
    state: 'visible',
  });
  // Dropdown options only (role=option), not the background list table.
  const optionTexts = await page
    .getByRole('option')
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.innerText || node.textContent || '').trim()),
    );
  await page.screenshot({
    path: path.join(outDir, 'g26-currency-selector.png'),
    fullPage: true,
  });
  await browser.close();

  const evidence = {
    head: execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim(),
    catalog,
    activeCodes: active.map((row) => row.code),
    inactiveCodes: inactive.map((row) => row.code),
    selectorVisibleActive: 'ریال ایران',
    dropdownOptions: optionTexts,
    assertion: {
      activeSelectable: active.some((row) => row.code === 'IRR'),
      catalogHasNoInactive: inactive.length === 0,
      dropdownOnlyActiveCatalog: optionTexts.every(
        (text) => /ریال ایران|IRR/.test(text) && !/\bUSD\b|\bEUR\b|دلار|یورو/.test(text),
      ),
    },
  };
  fs.writeFileSync(
    path.join(outDir, 'g26-currency-states.json'),
    JSON.stringify(evidence, null, 2),
  );
  console.log('G26_CURRENCY_STATES', outDir);
  console.log(JSON.stringify(evidence, null, 2));
  assert.equal(evidence.assertion.activeSelectable, true);
  assert.equal(evidence.assertion.catalogHasNoInactive, true);
  assert.equal(evidence.assertion.dropdownOnlyActiveCatalog, true);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

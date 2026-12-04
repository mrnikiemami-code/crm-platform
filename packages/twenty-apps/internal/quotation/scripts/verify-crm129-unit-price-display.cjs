// Focused proof for architect tip 3c4815c51f on :3001.
// 1) CatalogItem detail shows only one unit (legacy text absent)
// 2) IRR without fraction; USD with two decimals
// 3) Exact 6-digit unitPriceExact unchanged on the wire
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = String(remote.apiUrl).replace(/\/$/, '');
const token = remote.apiKey;

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'crm129-unit-price-display');

const IRR_PRICE_ID = '00f20b0f-1368-4d37-81cb-50ebb323782f';
const IRR_EXACT = '1000990.000000';
const IRR_FA = '۱٬۰۰۰٬۹۹۰';
const USD_PRICE_ID = '293d0d94-caaa-4bb9-a45a-8d94ab8161b8';
const USD_EXACT = '250.500000';
const USD_FA = '۲۵۰٫۵۰';
const CATALOG_ITEM_ID = '000ed749-451a-4b8d-bc6c-c417112f4cc3';

const results = [];
const record = (check, status, detail) => {
  results.push({ check, status, detail });
  console.log(`${status} ${check} :: ${JSON.stringify(detail).slice(0, 420)}`);
};

const gql = async (query) => {
  const response = await fetch(`${apiBase}/graphql`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query }),
  });
  return response.json();
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const item = (
    await gql(`query {
      catalogItem(filter: { id: { eq: "${CATALOG_ITEM_ID}" } }) {
        id name unit unitRecordId unitRecord { id name }
      }
    }`)
  )?.data?.catalogItem;
  record('setup/item', item?.unitRecordId ? 'PASS' : 'FAIL', item);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message.slice(0, 180)));

  // Force a cold document load so Vite serves the tip-of-branch Host modules.
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2000);

  // --- 1. one unit ---
  await page.goto(`${BASE}/object/catalogItem/${CATALOG_ITEM_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(6000);
  const unitUi = await page.evaluate((expectedUnitName) => {
    const lines = (document.body.innerText || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const unitLines = lines.filter((line) => /واحد/.test(line));
    return {
      hasLegacyLabel: unitLines.some((line) => /قدیمی/.test(line) || line === 'واحد'),
      hasAuthoritative: unitLines.some((line) => line.includes('واحد اندازه‌گیری')),
      showsUnitName: expectedUnitName ? lines.some((line) => line.includes(expectedUnitName)) : false,
      unitLines: unitLines.slice(0, 16),
    };
  }, item?.unitRecord?.name ?? null);
  record(
    'unit/only-one-visible',
    unitUi.hasAuthoritative && !unitUi.hasLegacyLabel ? 'PASS' : 'FAIL',
    unitUi,
  );
  await page.screenshot({ path: path.join(OUT_DIR, '01-catalog-one-unit.png') });

  const assertPrice = async (label, priceId, exact, faDisplay) => {
    const before = await gql(`query {
      price(filter: { id: { eq: "${priceId}" } }) {
        id unitPriceExact priceList { currencyCode }
      }
    }`);
    await page.goto(`${BASE}/object/price/${priceId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(5500);
    const display = await page.evaluate((expected) => {
      const body = document.body.innerText || '';
      const lines = body
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      return {
        hasExpected: body.includes(expected),
        hasRawExactSix: body.includes('.000000') || /[۰-۹0-9]+[٫.][۰-۹0-9]{6}/.test(body),
        rawHits: lines.filter((line) => /\d+\.\d{6}/.test(line) || /[۰-۹]+[٫.][۰-۹]{6}/.test(line)).slice(0, 8),
        moneyish: lines.filter((line) => /[۰-۹0-9]/.test(line) && (line.includes('٬') || line.includes('٫') || line.includes('.') || line.includes(','))).slice(0, 12),
      };
    }, faDisplay);
    const after = await gql(`query {
      price(filter: { id: { eq: "${priceId}" } }) { id unitPriceExact }
    }`);
    record(`price/${label}-display`, display.hasExpected && !display.hasRawExactSix ? 'PASS' : 'FAIL', {
      currency: before?.data?.price?.priceList?.currencyCode ?? null,
      faDisplay,
      display,
    });
    record(
      `price/${label}-exact-storage`,
      before?.data?.price?.unitPriceExact === exact &&
        after?.data?.price?.unitPriceExact === exact
        ? 'PASS'
        : 'FAIL',
      {
        exact,
        before: before?.data?.price?.unitPriceExact ?? null,
        after: after?.data?.price?.unitPriceExact ?? null,
      },
    );
    await page.screenshot({ path: path.join(OUT_DIR, `02-price-${label}.png`) });
  };

  await assertPrice('irr', IRR_PRICE_ID, IRR_EXACT, IRR_FA);
  await assertPrice('usd', USD_PRICE_ID, USD_EXACT, USD_FA);

  // Chip on catalog record: no raw six-digit amount, formatted IRR present somewhere.
  await page.goto(`${BASE}/object/catalogItem/${CATALOG_ITEM_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  const chip = await page.evaluate(() => {
    const body = document.body.innerText || '';
    return {
      hasRawSix: /\d+\.\d{6}/.test(body) || /[۰-۹]+[٫.][۰-۹]{6}/.test(body),
      hasGrouped: /[۰-۹]٬[۰-۹]{3}/.test(body),
      hasUsdStyle: body.includes('۲۵۰٫۵۰') || body.includes('250.50'),
    };
  });
  record('price/catalog-chip-formatted', !chip.hasRawSix && chip.hasGrouped ? 'PASS' : 'FAIL', chip);
  await page.screenshot({ path: path.join(OUT_DIR, '03-catalog-chips.png') });

  await browser.close();
  const failures = results.filter((entry) => entry.status === 'FAIL');
  console.log(
    `SUMMARY pass=${results.filter((entry) => entry.status === 'PASS').length} fail=${failures.length}`,
  );
  fs.writeFileSync(path.join(OUT_DIR, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failures.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FAIL', error.message);
  process.exit(1);
});

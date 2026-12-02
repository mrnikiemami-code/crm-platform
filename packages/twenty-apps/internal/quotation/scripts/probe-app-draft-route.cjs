// Tries the app's draft route from the operator's session with a minimal computed
// payload, to see whether the simple body is accepted without the client totals.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `probe-${Date.now()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

(async () => {
  const row = runSql(
    `select p."itemId" || '|' || p."unitPriceExact" || '|' || i.name || '|' || i.kind || '|' || coalesce(i.unit, '')
       from "${SCHEMA}"."_price" p join "${SCHEMA}"."_catalogItem" i on i.id = p."itemId"
       where p."deletedAt" is null and p."unitPriceExact" is not null
         and (p."validFrom" is null or p."validFrom" <= now())
         and (p."validTo" is null or p."validTo" >= now())
       order by p."updatedAt" desc limit 1;`,
  );
  const [id, exact, name, kind, unit] = row.split('|');
  const personId = runSql(`select id from "${SCHEMA}".person where "deletedAt" is null limit 1;`);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);

  const answer = await page.evaluate(async (body) => {
    const response = await fetch('/s/quotation/save-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.text()).slice(0, 400) };
  }, {
    status: 'DRAFT',
    customerType: 'PERSON',
    personId,
    companyId: null,
    name: `probe-${Date.now()}`,
    paymentTerms: 'نقد',
    taxPolicy: 'IR_VAT_9',
    displayMoneyUnit: 'RIAL',
    documentDiscountKind: 'NONE',
    documentDiscountPercentText: '',
    documentDiscountAmountText: '',
    lines: [{
      clientLineId: 'l1',
      catalogItemId: id,
      kind,
      name,
      description: null,
      unit,
      quantityText: '2',
      unitPriceText: (BigInt(exact.replace('.', '')) / 10n / 1_000_000n).toString(),
      moneyUnit: 'TOMAN',
      discountKind: 'AMOUNT',
      discountPercentText: '',
      discountAmountText: '',
    }],
  });

  console.log(JSON.stringify(answer, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

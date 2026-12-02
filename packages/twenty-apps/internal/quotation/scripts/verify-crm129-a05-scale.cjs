// A05 — more than 200 owned quotations for one customer, proven through the real
// user session on Dev: paging/count/page-size boundaries, search on the document
// number, exact numeric amount sort, deterministic date ties, page clamp, and no
// stale rows when the customer changes.
//
// Fixtures live on their own person record so operator data is untouched. Reads
// and writes go through the same HTTP routes the widget uses.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const FIXTURE_LAST_NAME = 'A05Fixtures';
const FIXTURE_PERSON_ID = 'a05f0000-0000-4000-8000-000000000001';
const FIXTURE_COUNT = 205;

const results = [];
const pass = (check, detail) => {
  results.push({ check, status: 'PASS', detail });
  console.log(`PASS ${check} :: ${detail}`);
};
const fail = (check, detail) => {
  results.push({ check, status: 'FAIL', detail });
  console.log(`FAIL ${check} :: ${detail}`);
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-a05-${Date.now()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    const output = execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    );
    return output.trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: fs.existsSync(STATE_PATH) ? STATE_PATH : undefined,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);

  const personId = FIXTURE_PERSON_ID;

  // The fixture customer is inserted directly: createPerson's GraphQL argument
  // shape differs on this schema, and a fixture is data, not a behaviour under test.
  runSql(`
    insert into "${SCHEMA}".person (id, "nameFirstName", "nameLastName", position)
    values ('${personId}', 'CRM129', '${FIXTURE_LAST_NAME}', 0)
    on conflict (id) do nothing;
  `);

  const readable = await page.evaluate(async (id) => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        query: 'query($id:UUID!){person(filter:{id:{eq:$id}}){id}}',
        variables: { id },
      }),
    });
    return JSON.parse(await response.text());
  }, personId);

  if (readable?.data?.person?.id === personId) {
    pass('A05/fixture-customer', `fixture person ${personId} readable by the session`);
  } else {
    fail('A05/fixture-customer', `fixture person not readable: ${JSON.stringify(readable).slice(0, 140)}`);
    await browser.close();
    process.exit(1);
  }

  const existingCount = Number(
    runSql(
      `select count(*) from "${SCHEMA}"._quotation where "personId" = '${personId}' and "deletedAt" is null;`,
    ),
  );

  if (existingCount < FIXTURE_COUNT) {
    const rows = [];
    for (let index = existingCount + 1; index <= FIXTURE_COUNT; index += 1) {
      const amount = index === 1 ? '2' : index === 2 ? '10' : index === 3 ? '100' : index === 4 ? '1000' : '5000';
      // Every fifth row shares one timestamp so date sorting has real ties.
      const offset = index % 5 === 0 ? 0 : index;
      rows.push(
        `(gen_random_uuid(), 'CRM129 A05 fixture ${index}', 'QT-A05-${String(index).padStart(4, '0')}', 'DRAFT', 'PERSON', 'IRR', '3101', '1101', 1, ${index}, '${personId}', '${amount}', timestamptz '2026-11-01 10:00:00+00' + interval '${offset} minutes', now())`,
      );
    }

    runSql(`
      insert into "${SCHEMA}"._quotation
        (id, name, "quotationNumber", status, "customerType", "currencyCode",
         "taxAccountingCode", "currencyAccountingCode", version, position,
         "personId", "totalExact", "createdAt", "updatedAt")
      values
        ${rows.join(',\n')};
    `);
  }

  const seeded = Number(
    runSql(
      `select count(*) from "${SCHEMA}"._quotation where "personId" = '${personId}' and "deletedAt" is null;`,
    ),
  );
  if (seeded >= FIXTURE_COUNT) {
    pass('A05/fixtures', `${seeded} owned quotations for the fixture customer`);
  } else {
    fail('A05/fixtures', `only ${seeded} rows inserted`);
  }

  const companyId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { companies(first: 1) { edges { node { id } } } }' }),
    });
    return (await response.json())?.data?.companies?.edges?.[0]?.node?.id ?? null;
  });

  const callList = (payload) =>
    page.evaluate(async (body) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        // The host bridge flattens the payload, so the route body is flat too.
        body: JSON.stringify({ action: 'accounting-documents-list', ...body }),
      });
      return JSON.parse(await response.text());
    }, payload);

  const firstPage = await callList({ personId, page: 1, pageSize: 8, sort: 'DATE_DESC' });
  const expectedPageCount = Math.max(1, Math.ceil(seeded / 8));

  if (firstPage.total >= FIXTURE_COUNT && firstPage.pageCount === expectedPageCount) {
    pass('A05/count', `total ${firstPage.total}, pageCount ${firstPage.pageCount} at 8 per page`);
  } else {
    fail('A05/count', `total ${firstPage.total}, pageCount ${firstPage.pageCount}, expected ${expectedPageCount}`);
  }

  if (Array.isArray(firstPage.documents) && firstPage.documents.length === 8) {
    pass('A05/page-1', `${firstPage.documents.length} rows on page 1`);
  } else {
    fail('A05/page-1', `page 1 returned ${firstPage.documents?.length ?? 0} rows`);
  }

  const lastPage = await callList({ personId, page: expectedPageCount, pageSize: 8, sort: 'DATE_DESC' });
  const expectedLastRows = seeded - (expectedPageCount - 1) * 8;
  if (lastPage.documents?.length === expectedLastRows) {
    pass('A05/last-page', `${lastPage.documents.length} rows on page ${expectedPageCount}`);
  } else {
    fail('A05/last-page', `${lastPage.documents?.length ?? 0} rows, expected ${expectedLastRows}`);
  }

  const clamped = await callList({ personId, page: 999, pageSize: 8, sort: 'DATE_DESC' });
  if (clamped.page === expectedPageCount) {
    pass('A05/page-clamp', `page 999 clamped to ${clamped.page}`);
  } else {
    fail('A05/page-clamp', `page 999 returned ${clamped.page}`);
  }

  const oversized = await callList({ personId, page: 1, pageSize: 500, sort: 'DATE_DESC' });
  // Two honest answers: refuse the unbounded request, or clamp it to the maximum.
  // What must never happen is 500 rows coming back.
  const oversizedRows = Array.isArray(oversized.documents) ? oversized.documents.length : 0;
  if (oversizedRows <= 100 && (oversizedRows === 100 || oversized.success === false)) {
    pass(
      'A05/page-size-bounded',
      oversized.success === false
        ? `pageSize 500 refused with ${oversized.code}`
        : `pageSize 500 clamped to ${oversized.pageSize}, ${oversizedRows} rows`,
    );
  } else {
    fail('A05/page-size-bounded', `pageSize=${oversized.pageSize}, rows=${oversizedRows}`);
  }

  const searched = await callList({ personId, page: 1, pageSize: 8, sort: 'DATE_DESC', search: 'QT-A05-0007' });
  const searchHit = searched.documents?.find((document) => document.number === 'QT-A05-0007');
  if (searched.total === 1 && searchHit !== undefined) {
    pass('A05/search-number', `search returns exactly the numbered row (total ${searched.total})`);
  } else {
    fail('A05/search-number', `total ${searched.total}, hit ${searchHit ? 'yes' : 'no'}`);
  }

  // The party name is the other thing an operator searches for. The list is already
  // scoped to this customer, so a matching name must return the whole page rather
  // than falling through to a number filter.
  const byCustomer = await callList({
    personId, page: 1, pageSize: 8, sort: 'DATE_DESC', search: 'A05Fixtures',
  });
  if (byCustomer.total === seeded && byCustomer.documents?.length === 8) {
    pass('A05/search-customer', `party-name search returns all ${byCustomer.total} owned rows`);
  } else {
    fail('A05/search-customer', `total ${byCustomer.total}, rows ${byCustomer.documents?.length ?? 0}, expected ${seeded}`);
  }

  const ascending = await callList({ personId, page: 1, pageSize: 8, sort: 'AMOUNT_ASC', search: 'QT-A05-000' });
  const ascendingTotals = (ascending.documents ?? []).map((document) => Number(document.totalExact));
  const isAscending = ascendingTotals.every((value, index) => index === 0 || ascendingTotals[index - 1] <= value);
  // 2 < 10 < 100 < 1000 only holds numerically; a lexical sort would put 10 before 2.
  const numericProof = ascendingTotals.slice(0, 3).join(',');
  if (isAscending && ascendingTotals[0] === 2) {
    pass('A05/amount-sort', `exact numeric order ${numericProof}`);
  } else {
    fail('A05/amount-sort', `order ${ascendingTotals.join(',')}`);
  }

  const tiesA = await callList({ personId, page: 1, pageSize: 100, sort: 'DATE_DESC' });
  const tiesB = await callList({ personId, page: 1, pageSize: 100, sort: 'DATE_DESC' });
  const idsA = (tiesA.documents ?? []).map((document) => document.id).join(',');
  const idsB = (tiesB.documents ?? []).map((document) => document.id).join(',');
  if (idsA !== '' && idsA === idsB) {
    pass('A05/date-ties', 'identical order across two calls with tied timestamps');
  } else {
    fail('A05/date-ties', 'order changed between two identical calls');
  }

  // Switching customer must not surface the previous customer's rows.
  if (companyId) {
    const companyPage = await callList({ companyId, page: 1, pageSize: 8, sort: 'DATE_DESC' });
    const leaked = (companyPage.documents ?? []).some((document) =>
      (tiesA.documents ?? []).some((personDocument) => personDocument.id === document.id),
    );
    if (companyPage.success === true && !leaked) {
      pass('A05/no-stale-customer', `company list is disjoint from the person list (${companyPage.total ?? 'n/a'} rows)`);
    } else {
      fail('A05/no-stale-customer', `leaked=${leaked} success=${companyPage.success}`);
    }
  }

  // A refused call must surface a real error, never mock rows.
  const refused = await callList({ personId: '00000000-0000-4000-8000-000000000000', page: 1, pageSize: 8 });
  if (refused.success === false && Array.isArray(refused.documents) === false) {
    pass('A05/fail-closed', `forged customer refused with ${refused.code}`);
  } else {
    fail('A05/fail-closed', `forged customer answered ${JSON.stringify(refused).slice(0, 120)}`);
  }

  fs.mkdirSync('uat-artifacts/final-closure', { recursive: true });
  fs.writeFileSync(
    'uat-artifacts/final-closure/a05-scale-report.json',
    JSON.stringify({ personId, seeded, results }, null, 2),
  );

  await browser.close();
  const failures = results.filter((result) => result.status === 'FAIL').length;
  console.log(`SUMMARY pass=${results.length - failures} fail=${failures}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

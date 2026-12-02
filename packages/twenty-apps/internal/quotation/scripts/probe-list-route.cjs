// Calls the accounting documents list route from a real signed-in browser
// context and prints the raw server answer, so a failing register is diagnosed
// from the actual response instead of guessed from the UI copy.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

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

  const ids = await page.evaluate(async () => {
    const ask = async (query) => {
      const response = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query }),
      });
      return response.text();
    };
    const people = await ask('query { people(first: 1) { edges { node { id } } } }');
    const companies = await ask('query { companies(first: 1) { edges { node { id } } } }');
    return {
      personId: JSON.parse(people)?.data?.people?.edges?.[0]?.node?.id ?? null,
      companyId: JSON.parse(companies)?.data?.companies?.edges?.[0]?.node?.id ?? null,
      peopleRaw: people.slice(0, 160),
      companiesRaw: companies.slice(0, 160),
    };
  });

  console.log('IDS', JSON.stringify(ids));

  for (const [label, payload] of [
    ['person', { personId: ids.personId, page: 1, pageSize: 8, sort: 'DATE_DESC' }],
    ['company', { companyId: ids.companyId, page: 1, pageSize: 8, sort: 'DATE_DESC' }],
  ]) {
    if (Object.values(payload)[0] === null) continue;
    const answer = await page.evaluate(async (body) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'accounting-documents-list', ...body }),
      });
      const text = await response.text(); const parsed = JSON.parse(text); return { status: response.status, code: parsed.code, message: parsed.message, total: parsed.total, page: parsed.page, pageCount: parsed.pageCount, pageSize: parsed.pageSize, docCount: Array.isArray(parsed.documents) ? parsed.documents.length : null };
    }, payload);
    console.log(label, JSON.stringify(answer));
  }

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

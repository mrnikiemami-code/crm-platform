// Probes the two server actions the register's row menu depends on, so a menu
// that never resolves is diagnosed from the real response.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);

  const out = await page.evaluate(async () => {
    const ask = async (query) => {
      const response = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query }),
      });
      return JSON.parse(await response.text());
    };
    const route = async (body) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return JSON.parse(await response.text());
    };

    const people = await ask('query { people(first: 1) { edges { node { id } } } }');
    const companies = await ask('query { companies(first: 1) { edges { node { id } } } }');
    const personId = people?.data?.people?.edges?.[0]?.node?.id;
    const companyId = companies?.data?.companies?.edges?.[0]?.node?.id;

    const personList = await route({
      action: 'accounting-documents-list', personId, page: 1, pageSize: 8, sort: 'DATE_DESC',
    });
    const companyList = await route({
      action: 'accounting-documents-list', companyId, page: 1, pageSize: 8, sort: 'DATE_DESC',
    });

    const firstPersonDoc = personList.documents?.[0];
    const lifecycle = firstPersonDoc
      ? await route({ action: 'get-lifecycle', quotationId: firstPersonDoc.id })
      : null;

    return {
      personTotal: personList.total,
      personDocs: Array.isArray(personList.documents) ? personList.documents.length : null,
      companyTotal: companyList.total,
      companyDocs: Array.isArray(companyList.documents) ? companyList.documents.length : null,
      firstPersonDocId: firstPersonDoc?.id ?? null,
      lifecycleKeys: lifecycle === null ? null : Object.keys(lifecycle),
      lifecycleOk: lifecycle?.success ?? null,
      lifecycleCode: lifecycle?.code ?? null,
      lifecycleMessage: lifecycle?.message ?? null,
      contentEditable: lifecycle?.contentEditable ?? null,
      actions: Array.isArray(lifecycle?.actions) ? lifecycle.actions.slice(0, 3) : lifecycle?.actions ?? null,
    };
  });

  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

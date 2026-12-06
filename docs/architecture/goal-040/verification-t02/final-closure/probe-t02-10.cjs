const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');

const runSql = (sql) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
    { input: sql, encoding: 'utf8' },
  ).trim();

(async () => {
  const ready = runSql(
    `select id || '|' || version::text from "workspace_aemygqnvl0yhlv0fg3qwjt525"._quotation
      where status = 'READY_TO_SEND' and "deletedAt" is null
      order by "updatedAt" desc limit 1;`,
  );
  console.log('readyRow', ready || '(none)');
  let qid;
  let version;
  if (ready) {
    [qid, version] = ready.split('|');
    version = Number(version);
  }

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: process.env.CRM129_AUTH_STATE,
    locale: 'fa-IR',
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/people', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(1500);

  if (!qid) {
    console.log('no READY fixture left; cannot probe');
    await browser.close();
    return;
  }

  const life = await page.evaluate(async (quotationId) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'get-lifecycle', quotationId }),
    });
    return response.json();
  }, qid);
  console.log(
    'life',
    JSON.stringify({
      status: life.lifecycle?.status,
      version: life.lifecycle?.version,
      actions: life.lifecycle?.actions?.map((action) => action.toStatus),
    }),
  );

  const repeat = await page.evaluate(
    async ({ quotationId, version: observedVersion }) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'transition',
          quotationId,
          toStatus: 'READY_TO_SEND',
          version: observedVersion,
        }),
      });
      return { http: response.status, body: await response.json() };
    },
    { quotationId: qid, version: Number(life.lifecycle?.version || version) },
  );
  console.log('repeat', JSON.stringify(repeat));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

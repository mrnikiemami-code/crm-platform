// Read-only: which connection exposes eligible (auto-transferable) parties?
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (query) => execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-F', '|', '-c', query], { encoding: 'utf8' }).trim();

(async () => {
  const connections = sql(
    `select id, name, coalesce("financialSettings"->>'mockProfile','-'), "isDefault" from ${W}."_accountingConnection" where "deletedAt" is null and "adapterId" = 'mock' and "isActive" = true order by "isDefault" desc, "createdAt" limit 6;`,
  )
    .split('\n')
    .map((line) => line.split('|'));

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);

  for (const [id, name, profile, isDefault] of connections) {
    const payload = await page.evaluate(
      async ({ connectionId }) => {
        const response = await fetch('/rest/quotation/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action: 'accounting-import-preview-parties-page', connectionId, cursor: null, pageSize: 100, search: '', refresh: true }),
        });
        return { status: response.status, body: await response.json() };
      },
      { connectionId: id },
    );
    const rows = payload.body?.page?.rows ?? [];
    if (payload.body?.success !== true) console.log('REFUSAL', id, JSON.stringify(payload.body).slice(0, 200));
    const auto = rows.filter((row) => row.autoEligible === true && ['LINK_SUGGESTED', 'NEEDS_CRM_RECORD', 'REMOTE_CHANGED'].includes(row.decision));
    console.log('ELIGIBLE_IDS', id, JSON.stringify(auto.map((row) => [row.externalPartyId, row.decision, row.fullName])));
    const summary = rows.reduce((accumulator, row) => {
      const key = `${row.decision}`;
      accumulator[key] = (accumulator[key] ?? 0) + 1;
      return accumulator;
    }, {});
    const creates = rows.filter((row) => row.decision === 'NEEDS_CRM_RECORD' && row.autoEligible === true);
    const sampleCreate = creates[0];
    console.log(
      JSON.stringify({
        id,
        name,
        profile,
        isDefault,
        status: payload.status,
        rowCount: rows.length,
        summary,
        autoEligible: auto.length,
        freshCreate: creates.length,
        sampleCreate: sampleCreate && {
          externalPartyId: sampleCreate.externalPartyId,
          fullName: sampleCreate.fullName,
          nationalCode: sampleCreate.nationalCode,
        },
      }),
    );
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

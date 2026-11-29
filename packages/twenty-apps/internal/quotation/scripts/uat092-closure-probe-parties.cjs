// Read-only dump of the default connection's party preview rows.
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const W = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (query) => execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-At', '-c', query], { encoding: 'utf8' }).trim();

(async () => {
  const connectionId = sql(`select id from ${W}."_accountingConnection" where "deletedAt" is null and "isActive" = true order by "isDefault" desc, "createdAt" limit 1;`);
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(9000);
  const dump = await page.evaluate(
    async ({ connectionId }) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'accounting-import-preview-parties-page', connectionId, cursor: null, pageSize: 100, search: '', refresh: true }),
      });
      return response.json();
    },
    { connectionId },
  );
  const rows = dump?.page?.rows ?? [];
  console.log('ROW_COUNT', rows.length, 'KEYS', Object.keys(dump?.page ?? {}).join(','));
  const summary = rows.reduce((accumulator, row) => {
    const key = `${row.decision}|${row.autoEligible}`;
    accumulator[key] = (accumulator[key] ?? 0) + 1;
    return accumulator;
  }, {});
  console.log('DECISION_SUMMARY', JSON.stringify(summary));
  for (const decision of ['NEEDS_CRM_RECORD', 'LINK_SUGGESTED', 'REMOTE_CHANGED', 'IN_SYNC', 'AMBIGUOUS_CRM_MATCH', 'DUPLICATE_REMOTE_CODE']) {
    const sample = rows.find((row) => row.decision === decision);
    console.log(decision, JSON.stringify(sample && {
      externalPartyId: sample.externalPartyId,
      fullName: sample.fullName,
      autoEligible: sample.autoEligible,
      suggestedInternalPartyId: sample.suggestedInternalPartyId,
      warnings: sample.warnings,
    }));
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

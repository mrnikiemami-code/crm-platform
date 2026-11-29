const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const CONNECTION = '8343ab54-eb2a-4fe2-bef9-403691f113b5';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(9000);
  const payload = await page.evaluate(async ({ connectionId }) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'accounting-import-preview-parties-page', connectionId, cursor: null, pageSize: 100, search: '', refresh: true }),
    });
    return { status: response.status, body: await response.json() };
  }, { connectionId: CONNECTION });
  console.log('STATUS', payload.status, 'KEYS', Object.keys(payload.body ?? {}).join(','));
  console.log('BODY', JSON.stringify(payload.body).slice(0, 400));
  const rows = payload.body?.page?.rows ?? [];
  console.log('ROWS', rows.length);
  const eligible = rows.filter((row) => ['LINK_SUGGESTED', 'NEEDS_CRM_RECORD', 'REMOTE_CHANGED'].includes(row.decision) && row.autoEligible === true);
  console.log('ELIGIBLE', JSON.stringify(eligible.map((row) => [row.externalPartyId, row.decision, row.fullName, row.nationalCode])));
  const blocked = rows.filter((row) => row.decision === 'DUPLICATE_REMOTE_CODE').map((row) => [row.externalPartyId, row.fullName, row.warnings]);
  console.log('BLOCKED', JSON.stringify(blocked));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

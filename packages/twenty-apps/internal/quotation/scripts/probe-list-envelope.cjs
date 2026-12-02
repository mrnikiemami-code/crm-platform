// Prints the raw body of the accounting-documents-list HTTP route for one party,
// so the page-size/count assertions read the real envelope instead of guessing it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const FIXTURE_PERSON_ID = 'a05f0000-0000-4000-8000-000000000001';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(4000);

  const answer = await page.evaluate(async (personId) => {
    const response = await fetch('/rest/quotation/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        action: 'accounting-documents-list',
        payload: { personId, page: 1, pageSize: 8, sort: 'DATE_DESC' },
      }),
    });
    const text = await response.text();
    return { status: response.status, body: text.slice(0, 900) };
  }, FIXTURE_PERSON_ID);

  console.log(JSON.stringify(answer, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

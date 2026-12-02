// Compares a read action and a draft write from the same browser session, to tell
// an authentication problem apart from an authorization one.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(5000);

  const answer = await page.evaluate(async () => {
    const call = async (body) => {
      const response = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return { status: response.status, body: (await response.text()).slice(0, 220) };
    };
    const draft = await call({ action: 'save-draft', personId: null, companyId: null, lines: [] });
    const list = await call({ action: 'accounting-documents-list', personId: 'a05f0000-0000-4000-8000-000000000001', page: 1, pageSize: 2, sort: 'DATE_DESC' }); return { draft, list, cookies: document.cookie.length };
  });

  console.log(JSON.stringify(answer, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// T09 localhost smoke: navigate core surfaces on :3001; origin must never leave localhost:3001.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const EXPECTED_ORIGIN = new URL(BASE).origin;
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t09/final-closure');
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
fs.mkdirSync(outDir, { recursive: true });

const results = { stamp, base: BASE, routes: {} };

const pass = (id, detail) => {
  results.routes[id] = { status: 'PASS', detail };
  console.log('PASS', id);
};
const fail = (id, error) => {
  results.routes[id] = { status: 'FAIL', error: String(error?.message || error).slice(0, 500) };
  console.error('FAIL', id, error);
};

const assertLocal = (page, label) => {
  const origin = new URL(page.url()).origin;
  assert.equal(origin, EXPECTED_ORIGIN, `${label}: left localhost (${page.url()})`);
  return { origin, path: new URL(page.url()).pathname + new URL(page.url()).search };
};

(async () => {
  assert.ok(fs.existsSync(state), 'auth state missing — run crm129-login-3001.cjs first');
  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });
  const context = await browser.newContext({
    storageState: state,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  const routes = [
    { id: 'root', path: '/' },
    { id: 'people', path: '/objects/people' },
    { id: 'price-lists', path: '/objects/priceLists' },
    { id: 'accounting-settings', path: '/objects/accountingConnections' },
  ];

  try {
    for (const route of routes) {
      try {
        await page.goto(BASE + route.path, { waitUntil: 'domcontentloaded', timeout: 120000 });
        // Skeleton loaders render before hydration; wait for real text instead of a fixed delay.
        await page
          .waitForFunction(() => document.body.innerText.trim().length > 20, undefined, { timeout: 45000 })
          .catch(() => undefined);
        await page.waitForTimeout(800);
        const loc = assertLocal(page, route.id);
        const bodyLen = await page
          .locator('body')
          .innerText()
          .then((text) => text.length)
          .catch(() => 0);
        assert.ok(bodyLen > 20, 'empty body');
        pass(route.id, { ...loc, bodyLen });
      } catch (error) {
        fail(route.id, error);
      }
    }
    await page.screenshot({ path: path.join(outDir, `t09-localhost-smoke-${stamp}.png`), fullPage: false });
  } finally {
    await browser.close();
  }

  const outFile = path.join(outDir, `t09-localhost-smoke-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(outDir, 't09-localhost-smoke-latest.json'), JSON.stringify(results, null, 2));
  console.log('WROTE', outFile);

  const failed = Object.entries(results.routes).filter(([, value]) => value.status === 'FAIL');
  if (failed.length) process.exit(1);
  console.log('T09_LOCALHOST_SMOKE_OK');
  process.exit(0);
})().catch((error) => {
  console.error('T09_LOCALHOST_SMOKE_CRASH', String(error?.message || error).slice(0, 500));
  process.exit(1);
});

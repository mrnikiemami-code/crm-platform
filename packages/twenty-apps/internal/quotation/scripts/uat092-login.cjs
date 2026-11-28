// Real browser login on Dev :3002 through the actual workspace sign-in form.
// Saves the authenticated storage state for the UAT-092 regression checks.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const EMAIL = process.argv[2] ?? 'pilot.b@local.test';
const PASSWORD = process.argv[3] ?? 'PilotPass123!';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('[pageerror]', String(error).slice(0, 300)));

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const emailInput = page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
  await emailInput.waitFor({ state: 'visible', timeout: 30000 });
  await emailInput.fill(EMAIL);
  await page.getByRole('button', { name: 'ادامه' }).click();

  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
  await passwordInput.fill(PASSWORD);
  const submit = page.locator('form button[type="submit"]').last();
  if (await submit.count()) {
    await submit.click();
  } else {
    await page.getByRole('button', { name: /ادامه|ورود/ }).last().click();
  }

  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 60000 });
  await page.waitForTimeout(3000);
  console.log('LOGGED_IN_URL', page.url());
  console.log('WORKSPACE', await page.evaluate(() => window.location.hostname));
  await context.storageState({ path: STATE_PATH });
  console.log('STATE', STATE_PATH);
  await browser.close();
})().catch((error) => { console.error('LOGIN_FAIL', String(error).split('\n')[0]); process.exit(1); });

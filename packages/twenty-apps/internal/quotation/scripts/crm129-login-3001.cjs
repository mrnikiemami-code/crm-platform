// Logs in against the current-checkout Vite Host on :3001 and saves its storage
// state, which the UX harness needs because cookies are host-scoped per port.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const EMAIL = process.argv[2] ?? 'pilot.b@local.test';
const PASSWORD = process.argv[3] ?? 'PilotPass123!';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('[pageerror]', String(error).slice(0, 200)));

  const response = await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  console.log('WELCOME_STATUS', response?.status() ?? null, page.url());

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

  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 90000 });
  await page.waitForTimeout(3000);
  console.log('LOGGED_IN_URL', page.url());
  console.log('WORKSPACE', await page.evaluate(() => window.location.hostname));
  await context.storageState({ path: STATE_PATH });
  console.log('STATE', STATE_PATH);
  await browser.close();
})().catch((error) => { console.error('LOGIN_FAIL', String(error).split('\n')[0]); process.exit(1); });

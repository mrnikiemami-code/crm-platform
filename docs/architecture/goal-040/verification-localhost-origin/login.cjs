// Real browser sign-in on the app origin through the workspace sign-in form.
// Cookies are host-scoped, so the app-origin session is separate from any
// earlier subdomain one and has to be established on its own.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const EMAIL = process.argv[2] ?? 'pilot.b@local.test';
const PASSWORD = process.argv[3] ?? 'PilotPass123!';
const STATE_PATH =
  process.env.CRM_STATE ??
  path.join(os.tmpdir(), `crm129-origin-auth-${CHANNEL}.json`);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    locale: 'fa-IR',
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  console.log('WELCOME_URL', page.url());

  const emailInput = page
    .locator('input[type="email"], input[autocomplete="email"], input[name="email"]')
    .first();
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
  await page.waitForTimeout(4000);

  // Onboarding asks for a profile before the app opens; the pilot account had
  // never filled one in, so complete it the way a person would.
  if (page.url().includes('/create/profile')) {
    await page.getByPlaceholder('Tim').waitFor({ state: 'visible', timeout: 30000 });
    await page.getByPlaceholder('Tim').fill('Pilot');
    await page.getByPlaceholder('Apple').fill('Bravo');
    await page.getByRole('button', { name: /ادامه|Continue/ }).last().click();
    await page.waitForURL((url) => !url.pathname.startsWith('/create/profile'), { timeout: 60000 });
    await page.waitForTimeout(5000);
  }

  console.log('LOGGED_IN_URL', page.url());
  console.log('HOSTNAME', await page.evaluate(() => window.location.hostname));

  await context.storageState({ path: STATE_PATH });
  console.log('STATE', STATE_PATH);
  await browser.close();
})().catch((error) => {
  console.error('LOGIN_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

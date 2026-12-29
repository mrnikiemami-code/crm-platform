import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

import { LoginPage } from '../../lib/pom/loginPage';

test.use({
  storageState: { cookies: [], origins: [] },
  baseURL: 'http://localhost:3000',
  colorScheme: 'light',
  launchOptions: process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH }
    : {},
});

test('CRM branding in the real built auth, onboarding and sidebar flows', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(240000);
  // Only an isolated localhost server, including its workspace subdomains.
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (
      url.protocol === 'http:' &&
      url.port === '3000' &&
      (url.hostname === 'localhost' || url.hostname.endsWith('.localhost'))
    ) {
      return route.continue();
    }
    return route.abort();
  });
  await page.addInitScript(() => localStorage.setItem('locale', 'en'));
  const broken: string[] = [];
  const misrouted: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/files/crm.svg') {
      misrouted.push('/files/crm.svg');
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (
      (url.pathname === '/crm.svg' || url.pathname === '/files/crm.svg' || url.pathname.startsWith('/images/icons/')) &&
      response.status() >= 400
    ) {
      broken.push(url.pathname + ':' + response.status());
    }
  });
  const loginPage = new LoginPage(page);
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const email = `r13-${suffix}@example.test`;
  const password = 'Synthetic-r13-local-only-2026!';
  const workspaceName = `CRM visual fixture ${suffix}`;
  const logo = page.locator('[style*="/crm.svg"]').first();

  await page.goto('/welcome?locale=en');
  await expect(logo).toBeVisible({ timeout: 60000 });
  await expect(page.locator('a[href*="twenty.com"], a[href*="/legal/dpa"]')).toHaveCount(0);
  await expect(page.getByText(/by continuing, you agree/i)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('r13-welcome-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(logo).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({ path: testInfo.outputPath('r13-welcome-dark.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await loginPage.clickLoginWithEmailIfVisible();
  await loginPage.typeEmail(email);
  await loginPage.clickContinueButton();
  await loginPage.typePassword(password);
  await loginPage.clickSignUpButton();

  // Source application flow mirrors the repository's onboarding regression.
  await expect(page.getByText('Create your workspace')).toBeVisible();
  await loginPage.typeWorkspaceName(workspaceName);
  await loginPage.typeSubdomain(`r13-${suffix}`);
  await loginPage.clickCreateWorkspaceButton();
  await page.waitForURL('**/workspace-activation', { timeout: 90000 });
  const spinnerMark = page.locator('img[src="/crm.svg"]').first();
  await expect(spinnerMark).toBeVisible({ timeout: 15000 });
  await page.screenshot({
    path: testInfo.outputPath('r13-onboarding.png'),
  });
  const sync = page.getByText('Import your contacts');
  const install = page.getByText('Install your first apps');
  const profile = page.getByText('Create profile');
  await expect(sync.or(install).or(profile)).toBeVisible({ timeout: 90000 });
  if (await sync.isVisible()) {
    await loginPage.clickSkipOnboardingStep();
    await expect(install.or(profile)).toBeVisible();
  }
  if (await install.isVisible()) {
    await loginPage.clickSkipOnboardingStep();
  }
  await expect(profile).toBeVisible();
  await loginPage.typeFirstName('Visual');
  await loginPage.typeLastName('Fixture');
  await loginPage.clickContinueButton();
  await expect(page.getByText('Invite your team')).toBeVisible();
  await loginPage.clickSkipOnboardingStep();

  const workspace = page.getByTestId('workspace-dropdown');
  await expect(workspace).toBeVisible({ timeout: 90000 });
  const sidebarLogo = workspace.locator('img[src$="/crm.svg"]').first();
  await expect(sidebarLogo).toBeVisible();
  // Real browser decoding and actual system theme switching, not DOM injection.
  await expect.poll(() => sidebarLogo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveClass(/light/);
  await page.screenshot({ path: testInfo.outputPath('r13-sidebar-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(sidebarLogo).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('r13-sidebar-dark.png') });
  expect(broken).toEqual([]);
  expect(misrouted).toEqual([]);
});

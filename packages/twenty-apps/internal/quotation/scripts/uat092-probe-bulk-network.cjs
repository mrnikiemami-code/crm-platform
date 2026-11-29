// Does the confirmed bulk transfer ever reach Nest? Records every accounting
// transport call the worker makes around the confirmation, with its action.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const ACCOUNTING_PAGE =
  'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();
  await context.addInitScript(() => {
    window.__confirmationResults = [];
    window.addEventListener('command-menu-item-confirmation-modal-result', (event) => {
      window.__confirmationResults.push(JSON.parse(JSON.stringify(event.detail ?? {})));
    });
  });

  // Run only against architect-provisioned disposable mock fixtures.
  if (process.env.CRM129_UAT_OWNED_FIXTURES !== '1') throw new Error('Owned mock fixtures required; do not run against operator data');
  const calls = [];
  page.on('request', (request) => {
    const url = request.url();
    if (new URL(url).pathname !== '/rest/quotation/actions') {
      return;
    }
    const body = request.postData() ?? '';
    const action = (body.match(/"action"\s*:\s*"([^"]+)"/) ?? [])[1] ?? '?';
    calls.push({ at: Date.now(), action, kind: 'request' });
    console.log('REQUEST', action);
  });
  page.on('response', async (response) => {
    if (new URL(response.url()).pathname !== '/rest/quotation/actions') {
      return;
    }
    const action = (response.request().postData() ?? '').match(/"action"\s*:\s*"([^"]+)"/)?.[1] ?? '?';
    console.log('RESPONSE', response.status(), action);
  });
  page.on('console', (message) => console.log('CONSOLE', message.type(), message.text().slice(0, 240)));

  const centerClick = async (locator) => {
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(300);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  const fillField = async (locator, value) => {
    await centerClick(locator);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(value, { delay: 20 });
  };

  await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await centerClick(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);

  for (let index = 0; index < 2; index += 1) {
    await centerClick(page.getByRole('button', { name: 'تعیین واحد و نوع' }).first());
    await page.waitForTimeout(1400);
    await fillField(page.locator('[role="dialog"] input').first(), '001');
    await page.waitForTimeout(1000);
    await centerClick(page.locator('[role="option"]').first());
    await page.waitForTimeout(500);
    await centerClick(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
    await page.waitForTimeout(500);
    await centerClick(page.getByRole('button', { name: 'انجام شد' }).first());
    await page.waitForTimeout(1500);
  }

  calls.length = 0;
  console.log('--- bulk starts ---');
  await centerClick(page.getByRole('button', { name: /^انتقال همه$/ }).first());
  await page.waitForTimeout(2500);
  const confirmButton = page.locator('[data-testid="confirmation-modal-confirm-button"]');
  const box = await confirmButton.first().evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  console.log('--- confirm clicked ---');
  await page.waitForTimeout(20000);
  console.log('ACTIONS', JSON.stringify(calls.map((call) => call.action)));

  const labels = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button')).map((node) => node.textContent.trim()).filter((text) => /انتقال|در حال/.test(text)),
  );
  console.log('BUTTONS', JSON.stringify(labels));
  console.log('RESULTS', JSON.stringify(await page.evaluate(() => window.__confirmationResults)));
  await browser.close();
})();


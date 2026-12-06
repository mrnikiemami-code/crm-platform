const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');

const id = execFileSync(
  'docker',
  ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
  {
    input:
      'select id from "workspace_aemygqnvl0yhlv0fg3qwjt525"._quotation where name like \'T02-ISSUE-%\' and status = \'DRAFT\' and "deletedAt" is null order by "createdAt" desc limit 1;',
    encoding: 'utf8',
  },
).trim();

console.log('ID', id);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: process.env.CRM129_AUTH_STATE,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const reqs = [];
  page.on('request', (request) => {
    if (request.url().includes('quotation') || request.url().includes('actions')) {
      reqs.push(`${request.method()} ${request.url()}`);
    }
  });
  page.on('response', async (response) => {
    if (response.url().includes('actions')) {
      const body = (await response.text().catch(() => '')).slice(0, 200);
      console.log('RESP', response.status(), response.url(), body);
    }
  });

  await page.goto(
    `http://glorious-aqua-whale.localhost:3001/object/quotation/${id}`,
    { waitUntil: 'domcontentloaded', timeout: 90000 },
  );
  await page.waitForTimeout(5000);
  const tab = page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' });
  await tab.waitFor({ state: 'visible', timeout: 60000 });
  await tab.click();
  await page.waitForTimeout(4000);

  const ui = await page.evaluate(() => ({
    buttons: [...document.querySelectorAll('button')]
      .map((button) => ({
        text: (button.textContent || '').trim(),
        disabled: button.disabled,
        visible: button.getClientRects().length > 0,
      }))
      .filter((button) => button.text)
      .slice(0, 40),
    text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 800),
  }));
  console.log(JSON.stringify(ui, null, 2));
  console.log('REQS', reqs.slice(-30));

  const button = page.getByRole('button', { name: 'ارسال برای تأیید', exact: true });
  console.log(
    'btnCount',
    await button.count(),
    'visible',
    await button.isVisible().catch(() => false),
  );
  if ((await button.count()) > 0) {
    try {
      const [response] = await Promise.all([
        page.waitForResponse(
          (candidate) =>
            candidate.url().includes('/rest/quotation/actions') &&
            candidate.request().method() === 'POST',
          { timeout: 20000 },
        ),
        button.click({ timeout: 10000 }),
      ]);
      console.log(
        'clickResp',
        response.status(),
        (await response.text()).slice(0, 240),
      );
    } catch (error) {
      console.log('CLICK_ERR', String(error.message).slice(0, 400));
      console.log('REQS_AFTER', reqs.slice(-30));
    }
  }

  await page.screenshot({
    path: require('node:path').join(__dirname, 'probe-actions.png'),
  });
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

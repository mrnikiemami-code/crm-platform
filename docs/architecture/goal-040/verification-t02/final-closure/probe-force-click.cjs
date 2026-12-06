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

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: process.env.CRM129_AUTH_STATE,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.on('response', async (response) => {
    if (!response.url().includes('/rest/quotation/actions')) return;
    console.log(
      'RESP',
      response.status(),
      (await response.text().catch(() => '')).slice(0, 240),
    );
  });
  await page.goto(
    `http://glorious-aqua-whale.localhost:3001/object/quotation/${id}`,
    { waitUntil: 'domcontentloaded', timeout: 90000 },
  );
  await page.waitForTimeout(5000);
  await page.locator('[data-testid^="tab-"]', { hasText: 'اقدامات' }).click();
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')].filter(
      (node) => (node.textContent || '').trim() === 'ارسال برای تأیید',
    );
    return buttons.map((button) => {
      const style = getComputedStyle(button);
      return {
        disabled: button.disabled,
        ariaDisabled: button.getAttribute('aria-disabled'),
        pointerEvents: style.pointerEvents,
        opacity: style.opacity,
        title: button.getAttribute('title'),
        rect: button.getBoundingClientRect(),
      };
    });
  });
  console.log(JSON.stringify(info, null, 2));
  const button = page.locator('button', { hasText: 'ارسال برای تأیید' }).first();
  await button.click({ force: true, timeout: 10000 });
  await page.waitForTimeout(4000);
  const text = await page.evaluate(() =>
    (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  );
  console.log('AFTER', text);
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

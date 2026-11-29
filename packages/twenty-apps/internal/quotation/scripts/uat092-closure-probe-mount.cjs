// Read-only probe: does the front component mount after this deployment, and what does
// the host report while it is mounting?
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1700, height: 1000 },
    locale: 'fa-IR',
    storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json'),
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('CONSOLE_ERROR', message.text().slice(0, 200));
  });
  page.on('pageerror', (error) => console.log('PAGEERROR', String(error).slice(0, 200)));
  page.on('requestfailed', (request) => console.log('REQFAILED', request.url().slice(0, 120)));
  page.on('response', (response) => {
    if (/front-component|\/rest\/quotation/.test(response.url())) {
      console.log(`RESP ${response.status()} ${response.url().replace('http://glorious-aqua-whale.localhost:3002', '').slice(0, 100)}`);
    }
  });

  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (const tick of [1, 2, 3, 4, 5, 6]) {
    await page.waitForTimeout(5000);
    const state = await page.evaluate(() => ({
      hasSection: document.querySelectorAll('.acct-list-section').length,
      owns: Array.from(document.querySelectorAll('*')).some((node) => (node.textContent || '').trim() === 'کالاها'),
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(-180),
    }));
    console.log(`T+${tick * 5}s`, JSON.stringify(state));
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

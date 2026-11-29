// Read-only probe: what the accounting page renders right after this deployment.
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
  page.on('pageerror', (error) => console.log('PAGEERROR', String(error).slice(0, 200)));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (const wait of [6000, 8000, 10000]) {
    await page.waitForTimeout(wait);
    const state = await page.evaluate(() => ({
      url: location.href,
      buttons: Array.from(document.querySelectorAll('button')).map((node) => (node.textContent || '').trim()).filter(Boolean).slice(0, 25),
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
    }));
    console.log(`T+${wait}`, JSON.stringify(state));
    if (state.buttons.some((label) => /کالاها/.test(label))) break;
  }
  await browser.close();
})().catch((error) => {
  console.error('PROBE_ERROR', String(error).split('\n')[0]);
  process.exit(1);
});

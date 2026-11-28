// Probe: real browser login surface on Dev :3002 (no screenshots).
const { chromium } = require('playwright');

const BASE = 'http://localhost:3002';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('console', (message) => console.log('console.' + message.type() + ':', message.text().slice(0, 300)));
  page.on('pageerror', (error) => console.log('pageerror:', String(error).slice(0, 500)));
  page.on('requestfailed', (request) => console.log('requestfailed:', request.url().slice(0, 200), request.failure()?.errorText));
  page.on('response', (response) => {
    if (response.status() >= 400) console.log('http' + response.status() + ':', response.url().slice(0, 200));
  });
  await page.goto(`${BASE}/welcome`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(5000);
  console.log('URL:', page.url());
  console.log('title:', await page.title());
  console.log('root children:', await page.evaluate(() => document.getElementById('root')?.children.length ?? -1));
  console.log('html len:', (await page.content()).length);
  const inputs = await page.locator('input').count();
  console.log('inputs:', inputs);
  for (let index = 0; index < inputs; index += 1) {
    const input = page.locator('input').nth(index);
    console.log(' input', index, JSON.stringify(await input.getAttribute('type')), JSON.stringify(await input.getAttribute('name')), JSON.stringify(await input.getAttribute('placeholder')), JSON.stringify(await input.getAttribute('autocomplete')));
  }
  console.log('buttons:', JSON.stringify((await page.locator('button').allTextContents()).map((text) => text.trim()).filter(Boolean)));
  console.log('body:', (await page.locator('body').innerText()).slice(0, 2000).replace(/\n+/g, ' | '));
  await browser.close();
})().catch((error) => { console.error('PROBE_FAIL', error); process.exit(1); });

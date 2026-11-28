const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0,300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0,200)); });
  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  console.log('URL:', page.url());
  const inputs = await page.locator('input').count();
  console.log('inputs:', inputs);
  for (let i = 0; i < inputs; i += 1) {
    const input = page.locator('input').nth(i);
    console.log(' input', i, await input.getAttribute('type'), await input.getAttribute('name'), await input.getAttribute('placeholder'), await input.getAttribute('autocomplete'));
  }
  console.log('buttons:', JSON.stringify((await page.locator('button').allTextContents()).map(t=>t.trim()).filter(Boolean).slice(0,15)));
  console.log('body:', (await page.locator('body').innerText()).slice(0,800).replace(/\n+/g,' | '));
  await browser.close();
})().catch((e)=>{console.error('FAIL',String(e).split('\n')[0]);process.exit(1)});

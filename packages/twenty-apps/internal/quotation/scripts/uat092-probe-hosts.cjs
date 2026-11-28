const { chromium } = require('playwright');
const URLS = ['http://glorious-aqua-whale.localhost:3002/welcome','http://app.localhost:3002/welcome'];
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--host-resolver-rules=MAP *.localhost 127.0.0.1'] });
  for (const target of URLS) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0,200)));
    page.on('response', (r) => { if (r.status() >= 400) console.log('[http'+r.status()+']', r.url().slice(0,120)); });
    try {
      await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(6000);
      console.log('==', target, '=>', page.url(), 'inputs', await page.locator('input').count(), 'buttons', JSON.stringify((await page.locator('button').allTextContents()).map(t=>t.trim()).filter(Boolean).slice(0,12)));
      console.log('   body:', (await page.locator('body').innerText()).slice(0,400).replace(/\n+/g,' | '));
    } catch (e) { console.log('==', target, 'FAIL', String(e).split('\n')[0]); }
    await context.close();
  }
  await browser.close();
})();

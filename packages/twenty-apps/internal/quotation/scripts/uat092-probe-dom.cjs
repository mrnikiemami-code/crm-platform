const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR' });
  const page = await context.newPage();
  page.on('console', (m) => console.log('[console.'+m.type()+']', m.text().slice(0,300)));
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0,400)));
  await page.goto('http://localhost:3002/welcome', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);
  console.log('URL:', page.url());
  const info = await page.evaluate(() => ({
    rootCount: document.getElementById('root')?.children.length ?? -1,
    rootHtml: (document.getElementById('root')?.innerHTML ?? '').slice(0, 2500),
    bodyLen: document.body.innerHTML.length,
    bodyText: document.body.innerText.length,
    display: getComputedStyle(document.body).display,
    documentLang: document.documentElement.lang,
  }));
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL',e);process.exit(1)});

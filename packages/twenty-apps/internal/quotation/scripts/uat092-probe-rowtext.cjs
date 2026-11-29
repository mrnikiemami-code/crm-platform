const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const ACC = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(ACC, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const cc = async (loc) => { await loc.evaluate((n) => n.scrollIntoView({ block: 'center' })).catch(() => {}); await page.waitForTimeout(300); const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);
  const rows = await page.evaluate(() => Array.from(document.querySelectorAll('[role="row"], tr')).slice(1, 4).map((n) => n.innerText.replace(/\n+/g, ' | ')));
  console.log('ROWS', JSON.stringify(rows, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

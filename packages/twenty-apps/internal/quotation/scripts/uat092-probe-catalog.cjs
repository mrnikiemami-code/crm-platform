const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const cc = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(3500);
  const state = await page.evaluate(() => ({
    selects: document.querySelectorAll('select').length,
    transferButtons: Array.from(document.querySelectorAll('button')).map((n) => (n.textContent || '').trim()).filter((t) => /انتقال/.test(t)).slice(0, 6),
    rows: document.querySelectorAll('[role="row"]').length,
    checkboxes: document.querySelectorAll('input[type=checkbox], [role="checkbox"]').length,
    text: document.body.innerText.replace(/\n+/g, ' | ').slice(-420),
  }));
  console.log(JSON.stringify(state, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

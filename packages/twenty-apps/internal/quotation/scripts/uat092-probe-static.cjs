const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const reqs = [];
  page.on('request', (r) => { if (/quotation|rest\//.test(r.url())) reqs.push(r.method() + ' ' + r.url().slice(0, 80)); });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const clickByText = async (text) => {
    const el = page.getByRole('button', { name: text, exact: true }).first();
    const b = await el.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(1500);
  };
  let before = reqs.length;
  await clickByText('بازخوانی');
  console.log('refresh static click requests:', JSON.stringify(reqs.slice(before)));

  before = reqs.length;
  await clickByText('سیاست جدید');
  console.log('create static click -> dialogs', await page.locator('[role="dialog"]').count(), 'reqs', JSON.stringify(reqs.slice(before)));
  console.log('body tail:', (await page.locator('body').innerText()).slice(-300).replace(/\n+/g,' | '));

  const trig = page.locator('button[aria-haspopup="menu"]').first();
  const tr = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(tr.x, tr.y);
  await page.waitForTimeout(700);
  console.log('open menus', await page.locator('[role="menu"]').count());
  await page.mouse.click(tr.x, tr.y);
  await page.waitForTimeout(900);
  console.log('after second trigger click menus', await page.locator('[role="menu"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

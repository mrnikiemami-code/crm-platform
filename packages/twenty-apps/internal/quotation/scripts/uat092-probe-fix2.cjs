const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const reqs = [];
  page.on('request', (r) => { if (/quotation\/actions|rest\//.test(r.url())) reqs.push(r.method() + ' ' + r.url().slice(0, 80)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)); });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const open = async () => {
    const trig = page.locator('button[aria-haspopup="menu"]').nth(1);
    const b = await trig.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(700);
  };
  const clickItem = async (label) => {
    const it = page.locator('[role="menuitem"]').filter({ hasText: label }).first();
    const b = await it.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
    await page.mouse.click(b.x, b.y);
    await page.waitForTimeout(2200);
  };
  await open();
  console.log('open menus', await page.locator('[role="menu"]').count());
  const before = reqs.length;
  await clickItem('ویرایش');
  console.log('after edit: menus', await page.locator('[role="menu"]').count(), 'dialogs', await page.locator('[role="dialog"]').count(), 'reqs', JSON.stringify(reqs.slice(before)));
  console.log('body contains ویرایش سیاست:', (await page.locator('body').innerText()).includes('ویرایش سیاست'));
  await open();
  const before2 = reqs.length;
  await clickItem('پیش‌فرض');
  console.log('after default: menus', await page.locator('[role="menu"]').count(), 'reqs', JSON.stringify(reqs.slice(before2)));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const reqs = [];
  page.on('request', (r) => { if (/quotation|rest\//.test(r.url())) reqs.push(r.method() + ' ' + r.url().slice(0, 90)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);

  const open = async () => {
    const trig = page.locator('button[aria-haspopup="menu"]').first();
    const r = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
    await page.mouse.click(r.x, r.y);
    await page.waitForTimeout(700);
    return page.locator('[role="menu"]').count();
  };

  console.log('A open menus =', await open());
  console.log('A programmatic dismiss =', await page.evaluate(() => { const d = document.querySelector('button[data-ledger-menu-dismiss]'); if (!d) return 'none'; d.click(); return 'clicked'; }));
  await page.waitForTimeout(700);
  console.log('A menus after =', await page.locator('[role="menu"]').count());

  console.log('B open menus =', await open());
  const before = reqs.length;
  console.log('B programmatic item =', await page.evaluate(() => { const i = document.querySelector('[role="menuitem"]'); if (!i) return 'none'; i.click(); return 'clicked'; }));
  await page.waitForTimeout(2000);
  console.log('B menus after =', await page.locator('[role="menu"]').count(), 'dialogs =', await page.locator('[role="dialog"]').count(), 'reqs =', JSON.stringify(reqs.slice(before)));

  console.log('C open menus =', await open());
  const item = page.locator('[role="menuitem"]').first();
  const ir = await item.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.move(ir.x, ir.y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(1200);
  console.log('C menus after =', await page.locator('[role="menu"]').count(), 'dialogs =', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

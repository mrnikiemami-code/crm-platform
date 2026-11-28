const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const reqs = [];
  page.on('request', (r) => { const u = r.url(); if (u.includes('quotation') || u.includes('/rest/')) reqs.push(r.method() + ' ' + u.slice(0, 110)); });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const trig = page.locator('button[aria-haspopup="menu"]').first();
  const r = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(600);
  const before = reqs.length;
  const def = page.locator('[role="menuitem"]', { hasText: 'پیش‌فرض' }).first();
  const dr = await def.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(dr.x, dr.y);
  await page.waitForTimeout(2500);
  console.log('requests during click:', JSON.stringify(reqs.slice(before)));
  console.log('menus after:', await page.locator('[role="menu"]').count());
  console.log('badges:', (await page.locator('body').innerText()).slice(0, 0) || '');
  // now test ledger dismiss button click path
  const dismiss = page.locator('button[data-ledger-menu-dismiss]');
  console.log('ledger dismiss count:', await dismiss.count());
  if (await dismiss.count()) { await dismiss.first().click({ force: true }); await page.waitForTimeout(800); console.log('menus after dismiss click:', await page.locator('[role="menu"]').count()); }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

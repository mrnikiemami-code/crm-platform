const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const trig = page.locator('button[aria-haspopup="menu"]').first();
  let b = await trig.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(700);
  const it = page.locator('[role="menuitem"]').filter({ hasText: 'ویرایش' }).first();
  b = await it.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(2500);
  const all = await page.getByRole('button', { name: 'انصراف' }).all();
  const info = [];
  for (const btn of all) {
    info.push({ visible: await btn.isVisible(), enabled: await btn.isEnabled(), html: (await btn.evaluate((n) => n.outerHTML.slice(0, 140))) });
  }
  console.log('CANCEL_CANDIDATES', JSON.stringify(info, null, 1));
  console.log('dialog count', await page.locator('[role="dialog"]').count());
  const visibleCancel = page.getByRole('button', { name: 'انصراف' }).filter({ visible: true });
  console.log('visible cancel count', await visibleCancel.count());
  if (await visibleCancel.count()) { await visibleCancel.first().click({ timeout: 5000 }).catch((e) => console.log('CLICK_FAIL', String(e).split('\n')[0])); }
  await page.waitForTimeout(1200);
  console.log('dialogs after cancel', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

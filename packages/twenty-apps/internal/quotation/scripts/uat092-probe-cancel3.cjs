const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const openEdit = async () => {
    const trig = page.locator('button[aria-haspopup="menu"]').first();
    const tb = await trig.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
    await page.mouse.click(tb.x, tb.y);
    await page.waitForTimeout(700);
    const it = page.locator('[role="menuitem"]').filter({ hasText: 'ویرایش' }).first();
    const ib = await it.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
    await page.mouse.click(ib.x, ib.y);
    await page.waitForTimeout(2200);
  };
  const boxOf = async (text) => page.evaluate((t) => { const b = Array.from(document.querySelectorAll('button')).find((n) => n.textContent.trim() === t); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; }, text);

  await openEdit();
  console.log('A dialogs', await page.locator('[role="dialog"]').count());
  let b = await boxOf('انصراف');
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(1200);
  console.log('A after coordinate cancel: dialogs', await page.locator('[role="dialog"]').count());

  await openEdit();
  console.log('B dialogs', await page.locator('[role="dialog"]').count());
  b = await boxOf('×');
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(1200);
  console.log('B after close-x: dialogs', await page.locator('[role="dialog"]').count());

  await openEdit();
  console.log('C dialogs', await page.locator('[role="dialog"]').count());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  console.log('C after Escape: dialogs', await page.locator('[role="dialog"]').count());

  await openEdit();
  console.log('D dialogs', await page.locator('[role="dialog"]').count());
  await page.mouse.click(60, 60);
  await page.waitForTimeout(1200);
  console.log('D after backdrop: dialogs', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const ACC = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(ACC, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const cc = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4000);
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll('button')).filter((n) => /تعیین واحد|ویرایش نگاشت/.test(n.textContent || '')).slice(0, 4).map((n) => ({ text: n.textContent.trim(), disabled: n.disabled, cls: n.className.slice(0, 30), rect: n.getBoundingClientRect().toJSON() })));
  console.log('MAPPING_BUTTONS', JSON.stringify(btns, null, 1));
  if (btns.length && !btns[0].disabled) {
    await page.mouse.click(btns[0].rect.x + btns[0].rect.width / 2, btns[0].rect.y + btns[0].rect.height / 2);
    await page.waitForTimeout(1500);
    console.log('dialogs', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

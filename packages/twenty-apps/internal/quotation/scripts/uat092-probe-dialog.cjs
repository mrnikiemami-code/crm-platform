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
  const b = await trig.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(700);
  const it = page.locator('[role="menuitem"]').filter({ hasText: 'ویرایش' }).first();
  const ib = await it.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; });
  await page.mouse.click(ib.x, ib.y);
  await page.waitForTimeout(2500);
  console.log(JSON.stringify(await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('[role="dialog"] button'));
    return buttons.map((btn) => {
      const chain = [];
      let n = btn;
      while (n && n !== document.documentElement) { chain.push(n.tagName + (n.disabled ? '[disabled]' : '') + (n.hasAttribute && n.hasAttribute('inert') ? '[inert]' : '')); n = n.parentElement; }
      return { text: btn.textContent.trim().slice(0, 12), disabled: btn.disabled, aria: btn.getAttribute('aria-disabled'), cls: btn.className, chain: chain.filter((c) => /inert|disabled|FIELDSET|DIALOG/.test(c)) };
    });
  }), null, 1));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  console.log('dialogs after Escape', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

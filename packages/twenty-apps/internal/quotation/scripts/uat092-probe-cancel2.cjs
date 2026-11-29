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
  const out = await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((n) => n.textContent.trim() === 'انصراف');
    if (!btn) return 'no button';
    const chain = [];
    let n = btn;
    while (n) { chain.push({ tag: n.tagName, disabled: n.disabled === true, fieldsetDisabled: n.tagName === 'FIELDSET' ? n.disabled : undefined, inert: n.hasAttribute('inert'), ariaDisabled: n.getAttribute && n.getAttribute('aria-disabled'), cls: String(n.className).slice(0, 40) }); n = n.parentElement; }
    return { matchesDisabled: btn.matches(':disabled'), computedPE: getComputedStyle(btn).pointerEvents, disabledProp: btn.disabled, hasDisabledAttr: btn.hasAttribute('disabled'), chain: chain.slice(0, 6) };
  });
  console.log(JSON.stringify(out, null, 1));
  console.log('inert nodes', await page.evaluate(() => document.querySelectorAll('[inert]').length));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

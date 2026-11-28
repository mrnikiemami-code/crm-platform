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
  const r = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(700);
  const out = await page.evaluate(() => {
    const get = (el) => { if (!el) return null; const k = Object.keys(el).find(k => k.startsWith('__reactProps')); return k ? el[k] : null; };
    const trigger = document.querySelector('button[aria-haspopup="menu"]');
    const item = document.querySelector('[role="menuitem"]');
    const tp = get(trigger); const ip = get(item);
    const src = (fn) => { try { return fn.toString().slice(0, 420); } catch (e) { return 'ERR'; } };
    return {
      triggerOnClick: tp ? src(tp.onClick) : null,
      itemOnClick: ip ? src(ip.onClick) : null,
      triggerTag: trigger ? trigger.tagName : null,
      triggerCtor: trigger ? trigger.constructor.name : null,
      itemCtor: item ? item.constructor.name : null,
      triggerIsCustom: trigger ? !!trigger.tagName.includes('-') : null,
      itemIsCustom: item ? !!item.tagName.includes('-') : null,
    };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

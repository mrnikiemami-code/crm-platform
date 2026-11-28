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
  const propsBefore = await trig.evaluate((n) => Object.keys(n).filter(k => k.startsWith('__reactProps')));
  console.log('trigger reactPropKeys', JSON.stringify(propsBefore));
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(700);
  const report = await page.evaluate(() => {
    const describe = (el) => {
      if (!el) return null;
      const key = Object.keys(el).find(k => k.startsWith('__reactProps'));
      const props = key ? el[key] : null;
      return { key: Boolean(key), propKeys: props ? Object.keys(props).slice(0, 14) : null, hasOnClick: props ? typeof props.onClick : null };
    };
    const trigger = document.querySelector('button[aria-haspopup="menu"]');
    const item = document.querySelector('[role="menuitem"]');
    const boundary = document.querySelector('.twenty-native-row-menu-boundary');
    const hostButton = boundary ? boundary.querySelector('button[data-row-menu-dismiss]') : null;
    return { trigger: describe(trigger), item: describe(item), boundary: describe(boundary), rowDismiss: describe(hostButton), itemAt: item ? item.tagName : null };
  });
  console.log('REPORT', JSON.stringify(report, null, 1));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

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
  await page.evaluate(() => {
    window.__probe = [];
    document.addEventListener('click', (e) => { if (e.target && e.target.getAttribute && e.target.getAttribute('role') === 'menuitem') { window.__probe.push({ stage: 'doc-capture-later', defaultPrevented: e.defaultPrevented, cancelBubble: e.cancelBubble, isTrusted: e.isTrusted }); } }, true);
    document.body.addEventListener('click', (e) => { if (e.target && e.target.getAttribute && e.target.getAttribute('role') === 'menuitem') { window.__probe.push({ stage: 'body-bubble', defaultPrevented: e.defaultPrevented }); } }, false);
  });
  const ir = await page.locator('[role="menuitem"]').first().evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(ir.x, ir.y);
  await page.waitForTimeout(1500);
  console.log('PROBE', JSON.stringify(await page.evaluate(() => window.__probe)));
  console.log('menus', await page.locator('[role="menu"]').count(), 'dialogs', await page.locator('[role="dialog"]').count());
  console.log('root dir', await page.evaluate(() => { const el = document.querySelector('.tax-root'); return el ? el.getAttribute('dir') : 'missing'; }));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

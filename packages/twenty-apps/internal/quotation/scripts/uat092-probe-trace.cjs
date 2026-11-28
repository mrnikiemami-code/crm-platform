const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__trace = [];
    ['pointerdown','mousedown','pointerup','mouseup','click'].forEach((type) => {
      document.addEventListener(type, (e) => {
        const t = e.target;
        window.__trace.push(type + ':' + (t && t.tagName) + '.' + String(t && t.className).slice(0,24) + ':' + ((t && t.textContent) || '').trim().slice(0,10));
      }, true);
    });
  });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const trig = page.locator('button[aria-haspopup="menu"]').first();
  const r = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(700);
  const chain = await page.evaluate(() => {
    const item = document.querySelector('[role="menuitem"]');
    const out = [];
    let n = item;
    while (n && n !== document.body) { out.push(n.tagName + '.' + String(n.className).slice(0, 30) + (n.getAttribute('data-state') ? '[' + n.getAttribute('data-state') + ']' : '')); n = n.parentElement; }
    return out;
  });
  console.log('CHAIN', JSON.stringify(chain));
  await page.evaluate(() => { window.__trace = []; });
  const ir = await page.locator('[role="menuitem"]').first().evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(ir.x, ir.y);
  await page.waitForTimeout(1200);
  console.log('TRACE', JSON.stringify(await page.evaluate(() => window.__trace)));
  console.log('menus', await page.locator('[role="menu"]').count(), 'dialogs', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

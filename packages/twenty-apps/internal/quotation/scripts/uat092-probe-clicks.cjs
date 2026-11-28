const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__clicks = [];
    document.addEventListener('click', (e) => {
      const t = e.target;
      window.__clicks.push({ tag: t && t.tagName, cls: t && t.className && t.className.toString().slice(0,60), role: t && t.getAttribute && t.getAttribute('role'), text: (t && t.textContent || '').trim().slice(0,20), trusted: e.isTrusted, path: e.composedPath().length });
    }, true);
  });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const trig = page.locator('button[aria-haspopup="menu"]').first();
  const r = await trig.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2 }; });
  await page.mouse.click(r.x, r.y);
  await page.waitForTimeout(700);
  const menuHtml = await page.locator('[role="menu"]').first().evaluate((n) => n.outerHTML.slice(0, 2500)).catch(() => 'NONE');
  console.log('MENU_HTML', menuHtml);
  const item = page.locator('[role="menuitem"]').first();
  const ir = await item.evaluate((n) => { const b = n.getBoundingClientRect(); return { x: b.x + b.width/2, y: b.y + b.height/2, tag: n.tagName }; });
  console.log('ITEM', JSON.stringify(ir));
  console.log('TOP_AT_ITEM', await page.evaluate(({x,y}) => { const t = document.elementFromPoint(x,y); return t ? t.tagName + '.' + String(t.className).slice(0,60) + ' role=' + t.getAttribute('role') + ' text=' + (t.textContent||'').trim().slice(0,15) : null; }, ir));
  await page.mouse.click(ir.x, ir.y);
  await page.waitForTimeout(1200);
  console.log('CLICKS', JSON.stringify(await page.evaluate(() => window.__clicks.slice(-6))));
  console.log('menus', await page.locator('[role="menu"]').count(), 'dialogs', await page.locator('[role="dialog"]').count());
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

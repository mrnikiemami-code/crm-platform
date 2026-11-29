const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const cc = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(3500);
  await cc(page.getByRole('button', { name: 'تعیین واحد و نوع' }).first());
  await page.waitForTimeout(1500);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return { found: false, bodyTail: document.body.innerText.slice(-200) };
    return {
      found: true,
      selects: d.querySelectorAll('select').length,
      inputs: Array.from(d.querySelectorAll('input')).map((n) => ({ placeholder: n.placeholder, value: n.value })),
      buttons: Array.from(d.querySelectorAll('button')).map((n) => (n.textContent || '').trim()).slice(0, 12),
      text: d.innerText.replace(/\n+/g, ' | ').slice(0, 320),
    };
  });
  console.log('DIALOG', JSON.stringify(dlg, null, 1));
  const combo = page.locator('[role="dialog"] input[placeholder*="جست‌وجوی واحد"], [role="dialog"] input').first();
  if (dlg.found) {
    await cc(combo);
    await page.waitForTimeout(1200);
    const list = await page.evaluate(() => {
      const lb = document.querySelector('[role="listbox"]');
      return lb ? { options: Array.from(lb.querySelectorAll('[role="option"], li, button')).map((n) => (n.textContent || '').trim()).slice(0, 6), count: lb.children.length } : null;
    });
    console.log('COMBO_LIST', JSON.stringify(list));
  }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

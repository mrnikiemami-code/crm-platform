const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 250)));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text().slice(0, 200)); });
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const clickCenter = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await clickCenter(page.getByRole('tab', { name: /واحد/ }).first());
  await page.waitForTimeout(2500);
  await clickCenter(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(1200);
  const state = async (label) => console.log(label, JSON.stringify(await page.evaluate(() => ({
    dialogs: document.querySelectorAll('[role="dialog"]').length,
    inputs: document.querySelectorAll('[role="dialog"] input').length,
    taxRoot: document.querySelectorAll('.tax-root').length,
    bodyTail: document.body.innerText.slice(-90).replace(/\n+/g, ' | '),
  }))));
  await state('before click');
  const b = await page.locator('[role="dialog"] input').first().evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(500);
  await state('after focus click');
  await page.keyboard.type('A', { delay: 50 });
  await page.waitForTimeout(700);
  await state('after typing A');
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

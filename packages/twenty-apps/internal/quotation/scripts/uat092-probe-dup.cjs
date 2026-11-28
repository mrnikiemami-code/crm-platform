const os = require('node:os'); const path = require('node:path');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const roots = await page.evaluate(() => Array.from(document.querySelectorAll('.tl-root')).map((el, i) => {
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { i, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), display: cs.display, visibility: cs.visibility, rows: el.querySelectorAll('.tl-row').length, hasMenu: !!el.querySelector('[role=menu]') };
  }));
  console.log('tl-roots', JSON.stringify(roots));
  const counts = await page.evaluate(() => ({
    triggers: document.querySelectorAll('button[aria-haspopup=menu]').length,
    dismiss: document.querySelectorAll('button[data-ledger-menu-dismiss]').length,
    registers: document.querySelectorAll('.tl-register').length,
    pages: document.querySelectorAll('.twenty-native-settings-table').length,
  }));
  console.log('counts', JSON.stringify(counts));
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

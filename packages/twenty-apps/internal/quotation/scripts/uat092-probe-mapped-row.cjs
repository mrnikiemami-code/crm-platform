const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const ACC = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const S = '"workspace_aemygqnvl0yhlv0fg3qwjt525"';
const sql = (q) => execFileSync('docker', ['exec','-i','twenty-db-1','psql','-U','postgres','-d','default','-At','-c',q], { encoding: 'utf8' }).trim();
const out = [];
const rec = (id, ok, d) => { out.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' :: ' + d); };
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const cc = async (loc) => { await loc.evaluate((n) => n.scrollIntoView({ block: 'center' })).catch(() => {}); await page.waitForTimeout(300); const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  const type = async (loc, t) => { await cc(loc); await page.keyboard.press('Control+A'); await page.keyboard.type(t, { delay: 20 }); };
  await page.goto(ACC, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(4500);

  const anchor = await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((n) => n.textContent.trim() === 'تعیین واحد و نوع');
    const row = b.closest('[role="row"], tr');
    return { lines: row.innerText.split('\n').map((s) => s.trim()).filter(Boolean) };
  });
  console.log('ROW_LINES', JSON.stringify(anchor.lines));

  await cc(page.getByRole('button', { name: 'تعیین واحد و نوع' }).first());
  await page.waitForTimeout(1500);
  await type(page.locator('[role="dialog"] input').first(), '001');
  await page.waitForTimeout(1000);
  await cc(page.locator('[role="option"]').first());
  await page.waitForTimeout(500);
  await cc(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(500);
  await cc(page.getByRole('button', { name: 'انجام شد' }).first());
  await page.waitForTimeout(2000);

  const state = await page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('input[type=checkbox]'));
    return boxes.slice(1, 4).map((b, i) => ({ i: i + 1, disabled: b.disabled, label: b.getAttribute('aria-label') }));
  });
  console.log('CHECKBOXES', JSON.stringify(state));

  await browser.close();
  console.log('SUMMARY pass=' + out.filter(Boolean).length + ' fail=' + out.filter((x) => !x).length);
})().catch((e) => { console.error('FAIL', String(e).slice(0, 400)); process.exit(1); });

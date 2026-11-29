const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const BASE = 'http://glorious-aqua-whale.localhost:3002';
const ACC = BASE + '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const PRE = BASE + '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const S = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const sql = (q) => execFileSync('docker', ['exec','-i','twenty-db-1','psql','-U','postgres','-d','default','-At','-F','|','-c',q], { encoding: 'utf8' }).trim();
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1700, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const cc = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  const type = async (loc, t) => { await cc(loc); await page.keyboard.press('Control+A'); await page.keyboard.type(t, { delay: 20 }); };

  // 1. Define a real unit through the prerequisite UI.
  await page.goto(PRE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await cc(page.getByRole('tab', { name: /واحد/ }).first());
  await page.waitForTimeout(2500);
  await cc(page.getByRole('button', { name: 'واحد جدید' }).first());
  await page.waitForTimeout(900);
  await type(page.locator('[role="dialog"] input').first(), 'عدد');
  await type(page.locator('[role="dialog"] input').nth(1), '001');
  await cc(page.locator('[role="dialog"]').getByRole('button', { name: 'ذخیره' }).first());
  await page.waitForTimeout(2500);
  const unit = sql(`select id, name, "accountingCode" from "${S}"."_quotationUnit" where name = 'عدد' and "deletedAt" is null;`);
  console.log('UNIT_CREATED', unit || 'NONE');

  // 2. Catalog: no raw select, mapping dialog uses the searchable combobox.
  await page.goto(ACC, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  await cc(page.getByRole('button', { name: /کالاها/ }).first());
  await page.waitForTimeout(3500);
  const mapButton = page.getByRole('button', { name: 'تعیین واحد و نوع' }).first();
  await mapButton.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(600);
  await cc(mapButton);
  await page.waitForTimeout(1500);
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return { open: false, tail: document.body.innerText.slice(-160) };
    return { open: true, selects: d.querySelectorAll('select').length, inputs: Array.from(d.querySelectorAll('input')).map((n) => n.placeholder || n.value).slice(0, 4), text: d.innerText.replace(/\n+/g, ' | ').slice(0, 240) };
  });
  console.log('MAP_DIALOG', JSON.stringify(dlg));

  // 3. Search by accounting code, pick the option.
  const combo = page.locator('[role="dialog"] input').first();
  await type(combo, '001');
  await page.waitForTimeout(1200);
  const options = await page.evaluate(() => {
    const lb = document.querySelector('[role="listbox"]');
    return lb ? Array.from(lb.querySelectorAll('[role="option"]')).map((n) => (n.textContent || '').trim()).slice(0, 5) : [];
  });
  console.log('COMBO_OPTIONS', JSON.stringify(options));
  if (options.length) {
    await cc(page.locator('[role="option"]').first());
    await page.waitForTimeout(700);
    const chosen = await page.evaluate(() => document.querySelector('[role="dialog"]').innerText.replace(/\n+/g, ' | ').slice(0, 200));
    console.log('AFTER_CHOOSE', chosen);
    const canFinish = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[role="dialog"] button')).find((n) => n.textContent.trim() === 'انجام شد'); return b ? !b.disabled : null; });
    console.log('FINISH_ENABLED', canFinish);
    await cc(page.getByRole('button', { name: 'بستن' }).first());
    await page.waitForTimeout(800);
  }
  await browser.close();
})().catch((e)=>{console.error('FAIL', String(e).split('\n')[0]); process.exit(1)});

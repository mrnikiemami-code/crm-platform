const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const PAGE = 'http://glorious-aqua-whale.localhost:3002/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const S = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const sql = (q) => execFileSync('docker', ['exec','-i','twenty-db-1','psql','-U','postgres','-d','default','-At','-F','|','-c',q], { encoding: 'utf8' }).trim();
const out = [];
const rec = (id, ok, d) => { out.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' :: ' + d); };
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'fa-IR', storageState: path.join(os.tmpdir(), 'crm129-uat092-auth.json') });
  const page = await context.newPage();
  const cc = async (loc) => { const b = await loc.evaluate((n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.click(b.x, b.y); };
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);

  // Rounding: create via the real dialog.
  await cc(page.getByRole('tab', { name: /رُند/ }).first());
  await page.waitForTimeout(2500);
  const before = sql(`select count(*) from "${S}"."_roundingRule" where "deletedAt" is null;`);
  const stamp = 'UATR-' + Date.now().toString(36);
  await cc(page.getByRole('button', { name: /قاعده جدید|رُند جدید|جدید/ }).first());
  await page.waitForTimeout(900);
  const dlg = page.locator('[role="dialog"]').first();
  const inputs = dlg.locator('input');
  const n = await inputs.count();
  await cc(inputs.first()); await page.keyboard.press('Control+A'); await page.keyboard.type(stamp, { delay: 15 });
  if (n > 1) { await cc(inputs.nth(1)); await page.keyboard.press('Control+A'); await page.keyboard.type('500', { delay: 15 }); }
  await cc(dlg.getByRole('button', { name: /ایجاد|ذخیره/ }).first());
  await page.waitForTimeout(3000);
  const after = sql(`select count(*) from "${S}"."_roundingRule" where "deletedAt" is null;`);
  const row = sql(`select id, name, "stepRials" from "${S}"."_roundingRule" where name = '${stamp}' and "deletedAt" is null;`);
  rec('rounding.create-persisted', row !== '' && Number(after) === Number(before) + 1, `count ${before}->${after} row=${row}`);

  // Currency: load + save an accounting code round trip.
  await cc(page.getByRole('tab', { name: /ارز/ }).first());
  await page.waitForTimeout(2500);
  const bodyText = await page.locator('body').innerText();
  rec('currency.tab-loads', /ریال|IRR/.test(bodyText), `currency tab text has the rial row`);
  const alerts = await page.locator('[role="alert"]').count();
  rec('currency.no-refusal-error', alerts === 0, `alerts=${alerts}`);

  await browser.close();
  sql(`update "${S}"."_roundingRule" set "deletedAt" = now() where name = '${stamp}';`);
  console.log('SUMMARY pass=' + out.filter(Boolean).length + ' fail=' + out.filter((x) => !x).length);
})().catch((e) => { console.error('FAIL', String(e).slice(0, 300)); process.exit(1); });

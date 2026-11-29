const os = require('node:os'); const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const ACC = 'http://glorious-aqua-whale.localhost:3002/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const S = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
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
  await page.waitForTimeout(4000);
  rec('catalog.no-raw-select', (await page.locator('select').count()) === 0, 'raw <select> on the catalog page = 0');

  await cc(page.getByRole('button', { name: 'تعیین واحد و نوع' }).first());
  await page.waitForTimeout(1400);
  rec('catalog.mapping-dialog-open', (await page.locator('[role="dialog"]').count()) === 1, 'mapping dialog opened for a new item');
  await type(page.locator('[role="dialog"] input').first(), '001');
  await page.waitForTimeout(1000);
  const optText = (await page.locator('[role="option"]').first().innerText().catch(() => '')).trim();
  rec('catalog.search-by-code', /عدد/.test(optText) && /001/.test(optText), `option="${optText}"`);
  await cc(page.locator('[role="option"]').first());
  await page.waitForTimeout(600);
  const finishLocked = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[role="dialog"] button')).find((n) => n.textContent.trim() === 'انجام شد'); return b ? b.disabled : null; });
  rec('catalog.requires-explicit-kind', finishLocked === true, `finish disabled before kind: ${finishLocked}`);
  const kindButtons = await page.evaluate(() => Array.from(document.querySelectorAll('[role="dialog"] button, [role="dialog"] label')).map((n) => n.textContent.trim()).filter((t) => /کالا|خدمت/.test(t)));
  console.log('KIND_OPTIONS', JSON.stringify(kindButtons));
  await cc(page.locator('[role="dialog"]').getByText('خدمت', { exact: true }).first());
  await page.waitForTimeout(700);
  const finishEnabled = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('[role="dialog"] button')).find((n) => n.textContent.trim() === 'انجام شد'); return b ? !b.disabled : null; });
  rec('catalog.finish-enabled', finishEnabled === true, `finish enabled after unit+kind: ${finishEnabled}`);
  await cc(page.getByRole('button', { name: 'انجام شد' }).first());
  await page.waitForTimeout(1200);

  const mappedRowIndex = await page.evaluate(() => {
    const boxes = Array.from(document.querySelectorAll('input[type=checkbox]'));
    const target = boxes.find((n) => {
      const row = n.closest('[role="row"], tr');
      return row && /ویرایش نگاشت|تعیین واحد و نوع/.test(row.innerText);
    });
    return target ? boxes.indexOf(target) : -1;
  });
  const rowBox = page.locator('input[type=checkbox]').nth(mappedRowIndex);
  const selectable = await rowBox.evaluate((n) => !n.disabled);
  rec('catalog.row-selectable-after-mapping', selectable, `row checkbox enabled after mapping=${selectable}`);
  const linksBefore = sql(`select count(*) from "${S}"."_accountingItemLink" where "deletedAt" is null;`);
  if (selectable) {
    await cc(rowBox);
    await page.waitForTimeout(1200);
    const btn = await page.evaluate(() => Array.from(document.querySelectorAll('button')).map((n) => n.textContent.trim()).filter((t) => /انتقال/.test(t)));
    rec('catalog.selected-transfer-available', btn.some((t) => /انتخاب‌شده‌ها/.test(t)), `buttons=${JSON.stringify(btn)}`);
    await cc(page.getByRole('button', { name: /انتقال انتخاب/ }).first());
    await page.waitForTimeout(1500);
    const confirmText = await page.evaluate(() => document.body.innerText.match(/انتقال [^\n]{0,60}انجام شود؟/)?.[0] ?? '');
    rec('catalog.selected-transfer-confirms', /انجام شود؟/.test(confirmText), `confirmation="${confirmText}"`);
    const cancel = page.getByRole('button', { name: /انصراف|لغو/ }).first();
    if (await cancel.count()) { await cc(cancel); await page.waitForTimeout(1200); }
  }
  const linksAfter = sql(`select count(*) from "${S}"."_accountingItemLink" where "deletedAt" is null;`);
  rec('catalog.cancel-writes-nothing', linksBefore === linksAfter, `item links ${linksBefore} -> ${linksAfter}`);
  await browser.close();
  console.log('SUMMARY pass=' + out.filter(Boolean).length + ' fail=' + out.filter((x) => !x).length);
})().catch((e) => { console.error('FAIL', String(e).slice(0, 400)); process.exit(1); });

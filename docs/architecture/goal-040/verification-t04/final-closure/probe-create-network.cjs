const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT = __dirname;
const STAMP = `T04FC-${Date.now()}`;

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `t04fc-${Date.now()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  const gqlHits = [];
  page.on('response', async (response) => {
    try {
      if (!response.url().includes('/graphql') || response.request().method() !== 'POST') return;
      const post = response.request().postData() || '';
      if (!/createCatalogItem|CreateOneCatalogItem|CreateCatalogItem/i.test(post)) return;
      const text = await response.text();
      gqlHits.push({ status: response.status, post: post.slice(0, 400), text: text.slice(0, 800) });
    } catch {
      // ignore
    }
  });

  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4000);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(2500);

  // Focus first empty-looking name cell in a soft-new row if present; else first textbox.
  const typed = await page.evaluate(async (stamp) => {
    const textboxes = [...document.querySelectorAll('[role="textbox"]')];
    const target = textboxes.find((el) => !(el.innerText || '').trim()) || textboxes[0];
    if (!target) return { ok: false, reason: 'no-textbox' };
    target.click();
    return { ok: true, count: textboxes.length };
  }, STAMP);
  await page.keyboard.type(`${STAMP}-PRODUCT`, { delay: 15 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(4000);

  const db = runSql(
    `select id || '|' || coalesce(name,'') || '|' || coalesce("basePriceExact",'<NULL>') || '|' || coalesce("basePriceCurrencyCode",'<NULL>')
       from "${SCHEMA}"."_catalogItem"
      where name like '${STAMP}%' and "deletedAt" is null
      order by "createdAt" desc;`,
  );
  const result = { stamp: STAMP, typed, gqlHits, db, url: page.url() };
  fs.writeFileSync(path.join(OUT, 'probe-create-network.json'), JSON.stringify(result, null, 2));
  await page.screenshot({ path: path.join(OUT, 'probe-create-network.png') });
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

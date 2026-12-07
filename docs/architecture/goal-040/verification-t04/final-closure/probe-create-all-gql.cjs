const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const OUT = __dirname;

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1600, height: 900 },
  });
  const page = await context.newPage();
  const hits = [];
  page.on('request', (request) => {
    if (!request.url().includes('/graphql') || request.method() !== 'POST') return;
    const post = request.postData() || '';
    const op =
      /"operationName"\s*:\s*"([^"]+)"/.exec(post)?.[1] ||
      /(mutation|query)\s+([A-Za-z0-9_]+)/.exec(post)?.[2] ||
      'anon';
    if (/mutation/i.test(post) || /Create|Update|Insert/i.test(post)) {
      hits.push({ at: Date.now(), op, slice: post.replace(/\s+/g, ' ').slice(0, 240) });
    }
  });

  await page.goto(`${BASE}/objects/catalogItems`, {
    waitUntil: 'networkidle',
    timeout: 120000,
  });
  await page.waitForTimeout(2000);
  const before = hits.length;
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(6000);
  const afterClick = hits.slice(before);
  await page.screenshot({ path: path.join(OUT, 'probe-create-all-gql.png'), fullPage: true });

  // Try record page new again and click fields
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2000);
  const before2 = hits.length;
  // Open command menu style create if present
  await page.keyboard.press('Control+K').catch(() => {});
  await page.waitForTimeout(1000);
  const cmd = await page.evaluate(() => (document.body.innerText || '').includes('کالا'));
  const result = {
    afterClick,
    afterClickCount: afterClick.length,
    urlAfter: page.url(),
    cmdOpenHint: cmd,
    laterMutations: hits.slice(before2).slice(0, 20),
    allMutationOps: [...new Set(hits.map((h) => h.op))],
  };
  fs.writeFileSync(path.join(OUT, 'probe-create-all-gql.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

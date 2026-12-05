// Focused proof for CRM-CATALOG-ACCOUNTING-NAV-FA on :3001.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const config = JSON.parse(
  fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'),
);
const remote = config.remotes['dev-crm129'];
const apiBase = String(remote.apiUrl).replace(/\/$/, '');
const token = remote.apiKey;

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'crm129-catalog-accounting-nav-fa');

const results = [];
const record = (check, status, detail) => {
  results.push({ check, status, detail });
  console.log(`${status} ${check} :: ${JSON.stringify(detail).slice(0, 520)}`);
};

const gql = async (query, endpoint = 'graphql') => {
  const response = await fetch(`${apiBase}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query }),
  });
  return response.json();
};

const ROUTES = [
  {
    check: 'menu/catalog-items',
    path: '/objects/catalogItems',
    expect: ['کالا و خدمات', 'نوع کالا / خدمت'],
  },
  {
    check: 'menu/price-lists',
    path: '/objects/priceLists',
    expect: ['فهرست‌های قیمت'],
  },
  {
    check: 'menu/prices',
    path: '/objects/prices',
    expect: ['قیمت'],
  },
  {
    check: 'menu/accounting-connections',
    path: '/objects/accountingConnections',
    expect: ['اتصال‌های حسابداری'],
  },
  {
    check: 'menu/accounting-item-links',
    path: '/objects/accountingItemLinks',
    expect: ['نگاشت کالاها'],
  },
  {
    check: 'menu/accounting-party-links',
    path: '/objects/accountingPartyLinks',
    expect: ['نگاشت اشخاص'],
  },
  {
    check: 'menu/accounting-sync-operations',
    path: '/objects/accountingSyncOperations',
    expect: ['عملیات همگام‌سازی'],
  },
  {
    check: 'menu/quotations',
    path: '/objects/quotations',
    expect: ['پیش‌فاکتور'],
  },
];

const clickSidebarFolder = async (page, label) => {
  const point = await page.evaluate((folderLabel) => {
    const width = window.innerWidth || 1440;
    const ranked = Array.from(document.querySelectorAll('span,div'))
      .filter((node) => (node.textContent || '').trim() === folderLabel)
      .map((node) => node.getBoundingClientRect())
      .filter(
        (box) =>
          box.width >= 20 && box.height >= 10 && box.left >= width - 450,
      )
      .sort((left, right) => left.width - right.width);
    const box = ranked[0];
    return box
      ? { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      : null;
  }, label);
  if (!point) {
    return false;
  }
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(5000);
  return true;
};

const expandAndCheck = async (page, label, needles) => {
  await page.goto(`${BASE}/objects/opportunities`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(7000);
  const clicked = await clickSidebarFolder(page, label);
  const body = await page.evaluate(() => document.body.innerText || '');
  return {
    clicked,
    matched: needles.filter((needle) => body.includes(needle)),
    open: needles.every((needle) => body.includes(needle)),
  };
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const meta = await gql(`{
    priceLists(first: 1) { edges { node { id name } } }
    prices(first: 1) { edges { node { id unitPriceExact } } }
    accountingConnections(first: 1) { edges { node { id name } } }
    accountingItemLinks(first: 1) { edges { node { id name } } }
    accountingPartyLinks(first: 1) { edges { node { id name } } }
    accountingSyncOperations(first: 1) { edges { node { id name } } }
  }`);
  record(
    'api/entities-reachable',
    meta?.data && !meta?.errors ? 'PASS' : 'FAIL',
    {
      keys: Object.keys(meta?.data ?? {}),
      errors: meta?.errors?.map((error) => error.message).slice(0, 5) ?? [],
    },
  );

  const navMeta = await gql(
    `{
      navigationMenuItems {
        id
        name
        type
        position
        icon
        folderId
        viewId
      }
    }`,
    'metadata',
  );
  const navItems = navMeta?.data?.navigationMenuItems ?? [];
  const folders = navItems.filter((item) => item.type === 'FOLDER');
  const catalogFolder = folders.find((item) => item.name === 'کالا و خدمات');
  const accountingFolder = folders.find((item) => item.name === 'حسابداری');
  const quotationsFolder = folders.find((item) => item.name === 'پیش‌فاکتورها');
  const catalogChildren = navItems.filter(
    (item) => item.folderId === catalogFolder?.id,
  );
  const accountingChildren = navItems.filter(
    (item) => item.folderId === accountingFolder?.id,
  );
  const quotationsChildren = navItems.filter(
    (item) => item.folderId === quotationsFolder?.id,
  );
  record(
    'meta/nav-structure',
    catalogFolder &&
      accountingFolder &&
      quotationsFolder &&
      catalogChildren.length >= 3 &&
      accountingChildren.length >= 6 &&
      quotationsChildren.length >= 1
      ? 'PASS'
      : 'FAIL',
    {
      catalogChildren: catalogChildren.length,
      accountingChildren: accountingChildren.length,
      quotationsChildren: quotationsChildren.length,
      accountingNames: accountingChildren.map((item) => item.name),
    },
  );

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message.slice(0, 160)));

  const catalogExpand = await expandAndCheck(page, 'کالا و خدمات', [
    'همهٔ کالا و خدمات',
    'فهرست‌های قیمت',
    'قیمت‌ها',
  ]);
  await page.screenshot({
    path: path.join(OUT_DIR, '01a-catalog-folder.png'),
    fullPage: true,
  });

  const accountingExpand = await expandAndCheck(page, 'حسابداری', [
    'پیش‌نیازهای حسابداری',
    'تنظیمات حسابداری',
    'اتصال‌های حسابداری',
    'نگاشت کالاها',
    'نگاشت اشخاص',
    'همگام‌سازی',
  ]);
  await page.screenshot({
    path: path.join(OUT_DIR, '01b-accounting-folder.png'),
    fullPage: true,
  });

  const quotationsExpand = await expandAndCheck(page, 'پیش‌فاکتورها', [
    'همهٔ پیش‌فاکتورها',
  ]);
  await page.screenshot({
    path: path.join(OUT_DIR, '01c-quotations-folder.png'),
    fullPage: true,
  });

  const bodyAfter = await page.evaluate(() => document.body.innerText || '');
  record(
    'nav/folders-and-entries',
    catalogExpand.open &&
      accountingExpand.open &&
      quotationsExpand.open &&
      !bodyAfter.includes('شماره‌گذاری پیش‌فاکتور') &&
      !bodyAfter.includes('نسخه‌های پیش‌فاکتور')
      ? 'PASS'
      : 'FAIL',
    { catalogExpand, accountingExpand, quotationsExpand },
  );
  await page.screenshot({ path: path.join(OUT_DIR, '01-nav.png'), fullPage: true });

  for (const route of ROUTES) {
    await page.goto(`${BASE}${route.path}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(7000);
    const ui = await page.evaluate((expects) => {
      const body = document.body.innerText || '';
      return {
        ok: expects.every((needle) => body.includes(needle)),
        found: expects.filter((needle) => body.includes(needle)),
        missing: expects.filter((needle) => !body.includes(needle)),
        snippet: body
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 22),
      };
    }, route.expect);
    record(route.check, ui.ok ? 'PASS' : 'FAIL', ui);
    await page.screenshot({
      path: path.join(OUT_DIR, `${route.check.replace(/\//g, '-')}.png`),
      fullPage: true,
    });
  }

  await browser.close();
  const failures = results.filter((entry) => entry.status === 'FAIL');
  console.log(
    `SUMMARY pass=${results.filter((entry) => entry.status === 'PASS').length} fail=${failures.length}`,
  );
  fs.writeFileSync(path.join(OUT_DIR, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failures.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FAIL', error.message);
  process.exit(1);
});

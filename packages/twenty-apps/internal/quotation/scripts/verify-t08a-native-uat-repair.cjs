// T08-A native owner UAT repair: no legacy prices nav/forms; admin cannot delete prices.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-t08a', 'repair-' + stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const listId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const results = {};

fs.mkdirSync(out, { recursive: true });

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();

const pass = (id, detail) => {
  results[id] = { status: 'PASS', detail };
  console.log('PASS', id, typeof detail === 'string' ? detail : JSON.stringify(detail));
};
const fail = (id, error) => {
  results[id] = { status: 'FAIL', error: String(error?.message || error) };
  console.error('FAIL', id, error);
  throw error;
};
const run = async (id, fn) => {
  try {
    pass(id, await fn());
  } catch (error) {
    fail(id, error);
  }
};

(async () => {
  assert.equal(git('rev-parse', 'HEAD'), '63c9bc1c03939e92c1570ac33c56bbd495b2a3fa');
  assert.ok(fs.existsSync(state), 'auth state required: ' + state);

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });
  const context = await browser.newContext({
    storageState: state,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const shot = async (name) => page.screenshot({ path: path.join(out, name + '.png'), fullPage: true });

  const warm = async () => {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(8000);
    assert(!/\/welcome|\/sign-in/.test(page.url()), 'authenticated state required: ' + page.url());
  };
  const waitBody = async (pattern, timeout = 60000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const text = await page.locator('body').innerText();
      if (pattern.test(text)) return text;
      await page.waitForTimeout(1000);
    }
    throw new Error('body never matched ' + pattern + ' at ' + page.url());
  };

  try {
    await warm();

    await run('sql-nav-destroyed', async () => {
      const remaining = sql(
        `select count(*) from core."navigationMenuItem" where "universalIdentifier"='86fba6c7-8983-42dd-9423-8288c262a421'`,
      );
      assert.equal(remaining, '0');
      return { remaining };
    });

    await run('sql-index-legacy-hidden', async () => {
      const still = sql(
        `select count(*) from core."viewField" vf
         join core.view v on v.id=vf."viewId"
         join core."objectMetadata" o on o.id=v."objectMetadataId"
         join core."fieldMetadata" f on f.id=vf."fieldMetadataId"
         where v."key"='INDEX' and o."nameSingular" in ('priceList','price')
           and f.name in ('validFrom','validTo','isDefault','prices','versions')
           and vf."isVisible"=true`,
      );
      assert.equal(still, '0');
      return { still };
    });

    await run('nav-no-standalone-prices', async () => {
      await page.goto(BASE + '/object/priceList/' + listId, {
        waitUntil: 'domcontentloaded',
        timeout: 120000,
      });
      const body = await waitBody(/فهرست‌های قیمت|نرخ فروش|مدیریت قیمت/);
      // Standalone prices object must not appear as a catalog nav sibling.
      const sidebar = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('a,button,[role="link"]')];
        return nodes
          .map((el) => ({
            t: (el.innerText || el.getAttribute('aria-label') || '').trim(),
            h: el.getAttribute('href') || '',
          }))
          .filter((row) => /قیمت|price/i.test(row.t + ' ' + row.h));
      });
      const standaloneNav = sidebar.filter(
        (row) =>
          /\/objects\/prices\b/.test(row.h) ||
          (/^قیمت‌ها$/.test(row.t.replace(/\s+/g, '')) && !/فهرست/.test(row.t)),
      );
      assert.equal(standaloneNav.length, 0, 'standalone prices nav still present: ' + JSON.stringify(standaloneNav));
      await shot('01-nav');
      return { sidebarSample: sidebar.slice(0, 12) };
    });

    await run('list-index-no-legacy-columns', async () => {
      await page.goto(BASE + '/objects/priceLists', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await waitBody(/فهرست‌های قیمت|فهرست قیمت جدید/);
      // Force hard metadata refresh once.
      await page.reload({ waitUntil: 'domcontentloaded' });
      const body = await waitBody(/فهرست‌های قیمت|فهرست قیمت جدید/);
      // Header strip must not advertise legacy validity / raw relations as visible columns.
      // Visible header strip sits between Options controls and the first data row.
      const headers = await page.evaluate(() => {
        const lines = (document.body.innerText || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const start = lines.findIndex((l) => l === 'نام');
        if (start < 0) return [];
        const out = [];
        for (let i = start; i < lines.length; i += 1) {
          const line = lines[i];
          if (/^[A-Za-zآ-ی]$/.test(line)) break; // avatar initial before row name
          if (/^R02-|^IRR$|^\d/.test(line)) break;
          out.push(line);
          if (out.length >= 16) break;
        }
        return out;
      });
      const joined = headers.join(' | ');
      assert.ok(headers.includes('نام'), 'name header missing: ' + joined);
      assert.ok(!headers.includes('معتبر از'), joined);
      assert.ok(!headers.includes('معتبر تا'), joined);
      assert.ok(!headers.includes('فهرست پیش‌فرض'), joined);
      assert.ok(!headers.includes('نسخه‌ها'), joined);
      await shot('02-list-index');
      return { headers, joined };
    });

    await run('list-create-no-legacy-date-inputs', async () => {
      await page.goto(BASE + '/objects/priceLists', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await waitBody(/فهرست قیمت جدید|ایجاد فهرست قیمت/);
      const createBtn = page.getByRole('button', { name: /فهرست قیمت جدید|ایجاد فهرست قیمت/i }).first();
      await createBtn.click();
      await page.waitForTimeout(2500);
      const dialog = page.locator('[role="dialog"]').first();
      await dialog.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
      const formText = (await dialog.isVisible().catch(() => false))
        ? await dialog.innerText()
        : await page.locator('body').innerText();
      const dateInputs = await page.locator('input[type="date"]').count();
      assert.equal(dateInputs, 0, 'date inputs present on create');
      assert.doesNotMatch(formText, /معتبر از/);
      assert.doesNotMatch(formText, /معتبر تا/);
      assert.match(formText, /نام|کد|ارز|فعال/i);
      await shot('03-create-form');
      await page.keyboard.press('Escape');
      return { dateInputs, excerpt: formText.slice(0, 240) };
    });

    await run('index-row-opens-versioned-workspace', async () => {
      await page.goto(BASE + '/object/priceList/' + listId, {
        waitUntil: 'domcontentloaded',
        timeout: 120000,
      });
      await waitBody(/نرخ فروش|مدیریت قیمت|فهرست‌های قیمت/);
      const manage = page.getByRole('button', { name: /مدیریت قیمت‌ها/i }).first();
      if (await manage.isVisible().catch(() => false)) await manage.click();
      const tab = page.getByRole('tab', { name: /قیمت|مدیریت/i }).first();
      if (await tab.isVisible().catch(() => false)) await tab.click();
      const panel = page.getByTestId('price-list-members-panel');
      await panel.waitFor({ state: 'visible', timeout: 60000 });
      const text = await panel.innerText();
      assert.match(text, /نسخه|منتشر|قیمت/i);
      await shot('04-workspace');
      return { excerpt: text.slice(0, 240) };
    });

    await run('ui-no-price-delete-action', async () => {
      await page.goto(BASE + '/objects/prices', { waitUntil: 'domcontentloaded', timeout: 120000 });
      const body = await waitBody(/قیمت‌ها|قیمت واحد|All قیمت/);
      // Open first row action menu if present.
      const more = page.locator('button[aria-label*="Open"], button[aria-label*="More"], button[aria-label*="بیشتر"]').first();
      if (await more.isVisible().catch(() => false)) await more.click();
      await page.waitForTimeout(500);
      const deleteItems = await page.getByRole('menuitem', { name: /حذف|Delete|Destroy|Trash|سطل/i }).count();
      assert.equal(deleteItems, 0, 'delete menuitem still offered');
      await shot('05-prices-actions');
      return { deleteItems };
    });

    await run('graphql-admin-delete-rejected', async () => {
      const priceId = sql(`select id from "${schema}"."_price" where "deletedAt" is null limit 1`);
      assert.match(priceId, /^[0-9a-f-]{36}$/i);

      // Admin actor via login-token mint (pilot.a). Browser cross-origin to :3002 is blocked.
      const { mint } = require('./crm129-mint-user-token.cjs');
      const token = await mint('pilot.a@local.test', 'PilotPass123!');
      const gql = async (query) => {
        const res = await fetch(API + '/graphql', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ query }),
        });
        return { status: res.status, body: await res.json() };
      };

      const deleteOne = await gql(`mutation { deletePrice(id: "${priceId}") { id } }`);
      assert.ok((deleteOne.body?.errors || []).length > 0, 'deletePrice must fail: ' + JSON.stringify(deleteOne.body));
      const msg = JSON.stringify(deleteOne.body.errors);
      assert.match(msg, /PRICE_WORKSPACE_REQUIRED|PRICE_UNSAFE|FORBIDDEN|قیمت‌ها فقط|مجاز نیست/i, msg);

      const still = sql(
        `select count(*) from "${schema}"."_price" where id='${priceId}' and "deletedAt" is null`,
      );
      assert.equal(still, '1', 'price must remain');

      const deleteMany = await gql(
        `mutation { deletePrices(filter: { id: { eq: "${priceId}" } }) { totalCount } }`,
      );
      assert.ok((deleteMany.body?.errors || []).length > 0, 'deletePrices must fail');

      const create = await gql('mutation { createPrice(data: { unitPriceExact: "1" }) { id } }');
      assert.ok((create.body?.errors || []).length > 0, 'createPrice must fail');

      await shot('06-after-rejected-mutations');
      return {
        priceId,
        deleteOne: deleteOne.body.errors[0]?.message,
        deleteMany: deleteMany.body.errors[0]?.message,
        create: create.body.errors[0]?.message,
      };
    });
  } finally {
    await browser.close();
  }

  const summary = {
    sha: git('rev-parse', 'HEAD'),
    stamp,
    appVersion: JSON.parse(
      fs.readFileSync(path.join(root, 'packages/twenty-apps/internal/quotation/package.json'), 'utf8'),
    ).version,
    results,
  };
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  const ok = Object.values(results).every((r) => r.status === 'PASS');
  console.log('REPAIR_GATE', ok ? 'PASS' : 'FAIL', out);
  process.exit(ok ? 0 : 1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

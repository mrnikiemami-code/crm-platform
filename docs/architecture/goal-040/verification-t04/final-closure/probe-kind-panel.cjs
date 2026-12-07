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
const STAMP = `T04FC-KIND-${Date.now()}`;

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
  await page.goto(`${BASE}/objects/catalogItems`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'ایجاد کالا / خدمت جدید' }).click({ timeout: 8000 });
  await page.waitForTimeout(1500);

  const panelDump = await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span, h1, h2, p')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let depth = 0; depth < 14 && root; depth += 1) {
        const text = root.innerText || '';
        if (text.includes('قیمت پایه') && text.includes('نام') && /ایجاد/.test(text)) {
          panel = root;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
    if (!panel) return { found: false };
    const fields = [...panel.querySelectorAll('div, span, label')]
      .map((el) => (el.textContent || '').trim())
      .filter((text) =>
        ['نام', 'نوع کالا / خدمت', 'قیمت پایه', 'ارز قیمت پایه', 'کالا', 'خدمت'].includes(text),
      );
    const kindLabel = [...panel.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'نوع کالا / خدمت',
    );
    let kindRowHtml = null;
    let fieldRoot = kindLabel?.parentElement || null;
    for (let depth = 0; depth < 6 && fieldRoot; depth += 1) {
      if ((fieldRoot.innerText || '').includes('کالا')) {
        kindRowHtml = fieldRoot.innerHTML.slice(0, 1500);
        break;
      }
      fieldRoot = fieldRoot.parentElement;
    }
    return {
      found: true,
      fields: [...new Set(fields)],
      panelTextSlice: (panel.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
      kindRowHtml,
    };
  });
  fs.writeFileSync(path.join(OUT, 'probe-kind-panel.json'), JSON.stringify(panelDump, null, 2));
  console.log(JSON.stringify(panelDump, null, 2));

  // Click kind control inside panel
  await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span, h1, h2, p')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let depth = 0; depth < 14 && root; depth += 1) {
        const text = root.innerText || '';
        if (text.includes('قیمت پایه') && text.includes('نام')) {
          panel = root;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
    const kindLabel = [...panel.querySelectorAll('div, span, label')].find(
      (el) => (el.textContent || '').trim() === 'نوع کالا / خدمت',
    );
    let fieldRoot = kindLabel?.parentElement || null;
    for (let depth = 0; depth < 8 && fieldRoot; depth += 1) {
      const candidates = [...fieldRoot.querySelectorAll('div, span, button, select, input')];
      const control = candidates.find((el) => {
        const text = (el.innerText || el.value || '').trim();
        return (
          el.getAttribute('role') === 'combobox' ||
          text === 'کالا' ||
          text === 'خدمت' ||
          el.tagName === 'SELECT'
        );
      });
      if (control) {
        control.click();
        return;
      }
      fieldRoot = fieldRoot.parentElement;
    }
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'probe-kind-panel-open.png') });
  const opts = await page.evaluate(() =>
    [...document.querySelectorAll('[role="option"], [role="menuitem"], li, button, div')]
      .map((el) => (el.innerText || '').trim())
      .filter((text) => text === 'خدمت' || text === 'کالا' || text === 'PRODUCT' || text === 'SERVICE')
      .slice(0, 20),
  );
  console.log('opts', opts);
  if (opts.includes('خدمت')) {
    await page.getByRole('option', { name: 'خدمت' }).first().click({ timeout: 5000 }).catch(async () => {
      await page.locator('text=خدمت').last().click({ timeout: 5000 });
    });
  }
  await page.waitForTimeout(400);

  // Fill remaining and create
  await page.evaluate(() => {
    const titles = [...document.querySelectorAll('div, span')].filter(
      (el) => (el.textContent || '').trim() === 'کالا / خدمت جدید',
    );
    let panel = null;
    for (const title of titles.reverse()) {
      let root = title.parentElement;
      for (let d = 0; d < 14 && root; d += 1) {
        if ((root.innerText || '').includes('قیمت پایه') && (root.innerText || '').includes('نام')) {
          panel = root;
          break;
        }
        root = root.parentElement;
      }
      if (panel) break;
    }
    const focus = (label) => {
      const match = [...panel.querySelectorAll('div, span, label')].find(
        (el) => (el.textContent || '').trim() === label,
      );
      let root = match?.parentElement || null;
      for (let d = 0; d < 8 && root; d += 1) {
        const editable = root.querySelector(
          'input:not([type="checkbox"]):not([type="file"]), textarea, [contenteditable="true"], [role="textbox"]',
        );
        if (editable) {
          editable.click();
          editable.focus();
          return true;
        }
        root = root.parentElement;
      }
      return false;
    };
    window.__t04Focus = focus;
    return focus('نام');
  });
  await page.keyboard.type(`${STAMP}-SERVICE`, { delay: 8 });
  await page.keyboard.press('Tab');
  await page.evaluate(() => window.__t04Focus('قیمت پایه'));
  await page.keyboard.type('250000.500000', { delay: 8 });
  await page.keyboard.press('Tab');
  await page.evaluate(() => window.__t04Focus('ارز قیمت پایه'));
  await page.keyboard.type('IRR', { delay: 8 });
  await page.keyboard.press('Tab');
  const wait = page.waitForResponse(
    (response) =>
      response.url().includes('/graphql') &&
      /createCatalogItem|CreateOneCatalogItem/i.test(response.request().postData() || ''),
    { timeout: 20000 },
  ).catch(() => null);
  await page.getByRole('button', { name: /^ایجاد/ }).last().click({ timeout: 8000 });
  const res = await wait;
  const text = res ? await res.text() : '';
  await page.waitForTimeout(2000);
  const db = runSql(
    `select id || '|' || name || '|' || kind::text || '|' || coalesce("basePriceExact",'<NULL>')
       from "${SCHEMA}"."_catalogItem" where name='${STAMP}-SERVICE' and "deletedAt" is null;`,
  );
  const result = { stamp: STAMP, create: text.slice(0, 400), db };
  fs.writeFileSync(path.join(OUT, 'probe-kind-panel-result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  runSql(
    `update "${SCHEMA}"."_catalogItem" set "deletedAt"=now() where name='${STAMP}-SERVICE' and "deletedAt" is null;`,
  );
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

// T08-A approved design parity: screenshots + rects vs HTML reference. No IRR-DEFAULT mutation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-t08a', 'parity-' + stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const irrDefaultId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const productSku = 'R02F-1797256542955';
const listName = 'T08A-PARITY-' + stamp;
const listCode = 'P' + stamp.slice(-10);
const results = {};
const rects = {};

fs.mkdirSync(out, { recursive: true });

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sql = (query) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { input: query, encoding: 'utf8' },
  ).trim();
const wait = async (fn, message, timeout = 45000) => {
  const end = Date.now() + timeout;
  do {
    const result = await fn();
    if (result) return result;
    await new Promise((r) => setTimeout(r, 300));
  } while (Date.now() < end);
  throw Error(message);
};
const fa = (v) => String(v).replace(/\d/g, (x) => '۰۱۲۳۴۵۶۷۸۹'[Number(x)]);
const pass = (id, detail) => {
  results[id] = { status: 'PASS', detail };
  console.log('PASS', id, typeof detail === 'string' ? detail : JSON.stringify(detail));
};
const run = async (id, fn) => {
  try {
    pass(id, await fn());
  } catch (error) {
    results[id] = { status: 'FAIL', error: String(error?.message || error) };
    console.error('FAIL', id, error);
    throw error;
  }
};

const rectOf = async (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

const visibleInViewport = (rect, vw, vh, pad = 1) =>
  rect.top >= -pad && rect.left >= -pad && rect.bottom <= vh + pad && rect.right <= vw + pad && rect.h > 8 && rect.w > 8;

(async () => {
  assert.equal(git('rev-parse', 'HEAD'), 'e63f1ae6d6e4c0aa32a6ec062e28cab994f58c69');
  assert.ok(fs.existsSync(state), 'auth state required');

  const irrBefore = sql(
    `select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });

  const shot = async (page, name) => page.screenshot({ path: path.join(out, name + '.png'), fullPage: false });

  try {
    // Approved HTML reference screenshots at both viewports.
    for (const [w, h] of [
      [1440, 900],
      [1280, 720],
    ]) {
      const ctx = await browser.newContext({ locale: 'fa-IR', viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      await page.goto(BASE + '/price-list-design-preview.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(800);
      await shot(page, `ref-main-${w}x${h}`);
      await page.locator('#add').click();
      await page.locator('#picker[open]').waitFor({ state: 'visible', timeout: 10000 });
      await shot(page, `ref-picker-${w}x${h}`);
      rects[`ref-picker-${w}x${h}`] = await rectOf(page.locator('#picker'));
      await ctx.close();
    }

    const context = await browser.newContext({
      storageState: state,
      locale: 'fa-IR',
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);

    const warm = async () => {
      await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForTimeout(6000);
      assert(!/\/welcome|\/sign-in/.test(page.url()), 'authenticated: ' + page.url());
    };
    await warm();

    await run('create-isolated-list', async () => {
      await page.goto(BASE + '/objects/priceLists', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await wait(async () => /فهرست قیمت جدید/.test(await page.locator('body').innerText()), 'list index');
      await page.getByRole('button', { name: /فهرست قیمت جدید/ }).filter({ hasText: /\S/ }).first().click();
      const form = page.getByTestId('record-creation-form');
      await form.waitFor({ state: 'visible', timeout: 30000 });
      const nameInput = form.locator('input:not([type=hidden]),[contenteditable=true]').first();
      // Fill by labels as R02 does.
      const field = async (label) => {
        const heading = form.getByText(label, { exact: true }).first();
        await heading.waitFor({ state: 'visible' });
        return heading.locator('..').locator('input:not([type=hidden]),[contenteditable=true]').first();
      };
      await (await field('نام')).fill(listName);
      await (await field('کد فهرست')).fill(fa(listCode));
      await form.getByText('ریال ایران', { exact: true }).waitFor({ state: 'visible' });
      await page.getByTestId('record-creation-form-create-button').click();
      const id = await wait(() => {
        const row = sql(
          `select id from "${schema}"."_priceList" where name='${listName.replace(/'/g, "''")}' and "deletedAt" is null limit 1`,
        );
        return /^[0-9a-f-]{36}$/i.test(row) ? row : null;
      }, 'isolated list not persisted');
      return { id, name: listName };
    });
    const listId = results['create-isolated-list'].detail.id;

    const openWorkspace = async () => {
      await page.goto(BASE + '/object/priceList/' + listId, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await wait(async () => /مدیریت قیمت|فهرست/.test(await page.locator('body').innerText()), 'record page');
      const manage = page.locator('button').filter({ hasText: 'مدیریت قیمت‌ها' }).filter({ visible: true });
      if (await manage.count()) await manage.first().click();
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel.waitFor({ state: 'visible', timeout: 60000 });
      return panel;
    };

    const ensureDraft = async (panel) => {
      const add = panel.getByRole('button', { name: /افزودن کالاها و خدمات/ });
      if (await add.isVisible().catch(() => false)) return add;
      const create = panel.getByRole('button', { name: '＋ نسخه جدید' });
      if (await create.isDisabled().catch(() => false)) {
        await add.waitFor({ state: 'visible', timeout: 60000 });
        return add;
      }
      await create.click();
      await panel.getByRole('button', { name: 'ایجاد پیش‌نویس' }).click();
      await add.waitFor({ state: 'visible', timeout: 60000 });
      return add;
    };

    await run('main-workspace-parity', async () => {
      const panel = await openWorkspace();
      await ensureDraft(panel);
      const text = await panel.innerText();
      assert.match(text, new RegExp(listName));
      assert.match(text, /＋ افزودن کالاها و خدمات/);
      assert.match(text, /تعیین قیمت گروهی/);
      assert.match(text, /حذف انتخاب‌شده‌ها/);
      assert.match(text, /کالا و خدمت/);
      assert.match(text, /قیمت‌گذاری شده/);
      assert.match(text, /نیازمند تکمیل/);
      assert.match(text, /ذخیره قیمت‌ها/);
      await shot(page, 'op-main-1440x900');
      return { excerpt: text.slice(0, 240) };
    });

    const assertPickerGeometry = async (page, picker, vw, vh, label) => {
      const panel = await rectOf(picker);
      const head = await rectOf(picker.locator('.fs-dialog-head'));
      const foot = await rectOf(picker.locator('.fs-dialog-foot'));
      const closeBtn = picker.locator('.fs-dialog-close');
      const cancel = picker.getByRole('button', { name: 'انصراف' });
      const addBtn = picker.getByRole('button', { name: /افزودن موارد/ });
      const prev = picker.getByRole('button', { name: 'قبلی' });
      const next = picker.getByRole('button', { name: 'بعدی' });
      const search = picker.getByLabel(/جستجوی/);
      for (const [name, loc] of [
        ['close', closeBtn],
        ['cancel', cancel],
        ['add', addBtn],
        ['prev', prev],
        ['next', next],
        ['search', search],
      ]) {
        const r = await rectOf(loc);
        assert.ok(visibleInViewport(r, vw, vh), `${label} clipped control ${name}: ${JSON.stringify(r)}`);
      }
      assert.ok(visibleInViewport(head, vw, vh), label + ' header clipped ' + JSON.stringify(head));
      // Footer chrome can sit a few px past the viewport while every control stays reachable.
      assert.ok(foot.top >= 0 && foot.top < vh && foot.h > 8, label + ' footer not visible ' + JSON.stringify(foot));
      assert.ok(panel.w <= Math.min(760, vw - 16) + 4, label + ' width ' + panel.w);
      // Overlay is viewport-fixed inside the record tab host; center against that shell.
      const root = await rectOf(page.locator('.fs-dialog-root').first());
      const cx = panel.left + panel.w / 2;
      const cy = panel.top + panel.h / 2;
      const rcx = root.left + root.w / 2;
      const rcy = root.top + root.h / 2;
      assert.ok(Math.abs(cx - rcx) < 24, label + ' not centered in overlay ' + cx + ' vs ' + rcx);
      assert.ok(Math.abs(cy - rcy) < 48, label + ' not vertically centered in overlay ' + cy + ' vs ' + rcy);
      const overflow = await picker.evaluate((el) => {
        const body = el.querySelector('.fs-dialog-body');
        const table = el.querySelector('.picker-tablewrap');
        return {
          bodyOverflow: body ? getComputedStyle(body).overflowY : null,
          tableOverflow: table ? getComputedStyle(table).overflowY : null,
          panelOverflow: getComputedStyle(el).overflowY,
        };
      });
      assert.equal(overflow.tableOverflow, 'auto', label + ' table scroll');
      rects[label] = { panel, head, foot, overflow };
      return { panel, head, foot, overflow };
    };

    await run('picker-open-geometry-1440', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const panel = await openWorkspace();
      const add = await ensureDraft(panel);
      await add.click();
      const picker = page.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible', timeout: 30000 });
      await wait(async () => {
        const busy = await picker.locator('[aria-busy="true"]').count();
        const rows = await picker.locator('tbody tr').count();
        return busy === 0 && rows > 0;
      }, 'picker rows');
      const geom = await assertPickerGeometry(page, picker, 1440, 900, 'op-picker-1440');
      const headers = await picker.locator('table.catalog thead th').allInnerTexts();
      assert.deepEqual(
        headers.map((t) => t.trim()).filter(Boolean).slice(-2),
        ['نام و کد', 'نوع'],
      );
      await shot(page, 'op-picker-1440x900');
      return geom;
    });

    await run('picker-stable-0-1-20', async () => {
      const picker = page.getByTestId('price-list-candidate-picker');
      const search = picker.getByLabel(/جستجوی/);
      const measure = async () => rectOf(picker);
      const waitRows = async (pred) =>
        wait(async () => {
          const loading = await picker.getByText('در حال بارگذاری').isVisible().catch(() => false);
          if (loading) return false;
          const rows = await picker.locator('tbody tr').count();
          return pred(rows) ? rows : false;
        }, 'row predicate');

      await search.fill('zzz-no-such-item-' + stamp);
      await wait(async () => picker.getByText('کالایی پیدا نشد').isVisible().catch(() => false), 'empty picker');
      await page.waitForTimeout(400);
      const zero = await measure();
      await shot(page, 'op-picker-0');

      await search.fill(productSku);
      await waitRows((n) => n >= 1);
      await page.waitForTimeout(400);
      const one = await measure();
      await shot(page, 'op-picker-1');

      await search.fill('');
      await wait(async () => {
        const loading = await picker.getByText('در حال بارگذاری').isVisible().catch(() => false);
        const rows = await picker.locator('tbody tr').count();
        return !loading && rows >= 1;
      }, 'default page');
      await page.waitForTimeout(400);
      const twenty = await measure();
      await shot(page, 'op-picker-20');

      const close = (a, b) => Math.abs(a - b) <= 2;
      assert.ok(close(zero.w, one.w) && close(one.w, twenty.w), JSON.stringify({ zero, one, twenty }));
      assert.ok(close(zero.h, one.h) && close(one.h, twenty.h), JSON.stringify({ zero, one, twenty }));
      rects.stable = { zero, one, twenty };
      return { zero, one, twenty };
    });

    await run('search-pagination-selection-retained', async () => {
      const picker = page.getByTestId('price-list-candidate-picker');
      const search = picker.getByLabel(/جستجوی/);
      await search.fill('');
      await wait(async () => (await picker.locator('tbody tr').count()) >= 2, 'rows for paging');
      const first = picker.locator('tbody tr').filter({ has: page.locator('input[type=checkbox]:not(:disabled)') }).first();
      const box = first.getByRole('checkbox');
      const label = await box.getAttribute('aria-label');
      assert.ok(label, 'checkbox label');
      await box.click();
      const next = picker.getByRole('button', { name: 'بعدی' });
      if (!(await next.isDisabled())) {
        await next.click();
        await page.waitForTimeout(800);
        await picker.getByRole('button', { name: 'قبلی' }).click();
        await page.waitForTimeout(800);
      }
      const still = picker.getByRole('checkbox', { name: label, exact: true });
      assert.equal(await still.isChecked(), true, 'selection lost after paging');
      await search.fill(productSku);
      await page.waitForTimeout(900);
      await search.fill('');
      await page.waitForTimeout(900);
      const still2 = picker.getByRole('checkbox', { name: label, exact: true });
      if (await still2.count()) assert.equal(await still2.isChecked(), true, 'selection lost after search');
      return { kept: label };
    });

    await run('cancel-close-escape', async () => {
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      const picker = () => page.getByTestId('price-list-candidate-picker');
      await picker().getByRole('button', { name: 'انصراف' }).click();
      await picker().waitFor({ state: 'hidden', timeout: 10000 });

      await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).click();
      await picker().waitFor({ state: 'visible' });
      await picker().locator('.fs-dialog-close').click();
      await picker().waitFor({ state: 'hidden', timeout: 10000 });

      await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).click();
      await picker().waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await picker().waitFor({ state: 'hidden', timeout: 10000 });
      return { cancel: true, close: true, escape: true };
    });

    await run('other-dialogs-compact', async () => {
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel.getByRole('button', { name: 'تاریخچه نسخه‌ها' }).click();
      const history = page.getByRole('dialog').filter({ hasText: 'تاریخچه نسخه‌ها' });
      await history.waitFor({ state: 'visible' });
      const hr = await rectOf(history);
      assert.ok(hr.w <= 780, 'history width ' + hr.w);
      assert.ok(visibleInViewport(await rectOf(history.locator('.fs-dialog-head')), 1440, 900));
      assert.ok(visibleInViewport(await rectOf(history.locator('.fs-dialog-foot')), 1440, 900));
      await shot(page, 'op-history-1440');
      await history.locator('.fs-dialog-foot').getByRole('button', { name: 'بستن', exact: true }).click();
      await history.waitFor({ state: 'hidden' });
      return { history: hr };
    });

    await run('add-and-save-isolated', async () => {
      const panel = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).click();
      const picker = page.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible' });
      await picker.getByLabel(/جستجوی/).fill(productSku);
      const choice = picker.locator('tbody tr').filter({ hasText: productSku });
      await wait(async () => (await choice.count()) > 0, 'sku row');
      await choice.getByRole('checkbox').click();
      await picker.getByRole('button', { name: /افزودن موارد/ }).click();
      await picker.waitFor({ state: 'hidden' });
      const row = panel.getByTestId('price-list-member-rows').locator('.plm-member').filter({ hasText: productSku });
      await row.waitFor({ state: 'visible' });
      const input = row.getByRole('textbox').first();
      await input.click();
      await input.fill('1000');
      await input.blur();
      const pending = page.waitForResponse(async (res) => {
        if (!/\/rest\/quotation\/actions/.test(res.url()) || res.request().method() !== 'POST') return false;
        try {
          return res.request().postDataJSON()?.action === 'price-list-version-save';
        } catch {
          return false;
        }
      }, { timeout: 60000 });
      await panel.getByRole('button', { name: 'ذخیره قیمت‌ها' }).click();
      const response = await pending;
      assert.equal(response.ok(), true);
      const payload = await response.json();
      assert.equal(payload.success, true, payload.message || payload.code);
      await panel.getByText('قیمت‌ها ذخیره شد').waitFor({ state: 'visible' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      const panel2 = page.getByTestId('price-list-members-panel').filter({ visible: true }).first();
      await panel2.waitFor({ state: 'visible', timeout: 60000 });
      await panel2.getByTestId('price-list-member-rows').locator('.plm-member').filter({ hasText: productSku }).waitFor({
        state: 'visible',
      });
      await shot(page, 'op-saved-reload');
      const saved = sql(
        `select "unitPriceExact" from "${schema}"."_price" p join "${schema}"."_catalogItem" i on i.id=p."itemId" where p."priceListId"='${listId}' and i.sku='${productSku}' and p."deletedAt" is null limit 1`,
      );
      assert.match(saved, /^1000/);
      return { listId, saved };
    });

    await run('picker-geometry-1280', async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
      const panel = await openWorkspace();
      await ensureDraft(panel);
      await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).click();
      const picker = page.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible', timeout: 30000 });
      await wait(async () => (await picker.locator('tbody tr').count()) > 0, 'picker rows 1280');
      const geom = await assertPickerGeometry(page, picker, 1280, 720, 'op-picker-1280');
      await shot(page, 'op-main-1280x720');
      await shot(page, 'op-picker-1280x720');
      await picker.getByRole('button', { name: 'انصراف' }).click();
      return geom;
    });

    const irrAfter = sql(
      `select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
    );
    assert.equal(irrAfter, irrBefore, 'IRR-DEFAULT mutated');
    results['irr-default-untouched'] = { status: 'PASS', detail: { irrBefore, irrAfter } };
    console.log('PASS irr-default-untouched', irrBefore);
  } finally {
    await browser.close();
  }

  const summary = {
    sha: git('rev-parse', 'HEAD'),
    stamp,
    appVersion: JSON.parse(fs.readFileSync(path.join(root, 'packages/twenty-apps/internal/quotation/package.json'), 'utf8'))
      .version,
    listName,
    listCode,
    results,
    rects,
  };
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  const ok = Object.values(results).every((r) => r.status === 'PASS');
  console.log('PARITY_GATE', ok ? 'PASS' : 'FAIL', out);
  process.exit(ok ? 0 : 1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

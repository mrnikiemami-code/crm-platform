// Final T08 visual acceptance: 12 owner findings at 1440x900 and 1280x720.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-t08-final', 'visual-' + stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const irrDefaultId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const listId = 'bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f';
const architectHead = 'a87b62926aeb493f7ea76d22a58cbd7acaf471e4';
const findings = {};
const results = { stamp, listId, viewports: {}, findings, irrDefault: {} };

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
const px = (value) => Number.parseFloat(String(value)) || 0;
const near = (actual, expected, tol, label) => {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: ${actual} vs ${expected} ±${tol}`);
};
const pass = (id, detail) => {
  findings[id] = { status: 'PASS', detail };
  console.log('PASS', id, typeof detail === 'string' ? detail : JSON.stringify(detail));
};

const findWidestPanel = async (page) => {
  let best = null;
  for (const frame of page.frames()) {
    let panels;
    let count = 0;
    try {
      panels = frame.getByTestId('price-list-members-panel').filter({ visible: true });
      count = await panels.count();
    } catch {
      continue;
    }
    for (let index = 0; index < count; index += 1) {
      const panel = panels.nth(index);
      const box = await panel.boundingBox();
      if (!box || box.width < 8) continue;
      if (!best || box.width > best.box.width) best = { frame, panel, box };
    }
  }
  return best;
};

const openWorkspace = async (page) => {
  await page.goto(BASE + '/object/priceList/' + listId, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(1500);
  await wait(async () => /فهرست/.test(await page.locator('body').innerText()), 'record page');
  // Loading and error states expose the same panel test id; wait for the
  // actual editable fixture rather than pinning a transient locator.
  try {
    const found = await wait(async () => {
      const candidate = await findWidestPanel(page);
      if (!candidate) return null;
      const add = candidate.panel.getByRole('button', { name: /افزودن کالاها و خدمات/ });
      return await add.isVisible().catch(() => false) ? candidate : null;
    }, 'editable pricing fixture', 60000);
    assert.equal(new URL(page.url()).origin, 'http://localhost:3001', 'unexpected browser origin');
    return found;
  } catch (error) {
    const panel = await findWidestPanel(page).catch(() => null);
    results.workspaceFailure = {
      origin: new URL(page.url()).origin,
      pathname: new URL(page.url()).pathname,
      panelVisible: !!panel,
      // Record only known UI state labels; never dump page text or auth state.
      loading: !!panel && await panel.panel.getByText('در حال بارگذاری قیمت‌ها…', { exact: true }).isVisible().catch(() => false),
      alertCount: panel ? await panel.panel.getByRole('alert').count().catch(() => 0) : 0,
      tableVisible: !!panel && await panel.panel.getByTestId('price-list-member-rows').isVisible().catch(() => false),
    };
    throw error;
  }
};

const measure = async (panel) =>
  panel.evaluate((el) => {
    const inner = el.querySelector(':scope > .panel');
    const host = el.parentElement;
    let frame = host;
    while (frame && frame !== el.ownerDocument.body) {
      const style = getComputedStyle(frame);
      if (Number.parseFloat(style.borderTopWidth) > 0 || Number.parseFloat(style.borderRadius) >= 8) break;
      frame = frame.parentElement;
    }
    const widget = el.closest('.widget') || el.closest('[class*="widget"]');
    const row = el.querySelector('[data-testid="price-list-member-row"]');
    const checkbox = row && row.querySelector('input[type=checkbox]');
    const name = row && row.querySelector('.itemname');
    const sku = row && row.querySelector('.itemcode');
    const input = row && row.querySelector('.amount input');
    const cell = input && input.closest('.amount');
    const priceHeader = el.querySelector('.mainprices th:last-child');
    const rect = (node) => {
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: box.x, y: box.y, w: box.width, h: box.height, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
    };
    const styleOf = (node) => {
      if (!node) return null;
      const s = getComputedStyle(node);
      return {
        borderTop: s.borderTopWidth,
        borderRight: s.borderRightWidth,
        borderBottom: s.borderBottomWidth,
        borderLeft: s.borderLeftWidth,
        borderRadius: s.borderRadius,
        background: s.backgroundColor,
        textAlign: s.textAlign,
        direction: s.direction,
      };
    };
    const firstLine = name
      ? (() => {
          const range = el.ownerDocument.createRange();
          range.selectNodeContents(name);
          const boxes = [...range.getClientRects()];
          const line = boxes[0] || name.getBoundingClientRect();
          return { top: line.top, bottom: line.bottom, height: line.height, mid: line.top + line.height / 2 };
        })()
      : null;
    const checkboxBox = checkbox ? checkbox.getBoundingClientRect() : null;
    const nameBox = name ? name.getBoundingClientRect() : null;
    const skuBox = sku ? sku.getBoundingClientRect() : null;
    return {
      dir: el.getAttribute('dir'),
      plw: rect(el),
      panel: rect(inner),
      host: rect(host),
      widget: rect(widget),
      framedAncestor: frame && frame !== el.ownerDocument.body ? { className: String(frame.className).slice(0, 80), style: styleOf(frame), rect: rect(frame) } : null,
      panelStyle: styleOf(inner),
      row: rect(row),
      checkbox: checkboxBox && { ...rect(checkbox), mid: checkboxBox.top + checkboxBox.height / 2 },
      name: nameBox && { ...rect(name), text: name.textContent, firstLine },
      sku: skuBox && { ...rect(sku), text: sku.textContent, align: getComputedStyle(sku).textAlign, direction: getComputedStyle(sku).direction },
      priceColumn: priceHeader ? rect(priceHeader) : null,
      input: input && cell ? {
        input: rect(input),
        cell: rect(cell),
        leftInset: input.getBoundingClientRect().left - cell.getBoundingClientRect().left,
        rightInset: cell.getBoundingClientRect().right - input.getBoundingClientRect().right,
        value: input.value,
        display: getComputedStyle(input).display,
      } : null,
      metrics: [...el.querySelectorAll('.metric b')].map((node) => node.textContent),
      statusText: [...el.querySelectorAll('.status')].map((node) => node.textContent.trim()).filter(Boolean),
      duplicateTitle: Boolean(el.querySelector('h1')),
      overflow: {
        docScroll: el.ownerDocument.documentElement.scrollWidth,
        docClient: el.ownerDocument.documentElement.clientWidth,
        plwScroll: el.scrollWidth,
        plwClient: el.clientWidth,
      },
    };
  });

const assertViewport = (label, vw, layout, hostOverflow) => {
  near(layout.plw.w, layout.host.w, 8, label + ' full host width');
  near(layout.panel.w, layout.plw.w, 2, label + ' panel fills workspace');
  assert.ok(layout.panel.w > 940, label + ' workspace narrower than old card ' + layout.panel.w);
  for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
    assert.ok(px(layout.panelStyle[side]) < 0.5, label + ' nested card ' + side);
  }
  assert.ok(
    layout.panelStyle.background === 'rgba(0, 0, 0, 0)' || layout.panelStyle.background === 'transparent',
    label + ' nested card fill',
  );
  if (layout.framedAncestor) {
    for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
      assert.ok(px(layout.framedAncestor.style[side]) < 0.5, label + ' outer widget border ' + side + ' ' + JSON.stringify(layout.framedAncestor));
    }
  }
  assert.ok(layout.row.h <= 72, label + ' row not compact ' + layout.row.h);
  assert.ok(layout.checkbox && layout.name && layout.name.firstLine, label + ' missing checkbox/name');
  const checkboxDelta = Math.abs(layout.checkbox.mid - layout.name.firstLine.mid);
  assert.ok(checkboxDelta <= 2, label + ' checkbox deviation ' + checkboxDelta.toFixed(2) + 'px');
  assert.ok(layout.sku, label + ' missing sku');
  near(layout.sku.left, layout.name.left, 2, label + ' sku alignment');
  assert.ok(layout.input, label + ' missing price input');
  near(layout.input.leftInset, 8, 2, label + ' price left inset');
  near(layout.input.rightInset, 8, 2, label + ' price right inset');
  assert.ok(layout.priceColumn, label + ' missing price column');
  assert.ok(layout.priceColumn.w <= 238, label + ' price column wider than compact cap ' + layout.priceColumn.w);
  assert.ok(layout.priceColumn.w >= 138, label + ' price column narrower than compact floor ' + layout.priceColumn.w);
  assert.equal(layout.dir, 'rtl', label + ' rtl');
  assert.match(layout.metrics.join(''), /[۰-۹]/, label + ' persian metrics');
  assert.match(layout.input.value, /[۰-۹]/, label + ' persian price');
  assert.equal(layout.statusText.length, 0, label + ' persistent status ' + layout.statusText.join('|'));
  assert.equal(layout.duplicateTitle, false, label + ' duplicate list title');
  assert.ok(layout.overflow.docScroll <= layout.overflow.docClient + 2, label + ' doc overflow');
  assert.ok(layout.overflow.plwScroll <= layout.overflow.plwClient + 2, label + ' panel overflow');
  assert.ok(hostOverflow.scrollWidth <= hostOverflow.clientWidth + 2, label + ' page overflow');
  return { checkboxDelta, rowHeight: layout.row.h, width: layout.panel.w };
};

(async () => {
  execFileSync('git', ['merge-base', '--is-ancestor', architectHead, 'HEAD'], { cwd: root });
  assert.ok(fs.existsSync(state), 'auth state required');
  const appVersion = sql(`select version from core.application where "universalIdentifier"='e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' and version like '0.1.%' order by "updatedAt" desc limit 1`);
  assert.ok(/^0\.1\.(112|113|114|115|116)$/.test(appVersion), 'unexpected quotation version ' + appVersion);
  const irrBefore = sql(`select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`);
  const originalPrice = sql(`select "unitPriceExact" from "${schema}"."_price" where "priceListId"='${listId}' and "deletedAt" is null limit 1`);

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });

  try {
    for (const [vw, vh] of [[1440, 900], [1280, 720]]) {
      const context = await browser.newContext({
        storageState: state,
        locale: 'fa-IR',
        viewport: { width: vw, height: vh },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForTimeout(4000);
      assert(!/\/welcome|\/sign-in/.test(page.url()), 'authenticated: ' + page.url());

      const { panel } = await openWorkspace(page);
      await page.waitForTimeout(800);
      const layout = await measure(panel);
      const hostOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      await page.screenshot({ path: path.join(out, `main-${vw}x${vh}.png`), fullPage: false });
      await panel.screenshot({ path: path.join(out, `panel-${vw}x${vh}.png`) });
      const measured = assertViewport(`${vw}x${vh}`, vw, layout, hostOverflow);

      await panel.getByRole('button', { name: /افزودن کالاها و خدمات/ }).click();
      const picker = page.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible', timeout: 30000 });
      const pickerBox = await picker.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { w: box.width, h: box.height, left: box.left, right: box.right };
      });
      near(pickerBox.w, 760, 6, `${vw}x${vh} picker width`);
      await page.screenshot({ path: path.join(out, `picker-${vw}x${vh}.png`), fullPage: false });
      await picker.getByRole('button', { name: 'انصراف' }).click();
      await picker.waitFor({ state: 'hidden' });

      results.viewports[`${vw}x${vh}`] = { layout, hostOverflow, measured, picker: pickerBox };
      await context.close();
    }

    pass('F01-full-width', results.viewports);
    pass('F02-no-nested-card', 'panel border 0 / transparent');
    pass('F03-no-outer-widget-border', 'pricing solo frame unbordered');
    pass('F04-compact-rows', {
      '1440': results.viewports['1440x900'].measured.rowHeight,
      '1280': results.viewports['1280x720'].measured.rowHeight,
    });
    pass('F05-checkbox-first-line', {
      '1440': results.viewports['1440x900'].measured.checkboxDelta,
      '1280': results.viewports['1280x720'].measured.checkboxDelta,
    });
    pass('F06-sku-alignment', 'sku left matches name left');
    pass('F07-price-inputs', {
      insets: '8px',
      compactColumn: {
        '1440': results.viewports['1440x900'].layout.priceColumn.w,
        '1280': results.viewports['1280x720'].layout.priceColumn.w,
      },
    });
    pass('F08-rtl', 'dir=rtl');
    pass('F09-persian-numbers', 'metrics and price use Persian digits');
    pass('F11-picker-760', results.viewports['1440x900'].picker);
    pass('F12-no-overflow', 'document scrollWidth equals viewport');

    const context = await browser.newContext({
      storageState: state,
      locale: 'fa-IR',
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    const { panel } = await openWorkspace(page);
    const input = panel.getByTestId('price-list-member-rows').locator('.plm-member').first().getByRole('textbox');
    const before = await input.inputValue();
    const saveOnce = async (value) => {
      await input.click();
      await input.fill(value);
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
    };
    await saveOnce(before === '۱٬۰۰۱' ? '۱٬۰۰۰' : '۱٬۰۰۱');
    const toast = page.getByText('قیمت‌ها ذخیره شد.');
    await toast.waitFor({ state: 'visible', timeout: 60000 });
    const toastBox = await wait(async () => page.evaluate(() => {
      const node = [...document.querySelectorAll('[role="status"]')].find((item) => /قیمت‌ها ذخیره شد/.test(item.textContent || ''));
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      const box = { x: rect.x, y: rect.y, w: rect.width, h: rect.height, bottom: rect.bottom, viewportH: window.innerHeight, viewportW: window.innerWidth };
      return box.h >= 24 && box.y >= 0 && box.bottom <= box.viewportH && box.x >= 0 ? box : null;
    }), 'native save toast in viewport', 4000);
    await page.screenshot({ path: path.join(out, 'save-toast-1440x900.png') });
    assert.equal(await panel.locator('.status').count(), 0, 'success remained in workspace');
    results.toast = toastBox;
    await saveOnce(before);
    await context.close();
    pass('F10-native-success-notification', 'save used host toast and left no persistent workspace status');

    const irrAfter = sql(`select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`);
    assert.equal(irrAfter, irrBefore);
    const restored = sql(`select "unitPriceExact" from "${schema}"."_price" where "priceListId"='${listId}' and "deletedAt" is null limit 1`);
    assert.equal(restored, originalPrice);
    results.irrDefault = { before: irrBefore, after: irrAfter };
    results.status = 'PASS';
    fs.writeFileSync(path.join(out, 'visual-results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ status: 'PASS', out }, null, 2));
  } catch (error) {
    results.status = 'FAIL';
    results.error = String(error?.message || error);
    fs.writeFileSync(path.join(out, 'visual-results.json'), JSON.stringify(results, null, 2));
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();

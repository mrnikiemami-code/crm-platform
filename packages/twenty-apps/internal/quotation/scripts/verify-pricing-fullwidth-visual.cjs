// Visual retest: full-width pricing workspace at 1440x900 and 1280x720. No IRR-DEFAULT mutation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const root = path.resolve(__dirname, '../../../../..');
const stamp = String(Date.now());
const out = path.join(root, 'docs/architecture/goal-040/verification-pricing-fullwidth', 'visual-' + stamp);
const state = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const irrDefaultId = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';
const listId = 'bf2aadb6-7ee2-432e-aa33-df3a7bb38c7f';
const requiredHead = 'e91b83abb280fff4bc5d539415c4344e56ea22ba';
const results = { stamp, listId, viewports: {}, picker: {}, irrDefault: {} };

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

const findWidestPanel = async (page) => {
  let best = null;
  for (const frame of page.frames()) {
    const panels = frame.getByTestId('price-list-members-panel').filter({ visible: true });
    const count = await panels.count();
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
  await wait(async () => /مدیریت قیمت|فهرست/.test(await page.locator('body').innerText()), 'record page');
  // Record page layout already hosts the pricing workspace. Clicking «مدیریت قیمت‌ها»
  // opens a narrower side-panel instance and must not be measured as the record workspace.
  const found = await wait(async () => findWidestPanel(page), 'price list members panel');
  await found.panel.waitFor({ state: 'visible', timeout: 60000 });
  return found;
};

const measureLayout = async (frame, panel) =>
  panel.evaluate((el) => {
    const inner = el.querySelector(':scope > .panel');
    const versionbar = el.querySelector('.versionbar');
    const metrics = el.querySelector('.metrics');
    const table = el.querySelector('table.mainprices');
    const host = el.parentElement;
    let content = host;
    let walker = host;
    while (walker && walker !== el.ownerDocument.body) {
      const width = walker.getBoundingClientRect().width;
      if (width >= (content ? content.getBoundingClientRect().width : 0) - 1) content = walker;
      walker = walker.parentElement;
      if (content && content.getBoundingClientRect().width > el.ownerDocument.documentElement.clientWidth - 280) break;
    }
    const rect = (node) => {
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return {
        x: box.x,
        y: box.y,
        w: box.width,
        h: box.height,
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      };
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
        maxWidth: s.maxWidth,
        width: s.width,
        overflowX: s.overflowX,
      };
    };
    const chain = [];
    let node = el;
    while (node && chain.length < 12) {
      chain.push({
        tag: node.tagName,
        className: typeof node.className === 'string' ? node.className.slice(0, 80) : '',
        id: node.id || '',
        clientWidth: node.clientWidth,
        scrollWidth: node.scrollWidth,
        rect: rect(node),
      });
      node = node.parentElement;
    }
    const amountCells = [...el.querySelectorAll('.mainprices .amount')];
    const inputs = amountCells.map((cell) => {
      const input = cell.querySelector('input');
      if (!input) return null;
      const cellBox = cell.getBoundingClientRect();
      const inputBox = input.getBoundingClientRect();
      const inputStyle = getComputedStyle(input);
      const cellStyle = getComputedStyle(cell);
      return {
        cell: rect(cell),
        input: rect(input),
        leftInset: inputBox.left - cellBox.left,
        rightInset: cellBox.right - inputBox.right,
        topInset: inputBox.top - cellBox.top,
        bottomInset: cellBox.bottom - inputBox.bottom,
        display: inputStyle.display,
        width: inputStyle.width,
        maxWidth: inputStyle.maxWidth,
        textAlign: inputStyle.textAlign,
        cellPaddingLeft: cellStyle.paddingLeft,
        cellPaddingRight: cellStyle.paddingRight,
      };
    }).filter(Boolean);
    const metricBorders = [...el.querySelectorAll('.metric')].map((metric) => {
      const s = getComputedStyle(metric);
      return {
        borderLeft: s.borderLeftWidth,
        borderRight: s.borderRightWidth,
        borderTop: s.borderTopWidth,
        borderBottom: s.borderBottomWidth,
      };
    });
    const doc = el.ownerDocument.documentElement;
    const body = el.ownerDocument.body;
    return {
      plw: rect(el),
      panel: rect(inner),
      host: rect(host),
      content: rect(content),
      versionbar: rect(versionbar),
      metrics: rect(metrics),
      table: rect(table),
      plwStyle: styleOf(el),
      panelStyle: styleOf(inner),
      versionbarStyle: styleOf(versionbar),
      metricsStyle: styleOf(metrics),
      metricBorders,
      inputs,
      chain,
      overflow: {
        docScroll: doc.scrollWidth,
        docClient: doc.clientWidth,
        bodyScroll: body.scrollWidth,
        bodyClient: body.clientWidth,
        plwScroll: el.scrollWidth,
        plwClient: el.clientWidth,
        panelScroll: inner ? inner.scrollWidth : null,
        panelClient: inner ? inner.clientWidth : null,
        tableScroll: table ? table.scrollWidth : null,
        tableClient: table ? table.clientWidth : null,
      },
    };
  });

const assertNoCardChrome = (style, label) => {
  assert.ok(style, label + ' missing');
  for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
    assert.ok(px(style[side]) < 0.5, `${label} ${side}=${style[side]}`);
  }
  assert.equal(style.borderRadius === '0px' || px(style.borderRadius) === 0, true, label + ' radius ' + style.borderRadius);
};

const assertViewport = (label, vw, vh, layout, hostOverflow) => {
  assert.ok(layout.panel, label + ' panel missing');
  assert.ok(layout.host, label + ' host missing');
  assert.ok(layout.content, label + ' content column missing');
  // Full available content width: panel and .plw fill the record workspace, not a centered 940px card.
  near(layout.plw.w, layout.host.w, 8, label + ' plw vs host width');
  near(layout.panel.w, layout.plw.w, 2, label + ' panel vs plw width');
  near(layout.plw.w, layout.content.w, 16, label + ' plw vs available content width');
  assert.ok(layout.panel.w > 940, label + ' panel still at or below old 940px card ' + layout.panel.w + ' at ' + vw);
  assert.ok(Math.abs((layout.panel.left + layout.panel.right) / 2 - (layout.host.left + layout.host.right) / 2) < 8, label + ' panel not filling host');
  assertNoCardChrome(layout.panelStyle, label + ' panel');
  assert.ok(
    layout.panelStyle.background === 'rgba(0, 0, 0, 0)' || layout.panelStyle.background === 'transparent',
    label + ' panel background ' + layout.panelStyle.background,
  );
  for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
    assert.ok(px(layout.versionbarStyle[side]) < 0.5, label + ' versionbar ' + side);
  }
  for (const [index, metric] of layout.metricBorders.entries()) {
    assert.ok(px(metric.borderLeft) < 0.5 && px(metric.borderRight) < 0.5, label + ' metric border ' + index);
  }
  assert.ok(layout.inputs.length > 0, label + ' no price inputs');
  for (const [index, input] of layout.inputs.entries()) {
    assert.equal(input.display, 'block', label + ' input display ' + index);
    near(input.leftInset, px(input.cellPaddingLeft), 2, label + ' input left inset ' + index);
    near(input.rightInset, px(input.cellPaddingRight), 2, label + ' input right inset ' + index);
    assert.ok(input.input.w > 80, label + ' input too narrow ' + index);
  }
  assert.ok(layout.overflow.plwScroll <= layout.overflow.plwClient + 2, label + ' plw overflow ' + JSON.stringify(layout.overflow));
  assert.ok(layout.overflow.panelScroll <= layout.overflow.panelClient + 2, label + ' panel overflow ' + JSON.stringify(layout.overflow));
  assert.ok(layout.overflow.docScroll <= layout.overflow.docClient + 2, label + ' iframe/doc overflow ' + JSON.stringify(layout.overflow));
  assert.ok(hostOverflow.scrollWidth <= hostOverflow.clientWidth + 2, label + ' host page overflow ' + JSON.stringify(hostOverflow));
  assert.ok(layout.panel.right <= vw + 2, label + ' panel past viewport ' + layout.panel.right);
  assert.ok(layout.table.right <= layout.panel.right + 2, label + ' table past panel');
  return { vw, vh };
};

(async () => {
  assert.equal(git('rev-parse', 'HEAD'), requiredHead);
  assert.ok(fs.existsSync(state), 'auth state required');
  const appVersion = sql(`select version from core.application where "universalIdentifier"='e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb' and version like '0.1.%' order by "updatedAt" desc limit 1`);
  assert.equal(appVersion, '0.1.110');
  const irrBefore = sql(
    `select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
  );

  const browser = await chromium.launch({
    headless: true,
    channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge',
  });

  try {
    for (const [vw, vh] of [
      [1440, 900],
      [1280, 720],
    ]) {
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

      const { frame, panel } = await openWorkspace(page);
      const add = panel.getByRole('button', { name: /افزودن کالاها و خدمات/ });
      await add.waitFor({ state: 'visible', timeout: 60000 });
      await page.waitForTimeout(800);
      const layout = await measureLayout(frame, panel);
      const hostOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyScroll: document.body.scrollWidth,
        bodyClient: document.body.clientWidth,
      }));
      await page.screenshot({ path: path.join(out, `main-${vw}x${vh}.png`), fullPage: false });
      await panel.screenshot({ path: path.join(out, `panel-${vw}x${vh}.png`) });
      assertViewport(`${vw}x${vh}`, vw, vh, layout, hostOverflow);

      await add.click();
      const picker = frame.getByTestId('price-list-candidate-picker');
      await picker.waitFor({ state: 'visible', timeout: 30000 });
      await wait(async () => {
        const busy = await picker.locator('[aria-busy="true"]').count();
        return busy === 0;
      }, 'picker ready');
      const pickerBox = await picker.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          w: box.width,
          h: box.height,
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
          width: style.width,
          maxWidth: style.maxWidth,
        };
      });
      const expectedPickerWidth = Math.min(760, vw);
      near(pickerBox.w, expectedPickerWidth, 6, `${vw}x${vh} picker width`);
      assert.ok(pickerBox.left >= -1 && pickerBox.right <= vw + 1, `${vw}x${vh} picker clipped ${JSON.stringify(pickerBox)}`);
      const pickerOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      assert.ok(pickerOverflow.scrollWidth <= pickerOverflow.clientWidth + 2, `${vw}x${vh} picker caused page overflow`);
      await page.screenshot({ path: path.join(out, `picker-${vw}x${vh}.png`), fullPage: false });
      await picker.getByRole('button', { name: 'انصراف' }).click();
      await picker.waitFor({ state: 'hidden' });

      results.viewports[`${vw}x${vh}`] = { layout, hostOverflow, picker: pickerBox };
      results.picker[`${vw}x${vh}`] = pickerBox;
      await context.close();
    }

    const irrAfter = sql(
      `select count(*) from "${schema}"."_price" where "priceListId"='${irrDefaultId}' and "deletedAt" is null`,
    );
    assert.equal(irrAfter, irrBefore);
    results.irrDefault = { before: irrBefore, after: irrAfter };
    results.status = 'PASS';
    fs.writeFileSync(path.join(out, 'visual-results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ status: 'PASS', out, results }, null, 2));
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

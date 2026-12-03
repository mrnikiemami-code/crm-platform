// Proves the CRM-129 UX pass on the Dev app: tab order/dismissal, row-menu press
// behaviour, draft-form column layout at desktop/tablet/mobile, the repeated add-row
// button, and typed-price sanitising.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const devUrl = new URL(BASE);
if (devUrl.port !== '3001' || !(devUrl.hostname === 'localhost' || devUrl.hostname.endsWith('.localhost') || devUrl.hostname === '127.0.0.1')) {
  throw new Error('Use the current-checkout Vite Host on :3001, not the old :3002 image');
}
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'crm129-ux');

const log = (...parts) => console.log(...parts);
const results = [];
const record = (check, status, detail) => {
  results.push({ check, status, detail });
  log(`${status} ${check} :: ${JSON.stringify(detail).slice(0, 400)}`);
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => log('PAGEERROR', error.message.slice(0, 200)));

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(2000);
  const personId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 5) { edges { node { id } } } }' }),
    });
    return (await response.json())?.data?.people?.edges?.[0]?.node?.id ?? null;
  });
  await page.goto(`${BASE}/object/person/${personId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4500);

  // The record page renders its tabs only after the app bundle is fetched; a cold
  // or freshly synced app takes longer than a fixed settle.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const ready = await page
      .evaluate(() =>
        [...document.querySelectorAll('a, button, [role="tab"]')].some(
          (element) => (element.innerText || '').trim() === 'اسناد حسابداری',
        ),
      )
      .catch(() => false);
    if (ready) break;
    await page.waitForTimeout(500);
  }

  // --- 1. tab order
  const tabs = await page.evaluate(() => {
    const seen = new Set();
    const list = [];
    for (const element of document.querySelectorAll('a, button, [role="tab"]')) {
      const text = (element.innerText || '').trim();
      const rect = element.getBoundingClientRect();
      if (text === '' || rect.width < 20 || rect.top > 160) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      list.push({ text, top: Math.round(rect.top), left: Math.round(rect.left) });
    }
    return list;
  });
  log('TABS', JSON.stringify(tabs));
  const accountingIndex = tabs.findIndex((tab) => tab.text === TAB_LABEL);
  const calendarIndex = tabs.findIndex((tab) => tab.text.includes('تقویم') || tab.text.includes('Calendar'));
  record(
    'tab/last-after-calendar',
    accountingIndex === tabs.length - 1 && calendarIndex >= 0 && accountingIndex > calendarIndex ? 'PASS' : 'FAIL',
    { accountingIndex, calendarIndex, total: tabs.length },
  );

  const tabPoint = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('a, button, [role="tab"]')].find(
      (element) => (element.innerText || '').trim() === label,
    );
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  if (tabPoint === null) throw new Error('accounting tab not found');
  await page.mouse.click(tabPoint.x, tabPoint.y);

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }
  record('tab/register-ready', (await page.evaluate(() => document.querySelectorAll('.ad-row').length)) > 0 ? 'PASS' : 'FAIL', {});

  const insets = await page.locator('.ad-root').first().evaluate((root) => {
    const measure = (selector) => {
      const node = root.querySelector(selector);
      if (!node) return null;
      const style = getComputedStyle(node);
      return [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(parseFloat);
    };
    return { toolbar: measure('.ad-toolbar'), footer: measure('.ad-footer') };
  });
  record('register/toolbar-footer-insets', Object.values(insets).every((values) => values && values.every((n) => n >= 10)) ? 'PASS' : 'FAIL', insets);

  // --- 2. dots trigger must not paint a black ring when pressed
  const triggerPoint = async (index) =>
    page.evaluate((rowIndex) => {
      const button = document.querySelectorAll('.ad-row .fs-menu-trigger')[rowIndex];
      if (!button) return null;
      const rect = button.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }, index);

  const first = await triggerPoint(0);
  await page.mouse.click(first.x, first.y);
  await page.waitForTimeout(800);
  const ring = await page.evaluate((point) => {
    const active = document.activeElement;
    const stack = document.elementsFromPoint(point.x, point.y).slice(0, 3);
    return {
      activeTag: active?.tagName ?? null,
      activeClass: String(active?.className ?? '').slice(0, 40),
      activeOutline: active === null ? null : getComputedStyle(active).outline,
      hitTag: stack[0]?.tagName ?? null,
      hitOutline: stack[0] === undefined ? null : getComputedStyle(stack[0]).outline,
      menu: document.querySelectorAll('.fs-menu').length,
    };
  }, first);
  log('RING', JSON.stringify(ring));
  const noRing = ring.activeOutline !== null && !/auto|solid/.test(ring.activeOutline.replace('none', ''));
  record('menu/no-black-ring', noRing ? 'PASS' : 'FAIL', ring);
  await page.screenshot({
    path: path.join(OUT_DIR, 'register-trigger.png'),
    clip: { x: 0, y: 180, width: 420, height: 220 },
  });

  // --- 3. pressing the same row must dismiss, not freeze
  const rowCell = await page.evaluate(() => {
    const cell = document.querySelector('.ad-row .ad-cell:nth-child(3)');
    const rect = cell.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(rowCell.x, rowCell.y);
  await page.waitForTimeout(1200);
  const afterRowPress = await page.evaluate(() => ({
    menu: document.querySelectorAll('.fs-menu').length,
    dismiss: document.querySelectorAll('.ad-menu-dismiss').length,
  }));
  record('menu/row-press-dismisses', afterRowPress.menu === 0 ? 'PASS' : 'FAIL', afterRowPress);

  const trigger = page.locator('.ad-row .fs-menu-trigger').first();
  await trigger.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const keyboardFocus = await trigger.evaluate((node) => ({
    active: document.activeElement === node,
    visible: node.matches(':focus-visible'),
    width: parseFloat(getComputedStyle(node).outlineWidth),
    style: getComputedStyle(node).outlineStyle,
  }));
  record('menu/keyboard-focus-preserved', keyboardFocus.active && keyboardFocus.visible &&
    keyboardFocus.width >= 2 && keyboardFocus.style !== 'none' ? 'PASS' : 'FAIL', keyboardFocus);

  const searchPoint = await page.evaluate(() => {
    const input = document.querySelector('.ad-search');
    const rect = input.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(searchPoint.x, searchPoint.y);
  await page.keyboard.type('1');
  await page.waitForTimeout(900);
  const searchValue = await page.evaluate(() => document.querySelector('.ad-search')?.value ?? null);
  record('register/still-responsive', searchValue === '1' ? 'PASS' : 'FAIL', { searchValue });
  await page.mouse.click(searchPoint.x, searchPoint.y);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(900);

  const second = await triggerPoint(1);
  await page.mouse.click(second.x, second.y);
  await page.waitForTimeout(900);
  record(
    'menu/reopens-after-row-press',
    (await page.evaluate(() => document.querySelectorAll('.fs-menu').length)) === 1 ? 'PASS' : 'FAIL',
    {},
  );
  await page.mouse.click(rowCell.x, rowCell.y);
  await page.waitForTimeout(700);

  // --- 4. measure the actual host shell, never resize guest DOM artificially.
  const clickReal = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 15000 });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) throw new Error('missing click target');
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const reachable = await locator.evaluate((node, point) => {
      const hit = document.elementFromPoint(point.x, point.y);
      return !node.disabled && !!hit && (node === hit || node.contains(hit));
    }, { x, y });
    if (!reachable) throw new Error('click target is not reachable');
    await page.mouse.click(x, y);
  };
  await clickReal(page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  const FORM = '.qd-form:visible';
  await page.locator(FORM).first().waitFor({ state: 'visible', timeout: 45000 });
  const columns = async () => page.locator(FORM).first().evaluate((form) => {
    const rect = form.getBoundingClientRect();
    const style = getComputedStyle(form);
    const contentWidth = form.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const countColumns = (node) => getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/).length;
    const dialog = form.closest('[data-testid="wide-front-component-dialog"]');
    const dialogRect = dialog?.getBoundingClientRect();
    return {
      viewport: window.innerWidth,
      width: Math.round(rect.width),
      contentWidth,
      modalWidth: dialogRect?.width ?? null,
      grid3: [...form.querySelectorAll('.qd-grid-3')].filter((node) => node.children.length >= 3).map(countColumns),
      grid4: [...form.querySelectorAll('.qd-grid-4')].filter((node) => node.children.length >= 4).map(countColumns),
      overflowPx: Math.max(0, form.scrollWidth - form.clientWidth),
      outsideViewport: rect.left < -1 || rect.right > window.innerWidth + 1,
      centeredContentWidth: form.querySelector('.qd-content')?.getBoundingClientRect().width ?? null,
      footerHeight: form.querySelector('.qd-footer-content')?.getBoundingClientRect().height ?? null,
      footerVisible: (() => {
        const footer = form.querySelector('.qd-footer-content')?.getBoundingClientRect();
        return !!footer && footer.top >= rect.top && footer.bottom <= Math.min(rect.bottom, window.innerHeight) + 1;
      })(),
      rowActionsCompact: [...form.querySelectorAll('.qd-add-line')].every((button) =>
        button.getBoundingClientRect().width < Math.max(180, button.parentElement.getBoundingClientRect().width * 0.85)),
      summaryOutsideFixedFooter: !!form.querySelector('.qd-content .qd-financial-summary') &&
        !form.querySelector('.qd-footer-content .qd-financial-summary'),
    };
  });
  const gridMatches = (measure) => {
    const three = measure.contentWidth >= 680 ? 3 : measure.contentWidth >= 440 ? 2 : 1;
    const four = measure.contentWidth >= 960 ? 4 : measure.contentWidth >= 440 ? 2 : 1;
    return measure.grid3.length >= 2 && measure.grid4.length >= 2 &&
      measure.grid3.every((count) => count === three) &&
      measure.grid4.every((count) => count === four) &&
      measure.overflowPx <= 1 && !measure.outsideViewport &&
      measure.centeredContentWidth > 0 && measure.centeredContentWidth <= 1321 &&
      measure.footerHeight > 0 && measure.footerVisible && measure.rowActionsCompact &&
      measure.summaryOutsideFixedFooter;
  };
  const groups = await page.locator(FORM).first().evaluate((form) => {
    const identity = form.querySelector('.qd-identity');
    const controls = form.querySelector('.qd-controls');
    const lines = form.querySelector('.qd-lines');
    const summary = form.querySelector('.qd-financial-summary');
    const precedes = (a, b) => a && b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const labels = (node) => [...(node?.querySelectorAll('label') ?? [])].map((label) => label.textContent.trim());
    const identityLabels = labels(identity);
    const controlLabels = labels(controls);
    return {
      ordered: !!(precedes(identity, controls) && precedes(controls, lines) && precedes(lines, summary)),
      identityComplete: ['عنوان', 'نوع مشتری', 'مشتری', 'بازدیدکننده / فروشنده', 'نام صادرکننده', 'شناسه ملی صادرکننده', 'کد اقتصادی صادرکننده', 'تلفن صادرکننده', 'نشانی صادرکننده'].every((text) => identityLabels.some((label) => label.startsWith(text))),
      controlsComplete: ['شرایط پرداخت', 'سررسید پرداخت', 'فهرست قیمت', 'اعتبار پیش‌فاکتور تا', 'ارز سند', 'نمایش مبلغ به', 'مبنای رُند کردن', 'شرایط تحویل', 'نوع تخفیف کل'].every((text) => controlLabels.some((label) => label.startsWith(text))),
      summaryHasNoEditableControls: !!summary && !summary.querySelector('input, select, textarea'),
      roundingAvailableBeforeProduct: !!controls && [...controls.querySelectorAll('label')].some((label) => label.textContent.trim().startsWith('مبنای رُند کردن') && label.querySelector('select:not([disabled])')),
    };
  });
  record('form/identity-controls-lines-summary', Object.values(groups).every(Boolean) ? 'PASS' : 'FAIL', groups);

  const pickerAlignment = await page.locator(FORM).first().evaluate((form) => {
    const grid = form.querySelector('.qd-identity .qd-grid-3');
    const title = grid?.querySelector('input');
    const type = grid?.querySelector('select');
    const picker = grid?.querySelector('.qd-customer-trigger');
    if (!title || !type || !picker) return { aligned: false };
    const rects = [title, type, picker].map((element) => element.getBoundingClientRect());
    const heights = rects.map((rect) => rect.height);
    const tops = rects.map((rect) => rect.top);
    return {
      aligned: Math.max(...heights) - Math.min(...heights) <= 1 &&
        Math.max(...tops) - Math.min(...tops) <= 1 &&
        picker.querySelectorAll('button').length === 0,
      heights, tops,
    };
  });
  record('form/customer-picker-aligned', pickerAlignment.aligned ? 'PASS' : 'FAIL', pickerAlignment);
  const desktop = await columns();
  record('form/desktop-three-and-four-columns', desktop.viewport === 1440 &&
    desktop.modalWidth >= 1200 && desktop.contentWidth >= 960 &&
    gridMatches(desktop) ? 'PASS' : 'FAIL', desktop);
  await page.screenshot({ path: path.join(OUT_DIR, 'draft-desktop.png') });

  for (const label of ['سررسید پرداخت', 'اعتبار پیش‌فاکتور تا']) {
    const field = page.locator(FORM).first().locator('.qd-native-date').filter({ has: page.getByRole('button', { name: label, exact: true }) });
    const trigger = field.getByRole('button', { name: label, exact: true });
    await clickReal(trigger);
    const today = field.locator('[role="gridcell"][aria-current="date"]');
    await today.waitFor({ state: 'visible', timeout: 15000 });
    await clickReal(today);
    const selected = await trigger.innerText();
    record('form/jalali-' + label, /[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/.test(selected) ? 'PASS' : 'FAIL', { selected });
  }

  // --- 5. native typing and exact accounting values, not digit-substring checks.
  const card = page.locator(`${FORM} .qd-line-card`).first();
  await clickReal(card.getByRole('combobox').first());
  // Native <option> nodes inside the form's selects also carry role="option" and have
  // no layout box, so the choice has to come from the picker's own listbox.
  await clickReal(
    page.locator(`${FORM} .qd-line-card [role="listbox"] [role="option"]`).first(),
  );
  const price = card.locator('input[data-decimal-input="money"]').first();
  const quantity = card.locator('input[data-decimal-input="quantity"]').first();
  const typeFigure = async (field, text) => {
    await clickReal(field);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(text);
    const live = await field.inputValue();
    const expected = text.replace(/d/g, '').replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]).replace(/\./g, '٫');
    record('form/live-persian-' + text, live === expected ? 'PASS' : 'FAIL', { live, expected });
    await page.keyboard.press('Tab');
  };
  const ascii = (text) => text.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[٬,]/g, '').replace(/٫/g, '.');
  await typeFigure(quantity, '1.5');
  await typeFigure(price, '1234567d8');
  await page.waitForTimeout(700);
  const priceValue = await price.inputValue();
  const quantityValue = await quantity.inputValue();
  const net = await card.locator('.qd-line-totals > div').first().locator('strong').innerText({ timeout: 15000 });
  record('form/price-and-net-exact',
    ascii(priceValue) === '12345678' && ascii(quantityValue) === '1.5' &&
    /^18518517(?:\.0+)?(?:\s|$)/.test(ascii(net)) ? 'PASS' : 'FAIL',
    { priceValue, quantityValue, net });

  // A valid grouped value can be edited again without joining malformed groups.
  await clickReal(price);
  await page.keyboard.press('End');
  await page.keyboard.type('9');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const appended = await price.inputValue();
  record('form/edit-grouped-price', ascii(appended) === '123456789' ? 'PASS' : 'FAIL', { appended });

  // --- 5b. maximize/restore resizes the same dialog and must not remount the editor.
  const dialogEditor = () => page.locator(FORM).first().evaluate((form) => ({
    price: form.querySelector('.qd-line-card input[data-decimal-input="money"]')?.value ?? null,
    customer: form.querySelector('.qd-customer-trigger')?.getAttribute('title') ?? null,
    lines: form.querySelectorAll('.qd-line-card').length,
  }));
  const maximizeButton = page.locator('[data-testid="wide-front-component-dialog"] button[aria-label="Full screen"]').first();
  const beforeMaximize = await dialogEditor();
  let maximizeDetail = { beforeMaximize, maximized: null, restored: null };
  if ((await maximizeButton.count()) === 0) {
    record('form/maximize-keeps-input', 'FAIL', { reason: 'maximize control missing', beforeMaximize });
  } else {
    await maximizeButton.click();
    await page.waitForTimeout(900);
    maximizeDetail.maximized = await dialogEditor();
    await page.locator('[data-testid="wide-front-component-dialog"] button[aria-label="Restore size"]').first().click();
    await page.waitForTimeout(900);
    maximizeDetail.restored = await dialogEditor();
    record('form/maximize-keeps-input',
      maximizeDetail.maximized.price === beforeMaximize.price &&
      maximizeDetail.restored.price === beforeMaximize.price &&
      maximizeDetail.maximized.customer === beforeMaximize.customer &&
      maximizeDetail.restored.customer === beforeMaximize.customer &&
      maximizeDetail.maximized.lines === beforeMaximize.lines &&
      maximizeDetail.restored.lines === beforeMaximize.lines ? 'PASS' : 'FAIL',
      maximizeDetail);
  }

  // Multi-character insertion models paste/IME without bypassing the native input.
  // The amount must stay invalid, visibly marked, and the save button disabled.
  const validBorder = await price.evaluate((node) => getComputedStyle(node).borderTopColor);
  for (const malformed of ['-1000', '1e3', '12.3.4', '1.1234567']) {
    await clickReal(price);
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(malformed);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(350);
    const actual = await price.inputValue();
    const invalid = await price.getAttribute('aria-invalid');
    const border = await price.evaluate((node) => getComputedStyle(node).borderTopColor);
    const saveDisabled = await page.locator(`${FORM} .qd-actions button`).last()
      .evaluate((button) => button.disabled);
    record('form/refuse-' + malformed,
      actual === malformed.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]).replace(/\./g, '٫') && invalid === 'true' && border !== validBorder && saveDisabled ? 'PASS' : 'FAIL',
      { actual, invalid, border, validBorder, saveDisabled });
  }
  await typeFigure(price, '12345678');

  // --- 6. repeated add-row button under every card
  const beforeAdd = await page.evaluate((selector) => ({
    cards: document.querySelectorAll('.qd-form .qd-line-card').length,
    buttons: document.querySelectorAll('.qd-form .qd-add-line').length,
  }), FORM);
  await page.locator(`.qd-add-line`).first().click();
  await page.waitForTimeout(1200);
  const afterAdd = await page.evaluate((selector) => ({
    cards: document.querySelectorAll('.qd-form .qd-line-card').length,
    buttons: document.querySelectorAll('.qd-form .qd-add-line').length,
  }), FORM);
  record(
    'form/add-row-under-every-card',
    afterAdd.cards === beforeAdd.cards + 1 && afterAdd.buttons === afterAdd.cards ? 'PASS' : 'FAIL',
    { beforeAdd, afterAdd },
  );

  for (const [name, width, height] of [['tablet', 768, 1024], ['mobile', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.locator(FORM).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(350);
    const measured = await columns();
    record('form/' + name + '-real-viewport', measured.viewport === width && gridMatches(measured) ? 'PASS' : 'FAIL', measured);
    await page.screenshot({ path: path.join(OUT_DIR, 'draft-' + name + '.png') });
  }

  // --- 7. the same identity row for a company customer, reached by keyboard only.
  await page.setViewportSize({ width: 1440, height: 900 });
  const companyId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { companies(first: 200) { edges { node { id name } } } }' }),
    });
    const edges = (await response.json())?.data?.companies?.edges ?? [];
    const sorted = [...edges].sort((left, right) => String(right.node.name ?? '').length - String(left.node.name ?? '').length);
    return sorted[0]?.node?.id ?? null;
  });
  await page.goto(`${BASE}/object/company/${companyId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const companyTab = await page.evaluate(async () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const target = [...document.querySelectorAll('a, button, [role="tab"]')].find((element) => (element.innerText || '').trim() === 'اسناد حسابداری');
      if (target) {
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return null;
  });
  if (companyTab === null) throw new Error('company accounting tab missing');
  await page.mouse.click(companyTab.x, companyTab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1200);
  await clickReal(page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  await page.locator(FORM).first().waitFor({ state: 'visible', timeout: 45000 });
  await page.waitForTimeout(2500);

  const identityRow = async () => page.locator(FORM).first().evaluate((form) => {
    const grid = form.querySelector('.qd-identity .qd-grid-3');
    const title = grid?.querySelector('input');
    const type = grid?.querySelector('select');
    const picker = grid?.querySelector('.qd-customer-trigger');
    if (!title || !type || !picker) return { found: false };
    const rects = [title, type, picker].map((element) => element.getBoundingClientRect());
    const label = picker.querySelector('span');
    return {
      found: true,
      heights: rects.map((rect) => Math.round(rect.height * 100) / 100),
      tops: rects.map((rect) => Math.round(rect.top * 100) / 100),
      label: label?.textContent ?? null,
      nestedButtons: picker.querySelectorAll('button').length,
      selectedCompany: picker.getAttribute('title'),
    };
  });

  const companyEmpty = await identityRow();
  record('company/picker-aligned', companyEmpty.found &&
    Math.max(...companyEmpty.heights) - Math.min(...companyEmpty.heights) <= 1 &&
    Math.max(...companyEmpty.tops) - Math.min(...companyEmpty.tops) <= 1 &&
    companyEmpty.nestedButtons === 0 ? 'PASS' : 'FAIL', companyEmpty);

  // Reach the picker with Tab from the type select, never with a scripted focus call.
  // The panel's autoFocus does not cross the host boundary, so the search field is the
  // next stop after the trigger: Tab, open, Tab into search, type, Tab into the list.
  const beforeKeyboard = companyEmpty.selectedCompany;
  await page.locator(`${FORM} .qd-identity select`).first().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(250);
  const searchFocused = await page.evaluate(() => ({
    placeholder: document.activeElement?.getAttribute('placeholder') ?? null,
    inPicker: !!document.activeElement?.closest?.('.qd-customer-picker'),
  }));
  await page.keyboard.type('شرکت', { delay: 40 });
  await page.waitForTimeout(900);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(250);
  const focusedOption = await page.evaluate(() => {
    const active = document.activeElement;
    return { role: active?.getAttribute('role') ?? null, text: (active?.innerText ?? '').slice(0, 40) };
  });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  const companyChosen = await identityRow();
  record('company/picker-keyboard-selects',
    searchFocused.inPicker && focusedOption.role === 'option' &&
    companyChosen.selectedCompany !== null && companyChosen.selectedCompany !== beforeKeyboard
      ? 'PASS' : 'FAIL',
    { searchFocused, focusedOption, beforeKeyboard, companyChosen });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1600);
  const companyNarrow = await identityRow();
  record('company/picker-narrow-height', companyNarrow.found &&
    Math.max(...companyNarrow.heights) - Math.min(...companyNarrow.heights) <= 1 &&
    companyNarrow.heights[0] >= 40 &&
    !String(companyNarrow.label).startsWith('در حال خواندن') ? 'PASS' : 'FAIL', companyNarrow);
  await page.screenshot({ path: path.join(OUT_DIR, 'company-identity.png') });

  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify({ results }, null, 2));
  const failed = results.filter((item) => item.status === 'FAIL');
  log(`SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});





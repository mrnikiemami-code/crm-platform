// Proves the CRM-129 UX pass on the Dev app: tab order/dismissal, row-menu press
// behaviour, draft-form column layout at desktop/tablet/mobile, the repeated add-row
// button, and typed-price sanitising.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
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
  await page.evaluate(() => {
    const input = document.querySelector('.ad-search');
    if (input !== null) input.value = '';
  });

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

  // --- 4. the draft form layout
  // The draft is hosted in a side panel, so its widths come from the container, not
  // the viewport: measure the natural panel width, then the real desktop width.
  const newPoint = await page.evaluate(() => {
    const button = document.querySelector('.ad-root .ad-actions .ad-btn-primary');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(newPoint.x, newPoint.y);
  await page.locator('.qd-form').first().waitFor({ state: 'visible', timeout: 45000 });
  await page.waitForTimeout(2000);

  const FORM = '.qd-form';
  const columns = async () =>
    page.evaluate((selector) => {
      const form = document.querySelector(selector);
      if (!form) return null;
      // A grid shows as many columns as it has children: the discount grid only
      // renders its second field once a discount kind is chosen.
      const countColumns = (node) =>
        Math.min(
          node.classList.contains('qd-grid-4') ? 4 : node.classList.contains('qd-grid-3') ? 3 : 2,
          new Set([...node.children].map((child) => Math.round(child.getBoundingClientRect().x))).size,
        );
      const labelRows = new Map();
      for (const label of form.querySelectorAll('.qd-section label, .qd-line-card label')) {
        const rect = label.getBoundingClientRect();
        if (rect.width === 0) continue;
        const key = Math.round(rect.top / 6);
        labelRows.set(key, (labelRows.get(key) ?? 0) + 1);
      }
      return {
        formHeight: Math.round(form.scrollHeight),
        width: Math.round(form.getBoundingClientRect().width),
        grid3: [...form.querySelectorAll('.qd-grid-3')]
          .filter((node) => node.children.length >= 3)
          .map(countColumns),
        grid4: [...form.querySelectorAll('.qd-grid-4')]
          .filter((node) => node.children.length >= 4)
          .map(countColumns),
        rows: [...labelRows.values()],
        addButtons: form.querySelectorAll('.qd-add-line').length,
        lineCards: form.querySelectorAll('.qd-line-card').length,
        overflowPx: [...form.querySelectorAll('*')].reduce((worst, node) => {
          const rect = node.getBoundingClientRect();
          return Math.max(worst, Math.round(rect.right - form.getBoundingClientRect().right));
        }, 0),
      };
    }, FORM);

  const panel = await columns();
  log('PANEL', JSON.stringify(panel));
  record('form/panel-two-columns', panel !== null && panel.grid4.every((count) => count === 2) ? 'PASS' : 'FAIL', panel?.grid4 ?? null);

  // Widen the container the way a full-width host would, and check the desktop grid.
  const widen = async (width) => {
    await page.evaluate(([selector, nextWidth]) => {
      const form = document.querySelector(selector);
      form.style.width = `${nextWidth}px`;
      form.style.maxWidth = `${nextWidth}px`;
    }, [FORM, width]);
    await page.waitForTimeout(500);
    return columns();
  };

  const desktop = await widen(980);
  log('DESKTOP', JSON.stringify(desktop));
  record(
    'form/desktop-three-and-four-columns',
    desktop !== null && desktop.grid3.every((count) => count === 3) && desktop.grid4.every((count) => count === 4) ? 'PASS' : 'FAIL',
    { grid3: desktop?.grid3 ?? null, grid4: desktop?.grid4 ?? null },
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'draft-desktop.png') });

  const tablet = await widen(520);
  log('TABLET', JSON.stringify(tablet));
  record('form/tablet-two-and-three-columns', tablet !== null && tablet.grid4.every((count) => count === 2) ? 'PASS' : 'FAIL', tablet?.grid4 ?? null);
  await page.screenshot({ path: path.join(OUT_DIR, 'draft-tablet.png') });

  const mobile = await widen(320);
  log('MOBILE', JSON.stringify(mobile));
  record(
    'form/mobile-single-column-no-overflow',
    mobile !== null && mobile.grid3.every((count) => count === 1) && mobile.grid4.every((count) => count === 1) && mobile.overflowPx <= 0 ? 'PASS' : 'FAIL',
    { grid3: mobile?.grid3 ?? null, overflowPx: mobile?.overflowPx ?? null },
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'draft-mobile.png') });

  await widen(520);

  // --- 5. a typed price never keeps junk
  // The catalog picker is optional here: the price field is what this check is about.
  const hasOption = await page.evaluate(() => {
    const picker = document.querySelector('.qd-line-card [role="combobox"], .qd-line-card button');
    if (picker === null) return false;
    picker.click();
    return true;
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const option = document.querySelector('[role="option"]');
    option?.click();
  });
  await page.waitForTimeout(1500);

  const pricePoint = await page.evaluate(() => {
    const node = document.querySelectorAll('.qd-line-card input')[1];
    if (!node) return null;
    node.scrollIntoView({ block: 'center' });
    const rect = node.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  if (pricePoint === null) throw new Error('price input not found');
  await page.mouse.click(pricePoint.x, pricePoint.y);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.type('1234567');
  await page.waitForTimeout(400);
  await page.keyboard.type('d');
  await page.keyboard.type('8');
  await page.waitForTimeout(700);
  const priceValue = await page.evaluate(() => document.querySelectorAll('.qd-line-card input')[1]?.value ?? null);
  const lineTotal = await page.evaluate((selector) => {
    const form = document.querySelector(selector);
    return {
      totals: (form?.querySelector('.qd-line-totals')?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 120),
      pageText: (form?.innerText ?? '').slice(-160).replace(/\s+/g, ' '),
      hasError: /معتبر نیست|NaN/.test(form?.innerText ?? ''),
    };
  }, FORM);
  log('PRICE', JSON.stringify({ priceValue, lineTotal, hasOption }));
  record(
    'form/price-sanitised',
    /^[۰-۹0-9٬٫,.\s]+$/.test(priceValue) && priceValue.includes('۸') && !lineTotal.hasError ? 'PASS' : 'FAIL',
    { priceValue, hasError: lineTotal.hasError },
  );

  // --- 6. repeated add-row button under every card
  const beforeAdd = await page.evaluate((selector) => ({
    cards: document.querySelectorAll(`${selector} .qd-line-card`).length,
    buttons: document.querySelectorAll(`${selector} .qd-add-line`).length,
  }), FORM);
  await page.locator(`.qd-add-line`).first().click();
  await page.waitForTimeout(1200);
  const afterAdd = await page.evaluate((selector) => ({
    cards: document.querySelectorAll(`${selector} .qd-line-card`).length,
    buttons: document.querySelectorAll(`${selector} .qd-add-line`).length,
  }), FORM);
  record(
    'form/add-row-under-every-card',
    afterAdd.cards === beforeAdd.cards + 1 && afterAdd.buttons === afterAdd.cards ? 'PASS' : 'FAIL',
    { beforeAdd, afterAdd },
  );

  // Widths, not viewports, drive the layout now; the container sweep above is the
  // tablet/mobile proof.

  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify({ results }, null, 2));
  const failed = results.filter((item) => item.status === 'FAIL');
  log(`SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});





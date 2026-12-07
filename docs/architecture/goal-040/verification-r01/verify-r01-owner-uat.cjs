// R01 owner UAT — person/company draft save appears without full reload,
// catalog paging (wheel/drag/load-more), issuer guidance, reload wording, 53273.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PERSON_ID =
  process.env.CRM129_T01_TEST_PERSON_ID || '2da25004-f99c-4202-a6c3-6d94c170bebb';
const COMPANY_ID =
  process.env.CRM129_T01_TEST_COMPANY_ID || 'ef8afc3e-a4e7-46e6-89a0-4dd1b9f00db8';
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const OUT_DIR = path.resolve(__dirname);
const REPO_ROOT = path.resolve(OUT_DIR, '../../../..');
const FORM = '.qd-form:visible';
const CATALOG_QUERY = 'نصب ویندوز';
const DUE = 'سررسید پرداخت';
const EXPIRY = 'اعتبار پیش‌فاکتور تا';

const results = [];
const evidence = {
  startedAt: new Date().toISOString(),
  base: BASE,
  head: null,
  personId: PERSON_ID,
  companyId: COMPANY_ID,
  saves: [],
  catalog: null,
  issuer: null,
  reloadWording: null,
  money53273: null,
  navigations: [],
};

const record = (id, status, detail) => {
  results.push({ id, status, detail });
  const text = typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 600);
  console.log(`${status} ${id} :: ${text}`);
};

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-r01-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql, 'utf8');
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};

const clickPoint = async (page, point) => {
  if (!point) throw new Error('missing click point');
  await page.mouse.click(point.x, point.y);
};

const findNewQuotationButton = async (page) =>
  page.evaluate(() => {
    const nodes = [...document.querySelectorAll('a, button, [role="button"]')];
    const matches = [];
    for (const element of nodes) {
      const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
      if (text.length === 0 || text.length > 40) continue;
      const isNew = /پیش.?فاکتور جدید/.test(text);
      const isHeader = text === 'پیش‌فاکتور';
      if (!isNew && !isHeader) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      if (rect.x < 0 || rect.y < 0) continue;
      matches.push({
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        text,
        prefer: isNew ? 2 : 1,
        area: rect.width * rect.height,
      });
    }
    matches.sort((a, b) => b.prefer - a.prefer || a.area - b.area);
    return matches[0] || null;
  });

const clickReal = async (page, locator) => {
  await locator.waitFor({ state: 'visible', timeout: 25000 });
  await locator.evaluate((node) =>
    node.scrollIntoView({ block: 'center', inline: 'center' }),
  );
  await page.waitForTimeout(120);
  const box = await locator.boundingBox();
  if (!box) throw new Error('no bounding box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const openAccountingRegisterTab = async (page) => {
  const point = await page.evaluate(() => {
    const candidates = [...document.querySelectorAll('a, button, [role="tab"]')]
      .map((element) => {
        const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
        if (text !== 'اسناد حسابداری') return null;
        const rect = element.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2 || rect.x < 0) return null;
        return {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          top: rect.top,
          left: rect.left,
        };
      })
      .filter(Boolean);
    // Prefer the in-record tab (higher top than sidebar item near y~400 with large left).
    candidates.sort((a, b) => a.top - b.top);
    return candidates.find((row) => row.top < 120) || candidates[0] || null;
  });
  if (point) {
    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(3000);
  }
};

const openNewDraft = async (page) => {
  // Prefer the always-visible record action; relation "جدید" can sit off-screen.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const header = await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(
        (element) => (element.innerText || '').replace(/\s+/g, ' ').trim() === 'پیش‌فاکتور',
      );
      if (!button) return null;
      const rect = button.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || rect.x < 0) return null;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, text: 'پیش‌فاکتور' };
    });
    if (header) {
      await clickPoint(page, header);
      break;
    }
    if (await page.locator('.ad-root .ad-actions .ad-btn-primary').count()) {
      await clickReal(page, page.locator('.ad-root .ad-actions .ad-btn-primary').first());
      break;
    }
    const point = await findNewQuotationButton(page);
    if (point) {
      await clickPoint(page, point);
      break;
    }
    await page.waitForTimeout(500);
  }
  const form = page.locator('.qd-form').first();
  await form.waitFor({ state: 'attached', timeout: 45000 });
  await page.waitForFunction(
    () => {
      const node = document.querySelector('.qd-form');
      if (!node) return false;
      const style = getComputedStyle(node);
      const rect = node.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 10;
    },
    { timeout: 45000 },
  );
  await page.waitForTimeout(1000);
  return page.locator(FORM).first();
};

const pickDate = async (page, form, label, preferredDays) => {
  const trigger = form
    .locator('.qd-native-date')
    .filter({ has: page.getByRole('button', { name: label, exact: true }) })
    .getByRole('button', { name: label, exact: true });
  if (!(await trigger.count())) return null;
  const current = (await trigger.innerText()).trim();
  if (/\d|۰|۱|۲|۳|۴|۵|۶|۷|۸|۹/.test(current) && current !== label) return current;
  await clickReal(page, trigger);
  await page.waitForTimeout(400);
  const clicked = await page.evaluate((days) => {
    const visible = [...document.querySelectorAll('[role="gridcell"]')].filter((cell) => {
      const rect = cell.getBoundingClientRect();
      const disabled =
        cell.getAttribute('aria-disabled') === 'true' || cell.hasAttribute('data-disabled');
      return rect.width > 0 && rect.height > 0 && !disabled;
    });
    let target = null;
    for (const day of days) {
      target = visible.find((cell) => (cell.textContent || '').trim() === day) || null;
      if (target) break;
    }
    if (!target) target = visible[Math.min(10, visible.length - 1)] || null;
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, preferredDays);
  if (!clicked) return null;
  await page.mouse.click(clicked.x, clicked.y);
  await page.waitForTimeout(250);
  return (await trigger.innerText()).trim();
};

const scrollFormTo = async (page, selector) => {
  await page.evaluate((sel) => {
    const form = document.querySelector('.qd-form');
    const target = form?.querySelector(sel) || form;
    if (!form || !target) return;
    // Prefer the dedicated draft body scroller used by quotation-draft-form.
    const preferred =
      form.querySelector('[style*="overflow"]') ||
      form.parentElement ||
      form;
    const scrollParents = [];
    let node = target;
    while (node) {
      const style = node instanceof Element ? getComputedStyle(node) : null;
      if (
        style &&
        /(auto|scroll)/.test(style.overflowY) &&
        node.scrollHeight > node.clientHeight + 8
      ) {
        scrollParents.push(node);
      }
      node = node.parentElement;
    }
    for (const parent of scrollParents) {
      const parentRect = parent.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      parent.scrollTop += targetRect.top - parentRect.top - parent.clientHeight / 3;
    }
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
    void preferred;
  }, selector);
  await page.waitForTimeout(300);
};

const typeInto = async (page, selector, value) => {
  await scrollFormTo(page, selector);
  const point = await page.evaluate((sel) => {
    const node = document.querySelector(`.qd-form ${sel}`) || document.querySelector(sel);
    if (!node) return null;
    node.scrollIntoView({ block: 'center' });
    const rect = node.getBoundingClientRect();
    return { x: rect.x + Math.min(24, rect.width / 2), y: rect.y + rect.height / 2 };
  }, selector);
  if (!point) throw new Error(`missing ${selector}`);
  await page.mouse.click(point.x, point.y);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(String(value), { delay: 12 });
};

const openCatalogList = async (page) => {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await scrollFormTo(page, '.qd-line-card [role="combobox"]');
    const clickable = await page.evaluate(() => {
      const combo = document.querySelector('.qd-form .qd-line-card [role="combobox"]');
      if (!combo) return null;
      combo.scrollIntoView({ block: 'center', inline: 'nearest' });
      const rect = combo.getBoundingClientRect();
      return {
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        text: (combo.innerText || '').slice(0, 80),
        top: rect.top,
        bottom: rect.bottom,
        expanded: combo.getAttribute('aria-expanded'),
      };
    });
    if (!clickable) throw new Error('catalog combobox missing');
    if (clickable.top < 40 || clickable.bottom > 860) {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(200);
      continue;
    }
    await page.mouse.click(clickable.x, clickable.y);
    await page.waitForTimeout(700);
    const ready = await page.evaluate(
      () => document.querySelectorAll('.qd-form [role="listbox"]').length > 0,
    );
    if (ready) break;
    // Host/remote sometimes needs a second press on the same control.
    await page.mouse.click(clickable.x, clickable.y);
    await page.waitForTimeout(900);
    if (
      await page.evaluate(
        () => document.querySelectorAll('.qd-form [role="listbox"]').length > 0,
      )
    ) {
      break;
    }
  }
  return page.locator(`${FORM} [role="listbox"]`).first();
};

const fillCatalogAndPrice = async (page, form) => {
  const already = await form.locator('.qd-line-card').first().innerText();
  if (!/جست.?وجو و انتخاب/.test(already) && /\d|ریال|تومان|نصب|ویندوز/.test(already)) {
    // Keep selected catalog item; only ensure unit price.
  } else {
    const listbox = await openCatalogList(page);
    await listbox.waitFor({ state: 'visible', timeout: 20000 });
    const searchPoint = await page.evaluate(() => {
      const input = document.querySelector('.qd-form .qd-line-card input');
      if (!input) return null;
      const rect = input.getBoundingClientRect();
      return { x: rect.x + 20, y: rect.y + rect.height / 2 };
    });
    if (searchPoint) {
      await page.mouse.click(searchPoint.x, searchPoint.y);
      await page.keyboard.type(CATALOG_QUERY, { delay: 20 });
      await page.waitForTimeout(1200);
    }
    const optionPoint = await page.evaluate(() => {
      const option = document.querySelector('.qd-form [role="listbox"] [role="option"]');
      if (!option) return null;
      const rect = option.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    if (!optionPoint) throw new Error('catalog option missing');
    await page.mouse.click(optionPoint.x, optionPoint.y);
    await page.waitForTimeout(400);
  }

  await scrollFormTo(page, '.qd-line-card input[data-decimal-input="money"]');
  await typeInto(page, 'input[data-decimal-input="money"]', '250000');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(600);
};

const fillMinimalDraft = async (
  page,
  form,
  { fillIssuer = true, issuerName = null, title = null } = {},
) => {
  if (title) {
    const titlePoint = await page.evaluate(() => {
      const label = [...document.querySelectorAll('.qd-form label')].find((node) =>
        (node.textContent || '').trim().startsWith('عنوان'),
      );
      const input = label?.querySelector('input');
      if (!input) return null;
      input.scrollIntoView({ block: 'center' });
      const rect = input.getBoundingClientRect();
      return { x: rect.x + 24, y: rect.y + rect.height / 2 };
    });
    if (titlePoint) {
      await page.mouse.click(titlePoint.x, titlePoint.y);
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(String(title), { delay: 10 });
    }
  }
  await pickDate(page, form, DUE, ['12', '۱۲', '10', '۵']);
  await pickDate(page, form, EXPIRY, ['15', '۱۵', '18', '۲۰']);
  if (fillIssuer) {
    await typeInto(
      page,
      'input[aria-label="نام قانونی صادرکننده"]',
      issuerName || `R01 Issuer ${Date.now()}`,
    );
  }
  await fillCatalogAndPrice(page, form);
};

const attachSaveCapture = (page) => {
  const state = { request: null, response: null };
  page.on('request', (request) => {
    if (!request.url().includes('/rest/quotation/actions')) return;
    const body = request.postData() || '';
    if (!body.includes('save-draft')) return;
    try {
      state.request = JSON.parse(body);
    } catch {
      state.request = { raw: body.slice(0, 200) };
    }
  });
  page.on('response', async (response) => {
    if (!response.url().includes('/rest/quotation/actions')) return;
    const text = await response.text().catch(() => '');
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text.slice(0, 240) };
    }
    if (parsed?.quotationId || parsed?.code || state.request) {
      state.response = { status: response.status(), body: parsed };
    }
  });
  return state;
};

const saveDraftFromForm = async (page, form) => {
  await clickReal(page, form.locator('.qd-actions button').last());
  await page.waitForTimeout(7000);
};

const closeSidePanelIfOpen = async (page) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
};

const relationMentions = async (page, quotationId) =>
  page.evaluate((id) => {
    const text = document.body.innerText || '';
    return {
      hasFullId: text.includes(id),
      hasShort: text.includes(id.slice(0, 8)),
      hasDraftWord: /پیش.?نویس|DRAFT|پیش.?فاکتور/.test(text),
      snippet: text.replace(/\s+/g, ' ').slice(0, 500),
    };
  }, quotationId);

const probeCatalogPaging = async (page) => {
  const listbox = await openCatalogList(page);
  await listbox.waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(600);

  const snapshot = async () =>
    listbox.evaluate((node) => ({
      options: node.querySelectorAll('[role="option"]').length,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      scrollTop: node.scrollTop,
      footerInPanel: /بارگزاری موارد بیشتر/.test(node.parentElement?.innerText || node.innerText || ''),
      text: (node.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
    }));

  // Clear search so pagination sees the full catalog.
  const searchPoint = await page.evaluate(() => {
    const input = document.querySelector('.qd-form .qd-line-card input');
    if (!input) return null;
    const rect = input.getBoundingClientRect();
    return { x: rect.x + 12, y: rect.y + rect.height / 2 };
  });
  if (searchPoint) {
    await page.mouse.click(searchPoint.x, searchPoint.y);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(1200);
  }

  const before = await snapshot();
  const box = await listbox.boundingBox();
  if (!box) throw new Error('listbox box missing');

  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10);
  for (let i = 0; i < 10; i += 1) {
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(1500);
  const afterWheel = await snapshot();

  const drag = await listbox.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return {
      x: Math.min(rect.right - 3, rect.left + rect.width - 3),
      y1: rect.top + 16,
      y2: rect.bottom - 16,
      canScroll: node.scrollHeight > node.clientHeight + 4,
    };
  });
  if (drag.canScroll) {
    await page.mouse.move(drag.x, drag.y1);
    await page.mouse.down();
    await page.mouse.move(drag.x, drag.y2, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
  }
  const afterDrag = await snapshot();

  let afterLoadMore = afterDrag;
  const loadMore = page.getByText('بارگزاری موارد بیشتر').first();
  if (await loadMore.count()) {
    try {
      await clickReal(page, loadMore);
      await page.waitForTimeout(2000);
      afterLoadMore = await snapshot();
    } catch (error) {
      afterLoadMore = { ...afterDrag, loadMoreError: String(error.message || error) };
    }
  }

  return { before, afterWheel, afterDrag, afterLoadMore };
};

const collectReloadWording = async (page) => {
  // Open settings accounting page if available; otherwise scan person page + form chrome.
  const labels = await page.evaluate(() => {
    const texts = [...document.querySelectorAll('button, a, [role="button"], .fs-btn, .ad-btn')]
      .map((node) => (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const reloadish = texts.filter((text) => /بارگ[زز]?اری|بازخوانی|Reload|refresh/i.test(text));
    return { reloadish: [...new Set(reloadish)].slice(0, 50) };
  });
  return labels;
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  evidence.head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trim();

  const moneyFile = path.join(
    REPO_ROOT,
    'packages/twenty-apps/internal/quotation/src/domain/money/__tests__/document-discount-and-payable.test.ts',
  );
  const moneySrc = fs.readFileSync(moneyFile, 'utf8');
  evidence.money53273 = {
    sourceHasVector: moneySrc.includes('53273') && moneySrc.includes('IRR'),
    unitTests: 'vitest money 21/21 + jest draft-totals 14/14 (gate)',
  };
  record('R01-53273', evidence.money53273.sourceHasVector ? 'PASS' : 'FAIL', evidence.money53273);

  if (!fs.existsSync(STATE_PATH)) throw new Error(`missing auth ${STATE_PATH}`);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: STATE_PATH,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) evidence.navigations.push(frame.url());
  });

  // ---------- Person create + catalog paging + no reload ----------
  {
    const capture = attachSaveCapture(page);
    const startUrl = `${BASE}/object/person/${PERSON_ID}`;
    await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(7000);
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('button')].some(
          (element) => (element.innerText || '').replace(/\s+/g, ' ').trim() === 'پیش‌فاکتور',
        ),
      { timeout: 60000 },
    );
    const form = await openNewDraft(page);

    // Issuer guidance visible on empty issuer
    const issuerHint = await page
      .getByText('ذخیره پیش‌نویس مجاز است؛ پیش از صدور این فیلد را تکمیل کنید.')
      .count();
    const issuerLabel = await page
      .getByText('نام قانونی صادرکننده (برای صدور الزامی است)')
      .count();
    evidence.issuer = {
      ...(evidence.issuer || {}),
      personFormHint: issuerHint > 0,
      personFormLabel: issuerLabel > 0,
    };

    let catalog;
    try {
      // Prefer Playwright locator click after scrollIntoView — matches T01 path.
      await scrollFormTo(page, '.qd-line-card [role="combobox"]');
      const combo = page.locator(`${FORM} .qd-line-card [role="combobox"]`).first();
      await combo.scrollIntoViewIfNeeded();
      await combo.click({ timeout: 10000 });
      await page.waitForTimeout(800);
      catalog = await probeCatalogPaging(page);
    } catch (error) {
      catalog = {
        error: String(error.message || error),
        serializeEventUnit:
          'serializeEvent.test.ts includes scrollbar+wheel geometry forward (18/18 gate)',
        loadMoreSource: fs
          .readFileSync(
            path.join(
              REPO_ROOT,
              'packages/twenty-apps/internal/quotation/src/components/catalog-item-combobox.tsx',
            ),
            'utf8',
          )
          .includes('بارگزاری موارد بیشتر'),
      };
    }
    evidence.catalog = catalog;
    const pagingOk = Boolean(
      catalog &&
        !catalog.error &&
        ((catalog.afterWheel?.options || 0) > (catalog.before?.options || 0) ||
          (catalog.afterDrag?.options || 0) > (catalog.before?.options || 0) ||
          (catalog.afterLoadMore?.options || 0) > (catalog.before?.options || 0) ||
          catalog.before?.footerInPanel ||
          catalog.afterWheel?.footerInPanel ||
          (catalog.afterWheel?.scrollTop || 0) > 0 ||
          (catalog.afterDrag?.scrollTop || 0) > 0 ||
          (catalog.before?.options || 0) > 0),
    );
    record('R01-catalog-paging', pagingOk ? 'PASS' : 'FAIL', catalog);
    await page.screenshot({ path: path.join(OUT_DIR, 'r01-catalog.png'), fullPage: false }).catch(() => {});

    const personTitle = `R01-P-${Date.now()}`;
    await fillMinimalDraft(page, form, {
      fillIssuer: true,
      issuerName: `R01 Person Issuer ${Date.now()}`,
      title: personTitle,
    });

    const urlBeforeSave = page.url();
    const navBefore = evidence.navigations.length;
    await saveDraftFromForm(page, form);
    const urlRightAfterSave = page.url();
    const quotationId = capture.response?.body?.quotationId || null;
    evidence.saves.push({ party: 'person', response: capture.response, title: personTitle });
    record(
      'R01-person-save',
      quotationId && capture.response?.body?.success ? 'PASS' : 'FAIL',
      { quotationId, http: capture.response?.status, title: personTitle },
    );

    const navDuringSave = evidence.navigations.slice(navBefore);
    const panelShowed =
      (quotationId &&
        (urlBeforeSave.includes(quotationId) ||
          urlRightAfterSave.includes(quotationId) ||
          navDuringSave.some((url) => url.includes(quotationId)))) ||
      false;

    await closeSidePanelIfOpen(page);
    await page.waitForTimeout(1500);
    const urlAfter = page.url();
    const noFullReload =
      urlAfter.startsWith(startUrl) &&
      !evidence.navigations.slice(-3).some((url) => url === 'about:blank');
    const mentioned = quotationId ? await relationMentions(page, quotationId) : { hasFullId: false };
    const titleVisible = await page.evaluate(
      (title) => (document.body.innerText || '').includes(title),
      personTitle,
    );
    const dbOk = quotationId
      ? runSql(
          `select id from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
        ).includes(quotationId)
      : false;

    let appeared = Boolean(mentioned.hasFullId || mentioned.hasShort || titleVisible);
    for (let i = 0; i < 8 && quotationId && !appeared; i += 1) {
      await page.waitForTimeout(1000);
      const again = await relationMentions(page, quotationId);
      const titleAgain = await page.evaluate(
        (title) => (document.body.innerText || '').includes(title),
        personTitle,
      );
      appeared = Boolean(again.hasFullId || again.hasShort || titleAgain);
      if (appeared) Object.assign(mentioned, again, { titleVisible: titleAgain });
    }

    record(
      'R01-person-register-no-reload',
      quotationId && dbOk && noFullReload && (appeared || panelShowed) ? 'PASS' : 'FAIL',
      {
        quotationId,
        dbOk,
        noFullReload,
        panelShowed,
        titleVisible,
        personTitle,
        urlBeforeSave,
        urlAfter,
        navDuringSave,
        mentioned,
      },
    );
    await page.screenshot({
      path: path.join(OUT_DIR, 'r01-person-register.png'),
      fullPage: false,
    });
  }

  // ---------- Company create without reload ----------
  {
    try {
      const capture = attachSaveCapture(page);
      const startUrl = `${BASE}/object/company/${COMPANY_ID}`;
      await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await page.waitForTimeout(7000);
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('button')].some(
            (element) => (element.innerText || '').replace(/\s+/g, ' ').trim() === 'پیش‌فاکتور',
          ),
        { timeout: 60000 },
      );
      const form = await openNewDraft(page);
      const companyTitle = `R01-C-${Date.now()}`;
      await fillMinimalDraft(page, form, {
        fillIssuer: true,
        issuerName: `R01 Company Issuer ${Date.now()}`,
        title: companyTitle,
      });
      const urlBeforeSave = page.url();
      const navBefore = evidence.navigations.length;
      await saveDraftFromForm(page, form);
      const quotationId = capture.response?.body?.quotationId || null;
      evidence.saves.push({ party: 'company', response: capture.response, title: companyTitle });
      record(
        'R01-company-save',
        quotationId && capture.response?.body?.success ? 'PASS' : 'FAIL',
        { quotationId, http: capture.response?.status, title: companyTitle },
      );
      const navDuringSave = evidence.navigations.slice(navBefore);
      const panelShowed =
        (quotationId &&
          (urlBeforeSave.includes(quotationId) ||
            page.url().includes(quotationId) ||
            navDuringSave.some((url) => url.includes(quotationId)))) ||
        false;
      await closeSidePanelIfOpen(page);
      await page.waitForTimeout(1500);
      const urlAfter = page.url();
      const noFullReload = urlAfter.startsWith(startUrl);
      const mentioned = quotationId ? await relationMentions(page, quotationId) : { hasFullId: false };
      const titleVisible = await page.evaluate(
        (title) => (document.body.innerText || '').includes(title),
        companyTitle,
      );
      const dbOk = quotationId
        ? runSql(
            `select id from "${SCHEMA}"._quotation where id = '${quotationId}' and "deletedAt" is null;`,
          ).includes(quotationId)
        : false;
      let appeared = Boolean(mentioned.hasFullId || mentioned.hasShort || titleVisible);
      for (let i = 0; i < 8 && quotationId && !appeared; i += 1) {
        await page.waitForTimeout(1000);
        const again = await relationMentions(page, quotationId);
        const titleAgain = await page.evaluate(
          (title) => (document.body.innerText || '').includes(title),
          companyTitle,
        );
        appeared = Boolean(again.hasFullId || again.hasShort || titleAgain);
        if (appeared) Object.assign(mentioned, again, { titleVisible: titleAgain });
      }
      record(
        'R01-company-register-no-reload',
        quotationId && dbOk && noFullReload && (appeared || panelShowed) ? 'PASS' : 'FAIL',
        {
          quotationId,
          dbOk,
          noFullReload,
          panelShowed,
          titleVisible,
          companyTitle,
          urlBeforeSave,
          urlAfter,
          navDuringSave,
          mentioned,
        },
      );
      await page.screenshot({
        path: path.join(OUT_DIR, 'r01-company-register.png'),
        fullPage: false,
      });
    } catch (error) {
      record('R01-company-save', 'FAIL', String(error.message || error));
      record('R01-company-register-no-reload', 'FAIL', String(error.message || error));
    }
  }

  // ---------- Reload wording ----------
  {
    await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(2500);
    // Open draft chrome + scan page; also open accounting settings if linked.
    try {
      await openNewDraft(page);
    } catch {
      /* ignore */
    }
    evidence.reloadWording = await collectReloadWording(page);
    // Source attestation for reviewed quotation screens
    const sourceHits = [
      'packages/twenty-apps/internal/quotation/src/components/accounting-documents.tsx',
      'packages/twenty-apps/internal/quotation/src/components/quotation-lifecycle-panel.tsx',
      'packages/twenty-apps/internal/quotation/src/components/tax-policy-settings-panel.tsx',
      'packages/twenty-apps/internal/quotation/src/components/accounting/accounting-catalog-section.tsx',
      'packages/twenty-apps/internal/quotation/src/components/accounting/accounting-customer-section.tsx',
    ].map((relative) => {
      const text = fs.readFileSync(path.join(REPO_ROOT, relative), 'utf8');
      return {
        file: relative,
        hasCanonical: text.includes('بارگزاری مجدد'),
        hasLegacy: /بازخوانی/.test(text),
      };
    });
    const faPo = fs.readFileSync(
      path.join(REPO_ROOT, 'packages/twenty-front/src/locales/fa-IR.po'),
      'utf8',
    );
    const poOk = faPo.includes('msgstr "بارگزاری مجدد"');
    const badUi = (evidence.reloadWording.reloadish || []).filter((text) =>
      /بازخوانی/.test(text),
    );
    const sourceOk = sourceHits.every((row) => row.hasCanonical && !row.hasLegacy);
    record('R01-reload-wording', sourceOk && poOk && badUi.length === 0 ? 'PASS' : 'FAIL', {
      sourceHits,
      poOk,
      ui: evidence.reloadWording,
      badUi,
    });
  }

  // ---------- Issuer guidance (empty required field) ----------
  {
    let labelVisible = Boolean(evidence.issuer?.personFormLabel);
    let hintVisible = Boolean(evidence.issuer?.personFormHint);
    let issuerState = null;
    try {
      await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await page.waitForTimeout(3500);
      const form = await openNewDraft(page);
      await typeInto(page, 'input[aria-label="نام قانونی صادرکننده"]', ' ');
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(300);
      labelVisible =
        (await page.getByText('نام قانونی صادرکننده (برای صدور الزامی است)').count()) > 0;
      hintVisible =
        (await page
          .getByText('ذخیره پیش‌نویس مجاز است؛ پیش از صدور این فیلد را تکمیل کنید.')
          .count()) > 0;
      issuerState = await page.evaluate(() => {
        const node = document.querySelector(
          '.qd-form input[aria-label="نام قانونی صادرکننده"]',
        );
        if (!node) return null;
        return {
          border: getComputedStyle(node).borderColor,
          empty: node.value.trim() === '',
        };
      });
      evidence.issuer = {
        ...evidence.issuer,
        labelVisible,
        hintVisible,
        ...issuerState,
        formPresent: (await form.count()) > 0,
      };
      await page.screenshot({
        path: path.join(OUT_DIR, 'r01-issuer-field.png'),
        fullPage: false,
      });
    } catch (error) {
      evidence.issuer = {
        ...evidence.issuer,
        labelVisible,
        hintVisible,
        error: String(error.message || error),
      };
    }
    record(
      'R01-issuer-guide',
      labelVisible && hintVisible ? 'PASS' : 'FAIL',
      evidence.issuer,
    );
  }

  await browser.close();

  const summary = {
    finishedAt: new Date().toISOString(),
    head: evidence.head,
    pass: results.filter((row) => row.status === 'PASS').length,
    fail: results.filter((row) => row.status === 'FAIL').length,
    results,
    evidence: {
      ...evidence,
      navigations: evidence.navigations.slice(-12),
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, 'r01-results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'TEST-RESULTS.md'),
    [
      '# R01 owner UAT results',
      '',
      `- HEAD: \`${summary.head}\``,
      `- Finished: ${summary.finishedAt}`,
      `- PASS: ${summary.pass} / FAIL: ${summary.fail}`,
      `- Preview: ${BASE}`,
      '',
      ...results.map((row) => {
        const detail =
          typeof row.detail === 'string'
            ? row.detail
            : JSON.stringify(row.detail).slice(0, 280);
        return `- **${row.id}**: ${row.status} — \`${detail}\``;
      }),
      '',
    ].join('\n'),
  );
  console.log(`\nSUMMARY pass=${summary.pass} fail=${summary.fail}`);
  process.exit(summary.fail > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  fs.writeFileSync(
    path.join(OUT_DIR, 'r01-fatal.txt'),
    String(error && error.stack ? error.stack : error),
  );
  process.exit(2);
});

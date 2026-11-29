// Focused probe: the units tab must not print the generated record code, and the
// selected tab must read as selected on first paint and after every switch.
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  const press = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 25000 });
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(200);
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  // One snapshot of the tab strip: which tab is selected and what each paints.
  const tabState = () =>
    page.evaluate(() => {
      const tabs = [...document.querySelectorAll('[role="tab"]')];
      return tabs.map((tab) => {
        const style = window.getComputedStyle(tab);
        const countStyle = window.getComputedStyle(
          tab.querySelector('span') ?? tab,
        );
        return {
          label: (tab.innerText || '').replace(/\s+/g, ' ').trim(),
          // The bridge serializes a boolean aria-selected as an empty attribute,
          // so the class is the reliable witness of the painted state.
          selected: tab.classList.contains('is-active'),
          ariaSelected: tab.getAttribute('aria-selected'),
          background: style.backgroundColor,
          color: style.color,
          countBackground: countStyle.backgroundColor,
        };
      });
    });

  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);

  // First paint, no interaction: the initial tab must already be filled.
  const initial = await tabState();
  const initialSelected = initial.filter((tab) => tab.selected);
  check('tabs.present', initial.length >= 4, `count=${initial.length}`);
  check(
    'tabs.active-on-entry',
    initialSelected.length === 1 && initialSelected[0].background !== 'rgba(0, 0, 0, 0)',
    `active=${initialSelected.map((tab) => `${tab.label} bg=${tab.background}`).join(' / ')}`,
  );
  check(
    'tabs.inactive-plain',
    initial.filter((tab) => !tab.selected).every((tab) => tab.background === 'rgba(0, 0, 0, 0)'),
    'inactive tabs have no fill',
  );

  // Units tab: no generated Unit_xx code anywhere in the ledger.
  await press(page.getByRole('tab', { name: /واحدهای اندازه/ }).first());
  await page.waitForTimeout(3000);
  const unitsText = await page.evaluate(() => document.body.innerText);
  check('units.no-internal-code', !/Unit_\d+/i.test(unitsText), `matches=${(unitsText.match(/Unit_\d+/gi) ?? []).join(',') || 'none'}`);
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('.ul-row')].map((row) => ({
      name: (row.querySelector('.ul-name')?.textContent ?? '').trim(),
      text: (row.innerText || '').replace(/\s+/g, ' ').trim(),
    })),
  );
  check('units.rows-present', rows.length > 0, `rows=${rows.length}`);
  check(
    'units.rows-show-name-and-accounting-only',
    rows.every((row) => !/Unit_\d+/i.test(row.text)),
    rows.slice(0, 3).map((row) => row.text).join(' || '),
  );

  const unitsTabs = await tabState();
  const unitsSelected = unitsTabs.filter((tab) => tab.selected);
  check(
    'tabs.units-selected-after-switch',
    unitsSelected.length === 1 && /واحدهای اندازه/.test(unitsSelected[0].label),
    `active=${unitsSelected.map((tab) => tab.label).join(' / ')}`,
  );
  check(
    'tabs.units-filled',
    unitsSelected[0]?.background !== 'rgba(0, 0, 0, 0)' &&
      unitsSelected[0]?.countBackground !== 'rgba(0, 0, 0, 0)',
    `bg=${unitsSelected[0]?.background} countBg=${unitsSelected[0]?.countBackground}`,
  );

  // Every other tab keeps exactly one filled selection.
  for (const label of ['مالیات و عوارض', 'ارزها', 'قواعد رُند']) {
    await press(page.getByRole('tab', { name: new RegExp(label) }).first());
    await page.waitForTimeout(1800);
    const tabs = await tabState();
    const selected = tabs.filter((tab) => tab.selected);
    check(
      `tabs.${label}-single-filled`,
      selected.length === 1 && selected[0].background !== 'rgba(0, 0, 0, 0)',
      `active=${selected.map((tab) => `${tab.label} bg=${tab.background} fg=${tab.color}`).join(' / ')}`,
    );
  }

  // Tax ledger: same rule as units, the generated policy code is plumbing.
  await press(page.getByRole('tab', { name: /مالیات و عوارض/ }).first());
  await page.waitForTimeout(2500);
  const taxText = await page.evaluate(() => document.body.innerText);
  const leakedCodes = taxText.match(/\b(?:UNIT_\d+|TAX_\d+|IR_[A-Z0-9_]+)\b/g) ?? [];
  check('ledgers.no-generated-code', leakedCodes.length === 0, `matches=${leakedCodes.join(',') || 'none'}`);
  check('ledgers.tax-rows-present', (await page.evaluate(() => document.querySelectorAll('.tl-row').length)) > 0, 'tax rows rendered');

  // A reload returns to the shell without any click: the active tab must still
  // be painted, which is what the owner asked for on entry.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(12000);
  const reloaded = await tabState();
  const reloadedSelected = reloaded.filter((tab) => tab.selected);
  check(
    'tabs.active-on-reentry',
    reloadedSelected.length === 1 && reloadedSelected[0].background !== 'rgba(0, 0, 0, 0)',
    `active=${reloadedSelected.map((tab) => `${tab.label} bg=${tab.background}`).join(' / ')}`,
  );

  const failed = results.filter((entry) => !entry.ok);
  console.log(
    `SUMMARY channel=${CHANNEL} pass=${results.length - failed.length} fail=${failed.length}`,
  );
  if (failed.length > 0) console.log('FAILED_IDS', failed.map((entry) => entry.id).join(','));
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

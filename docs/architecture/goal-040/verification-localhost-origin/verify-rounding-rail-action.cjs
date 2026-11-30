// Rounding tab must offer one create action, in the rail, above the reload button —
// the same structure the taxes and units tabs use.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/3eb639f7-d39c-4705-9685-c0330b1c7c0d';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);
const OUT = path.resolve('docs/architecture/goal-040/verification-localhost-origin/screenshots');

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${detail}`);
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: CHANNEL });
  const context = await browser.newContext({
    viewport: { width: 1660, height: 1000 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${PAGE}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(13000);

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

  await press(page.getByRole('tab', { name: /قواعد رُند/ }).first());
  await page.waitForTimeout(3500);

  const rail = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('.fs-rail-actions .fs-btn')];
    return buttons.map((node) => {
      const rect = node.getBoundingClientRect();
      return {
        text: (node.innerText || '').replace(/\s+/g, ' ').trim(),
        primary: node.classList.contains('fs-btn-primary'),
        y: Math.round(rect.y),
        x: Math.round(rect.x),
        w: Math.round(rect.width),
      };
    });
  });
  check('rail.has-two-actions', rail.length === 2, JSON.stringify(rail));
  check(
    'rail.create-above-reload',
    rail[0]?.text.includes('قاعده جدید') &&
      rail[1]?.text.includes('بارگزاری مجدد') &&
      rail[0].y < rail[1].y,
    JSON.stringify(rail),
  );
  check('rail.create-is-primary', rail[0]?.primary === true, JSON.stringify(rail[0]));
  check(
    'rail.create-not-in-body',
    await page.evaluate(() => {
      const body = document.querySelector('.fs-content');
      return !/قاعده جدید/.test(body.innerText || '');
    }),
    'the body no longer repeats the create button',
  );

  // Same geometry as the taxes tab: primary then reload, in the rail.
  await press(page.getByRole('tab', { name: /مالیات و عوارض/ }).first());
  await page.waitForTimeout(2500);
  const taxRail = await page.evaluate(() =>
    [...document.querySelectorAll('.fs-rail-actions .fs-btn')].map((node) => ({
      text: (node.innerText || '').replace(/\s+/g, ' ').trim(),
      primary: node.classList.contains('fs-btn-primary'),
      w: Math.round(node.getBoundingClientRect().width),
    })),
  );
  check(
    'rail.same-shape-as-tax',
    taxRail.length === 2 &&
      taxRail[0].primary &&
      rail[0].primary &&
      taxRail[0].w === rail[0].w,
    JSON.stringify({ tax: taxRail, rounding: rail }),
  );

  // Clicking the rail create opens the create dialog, and it dismisses with Escape.
  await press(page.getByRole('tab', { name: /قواعد رُند/ }).first());
  await page.waitForTimeout(2500);
  await press(page.locator('.fs-rail-actions .fs-btn-primary').first());
  await page.waitForTimeout(1800);
  const dialogText = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return dialog === null ? null : (dialog.innerText || '').slice(0, 200);
  });
  check('create.opens-dialog', dialogText !== null, String(dialogText).slice(0, 80));
  await page.screenshot({ path: path.join(OUT, 'rounding-rail-create.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  check(
    'create.escape-closes',
    await page.evaluate(() => document.querySelector('[role="dialog"]') === null),
    'dialog dismissed',
  );

  const failed = results.filter((entry) => !entry.ok);
  console.log(`SUMMARY channel=${CHANNEL} pass=${results.length - failed.length} fail=${failed.length}`);
  if (failed.length > 0) console.log('FAILED_IDS', failed.map((entry) => entry.id).join(','));
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

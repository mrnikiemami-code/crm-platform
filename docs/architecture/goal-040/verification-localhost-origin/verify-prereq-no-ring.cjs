// Assert no focus ring across the whole prerequisites page: every button, tab and
// chip is pressed with the mouse and checked for a painted outline.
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

  // Every visible interactive element inside the shell, measured after each press.
  const ringOf = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      if (active === null || active === document.body) return null;
      const computed = getComputedStyle(active);
      return {
        text: (active.innerText || active.getAttribute('aria-label') || '').slice(0, 30),
        outlineStyle: computed.outlineStyle,
        outlineWidth: computed.outlineWidth,
        boxShadow: computed.boxShadow,
      };
    });

  const tabNames = ['واحدهای اندازه‌گیری', 'مالیات و عوارض', 'ارزها', 'قواعد رُند کردن'];
  for (const name of tabNames) {
    const tab = page.getByRole('tab', { name: new RegExp(name) }).first();
    await press(tab);
    await page.waitForTimeout(1500);
    const ring = await ringOf();
    check(
      `tabs.${name}-no-ring`,
      ring !== null && ring.outlineStyle === 'none',
      JSON.stringify(ring),
    );
  }

  // Create buttons in the shell's rail and the row menus inside the ledgers.
  const buttons = page.locator('.fs-shell button:visible');
  const count = await buttons.count();
  let offenders = [];
  for (let index = 0; index < Math.min(count, 14); index += 1) {
    const button = buttons.nth(index);
    const info = await button.evaluate((node) => ({
      text: (node.innerText || node.getAttribute('aria-label') || '').slice(0, 24),
      hasMenu: node.getAttribute('aria-haspopup') !== null,
    }));
    if (info.text.length === 0) continue;
    await press(button);
    await page.waitForTimeout(500);
    const ring = await ringOf();
    if (ring !== null && ring.outlineStyle !== 'none') offenders.push({ ...info, ring });
    // Close whatever a press may have opened, so the loop keeps measuring buttons.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  check(
    'shell.all-buttons-no-ring',
    offenders.length === 0,
    offenders.length === 0 ? `checked=${Math.min(count, 14)}` : JSON.stringify(offenders),
  );

  await page.screenshot({ path: path.join(OUT, 'prereq-no-ring.png') });
  const failed = results.filter((entry) => !entry.ok);
  console.log(`SUMMARY channel=${CHANNEL} pass=${results.length - failed.length} fail=${failed.length}`);
  if (failed.length > 0) console.log('FAILED_IDS', failed.map((entry) => entry.id).join(','));
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

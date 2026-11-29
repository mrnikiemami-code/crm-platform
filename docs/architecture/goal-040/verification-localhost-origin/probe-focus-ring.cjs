// Click the row menu trigger the way a person does and report the computed
// outline, plus whether the browser considers it focus-visible.
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const BASE = process.env.CRM_BASE ?? 'http://localhost:3002';
const CHANNEL = process.env.CRM_CHANNEL ?? 'msedge';
const PAGE = '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const STATE =
  process.env.CRM_STATE ?? path.join(os.tmpdir(), `crm129-origin-admin-${CHANNEL}.json`);
const OUT = path.resolve('docs/architecture/goal-040/verification-localhost-origin/screenshots');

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
    const box = await locator.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
  };
  await press(page.getByRole('button', { name: /^اتصال‌ها/ }).first());
  await page.waitForTimeout(3500);

  const trigger = page.locator('[data-connection-id] button').last();
  await press(trigger);
  await page.waitForTimeout(900);

  const style = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('[data-connection-id] button')];
    const open = buttons.find((node) => node.getAttribute('aria-expanded') === 'true');
    const target = open ?? document.activeElement;
    if (!target) return null;
    const computed = getComputedStyle(target);
    return {
      tag: target.tagName,
      cls: target.className,
      isActive: document.activeElement === target,
      matchesFocus: target.matches(':focus'),
      matchesFocusVisible: target.matches(':focus-visible'),
      outlineWidth: computed.outlineWidth,
      outlineStyle: computed.outlineStyle,
      outlineColor: computed.outlineColor,
      outlineOffset: computed.outlineOffset,
      boxShadow: computed.boxShadow,
      role: target.getAttribute('role'),
      expanded: target.getAttribute('aria-expanded'),
    };
  });
  console.log('TRIGGER', JSON.stringify(style, null, 2));
  await page.screenshot({ path: path.join(OUT, 'row-menu-ring.png') });

  // Every focusable button on the page, for the "all buttons" scope.
  const all = await page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter((node) => node.offsetParent !== null)
      .slice(0, 40)
      .map((node) => {
        const computed = getComputedStyle(node);
        return {
          text: (node.innerText || node.getAttribute('aria-label') || '').slice(0, 24),
          cls: node.className,
          outlineWhenFocused: computed.outlineWidth,
        };
      }),
  );
  console.log('BUTTONS', JSON.stringify(all));
  await browser.close();
})().catch((error) => {
  console.error('FATAL', String(error).split('\n')[0]);
  process.exit(2);
});

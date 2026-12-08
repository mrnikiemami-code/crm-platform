const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const OUT = __dirname;
const BASE = 'http://glorious-aqua-whale.localhost:3001';
const LABEL = process.argv[2] || 'CRM129-USD-DISPLAY-LIST';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-pilot-a-auth.json'),
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/objects/priceLists`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    (label) => (document.body?.innerText || '').includes(label),
    LABEL,
    { timeout: 90000 },
  );
  await page.getByText(LABEL).first().click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'probe-after-select.png'), fullPage: true });

  const inventory = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('button, [role="button"], [role="menuitem"], a, span, div')];
    const hits = nodes
      .filter((node) => /مدیریت قیمت|قیمت‌ها/.test(node.textContent || ''))
      .slice(0, 30)
      .map((node) => {
        const style = window.getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return {
          tag: node.tagName,
          role: node.getAttribute('role'),
          testid: node.getAttribute('data-testid'),
          text: (node.textContent || '').trim().slice(0, 80),
          visible: style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0,
          w: Math.round(rect.width),
          h: Math.round(rect.height),
          x: Math.round(rect.x),
          y: Math.round(rect.y),
        };
      });
    return {
      hits,
      hasPanel: Boolean(document.querySelector('[data-testid="price-list-members-panel"]')),
      bodyHasManage: (document.body.innerText || '').includes('مدیریت'),
    };
  });
  console.log(JSON.stringify(inventory, null, 2));

  // Try clicking each visible short label
  for (const [index, hit] of inventory.hits.entries()) {
    if (!hit.visible || hit.text.trim() !== 'مدیریت قیمت‌ها') continue;
    console.log('clicking', index, hit);
    await page.evaluate((idx) => {
      const nodes = [...document.querySelectorAll('button, [role="button"], [role="menuitem"], a, span, div')];
      const matches = nodes.filter((node) => (node.textContent || '').trim() === 'مدیریت قیمت‌ها');
      const node = matches[idx];
      if (!node) return;
      const clickable = node.closest('button') || node.closest('[role="button"]') || node;
      clickable.click();
    }, index);
    await page.waitForTimeout(3500);
    const state = await page.evaluate(() => ({
      panel: Boolean(document.querySelector('[data-testid="price-list-members-panel"]')),
      picker: Boolean(document.querySelector('[data-testid="price-list-candidate-picker"]')),
      rows: Boolean(document.querySelector('[data-testid="price-list-member-rows"]')),
      snippet: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
    }));
    console.log('after click', index, state);
    await page.screenshot({
      path: path.join(OUT, `probe-after-click-${index}.png`),
      fullPage: true,
    });
    if (state.panel) break;
  }

  fs.writeFileSync(path.join(OUT, 'probe-panel-open.json'), JSON.stringify(inventory, null, 2));
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

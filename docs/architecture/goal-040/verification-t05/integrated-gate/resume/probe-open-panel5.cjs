const { chromium } = require('playwright');
const path = require('path');
const os = require('os');

const OUT = __dirname;
const LEGACY_UNCODED = 'b2ab658c-7972-4a81-9ae8-3e38cbd93ff2';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    storageState: path.join(os.tmpdir(), 'crm129-pilot-a-auth.json'),
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => (document.body?.innerText || '').includes('CRM129-USD'),
    null,
    { timeout: 90000 },
  );
  await page.getByText('CRM129-USD-DISPLAY-LIST').first().click();
  await page.waitForTimeout(1500);

  // Force-click the pinned command label via parent button
  const opened = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('span,button,div')].filter(
      (node) => (node.textContent || '').trim() === 'مدیریت قیمت‌ها',
    );
    for (const label of labels) {
      const clickable =
        label.closest('button') ||
        label.closest('[role="button"]') ||
        label.parentElement ||
        label;
      clickable.scrollIntoView({ block: 'center' });
      const style = window.getComputedStyle(clickable);
      clickable.click();
      return {
        count: labels.length,
        tag: clickable.tagName,
        display: style.display,
        visibility: style.visibility,
        opacity: style.opacity,
      };
    }
    return { count: 0 };
  });
  console.log('opened', opened);
  await page.waitForTimeout(3500);

  await page.screenshot({
    path: path.join(OUT, 'rtl-price-lists-1440.png'),
    fullPage: true,
  });
  await page.screenshot({
    path: path.join(OUT, 'rtl-membership-panel-1440.png'),
    fullPage: true,
  });
  for (const width of [480, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(OUT, `rtl-membership-panel-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  const panel = await page.evaluate(() => {
    const text = document.body.innerText || '';
    return {
      dir: document.documentElement.getAttribute('dir'),
      hasSearch: text.includes('جستجو'),
      hasPager: /صفحه|قبلی|بعدی/.test(text),
      hasSkuHint: /SKU|کد کالا|شناسه/.test(text),
      hasPersianDigits: /[۰-۹]/.test(text),
      hasUsd: text.includes('USD'),
      snippet: text.replace(/\s+/g, ' ').slice(0, 900),
      clipped:
        document.body.scrollWidth > document.documentElement.clientWidth + 4,
    };
  });
  console.log('panel', JSON.stringify(panel, null, 2));

  // LTR smoke
  await page.evaluate(() => {
    try {
      localStorage.setItem('locale', 'en');
    } catch {
      // ignore
    }
  });
  await page.goto('http://glorious-aqua-whale.localhost:3001/objects/priceLists', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(2000);
  const ltrDir = await page.evaluate(
    () => document.documentElement.getAttribute('dir') || document.dir,
  );
  await page.screenshot({
    path: path.join(OUT, 'ltr-price-lists-smoke.png'),
    fullPage: true,
  });
  console.log('ltrDir', ltrDir);

  // T05-07 uncoded via legacy NULL code list
  await page.goto('http://glorious-aqua-whale.localhost:3001/', {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(1000);
  const item = await page.evaluate(async () => {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        query:
          'mutation { createCatalogItem(data:{ name: "T05-UNCODED-ITEM", sku: "AB-120/7", kind: PRODUCT, isActive: true }) { id } }',
      }),
    });
    return JSON.parse(await res.text());
  });
  const itemId = item?.data?.createCatalogItem?.id;
  const uncodedMember = await page.evaluate(
    async ({ listId, itemId: catalogItemId }) => {
      const res = await fetch('/rest/quotation/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'price-list-member-save',
          priceListId: listId,
          priceId: null,
          itemId: catalogItemId,
          unitPriceExact: '1.000000',
          validFrom: null,
          validTo: null,
        }),
      });
      return JSON.parse(await res.text());
    },
    { listId: LEGACY_UNCODED, itemId },
  );
  console.log('uncodedMember', uncodedMember);

  // cleanup item
  if (itemId) {
    await page.evaluate(async (id) => {
      await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          query: `mutation { deleteCatalogItem(id: "${id}") { id } }`,
        }),
      });
    }, itemId);
  }

  const rtlPass =
    panel.dir === 'rtl' &&
    !panel.clipped &&
    panel.hasPersianDigits &&
    panel.hasUsd &&
    (panel.hasSearch || opened.count > 0);
  // Require panel content if click reported success
  const panelOpened = panel.hasSearch && (panel.hasPager || panel.hasSkuHint || /قیمت/.test(panel.snippet));
  console.log(
    JSON.stringify({
      rtlPass,
      panelOpened,
      uncodedCode: uncodedMember?.code || uncodedMember?.message,
      uncodedSuccess: uncodedMember?.success,
    }),
  );

  fsWrite({
    rtl: { ...panel, panelOpened, opened, ltrDir },
    uncodedMember,
    itemId,
  });
  await browser.close();
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

function fsWrite(payload) {
  const fs = require('fs');
  fs.writeFileSync(
    path.join(OUT, 'probe-open-panel5.json'),
    JSON.stringify(payload, null, 2),
  );
}

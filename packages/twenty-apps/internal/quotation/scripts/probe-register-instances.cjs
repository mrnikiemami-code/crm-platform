// Counts the register instances inside the front-component frame and reports
// which one holds focus, so pointer-modality writes are attributed to the right
// root instead of the first element in document order.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const STATE = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const TAB_LABEL = 'اسناد حسابداری';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE,
  });
  const page = await context.newPage();
  await page.goto('http://glorious-aqua-whale.localhost:3002/welcome', {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(4000);

  const personId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 1) { edges { node { id } } } }' }),
    });
    return (await response.json()).data.people.edges[0].node.id;
  });

  await page.goto(`http://glorious-aqua-whale.localhost:3002/object/person/${personId}`, {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(6000);

  const point = await page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.top < 0 || rect.top > 400) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);

  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(7000);

  const report = [];
  for (const frame of page.frames()) {
    let info = null;
    try {
      info = await frame.evaluate(() => {
        const roots = [...document.querySelectorAll('.ad-root')];
        if (roots.length === 0) return null;
        return roots.map((root) => {
          const modal = root.closest('.ad-modal');
          const rect = root.getBoundingClientRect();
          return {
            modality: modal?.getAttribute('data-modality') ?? null,
            rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
            searchBox: (() => {
              const node = root.querySelector('.ad-search');
              if (node === null) return null;
              const box = node.getBoundingClientRect();
              return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) };
            })(),
            hasFocus: root.contains(document.activeElement),
          };
        });
      });
    } catch {
      info = null;
    }
    if (info !== null) report.push(info);
  }

  console.log(JSON.stringify({ frameUrl: page.url(), report }, null, 1).slice(0, 2200));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

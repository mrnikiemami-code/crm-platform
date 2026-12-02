// Measures the row action column: where the action cell sits, where its menu
// trigger sits, and whether a real user could hit it inside the viewport.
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

  const tabPoint = await page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.top < 0 || rect.top > 400) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);
  await page.mouse.click(tabPoint.x, tabPoint.y);
  await page.waitForTimeout(7000);

  const geometry = await page.evaluate(() => {
    const round = (value) => Math.round(value);
    const describe = (node) => {
      if (node === null) return null;
      const rect = node.getBoundingClientRect();
      return {
        tag: node.tagName,
        className: (node.className || '').toString().slice(0, 40),
        x: round(rect.x),
        y: round(rect.y),
        w: round(rect.width),
        h: round(rect.height),
        visible: rect.width > 0 && rect.height > 0,
        insideViewport: rect.x >= 0 && rect.x + rect.width <= window.innerWidth + 1,
      };
    };
    const row = document.querySelector('.ad-root .ad-row');
    const head = document.querySelector('.ad-root .ad-head');
    return {
      row: describe(row),
      head: describe(head),
      rowCells: [...row.children].map(describe),
      headCells: [...head.children].map(describe),
      trigger: describe(row.querySelector('.fs-menu-trigger')),
      triggerOffsetParent: row.querySelector('.fs-menu-trigger')?.offsetParent?.className ?? null,
      rowScrollLeft: row.scrollLeft,
      rowOverflowX: getComputedStyle(row).overflowX,
    };
  });

  console.log(JSON.stringify(geometry, null, 1).slice(0, 6000));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

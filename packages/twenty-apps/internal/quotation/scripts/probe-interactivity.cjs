// Interactivity probe: real typing into the search box and a real mouse click on
// the row menu, reported separately, so "no events reach the component" is told
// apart from "this one handler never ran".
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

  const baseline = await page.evaluate(() => {
    const root = document.querySelector('.ad-root');
    const search = root.querySelector('.ad-search');
    const box = search.getBoundingClientRect();
    const trigger = root.querySelector('.ad-row .fs-menu-trigger');
    const triggerBox = trigger === null ? null : trigger.getBoundingClientRect();
    return {
      rows: root.querySelectorAll('.ad-row').length,
      count: (root.querySelector('.ad-count')?.innerText || '').trim(),
      menuAlreadyInDom: root.querySelector('.fs-menu') !== null,
      searchPoint: { x: box.x + 40, y: box.y + box.height / 2 },
      triggerPoint:
        triggerBox === null
          ? null
          : { x: triggerBox.x + triggerBox.width / 2, y: triggerBox.y + triggerBox.height / 2 },
    };
  });

  await page.mouse.click(baseline.searchPoint.x, baseline.searchPoint.y);
  await page.keyboard.type('QT', { delay: 80 });
  await page.waitForTimeout(2500);
  const afterTyping = await page.evaluate(() => {
    const root = document.querySelector('.ad-root');
    return {
      searchValue: root.querySelector('.ad-search').value,
      rows: root.querySelectorAll('.ad-row').length,
      numbers: [...root.querySelectorAll('.ad-row')].map((row) =>
        (row.children[0]?.innerText || '').trim(),
      ),
      modality: document.querySelector('.ad-modal')?.getAttribute('data-modality') ?? null,
    };
  });

  let afterMenu = null;
  if (baseline.triggerPoint !== null) {
    await page.mouse.click(baseline.triggerPoint.x, baseline.triggerPoint.y);
    await page.waitForTimeout(1200);
    afterMenu = await page.evaluate(() => {
      const root = document.querySelector('.ad-root');
      const menu = root.querySelector('.fs-menu');
      const rect = menu === null ? null : menu.getBoundingClientRect();
      return {
        menuPresent: menu !== null,
        menuBox: rect === null ? null : { w: Math.round(rect.width), h: Math.round(rect.height) },
        dismissPresent: root.querySelector('[data-ledger-menu-dismiss]') !== null,
      };
    });
  }

  console.log(JSON.stringify({ baseline, afterTyping, afterMenu }, null, 1).slice(0, 1800));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

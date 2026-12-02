// Watches the modal for attribute changes while a real mouse press lands on the
// search box, so a write that is set and then undone is told apart from no write.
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

  const setup = await page.evaluate(() => {
    window.__changes = [];
    const modal = document.querySelector('.ad-modal');
    new MutationObserver((records) => {
      for (const record of records) {
        window.__changes.push({ attr: record.attributeName, value: modal.getAttribute('data-modality') });
      }
    }).observe(modal, { attributes: true, attributeFilter: ['data-modality'] });
    const search = document.querySelector('.ad-root .ad-search');
    const rect = search.getBoundingClientRect();
    return {
      modalCount: document.querySelectorAll('.ad-modal').length,
      modalHasRoot: modal.contains(document.querySelector('.ad-root')),
      modalContainsSearch: modal.contains(search),
      searchPoint: { x: rect.x + 20, y: rect.y + rect.height / 2 },
    };
  });

  await page.mouse.click(setup.searchPoint.x, setup.searchPoint.y);
  await page.waitForTimeout(600);

  const result = await page.evaluate(() => ({
    changes: window.__changes,
    finalModality: document.querySelector('.ad-modal')?.getAttribute('data-modality') ?? null,
    activeClass: document.activeElement?.className ?? null,
  }));

  console.log(JSON.stringify({ setup, result }, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

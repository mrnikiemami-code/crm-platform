// Tells a missing listener apart from a missing event: installs a probe
// pointerdown listener on the same element and reports both.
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

  const installed = await page.evaluate(() => {
    window.__probeHits = [];
    const modal = document.querySelector('.ad-modal');
    modal.addEventListener('pointerdown', () => window.__probeHits.push('modal'), true);
    document.addEventListener('pointerdown', () => window.__probeHits.push('doc'), true);
    return {
      modals: document.querySelectorAll('.ad-modal').length,
      roots: document.querySelectorAll('.ad-root').length,
      autofocused: document.activeElement?.className ?? null,
    };
  });

  const searchPoint = await page.evaluate(() => {
    const node = document.querySelector('.ad-root .ad-search');
    const rect = node.getBoundingClientRect();
    return { x: rect.x + 20, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(searchPoint.x, searchPoint.y);
  await page.waitForTimeout(300);

  const result = await page.evaluate(() => ({
    hits: window.__probeHits,
    modality: document.querySelector('.ad-modal')?.getAttribute('data-modality') ?? null,
    active: document.activeElement?.className ?? null,
  }));

  console.log(JSON.stringify({ installed, searchPoint, result }, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

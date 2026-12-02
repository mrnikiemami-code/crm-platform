// Attributes the pointer-modality write: reports what actually received the
// click, then dispatches a synthetic pointerdown on the register root to tell a
// missing listener apart from a misplaced click.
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

  const searchPoint = await page.evaluate(() => {
    const node = document.querySelector('.ad-root .ad-search');
    const rect = node.getBoundingClientRect();
    return { x: rect.x + 20, y: rect.y + rect.height / 2 };
  });

  await page.mouse.click(searchPoint.x, searchPoint.y);
  await page.waitForTimeout(400);

  const afterClick = await page.evaluate(() => {
    const modal = document.querySelector('.ad-modal');
    const active = document.activeElement;
    return {
      modality: modal?.getAttribute('data-modality') ?? null,
      activeTag: active?.tagName ?? null,
      activeClass: active?.className ?? null,
      hasOwnPropertyAttribute: modal?.hasAttribute('data-modality') ?? null,
      outline: getComputedStyle(document.querySelector('.ad-root .ad-search')).outline,
    };
  });

  const afterSynthetic = await page.evaluate(() => {
    const modal = document.querySelector('.ad-modal');
    modal.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    return modal.getAttribute('data-modality');
  });

  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);
  const afterTab = await page.evaluate(
    () => document.querySelector('.ad-modal')?.getAttribute('data-modality') ?? null,
  );

  console.log(JSON.stringify({ searchPoint, afterClick, afterSynthetic, afterTab }, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

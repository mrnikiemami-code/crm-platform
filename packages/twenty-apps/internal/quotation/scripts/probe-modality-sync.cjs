// Synchronous attribution: dispatch a pointerdown on the modal and read the
// attribute in the same evaluate, so a listener that runs is told apart from one
// that never ran.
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

  const report = await page.evaluate(() => {
    const modal = document.querySelector('.ad-modal');
    const before = modal.getAttribute('data-modality');
    modal.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    const after = modal.getAttribute('data-modality');
    // Count listeners indirectly: a capture listener on this node would have run.
    const cloned = modal.cloneNode(false);
    cloned.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return {
      before,
      after,
      isolatedAfter: cloned.getAttribute('data-modality'),
      tag: modal.tagName,
      className: modal.className,
      parentClass: modal.parentElement?.className ?? null,
    };
  });

  console.log(JSON.stringify(report, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

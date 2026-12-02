// Records every pointerdown listener registration the front component makes, so
// the element that actually received the listener is known instead of assumed.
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
  await context.addInitScript(() => {
    const original = EventTarget.prototype.addEventListener;
    window.__listenerLog = [];
    EventTarget.prototype.addEventListener = function patched(type, handler, options) {
      if (type === 'pointerdown') {
        const describe = (node) =>
          node === window
            ? 'window'
            : node === document
              ? 'document'
              : `${node.tagName ?? '?'}.${node.className ?? ''}`.slice(0, 60);
        window.__listenerLog.push({ at: describe(this), capture: options === true || options?.capture === true, src: String(handler).replace(/\s+/g, " ").slice(0, 200) });
      }
      return original.call(this, type, handler, options);
    };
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
  await page.waitForTimeout(8000);

  const report = await page.evaluate(() => ({
    log: window.__listenerLog,
    modalCount: document.querySelectorAll('.ad-modal').length,
    frames: window.frames.length,
  }));

  console.log(JSON.stringify(report, null, 1).slice(0, 1800));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

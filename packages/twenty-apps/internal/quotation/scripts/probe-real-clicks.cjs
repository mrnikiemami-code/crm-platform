// Clicks real DOM targets with the mouse and reports the component's own probe
// marks, so "events reach the component" is proven by the component, not by a
// synthetic dispatch.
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

  const targets = await page.evaluate(() => {
    const centre = (node) => {
      if (node === null) return null;
      const rect = node.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: Math.round(rect.width) };
    };
    const root = document.querySelector('.ad-root');
    return {
      number: centre(root.querySelector('.ad-row .ad-number-btn')),
      menuTrigger: centre(root.querySelector('.ad-row .fs-menu-trigger')),
      refresh: centre(document.querySelector('.ad-header .ad-btn')),
      search: centre(root.querySelector('.ad-search')),
      pageSize: centre(root.querySelector('.ad-page-size select')),
      rowRect: (() => {
        const row = root.querySelector('.ad-row');
        const rect = row.getBoundingClientRect();
        return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width) };
      })(),
    };
  });

  const marks = async () =>
    page.evaluate(() => {
      const modal = document.querySelector('.ad-modal');
      return {
        pd: modal.getAttribute('data-probe-pd'),
        md: modal.getAttribute('data-probe-md'),
        cl: modal.getAttribute('data-probe-cl'),
        kd: modal.getAttribute('data-probe-kd'),
        modality: modal.getAttribute('data-modality'),
      };
    });

  const out = { targets, steps: {} };

  if (targets.refresh !== null) {
    await page.mouse.click(targets.refresh.x, targets.refresh.y);
    await page.waitForTimeout(1500);
    out.steps.afterRefresh = await marks();
  }

  if (targets.number !== null) {
    await page.mouse.click(targets.number.x, targets.number.y);
    await page.waitForTimeout(1500);
    out.steps.afterNumber = await marks();
    out.steps.panelOpened = await page.evaluate(
      () => document.body.innerText.includes('شماره سند') || document.querySelectorAll('.side-panel, [data-side-panel]').length > 0,
    );
  }

  out.steps.afterSearch = await (async () => {
    if (targets.search === null) return null;
    await page.mouse.click(targets.search.x, targets.search.y);
    await page.waitForTimeout(600);
    return marks();
  })();

  console.log(JSON.stringify(out, null, 1).slice(0, 2000));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

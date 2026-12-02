// Captures the render context the host hands the front-component worker, which is
// where the application access token for the draft-save route comes from.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const TAB_LABEL = 'اسناد حسابداری';

const findTabPoint = async (page) =>
  page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.top < 0 || rect.top > 400) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();

  const seen = [];
  page.on('response', async (response) => {
    const url = response.url();
    if (!/front-component|render/i.test(url)) return;
    try {
      const body = await response.text();
      if (/accessToken|applicationAccessToken/i.test(body)) {
        seen.push({ url: url.replace(BASE, ''), snippet: body.slice(0, 700) });
      }
    } catch {
      // body already consumed
    }
  });

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);
  const personId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 1) { edges { node { id } } } }' }),
    });
    const payload = await response.json();
    return payload?.data?.people?.edges?.[0]?.node?.id ?? null;
  });

  await page.goto(`${BASE}/object/person/${personId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(7000);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const point = await findTabPoint(page);
    if (point !== null) await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(2500);
  }

  console.log(JSON.stringify(seen.slice(0, 3), null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Reads the application access token the front-component worker is given, so the
// draft-save proof can authenticate exactly as the draft form does.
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

const registerFrame = async (page) => {
  for (const frame of page.frames()) {
    try {
      if (await frame.evaluate(() => document.querySelector('.ad-root') !== null)) return frame;
    } catch {
      // detached
    }
  }
  return null;
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();

  const personId = await page.evaluate(async () => {
    const response = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 1) { edges { node { id } } } }' }),
    });
    const payload = await response.json();
    return payload?.data?.people?.edges?.[0]?.node?.id ?? null;
  }).catch(() => null);

  await page.goto(`${BASE}/object/person/${personId}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(7000);

  for (let attempt = 0; attempt < 12 && (await registerFrame(page)) === null; attempt += 1) {
    const point = await findTabPoint(page);
    if (point !== null) await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(3000);
  }

  const frame = await registerFrame(page);
  if (frame === null) {
    console.log('NO_FRAME');
    await browser.close();
    return;
  }

  const answer = await frame.evaluate(() => {
    const hostApi = globalThis.frontComponentHostCommunicationApi;
    return {
      hasProcess: typeof globalThis.process !== 'undefined',
      tokenKeys: typeof globalThis.process?.env === 'object'
        ? Object.keys(globalThis.process.env).filter((key) => /TOKEN|KEY|APP/i.test(key))
        : [],
      tokenPrefix: (globalThis.process?.env?.TWENTY_APP_ACCESS_TOKEN ?? '').slice(0, 12),
      hasHostApi: typeof hostApi === 'object' && hostApi !== null,
      hostKeys: typeof hostApi === 'object' && hostApi !== null ? Object.keys(hostApi) : [],
    };
  });

  console.log(JSON.stringify(answer, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Reads the input-modality state the register keeps, so a mouse focus ring is
// diagnosed from the rendered attribute instead of guessed from the stylesheet.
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

  const ids = await page.evaluate(async () => {
    const r = await fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ query: 'query { people(first: 1) { edges { node { id } } } }' }),
    });
    const json = JSON.parse(await r.text());
    return json.data.people.edges[0].node.id;
  });

  await page.goto(`http://glorious-aqua-whale.localhost:3002/object/person/${ids}`, {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(6000);

  const point = await page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.top < 0 || rect.top > 400) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);

  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(7000);

  const frame = page.frames().find(async () => true);
  let surface = null;
  for (const candidate of page.frames()) {
    try {
      const found = await candidate.evaluate(() => document.querySelector('.ad-root') !== null);
      if (found) {
        surface = candidate;
        break;
      }
    } catch { /* detached */ }
  }
  if (surface === null) {
    console.log('NO_REGISTER');
    await browser.close();
    return;
  }

  const box = await surface.evaluate(() => {
    const node = document.querySelector('.ad-root .ad-search');
    const rect = node.getBoundingClientRect();
    return { x: rect.x + 10, y: rect.y + rect.height / 2 };
  });

  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(500);

  const afterMouse = await surface.evaluate(() => {
    const wrapper = document.querySelector('.ad-modal');
    const node = document.querySelector('.ad-root .ad-search');
    return {
      modality: wrapper?.getAttribute('data-modality') ?? null,
      outline: node === null ? null : getComputedStyle(node).outline,
      focusVisible: node === null ? null : node.matches(':focus-visible'),
      rules: [...document.styleSheets].flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      }).filter((text) => text.includes('data-modality')).slice(0, 4),
    };
  });

  await page.keyboard.press('Tab');
  await page.waitForTimeout(400);
  const afterTab = await surface.evaluate(() => {
    const wrapper = document.querySelector('.ad-modal');
    const node = document.querySelector('.ad-root .ad-search');
    return {
      modality: wrapper?.getAttribute('data-modality') ?? null,
      outline: node === null ? null : getComputedStyle(node).outline,
      focusVisible: node === null ? null : node.matches(':focus-visible'),
    };
  });

  console.log(JSON.stringify({ afterMouse, afterTab }, null, 1));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

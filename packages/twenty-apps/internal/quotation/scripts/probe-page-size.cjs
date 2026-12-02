// Changes the rows-per-page control the way a user does (focus it, press the
// keyboard) and reports whether the page size and the row count actually change.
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

  const read = () =>
    page.evaluate(() => {
      const root = document.querySelector('.ad-root');
      const select = root.querySelector('.ad-page-size select');
      return {
        value: select.value,
        options: [...select.options].map((option) => option.value),
        selectedIndex: select.selectedIndex,
        rows: root.querySelectorAll('.ad-row').length,
        count: (root.querySelector('.ad-count')?.innerText || '').trim(),
      };
    });

  const before = await read();

  const box = await page.evaluate(() => {
    const select = document.querySelector('.ad-root .ad-page-size select');
    const rect = select.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height };
  });

  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  const afterKeyboard = await read();

  // Fallback path a keyboard-only user has: focus and press the arrow down key.
  let afterSecond = null;
  if (afterKeyboard.value === before.value) {
    await page.evaluate(() => document.querySelector('.ad-root .ad-page-size select').focus());
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(3000);
    afterSecond = await read();
  }

  // Native option selection, reported separately so a keyboard quirk is not
  // mistaken for an unbound control.
  let afterSelectOption = null;
  try {
    await page.selectOption('.ad-root .ad-page-size select', '50');
    await page.waitForTimeout(3000);
    afterSelectOption = await read();
  } catch (error) {
    afterSelectOption = { error: String(error).split('\n')[0].slice(0, 120) };
  }

  console.log(JSON.stringify({ box, before, afterKeyboard, afterSecond, afterSelectOption }, null, 1).slice(0, 1800));
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

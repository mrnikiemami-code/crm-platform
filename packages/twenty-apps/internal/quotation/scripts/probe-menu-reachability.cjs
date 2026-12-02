// Reads what actually occupies the centre of each open menu item, and which
// ancestor clips it. A trigger whose press works while its items do not means the
// items are painted somewhere a press cannot land.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const log = (...parts) => console.log(...parts);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);
  const tab = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  if (tab) await page.mouse.click(tab.x, tab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }

  const trigger = await page.evaluate(() => {
    const button = document.querySelector('.ad-row .fs-menu-trigger');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(trigger.x, trigger.y);
  await page.waitForTimeout(1200);

  log('GEOMETRY', JSON.stringify(await page.evaluate(() => {
    const menu = document.querySelector('.fs-menu');
    if (!menu) return { menu: null };
    const rect = menu.getBoundingClientRect();
    return {
      menu: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      viewport: { w: innerWidth, h: innerHeight },
      itemCount: menu.querySelectorAll('[role="menuitem"]').length,
    };
  })));

  log('ITEMS', JSON.stringify(await page.evaluate(() => {
    return [...document.querySelectorAll('.fs-menu [role="menuitem"]')].map((item) => {
      const rect = item.getBoundingClientRect();
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      return {
        label: (item.innerText || '').trim().slice(0, 16),
        disabled: item.disabled,
        rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        reachable: hit === item || item.contains(hit),
        hitTag: hit?.tagName ?? null,
        hitCls: String(hit?.className ?? '').slice(0, 40),
      };
    });
  })));

  log('CLIPPING', JSON.stringify(await page.evaluate(() => {
    const menu = document.querySelector('.fs-menu');
    if (!menu) return [];
    const offenders = [];
    let node = menu.parentElement;
    while (node !== null && node !== document.documentElement) {
      const style = getComputedStyle(node);
      if (style.overflow !== 'visible' || style.overflowY !== 'visible' || style.contain !== 'none') {
        const rect = node.getBoundingClientRect();
        offenders.push({
          cls: String(node.className).slice(0, 40),
          overflow: `${style.overflow}/${style.overflowY}`,
          contain: style.contain,
          zIndex: style.zIndex,
          transform: style.transform === 'none' ? null : style.transform.slice(0, 24),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        });
      }
      node = node.parentElement;
    }
    return offenders;
  })));

  log('TALLEST_AT_ITEM', JSON.stringify(await page.evaluate(() => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')].at(-1);
    if (!item) return null;
    const rect = item.getBoundingClientRect();
    const stack = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return stack.slice(0, 7).map((element) => ({
      tag: element.tagName,
      cls: String(element.className).slice(0, 44),
      z: getComputedStyle(element).zIndex,
    }));
  })));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-menu-clip.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

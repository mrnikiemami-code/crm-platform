// Measures the whole register surface for press reachability, so the answer about
// what a user can operate today covers the toolbar as well as the rows.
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

  log('SURFACE', JSON.stringify(await page.evaluate(() => {
    const targets = [
      ['search', '.ad-root .ad-search'],
      ['statusSelect', '.ad-root .ad-toolbar .ad-select'],
      ['refresh', '.ad-root .ad-actions .ad-btn-ghost'],
      ['newButton', '.ad-root .ad-actions .ad-btn-primary'],
      ['sortAmount', '.ad-root .ad-sort'],
      ['pageSize', '.ad-root .ad-page-size .ad-select'],
      ['rowNumber', '.ad-row .ad-number-btn'],
      ['rowMenu', '.ad-row .fs-menu-trigger'],
    ];
    return targets.map(([name, selector]) => {
      const element = document.querySelector(selector);
      if (!element) return { name, missing: true };
      const rect = element.getBoundingClientRect();
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const stack = document.elementsFromPoint(cx, cy).slice(0, 4);
      return {
        name,
        rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        reachable: stack[0] === element || element.contains(stack[0]),
        top: stack.map((entry) => `${entry.tagName}.${String(entry.className).slice(0, 26)}`),
      };
    });
  })));

  log('SCRIMS', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('.ad-root *')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 400 && rect.height > 150;
      })
      .slice(0, 8)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          cls: String(element.className).slice(0, 40),
          position: style.position,
          z: style.zIndex,
          pointerEvents: style.pointerEvents,
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        };
      }))));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-surface.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

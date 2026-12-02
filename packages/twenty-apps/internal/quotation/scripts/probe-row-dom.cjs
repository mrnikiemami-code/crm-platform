// Reads the row DOM and what actually sits at the menu trigger's centre point,
// which is what decides whether a real mouse press can reach it.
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
    acceptDownloads: true,
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  const findRegister = async () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      for (const candidate of page.frames()) {
        try {
          if (await candidate.evaluate(() => document.querySelector('.ad-root') !== null)) return candidate;
        } catch {}
      }
      await page.waitForTimeout(500);
    }
    return null;
  };

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(7000);
  const point = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(8000);

  const frame = await findRegister();
  if (!frame) { log('NO_REGISTER'); await browser.close(); return; }
  await frame.locator('.ad-row').first().waitFor({ state: 'visible', timeout: 45000 });

  log('IFRAME_BOX', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('iframe')].map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) };
    }))));

  log('ROW_HTML', (await frame.evaluate(() => document.querySelector('.ad-row').outerHTML))
    .replace(/\s+/g, ' ').slice(0, 1400));

  log('TRIGGERS', JSON.stringify(await frame.evaluate(() =>
    [...document.querySelectorAll('.ad-row button, .ad-row [role="button"], .ad-row a')]
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const cx = rect.x + rect.width / 2;
        const cy = rect.y + rect.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
          cls: String(element.className).slice(0, 44),
          text: (element.innerText || '').trim().slice(0, 20),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
          hitTag: hit?.tagName ?? null,
          hitCls: String(hit?.className ?? '').slice(0, 40),
          isSelf: hit === element || element.contains(hit),
        };
      }))));

  log('STICKY_OVERLAYS', JSON.stringify(await frame.evaluate(() =>
    [...document.querySelectorAll('.ad-root *')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 200 && rect.height > 200 && rect.y < 200;
      })
      .slice(0, 6)
      .map((element) => ({
        cls: String(element.className).slice(0, 44),
        tag: element.tagName,
        rect: { y: Math.round(element.getBoundingClientRect().y), h: Math.round(element.getBoundingClientRect().height) },
      })))));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-probe-row.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

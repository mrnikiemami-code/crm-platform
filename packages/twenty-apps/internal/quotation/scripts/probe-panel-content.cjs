// Reads what the side panel actually mounts after a menu action, with console and
// network captured. A panel that opens but stays empty means the host call ran and
// the content did not, which is a different fault from a click that never landed.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const ACTION = process.argv[3] ?? 'تاریخچه';

const log = (...parts) => console.log(...parts);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: STATE_PATH,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 240));
  });
  const failures = [];
  page.on('requestfailed', (request) => {
    failures.push(`${request.url().slice(-70)} :: ${request.failure()?.errorText ?? ''}`);
  });
  const requests = [];
  page.on('request', (request) => {
    if (/rest\/quotation|graphql|front-component|\.mjs/i.test(request.url())) {
      requests.push(request.url().slice(-64));
    }
  });
  const responses = [];
  page.on('response', (response) => {
    if (/front-component|\.mjs|rest\/quotation/i.test(response.url())) {
      responses.push(`${response.status()} ${response.url().slice(-58)}`);
    }
  });

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);

  const tab = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(tab.x, tab.y);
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
  await page.waitForTimeout(1000);

  const item = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim().startsWith(label));
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, ACTION);
  log('item', ACTION, JSON.stringify(item));

  requests.length = 0; responses.length = 0; consoleErrors.length = 0; failures.length = 0;
  const urlBefore = page.url();
  await page.mouse.click(item.x, item.y);
  await page.waitForTimeout(7000);

  log('urlChanged', page.url() !== urlBefore, page.url().slice(-72));
  log('requests', JSON.stringify(requests.slice(0, 8)));
  log('responses', JSON.stringify(responses.slice(0, 8)));
  log('failed', JSON.stringify(failures.slice(0, 5)));
  log('console', JSON.stringify(consoleErrors.slice(0, 6)));

  log('overlays', JSON.stringify(await page.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')].filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 300 && rect.height > 300 && rect.x > 700;
    });
    return wide.slice(0, 6).map((element) => ({
      tag: element.tagName,
      testid: element.getAttribute('data-testid'),
      cls: String(element.className).slice(0, 40),
      rect: (() => { const r = element.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })(),
      text: (element.innerText || '').trim().slice(0, 110).replace(/\s+/g, ' '),
    }));
  })));

  log('sidePanelText', JSON.stringify(await page.evaluate(() => {
    const candidates = [...document.querySelectorAll('aside, [data-testid*="side-panel"], [data-testid*="SidePanel"]')];
    return candidates.map((element) => ({
      testid: element.getAttribute('data-testid'),
      w: Math.round(element.getBoundingClientRect().width),
      text: (element.innerText || '').trim().slice(0, 120).replace(/\s+/g, ' '),
    })).slice(0, 5);
  })));

  log('iframes', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('iframe')].map((element) => {
      const rect = element.getBoundingClientRect();
      return { src: (element.src || '').slice(-50), w: Math.round(rect.width), h: Math.round(rect.height) };
    }))));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-panel-detail.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

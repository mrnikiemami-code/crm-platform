// Finds what actually appears when the register asks the host to open a side panel.
// Every register destination (view, edit, send, history) goes through that one host
// call, so an empty result here explains more than the menu geometry does.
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

  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
  });
  const requests = [];
  page.on('request', (request) => {
    if (/rest\/quotation|graphql/i.test(request.url())) requests.push(request.url().slice(-46));
  });

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(6000);
  const tab = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(tab.x, tab.y);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) break;
    await page.waitForTimeout(500);
  }

  const wide = () => page.evaluate(() => {
    return [...document.querySelectorAll('body > * , body *')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 280 && rect.height > 200 && rect.x > 700;
      })
      .slice(0, 6)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          testid: element.getAttribute('data-testid'),
          cls: String(element.className).slice(0, 44),
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
          text: (element.innerText || '').trim().slice(0, 80).replace(/\s+/g, ' '),
        };
      });
  });

  log('BEFORE', JSON.stringify(await wide()));
  requests.length = 0; consoleErrors.length = 0;

  const point = await page.evaluate(() => {
    const button = document.querySelector('.ad-row .ad-number-btn');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, label: button.innerText.trim() };
  });
  log('pressing', point.label);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(6000);

  log('AFTER', JSON.stringify(await wide()));
  log('URL', page.url().slice(-75));
  log('REQUESTS', JSON.stringify(requests.slice(0, 6)));
  log('CONSOLE', JSON.stringify(consoleErrors.slice(0, 5)));
  log('HOST_API', await page.evaluate(() => {
    const api = globalThis.frontComponentHostCommunicationApi;
    return api === undefined ? 'absent' : Object.keys(api).join(',');
  }));

  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-panel-after-number.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Decides the three open behaviours with real mouse presses at coordinates read
// from the live DOM each time. The register renders in the record page's own
// frame, so no iframe offset applies and no Frame object is cached across steps.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const RECORD = process.argv[2];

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

  const requests = [];
  page.on('request', (request) => {
    if (/rest\/quotation|generate-pdf/i.test(request.url())) {
      requests.push(`${request.method()} ${request.url().slice(0, 90)}`);
    }
  });
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 160));
  });

  const openRegister = async () => {
    await page.goto(`${BASE}/object/person/${RECORD}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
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
      const ready = await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false);
      if (ready) return true;
      await page.waitForTimeout(500);
    }
    return false;
  };

  const centreOf = (selector, within) => page.evaluate(({ sel, scope }) => {
    const root = scope === null ? document : document.querySelector(scope);
    const element = root?.querySelector(sel);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, w: rect.width, h: rect.height };
  }, { sel: selector, scope: within ?? null });

  const menuItemCentre = (prefix) => page.evaluate((text) => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim().startsWith(text));
    if (!item) return null;
    const rect = item.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, prefix);

  const openRowMenu = async () => {
    const trigger = await centreOf('.ad-row .fs-menu-trigger');
    await page.mouse.click(trigger.x, trigger.y);
    await page.waitForTimeout(900);
    return (await page.evaluate(() => document.querySelectorAll('.fs-menu [role="menuitem"]').length)) > 0;
  };

  // ---- 1. history (person)
  log('open1', await openRegister());
  log('menu1', await openRowMenu());
  requests.length = 0;
  const history = await menuItemCentre('تاریخچه');
  await page.mouse.click(history.x, history.y);
  await page.waitForTimeout(4500);
  const historyState = await page.evaluate(() => ({
    url: location.pathname.slice(-70),
    panels: [...document.querySelectorAll('[data-testid*="side-panel"], aside, [role="dialog"]')]
      .filter((element) => element.getBoundingClientRect().width > 200)
      .slice(0, 5)
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        w: Math.round(element.getBoundingClientRect().width),
        text: (element.innerText || '').trim().slice(0, 60).replace(/\s+/g, ' '),
      })),
    menuOpen: document.querySelectorAll('.fs-menu [role="menuitem"]').length,
  }));
  log('history', JSON.stringify(historyState));
  log('history.requests', JSON.stringify(requests.slice(0, 4)));
  log('history.console', JSON.stringify(consoleErrors.slice(-3)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);

  // ---- 2. new draft
  log('open2', await openRegister());
  const rowsBefore = await page.evaluate(() => document.querySelectorAll('.ad-row').length);
  requests.length = 0; consoleErrors.length = 0;
  const newButton = await centreOf('.ad-actions .ad-btn-primary');
  log('newButtonGeometry', JSON.stringify(newButton));
  await page.mouse.click(newButton.x, newButton.y);
  await page.waitForTimeout(5000);
  log('new', JSON.stringify(await page.evaluate(() => ({
    url: location.pathname.slice(-70),
    rows: document.querySelectorAll('.ad-row').length,
    dialogs: [...document.querySelectorAll('[role="dialog"]')].length,
    panels: [...document.querySelectorAll('[data-testid*="side-panel"], aside')]
      .filter((element) => element.getBoundingClientRect().width > 200).length,
    bodyHint: document.body.innerText.slice(0, 160).replace(/\s+/g, ' '),
  }))), 'rowsBefore', rowsBefore);
  log('new.requests', JSON.stringify(requests.slice(0, 5)));
  log('new.console', JSON.stringify(consoleErrors.slice(0, 4)));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-new-draft.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);

  // ---- 3. pdf
  log('open3', await openRegister());
  log('menu3', await openRowMenu());
  requests.length = 0; consoleErrors.length = 0;
  const pdfDownload = page.waitForEvent('download', { timeout: 25000 }).catch(() => null);
  const pdf = await menuItemCentre('دانلود PDF');
  await page.mouse.click(pdf.x, pdf.y);
  const download = await pdfDownload;
  log('pdf.download', download === null ? 'none' : download.suggestedFilename());
  await page.waitForTimeout(4000);
  log('pdf.requests', JSON.stringify(requests.slice(0, 5)));
  log('pdf.console', JSON.stringify(consoleErrors.slice(0, 4)));
  log('pdf.toast', await page.evaluate(() => {
    const text = document.body.innerText;
    return ['PDF آماده شد', 'عملیات انجام نشد', 'ارتباط با سرور'].filter((needle) => text.includes(needle));
  }));

  // ---- 4. history (company) reuses the same handler; only the record changes
  log('open4', await page.goto(`${BASE}/object/company/${process.argv[3]}`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    .then(() => page.waitForTimeout(6000))
    .then(async () => {
      const tab = await page.evaluate((label) => {
        const target = [...document.querySelectorAll('button, a, [role="tab"]')]
          .find((element) => (element.innerText || '').trim() === label);
        if (!target) return null;
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, TAB_LABEL);
      if (tab) await page.mouse.click(tab.x, tab.y);
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (await page.evaluate(() => document.querySelectorAll('.ad-row').length > 0).catch(() => false)) return true;
        await page.waitForTimeout(500);
      }
      return false;
    }));
  log('menu4', await openRowMenu());
  const companyHistory = await menuItemCentre('تاریخچه');
  await page.mouse.click(companyHistory.x, companyHistory.y);
  await page.waitForTimeout(4500);
  log('companyHistory', JSON.stringify(await page.evaluate(() => ({
    url: location.pathname.slice(-70),
    panels: [...document.querySelectorAll('[data-testid*="side-panel"], aside, [role="dialog"]')]
      .filter((element) => element.getBoundingClientRect().width > 200)
      .slice(0, 4)
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        text: (element.innerText || '').trim().slice(0, 60).replace(/\s+/g, ' '),
      })),
  }))));

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

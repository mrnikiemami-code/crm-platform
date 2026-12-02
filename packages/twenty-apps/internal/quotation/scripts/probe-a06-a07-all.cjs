// Diagnostic pass using frame-scoped locators. The register iframe detaches and
// re-attaches, so a cached Frame object and its coordinates go stale between
// actions; a locator re-resolves on every attempt.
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

  const network = [];
  page.on('request', (request) => {
    if (/generate-pdf|quotation|rest\//i.test(request.url())) {
      network.push(`${request.method()} ${request.url().slice(0, 110)}`);
    }
  });
  const responses = [];
  page.on('response', async (response) => {
    if (/generate-pdf|rest\/quotation/i.test(response.url())) {
      const contentType = response.headers()['content-type'] ?? '';
      responses.push(`${response.status()} ${contentType} ${response.url().slice(0, 90)}`);
    }
  });
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 180));
  });

  const findRegister = async () => {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      for (const candidate of page.frames()) {
        try {
          if (await candidate.evaluate(() => document.querySelector('.ad-root') !== null)) return candidate;
        } catch {
          // detached while probing
        }
      }
      await page.waitForTimeout(500);
    }
    return null;
  };

  const openRegister = async () => {
    await page.goto(`${BASE}/object/person/${RECORD}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(7000);
    await page.getByText(TAB_LABEL, { exact: true }).first().click({ timeout: 30000 }).catch(async () => {
      const point = await page.evaluate((label) => {
        const target = [...document.querySelectorAll('button, a, [role="tab"]')]
          .find((element) => (element.innerText || '').trim() === label);
        if (!target) return null;
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }, TAB_LABEL);
      if (point) await page.mouse.click(point.x, point.y);
    });
    await page.waitForTimeout(7000);
    const frame = await findRegister();
    if (frame) {
      await frame.locator('.ad-row').first().waitFor({ state: 'visible', timeout: 45000 }).catch(() => undefined);
    }
    return frame;
  };

  // ---- 1. history
  let frame = await openRegister();
  if (!frame) { log('NO_REGISTER'); await browser.close(); return; }
  log('ROWS', await frame.locator('.ad-row').count());

  await frame.locator('.ad-row').first().locator('.fs-menu-trigger').click();
  await frame.locator('.fs-menu [role="menuitem"]').first().waitFor({ state: 'visible', timeout: 10000 });
  const urlBefore = page.url();
  network.length = 0; responses.length = 0;
  await frame.locator('.fs-menu [role="menuitem"]', { hasText: 'تاریخچه' }).first().click();
  await page.waitForTimeout(5000);
  log('history.urlChanged', page.url() !== urlBefore, page.url().slice(-60));
  log('history.network', JSON.stringify(network.slice(0, 5)));
  log('history.responses', JSON.stringify(responses.slice(0, 5)));
  log('history.frames', JSON.stringify(page.frames().map((candidate) => candidate.url().slice(0, 60))));
  log('history.dialogsOuter', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  log('history.panelsOuter', JSON.stringify(await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid*="panel"], [data-testid*="drawer"], aside')]
      .filter((element) => element.getBoundingClientRect().width > 150)
      .slice(0, 6)
      .map((element) => ({
        testid: element.getAttribute('data-testid'),
        w: Math.round(element.getBoundingClientRect().width),
        text: (element.innerText || '').trim().slice(0, 50).replace(/\s+/g, ' '),
      })))));
  log('history.frameOverlays', JSON.stringify(await frame.evaluate(() =>
    [...document.querySelectorAll('[role="dialog"], .ad-sheet, .ad-panel, .ad-drawer, .ad-modal')]
      .slice(0, 6)
      .map((element) => ({
        cls: String(element.className).slice(0, 44),
        text: (element.innerText || '').trim().slice(0, 70).replace(/\s+/g, ' '),
      })))));
  log('history.console', JSON.stringify(consoleErrors.slice(-5)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);

  // ---- 2. new draft
  frame = await openRegister();
  const rowsBefore = await frame.locator('.ad-row').count();
  network.length = 0; responses.length = 0; consoleErrors.length = 0;
  await frame.locator('.ad-actions .ad-btn-primary').first().click();
  await page.waitForTimeout(6000);
  log('new.rowsBefore', rowsBefore, 'rowsAfter', await frame.locator('.ad-row').count().catch(() => -1));
  log('new.url', page.url().slice(-70));
  log('new.network', JSON.stringify(network.slice(0, 6)));
  log('new.dialogsOuter', await page.evaluate(() => document.querySelectorAll('[role="dialog"]').length));
  log('new.frameOverlays', JSON.stringify(await frame.evaluate(() =>
    [...document.querySelectorAll('[role="dialog"], .ad-sheet, .ad-modal, .ad-panel')]
      .slice(0, 6)
      .map((element) => ({
        cls: String(element.className).slice(0, 44),
        text: (element.innerText || '').trim().slice(0, 70).replace(/\s+/g, ' '),
      })))));
  log('new.rootText', (await frame.evaluate(() => document.querySelector('.ad-root').innerText))
    .slice(0, 350).replace(/\n+/g, ' | '));
  log('new.console', JSON.stringify(consoleErrors.slice(0, 5)));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-probe-new.png') });

  // ---- 3. pdf
  frame = await openRegister();
  network.length = 0; responses.length = 0; consoleErrors.length = 0;
  await frame.locator('.ad-row').first().locator('.fs-menu-trigger').click();
  await frame.locator('.fs-menu [role="menuitem"]').first().waitFor({ state: 'visible', timeout: 10000 });
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  const popupPromise = page.waitForEvent('popup', { timeout: 10000 }).catch(() => null);
  await frame.locator('.fs-menu [role="menuitem"]', { hasText: 'دانلود PDF' }).first().click();
  const download = await downloadPromise;
  const popup = await popupPromise;
  log('pdf.download', download === null ? 'none' : download.suggestedFilename());
  log('pdf.popup', popup === null ? 'none' : popup.url().slice(0, 80));
  await page.waitForTimeout(5000);
  log('pdf.network', JSON.stringify(network.slice(0, 6)));
  log('pdf.responses', JSON.stringify(responses.slice(0, 6)));
  log('pdf.frames', JSON.stringify(page.frames().map((candidate) => candidate.url().slice(0, 60))));
  log('pdf.rootText', (await frame.evaluate(() => document.querySelector('.ad-root').innerText).catch(() => ''))
    .slice(0, 450).replace(/\n+/g, ' | '));
  log('pdf.console', JSON.stringify(consoleErrors.slice(0, 6)));

  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

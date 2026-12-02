// Dumps the real DOM signals the A06/A07 gate needs: the tab strip container, what
// the PDF action produces, and what the new-quotation button opens.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const TAB_LABEL = 'اسناد حسابداری';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR', acceptDownloads: true });
  const page = await context.newPage();

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  const emailInput = page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
  await emailInput.fill('pilot.a@local.test');
  await page.getByRole('button', { name: 'ادامه' }).click();
  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
  await passwordInput.fill('PilotPass123!');
  await page.locator('form button[type="submit"]').last().click().catch(() => undefined);
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 60000 });
  await page.waitForTimeout(4000);

  await page.goto(`${BASE}/object/person/${process.argv[2]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(8000);

  console.log('STRIP', JSON.stringify(await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const chain = [];
    let node = target;
    for (let depth = 0; depth < 5 && node; depth += 1) {
      chain.push({
        tag: node.tagName,
        role: node.getAttribute('role'),
        cls: String(node.className).slice(0, 60),
        children: node.children.length,
        texts: [...node.children].slice(0, 30).map((child) => (child.innerText || '').trim().slice(0, 18)),
      });
      node = node.parentElement;
    }
    return chain;
  }, TAB_LABEL), null, 1));

  const point = await page.evaluate((label) => {
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, TAB_LABEL);
  await page.mouse.click(point.x, point.y);
  await page.waitForTimeout(8000);

  let frame = null;
  for (const candidate of page.frames()) {
    try { if (await candidate.evaluate(() => document.querySelector('.ad-root') !== null)) { frame = candidate; break; } } catch {}
  }
  console.log('FRAME', frame !== null, 'ROWS', frame ? await frame.evaluate(() => document.querySelectorAll('.ad-row').length) : -1);
  if (!frame) { await browser.close(); return; }

  const trigger = await frame.evaluate(() => {
    const row = document.querySelector('.ad-row');
    const button = row?.querySelector('.fs-menu-trigger');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(trigger.x, trigger.y);
  await page.waitForTimeout(1200);
  console.log('MENU', JSON.stringify(await frame.evaluate(() =>
    [...document.querySelectorAll('.fs-menu [role="menuitem"]')].map((item) => (item.innerText || '').trim()))));

  const pdfPoint = await frame.evaluate(() => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim().startsWith('دانلود PDF'));
    if (!item) return null;
    const rect = item.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  const downloadPromise = page.waitForEvent('download', { timeout: 40000 }).catch(() => null);
  await page.mouse.click(pdfPoint.x, pdfPoint.y);
  const download = await downloadPromise;
  console.log('DOWNLOAD', download === null ? 'none' : download.suggestedFilename());
  await page.waitForTimeout(6000);
  console.log('AFTER_PDF', (await frame.evaluate(() => document.body.innerText)).slice(0, 400).replace(/\n+/g, ' | '));
  console.log('PDF_FRAME_COUNT', page.frames().length, 'TITLES', JSON.stringify(page.frames().map((candidate) => candidate.url()).slice(0, 6)));

  // New quotation: what does it open?
  const newPoint = await frame.evaluate(() => {
    const button = document.querySelector('.ad-actions .ad-btn-primary');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(newPoint.x, newPoint.y);
  await page.waitForTimeout(8000);
  console.log('NEW_STATE', JSON.stringify(await page.evaluate(() => ({
    dialogs: document.querySelectorAll('[role="dialog"]').length,
    url: location.pathname,
    textSample: document.body.innerText.slice(0, 200).replace(/\n+/g, ' | '),
  }))));
  console.log('NEW_FRAMES', JSON.stringify(page.frames().map((candidate) => candidate.url()).slice(0, 8)));
  await page.screenshot({ path: path.join(os.tmpdir(), 'crm129-probe-new.png') });
  await browser.close();
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

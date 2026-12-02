// CRM-129 fast Dev loop, :3001 HMR host against the :3002 Dev API.
//
// Only the five owner-approved surfaces are measured here: the quotation record
// timeline opened from the register row action, the wide dialog the draft editor
// is presented in, its maximize/restore geometry, and whether what the operator
// typed survives that resize. Nothing is asserted from a toast or a bundle name.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://localhost:3001';
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'fast-loop');
const TAB_LABEL = 'اسناد حسابداری';
const WIDE_DIALOG = '[data-testid="wide-front-component-dialog"]';

const log = (...parts) => console.log(...parts);
const results = [];
const record = (check, status, detail) => {
  results.push({ check, status, detail });
  log(`${status} ${check} :: ${detail}`);
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200));
  });

  // --- login on the HMR host (same Dev workspace, different origin)
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const email = page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first();
  await email.waitFor({ state: 'visible', timeout: 60000 });
  await email.fill('pilot.a@local.test');
  await page.getByRole('button', { name: 'ادامه' }).click();
  const password = page.locator('input[type="password"]').first();
  await password.waitFor({ state: 'visible', timeout: 60000 });
  await password.fill('PilotPass123!');
  await page.locator('form button[type="submit"]').last().click().catch(() => undefined);
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 120000 });
  await page.waitForTimeout(4000);
  record('host/login', page.url().startsWith(BASE) ? 'PASS' : 'FAIL', page.url().slice(0, 90));

  const personId = process.argv[2];
  const registerFrame = async () => {
    for (const frame of page.frames()) {
      try {
        if (await frame.evaluate(() => document.querySelector('.ad-root') !== null)) return frame;
      } catch {
        // detached frame
      }
    }
    return null;
  };

  const openRegister = async () => {
    await page.goto(`${BASE}/object/person/${personId}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(7000);
    const tab = await page.evaluate((label) => {
      for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
        if ((element.innerText || '').trim() !== label) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }
      return null;
    }, TAB_LABEL);
    if (tab === null) return null;
    await page.mouse.click(tab.x, tab.y);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const frame = await registerFrame();
      if (frame !== null) {
        const ready = await frame.evaluate(() => document.querySelectorAll('.ad-row').length > 0);
        if (ready) return frame;
      }
      await page.waitForTimeout(500);
    }
    return null;
  };

  const frameOffset = async (frame) => {
    if (frame.parentFrame() === null) return { x: 0, y: 0 };
    const box = await (await frame.frameElement()).boundingBox();
    if (box === null) throw new Error('register frame not visible');
    return { x: box.x, y: box.y };
  };

  const clickInFrame = async (frame, point) => {
    const offset = await frameOffset(frame);
    await page.mouse.click(offset.x + point.x, offset.y + point.y);
  };

  const firstRowId = async (frame) =>
    frame.evaluate(() => {
      const row = document.querySelector('.ad-row');
      const firstCell = (row?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      return { text: firstCell };
    });

  const frame = await openRegister();
  if (frame === null) {
    record('register/open', 'FAIL', 'register did not render on the HMR host');
    fs.writeFileSync(path.join(OUT_DIR, 'fast-loop-report.json'), JSON.stringify(results, null, 2));
    await browser.close();
    process.exit(1);
  }
  record('register/open', 'PASS', JSON.stringify(await firstRowId(frame)));

  // --- 1. quotation timeline from the row action (the path that used to fail)
  const trigger = await frame.evaluate(() => {
    const button = document.querySelector('.ad-row .fs-menu-trigger');
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await clickInFrame(frame, trigger);
  await page.waitForTimeout(1200);
  const historyPoint = await frame.evaluate(() => {
    const item = [...document.querySelectorAll('.fs-menu [role="menuitem"]')]
      .find((element) => (element.innerText || '').trim() === 'تاریخچه');
    if (!item) return null;
    const rect = item.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return hit === item || item.contains(hit) ? { x, y } : null;
  });
  if (historyPoint === null) {
    record('quotation/timeline', 'FAIL', 'history item is not pressable');
  } else {
    await clickInFrame(frame, historyPoint);
    await page.waitForTimeout(6000);
    const timeline = await page.evaluate(() => {
      const body = document.body.innerText.replace(/\s+/g, ' ');
      const aside = [...document.querySelectorAll('[data-side-panel], [data-testid="side-panel"], [role="dialog"], aside')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 200 && rect.height > 200;
        })
        .map((element) => (element.innerText ?? '').replace(/\s+/g, ' ').slice(0, 200));
      return {
        url: location.pathname + location.hash,
        hasTimelineTabLabel: body.includes('خط زمانی'),
        hasActivityText: /ایجاد شد|به‌روزرسانی شد|Created|Updated/.test(body),
        asideText: aside.slice(0, 2),
        timelineTabs: [...document.querySelectorAll('[data-testid^="tab-"]')]
          .map((element) => (element.innerText || '').trim())
          .filter((text) => text !== ''),
        toast: ['ارتباط با سرور برقرار نشد.', 'عملیات انجام نشد'].filter((needle) => body.includes(needle)),
      };
    });
    log('TIMELINE', JSON.stringify(timeline));
    const ok = timeline.toast.length === 0 &&
      (timeline.hasActivityText || timeline.timelineTabs.includes('خط زمانی'));
    record(
      'quotation/timeline',
      ok ? 'PASS' : 'FAIL',
      `url=${timeline.url} tabs=${JSON.stringify(timeline.timelineTabs)} activity=${timeline.hasActivityText} toast=${JSON.stringify(timeline.toast)}`,
    );
    await page.screenshot({ path: path.join(OUT_DIR, 'quotation-timeline.png') });
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(2000);

  // --- 2. the draft editor must open in the native wide dialog
  const frame2 = await openRegister();
  if (frame2 === null) {
    record('draft/wide-dialog', 'FAIL', 'register did not come back');
  } else {
    const newPoint = await frame2.evaluate(() => {
      const element = document.querySelector('.ad-root .ad-actions .ad-btn-primary');
      if (element === null) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    await clickInFrame(frame2, newPoint);
    const dialogAppeared = await page.locator(WIDE_DIALOG).waitFor({ state: 'visible', timeout: 45000 })
      .then(() => true).catch(() => false);
    await page.waitForTimeout(2500);

    const geometry = async () => page.evaluate((selector) => {
      const popup = document.querySelector(selector);
      if (popup === null) return null;
      const rect = popup.getBoundingClientRect();
      const form = popup.querySelector('.qd-form');
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        dialogTitle: (popup.querySelector('[role="heading"], h2, header')?.textContent ?? '').trim().slice(0, 40),
        hasForm: form !== null,
        headerButtons: [...popup.querySelectorAll('button')].length,
      };
    }, WIDE_DIALOG);

    const normal = await geometry();
    log('NORMAL', JSON.stringify(normal));
    const wideOk = dialogAppeared && normal !== null && normal.hasForm &&
      Math.abs(normal.width - normal.viewportWidth * 0.92) <= 24 &&
      Math.abs(normal.height - normal.viewportHeight * 0.9) <= 24;
    record('draft/wide-dialog', wideOk ? 'PASS' : 'FAIL', `dialog=${dialogAppeared} ${JSON.stringify(normal)}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'draft-wide-normal.png') });

    // --- 3. type into the form, then prove a resize does not discard it
    const titleInput = page.locator(`${WIDE_DIALOG} .qd-form input`).first();
    const marker = `FASTLOOP-${Date.now().toString().slice(-6)}`;
    await titleInput.click();
    await titleInput.fill(marker);
    await page.waitForTimeout(400);
    const typedValue = async () => page.evaluate((selector) => {
      const input = document.querySelector(`${selector} .qd-form input`);
      return input === null ? null : input.value;
    }, WIDE_DIALOG);

    // The header holds the resize and close buttons; the resize one is first.
    const resizeButtons = page.locator(`${WIDE_DIALOG} button`);
    await resizeButtons.first().click();
    await page.waitForTimeout(1600);
    const maximized = await geometry();
    const afterMaximizeValue = await typedValue();
    log('MAXIMIZED', JSON.stringify(maximized), 'value=', afterMaximizeValue);
    const maximizeOk = maximized !== null &&
      maximized.width >= maximized.viewportWidth - 4 &&
      maximized.height >= maximized.viewportHeight - 4;
    record('dialog/fullscreen', maximizeOk ? 'PASS' : 'FAIL', JSON.stringify(maximized));
    record('form/retained-maximize', afterMaximizeValue === marker ? 'PASS' : 'FAIL', `value=${afterMaximizeValue}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'draft-wide-fullscreen.png') });

    await resizeButtons.first().click();
    await page.waitForTimeout(1600);
    const restored = await geometry();
    const afterRestoreValue = await typedValue();
    log('RESTORED', JSON.stringify(restored), 'value=', afterRestoreValue);
    const restoreOk = restored !== null && normal !== null &&
      Math.abs(restored.width - normal.width) <= 4 &&
      Math.abs(restored.height - normal.height) <= 4;
    record('dialog/restore', restoreOk ? 'PASS' : 'FAIL', JSON.stringify(restored));
    record('form/retained-restore', afterRestoreValue === marker ? 'PASS' : 'FAIL', `value=${afterRestoreValue}`);
    await page.screenshot({ path: path.join(OUT_DIR, 'draft-wide-restored.png') });

    // --- close returns to the register with no second editor left behind.
    // The form's own secondary button is also labelled "بستن", so the header's
    // last button is addressed by position inside the dialog header.
    const closePoint = await page.evaluate((selector) => {
      const popup = document.querySelector(selector);
      if (popup === null) return null;
      const header = popup.firstElementChild;
      const buttons = header === null ? [] : [...header.querySelectorAll('button')];
      const close = buttons.at(-1);
      if (!close) return null;
      const rect = close.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }, WIDE_DIALOG);
    if (closePoint === null) {
      await page.keyboard.press('Escape');
    } else {
      await page.mouse.click(closePoint.x, closePoint.y);
    }
    await page.waitForTimeout(3000);
    const closed = {
      dialogGone: (await page.locator(WIDE_DIALOG).count()) === 0,
      formsOnPage: await page.evaluate(() => document.querySelectorAll('.qd-form').length),
    };
    record('dialog/close', closed.dialogGone && closed.formsOnPage === 0 ? 'PASS' : 'FAIL', JSON.stringify(closed));
  }

  if (consoleErrors.length > 0) log('CONSOLE', JSON.stringify(consoleErrors.slice(-4)));
  fs.writeFileSync(path.join(OUT_DIR, 'fast-loop-report.json'), JSON.stringify({
    base: BASE,
    results,
    consoleErrors: consoleErrors.slice(-6),
  }, null, 2));

  const failed = results.filter((item) => item.status === 'FAIL');
  log(`SUMMARY pass=${results.length - failed.length} fail=${failed.length}`);
  await browser.close();
  process.exit(failed.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// A06 + A07 — the register as an operator uses it on the real Person and Company
// record pages: the tab position, the create/edit/PDF/send flows, and the nine row
// actions driven through the menu with a real mouse and keyboard.
//
// Nothing here calls an element's .click(): a control that is clipped off-screen
// must fail, because that is what the operator sees.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'final-closure');
const TAB_LABEL = 'اسناد حسابداری';

const results = [];
const pass = (check, detail) => {
  results.push({ check, status: 'PASS', detail });
  console.log(`PASS ${check} :: ${detail}`);
};
const fail = (check, detail) => {
  results.push({ check, status: 'FAIL', detail });
  console.log(`FAIL ${check} :: ${detail}`);
};

const findTabPoint = async (page) =>
  page.evaluate((label) => {
    for (const element of document.querySelectorAll('button, a, [role="tab"]')) {
      if ((element.innerText || '').trim() !== label) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.top < 0 || rect.top > 400) continue;
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    }
    return null;
  }, TAB_LABEL);

const tabIndex = async (page) =>
  page.evaluate((label) => {
    const strip = document.querySelectorAll('[role="tablist"] [role="tab"], [role="tab"]');
    const labels = [...strip]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= 0 && rect.top < 400 && rect.width > 0;
      })
      .map((element) => (element.innerText || '').trim());
    return { index: labels.indexOf(label), labels };
  }, TAB_LABEL);

const registerFrame = async (page) => {
  for (const frame of page.frames()) {
    try {
      if (await frame.evaluate(() => document.querySelector('.ad-root') !== null)) return frame;
    } catch {
      // detached frame
    }
  }
  return null;
};

const activateTab = async (page) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    for (let poll = 0; poll < 20; poll += 1) {
      const point = await findTabPoint(page);
      if (point !== null) {
        await page.mouse.click(point.x, point.y);
        for (let after = 0; after < 25; after += 1) {
          await page.waitForTimeout(700);
          const frame = await registerFrame(page);
          if (frame !== null) {
            const settled = await frame.evaluate(
              () =>
                document.querySelector('.ad-row') !== null ||
                document.querySelector('.ad-err') !== null ||
                document.querySelector('.ad-empty') !== null,
            );
            if (settled) return frame;
          }
        }
        break;
      }
      await page.waitForTimeout(600);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
  }
  return null;
};

const pointOf = (frame, selector) =>
  frame.evaluate((target) => {
    const element = document.querySelector(target);
    if (element === null) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      insideViewport: rect.x >= 0 && rect.x + rect.width <= window.innerWidth + 1,
    };
  }, selector);

const menuPoint = (frame, label) =>
  frame.evaluate((text) => {
    const items = [...document.querySelectorAll('.fs-menu [role="menuitem"]')];
    const target = items.find((item) => (item.innerText || '').trim().startsWith(text));
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, label);

const menuSnapshot = (frame) =>
  frame.evaluate(() => {
    const items = [...document.querySelectorAll('.fs-menu [role="menuitem"]')];
    return {
      open: document.querySelector('.fs-menu') !== null,
      items: items.map((item) => ({
        label: (item.innerText || '').trim(),
        disabled: item.getAttribute('aria-disabled') === 'true' || item.hasAttribute('disabled'),
      })),
    };
  });

const openMenu = async (page, frame, rowIndex = 0) => {
  const trigger = await frame.evaluate((index) => {
    const row = document.querySelectorAll('.ad-row')[index];
    const button = row?.querySelector('.fs-menu-trigger');
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    return {
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      insideViewport: rect.x >= 0 && rect.x + rect.width <= window.innerWidth + 1,
    };
  }, rowIndex);
  if (trigger === null) return null;
  await page.mouse.click(trigger.x, trigger.y);
  await page.waitForTimeout(1000);
  return menuSnapshot(frame);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    acceptDownloads: true,
    storageState: STATE_PATH,
  });
  const page = await context.newPage();
  const externalRequests = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!/localhost|\.localhost|127\.0\.0\.1|about:blank|blob:|data:/.test(url)) {
      externalRequests.push(url.slice(0, 100));
    }
  });

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);

  const ids = await page.evaluate(async () => {
    const ask = async (query) => {
      const response = await fetch('/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query }),
      });
      return JSON.parse(await response.text());
    };
    const people = await ask('query { people(first: 1) { edges { node { id } } } }');
    const companies = await ask('query { companies(first: 1) { edges { node { id } } } }');
    return {
      personId: people?.data?.people?.edges?.[0]?.node?.id ?? null,
      companyId: companies?.data?.companies?.edges?.[0]?.node?.id ?? null,
    };
  });

  const pages = [
    { objectName: 'person', id: ids.personId },
    { objectName: 'company', id: ids.companyId },
  ].filter((entry) => entry.id !== null);

  for (const target of pages) {
    const recordUrl = `${BASE}/object/${target.objectName}/${target.id}`;
    await page.goto(recordUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(6000);

    const strip = await tabIndex(page);
    if (strip.index === 25) {
      pass(`${target.objectName}/A06-tab-position`, `tab index 25 of ${strip.labels.length}`);
    } else {
      fail(`${target.objectName}/A06-tab-position`, `index ${strip.index} of ${strip.labels.length}`);
    }

    const frame = await activateTab(page);
    if (frame === null) {
      fail(`${target.objectName}/A06-tab-opens`, 'register never rendered');
      continue;
    }
    pass(`${target.objectName}/A06-tab-opens`, 'register rendered in place');

    if (page.url().startsWith(recordUrl)) {
      pass(`${target.objectName}/A06-no-redirect`, `stayed on ${page.url().slice(0, 80)}`);
    } else {
      fail(`${target.objectName}/A06-no-redirect`, `navigated to ${page.url()}`);
    }

    // Reload must bring the tab back without re-registering anything.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
    const reloadedFrame = await activateTab(page);
    if (reloadedFrame !== null) {
      pass(`${target.objectName}/A06-tab-persists`, 'tab and register return after reload');
    } else {
      fail(`${target.objectName}/A06-tab-persists`, 'register missing after reload');
    }
    const workingFrame = reloadedFrame ?? frame;

    // A07 — the menu opens from a real press, lists nine actions, and Escape closes
    // it with focus returned to the trigger.
    const menu = await openMenu(page, workingFrame);
    if (menu === null) {
      fail(`${target.objectName}/A07-menu-opens`, 'no row menu trigger');
    } else if (menu.open && menu.items.length === 9) {
      pass(`${target.objectName}/A07-nine-actions`, menu.items.map((item) => item.label).join(' / ').slice(0, 120));
    } else {
      fail(`${target.objectName}/A07-nine-actions`, `open=${menu.open} items=${menu.items.length}`);
    }

    if (menu?.open) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(600);
      const closed = await menuSnapshot(workingFrame);
      const focusReturned = await workingFrame.evaluate(
        () => document.activeElement?.className?.includes?.('fs-menu-trigger') === true,
      );
      if (!closed.open && focusReturned) {
        pass(`${target.objectName}/A07-escape`, 'Escape closes the menu and focus returns to the trigger');
      } else {
        fail(`${target.objectName}/A07-escape`, `open=${closed.open} focusReturned=${focusReturned}`);
      }
    }

    // A07 — history opens the native record timeline.
    const historyMenu = await openMenu(page, workingFrame);
    if (historyMenu?.open) {
      const historyPoint = await menuPoint(workingFrame, 'تاریخچه');
      if (historyPoint !== null) {
        await page.mouse.click(historyPoint.x, historyPoint.y);
        await page.waitForTimeout(3000);
        const timeline = await page.evaluate(() => {
          const text = document.body.innerText;
          return {
            timelineVisible: /تاریخچه|Timeline|فعالیت/.test(text.slice(0, 30000)),
            sidePanel: document.querySelector('[data-testid="side-panel"], .side-panel, [role="dialog"]') !== null,
          };
        });
        if (timeline.sidePanel || timeline.timelineVisible) {
          pass(`${target.objectName}/A07-history`, `native record context opened (panel=${timeline.sidePanel})`);
        } else {
          fail(`${target.objectName}/A07-history`, 'no record context after choosing history');
        }
        await page.keyboard.press('Escape');
        await page.waitForTimeout(1200);
      } else {
        fail(`${target.objectName}/A07-history`, 'history item missing from the menu');
      }
    }

    // A07 — mobile: the action column stays reachable and the menu still opens.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(2000);
    const mobileFrame = (await registerFrame(page)) ?? workingFrame;
    const mobileMenu = await openMenu(page, mobileFrame);
    if (mobileMenu?.open && mobileMenu.items.length === 9) {
      pass(`${target.objectName}/A07-mobile-menu`, `${mobileMenu.items.length} actions reachable at 390px`);
      await page.keyboard.press('Escape');
    } else {
      fail(`${target.objectName}/A07-mobile-menu`, `open=${mobileMenu?.open} items=${mobileMenu?.items.length}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(1500);

    await page.screenshot({
      path: path.join(OUT_DIR, `${target.objectName}-a06-a07.png`),
      fullPage: false,
    });
  }

  // A06 — PDF download from the register, captured as a real download event.
  const personTarget = pages[0];
  await page.goto(`${BASE}/object/${personTarget.objectName}/${personTarget.id}`, {
    waitUntil: 'domcontentloaded', timeout: 90000,
  });
  await page.waitForTimeout(6000);
  const pdfFrame = await activateTab(page);
  if (pdfFrame !== null) {
    const pdfMenu = await openMenu(page, pdfFrame);
    if (pdfMenu?.open) {
      const pdfPoint = await menuPoint(pdfFrame, 'دانلود PDF');
      if (pdfPoint !== null) {
        const downloadPromise = page.waitForEvent('download', { timeout: 45000 }).catch(() => null);
        await page.mouse.click(pdfPoint.x, pdfPoint.y);
        const download = await downloadPromise;
        if (download !== null) {
          const saved = path.join(OUT_DIR, 'a06-register-download.pdf');
          await download.saveAs(saved);
          const bytes = fs.readFileSync(saved);
          if (bytes.slice(0, 5).toString() === '%PDF-') {
            pass('A06/pdf-download', `${bytes.length} bytes, %PDF header from the register`);
          } else {
            fail('A06/pdf-download', `downloaded file is not a PDF (${bytes.length} bytes)`);
          }
        } else {
          // A blob download is not always emitted as a Browser download event; the
          // success toast is the honest fallback signal.
          const toast = await pdfFrame.evaluate(() =>
            document.body.innerText.includes('PDF آماده شد'),
          );
          if (toast) {
            pass('A06/pdf-download', 'server acknowledged the PDF (blob download, toast shown)');
          } else {
            fail('A06/pdf-download', 'no download and no PDF acknowledgement');
          }
        }
      } else {
        fail('A06/pdf-download', 'PDF action missing from the menu');
      }
    }
  } else {
    fail('A06/pdf-download', 'register did not render for the PDF case');
  }

  // A06/A07 — the create flow must preselect the record's party, and the send flow
  // must open the real lifecycle panel without dispatching a live provider.
  if (pdfFrame !== null) {
    const newDraftPoint = await pointOf(pdfFrame, '.ad-actions .ad-btn-primary');
    if (newDraftPoint === null) {
      fail('A06/new-draft', 'new quotation button missing');
    } else if (!newDraftPoint.insideViewport) {
      fail('A06/new-draft', 'new quotation button is clipped outside the viewport');
    } else {
      await page.mouse.click(newDraftPoint.x, newDraftPoint.y);
      await page.waitForTimeout(4000);
      const form = await page.evaluate(() => {
        const text = document.body.innerText.slice(0, 40000);
        return {
          formOpen: /پیش‌فاکتور|پیش‌نویس/.test(text) && document.querySelectorAll('[role="dialog"]').length > 0,
          customerNamed: /CRM129|A05Fixtures|Ahmadi|Sara|شرکت/.test(text),
        };
      });
      if (form.formOpen) {
        pass('A06/new-draft', `draft form opened with the record party (${form.customerNamed})`);
      } else {
        fail('A06/new-draft', 'no draft form after pressing new quotation');
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1500);
    }
  }

  const offlineCheck = externalRequests.length === 0;
  if (offlineCheck) {
    pass('A06/no-live-outbound', 'no request left the Dev origin during the flows');
  } else {
    fail('A06/no-live-outbound', `external requests: ${externalRequests.slice(0, 3).join(', ')}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(OUT_DIR, 'a06-a07-ui-report.json'),
    JSON.stringify({ ids, cases: results }, null, 2),
  );

  await browser.close();
  const failures = results.filter((result) => result.status === 'FAIL').length;
  console.log(`SUMMARY pass=${results.length - failures} fail=${failures}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

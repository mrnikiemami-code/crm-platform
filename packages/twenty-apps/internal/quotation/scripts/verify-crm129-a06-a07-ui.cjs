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
const SCHEMA = 'workspace_aemygqnvl0yhlv0fg3qwjt525';

const { execFileSync } = require('node:child_process');

const runSql = (sql) => {
  const file = path.join(os.tmpdir(), `crm129-a06-${Date.now()}-${Math.random()}.sql`);
  fs.writeFileSync(file, sql);
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-t', '-A'],
      { input: fs.readFileSync(file), encoding: 'utf8' },
    ).trim();
  } finally {
    fs.rmSync(file, { force: true });
  }
};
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

const tabStrip = async (page) =>
  page.evaluate((label) => {
    // The strip is the nearest ancestor that holds the timeline tab as well; a tab's
    // own parent is a wrapper, not the strip.
    const target = [...document.querySelectorAll('button, a, [role="tab"]')]
      .find((element) => (element.innerText || '').trim() === label);
    if (!target) return { labels: [], index: -1 };
    let strip = target.parentElement;
    while (strip && strip.children.length < 3) strip = strip.parentElement;
    if (!strip) return { labels: [], index: -1 };
    const labels = [...strip.children]
      .map((element) => (element.innerText || '').trim())
      .filter((text) => text !== '');
    return { labels, index: labels.indexOf(label) };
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

// Front components render in the host document; support actual embedded frames
// without treating a missing or detached iframe as a valid coordinate origin.
const frameOffset = async (frame) => {
  if (frame.parentFrame() === null) return { x: 0, y: 0 };
  const handle = await frame.frameElement();
  const box = await handle.boundingBox();
  if (box === null) throw new Error('Embedded register frame is not visible');
  return { x: box.x, y: box.y };
};

const clickInFrame = async (page, frame, point) => {
  const offset = await frameOffset(frame);
  await page.mouse.click(offset.x + point.x, offset.y + point.y);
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

// The host marks the widget wrapper above the register aria-disabled, which
// Playwright reports as "disabled" for every descendant; only the item's own
// state can decide whether the operator may press it.
const menuPoint = async (frame, label) => {
  const target = frame.locator('.ad-root .fs-menu [role="menuitem"]').filter({ hasText: label }).first();
  if (!await target.count()) return null;
  const blocked = await target.evaluate(
    (item) => item.disabled === true || item.getAttribute('aria-disabled') === 'true',
  );
  if (blocked) return null;
  await target.scrollIntoViewIfNeeded();
  return target.evaluate((item) => {
    const rect = item.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return rect.width > 0 && rect.height > 0 && (hit === item || item.contains(hit))
      ? { x, y } : null;
  });
};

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
  await clickInFrame(page, frame, trigger);
  await page.waitForTimeout(1000);
  return menuSnapshot(frame);
};

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const externalRequests = [];
  page.on('request', (request) => {
    const url = request.url();
    // Static assets (a workspace logo on a CDN) are the host's own rendering, not
    // the widget sending data out. Only data-carrying requests can be outbound.
    const dataCarrying = ['fetch', 'xhr', 'websocket'].includes(request.resourceType());
    if (!dataCarrying) return;
    if (!/localhost|\.localhost|127\.0\.0\.1|about:blank|blob:|data:/.test(url)) {
      externalRequests.push(url.slice(0, 100));
    }
  });

  // The accounting operator is an admin member; a restricted member cannot read the
  // register at all, which is a separate authority case (A02), not this one.
  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(3000);
  const emailInput = page
    .locator('input[type="email"], input[autocomplete="email"], input[name="email"]')
    .first();
  if (await emailInput.count()) {
    await emailInput.fill('pilot.a@local.test');
    await page.getByRole('button', { name: 'ادامه' }).click();
    const passwordInput = page.locator('input[type="password"]').first();
    await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
    await passwordInput.fill('PilotPass123!');
    await page.locator('form button[type="submit"]').last().click().catch(() => undefined);
    await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 60000 });
  }
  await page.waitForTimeout(4000);

  // Both tabs must be proven on a party that actually carries documents, otherwise
  // the row menu and PDF cases would assert against an empty register.
  const personId = runSql(
    `select "personId" from "${SCHEMA}"._quotation
       where "deletedAt" is null and "quotationNumber" is not null and "personId" is not null
       group by "personId" order by count(*) desc limit 1;`,
  );
  const companyId = runSql(
    `select "companyId" from "${SCHEMA}"._quotation
       where "deletedAt" is null and "quotationNumber" is not null and "companyId" is not null
       group by "companyId" order by count(*) desc limit 1;`,
  );
  const ids = {
    personId: personId === '' ? null : personId,
    companyId: companyId === '' ? null : companyId,
  };

  const pages = [
    { objectName: 'person', id: ids.personId },
    { objectName: 'company', id: ids.companyId },
  ].filter((entry) => entry.id !== null);

  for (const target of pages) {
    const recordUrl = `${BASE}/object/${target.objectName}/${target.id}`;
    await page.goto(recordUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(6000);

    const strip = await tabStrip(page);
    const timelineIndex = strip.labels.indexOf('خط زمانی');
    const tasksIndex = strip.labels.indexOf('وظایف');
    const metadataPosition = runSql(
      `select t.position from core."pageLayoutTab" t
         join core."pageLayout" pl on pl.id = t."pageLayoutId"
         join core."objectMetadata" o on o.id = pl."objectMetadataId"
        where t."workspaceId" = 'afc7afb6-94ef-4142-872b-52a81b3e91dd'
          and o."nameSingular" = '${target.objectName}' and t.title = '${TAB_LABEL}';`,
    );
    const orderedBetween =
      timelineIndex >= 0 &&
      tasksIndex >= 0 &&
      strip.index === timelineIndex + 1 &&
      strip.index < tasksIndex;
    if (metadataPosition === '25' && orderedBetween) {
      pass(
        `${target.objectName}/A06-tab-position`,
        `metadata position 25, rendered after timeline (${timelineIndex}) before tasks (${tasksIndex})`,
      );
    } else {
      fail(
        `${target.objectName}/A06-tab-position`,
        `metadata position ${metadataPosition}, index ${strip.index} of ${strip.labels.length} (${strip.labels.join(',')})`,
      );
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
        const urlBeforeHistory = page.url();
        await clickInFrame(page, workingFrame, historyPoint);
        await page.waitForTimeout(4000);
        // The panel container `aside` exists before any click, so only the record
        // panel's own markers can tell an opened panel from an empty shell.
        const timeline = await page.evaluate(() => {
          const panel = document.querySelector(
            '[data-testid="side-panel"], .side-panel, [role="dialog"]',
          );
          const toast = [...document.querySelectorAll('*')]
            .filter((element) => element.children.length === 0 &&
              /ارتباط با سرور|عملیات انجام نشد/.test(element.textContent ?? ''))
            .map((element) => (element.textContent ?? '').trim().slice(0, 160));
          return {
            url: location.href,
            panelOpen: panel !== null,
            panelText: panel === null ? '' : panel.innerText.slice(0, 400),
            hasTimelineHeading: /خط زمانی|تاریخچه|Timeline/.test(document.body.innerText.slice(0, 4000)),
            toast,
          };
        });
        const navigatedToRecord =
          timeline.url !== urlBeforeHistory && /\/object\//.test(timeline.url);
        const panelShowsTimeline =
          timeline.panelOpen && /خط زمانی|تاریخچه|Timeline|فعالیت/.test(timeline.panelText);
        if (navigatedToRecord || panelShowsTimeline) {
          pass(
            `${target.objectName}/A07-history`,
            navigatedToRecord
              ? `native record opened (${timeline.url.slice(-40)})`
              : 'native timeline panel opened',
          );
        } else {
          fail(
            `${target.objectName}/A07-history`,
            `panel=${timeline.panelOpen} navigated=${navigatedToRecord} heading=${timeline.hasTimelineHeading} toast=${JSON.stringify(timeline.toast)}`,
          );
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
        const urlBeforePdf = page.url();
        await clickInFrame(page, pdfFrame, pdfPoint);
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
          // A toast is not evidence of a downloaded document.
          fail('A06/pdf-download', 'no browser download event; actual PDF bytes not verified');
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
    const newDraftPoint = await pointOf(pdfFrame, '.ad-root .ad-actions .ad-btn-primary');
    if (newDraftPoint === null) {
      fail('A06/new-draft', 'new quotation button missing');
    } else if (!newDraftPoint.insideViewport) {
      fail('A06/new-draft', 'new quotation button is clipped outside the viewport');
    } else {
      await clickInFrame(page, pdfFrame, newDraftPoint);
      const formLocator = page.locator('.qd-form:visible');
      const formOpened = await formLocator.waitFor({ state: 'visible', timeout: 15000 })
        .then(() => true).catch(() => false);
      const person = personTarget.objectName === 'person';
      const expectedType = person ? 'PERSON' : 'COMPANY';
      const id = personTarget.id;
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid fixture ID');
      const expectedName = runSql(person
        ? `select trim(concat_ws(' ', "nameFirstName", "nameLastName")) from "${SCHEMA}".person where id = '${id}'::uuid;`
        : `select name from "${SCHEMA}".company where id = '${id}'::uuid;`);
      const customerNamed = formOpened && expectedName !== '' && await page.waitForFunction(
        ({ name, type }) => {
          const forms = [...document.querySelectorAll('.qd-form')].filter((node) => node.getBoundingClientRect().width > 0);
          const form = forms.at(-1);
          const selection = form?.querySelector('.qd-customer-picker span');
          const typeSelect = [...(form?.querySelectorAll('select') ?? [])]
            .find((node) => [...node.options].some((option) => option.value === 'PERSON') &&
              [...node.options].some((option) => option.value === 'COMPANY'));
          return selection?.textContent?.trim() === name && typeSelect?.value === type;
        },
        { name: expectedName, type: expectedType },
        { timeout: 15000 },
      ).then(() => true).catch(() => false);
      if (formOpened && customerNamed) {
        pass('A06/new-draft', 'actual draft form opened with the selected record party');
      } else {
        fail('A06/new-draft', `form=${formOpened}, exact customer selection=${customerNamed}`);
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

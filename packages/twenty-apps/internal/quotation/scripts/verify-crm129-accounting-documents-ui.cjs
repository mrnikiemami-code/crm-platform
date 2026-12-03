// Real-browser check of the Accounting Documents tab on the actual Person and
// Company record pages of Dev :3002. The record page tab bar is rendered by the
// host's shared TabList, which keeps off-screen measuring clones; this script
// locates the hit-testable tab, activates it, then reads the register from the
// front-component frame. Read-only: nothing is created or edited.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts');
const TAB_LABEL = 'اسناد حسابداری';

const pickRecordIds = async (page) => {
  const ask = async (query) =>
    JSON.parse(
      await page.evaluate(
        async (body) => {
          const response = await fetch('/graphql', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ query: body }),
          });
          return response.text();
        },
        query,
      ),
    );

  const people = await ask('query { people(first: 1) { edges { node { id } } } }');
  const companies = await ask('query { companies(first: 1) { edges { node { id } } } }');

  return {
    personId: people?.data?.people?.edges?.[0]?.node?.id ?? null,
    companyId: companies?.data?.companies?.edges?.[0]?.node?.id ?? null,
  };
};

const readRegister = async (page) => {
  for (const frame of page.frames()) {
    let sample = null;
    try {
      sample = await frame.evaluate(() => {
        const root = document.querySelector('.ad-root');
        if (root === null) return null;

        const heads = [...root.querySelectorAll('.ad-head > *')].map((n) => (n.innerText || '').trim());
        const rows = [...root.querySelectorAll('.ad-row')];
        const head = root.querySelector('.ad-head');
        const error = root.querySelector('.ad-err');
        const empty = root.querySelector('.ad-empty');
        const skeleton = root.querySelector('.ad-skel-row');

        return {
          dir: root.getAttribute('dir'),
          heads,
          rowCount: rows.length,
          firstRow: rows[0] ? [...rows[0].children].map((n) => (n.innerText || '').trim()) : [],
          firstRowMenu: rows[0] ? rows[0].querySelectorAll('button').length : 0,
          banner: (root.querySelector('.ad-banner')?.innerText || '').trim(),
          count: (root.querySelector('.ad-count')?.innerText || '').trim(),
          headPosition: head ? getComputedStyle(head).position : null,
          newQuotationButton: [...root.querySelectorAll('button')].some((node) =>
            (node.innerText || '').includes('پیش‌فاکتور جدید'),
          ),
          errorText: error ? (error.innerText || '').trim() : null,
          emptyText: empty ? (empty.innerText || '').trim() : null,
          loading: skeleton !== null && rows.length === 0,
          settled: rows.length > 0 || error !== null || empty !== null,
        };
      });
    } catch {
      sample = null;
    }
    if (sample !== null && sample.settled) return sample;
  }
  return null;
};

// The host renders a hidden measuring clone of the tab bar at y=-9999 plus the
// live row, so only a hit-testable tab is real.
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

const activateTab = async (page) => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    for (let poll = 0; poll < 25; poll += 1) {
      const point = await findTabPoint(page);
      if (point !== null) {
        await page.mouse.click(point.x, point.y);
        for (let after = 0; after < 30; after += 1) {
          await page.waitForTimeout(800);
          const register = await readRegister(page);
          if (register !== null) return register;
        }
        break;
      }
      await page.waitForTimeout(800);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
  }
  return null;
};

const tabRowOrder = async (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.top >= 0 && rect.top < 400 && rect.width > 0 && (node.innerText || '').trim() !== '';
      })
      .map((node) => (node.innerText || '').trim())
      .filter((text) => !text.includes('\n')),
  );

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    locale: 'fa-IR',
    storageState: fs.existsSync(STATE_PATH) ? STATE_PATH : undefined,
  });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', (error) => failures.push(`pageerror: ${String(error).slice(0, 200)}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failures.push(`http${response.status()}: ${response.url().slice(0, 140)}`);
  });

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(5000);
  const ids = await pickRecordIds(page);
  console.log('RECORD_IDS', JSON.stringify(ids));

  const results = [];

  for (const [objectName, recordId] of [
    ['person', ids.personId],
    ['company', ids.companyId],
  ]) {
    if (recordId === null) {
      results.push({ objectName, skipped: 'no record' });
      continue;
    }

    await page.goto(`${BASE}/object/${objectName}/${recordId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(7000);

    const tabRow = await tabRowOrder(page);
    const register = await activateTab(page);

    let menuItems = null;
    if (register !== null && register.rowCount > 0) {
      for (const frame of page.frames()) {
        let opened = null;
        try {
          opened = await frame.evaluate(() => {
            const trigger = document.querySelector('.ad-row .fs-menu-trigger');
            if (trigger === null) return null;
            trigger.click();
            return true;
          });
        } catch {
          opened = null;
        }
        if (opened === true) {
          await page.waitForTimeout(900);
          menuItems = await frame.evaluate(() =>
            [...document.querySelectorAll('.fs-menu [role="menuitem"]')].map((node) => ({
              label: (node.innerText || '').trim(),
              disabled: node.disabled === true,
            })),
          );
          await page.screenshot({
            path: path.join(OUT_DIR, `accounting-documents-${objectName}-menu.png`),
          });
          // The first row is the one this script opened, so its boundary owns the
          // open menu; the host dismisses outside presses through this same button.
          await frame.evaluate(() => {
            document
              .querySelector('.ad-row [data-row-menu-dismiss="true"]')
              ?.click();
          });
          await page.waitForTimeout(400);
          break;
        }
      }
    }

    await page.screenshot({
      path: path.join(OUT_DIR, `accounting-documents-${objectName}.png`),
    });

    // Reload: the tab must come back and the register must remount.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
    const registerAfterReload = await activateTab(page);

    // Mobile: the table must stack instead of squeezing nine columns.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    const registerMobile = await activateTab(page);
    let mobile = null;
    if (registerMobile !== null) {
      for (const frame of page.frames()) {
        try {
          mobile = await frame.evaluate(() => {
            const root = document.querySelector('.ad-root');
            if (root === null) return null;
            const head = root.querySelector('.ad-head');
            const row = root.querySelector('.ad-row');
            return {
              headDisplay: head ? getComputedStyle(head).display : null,
              rowTemplate: row ? getComputedStyle(row).gridTemplateColumns : null,
            };
          });
        } catch {
          mobile = null;
        }
        if (mobile !== null) break;
      }
    }
    await page.screenshot({
      path: path.join(OUT_DIR, `accounting-documents-${objectName}-mobile.png`),
    });
    await page.setViewportSize({ width: 1600, height: 1000 });

    results.push({
      objectName,
      recordId,
      tabRow,
      tabPresent: tabRow.includes(TAB_LABEL),
      register,
      menuItems,
      registerAfterReloadFound: registerAfterReload !== null,
      mobile,
    });
  }

  const report = { ids, results, failures: failures.slice(0, 20) };
  fs.writeFileSync(
    path.join(OUT_DIR, 'accounting-documents-report.json'),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

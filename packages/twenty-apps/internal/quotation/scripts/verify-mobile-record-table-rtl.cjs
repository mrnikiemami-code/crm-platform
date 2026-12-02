// Verifies the native record table keeps the label identifier column legible and
// pinned in both document directions, on a phone and on a desktop viewport.
// Fails when the name slides out of the viewport, when the header and the body
// cells disagree, or when the column stops being pinned while the table scrolls
// horizontally.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL =
  process.env.TWENTY_BASE_URL ?? 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH =
  process.env.TWENTY_STORAGE_STATE ??
  path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts');

const OBJECTS = [
  { name: 'companies', path: '/objects/companies' },
  { name: 'people', path: '/objects/people' },
];

const DIRECTIONS = ['rtl', 'ltr'];

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844, isMobile: true },
  { name: 'desktop', width: 1440, height: 900, isMobile: false },
];

const MIN_VISIBLE_PINNED_PX = 40;

const measure = (page) =>
  page.evaluate(() => {
    const round = (value) => Math.round(value * 10) / 10;

    const visibleWidth = (rect) =>
      round(
        Math.max(
          0,
          Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0),
        ),
      );

    const box = (node) => {
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return {
        x: round(rect.x),
        right: round(rect.right),
        width: round(rect.width),
        visibleWidth: visibleWidth(rect),
      };
    };

    const scrollWrapper = document.querySelector('.scroll-wrapper-x-enabled');
    const headerCell = document.querySelector(
      '.header-cell.record-table-column-field-0',
    );
    const nameCell = document.querySelector(
      '.table-cell-0-0, .table-cell.record-table-column-field-0',
    );
    const nameChip = nameCell?.querySelector('.record-table-cell-display');

    return {
      documentDirection: getComputedStyle(document.documentElement).direction,
      viewportWidth: window.innerWidth,
      scrollLeft: scrollWrapper?.scrollLeft ?? null,
      headerCell: box(headerCell),
      nameCell: box(nameCell),
      nameChip: box(nameChip),
      nameText: (nameCell?.innerText ?? '')
        .trim()
        .replace(/\n/g, ' ')
        .slice(0, 40),
    };
  });

const scrollTableTo = (page, scrollLeft) =>
  page.evaluate((nextScrollLeft) => {
    const scrollWrapper = document.querySelector('.scroll-wrapper-x-enabled');
    if (!scrollWrapper) return null;
    scrollWrapper.scrollLeft = nextScrollLeft;
    return scrollWrapper.scrollLeft;
  }, scrollLeft);

const forceDirection = (page, direction) =>
  page.evaluate((nextDirection) => {
    document.documentElement.dir = nextDirection;
  }, direction);

const readDirection = (page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).direction);

(async () => {
  if (!fs.existsSync(STATE_PATH)) {
    console.error(`VERIFY_FAIL missing storage state at ${STATE_PATH}`);
    process.exit(1);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const failures = [];
  const pass = (check, detail) => console.log(`PASS ${check} :: ${detail}`);
  const fail = (check, detail) => {
    failures.push(`${check} :: ${detail}`);
    console.log(`FAIL ${check} :: ${detail}`);
  };

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });

  for (const direction of DIRECTIONS) {
    for (const viewport of VIEWPORTS) {
      for (const object of OBJECTS) {
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          locale: direction === 'rtl' ? 'fa-IR' : 'en-US',
          isMobile: viewport.isMobile,
          hasTouch: viewport.isMobile,
          storageState: STATE_PATH,
        });

        const page = await context.newPage();
        const label = `${object.name}/${direction}/${viewport.name}`;

        try {
          await page.goto(`${BASE_URL}${object.path}`, {
            waitUntil: 'domcontentloaded',
            timeout: 90000,
          });

          await forceDirection(page, direction);
          await page.waitForTimeout(7000);

          if ((await readDirection(page)) !== direction) {
            await forceDirection(page, direction);
            await page.waitForTimeout(1200);
          }

          const atStart = await measure(page);

          if (atStart.documentDirection !== direction) {
            fail(
              `${label} direction`,
              `expected ${direction}, got ${atStart.documentDirection}`,
            );
          }

          if (
            !atStart.nameChip ||
            atStart.nameChip.visibleWidth < MIN_VISIBLE_PINNED_PX ||
            !atStart.nameCell ||
            atStart.nameCell.visibleWidth < MIN_VISIBLE_PINNED_PX
          ) {
            fail(
              `${label} name visible at rest`,
              `cell ${JSON.stringify(atStart.nameCell)} chip ${JSON.stringify(
                atStart.nameChip,
              )} at viewport ${atStart.viewportWidth}`,
            );
          } else {
            pass(
              `${label} name visible at rest`,
              `cell ${atStart.nameCell.visibleWidth}px, chip ${atStart.nameChip.visibleWidth}px of "${atStart.nameText}"`,
            );
          }

          await page.screenshot({
            path: path.join(
              OUT_DIR,
              `record-table-${object.name}-${direction}-${viewport.name}-rest.png`,
            ),
          });

          if (
            atStart.headerCell &&
            Math.abs(atStart.headerCell.x - atStart.nameCell.x) > 2
          ) {
            fail(
              `${label} header aligned with body`,
              `header x=${atStart.headerCell.x}, body x=${atStart.nameCell.x}`,
            );
          } else {
            pass(`${label} header aligned with body`, `x=${atStart.nameCell.x}`);
          }

          const scrollTargets =
            direction === 'rtl' ? [-120, -260, -420] : [120, 260, 420];

          for (const scrollTarget of scrollTargets) {
            const applied = await scrollTableTo(page, scrollTarget);
            await page.waitForTimeout(450);

            const scrolled = await measure(page);

            const isFrozenColumnStillOnScreen =
              scrolled.nameCell &&
              scrolled.nameCell.visibleWidth >= MIN_VISIBLE_PINNED_PX;

            if (!isFrozenColumnStillOnScreen) {
              fail(
                `${label} name pinned while scrolled ${applied}`,
                `cell ${JSON.stringify(scrolled.nameCell)}`,
              );
            } else {
              pass(
                `${label} name pinned while scrolled ${applied}`,
                `cell ${scrolled.nameCell.visibleWidth}px, chip ${scrolled.nameChip?.visibleWidth}px`,
              );
            }
          }
        } finally {
          await context.close();
        }
      }
    }
  }

  await browser.close();

  console.log(
    `\nSUMMARY ${failures.length === 0 ? 'PASS' : 'FAIL'} :: ${
      failures.length
    } failing assertion(s)`,
  );

  if (failures.length > 0) {
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
  }
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

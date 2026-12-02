// Sweeps the other native object index views on a phone to confirm the frozen
// name column is visible everywhere, not only on Companies and People.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL =
  process.env.TWENTY_BASE_URL ?? 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');

const OBJECT_PATHS = [
  '/objects/opportunities',
  '/objects/tasks',
  '/objects/notes',
  '/objects/companies',
  '/objects/people',
];

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const failures = [];

  for (const objectPath of OBJECT_PATHS) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'fa-IR',
      isMobile: true,
      hasTouch: true,
      storageState: STATE_PATH,
    });

    const page = await context.newPage();

    try {
      await page.goto(`${BASE_URL}${objectPath}`, {
        waitUntil: 'domcontentloaded',
        timeout: 90000,
      });
      await page.waitForTimeout(7000);

      const result = await page.evaluate(() => {
        const cell =
          document.querySelector('.table-cell-0-0') ??
          document.querySelector('.table-cell.record-table-column-field-0');
        const chip = cell?.querySelector('.record-table-cell-display');

        const visible = (node) => {
          if (!node) return 0;
          const rect = node.getBoundingClientRect();
          return Math.round(
            Math.max(
              0,
              Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0),
            ),
          );
        };

        return {
          cellVisible: visible(cell),
          chipVisible: visible(chip),
          text: (cell?.innerText ?? '').trim().replace(/\n/g, ' ').slice(0, 24),
          rowCount: document.querySelectorAll(
            '.table-cell.record-table-column-field-0',
          ).length,
        };
      });

      if (result.rowCount === 0) {
        console.log(`${objectPath} :: SKIP (empty table, no records to render)`);
        continue;
      }

      const ok = result.cellVisible >= 40 && result.chipVisible >= 40;

      console.log(
        `${ok ? 'PASS' : 'FAIL'} ${objectPath} :: cell ${result.cellVisible}px, chip ${result.chipVisible}px, ${result.rowCount} rows, "${result.text}"`,
      );

      if (!ok) failures.push(objectPath);
    } finally {
      await context.close();
    }
  }

  await browser.close();

  console.log(`\nSUMMARY ${failures.length === 0 ? 'PASS' : 'FAIL'}`);
  if (failures.length > 0) process.exit(1);
})().catch((error) => {
  console.error('SWEEP_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

// Opens catalog listbox headed and holds it for desktop thumb drag.
// Writes live snaps to r01-scrollbar-drag-live.json while waiting.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE =
  process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-pilot-a-auth.json');
const PERSON_ID =
  process.env.CRM129_T01_TEST_PERSON_ID || '2da25004-f99c-4202-a6c3-6d94c170bebb';
const OUT_DIR = path.resolve(__dirname);
const LIVE = path.join(OUT_DIR, 'r01-scrollbar-drag-live.json');
const DONE = path.join(OUT_DIR, 'r01-scrollbar-drag-done.flag');
const FORM = '.qd-form';

const openAccountingDocumentsTab = async (page) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const target = await page.evaluate(() => {
      const candidates = [...document.querySelectorAll('a')]
        .map((el) => {
          if ((el.innerText || '').trim() !== 'اسناد حسابداری') return null;
          const href = el.getAttribute('href') || '';
          const rect = el.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return null;
          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, href, top: rect.top };
        })
        .filter(Boolean);
      candidates.sort(
        (a, b) => (a.href.includes('#') ? 0 : 10) + a.top - ((b.href.includes('#') ? 0 : 10) + b.top),
      );
      return candidates[0];
    });
    if (target) {
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(3000);
      if (await page.locator('.ad-root').count()) return;
    }
    await page.waitForTimeout(400);
  }
  throw new Error('no tab');
};

const clickReal = async (page, locator) => {
  await locator.waitFor({ state: 'visible', timeout: 25000 });
  await locator.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const snap = async (page) =>
  page.evaluate(() => {
    const node = document.querySelector('.qd-form [role="listbox"]');
    if (!node) return { open: false };
    const rect = node.getBoundingClientRect();
    const sb = Math.max(0, node.offsetWidth - node.clientWidth);
    return {
      open: true,
      options: node.querySelectorAll('[role="option"]').length,
      scrollTop: node.scrollTop,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      sb,
      rtl: getComputedStyle(node).direction === 'rtl',
      viewport: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      screen: {
        screenX: window.screenX,
        screenY: window.screenY,
        outerWidth: window.outerWidth,
        outerHeight: window.outerHeight,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
      },
    };
  });

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(DONE, { force: true });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.resolve(OUT_DIR, '../../../..'),
    encoding: 'utf8',
  }).trim();

  const browser = await chromium.launch({
    headless: false,
    channel: 'msedge',
    args: ['--window-position=40,40', '--window-size=1400,900'],
  });
  const context = await browser.newContext({
    storageState: STATE,
    locale: 'fa-IR',
    viewport: { width: 1360, height: 820 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(4500);
  await openAccountingDocumentsTab(page);
  await clickReal(page, page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  await page.locator(FORM).first().waitFor({ state: 'attached', timeout: 45000 });
  await page.waitForTimeout(1000);

  const form = page.locator(FORM).first();
  await clickReal(page, form.locator('.qd-line-card').first().getByRole('combobox').first());
  await page.locator(`${FORM} [role="listbox"]`).first().waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(1000);

  let before = await snap(page);
  for (let i = 0; i < 15 && (!before.open || before.options < 100); i += 1) {
    await page.waitForTimeout(400);
    before = await snap(page);
  }

  fs.writeFileSync(
    LIVE,
    JSON.stringify({ phase: 'ready', head, before, at: new Date().toISOString() }, null, 2),
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'r01-scrollbar-drag-before.png'), fullPage: false });

  // Hold open for desktop drag (owner/computer-use). Poll until DONE flag or timeout.
  const deadline = Date.now() + 90_000;
  let after = before;
  while (Date.now() < deadline) {
    if (fs.existsSync(DONE)) break;
    after = await snap(page);
    fs.writeFileSync(
      LIVE,
      JSON.stringify({ phase: 'waiting', head, before, after, at: new Date().toISOString() }, null, 2),
    );
    if (after.open && after.options >= 200 && after.scrollTop > 0) break;
    await page.waitForTimeout(1000);
  }

  after = await snap(page);
  await page.screenshot({ path: path.join(OUT_DIR, 'r01-scrollbar-drag.png'), fullPage: false });
  const pass = before.options >= 100 && after.options >= 200 && after.scrollTop > before.scrollTop;
  const summary = {
    finishedAt: new Date().toISOString(),
    head,
    pass,
    before,
    after,
    note: 'desktop/native thumb drag window; no wheel/load-more/JS scroll in harness',
  };
  fs.writeFileSync(path.join(OUT_DIR, 'r01-scrollbar-drag-results.json'), JSON.stringify(summary, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'SCROLLBAR-DRAG-TEST-RESULTS.md'),
    [
      '# R01 scrollbar thumb drag',
      '',
      `- HEAD: \`${head}\``,
      `- Result: ${pass ? 'PASS' : 'FAIL'}`,
      `- Before: options=${before.options}, scrollTop=${before.scrollTop}`,
      `- After: options=${after.options}, scrollTop=${after.scrollTop}`,
      '',
    ].join('\n'),
  );
  console.log(`${pass ? 'PASS' : 'FAIL'} ${JSON.stringify({ before: { options: before.options, scrollTop: before.scrollTop }, after: { options: after.options, scrollTop: after.scrollTop } })}`);
  await browser.close();
  process.exit(pass ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});

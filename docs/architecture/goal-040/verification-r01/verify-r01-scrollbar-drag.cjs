// R01 scrollbar-only: thumb drag top→bottom must auto-append 100→200.
// No wheel. No «بارگزاری موارد بیشتر» click. No product source edits.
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
const FORM = '.qd-form';

const openAccountingDocumentsTab = async (page) => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const target = await page.evaluate(() => {
      const candidates = [...document.querySelectorAll('a, button, [role="tab"]')]
        .map((element) => {
          const text = (element.innerText || '').replace(/\s+/g, ' ').trim();
          if (text !== 'اسناد حسابداری') return null;
          const rect = element.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2 || rect.x < 0) return null;
          return {
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
            top: rect.top,
            href: element.getAttribute('href') || '',
          };
        })
        .filter(Boolean);
      candidates.sort(
        (a, b) =>
          (a.href.includes('#') ? 0 : 10) + a.top - ((b.href.includes('#') ? 0 : 10) + b.top),
      );
      return candidates[0] || null;
    });
    if (target) {
      await page.mouse.click(target.x, target.y);
      await page.waitForTimeout(3500);
      if (await page.locator('.ad-root').count()) return target;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('accounting documents tab / .ad-root not available');
};

const clickReal = async (page, locator) => {
  await locator.waitFor({ state: 'visible', timeout: 25000 });
  await locator.evaluate((node) =>
    node.scrollIntoView({ block: 'center', inline: 'center' }),
  );
  await page.waitForTimeout(120);
  const box = await locator.boundingBox();
  if (!box) throw new Error('no bounding box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
};

const ensureListboxOpen = async (page) => {
  const form = page.locator(FORM).first();
  let listbox = page.locator(`${FORM} [role="listbox"]`).first();
  if (await listbox.count()) {
    try {
      await listbox.waitFor({ state: 'visible', timeout: 3000 });
      return listbox;
    } catch {
      /* reopen */
    }
  }
  const card = form.locator('.qd-line-card').first();
  await card.scrollIntoViewIfNeeded();
  await clickReal(page, card.getByRole('combobox').first());
  listbox = page.locator(`${FORM} [role="listbox"]`).first();
  await listbox.waitFor({ state: 'visible', timeout: 20000 });
  return listbox;
};

const snapList = async (page) =>
  page.evaluate(() => {
    const node = document.querySelector('.qd-form [role="listbox"]');
    if (!node) return null;
    return {
      options: node.querySelectorAll('[role="option"]').length,
      scrollTop: node.scrollTop,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      loadMoreVisible: /بارگزاری موارد بیشتر/.test(
        node.parentElement?.innerText || node.innerText || '',
      ),
      box: (() => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      })(),
    };
  });

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: path.resolve(OUT_DIR, '../../../..'),
    encoding: 'utf8',
  }).trim();

  // Headed: native scrollbar thumb is often inert in headless Chromium/Edge.
  const browser = await chromium.launch({
    headless: false,
    channel: 'msedge',
    args: ['--window-position=0,0', '--window-size=1440,900'],
  });
  const context = await browser.newContext({
    storageState: STATE,
    locale: 'fa-IR',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/object/person/${PERSON_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  await page.waitForTimeout(5000);
  await openAccountingDocumentsTab(page);
  await clickReal(page, page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  await page.locator(FORM).first().waitFor({ state: 'attached', timeout: 45000 });
  await page.waitForTimeout(1200);

  await ensureListboxOpen(page);

  // Prefer an already-empty search; only clear if needed, then reopen listbox.
  const searchPoint = await page.evaluate(() => {
    const input = document.querySelector('.qd-form .qd-line-card input');
    if (!input) return null;
    const rect = input.getBoundingClientRect();
    return { x: rect.x + 12, y: rect.y + rect.height / 2, value: (input.value || '').trim() };
  });
  if (searchPoint?.value) {
    await page.mouse.click(searchPoint.x, searchPoint.y, { clickCount: 3 });
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(1400);
    await ensureListboxOpen(page);
  }
  await page.waitForTimeout(800);

  let before = await snapList(page);
  for (let i = 0; i < 12 && (!before || before.options < 100); i += 1) {
    await page.waitForTimeout(400);
    before = await snapList(page);
  }
  if (!before || before.options < 100) {
    throw new Error(`first page not ready: ${JSON.stringify(before)}`);
  }
  if (before.scrollTop !== 0) {
    throw new Error(`gate requires scrollTop=0 before drag, got ${before.scrollTop}`);
  }

  await page.screenshot({
    path: path.join(OUT_DIR, 'r01-scrollbar-drag-before.png'),
    fullPage: false,
  });

  // Measure real scrollbar track on the native listbox (RTL edge preferred).
  const track = await page.evaluate(() => {
    const node = document.querySelector('.qd-form [role="listbox"]');
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const rtl = style.direction === 'rtl' || document.dir === 'rtl';
    const sb = Math.max(0, node.offsetWidth - node.clientWidth);
    const trackWidth = Math.max(sb, 12);
    const x = rtl ? rect.x + trackWidth / 2 : rect.x + rect.width - trackWidth / 2;
    // Thumb sits near the top of the track at scrollTop=0.
    const thumbH = Math.max(24, (node.clientHeight * node.clientHeight) / node.scrollHeight);
    return {
      rtl,
      sb,
      trackWidth,
      x,
      thumbStartY: rect.y + Math.min(18, thumbH / 2),
      thumbEndY: rect.y + rect.height - 10,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    };
  });
  if (!track) throw new Error('scrollbar track missing');

  // Drag only the native thumb top → bottom. No wheel / load-more / JS scrollTop.
  await page.mouse.move(track.x, track.thumbStartY);
  await page.waitForTimeout(150);
  await page.mouse.down();
  await page.mouse.move(track.x, track.thumbEndY, { steps: 40 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(2800);

  let afterDrag = (await snapList(page)) || before;
  // Wait for append if scroll moved but page not yet merged.
  for (let i = 0; i < 10 && afterDrag.options < 200 && afterDrag.scrollTop > 0; i += 1) {
    await page.waitForTimeout(500);
    afterDrag = (await snapList(page)) || afterDrag;
  }

  const usedGutter = track.rtl ? 'rtl-left' : 'ltr-right';

  await page.screenshot({
    path: path.join(OUT_DIR, 'r01-scrollbar-drag.png'),
    fullPage: false,
  });

  const pass =
    before.options >= 100 &&
    afterDrag.options >= 200 &&
    afterDrag.scrollTop > before.scrollTop;

  const summary = {
    finishedAt: new Date().toISOString(),
    head,
    pass,
    usedGutter,
    track,
    before,
    afterDrag,
    note: 'headed native thumb drag only; no wheel; no load-more; no JS scrollTop',
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'r01-scrollbar-drag-results.json'),
    JSON.stringify(summary, null, 2),
  );
  fs.writeFileSync(
    path.join(OUT_DIR, 'SCROLLBAR-DRAG-TEST-RESULTS.md'),
    [
      '# R01 scrollbar thumb drag',
      '',
      `- HEAD: \`${head}\``,
      `- Finished: ${summary.finishedAt}`,
      `- Result: ${pass ? 'PASS' : 'FAIL'}`,
      `- Gutter: ${usedGutter}`,
      `- Before: options=${before.options}, scrollTop=${before.scrollTop}, scrollHeight=${before.scrollHeight}`,
      `- After drag: options=${afterDrag.options}, scrollTop=${afterDrag.scrollTop}, scrollHeight=${afterDrag.scrollHeight}`,
      `- Constraint: no wheel, no load-more button`,
      '',
    ].join('\n'),
  );

  console.log(
    `${pass ? 'PASS' : 'FAIL'} scrollbar-drag :: ${JSON.stringify({
      usedGutter,
      before: {
        options: before.options,
        scrollTop: before.scrollTop,
        scrollHeight: before.scrollHeight,
      },
      afterDrag: {
        options: afterDrag.options,
        scrollTop: afterDrag.scrollTop,
        scrollHeight: afterDrag.scrollHeight,
      },
    })}`,
  );
  await browser.close();
  process.exit(pass ? 0 : 1);
})().catch(async (error) => {
  console.error(error);
  process.exit(2);
});

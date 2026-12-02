// Real-browser acceptance for the accounting documents register on Dev :3002.
// Every V01-V08 item is asserted against the rendered surface of the actual
// Person and Company record pages, not against source. Read-only except for the
// page-size and filter interactions, which only re-query.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://glorious-aqua-whale.localhost:3002';
const STATE_PATH = path.join(os.tmpdir(), 'crm129-uat092-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'final-closure');
const TAB_LABEL = 'اسناد حسابداری';

const results = { pass: [], fail: [], info: [] };
const pass = (check, detail) => {
  results.pass.push(`${check} :: ${detail}`);
  console.log(`PASS ${check} :: ${detail}`);
};
const fail = (check, detail) => {
  results.fail.push(`${check} :: ${detail}`);
  console.log(`FAIL ${check} :: ${detail}`);
};

// The host keeps an off-screen measuring clone of the tab bar, so only a
// hit-testable tab is real.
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

const registerFrame = async (page) => {
  for (const frame of page.frames()) {
    try {
      const found = await frame.evaluate(
        () => document.querySelector('.ad-root') !== null,
      );
      if (found) return frame;
    } catch {
      // Detached or cross-origin frame; the register is never in one.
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
            const settled = await frame.evaluate(() => {
              const root = document.querySelector('.ad-root');
              return (
                root !== null &&
                (document.querySelector('.ad-row') !== null ||
                  document.querySelector('.ad-err') !== null ||
                  document.querySelector('.ad-empty') !== null)
              );
            });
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

const recordIds = async (page) =>
  page.evaluate(async () => {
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

const readSurface = (frame) =>
  frame.evaluate(() => {
    const root = document.querySelector('.ad-root');
    if (root === null) return null;
    const box = (node) => {
      if (node === null) return null;
      const rect = node.getBoundingClientRect();
      return {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    };
    const buttons = [...root.querySelectorAll('.ad-header .ad-btn')];
    const toolbar = root.querySelector('.ad-toolbar');
    const toolbarChildren = toolbar === null ? [] : [...toolbar.children];
    const heads = [...root.querySelectorAll('.ad-head > *')].map((n) =>
      (n.innerText || '').trim(),
    );
    const rows = [...root.querySelectorAll('.ad-row')];
    const firstRow = rows[0] ?? null;
    const footer = root.querySelector('.ad-footer');
    const pagination = root.querySelector('.ad-pagination');
    const pageSizeSelect = root.querySelector('.ad-page-size select');
    const currencyCells = rows.map((row) => {
      const cells = [...row.children];
      return cells[5] ? (cells[5].innerText || '').trim() : '';
    });
    const dateCells = rows.map((row) => {
      const cells = [...row.children];
      return cells[2] ? (cells[2].innerText || '').trim() : '';
    });
    const numberCells = rows.map((row) => {
      const cells = [...row.children];
      return cells[0] ? (cells[0].innerText || '').trim() : '';
    });
    const numberButtons = rows.filter((row) =>
      row.querySelector('.ad-number-btn') !== null,
    ).length;

    return {
      dir: root.getAttribute('dir'),
      hasTitle: root.querySelector('.ad-title') !== null,
      hasSubtitle: root.querySelector('.ad-subtitle') !== null,
      hasBanner: root.querySelector('.ad-banner') !== null,
      bannerText: (root.querySelector('.ad-banner')?.innerText || '').trim(),
      headerButtonCount: buttons.length,
      headerButtons: buttons.map((node) => ({
        text: (node.innerText || '').trim(),
        box: box(node),
      })),
      actionsRowWraps:
        buttons.length > 1
          ? Math.abs(buttons[0].getBoundingClientRect().top - buttons[1].getBoundingClientRect().top) > 1
          : null,
      toolbarChildren: toolbarChildren.map((node) => ({
        tag: node.tagName,
        box: box(node),
      })),
      heads,
      rowCount: rows.length,
      numberCells,
      numberButtons,
      currencyCells,
      dateCells,
      errorText: (root.querySelector('.ad-err')?.innerText || '').trim() || null,
      emptyText: (root.querySelector('.ad-empty')?.innerText || '').trim() || null,
      footerBox: box(footer),
      paginationBox: box(pagination),
      paginationJustify: pagination === null ? null : getComputedStyle(pagination).justifyContent,
      pageSizeOptions:
        pageSizeSelect === null
          ? []
          : [...pageSizeSelect.options].map((option) => option.value),
      pageSizeValue: pageSizeSelect === null ? null : pageSizeSelect.value,
      countText: (root.querySelector('.ad-count')?.innerText || '').trim(),
      overflowX: (() => {
        const scrollWidth = Math.max(
          root.scrollWidth,
          document.documentElement.scrollWidth,
        );
        const clientWidth = Math.max(
          root.clientWidth,
          document.documentElement.clientWidth,
        );
        return { scrollWidth, clientWidth };
      })(),
      actionColumn: (() => {
        const head = root.querySelector('.ad-head');
        if (head === null) return null;
        const last = head.lastElementChild;
        if (last === null) return null;
        const rect = last.getBoundingClientRect();
        return { text: (last.innerText || '').trim(), width: Math.round(rect.width) };
      })(),
      menuTrigger: firstRow === null ? null : firstRow.querySelector('.fs-menu-trigger') !== null,
    };
  });

const readMenu = (frame) =>
  frame.evaluate(() => {
    const menu = document.querySelector('.ad-root .fs-menu');
    return {
      open: menu !== null,
      items: [...document.querySelectorAll('.ad-root .fs-menu [role="menuitem"]')].map(
        (node) => ({
          label: (node.innerText || '').trim(),
          disabled: node.getAttribute('aria-disabled') === 'true' || node.disabled === true,
        }),
      ),
      dismiss: document.querySelector('.ad-root [data-ledger-menu-dismiss]') !== null,
    };
  });

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'fa-IR',
    storageState: fs.existsSync(STATE_PATH) ? STATE_PATH : undefined,
  });
  const page = await context.newPage();
  const httpErrors = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      httpErrors.push(`${response.status()} ${response.url().slice(0, 120)}`);
    }
  });

  await page.goto(`${BASE}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(4000);
  const ids = await recordIds(page);
  results.info.push(JSON.stringify(ids));

  for (const [objectName, recordId] of [
    ['person', ids.personId],
    ['company', ids.companyId],
  ]) {
    if (recordId === null) {
      fail(`${objectName}/context`, 'no record id available');
      continue;
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/object/${objectName}/${recordId}`, {
      waitUntil: 'domcontentloaded',
      timeout: 90000,
    });
    await page.waitForTimeout(6000);

    const frame = await activateTab(page);
    if (frame === null) {
      fail(`${objectName}/register`, 'register never mounted');
      continue;
    }

    const surface = await readSurface(frame);
    results.info.push(JSON.stringify({ objectName, surface: { ...surface, numberCells: surface.numberCells.slice(0, 3) } }));

    if (surface.errorText !== null) {
      fail(`${objectName}/list`, `error state: ${surface.errorText.split('\n')[0]}`);
      continue;
    }

    // V01 — one action row, no competing heading, equal button heights.
    if (surface.hasTitle || surface.hasSubtitle) {
      fail(`${objectName}/V01`, 'a title or subtitle still competes with the tab label');
    } else {
      pass(`${objectName}/V01`, 'no competing title or subtitle');
    }
    if (surface.headerButtonCount !== 2) {
      fail(`${objectName}/V01`, `expected 2 action buttons, saw ${surface.headerButtonCount}`);
    } else {
      const [first, second] = surface.headerButtons;
      const sameHeight = first.box.height === second.box.height;
      const sameRow = !surface.actionsRowWraps;
      if (sameHeight && sameRow) {
        pass(`${objectName}/V01`, `two buttons on one line, height ${first.box.height}px`);
      } else {
        fail(`${objectName}/V01`, `buttons height ${first.box.height}/${second.box.height}, wraps=${surface.actionsRowWraps}`);
      }
    }

    // V02 — one compact filter line with equal heights.
    if (surface.toolbarChildren.length !== 3) {
      fail(`${objectName}/V02`, `expected 3 controls, saw ${surface.toolbarChildren.length}`);
    } else {
      const heights = surface.toolbarChildren.map((child) => child.box.height);
      const tops = surface.toolbarChildren.map((child) => child.box.y);
      const aligned = new Set(heights).size === 1 && Math.max(...tops) - Math.min(...tops) <= 1;
      if (aligned) {
        pass(`${objectName}/V02`, `3 controls on one line, height ${heights[0]}px`);
      } else {
        fail(`${objectName}/V02`, `heights=${heights.join('/')} tops=${tops.join('/')}`);
      }
    }

    // V02 — a mouse press must not leave a ring; Tab must show one.
    const searchBox = await frame.evaluate(() => {
      const node = document.querySelector('.ad-root .ad-search');
      if (node === null) return null;
      const rect = node.getBoundingClientRect();
      return { x: rect.x + 8, y: rect.y + rect.height / 2 };
    });
    if (searchBox === null) {
      fail(`${objectName}/V02-focus`, 'search input missing');
    } else {
      await page.mouse.click(searchBox.x, searchBox.y);
      await page.waitForTimeout(200);
      const pointerOutline = await frame.evaluate(() => {
        const node = document.querySelector('.ad-root .ad-search');
        return node === null ? null : getComputedStyle(node).outlineStyle;
      });
      await page.keyboard.press('Tab');
      await page.waitForTimeout(200);
      const keyboardRingCount = await frame.evaluate(
        () => document.querySelectorAll('.ad-root :focus-visible').length,
      );
      if (pointerOutline === 'none' && keyboardRingCount >= 1) {
        pass(`${objectName}/V02-focus`, `mouse ring=${pointerOutline}, keyboard ring visible`);
      } else {
        fail(`${objectName}/V02-focus`, `mouse ring=${pointerOutline}, focus-visible=${keyboardRingCount}`);
      }
    }

    // V03 — centred footer with a bound rows-per-page choice.
    const centred =
      surface.paginationJustify === 'center' &&
      surface.paginationBox !== null &&
      Math.abs(
        surface.paginationBox.x + surface.paginationBox.width / 2 -
          (surface.footerBox.x + surface.footerBox.width / 2),
      ) <= 2;
    if (centred) {
      pass(`${objectName}/V03`, 'pagination is centred in the footer');
    } else {
      fail(`${objectName}/V03`, `justify=${surface.paginationJustify} box=${JSON.stringify(surface.paginationBox)}`);
    }
    const sizesOk =
      surface.pageSizeOptions.join(',') === '8,20,50' && surface.pageSizeValue === '8';
    if (sizesOk) {
      pass(`${objectName}/V03`, 'rows-per-page offers 8/20/50 with 8 selected');
    } else {
      fail(`${objectName}/V03`, `options=${surface.pageSizeOptions.join(',')} value=${surface.pageSizeValue}`);
    }

    // V04 — labelled, fixed action column that opens and dismisses.
    if (surface.actionColumn !== null && surface.actionColumn.text === 'عملیات' && surface.actionColumn.width >= 60) {
      pass(`${objectName}/V04`, `action header «${surface.actionColumn.text}» ${surface.actionColumn.width}px`);
    } else {
      fail(`${objectName}/V04`, `action header=${JSON.stringify(surface.actionColumn)}`);
    }

    // V05 — currency name, Jalali dates, no invented number.
    const currencyOk = surface.currencyCells.every((value) => value === 'ریال');
    if (currencyOk && surface.currencyCells.length > 0) {
      pass(`${objectName}/V05`, 'currency column reads ریال');
    } else {
      fail(`${objectName}/V05`, `currency cells=${surface.currencyCells.slice(0, 4).join('|')}`);
    }
    const jalaliOk =
      surface.dateCells.length > 0 &&
      surface.dateCells.every((value) => value === '—' || /^[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}$/.test(value));
    if (jalaliOk) {
      pass(`${objectName}/V05`, 'issue dates are Jalali');
    } else {
      fail(`${objectName}/V05`, `date cells=${surface.dateCells.slice(0, 4).join('|')}`);
    }
    const noSyntheticNumber = surface.numberCells.every((value) => !/^#\d+$/.test(value));
    if (noSyntheticNumber) {
      pass(`${objectName}/V05`, 'no synthetic row number for unnumbered documents');
    } else {
      fail(`${objectName}/V05`, `numbers=${surface.numberCells.slice(0, 4).join('|')}`);
    }

    // V06 — numbered rows open the record from a real control; unnumbered rows
    // keep the draft label and offer no navigation that would need a number.
    const numberedRows = surface.numberCells.filter(
      (value) => value !== '' && value !== 'بدون شماره' && !/^#\d+$/.test(value),
    ).length;
    if (numberedRows > 0) {
      if (surface.numberButtons === numberedRows && surface.menuTrigger === true) {
        pass(`${objectName}/V06`, `${surface.numberButtons} numbered rows are buttons, row menu present`);
      } else {
        fail(`${objectName}/V06`, `numbered=${numberedRows} buttons=${surface.numberButtons} menu=${surface.menuTrigger}`);
      }
    } else if (
      surface.numberCells.length > 0 &&
      surface.numberCells.every((value) => value === 'بدون شماره')
    ) {
      pass(`${objectName}/V06`, 'every row is unnumbered and shows the draft label');
    } else {
      fail(`${objectName}/V06`, `numbers=${surface.numberCells.slice(0, 3).join('|')} buttons=${surface.numberButtons}`);
    }

    // V08 — no demo fallback, and no fixture badge.
    if (surface.hasBanner) {
      fail(`${objectName}/V08`, `demo banner still rendered: ${surface.bannerText}`);
    } else {
      pass(`${objectName}/V08`, 'no demo banner');
    }

    // A07 — the row menu must open from a real mouse press at its own coordinates,
    // list authority-derived actions, and close on an outside press. A synthetic
    // element.click() would pass even when the trigger is clipped off-screen.
    const triggerPoint = await frame.evaluate(() => {
      const trigger = document.querySelector('.ad-row .fs-menu-trigger');
      if (trigger === null) return null;
      const rect = trigger.getBoundingClientRect();
      return {
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        insideViewport: rect.x >= 0 && rect.x + rect.width <= window.innerWidth + 1,
      };
    });
    if (triggerPoint === null) {
      fail(`${objectName}/V04-menu`, 'row menu trigger missing');
    } else if (!triggerPoint.insideViewport) {
      fail(`${objectName}/V04-menu`, `row menu trigger is clipped outside the viewport (x=${Math.round(triggerPoint.x)})`);
    } else {
      await page.mouse.click(triggerPoint.x, triggerPoint.y);
      await page.waitForTimeout(1200);
      const menu = await readMenu(frame);
      if (menu.open && menu.items.length > 0) {
        const labels = menu.items.map((item) => item.label);
        const hasRealActions = labels.some((label) => label.includes('مشاهده'));
        if (hasRealActions) {
          pass(`${objectName}/V04-menu`, `${menu.items.length} items: ${labels.slice(0, 4).join(' / ')}`);
        } else {
          fail(`${objectName}/V04-menu`, `authority never resolved: ${labels.join(' / ')}`);
        }
        await page.mouse.click(4, 300);
        await page.waitForTimeout(600);
        const closed = await readMenu(frame);
        if (!closed.open) {
          pass(`${objectName}/V04-dismiss`, 'outside click closes the menu');
        } else {
          fail(`${objectName}/V04-dismiss`, 'menu stayed open after an outside click');
        }
      } else {
        fail(`${objectName}/V04-menu`, `menu open=${menu.open} items=${menu.items.length}`);
      }
    }

    // V06 — a real press on an existing document number opens that record in the
    // record side panel; the menu item and the number share the same entry point.
    const numberPoint = await frame.evaluate(() => {
      const button = document.querySelector('.ad-row .ad-number-btn');
      if (button === null) return null;
      const rect = button.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    });
    if (numberPoint === null) {
      results.info.push(`${objectName}/V06-open :: no numbered row to open`);
    } else {
      await page.mouse.click(numberPoint.x, numberPoint.y);
      await page.waitForTimeout(2500);
      const panel = await page.evaluate(() => {
        const dialog = document.querySelector(
          '[data-testid="side-panel"], .side-panel, [role="dialog"]',
        );
        const text = document.body.innerText.slice(0, 20000);
        return {
          opened: dialog !== null || text.includes('پیش‌فاکتور'),
          hasRecordTitle: text.includes('پیش‌فاکتور'),
        };
      });
      if (panel.opened) {
        pass(`${objectName}/V06-open`, `document number opens the record panel (${panel.hasRecordTitle})`);
      } else {
        fail(`${objectName}/V06-open`, 'document number press opened no record panel');
      }
      await page.keyboard.press('Escape');
      await page.waitForTimeout(800);
    }

    // V03/V07 — the rows-per-page choice is bound to the server query. A native
    // select popup is not reachable from automation, so this drives it the way a
    // keyboard user does: focus, arrow down, Enter.
    const sizeBefore = surface.pageSizeValue;
    const rowsBefore = surface.rowCount;
    let sizeChanged = null;
    try {
      await frame.locator('.ad-page-size select').focus({ timeout: 8000 });
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(300);
      await page.keyboard.press('Enter');
      sizeChanged = '20';
    } catch {
      sizeChanged = null;
    }
    if (sizeChanged === '20') {
      await page.waitForTimeout(2500);
      const afterSize = await readSurface(frame);
      const pageSizeNow = afterSize.pageSizeValue;
      // The register carries its total in the footer count, in Persian digits.
      const totalDigits = afterSize.countText
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[^0-9]/g, '');
      const total = totalDigits === '' ? null : Number(totalDigits);
      const expectedRows = total === null ? null : Math.min(total, 20);
      if (pageSizeNow === '20' && expectedRows !== null && afterSize.rowCount === expectedRows) {
        pass(`${objectName}/V03-bind`, `page size ${sizeBefore}→20 applied, ${afterSize.rowCount}/${total} rows shown`);
      } else {
        fail(`${objectName}/V03-bind`, `value=${pageSizeNow} rows=${afterSize.rowCount} expected=${expectedRows} count=${afterSize.countText}`);
      }
    } else {
      fail(`${objectName}/V03-bind`, `page-size select not found or refused (${sizeChanged})`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    const mobileFrame = (await registerFrame(page)) ?? frame;
    const mobile = await readSurface(mobileFrame);
    if (mobile === null) {
      fail(`${objectName}/V07-mobile`, 'register disappeared at 390px');
    } else {
      const noOverflow = mobile.overflowX.scrollWidth <= mobile.overflowX.clientWidth + 1;
      if (noOverflow) {
        pass(`${objectName}/V07-mobile`, `no horizontal overflow (${mobile.overflowX.scrollWidth}/${mobile.overflowX.clientWidth})`);
      } else {
        fail(`${objectName}/V07-mobile`, `overflow ${mobile.overflowX.scrollWidth} > ${mobile.overflowX.clientWidth}`);
      }
      const stacked = await mobileFrame.evaluate(() => {
        const head = document.querySelector('.ad-head');
        return head === null ? null : getComputedStyle(head).display;
      });
      if (stacked === 'none') {
        pass(`${objectName}/V07-mobile`, 'column header hidden and rows stack');
      } else {
        fail(`${objectName}/V07-mobile`, `header display=${stacked}`);
      }
    }
    await page.screenshot({
      path: path.join(OUT_DIR, `${objectName}-mobile.png`),
      fullPage: false,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(1200);

    // V07 desktop — no overflow at 1440 either.
    const desktop = await readSurface(frame);
    if (desktop !== null && desktop.overflowX.scrollWidth <= desktop.overflowX.clientWidth + 1) {
      pass(`${objectName}/V07-desktop`, `no horizontal overflow (${desktop.overflowX.scrollWidth}/${desktop.overflowX.clientWidth})`);
    } else if (desktop !== null) {
      fail(`${objectName}/V07-desktop`, `overflow ${desktop.overflowX.scrollWidth} > ${desktop.overflowX.clientWidth}`);
    }
    await page.screenshot({
      path: path.join(OUT_DIR, `${objectName}-desktop.png`),
      fullPage: false,
    });

    // A06 — reload keeps the tab and the register.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(6000);
    const afterReload = await activateTab(page);
    if (afterReload !== null) {
      pass(`${objectName}/V07-reload`, 'register returns after reload');
    } else {
      fail(`${objectName}/V07-reload`, 'register missing after reload');
    }
  }

  if (httpErrors.length > 0) {
    results.info.push(`http errors: ${httpErrors.slice(0, 5).join(' ; ')}`);
  }

  fs.writeFileSync(
    path.join(OUT_DIR, 'v-closure-report.json'),
    JSON.stringify(results, null, 2),
  );

  console.log(`\nSUMMARY pass=${results.pass.length} fail=${results.fail.length}`);
  await browser.close();
  process.exit(results.fail.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('VERIFY_FAIL', String(error).split('\n')[0]);
  process.exit(1);
});

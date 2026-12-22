#!/usr/bin/env node
// EPI POC browser proof on the :3001 Vite host with fixture users only: four
// isolated sessions, the shared team record, and a real client CSV download.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const { EVIDENCE_DIR, loadLedger, loadSecrets, psql, gqlOrThrow, mintAdmin, WORKSPACE_SCHEMA } = require('./epi-poc-lib.cjs');

const FRONT = process.env.EPI_POC_FRONT_URL || 'http://localhost:3001';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

const recordIdByName = (name) => psql(`select id from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where name = '${name}' and "deletedAt" is null;`);
const scopeCount = (scopeId) => Number(psql(`select count(*) from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where "scopeId" = '${scopeId}' and "deletedAt" is null;`));
const toNumber = (text) => Number([...(text ?? '')].map((character) => (PERSIAN_DIGITS.includes(character) ? PERSIAN_DIGITS.indexOf(character) : character)).join('').replace(/[^0-9]/g, ''));

const login = async (browser, email, password) => {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();

  await page.goto(`${FRONT}/welcome`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const emailInput = page.locator('input[type="email"], input[autocomplete="email"], input[name="email"], input[placeholder="ایمیل"]').first();
  await emailInput.waitFor({ state: 'visible', timeout: 60000 });
  await emailInput.fill(email);
  await page.getByRole('button', { name: /Continue|ادامه/ }).first().click();

  const passwordInput = page.locator('input[type="password"]').first();
  await passwordInput.waitFor({ state: 'visible', timeout: 30000 });
  await passwordInput.fill(password);
  await page.locator('form button[type="submit"]').last().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/welcome'), { timeout: 90000 });
  await page.waitForTimeout(2000);

  // fresh fixture members land on native onboarding steps first
  for (let step = 0; step < 4 && /\/create\/|\/invite-team|\/sync\//.test(new URL(page.url()).pathname); step += 1) {
    const pathname = new URL(page.url()).pathname;

    if (pathname.startsWith('/create/profile')) {
      await page.getByPlaceholder('Tim').fill('EPI');
      await page.getByPlaceholder('Apple').fill(email.split('@')[0].split('.').pop());
    }

    const skip = page.getByRole('button', { name: /Skip|رد شدن|بعدا|بعداً/ });
    const next = (await skip.count()) > 0 ? skip.first() : page.getByRole('button', { name: /Continue|ادامه/ }).last();

    await next.click();
    await page.waitForURL((url) => url.pathname !== pathname, { timeout: 30000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
  }

  return { context, page };
};

const visibleRecordNames = (page) =>
  page.evaluate(() => [...new Set((document.body.innerText.match(/EPI-[TE]-\d{4}/g) ?? []))]);

const openTable = async (page) => {
  await page.goto(`${FRONT}/objects/epiWorkRecords`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /All EPI Work Records/.test(document.body.innerText), null, { timeout: 60000 });
  await page.waitForTimeout(3000);

  const header = await page.evaluate(() => [...document.querySelectorAll('button, [role="button"]')].map((element) => element.innerText).find((text) => /All EPI Work Records/.test(text ?? '')));

  return { headerCount: toNumber(header?.split('·')[1]), names: await visibleRecordNames(page) };
};

const openRecord = async (page, recordId, name) => {
  await page.goto(`${FRONT}/object/epiWorkRecord/${recordId}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction((expected) => document.body.innerText.includes(expected), name, { timeout: 30000 }).catch(() => undefined);
  await page.waitForTimeout(2500);
};

const progressNoteCell = (page) => page.locator('[id^="fields-"][id$="-progressNote"]').first();

const editProgressNote = async (page, value) => {
  const cell = progressNoteCell(page);

  await cell.waitFor({ state: 'visible', timeout: 30000 });
  // the inline cell only enters edit mode after a hover on its display text
  const box = await cell.locator('div').last().boundingBox();

  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.waitForTimeout(300);
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  await page.waitForTimeout(1200);
  await page.keyboard.press('Control+A');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
};

const exportCsv = async (page) => {
  await openTable(page);
  await page.getByRole('button', { name: 'منوی دستور' }).first().click();
  await page.waitForTimeout(1500);
  const exportItem = page.getByText(/خروجی|Export/).first();

  if ((await exportItem.count()) === 0) {
    await page.screenshot({ path: path.join(EVIDENCE_DIR, 'ui-tehran-export-missing.png') });

    return { available: false };
  }

  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), exportItem.click()]);
  const filePath = path.join(os.tmpdir(), `epi-export-${Date.now()}.csv`);

  await download.saveAs(filePath);
  const lines = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const rows = lines.slice(1);
  const summary = {
    available: true,
    suggestedFilename: download.suggestedFilename(),
    header: lines[0]?.slice(0, 200),
    rows: rows.length,
    tehranRows: rows.filter((line) => /EPI-T-\d{4}/.test(line)).length,
    esfahanRows: rows.filter((line) => /EPI-E-\d{4}|Esfahan/.test(line)).length,
    secretNoteColumn: /secret/i.test(lines[0] ?? ''),
  };

  fs.rmSync(filePath);

  return summary;
};

const main = async () => {
  const ledger = loadLedger();
  const secrets = loadSecrets();
  const admin = await mintAdmin();
  const TEHRAN = scopeCount(ledger.registry.tehran.id);
  const ESFAHAN = scopeCount(ledger.registry.esfahan.id);
  const tehranShared = recordIdByName('EPI-T-0020');
  const esfahanRecord = recordIdByName('EPI-E-0001');
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const results = {};
  const checks = [];
  const check = (name, passed, details) => checks.push({ name, passed: Boolean(passed), details });

  try {
    for (const [userKey, expected, ownPrefix, otherPrefix] of [
      ['tehran', TEHRAN, 'EPI-T-', 'EPI-E-'],
      ['tehranB', TEHRAN, 'EPI-T-', 'EPI-E-'],
      ['esfahan', ESFAHAN, 'EPI-E-', 'EPI-T-'],
      ['supervisor', TEHRAN + ESFAHAN, null, null],
    ]) {
      const { context, page } = await login(browser, secrets.users[userKey].email, secrets.users[userKey].password);
      const table = await openTable(page);

      await page.screenshot({ path: path.join(EVIDENCE_DIR, `ui-${userKey}-table.png`) });
      results[userKey] = { headerCount: table.headerCount, expected, visibleNames: table.names.length, own: ownPrefix ? table.names.filter((name) => name.startsWith(ownPrefix)).length : null, other: otherPrefix ? table.names.filter((name) => name.startsWith(otherPrefix)).length : null };
      check(`ui.${userKey}.table-count-matches-sql-scope`, table.headerCount === expected && (ownPrefix === null || (results[userKey].own > 0 && results[userKey].other === 0)), results[userKey]);

      if (userKey === 'tehranB' || userKey === 'tehran') {
        await page.goto(`${FRONT}/object/epiWorkRecord/${tehranShared}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => /EPI-T-0020/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => undefined);
        const sharedVisible = (await visibleRecordNames(page)).includes('EPI-T-0020');

        await page.screenshot({ path: path.join(EVIDENCE_DIR, `ui-${userKey}-shared-record.png`) });
        check(`ui.${userKey}.team-record-opens`, sharedVisible, { record: 'EPI-T-0020' });

        await page.goto(`${FRONT}/object/epiWorkRecord/${esfahanRecord}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(5000);
        const otherNames = await visibleRecordNames(page);

        await page.screenshot({ path: path.join(EVIDENCE_DIR, `ui-${userKey}-other-record.png`) });
        check(`ui.${userKey}.other-scope-record-url-not-rendered`, !otherNames.includes('EPI-E-0001'), { otherNames });
      }

      if (userKey === 'esfahan') {
        await openRecord(page, tehranShared, 'EPI-T-0020');
        const tehranNames = await visibleRecordNames(page);
        const noteBefore = psql(`select coalesce("progressNote", '') || '|' || "updatedAt" from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where id = '${tehranShared}';`);
        const editAttempt = await editProgressNote(page, `EPI-UI esfahan ${Date.now()}`).then(() => 'attempted', (error) => String(error).split('\n')[0].slice(0, 120));
        const noteAfter = psql(`select coalesce("progressNote", '') || '|' || "updatedAt" from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where id = '${tehranShared}';`);

        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'ui-esfahan-tehran-record-url.png') });
        check('ui.esfahan.tehran-record-url-not-rendered-and-edit-not-persisted', !tehranNames.includes('EPI-T-0020') && noteAfter === noteBefore, { tehranNames, editAttempt, unchanged: noteAfter === noteBefore });
      }

      await context.close();
    }

    // two concurrent sessions of the same team edit the assigned record inline
    const rowState = () => {
      const [progressNote, assigneeId, scopeId, updatedBy] = psql(`select coalesce("progressNote", '') || '|' || "assigneeId" || '|' || "scopeId" || '|' || "updatedByWorkspaceMemberId" from ${WORKSPACE_SCHEMA}."_epiWorkRecord" where id = '${tehranShared}';`).split('|');

      return { progressNote, assigneeId, scopeId, updatedBy };
    };
    const members = { tehran: ledger.users.tehran.workspaceMemberId, tehranB: ledger.users.tehranB.workspaceMemberId };
    const stamp = Date.now();
    const noteByB = `EPI-UI ${stamp} B called customer`;
    const noteByA = `EPI-UI ${stamp} A booked visit`;
    const sessionA = await login(browser, secrets.users.tehran.email, secrets.users.tehran.password);
    const sessionB = await login(browser, secrets.users.tehranB.email, secrets.users.tehranB.password);

    try {
      await openRecord(sessionA.page, tehranShared, 'EPI-T-0020');
      await openRecord(sessionB.page, tehranShared, 'EPI-T-0020');
      await editProgressNote(sessionB.page, noteByB);
      const afterB = rowState();

      await openRecord(sessionA.page, tehranShared, noteByB);
      const aSeesB = (await progressNoteCell(sessionA.page).innerText()).includes(noteByB);

      await sessionA.page.screenshot({ path: path.join(EVIDENCE_DIR, 'ui-team-a-sees-b.png') });
      await editProgressNote(sessionA.page, noteByA);
      const afterA = rowState();

      await openRecord(sessionB.page, tehranShared, noteByA);
      const bSeesA = (await progressNoteCell(sessionB.page).innerText()).includes(noteByA);

      await sessionB.page.screenshot({ path: path.join(EVIDENCE_DIR, 'ui-team-b-sees-a.png') });
      results.teamEdit = { mode: 'browser-inline-edit', afterB: { progressNote: afterB.progressNote, updatedByB: afterB.updatedBy === members.tehranB }, aSeesB, afterA: { progressNote: afterA.progressNote, updatedByA: afterA.updatedBy === members.tehran, assigneeUnchanged: afterA.assigneeId === members.tehran, scopeUnchanged: afterA.scopeId === ledger.registry.tehran.id }, bSeesA };
      check('ui.team.inline-edits-visible-across-sessions-sql-confirmed', afterB.progressNote === noteByB && afterB.updatedBy === members.tehranB && aSeesB && afterA.progressNote === noteByA && afterA.updatedBy === members.tehran && bSeesA && afterA.assigneeId === members.tehran && afterA.scopeId === ledger.registry.tehran.id, results.teamEdit);
    } finally {
      await sessionA.context.close();
      await sessionB.context.close();
    }

    // the export command needs the native EXPORT_CSV flag, granted to the
    // fixture role for this proof only and removed afterwards
    const withoutFlag = await login(browser, secrets.users.tehran.email, secrets.users.tehran.password);
    const exportWithoutFlag = await exportCsv(withoutFlag.page);

    await withoutFlag.context.close();
    check('ui.tehran.export-hidden-without-native-flag', exportWithoutFlag.available === false, exportWithoutFlag);

    const setFlags = (permissionFlagKeys) => gqlOrThrow(admin, `mutation($input: UpsertPermissionFlagsInput!) { upsertPermissionFlags(upsertPermissionFlagsInput: $input) { id } }`, { input: { roleId: ledger.roles.tehran.id, permissionFlagKeys } }, 'metadata');

    await setFlags(['EXPORT_CSV']);

    try {
      const withFlag = await login(browser, secrets.users.tehran.email, secrets.users.tehran.password);
      const csv = await exportCsv(withFlag.page);

      await withFlag.context.close();
      results.csv = csv;
      check('ui.tehran.real-csv-contains-only-own-scope', csv.available && csv.rows === TEHRAN && csv.esfahanRows === 0 && csv.tehranRows > 0 && !csv.secretNoteColumn, csv);
    } finally {
      await setFlags([]);
    }

    const flagsLeft = psql(`select count(*) from core."rolePermissionFlag" where "roleId" = '${ledger.roles.tehran.id}';`);

    check('ui.tehran.export-flag-removed', flagsLeft === '0', { flagsLeft });
  } finally {
    await browser.close();
  }

  const evidence = { front: FRONT, generatedAt: new Date().toISOString(), results, checks };

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'ui-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
  checks.forEach((entry) => console.log(entry.passed ? 'PASS' : 'FAIL', entry.name, JSON.stringify(entry.details).slice(0, 240)));

  if (!checks.every((entry) => entry.passed)) process.exit(1);
};

if (require.main === module) {
  main().catch((error) => {
    console.error('UI_FAIL', String(error).split('\n')[0]);
    process.exit(1);
  });
}

module.exports = { login };

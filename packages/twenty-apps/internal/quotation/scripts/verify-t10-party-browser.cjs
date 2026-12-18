// T10 browser acceptance on localhost:3001: the fourteen customer workflows on the accounting
// settings page and on native Person and Company record pages, at 1440x900 and 1280x720.
// Every critical step pairs a screenshot with the server answer and a database readback.
// The default connection is a Mock connection; its simulated vendor rows and every CRM record,
// link and operation this run creates are tracked by id and removed afterwards.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright');
const { mint } = require('./crm129-mint-user-token.cjs');

const BASE = process.env.CRM129_DEV_URL || 'http://localhost:3001';
const API = process.env.CRM129_API_URL || 'http://localhost:3002';
const ORIGIN = new URL(BASE).origin;
const ACCOUNTING_PAGE = BASE + '/page/20c28688-fc16-42f8-a231-9d5735d1b2c2';
const ADMIN_AUTH = process.env.T10_ADMIN_AUTH || path.join(os.tmpdir(), 't10-admin-auth.json');
const LIMITED_AUTH = process.env.T10_LIMITED_AUTH || path.join(os.tmpdir(), 't10-limited-auth.json');
const QUOTATION_APP = 'e7bcb5ba-01f9-57f2-80df-fb6f596ba1fb';
const schema = 'workspace_aemygqnvl0yhlv0fg3qwjt525';
const root = path.resolve(__dirname, '../../../../..');
const outDir = path.join(root, 'docs/architecture/goal-040/verification-t10/browser');
fs.mkdirSync(outDir, { recursive: true });

const VIEWPORTS = (process.env.T10_VIEWPORTS || '1440x900,1280x720').split(',').map((value) => {
  const [width, height] = value.split('x').map(Number);
  return { label: value, width, height };
});

const ONLY = process.env.T10_ONLY ? process.env.T10_ONLY.split(',') : null;

const sql = (query) =>
  execFileSync('docker', ['exec', '-i', 'twenty-db-1', 'psql', '-U', 'postgres', '-d', 'default', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: query, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
const lit = (value) => "'" + String(value).replaceAll("'", "''") + "'";
const isUuid = (value) => /^[0-9a-f-]{36}$/i.test(String(value || ''));
const fa = (value) => String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
const sha = (value) => createHash('sha256').update(value).digest('hex');
const uuidFrom = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
const stableCustomerId = (connectionId, externalPartyId) => uuidFrom(sha('quotation/accounting-customer:' + JSON.stringify([connectionId, externalPartyId])));

const rest = async (token, body) => {
  const response = await fetch(API + '/rest/quotation/actions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
  const text = await response.text();
  try { return { status: response.status, data: text ? JSON.parse(text) : {} }; } catch { return { status: response.status, data: { raw: text.slice(0, 300) } }; }
};
const graphql = async (token, query, variables) =>
  (await fetch(API + '/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ query, variables }) })).json();
const metadata = async (token, query, variables) =>
  (await fetch(API + '/metadata', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ query, variables }) })).json();

const [DEFAULT_CONNECTION, DEFAULT_ADAPTER, DEFAULT_PROFILE] = sql(`select id::text||'|'||"adapterId"||'|'||coalesce("financialSettings"->>'mockProfile','SIMPLE')
    from "${schema}"."_accountingConnection" where "isDefault"=true and "isActive"=true and "deletedAt" is null limit 1`).split('|');
assert.ok(isUuid(DEFAULT_CONNECTION) && DEFAULT_ADAPTER === 'mock', 'the default connection must be an active Mock connection');
const mockKey = `acct-mock-catalog:v1:${DEFAULT_CONNECTION}`;
const LIMITED_MEMBER = sql(`select id from "${schema}"."workspaceMember" where "userEmail"='pilot.b@local.test' and "deletedAt" is null`);
assert.ok(isUuid(LIMITED_MEMBER), 'pilot.b must be a workspace member');
const builtInDataset = () => JSON.parse(execFileSync(process.execPath,
  [path.join(root, 'node_modules/tsx/dist/cli.mjs'), '--tsconfig', 'tsconfig.json', 'scripts/dump-mock-default-dataset.ts', DEFAULT_PROFILE],
  { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
const kvRaw = () => sql(`select coalesce(value::text,'') from core."keyValuePair" where key=${lit(mockKey)} and "deletedAt" is null`);
const kvMd5 = () => sql(`select coalesce(md5(value::text),'absent') from core."keyValuePair" where key=${lit(mockKey)} and "deletedAt" is null`) || 'absent';
const vendorParties = () => { const raw = kvRaw(); return raw ? JSON.parse(raw).parties ?? [] : []; };
const timelineTargets = sql(`select string_agg(format('%I is null', column_name), ' and ') from information_schema.columns where table_schema=${lit(schema)} and table_name='timelineActivity' and column_name like 'target%Id'`);

const ownerDigests = (runStartedAt) => ({
  persons: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}".person t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  companies: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}".company t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  partyLinks: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingPartyLink" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  operations: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingSyncOperation" t where t."createdAt" < ${lit(runStartedAt)}::timestamptz`),
  connections: sql(`select md5(coalesce(string_agg(to_jsonb(t)::text, ',' order by t.id), '')) from "${schema}"."_accountingConnection" t`),
  vendor: kvMd5(),
});
const counts = () => sql(`select concat_ws('|', (select count(*) from "${schema}".person), (select count(*) from "${schema}".company),
    (select count(*) from "${schema}"."_accountingPartyLink"), (select count(*) from "${schema}"."_accountingSyncOperation"))`);
const rowMd5 = (table, id) => sql(`select coalesce(md5(to_jsonb(t)::text),'absent') from "${schema}"."${table}" t where id=${lit(id)}`) || 'absent';
const linkOf = (internalPartyId) => sql(`select coalesce(string_agg("externalPartyId"||'|'||"partyType"||'|'||"syncStatus", ','), '')
    from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(DEFAULT_CONNECTION)} and "internalPartyId"=${lit(internalPartyId)} and "deletedAt" is null`);
const linkByRemote = (externalPartyId) => sql(`select coalesce(string_agg("internalPartyId"::text||'|'||"partyType", ','), '')
    from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(DEFAULT_CONNECTION)} and "externalPartyId"=${lit(externalPartyId)} and "deletedAt" is null`);
const opsOf = (internalPartyId) => sql(`select coalesce(string_agg(kind||':'||state, ',' order by "createdAt"), '')
    from "${schema}"."_accountingSyncOperation" where "connectionId"=${lit(DEFAULT_CONNECTION)} and "internalEntityId"=${lit(internalPartyId)}`);
const personExists = (id) => sql(`select count(*) from "${schema}".person where id=${lit(id)} and "deletedAt" is null`) === '1';
const companyExists = (id) => sql(`select count(*) from "${schema}".company where id=${lit(id)} and "deletedAt" is null`) === '1';

const readFlags = async (token) => {
  const appId = sql(`select id from core.application where "universalIdentifier"=${lit(QUOTATION_APP)} and version like '0.1.%' order by "updatedAt" desc limit 1`);
  const one = await metadata(token, 'query($id: UUID!) { findOneApplication(id: $id) { applicationVariables { key value } } }', { id: appId });
  const vars = one.data?.findOneApplication?.applicationVariables || [];
  return { appId, ACCOUNTING_OUTBOUND_ENABLED: vars.find((row) => row.key === 'ACCOUNTING_OUTBOUND_ENABLED')?.value ?? null };
};
const setFlag = async (token, appId, key, value) => {
  const body = await metadata(token, 'mutation($key: String!, $value: String!, $applicationId: UUID!) { updateOneApplicationVariable(key: $key, value: $value, applicationId: $applicationId) }',
    { key, value, applicationId: appId });
  assert.equal(body.data?.updateOneApplicationVariable, true, JSON.stringify(body).slice(0, 300));
};
const refreshPartySnapshot = async (token) => {
  const result = await rest(token, { action: 'accounting-import-preview-parties-page', connectionId: DEFAULT_CONNECTION, search: '', cursor: null, pageSize: 25, refresh: true });
  assert.equal(result.data.success, true, 'party snapshot refresh failed: ' + JSON.stringify(result.data).slice(0, 200));
};
const apiRows = async (token, search) => {
  const result = await rest(token, { action: 'accounting-import-preview-parties-page', connectionId: DEFAULT_CONNECTION, search, cursor: null, pageSize: 25, refresh: false });
  assert.equal(result.data.success, true, JSON.stringify(result.data).slice(0, 200));
  return new Map(result.data.page.rows.map((row) => [row.externalPartyId, row]));
};

const runViewport = async (browser, tokens, viewport, results) => {
  const stamp = String(Date.now());
  const TAG = `T10B${stamp.slice(-6)}`;
  const seed6 = String(Number(stamp) % 1000000).padStart(6, '0');
  let seq = 0;
  const next = () => { seq += 1; assert.ok(seq < 1000); return seq; };
  const personNational = () => `8${seed6}${String(next()).padStart(3, '0')}`;
  const companyNational = () => `8${seed6}${String(next()).padStart(4, '0')}`;
  const mobile10 = () => `9${seed6}${String(next()).padStart(3, '0')}`;
  const economicCode = () => `88${seed6}${String(next()).padStart(4, '0')}`;
  let remoteSeq = 0;
  const remoteIdBase = 80000000 + (Number(stamp) % 400000) * 20;
  const nextRemoteId = () => { remoteSeq += 1; return String(remoteIdBase + remoteSeq); };
  const remotePerson = (label, overrides = {}) => {
    const id = nextRemoteId();
    return { externalPartyId: id, code: id, fullName: `${TAG} ${label}`, partyType: 'PERSON', partyTypeEvidence: 'VENDOR_EXPLICIT', firstName: TAG, lastName: label,
      nationalCode: personNational(), mobile: '0' + mobile10(), economicCode: null, remoteVersion: `t10b-${id}-v1`, ...overrides };
  };
  const remoteCompany = (label, overrides = {}) => {
    const id = nextRemoteId();
    return { externalPartyId: id, code: id, fullName: `${TAG} ${label}`, partyType: 'COMPANY', partyTypeEvidence: 'VENDOR_EXPLICIT', companyName: `${TAG} ${label}`,
      nationalCode: null, legalNationalId: companyNational(), mobile: '0' + mobile10(), economicCode: economicCode(), remoteVersion: `t10b-${id}-v1`, ...overrides };
  };

  const runStartedAt = sql('select now()::text');
  const out = { viewport: viewport.label, stamp, tag: TAG, workflows: {}, evidence: [] };
  results.push(out);
  const fixtures = { personIds: new Set(), companyIds: new Set(), remoteIds: new Set(), extraRemoteIds: new Set() };
  const admin = tokens.admin;
  const before = { digests: ownerDigests(runStartedAt), counts: counts(), flags: await readFlags(admin) };
  assert.equal(sql(`select count(*) from (select "nationalCode" from "${schema}".person union all select "nationalCode" from "${schema}".company) t where "nationalCode" like ${lit('8' + seed6 + '%')}`), '0');
  assert.equal(sql(`select count(*) from (select "phonesPrimaryPhoneNumber" p from "${schema}".person union all select "accountingMobile" from "${schema}".company) t where p like ${lit('%9' + seed6 + '___')}`), '0');

  const createPerson = async (label, { national = personNational(), phone = mobile10(), assigneeId } = {}) => {
    const body = await graphql(admin, 'mutation($data: PersonCreateInput!) { createPerson(data: $data) { id } }', { data: {
      name: { firstName: TAG, lastName: label }, nationalCode: national, phones: { primaryPhoneNumber: phone, primaryPhoneCountryCode: 'IR', primaryPhoneCallingCode: '+98' },
      ...(assigneeId ? { assigneeId } : {}) } });
    const id = body.data?.createPerson?.id;
    assert.ok(isUuid(id), 'createPerson failed: ' + JSON.stringify(body).slice(0, 300));
    fixtures.personIds.add(id);
    return { id, national, phone, label };
  };
  const createCompany = async (label, { national = companyNational(), mobile = mobile10(), economic = economicCode() } = {}) => {
    const body = await graphql(admin, 'mutation($data: CompanyCreateInput!) { createCompany(data: $data) { id } }', { data: {
      name: `${TAG} ${label}`, nationalCode: national, economicCode: economic, accountingMobile: '0' + mobile } });
    const id = body.data?.createCompany?.id;
    assert.ok(isUuid(id), 'createCompany failed: ' + JSON.stringify(body).slice(0, 300));
    fixtures.companyIds.add(id);
    return { id, national, mobile, economic, label };
  };

  const context = await browser.newContext({ storageState: ADMIN_AUTH, locale: 'fa-IR', viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error).slice(0, 200)));
  let limitedContext = null;

  const shot = async (target, workflow, name) => {
    const file = `t10b-${viewport.label}-${workflow}-${name}-${stamp}.png`;
    await target.screenshot({ path: path.join(outDir, file) }).catch(() => undefined);
    return file;
  };
  const evidence = (workflow, entry) => out.evidence.push({ workflow, ...entry });
  const assertLocal = (target = page) => assert.equal(new URL(target.url()).origin, ORIGIN, 'left localhost: ' + target.url());
  const centerClick = async (locator, target = page) => {
    await locator.waitFor({ state: 'visible', timeout: 60000 });
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await target.waitForTimeout(200);
    const box = await locator.boundingBox();
    assert.ok(box, 'no bounding box for click target');
    await target.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const waitFor = async (predicate, label, timeout = 60000, target = page) => {
    const started = Date.now();
    for (;;) {
      if (await predicate()) return;
      if (Date.now() - started > timeout) throw new Error('timeout: ' + label);
      await target.waitForTimeout(400);
    }
  };
  const workflow = async (id, fn) => {
    if (ONLY && !ONLY.some((prefix) => id.startsWith(prefix))) return;
    try { out.workflows[id] = { status: 'PASS', detail: await fn() }; console.log(`[${viewport.label}] PASS ${id}`); }
    catch (error) {
      await page.screenshot({ path: path.join(outDir, `t10b-${viewport.label}-fail-${id}-${stamp}.png`), fullPage: true }).catch(() => undefined);
      const visible = await page.locator('body').innerText().then((text) => text.slice(0, 1500)).catch(() => '');
      out.workflows[id] = { status: 'FAIL', error: String(error?.stack || error).slice(0, 1200), visible };
      console.error(`[${viewport.label}] FAIL ${id}`, String(error?.message || error).slice(0, 400));
    }
  };
  const confirmDialog = (target = page) => target.locator('[role="dialog"]').filter({ hasText: 'تأیید عملیات' }).last();
  const confirm = async (target = page) => {
    const dialog = confirmDialog(target);
    await dialog.waitFor({ state: 'visible' });
    const text = await dialog.innerText();
    await centerClick(dialog.getByRole('button', { name: 'تأیید', exact: true }).first(), target);
    await dialog.waitFor({ state: 'hidden' });
    return text;
  };

  // ---------- settings page ----------
  const openCustomers = async (search) => {
    await page.goto(ACCOUNTING_PAGE, { waitUntil: 'domcontentloaded', timeout: 120000 });
    assertLocal();
    const tab = page.locator('.acct-rail button').filter({ hasText: 'مشتریان' }).first();
    await tab.waitFor({ state: 'visible', timeout: 90000 });
    await centerClick(tab);
    const field = page.getByPlaceholder('نام، کد ملی یا شناسه').first();
    await field.waitFor({ state: 'visible', timeout: 90000 });
    await centerClick(field);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(search, { delay: 40 });
    // A re-render while typing can reorder keystrokes; the search must run on the exact text.
    if ((await field.inputValue()) !== search) await field.fill(search);
    assert.equal(await field.inputValue(), search, 'search field text');
    await centerClick(page.getByRole('button', { name: 'جست‌وجو', exact: true }).first());
    await waitFor(async () => (await page.locator(`input[type=checkbox][aria-label^="انتخاب ${search}"]`).count()) > 0, 'customer rows for ' + search, 90000);
  };
  const rowBox = (name) => page.locator(`input[type=checkbox][aria-label="انتخاب ${name}"]`).first();
  const rowText = (name) => rowBox(name).evaluate((node) => (node.closest('[role="row"], tr') ?? node.parentElement?.parentElement)?.innerText ?? '');
  const transferButton = (count) => page.getByRole('button', { name: `انتقال انتخاب‌شده‌ها (${fa(count)})`, exact: true }).first();
  const resultPanel = () => page.locator('[role="status"][aria-label="نتیجهٔ انتقال مشتریان"]').first();

  // ---------- record pages ----------
  const openRecordCard = async (target, object, id) => {
    await target.goto(`${BASE}/object/${object}/${id}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    assertLocal(target);
    // The tab bar also renders hidden measurement copies of every tab as buttons.
    const findTab = () => target.locator('a[data-testid^="tab-"]').filter({ hasText: /^\s*اسناد حسابداری\s*$/ }).first();
    const card = target.locator('section[aria-label="ارتباط حسابداری"]').first();
    const started = Date.now();
    for (;;) {
      if (await card.isVisible().catch(() => false)) break;
      if (Date.now() - started > 120000) throw new Error('record tab not found or accounting card never mounted');
      const tab = findTab();
      // A click during the record page's first render can be dropped; keep clicking until the card mounts.
      if (await tab.isVisible().catch(() => false)) {
        await centerClick(tab, target);
        if (await card.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)) break;
        continue;
      }
      // Narrow layouts fold extra record tabs into a "+N" menu.
      const more = target.locator('button').filter({ hasText: /^\+\s*[0-9۰-۹]+$/ }).first();
      if (await more.isVisible().catch(() => false)) {
        await centerClick(more, target);
        const item = target.locator('[role="menuitem"], [role="option"], li, button').filter({ hasText: /^اسناد حسابداری$/ }).first();
        if (await item.isVisible().catch(() => false)) await centerClick(item, target);
      }
      await target.waitForTimeout(800);
    }
    await waitFor(async () => !(await card.innerText()).includes('در حال خواندن…'), 'record card status', 60000, target);
    return card;
  };

  try {
    if (before.flags.ACCOUNTING_OUTBOUND_ENABLED !== 'true') await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', 'true');

    const R = {
      person: remotePerson('NEW-PERSON'), company: remoteCompany('NEW-COMPANY'), link: remotePerson('LINK-EXISTING'), cancel: remotePerson('CANCEL'),
      dupA: remotePerson('DUP-A'), dupB: null, groupNew: remotePerson('GROUP-NEW'), groupLink: remotePerson('GROUP-LINK'), groupStale: remotePerson('GROUP-STALE'),
      existingCompany: remoteCompany('EXISTING-COMPANY'),
    };
    R.dupB = remotePerson('DUP-B', { nationalCode: R.dupA.nationalCode });
    const remoteRows = Object.values(R);
    for (const row of remoteRows) {
      fixtures.remoteIds.add(row.externalPartyId);
      fixtures.personIds.add(stableCustomerId(DEFAULT_CONNECTION, row.externalPartyId));
      fixtures.companyIds.add(stableCustomerId(DEFAULT_CONNECTION, row.externalPartyId));
    }
    const crm = {
      link: await createPerson('CRM-LINK', { national: R.link.nationalCode, phone: R.link.mobile.slice(1) }),
      groupLink: await createPerson('CRM-GROUP-LINK', { national: R.groupLink.nationalCode, phone: R.groupLink.mobile.slice(1) }),
      // The limited role reads only people assigned to it, so W12 can open this record as that member.
      outbound: await createPerson('CRM-OUTBOUND', { assigneeId: LIMITED_MEMBER }),
      existingCompany: await createCompany('CRM-EXISTING-COMPANY', { national: R.existingCompany.legalNationalId, mobile: R.existingCompany.mobile.slice(1), economic: R.existingCompany.economicCode }),
    };
    if (before.digests.vendor === 'absent') {
      const dataset = builtInDataset();
      assert.ok(!dataset.parties.some((row) => fixtures.remoteIds.has(row.externalPartyId)), 'fixture vendor id collides with the built-in dataset');
      dataset.parties = [...dataset.parties, ...remoteRows];
      sql(`insert into core."keyValuePair" (id, "workspaceId", "applicationId", key, value, type, "createdAt", "updatedAt")
           select gen_random_uuid(), "workspaceId", "applicationId", ${lit(mockKey)}, ${lit(JSON.stringify(dataset))}::jsonb, type, now(), now()
           from core."keyValuePair" where key like 'acct-mock-catalog:v1:%' limit 1`);
    } else {
      assert.ok(!vendorParties().some((row) => fixtures.remoteIds.has(row.externalPartyId)), 'fixture vendor id collides with vendor state');
      sql(`update core."keyValuePair" set value=jsonb_set(value,'{parties}',(value->'parties')||${lit(JSON.stringify(remoteRows))}::jsonb) where key=${lit(mockKey)}`);
    }
    await refreshPartySnapshot(admin);
    const vendorCount = () => vendorParties().length;

    await workflow('W01-search', async () => {
      const writes = counts();
      await openCustomers(TAG);
      const labels = await page.locator('input[type=checkbox][aria-label^="انتخاب "]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
      const rowLabels = labels.filter((label) => label !== 'انتخاب مشتریان این صفحه');
      assert.equal(rowLabels.length, remoteRows.length, 'search should list exactly the fixture customers: ' + rowLabels.join(' | '));
      assert.ok(rowLabels.every((label) => label.startsWith('انتخاب ' + TAG)), 'an owner customer matched the fixture search');
      assert.match(await rowText(R.link.fullName), /پیشنهاد اتصال به مشتری موجود/);
      assert.match(await rowText(R.person.fullName), /شخص/);
      assert.match(await rowText(R.company.fullName), /شرکت/);
      const screenshot = await shot(page, 'W01', 'search');
      const api = await apiRows(admin, TAG);
      const decisions = Object.fromEntries([...api.values()].map((row) => [row.fullName.replace(TAG + ' ', ''), row.decision]));
      assert.equal(counts(), writes, 'search wrote rows');
      evidence('W01', { screenshot, api: decisions, db: { counts: counts(), unchanged: true } });
      return { rows: rowLabels.length, decisions };
    });

    await workflow('W05-cancel', async () => {
      const writes = counts();
      const vendorBefore = kvMd5();
      await openCustomers(TAG);
      await centerClick(rowBox(R.cancel.fullName));
      await centerClick(transferButton(1));
      const dialog = confirmDialog();
      await dialog.waitFor({ state: 'visible' });
      const dialogText = await dialog.innerText();
      assert.match(dialogText, /انتقال ۱ مشتری انتخاب‌شده انجام شود؟/);
      const before = await shot(page, 'W05', 'confirm');
      await centerClick(dialog.getByRole('button', { name: /^(انصراف|لغو|Cancel)$/ }).first());
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForTimeout(2500);
      const after = await shot(page, 'W05', 'cancelled');
      assert.equal(await rowBox(R.cancel.fullName).isChecked(), true, 'selection was not kept after cancel');
      await transferButton(1).waitFor({ state: 'visible' });
      await centerClick(rowBox(R.cancel.fullName));
      await page.waitForTimeout(500);
      assert.equal(await rowBox(R.cancel.fullName).isChecked(), false, 'row could not be deselected after cancel');
      assert.equal(counts(), writes, 'cancel wrote rows');
      assert.equal(personExists(stableCustomerId(DEFAULT_CONNECTION, R.cancel.externalPartyId)), false);
      assert.equal(linkByRemote(R.cancel.externalPartyId), '');
      assert.equal(kvMd5(), vendorBefore);
      evidence('W05', { screenshots: [before, after], api: 'no request after cancel', db: { counts: counts(), link: 'none', customer: 'none' } });
      return { dialog: dialogText.slice(0, 160), writes: 0, selectionKeptAfterCancel: true, deselected: true };
    });

    await workflow('W06-refuse-conflict', async () => {
      const writes = counts();
      await openCustomers(TAG);
      for (const remote of [R.dupA, R.dupB]) {
        assert.equal(await rowBox(remote.fullName).isDisabled(), true, 'conflicting row must not be selectable');
        assert.match(await rowText(remote.fullName), /تکراری/);
      }
      await centerClick(page.getByRole('button', { name: 'دارای تعارض', exact: true }).first());
      await page.waitForTimeout(500);
      const conflictLabels = await page.locator(`input[type=checkbox][aria-label^="انتخاب ${TAG}"]`).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
      assert.deepEqual(conflictLabels.sort(), [`انتخاب ${R.dupA.fullName}`, `انتخاب ${R.dupB.fullName}`].sort());
      const reason = await rowText(R.dupA.fullName);
      const screenshot = await shot(page, 'W06', 'conflict');
      const api = await rest(admin, { action: 'accounting-import-apply-parties', connectionId: DEFAULT_CONNECTION, allowRemoteVersionUpdate: false,
        selections: [{ externalPartyId: R.dupA.externalPartyId, createNew: true }] });
      const refused = api.data.outcome?.results?.find((row) => row.externalPartyId === R.dupA.externalPartyId) ?? api.data;
      assert.notEqual(refused.status, 'CREATED_CUSTOMER', 'a duplicate identity was created');
      assert.equal(counts(), writes, 'conflict refusal wrote rows');
      evidence('W06', { screenshot, api: { status: refused.status ?? null, code: refused.code ?? null }, db: { counts: counts(), unchanged: true } });
      return { reason: reason.replace(/\s+/g, ' ').slice(0, 200), apiRefusal: refused.code ?? refused.status };
    });

    const transferOne = async (remote, workflowId, expectText) => {
      await openCustomers(TAG);
      await centerClick(rowBox(remote.fullName));
      const selected = await shot(page, workflowId, 'selected');
      await centerClick(transferButton(1));
      const dialogText = await confirm();
      await resultPanel().waitFor({ state: 'visible', timeout: 90000 });
      const resultText = await resultPanel().innerText();
      assert.match(resultText, expectText, resultText);
      const done = await shot(page, workflowId, 'result');
      return { selected, done, dialogText, resultText };
    };

    await workflow('W02-create-person', async () => {
      const ui = await transferOne(R.person, 'W02', /مشتری جدید در CRM: ۱/);
      const customerId = stableCustomerId(DEFAULT_CONNECTION, R.person.externalPartyId);
      assert.equal(personExists(customerId), true, 'Person not created');
      assert.equal(sql(`select "nationalCode" from "${schema}".person where id=${lit(customerId)}`), R.person.nationalCode);
      assert.equal(linkByRemote(R.person.externalPartyId), `${customerId}|PERSON`);
      evidence('W02', { screenshots: [ui.selected, ui.done], api: ui.resultText.replace(/\s+/g, ' '), db: { personId: customerId, link: linkByRemote(R.person.externalPartyId) } });
      return { personId: customerId, result: ui.resultText.replace(/\s+/g, ' ') };
    });

    await workflow('W03-create-company', async () => {
      const ui = await transferOne(R.company, 'W03', /مشتری جدید در CRM: ۱/);
      const customerId = stableCustomerId(DEFAULT_CONNECTION, R.company.externalPartyId);
      assert.equal(companyExists(customerId), true, 'Company not created');
      assert.equal(sql(`select "nationalCode" from "${schema}".company where id=${lit(customerId)}`), R.company.legalNationalId);
      assert.equal(linkByRemote(R.company.externalPartyId), `${customerId}|COMPANY`);
      evidence('W03', { screenshots: [ui.selected, ui.done], api: ui.resultText.replace(/\s+/g, ' '), db: { companyId: customerId, link: linkByRemote(R.company.externalPartyId) } });
      return { companyId: customerId, result: ui.resultText.replace(/\s+/g, ' ') };
    });

    await workflow('W04-link-existing', async () => {
      const crmBefore = rowMd5('person', crm.link.id);
      const ui = await transferOne(R.link, 'W04', /اتصال جدید: ۱/);
      assert.match(ui.resultText, /مشتری جدید در CRM: ۰/);
      assert.equal(linkByRemote(R.link.externalPartyId), `${crm.link.id}|PERSON`);
      assert.equal(personExists(stableCustomerId(DEFAULT_CONNECTION, R.link.externalPartyId)), false, 'a second CRM customer was created');
      assert.equal(rowMd5('person', crm.link.id), crmBefore, 'linking changed the CRM record');
      evidence('W04', { screenshots: [ui.selected, ui.done], api: ui.resultText.replace(/\s+/g, ' '), db: { link: linkByRemote(R.link.externalPartyId), crmRecordUnchanged: true } });
      return { linkedTo: crm.link.id, result: ui.resultText.replace(/\s+/g, ' ') };
    });

    await workflow('W14-group-result-reporting', async () => {
      await openCustomers(TAG);
      for (const remote of [R.groupNew, R.groupLink, R.groupStale]) await centerClick(rowBox(remote.fullName));
      const selected = await shot(page, 'W14', 'selected');
      // Between review and confirmation, a CRM record holding the same national code is
      // created and soft-deleted; the server must refuse that row and keep the others.
      const deleted = await createPerson('CRM-GROUP-DELETED', { national: R.groupStale.nationalCode });
      sql(`update "${schema}".person set "deletedAt"=now() where id=${lit(deleted.id)}`);
      await centerClick(transferButton(3));
      await confirm();
      await resultPanel().waitFor({ state: 'visible', timeout: 90000 });
      const resultText = await resultPanel().innerText();
      const done = await shot(page, 'W14', 'result');
      assert.match(resultText, /مشتری جدید در CRM: ۱/, resultText);
      assert.match(resultText, /اتصال جدید: ۲/, resultText);
      assert.match(resultText, /ردشده: ۱/, resultText);
      assert.ok(resultText.includes(R.groupStale.fullName), 'refused row is not named: ' + resultText);
      assert.equal(personExists(stableCustomerId(DEFAULT_CONNECTION, R.groupNew.externalPartyId)), true);
      assert.equal(linkByRemote(R.groupLink.externalPartyId), `${crm.groupLink.id}|PERSON`);
      assert.equal(linkByRemote(R.groupStale.externalPartyId), '', 'refused row was linked');
      assert.equal(personExists(stableCustomerId(DEFAULT_CONNECTION, R.groupStale.externalPartyId)), false, 'refused row was created');
      evidence('W14', { screenshots: [selected, done], api: resultText.replace(/\s+/g, ' '), db: {
        created: stableCustomerId(DEFAULT_CONNECTION, R.groupNew.externalPartyId), linked: linkByRemote(R.groupLink.externalPartyId), refusedRow: 'no link, no customer' } });
      return { result: resultText.replace(/\s+/g, ' ').slice(0, 400) };
    });

    await workflow('W13a-reload-persistence-settings', async () => {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openCustomers(TAG);
      for (const remote of [R.person, R.company, R.link, R.groupNew, R.groupLink]) {
        assert.match(await rowText(remote.fullName), /وصل‌شده|وصل شده/, remote.fullName + ' not shown as linked after reload');
      }
      const screenshot = await shot(page, 'W13a', 'reloaded');
      const api = await apiRows(admin, TAG);
      const linked = [R.person, R.company, R.link, R.groupNew, R.groupLink].map((remote) => api.get(remote.externalPartyId)?.decision);
      // Rows created from accounting mirror the remote exactly; rows linked to a pre-existing CRM
      // customer keep that customer's own values, so the remote reads as changed relative to it.
      assert.deepEqual(linked, ['IN_SYNC', 'IN_SYNC', 'REMOTE_CHANGED', 'IN_SYNC', 'REMOTE_CHANGED'], 'API decisions after reload: ' + linked.join(','));
      evidence('W13a', { screenshot, api: linked, db: { links: [R.person, R.company, R.link, R.groupNew, R.groupLink].map((remote) => linkByRemote(remote.externalPartyId)) } });
      return { linked: linked.length };
    });

    // Historical 29/29 "bulk.announces-eligible-count": the whole-connection transfer reads every
    // page, announces eligible and manual-review counts, and is cancelled here because executing
    // it would create CRM customers from the owner's dataset. W14 proves the shared apply path.
    await workflow('W15-transfer-all-announce-cancel', async () => {
      const writes = counts();
      const vendorBefore = kvMd5();
      await openCustomers(TAG);
      await centerClick(page.getByRole('button', { name: 'انتقال همه', exact: true }).first());
      const dialog = confirmDialog();
      await dialog.waitFor({ state: 'visible', timeout: 180000 });
      const dialogText = await dialog.innerText();
      const announced = dialogText.match(/انتقال همه: ([۰-۹\d,٬]+) مشتری واجد شرایط\. موارد نیازمند بررسی دستی: ([۰-۹\d,٬]+)/);
      assert.ok(announced, 'transfer-all dialog: ' + dialogText);
      const before = await shot(page, 'W15', 'announce');
      await centerClick(dialog.getByRole('button', { name: /^(انصراف|لغو|Cancel)$/ }).first());
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForTimeout(2500);
      const after = await shot(page, 'W15', 'cancelled');
      assert.equal(counts(), writes, 'cancelled transfer-all wrote rows');
      assert.equal(kvMd5(), vendorBefore);
      evidence('W15', { screenshots: [before, after], api: dialogText.replace(/\s+/g, ' ').slice(0, 200), db: { counts: counts(), unchanged: true } });
      return { eligible: announced[1], manualReview: announced[2], writes: 0 };
    });

    let outboundCode = null;
    await workflow('W07-preview-outbound-create', async () => {
      const writes = counts();
      const vendorBefore = kvMd5();
      const card = await openRecordCard(page, 'person', crm.outbound.id);
      assert.match(await card.innerText(), /این مشتری به هیچ مشتری حسابداری متصل نیست/);
      await centerClick(card.getByRole('button', { name: 'ارسال به حسابداری', exact: true }));
      await centerClick(card.getByRole('button', { name: 'پیش‌نمایش ارسال', exact: true }));
      const preview = card.locator('[aria-label="پیش‌نمایش ارسال مشتری"]').first();
      await preview.waitFor({ state: 'visible', timeout: 90000 });
      const previewText = await preview.innerText();
      assert.match(previewText, /ایجاد مشتری در حسابداری/);
      assert.match(previewText, /در قرارداد نرم‌افزار حسابداری وجود ندارد/);
      assert.ok(await card.getByRole('button', { name: 'تأیید و ارسال', exact: true }).isVisible());
      const screenshot = await shot(page, 'W07', 'preview');
      const api = await rest(admin, { action: 'accounting-outbound-preview-party-push', connectionId: DEFAULT_CONNECTION, internalPartyId: crm.outbound.id, partyType: 'PERSON' });
      assert.equal(api.data.success, true);
      assert.equal(api.data.preview.mode, 'CREATE');
      assert.equal(counts(), writes, 'preview wrote rows');
      assert.equal(opsOf(crm.outbound.id), '');
      assert.equal(kvMd5(), vendorBefore, 'preview changed the vendor');
      evidence('W07', { screenshot, api: { mode: api.data.preview.mode, canExecute: api.data.preview.canExecute, unsupported: api.data.preview.unsupportedFields }, db: { operations: 'none', vendorUnchanged: true } });
      return { mode: 'CREATE', preview: previewText.replace(/\s+/g, ' ').slice(0, 300) };
    });

    await workflow('W08-confirm-create', async () => {
      const vendorBefore = vendorCount();
      const card = page.locator('section[aria-label="ارتباط حسابداری"]').first();
      const before = await shot(page, 'W08', 'before');
      await centerClick(card.getByRole('button', { name: 'تأیید و ارسال', exact: true }));
      const receipt = card.getByText('ثبت مشتری تأیید شد').first();
      await receipt.waitFor({ state: 'visible', timeout: 90000 });
      const receiptText = await card.innerText();
      const after = await shot(page, 'W08', 'receipt');
      const link = linkOf(crm.outbound.id);
      assert.match(link, /^\d+\|PERSON\|LINKED$/, 'link: ' + link);
      outboundCode = link.split('|')[0];
      fixtures.extraRemoteIds.add(outboundCode);
      assert.ok(receiptText.includes(outboundCode) || receiptText.includes(fa(outboundCode)), 'receipt does not show the vendor code');
      assert.equal(opsOf(crm.outbound.id), 'PARTY_CREATE:SUCCEEDED');
      assert.equal(vendorCount(), vendorBefore + 1);
      assert.equal(vendorParties().filter((row) => row.nationalCode === crm.outbound.national).length, 1);
      evidence('W08', { screenshots: [before, after], api: { externalPartyId: outboundCode }, db: { link, operations: opsOf(crm.outbound.id), vendorCopies: 1 } });
      return { externalPartyId: outboundCode };
    });

    await workflow('W11-operation-status', async () => {
      const card = await openRecordCard(page, 'person', crm.outbound.id);
      await centerClick(card.getByRole('button', { name: 'مشاهده ارتباط حسابداری', exact: true }));
      const operations = card.locator('[aria-label="وضعیت عملیات"]').first();
      await operations.waitFor({ state: 'visible' });
      const text = await operations.innerText();
      assert.match(text, /ایجاد در حسابداری/);
      assert.match(text, /موفق/);
      const linkText = await card.locator('[aria-label="مشاهده ارتباط حسابداری"]').first().innerText();
      assert.ok(linkText.includes(outboundCode) || linkText.includes(fa(outboundCode)));
      const screenshot = await shot(page, 'W11', 'status');
      const api = await rest(admin, { action: 'accounting-import-party-record-status', partyType: 'PERSON', internalPartyId: crm.outbound.id });
      evidence('W11', { screenshot, api: { success: api.data.success, operations: (api.data.operations || []).map((row) => `${row.kind}:${row.state}`) }, db: { operations: opsOf(crm.outbound.id) } });
      return { operations: text.replace(/\s+/g, ' ').slice(0, 200) };
    });

    await workflow('W10-update-linked', async () => {
      const renamed = await graphql(admin, 'mutation($id: UUID!, $data: PersonUpdateInput!) { updatePerson(id: $id, data: $data) { id } }',
        { id: crm.outbound.id, data: { name: { firstName: TAG, lastName: 'CRM-OUTBOUND-RENAMED' } } });
      assert.equal(renamed.data?.updatePerson?.id, crm.outbound.id, JSON.stringify(renamed).slice(0, 300));
      const vendorBefore = vendorCount();
      const card = await openRecordCard(page, 'person', crm.outbound.id);
      await centerClick(card.getByRole('button', { name: 'ارسال به حسابداری', exact: true }));
      await centerClick(card.getByRole('button', { name: 'پیش‌نمایش ارسال', exact: true }));
      const preview = card.locator('[aria-label="پیش‌نمایش ارسال مشتری"]').first();
      await preview.waitFor({ state: 'visible', timeout: 90000 });
      const previewText = await preview.innerText();
      assert.match(previewText, /به‌روزرسانی مشتری متصل/);
      assert.ok(previewText.includes('CRM-OUTBOUND-RENAMED'), 'preview does not show the new name');
      const previewShot = await shot(page, 'W10', 'preview');
      await centerClick(card.getByRole('button', { name: 'تأیید و ارسال', exact: true }));
      await card.getByText('ثبت مشتری تأیید شد').first().waitFor({ state: 'visible', timeout: 90000 });
      const receiptShot = await shot(page, 'W10', 'receipt');
      const remote = vendorParties().find((row) => row.externalPartyId === outboundCode);
      assert.equal(remote?.fullName, `${TAG} CRM-OUTBOUND-RENAMED`);
      assert.equal(vendorCount(), vendorBefore, 'update created a vendor customer');
      assert.equal(opsOf(crm.outbound.id), 'PARTY_CREATE:SUCCEEDED,PARTY_UPDATE:SUCCEEDED');
      evidence('W10', { screenshots: [previewShot, receiptShot], api: { mode: 'UPDATE' }, db: { vendorFullName: remote?.fullName, remoteVersion: remote?.remoteVersion, operations: opsOf(crm.outbound.id) } });
      return { vendorFullName: remote?.fullName };
    });

    await workflow('W09-link-to-accounting-customer', async () => {
      const vendorBefore = vendorCount();
      const crmBefore = rowMd5('company', crm.existingCompany.id);
      const card = await openRecordCard(page, 'company', crm.existingCompany.id);
      await centerClick(card.getByRole('button', { name: 'ارسال به حسابداری', exact: true }));
      await centerClick(card.getByRole('button', { name: 'پیش‌نمایش ارسال', exact: true }));
      const preview = card.locator('[aria-label="پیش‌نمایش ارسال مشتری"]').first();
      await preview.waitFor({ state: 'visible', timeout: 90000 });
      const previewText = await preview.innerText();
      assert.match(previewText, /ارسال انجام نمی‌شود/);
      assert.ok(previewText.includes(R.existingCompany.fullName), 'candidate missing: ' + previewText);
      assert.equal(await card.getByRole('button', { name: 'تأیید و ارسال', exact: true }).count(), 0, 'a duplicate create is still offered');
      const previewShot = await shot(page, 'W09', 'candidate');
      await centerClick(card.getByRole('button', { name: 'اتصال به این مشتری', exact: true }));
      const dialogText = await confirm();
      await card.getByText('اتصال ثبت شد').first().waitFor({ state: 'visible', timeout: 90000 });
      const receiptShot = await shot(page, 'W09', 'linked');
      assert.equal(linkOf(crm.existingCompany.id), `${R.existingCompany.externalPartyId}|COMPANY|LINKED`);
      assert.equal(vendorCount(), vendorBefore, 'linking created a vendor customer');
      assert.equal(rowMd5('company', crm.existingCompany.id), crmBefore, 'linking changed the CRM record');
      evidence('W09', { screenshots: [previewShot, receiptShot], api: { blockedCode: 'ASAN_CUSTOMER_ALREADY_EXISTS', dialog: dialogText.replace(/\s+/g, ' ').slice(0, 200) },
        db: { link: linkOf(crm.existingCompany.id), vendorCopiesAdded: 0, crmRecordUnchanged: true } });
      return { linked: R.existingCompany.externalPartyId };
    });

    await workflow('W12-limited-role-refusal', async () => {
      const writes = counts();
      limitedContext = await browser.newContext({ storageState: LIMITED_AUTH, locale: 'fa-IR', viewport: { width: viewport.width, height: viewport.height } });
      const limitedPage = await limitedContext.newPage();
      limitedPage.setDefaultTimeout(60000);
      const card = await openRecordCard(limitedPage, 'person', crm.outbound.id).catch(async (error) => {
        await shot(limitedPage, 'W12', 'limited-failure').catch(() => undefined);
        throw error;
      });
      const text = await card.innerText();
      if (!/ارسال، اتصال و به‌روزرسانی فقط برای نقش دارای مجوز تنظیمات حسابداری فعال است/.test(text)) {
        await shot(limitedPage, 'W12', 'unexpected');
        assert.fail('assigned record card for the limited role: ' + text);
      }
      for (const label of ['ارسال به حسابداری', 'اتصال به مشتری موجود', 'بررسی تغییرات']) {
        assert.equal(await card.getByRole('button', { name: label, exact: true }).count(), 0, label + ' offered to a limited role');
      }
      assert.ok(text.includes(String(outboundCode)) || text.includes('مشاهده ارتباط حسابداری برای نقش شما مجاز نیست'), 'link status neither shown nor hidden explicitly: ' + text);
      const screenshot = await shot(limitedPage, 'W12', 'limited');
      // A record outside the member's assignment stays unreadable through the accounting card too.
      const hiddenCard = await openRecordCard(limitedPage, 'person', crm.link.id);
      const hiddenText = await hiddenCard.innerText();
      assert.match(hiddenText, /دسترسی کافی ندارید/, 'unassigned record card: ' + hiddenText);
      assert.ok(!hiddenText.includes(crm.link.national) && !hiddenText.includes(R.link.externalPartyId), 'unassigned record leaked link data');
      const hiddenShot = await shot(limitedPage, 'W12', 'unassigned');
      const hiddenStatus = await rest(tokens.limited, { action: 'accounting-import-party-record-status', partyType: 'PERSON', internalPartyId: crm.link.id });
      assert.equal(hiddenStatus.data.code, 'FORBIDDEN');
      const preview = await rest(tokens.limited, { action: 'accounting-outbound-preview-party-push', connectionId: DEFAULT_CONNECTION, internalPartyId: crm.outbound.id, partyType: 'PERSON' });
      const applied = await rest(tokens.limited, { action: 'accounting-import-apply-parties', connectionId: DEFAULT_CONNECTION, allowRemoteVersionUpdate: false,
        selections: [{ externalPartyId: R.cancel.externalPartyId, createNew: true }] });
      assert.notEqual(preview.data.success, true);
      assert.notEqual(applied.data.success, true);
      assert.equal(counts(), writes, 'limited role wrote rows');
      evidence('W12', { screenshots: [screenshot, hiddenShot], api: { preview: preview.data.code, apply: applied.data.code, unassignedRecordStatus: hiddenStatus.data.code },
        db: { counts: counts(), unchanged: true } });
      return { preview: preview.data.code, apply: applied.data.code, unassignedRecordStatus: hiddenStatus.data.code, linksVisible: !text.includes('برای نقش شما مجاز نیست') };
    });

    await workflow('W13b-reload-persistence-record', async () => {
      const card = await openRecordCard(page, 'person', crm.outbound.id);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const reloaded = await openRecordCard(page, 'person', crm.outbound.id);
      const text = await reloaded.innerText();
      assert.ok(text.includes(outboundCode) || text.includes(fa(outboundCode)), 'link not shown after reload');
      const companyCard = await openRecordCard(page, 'company', crm.existingCompany.id);
      const companyText = await companyCard.innerText();
      assert.ok(companyText.includes(R.existingCompany.externalPartyId) || companyText.includes(fa(R.existingCompany.externalPartyId)), 'company link not shown after reload');
      const screenshot = await shot(page, 'W13b', 'company-reloaded');
      evidence('W13b', { screenshot, api: 'party-record-status after reload', db: { person: linkOf(crm.outbound.id), company: linkOf(crm.existingCompany.id) } });
      return { person: linkOf(crm.outbound.id), company: linkOf(crm.existingCompany.id), cardWasOpen: Boolean(card) };
    });
    out.pageErrors = pageErrors;
    await workflow('NO-PAGE-ERRORS', async () => {
      assert.deepEqual(pageErrors, [], 'uncaught page errors');
      return { pageErrors: 0 };
    });
  } finally {
    await context.close().catch(() => undefined);
    if (limitedContext) await limitedContext.close().catch(() => undefined);
    const cleanup = {};
    try {
      const flagsNow = await readFlags(admin);
      if (flagsNow.ACCOUNTING_OUTBOUND_ENABLED !== before.flags.ACCOUNTING_OUTBOUND_ENABLED && before.flags.ACCOUNTING_OUTBOUND_ENABLED !== null) {
        await setFlag(admin, before.flags.appId, 'ACCOUNTING_OUTBOUND_ENABLED', before.flags.ACCOUNTING_OUTBOUND_ENABLED);
      }
      cleanup.flags = (await readFlags(admin)).ACCOUNTING_OUTBOUND_ENABLED;
    } catch (error) { cleanup.flagsError = String(error?.message || error); }
    await new Promise((resolve) => setTimeout(resolve, 3000));
    const customerIds = [...fixtures.personIds, ...fixtures.companyIds].filter(isUuid);
    const customerList = customerIds.map(lit).join(',') || 'null';
    for (const row of sql(`select "externalPartyId" from "${schema}"."_accountingPartyLink" where "connectionId"=${lit(DEFAULT_CONNECTION)} and "internalPartyId" in (${customerList})`).split('\n').filter(Boolean)) {
      if (!fixtures.remoteIds.has(row)) fixtures.extraRemoteIds.add(row);
    }
    const remoteList = [...fixtures.remoteIds, ...fixtures.extraRemoteIds].map(lit).join(',') || 'null';
    const linkScope = `"connectionId"=${lit(DEFAULT_CONNECTION)} and ("internalPartyId" in (${customerList}) or "externalPartyId" in (${remoteList}))`;
    const operationScope = `"connectionId"=${lit(DEFAULT_CONNECTION)} and "internalEntityId" in (${customerList})`;
    cleanup.timeline = sql(`delete from "${schema}"."timelineActivity" where
        "targetAccountingPartyLinkId" in (select id from "${schema}"."_accountingPartyLink" where ${linkScope})
        or "targetAccountingSyncOperationId" in (select id from "${schema}"."_accountingSyncOperation" where ${operationScope}) returning id`).split('\n').filter(Boolean).length;
    cleanup.operations = sql(`delete from "${schema}"."_accountingSyncOperation" where ${operationScope} returning id`).split('\n').filter(Boolean).length;
    cleanup.links = sql(`delete from "${schema}"."_accountingPartyLink" where ${linkScope} returning id`).split('\n').filter(Boolean).length;
    const personList = [...fixtures.personIds].filter(isUuid).map(lit).join(',') || 'null';
    const companyList = [...fixtures.companyIds].filter(isUuid).map(lit).join(',') || 'null';
    cleanup.persons = sql(`delete from "${schema}".person where id in (${personList}) and "createdAt" >= ${lit(runStartedAt)}::timestamptz returning id`).split('\n').filter(Boolean).length;
    cleanup.companies = sql(`delete from "${schema}".company where id in (${companyList}) and "createdAt" >= ${lit(runStartedAt)}::timestamptz returning id`).split('\n').filter(Boolean).length;
    if (before.digests.vendor === 'absent') {
      sql(`delete from core."keyValuePair" where key=${lit(mockKey)}`);
    } else {
      sql(`update core."keyValuePair" set value=jsonb_set(value,'{parties}',coalesce((select jsonb_agg(p order by o) from jsonb_array_elements(value->'parties') with ordinality as e(p,o)
          where not (p->>'externalPartyId' = any(array[${remoteList}]))),'[]'::jsonb)) where key=${lit(mockKey)}`);
    }
    await refreshPartySnapshot(admin).catch((error) => { cleanup.snapshotError = String(error?.message || error); });
    cleanup.timelineOrphans = sql(`select count(*) from "${schema}"."timelineActivity" where "createdAt" >= ${lit(runStartedAt)}::timestamptz and "linkedRecordId" is null and ${timelineTargets}`);
    cleanup.leftoverTagged = sql(`select (select count(*) from "${schema}".person where "nameFirstName"=${lit(TAG)}) + (select count(*) from "${schema}".company where name like ${lit(TAG + ' %')})`);
    const after = { digests: ownerDigests(runStartedAt), counts: counts() };
    out.preservation = { before: before.digests, after: after.digests, countsBefore: before.counts, countsAfter: after.counts, cleanup };
    const ok = JSON.stringify(after.digests) === JSON.stringify(before.digests) && after.counts === before.counts &&
      cleanup.leftoverTagged === '0' && cleanup.timelineOrphans === '0' && cleanup.flags === before.flags.ACCOUNTING_OUTBOUND_ENABLED;
    out.workflows.PRESERVATION = ok ? { status: 'PASS', detail: out.preservation } : { status: 'FAIL', detail: out.preservation };
    console.log(`[${viewport.label}] ${ok ? 'PASS' : 'FAIL'} PRESERVATION`);
  }
};

(async () => {
  for (const file of [ADMIN_AUTH, LIMITED_AUTH]) assert.ok(fs.existsSync(file), 'auth state missing: ' + file + ' (run crm129-login-3001.cjs with CRM129_AUTH_STATE)');
  const tokens = { admin: await mint('pilot.a@local.test', 'PilotPass123!'), limited: await mint('pilot.b@local.test', 'PilotPass123!') };
  const browser = await chromium.launch({ headless: true, channel: process.env.CRM129_BROWSER_CHANNEL || 'msedge' });
  const results = [];
  try {
    for (const viewport of VIEWPORTS) await runViewport(browser, tokens, viewport, results);
  } finally {
    await browser.close();
  }
  const stamp = String(Date.now());
  const failed = results.flatMap((run) => Object.entries(run.workflows).filter(([, value]) => value.status !== 'PASS').map(([key]) => `${run.viewport}:${key}`));
  if (ONLY) {
    fs.writeFileSync(path.join(outDir, `t10-party-browser-partial-${stamp}.json`), JSON.stringify(results, null, 2));
    console.log(failed.length ? 'T10_BROWSER_PARTIAL_FAIL ' + failed.join(',') : 'T10_BROWSER_PARTIAL');
    process.exit(failed.length ? 1 : 0);
  }
  fs.writeFileSync(path.join(outDir, `t10-party-browser-${stamp}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(outDir, 't10-party-browser-latest.json'), JSON.stringify(results, null, 2));
  if (failed.length) { console.error('T10_BROWSER_FAIL', failed.join(',')); process.exit(1); }
  console.log('T10_BROWSER_OK');
  process.exit(0);
})().catch((error) => { console.error('T10_BROWSER_CRASH', String(error?.stack || error).slice(0, 1500)); process.exit(1); });

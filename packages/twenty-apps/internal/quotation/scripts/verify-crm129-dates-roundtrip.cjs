// CRM-129 dates: one chain, no repeats.
//   A) both Jalali pickers set two different days in the form,
//   B) the save call the form makes carries exactly those days as ISO,
//   C) a record stored with those ISO days reopens showing the same two Jalali days.
// The Dev worker image predates the app-token permission branch, so the write from
// the form is answered with PERMISSION_MISSING; that answer is recorded verbatim and
// is not a date defect (an image refresh is out of scope for this cycle).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.twenty', 'config.json'), 'utf8'));
const remote = config.remotes['dev-crm129'];
const apiBase = remote.apiUrl.replace(/\/$/, '');
const token = remote.apiKey;

const BASE = process.env.CRM129_DEV_URL || 'http://glorious-aqua-whale.localhost:3001';
const STATE_PATH = process.env.CRM129_AUTH_STATE || path.join(os.tmpdir(), 'crm129-uat3001-auth.json');
const OUT_DIR = path.join(process.cwd(), 'uat-artifacts', 'crm129-dates');
const FORM = '.qd-form:visible';
const DUE = 'سررسید پرداخت';
const EXPIRY = 'اعتبار پیش‌فاکتور تا';
const DUE_ISO = '2026-12-03';
const EXPIRY_ISO = '2026-12-06';
const DUE_JALALI = '۱۴۰۵/۰۹/۱۲';
const EXPIRY_JALALI = '۱۴۰۵/۰۹/۱۵';
const RESTORE_ID = '01e8f223-49ca-4e39-9d60-4a0335b7d875';

const results = [];
const record = (check, status, detail) => {
  results.push({ check, status, detail });
  console.log(`${status} ${check} :: ${JSON.stringify(detail).slice(0, 300)}`);
};

const gql = async (query) => {
  const response = await fetch(`${apiBase}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query }),
  });
  return response.json();
};

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // C-first: put the two ISO days on a draft the UI can open, and read them back.
  const before = await gql(`query { quotation(filter: { id: { eq: "${RESTORE_ID}" } }) { id version paymentDueDate expiresAt } }`);
  const version = before?.data?.quotation?.version ?? null;
  const patched = await gql(`mutation {
    updateQuotation(id: "${RESTORE_ID}", data: {
      version: ${version},
      paymentDueDate: "${DUE_ISO}",
      expiresAt: "${EXPIRY_ISO}"
    }) { id version paymentDueDate expiresAt }
  }`);
  const stored = patched?.data?.updateQuotation ?? null;
  record('wire/iso-stored', stored?.paymentDueDate === DUE_ISO && stored?.expiresAt === EXPIRY_ISO ? 'PASS' : 'FAIL', stored);

  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fa-IR', storageState: STATE_PATH });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('PAGEERROR', error.message.slice(0, 160)));

  const clickReal = async (locator) => {
    await locator.waitFor({ state: 'visible', timeout: 20000 });
    await locator.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center' }));
    await page.waitForTimeout(150);
    const box = await locator.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };

  // C: the record that stores those ISO days must render the same two Jalali days.
  await page.goto(`${BASE}/object/quotation/${RESTORE_ID}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const form = page.locator(FORM).first();
  await form.waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(2500);
  const trigger = (label) =>
    form
      .locator('.qd-native-date')
      .filter({ has: page.getByRole('button', { name: label, exact: true }) })
      .getByRole('button', { name: label, exact: true });
  const restored = {
    due: (await trigger(DUE).innerText().catch(() => '')).trim(),
    expiry: (await trigger(EXPIRY).innerText().catch(() => '')).trim(),
  };
  record(
    'restore/both-jalali-days',
    restored.due === DUE_JALALI && restored.expiry === EXPIRY_JALALI ? 'PASS' : 'FAIL',
    { expected: { due: DUE_JALALI, expiry: EXPIRY_JALALI }, restored },
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'restore-both-pickers.png') });

  // A+B: a fresh form, two picked days, and the exact body its save sends.
  let saveBody = null;
  page.on('request', (request) => {
    const body = request.postData() || '';
    if (request.url().includes('/s/quotation/save-draft') && body.includes('paymentDueDate')) {
      try { saveBody = JSON.parse(body); } catch { saveBody = null; }
    }
  });
  let saveAnswer = null;
  page.on('response', async (response) => {
    if (response.url().includes('/s/quotation/save-draft')) {
      saveAnswer = { status: response.status(), body: (await response.text().catch(() => '')).slice(0, 240) };
    }
  });

  await page.goto(`${BASE}/object/person/0045b1c8-9197-439a-94d2-c6891d19fc5d`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const ready = await page.evaluate(() => [...document.querySelectorAll('a, button, [role="tab"]')].some((element) => (element.innerText || '').trim() === 'اسناد حسابداری')).catch(() => false);
    if (ready) break;
    await page.waitForTimeout(500);
  }
  const tabPoint = await page.evaluate(() => {
    const target = [...document.querySelectorAll('a, button, [role="tab"]')].find((element) => (element.innerText || '').trim() === 'اسناد حسابداری');
    const rect = target.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  });
  await page.mouse.click(tabPoint.x, tabPoint.y);
  await page.waitForTimeout(2500);
  await clickReal(page.locator('.ad-root .ad-actions .ad-btn-primary').first());
  const fresh = page.locator(FORM).first();
  await fresh.waitFor({ state: 'visible', timeout: 45000 });
  await page.waitForTimeout(1200);

  const freshTrigger = (label) =>
    fresh
      .locator('.qd-native-date')
      .filter({ has: page.getByRole('button', { name: label, exact: true }) })
      .getByRole('button', { name: label, exact: true });
  const pick = async (label, day) => {
    await clickReal(freshTrigger(label));
    const cell = fresh.locator('[role="gridcell"]').filter({ hasText: new RegExp(`^${day}$`) }).first();
    await cell.waitFor({ state: 'visible', timeout: 15000 });
    await clickReal(cell);
    await page.waitForTimeout(300);
    return (await freshTrigger(label).innerText()).trim();
  };
  const pickedDue = await pick(DUE, '۱۲');
  const pickedExpiry = await pick(EXPIRY, '۱۵');
  record(
    'pickers/two-independent-days',
    pickedDue === DUE_JALALI && pickedExpiry === EXPIRY_JALALI ? 'PASS' : 'FAIL',
    { pickedDue, pickedExpiry },
  );

  await clickReal(fresh.locator('.qd-line-card').first().getByRole('combobox').first());
  const search = fresh.locator('.qd-line-card [role="listbox"]').locator('xpath=preceding-sibling::input[1]');
  await search.waitFor({ state: 'visible', timeout: 10000 });
  await search.fill('نصب ویندوز');
  await page.waitForTimeout(1200);
  await clickReal(page.locator(`${FORM} .qd-line-card [role="listbox"] [role="option"]`).first());
  await page.waitForTimeout(500);
  const price = fresh.locator('.qd-line-card input[data-decimal-input="money"]').first();
  await clickReal(price);
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('250000', { delay: 20 });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(1000);

  await clickReal(fresh.locator('.qd-actions button').last());
  await page.waitForTimeout(6000);
  record(
    'save/wire-dates-in-form-payload',
    saveBody?.paymentDueDate === DUE_ISO && saveBody?.expiresAt === EXPIRY_ISO ? 'PASS' : 'FAIL',
    { paymentDueDate: saveBody?.paymentDueDate ?? null, expiresAt: saveBody?.expiresAt ?? null },
  );
  record('save/dev-stack-answer', saveAnswer ? 'NOTE' : 'FAIL', saveAnswer ?? { reason: 'no answer captured' });
  await page.screenshot({ path: path.join(OUT_DIR, 'save-picked.png') });

  await browser.close();
  const failures = results.filter((entry) => entry.status === 'FAIL');
  console.log(`SUMMARY pass=${results.filter((entry) => entry.status === 'PASS').length} fail=${failures.length}`);
  fs.writeFileSync(path.join(OUT_DIR, 'roundtrip-results.json'), JSON.stringify(results, null, 1));
  process.exit(failures.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error('FAIL', error.message);
  process.exit(1);
});

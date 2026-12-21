# R04 owner corrections — verification report

Status: `STOP_FOR_OWNER_R04_RETEST`
Baseline: `b9ef9add48ebbc477284ea7163bab01f7a1dd505` on `feat/crm129-g040-fast-dev`
Quotation app: `0.1.129` (installed with `apply --no-delete`; follow-up plan "No changes")
Runtime: server/worker Fast Build, SHA-256 identical on host, `twenty-server-1`, `twenty-worker-1`; UI `http://localhost:3001`.

## Corrections delivered

1. **Customer transfer** — catalog-style grid with two tabs «دریافت از حسابداری» / «ارسال به حسابداری»; «گزارش مالی مشتری», «لغو انتخاب» and the primary bulk button sit in one fixed toolbar (same position on both tabs); single, multiple and all-eligible transfers unchanged; technical status labels and notes simplified.
2. **Commercial configuration** — per-customer commercial panel removed. Each accounting price group is mapped once to a CRM price list inside the existing «تنظیمات تطبیق قیمت‌ها» dialog. A customer without a group is not an error; the quotation only shows «فهرست پیشنهادی برای این مشتری» and never applies it.
3. **Financial reports** — the customer picker lists only customers the finance read would accept (one live LINKED link with a remote version, numeric accounting id, one link on both sides, readable by the caller's role). Balance and credit load on selection; account turnover uses the existing Jalali date field; compact tables; the 100-document limit is described as a CRM guard.
4. **Sales representative directory** — see the architecture decision in the roadmap. «حسابداری ← تنظیمات حسابداری ← مسئولان فروش»: grid (نام مسئول فروش / کد حسابداری / وضعیت / عملیات), manual add/edit, Excel import with preview, validation and duplicate detection, activate/deactivate, unique codes per connection, optimistic revision. Quotation picks a representative by name; the server resolves code and seals `salesRepresentativeSnapshot`; export sends the sealed code as VisitorID and refuses a different connection.
5. **Issuer** — workspace legal profile loads as the draft default and can be edited per draft («بازگردانی پیش‌فرض فضای کاری» restores it); the workspace profile is never written; earlier seals/PDFs untouched.
6. **Quotation form** — customer and representative comboboxes are fixed-position overlays; the date calendar is a portal overlay; technical explanations removed.

## Defects found and fixed during verification

- Linked-customer picker selected a non-existent `person.name` column (composite field) — now selects `nameFirstName`/`nameLastName`.
- Directory revision hash depended on JSON key order, so after a jsonb round-trip every second save was refused as a concurrent change — hash is now key-order independent (unit test added).
- Picker offered customers whose report the finance read refuses (non-numeric accounting ids) — picker now applies the finance read's identity rules.

## Checks

| Check | Result |
|---|---|
| Typecheck server / front / app (`tsgo --noEmit`) | exit 0 |
| Server Jest (directory util, revision, finance, affected) | pass |
| App Vitest (directory, visitor export, outbound grid, affected) | pass |
| `scripts/verify-r04-retest.cjs` (REST + PostgreSQL + browser :3001) | 7/7 PASS (`r04-retest-latest.json`) |

Harness coverage: directory save/readback with refusals (limited role, duplicate code, stale revision, removal of a saved entry) on a fixture Mock connection; quotation refuses a representative outside the workspace default directory and stores nothing; price-group map/suggest/clear with readback and unchanged draft; linked-only finance picker; browser walkthrough (directory grid, editor validation, Excel preview statuses جدید / کد تکراری در فایل / کد نامعتبر / نام خالی, price-group section, transfer tabs with fixed buttons, finance picker, combobox/calendar overlays without form resize, per-draft issuer saved and read back); workspace issuer profile unchanged; owner digests identical before/after. Fixtures removed in `finally`.

The browser run does not save to the sales-representative directory or price-group mapping, because the settings page always edits the owner's default connection; persistence is proven over REST on the fixture connection. No real Asan calls.

## Owner retest notes

- The default connection's directory is empty: add representatives in «مسئولان فروش» (manually or from Excel) before selecting one in a quotation.
- All 50 links on the default connection use fixture ids such as `UAT-000005`, which the finance read refuses, so the finance picker is empty there by design. A customer received with a numeric accounting id becomes selectable.

## Follow-up retest on `9ac206bda79` (quotation 0.1.130)

Architect source corrections verified: typecheck server/front/app exit 0 (outbound grid test used an unsupported `exact` option on `getByRole`; replaced with an anchored name). Customer outbound grid Vitest 5/5; accounting connection authority Jest 31/31. One Fast Build (SHA-256 identical on host, server, worker); quotation 0.1.130 applied with `--no-delete`, follow-up plan "No changes". `scripts/verify-r04-retest-b.cjs` on :3001 against an isolated fixture Mock connection (browser requests for the default connection rerouted to the fixture): receive and send tables page forward; single send without identity shows the reason inline with no dialog; single send of an eligible customer shows a populated review and persists a LINKED link; unused representative deleted, referenced one refused; both quotation date fields (سررسید پرداخت, اعتبار پیش‌فاکتور تا) open as overlays and accept a day without resizing the form. Fixtures removed; owner digests identical (`r04b-retest-latest.json`).

## Follow-up retest on `5a6add44861` (quotation 0.1.131)

Typecheck front/app exit 0; customer outbound grid Vitest 6/6. One Fast Build (SHA-256 identical on host, server, worker); 0.1.131 applied with `--no-delete`, plan "No changes". `scripts/verify-r04-retest-c.cjs` on :3001 against an isolated fixture Mock connection: sample Excel downloads with sheets «ورود اطلاعات» (headers only) and «نمونه»; filling the entry sheet imports two representatives, persisted on the fixture, sample rows not imported; 23 «دریافت» buttons fully contained in their column; matching dialog selects a CRM customer and stages it on the row; bulk send of one customer without identity and one eligible customer shows 1 ready / 1 with reason, sends only the eligible one (LINKED link, no operation for the blocked one). Fixtures removed; owner digests identical (`r04c-retest-latest.json`).

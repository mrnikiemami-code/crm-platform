# T18 verification — integrated internal delivery

Branch `feat/crm129-g040-fast-dev`, baseline `28da908d81b` (architect decision `verification-t17/T17-ARCHITECT-SECURITY-DECISION.md`). Quotation app **0.1.136** stays installed on http://localhost:3001. The app source did not change, so there was no version bump or apply; `plan --no-delete` reports "No changes" (`logs/sdk-plan-0.1.136.log`).

Result: **11/11 runtime checks PASS** (`t18-acceptance-latest.json`, run stamp `1797859303597`, tag `T18V303597`). Status: **T18_TECH_VERIFIED — R06 PENDING, G0 BLOCKED** (see "Remaining blockers").

- **Harness:** `packages/twenty-apps/internal/quotation/scripts/verify-t18-acceptance.cjs`. Logs are in `logs/`; `t18-run-1..3.log` are the earlier failing runs described below.
- **Environment:** `ASAN_APPROVED_READ_ENABLED` stays OFF. No call left the machine. Workspace and application variables are unchanged by digest. The owner's records, default connection, price lists, rounding rules and quotation sequence (85) are unchanged by digest and row count.

## Link write guards (mandatory scope 1)

`accountingItemLink` and `accountingPartyLink` now have pre-query hooks in the existing quotation hook module, using the same pattern as the T15 sync-ledger guard (`query-hooks/accounting-link-write.pre-query.hook.ts`):

- **Create and update** (one and many, including upsert) are allowed only for the Quotation application principal (`isQuotationApplication`). Users, admins, API keys and other applications get `ACCOUNTING_LINK_WRITE_FORBIDDEN`.
- **Delete, destroy, restore and merge** are refused for every principal with `ACCOUNTING_LINK_REMOVAL_FORBIDDEN`. No unlink workflow exists in the app or server. Cascades from a deleted customer or item run in the database, not through the record API, so they are unaffected.
- **Native party apply.** The Nest party import (`accounting-party-apply.service.ts`) writes customer links through the common query runner on behalf of the signed-in user. Its customer writes were already bound to an in-process scope (`withAccountingPartyWriteScope`: exact auth context object, object, operation and record id). The link create and update now run inside the same scope, and the party-link hooks accept only that exact link record. The scope is neither a header, a token claim nor a payload field, so a caller cannot supply it, and an upsert is never accepted through it.
- **Server ORM writers** (item apply, operation dispatch, party outbound) write through their own repositories and are unchanged.

The first runtime run showed that the native party apply was refused (`MAPPING_WRITE`) by the plain application-only rule. This is why the in-process scope above was added.

**Native link tables.** «حسابداری ← نگاشت کالاها / نگاشت اشخاص» remain readable, but editing or deleting a row there is now refused. This is the intended policy; links change only through transfer, push and linking in «تنظیمات حسابداری».

Tests: the new `accounting-link-write-guard.spec.ts` (all 22 hooks, plus the native scope's exact record, operation, auth object and no-upsert rules), together with the existing `accounting-party-write-guard.service.spec.ts`, `accounting-sync-operation-write-guard.spec.ts` and `accounting-party-apply.service.spec.ts`: 23 + 13 passed. The server typecheck (`tsgo -p tsconfig.json`) is clean, and oxlint is clean on the changed files.

## Build

One server Fast Build: `nx build twenty-server`, with `dist` copied into `twenty-server-1` and `twenty-worker-1`. There was no Docker image rebuild and no front or app change. Health was OK in 35 s. SHA-256 is identical on the host, server and worker:

| File | SHA-256 (first 16) |
|---|---|
| `query-hooks/accounting-link-write.pre-query.hook.js` | `4eea83db0715dd39` |
| `query-hooks/quotation-query-hook.module.js` | `126bd9f44a48861e` |
| `services/accounting-party-write-guard.service.js` | `9cd895747f21060a` |
| `services/accounting-party-apply.service.js` | `91c461b251de974e` |

The first build was deployed before the party-apply finding. The table shows the corrected build that every final check ran against.

## Runtime results (isolated Mock fixture connection, admin `pilot.a`, limited `pilot.b`)

| Check | Result |
|---|---|
| T18-01 transfer items and customers | 6 vendor items transferred, 5 created and 1 linked to an existing CRM item by code (`LINK_SUGGESTED`). 4 vendor customers: 3 created, 1 linked to an existing person. A vendor version change was settled on the existing item link (application) and customer link (native scope, `LINK_UPDATED`). A new CRM customer was pushed once (`SUCCEEDED:PARTY_CREATE`, one vendor customer, one link) |
| T18-02 GraphQL link writes (admin) | refused by the link guard: create one/many, the import upsert, reparent update, update many, and delete/destroy/restore one and many, for both objects. `mergeMany` is refused earlier by the engine (no duplicate criteria). The limited user's update is refused too. Link digests and counts unchanged |
| T18-03 REST and batch | `POST`, `POST batch/`, `PATCH`, party reparent `PATCH` and `DELETE` (soft and default) → 400 with the guard code; digests unchanged |
| T18-04 price list and draft | fixture list published for today; the limited user's publish is refused (`PERMISSION_DENIED`). The picker offers only the 2 members. Draft lines are `LIST` with their price ids: 7,800,000 at 5% and 620,000 at 10% line discount, `TAX_1000` (6% tax + 4% duty = 10%), «بدون رند کردن» step 1. Stored: net discount 452,000, tax 796,800 (of which duty 318,720), total 8,764,800. A tampered line price is refused (`LINE_GROSS_MISMATCH`) |
| T18-05 issue, PDF, export, history | QT-1405-000086, one sealed revision that records the price-list provenance. The PDF has the number, customer and 8,764,800, and renders to identical bytes twice. Preview `READY` at 8,764,800; sent once (vendor document 900, 5 rows, `SUCCEEDED:QUOTATION_REVISION_PUSH`). Resend → `ALREADY_SUCCEEDED`; preview → `ALREADY_EXPORTED`. The queue shows `SENT` with number 900; the operation history has the entry |
| T18-06 sales representative and rounding | QT-1405-000087 carries a representative from the default directory (read-only use: id and code 122, resolved by the server from the default connection). The seal and PDF carry the representative. Export to the fixture connection is refused with `SALES_REP_CONNECTION_MISMATCH`. QT-1405-000088 with the 1000-rial rule keeps 8,764,800 / −800 / 8,764,000; the PDF shows 8,764,000; transfer is refused with `DOCUMENT_ROUNDING_NOT_TRANSFERABLE`. Neither is claimed or sent |
| T18-07 limited user | apply items, apply customers, export, customer push and the sales-representative directory are all `FORBIDDEN`. The PDF of a quotation not assigned to the limited user → `PERMISSION_DENIED` (role «دسترسی محدود به رکوردهای تخصیصی»). Nothing was written |
| T18-08 issue vs catalog change (T06 gap) | issue raced against a base-price change and against a soft delete of the line's item. In both, the catalog change committed first and issue was refused (`PRICE_PROVENANCE_INVALID`): no stale seal, and the line was not repriced. Issue holds the shared currency-catalog lock and catalog writes hold the exclusive one. Only this ordering was observed |
| T18-09 API key | the existing SDK Dev key (read from the local SDK config, not printed, not created for this test) is refused by the link guard (GraphQL update/create/delete, REST `PATCH`). It is also refused by the existing guards: `ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN`, `REVISION_IMMUTABLE`, `ACCOUNTING_CONNECTION_WRITE_FORBIDDEN`. Guarded rows unchanged. Closes T17's API-key NOT_RUN |
| T18-10 browser on :3001 | the issued quotation shows its number, «آماده ارسال» and the payable total (`t18-quotation-issued.png`). «تنظیمات حسابداری ← اسناد ← ارسال‌شده‌ها» shows QT-1405-000086, 8,764,800 rial, «ثبت‌شده در حسابداری», document number 900 and the operation history (`t18-documents-sent.png`) |
| T18-11 owner preservation | all 14 table counts identical, every owner digest identical, counter back at 85. Fixtures removed: 59 timeline rows, 4 snapshot rows, 5 people, 8 items, the fixture price list, connection and links |

## P01–P15 gate board

Previous evidence is reused where its source path did not change in T18. The only T18 source changes are the link hooks and the party-apply scope.

| Gate | Internal status | Evidence |
|---|---|---|
| P01 issuance / payload parity | PASS internal | T02/T03 accepted; T13 exact payload; T18-05. Live parity: T20 |
| P02 discount / tax / duty / rounding | PASS internal | T03, T16 R05 patch, T17 both modes; T18-04/05/06. Rounded transfer stays refused by contract. Live: T20 |
| P03 seal / identity / legacy / PDF | PASS | T02/T03/T11; T18-05/06 (seal provenance, PDF re-render identical) |
| P04 >100 completeness | PASS (reused) | T17 18/18; paths unchanged |
| P05 ORM atomicity / races | PASS | T09/T10/T17 reused; T18-08 issue vs base price and soft delete |
| P06 claim / idempotency / reconcile / retire | PASS internal | T14/T15/T17 reused; T18-05 resend; T18-02/03/09 link guards. Live: T20 |
| P07 actor / security / TLS / rotation / flags | **OPEN — BLOCKED_EXTERNAL** | Link guards and API-key refusal closed in T18; T16 TLS fixture. Rotation of the credential published in T01 is not proven |
| P08 reference unit / code lock / legacy | PASS (reused) | T08/T09 final closure, R03 accepted |
| P09 catalog / tier / store observation | **OPEN** | T07 is `DEVELOPMENT_COMPLETE_STOP_FOR_ARCHITECT`, not accepted; R02 pending. Live: T19 |
| P10 party / profile / dedup / restricted finance | PASS internal | T10/T12, R04 accepted; T18-01 (create, link existing, version update, push). Live: T19/T20 |
| P11 base / list pricing | PASS internal, owner R02 pending | T04/T05/T06; T18-04 (list provenance, tamper refused). T06 UI residuals 1–5 remain for R02 (below) |
| P12 historical PDF / real font | PASS (reused) | T03 and T06 36/36 exact; T18-05 identical re-render |
| P13 Mock end-to-end | PASS internal | T14/T15; T18-05/10. Live controlled: T20 |
| P14 schema / apply / provenance | PASS | no metadata change; plan "No changes"; one server Fast Build with hash parity |
| P15 route coverage / flags OFF | PASS internal | T17 per-route matrix; flags unchanged by digest; no network |

**A/F/U.** A15/A17 are covered by the T17 route audit and capacity evidence. A18 (2,500-row UI filters) and A20 (final provider acceptance) remain deferred and need explicit owner acceptance; they are not run. F07 and the live parts of F02/F04–F06 are external (T19/T20). U01–U05 have no change in T18.

## Ledger review findings

- **T06 row was stale.** The roadmap showed `NOT_STARTED`, but `verification-t06/T06-FINAL-ARCHITECT-ACCEPTANCE.md` (2026-12-13) records `ARCHITECT_DEVELOPMENT_ACCEPTED / R02_OWNER_PENDING`. The row is corrected.
- **T06 debt.** Item 6 (issue vs catalog change) is closed by T18-08 together with the lock design. Item 7 (continuous financial vector) is closed at HTTP → DB → seal → PDF → export by T18-04/05; the UI part belongs to the owner's R02 test. Items 1–5 (360 px form, mapped suggestion, unavailable/stale transition, same-UI issuance, filtered second page) remain UI residuals for R02 and are not claimed.
- **T17 open findings closed.** The link write guard and the API-key runtime proof.

## Remaining blockers

- **Credential rotation:** `BLOCKED_EXTERNAL / NOT_RUN_EXTERNAL`. The Dev admin must revoke the credential published in T01 and invalidate its sessions, with redacted evidence. P07 cannot close without it.
- **Owner reviews:** R02 (T06 price selection) and R05 (T13–T15 send and reconciliation) remain open. T07 needs architect and owner acceptance (P09).
- **R06 / G0:** not claimed. They need the owner's acceptance and the items above.
- **Temporary SDK key.** The one-day key `sdk-0.1.136-t17-temp` from T17 was reused read-only from the local config for T18-09 and for the plan. It was not regenerated.

T19 and T20 are not started and not authorized.

## Owner checklist (Persian)

Use http://localhost:3001 and sign in with your usual account. Every test uses a test connection, so that no real Asan call is made.

1. **انتقال کالا و مشتری:** «حسابداری ← تنظیمات حسابداری ← کالاها» و «… ← مشتریان»؛ یک اتصال Mock آزمایشی را انتخاب کنید، چند ردیف را انتقال دهید و ببینید هر ردیف یک‌بار به کالا/مشتری CRM وصل می‌شود.
2. **قفل نگاشت‌ها:** «حسابداری ← نگاشت کالاها» و «حسابداری ← نگاشت اشخاص»؛ ردیف‌ها دیده می‌شوند ولی ویرایش یا حذف یک ردیف باید با پیام عدم دسترسی رد شود.
3. **فهرست قیمت:** «کالا و خدمات ← فهرست‌های قیمت»؛ یک فهرست آزمایشی بسازید، قیمت دو کالا را وارد و برای امروز منتشر کنید.
4. **پیش‌فاکتور:** «اسناد حسابداری ← پیش‌فاکتورها ← پیش‌فاکتور جدید»؛ مشتری منتقل‌شده، همان فهرست قیمت، دو ردیف با تخفیف ۵٪ و ۱۰٪، سیاست مالیاتی ۱۰٪ و «بدون رند کردن (تا ریال)». جمع باید مثل نمونهٔ شما ۸٬۷۶۴٬۸۰۰ ریال باشد؛ با قاعدهٔ ۱۰۰۰ ریالی ۸٬۷۶۴٬۰۰۰ و اختلاف رند جداگانه نمایش داده شود.
5. **مسئول فروش:** در همان فرم «مسئول فروش» را از فهرست انتخاب کنید و پس از صدور در PDF ببینید.
6. **صدور و PDF:** از تب «اقدامات» پیش‌فاکتور را صادر کنید؛ شماره QT-1405-… و PDF با همان مبالغ را بررسی کنید.
7. **ارسال به حسابداری Mock:** «حسابداری ← تنظیمات حسابداری ← اسناد ← در انتظار ارسال»؛ پیش‌نمایش، تأیید و ارسال. سپس در «ارسال‌شده‌ها» وضعیت «ثبت‌شده در حسابداری»، شماره سند و «تاریخچهٔ عملیات» را ببینید. ارسال دوباره نباید سند دوم بسازد.
8. **محدودیت‌ها:** سند رندشده و سندی که مسئول فروش اتصال دیگری دارد نباید ارسال شوند و پیام روشن بدهند. با کاربر محدود، انتقال، ارسال و ویرایش مسئولان فروش باید رد شود.

T19 and T20 are not started.

# T10 — Browser acceptance (§24, G57–G61)

Evidence class: **BROWSER**, with every critical step paired with the server answer (REST `/rest/quotation/actions` or GraphQL) and an independent PostgreSQL readback.

- Script: `packages/twenty-apps/internal/quotation/scripts/verify-t10-party-browser.cjs`
- Origin: `http://localhost:3001` only (every navigation asserts the origin; no workspace subdomain). Browser: Playwright with Microsoft Edge (`channel: msedge`), headless.
- Identities: `pilot.a@local.test` (Admin) and `pilot.b@local.test` (limited role «دسترسی محدود به رکوردهای تخصیصی»). Auth states are kept in `%TEMP%`, never in the repository.
- Connection: the default active **Mock** connection `0f547f61-…` (`PARTY_UAT`); asserted Mock at start.
- **Final run, committed script, final deployed artifacts (app 0.1.120):** `browser/t10-party-browser-1797583310084.json` (= `browser/t10-party-browser-latest.json`), log `logs/browser-run-final.log`, exit code `0`, `T10_BROWSER_OK`.

| Viewport | Run stamp | Fixture tag | Workflows | Page errors |
|---|---|---|---|---|
| 1440×900 | `1797582932279` | `T10B932279` | 17/17 PASS (W01–W15 + NO-PAGE-ERRORS + PRESERVATION) | 0 |
| 1280×720 | `1797583121527` | `T10B121527` | 17/17 PASS | 0 |

History (kept, not counted as final): `-1797578869011.json` and `-1797579746492.json` (failures fixed in the script: tab selector, typing order, row-level permission fixture), `-1797580765996.json` (one 1440 W12 flake on card wait, fixed with a retry loop), `-1797581158196.json` (full PASS on app 0.1.119; its log file name was later reused), `-1797582284143.json` (full PASS on app 0.1.120, log `logs/browser-run-0.1.120.log`, before W05 gained the selection assertions). The 0.1.119 screenshots exposed the status-cell layout defect fixed in 0.1.120 (T10-INITIAL-SOURCE-AUDIT, defect 3).

## Fixtures

Each viewport seeds its own synthetic vendor rows in the Mock durable document of the default connection (codes derived from the run stamp; national codes `8<stamp>…`) and its own CRM records (Persons/Companies named `<tag> …`). Every created id is tracked and removed by id; the vendor document is restored to its exact prior state (absent before ⇒ absent after).

## Workflows (screenshots in `browser/`, suffix `-<stamp>.png`)

Values are from the 1440×900 run; the 1280×720 run produced the same outcomes with its own ids.

| # | Workflow | User actions | Screenshots | Server answer | DB readback | Status |
|---|---|---|---|---|---|---|
| 1 | Search accounting customers (W01) | type tag in «جست‌وجو», submit | `W01-search` | preview decisions: NEW-PERSON/NEW-COMPANY/CANCEL/GROUP-NEW/GROUP-STALE `NEEDS_CRM_RECORD`, LINK-EXISTING/GROUP-LINK/EXISTING-COMPANY `LINK_SUGGESTED`, DUP-A/DUP-B `DUPLICATE_REMOTE_CODE` (10 rows) | owner counts unchanged | PASS |
| 2 | Create native Person (W02) | select NEW-PERSON, «انتقال انتخاب‌شده‌ها (۱)», confirm | `W02-selected`, `W02-result` | «مشتری جدید در CRM: ۱ اتصال جدید: ۱ … ردشده: ۰» | Person `411fd7ad-…` exists; link `…|PERSON` | PASS |
| 3 | Create native Company (W03) | same for NEW-COMPANY | `W03-selected`, `W03-result` | «مشتری جدید در CRM: ۱ اتصال جدید: ۱» | Company `523eef6a-…`; link `…|COMPANY` | PASS |
| 4 | Link an existing customer (W04) | LINK-EXISTING → «انتخاب CRM» → pick → confirm | `W04-selected`, `W04-result` | «مشتری جدید در CRM: ۰ اتصال جدید: ۱» | link → existing Person `6a4c5cfd-…`; CRM record unchanged | PASS |
| 5 | Cancel a proposed transfer (W05) | select CANCEL, open confirm («انتقال ۱ مشتری انتخاب‌شده انجام شود؟»), «لغو»; the row stays selected (D05), then is deselected through its checkbox | `W05-confirm`, `W05-cancelled` | no request sent after cancel | no customer, no link; counts and vendor md5 unchanged | PASS |
| 6 | Review and refuse a conflicting customer (W06) | filter «دارای تعارض»; rows not selectable | `W06-conflict` | badge «شناسهٔ تکراری در حسابداری» + «کد ملی با مشتری دیگری تعارض دارد.»; forced REST apply `REFUSED NATIONAL_CODE_CONFLICT` | counts unchanged | PASS |
| 7 | Preview outbound creation (W07) | Person record → «اسناد حسابداری» → «ارسال به حسابداری» → «پیش‌نمایش ارسال» | `W07-preview` | `mode CREATE`, `canExecute true`, unsupported `partyType`, `nameSplit` shown as not sent | no operation; vendor unchanged | PASS |
| 8 | Confirm outbound creation (W08) | «تأیید و ارسال» | `W08-before`, `W08-receipt` | receipt «ثبت مشتری تأیید شد», code `1060790552` | link `1060790552|PERSON|LINKED`; ledger `PARTY_CREATE:SUCCEEDED`; exactly 1 vendor copy | PASS |
| 9 | Link to an existing accounting customer (W09) | Company record → preview shows existing remote → «اتصال به مشتری موجود» → confirm («… با کد 82645589 در حسابداری متصل شود؟ اطلاعات CRM تغییر نمی‌کند.») | `W09-candidate`, `W09-linked` | preview `blockedCode ASAN_CUSTOMER_ALREADY_EXISTS` | link `82645589|COMPANY|LINKED`; vendor copies added 0; CRM record unchanged | PASS |
| 10 | Update a linked customer (W10) | rename Person, preview `UPDATE`, confirm | `W10-preview`, `W10-receipt` | `mode UPDATE` with current/new name | vendor `PersonFullName` = `… CRM-OUTBOUND-RENAMED`; remote version `mock-party-1060790552-v1-u`; ledger `PARTY_CREATE:SUCCEEDED, PARTY_UPDATE:SUCCEEDED` | PASS |
| 11 | Observe operation status (W11) | «مشاهده ارتباط حسابداری» → «وضعیت عملیات» | `W11-status` | `party-record-status` operations `PARTY_CREATE:SUCCEEDED`; UI «ایجاد در حسابداری موفق ۱۴۰۵/۹/۲۷» | same in ledger | PASS |
| 12 | Limited-role refusal (W12) | pilot.b opens the Person assigned to it, then an unassigned Person | `W12-limited`, `W12-unassigned` | card read-only with «ارسال، اتصال و به‌روزرسانی فقط برای نقش دارای مجوز تنظیمات حسابداری فعال است.», no action buttons, link contents hidden; unassigned record «دسترسی کافی ندارید»; REST preview/apply/record-status `FORBIDDEN` | counts unchanged | PASS |
| 13 | Reload and confirm persistence (W13a settings, W13b record) | reload settings page and record page | `W13a-reloaded`, `W13b-company-reloaded` | decisions after reload `IN_SYNC, IN_SYNC, REMOTE_CHANGED, IN_SYNC, REMOTE_CHANGED` (rows linked to pre-existing CRM records keep CRM values, so they read as remote-changed); record card open with `LINKED` | 5 links present; `1060790552|PERSON|LINKED`, `82645589|COMPANY|LINKED` | PASS |
| 14 | Group-operation result reporting (W14) | select GROUP-NEW, GROUP-LINK, GROUP-STALE; between review and confirmation the run creates a test Person holding GROUP-STALE's national code and soft-deletes it; transfer | `W14-selected`, `W14-result` | «مشتری جدید در CRM: ۱ اتصال جدید: ۲ … ردشده: ۱» and the named refusal «GROUP-STALE: مشتری CRM متصل حذف شده است؛ ابتدا وضعیت آن را در CRM بررسی کنید.» | GROUP-NEW created and linked, GROUP-LINK linked to its existing Person, GROUP-STALE: no link and no customer | PASS |
| + | «انتقال همه» announcement and cancel (W15) | press «انتقال همه», read, «لغو» | `W15-announce`, `W15-cancelled` | «انتقال همه: ۴۴ مشتری واجد شرایط. موارد نیازمند بررسی دستی: ۱۳.» | counts and vendor md5 unchanged | PASS |
| + | No page errors | whole session | — | 0 `pageerror` events | — | PASS |

W15 stops at cancel on purpose: confirming would import every eligible owner accounting customer. The bulk path is the same `apply-parties` call proven by W14.

## Cleanup and preservation (both viewports)

| Item | 1440×900 | 1280×720 |
|---|---|---|
| Timeline rows removed (by record id) | 12 | 12 |
| Operations removed (by id) | 2 | 2 |
| Links removed (by id) | 7 | 7 |
| Persons removed (by id) | 6 | 6 |
| Companies removed (by id) | 2 | 2 |
| Orphan timeline rows / leftover tagged records | 0 / 0 | 0 / 0 |
| Outbound flags after run | restored (`true`) | restored (`true`) |
| Owner digests before = after | persons `c5634c78…`, companies `732014c2…`, links `cfcc5edc…`, operations `9c659fbf…`, connections `056f5b6b…`, vendor document `absent` | identical |
| Owner counts (persons, companies, links, operations) | `249|59|121|67` → `249|59|121|67` | same |

## Gate mapping

| Gate | Evidence | Status |
|---|---|---|
| G57 browser inbound creation and linking of both types | W02, W03, W04, W13a, W14 | PASS |
| G58 browser outbound create/link/update of both types | W07, W08 (Person create), W09 (Company link), W10 (update), W13b; outbound Company create and Person link through the same component are covered by INTEGRATION (G33, E03) | PASS |
| G59 browser cancellation causes zero writes | W05, W15 | PASS |
| G60 conflict, retry and partial-result feedback | W06, W14, W12; retry/uncertain feedback by INTEGRATION E07/E08 | PASS |
| G61 search, pagination, Persian UI, native design | W01, W06 filters, W13a; pager visible in every settings screenshot; Persian digits; LTR codes; both viewports | PASS |

The owner operation count and digests in the final run (`67`, `9c659fbf…`, connections `056f5b6b…`) include state written by the T09 regression scripts that ran just before it: 3 leftover T09 ledger rows (since removed by id) and the connection audit metadata (T10-HISTORICAL-PRESERVATION). The browser suite left both unchanged; the earlier 0.1.120 run recorded `249|59|121|64`, operations `da667470…` and connections `7bf94014…` before = after.

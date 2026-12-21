# T19 verification report — guarded read-only acceptance

**Status: `BLOCKED_T19_EXTERNAL` (engineering ready).** The mandatory gate-harness fix is done and verified, and the readiness pack is prepared. Real Asan requests made: **zero**. Every real approval switch stays OFF. T20/G2 not started.

- **Baseline:** `fe4169495a5f00e275f7218f97cfd8e5fbf5e611` (architect handoff on top of T18 closeout `f9c9bb83991`). Fast-forwarded on `feat/crm129-g040-fast-dev`; ancestry and remote verified.
- **Dev:** `http://localhost:3001` (API `:3002`), with the existing database, workspace and containers. No new branch, worktree, database, port, domain or Docker image.
- **Installed:** Quotation `0.1.139`, unchanged. Only scripts and docs changed, so there is no server or app build and no reinstall.

## 1. Mandatory fix — the OFF-mode gate fails closed

File: `packages/twenty-apps/internal/quotation/scripts/verify-t19-asan-gate.cjs`.

The defect was in the earlier version: the approval state was asserted only **after** minting a token, calling the application and writing evidence. The variables were joined across every installed Quotation application; there are three, in three workspaces. An empty result also passed the vacuous `every` check.

The new harness works as follows:

1. **Strict preflight first.** It runs before any token mint, application request or evidence write. It resolves exactly one workspace by its schema and exactly one Quotation application in that workspace. It then checks the nine canonical approval keys from `src/application.config.ts`:
   - `ASAN_APPROVED_READ_BASE_URL`, `ASAN_APPROVED_READ_CONNECTION_ID`, `ASAN_APPROVED_READ_DATASET_ID`;
   - `ASAN_APPROVED_READ_ENABLED`, which is the read kill switch;
   - `ASAN_APPROVED_READ_GENERATION`, `ASAN_APPROVED_READ_IPV4`, `ASAN_APPROVED_READ_REMOTE_USER_ID`;
   - `ASAN_TRANSPORT_APPROVED`, `ASAN_TUNNEL_TOKEN`.
2. **What it refuses.** Each refusal reports only a reason and a key name, never a value:

   | Condition | Reason |
   |---|---|
   | Ambiguous workspace or application | `WORKSPACE_AMBIGUOUS` / `APPLICATION_AMBIGUOUS` |
   | Variable belonging to another scope | `VARIABLE_SCOPE_MISMATCH` |
   | Missing key | `MISSING_KEY` |
   | Duplicate key | `DUPLICATE_KEY` |
   | Unknown `ASAN_*` key | `UNEXPECTED_KEY` |
   | Value not in the `enc:v2` layout, or truncated or non-base64 ciphertext | `MALFORMED_VALUE` |
   | Any non-empty approval value | `APPROVAL_NOT_EMPTY` (or `KILL_SWITCH_ON` for the kill switch) |
   | Approval state cannot be read | `PREFLIGHT_READ_FAILED` |
   | API other than the approved Dev API `http://localhost:3002` | `API_NOT_APPROVED_DEV` |

3. **Testable deny paths.** All side effects go through injected dependencies.
4. **Recheck after the reads.** The approval state is read again after the reads. If it changed, the run ends as `ABORTED_STATE_CHANGED` and writes no evidence.
5. **Evidence never overwrites a previous result.** Each run writes a new run-stamped file under `verification-t19/`, using an exclusive create and then a rename. A refused or aborted run writes nothing.
6. **`--preflight-only`** reads the approval state and prints the redacted verdict only, without minting or HTTP.
7. **Network evidence is stated honestly.** No socket capture was taken. Pre-transport refusal is shown by source (adapter construction) and by response codes.

### Regression coverage

`scripts/verify-t19-asan-gate.test.cjs` uses `node --test` with stubs only: no database, network, credential or real flag. **20/20 pass.**

- **Refusal cases (16).** In each, there are **0 token mints, 0 application requests, 0 evidence writes**, no read beyond the approval state, and no stored value in the result. The cases are:
  - a non-empty approval value;
  - the kill switch on;
  - a non-empty tunnel token;
  - a missing key;
  - a duplicate key;
  - an unexpected key;
  - a plaintext value;
  - a null value;
  - truncated ciphertext;
  - invalid base64;
  - a variable from another workspace;
  - two applications;
  - no application;
  - two workspaces;
  - a database-read failure;
  - a non-approved API.
- **Positive case.** A fully known OFF state reads the approval state twice, mints once, makes one request per Asan connection per read action, and writes evidence once.
- **Approval appearing mid-run** ends as `ABORTED_STATE_CHANGED` with no evidence.
- **A read that is not refused** fails the gate.
- **The `enc:v2` length calculation** is checked directly.

### Run against the real Dev state

This was done under exclusive operator control, with no concurrent activation.

| Run | Result |
|---|---|
| `--preflight-only` | `PREFLIGHT_OFF`: workspace `afc7afb6-…91dd`, application `50a8667b-…d117`, all nine keys present once, every plaintext 0 bytes, kill switch OFF |
| `CRM129_API_URL=https://asan.example.invalid` | `PREFLIGHT_REFUSED / API_NOT_APPROVED_DEV`; nothing minted, requested or written |
| Full OFF-mode run (once) | **PASS**. 6 Asan connections, 12 reads. All refused with `ASAN_CONTRACT_RECHECK_REQUIRED` (adapter construction, before transport); 0 rows; link, party-link, sync-ledger, catalog and person counts unchanged; approval state still OFF after the reads. Evidence: `t19-off-gate-2026-12-21T23-35-00-127Z.json`. |

The Mock-only settings `ACCOUNTING_OUTBOUND_ENABLED` and `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` were not touched. No application variable, role, permission, metadata, connection or owner record was changed.

## 2. Gate matrix — real read prerequisites

A real request is allowed only when **every** row is confirmed and recorded. None of this can be produced by engineering.

| # | Prerequisite | Current state | Supplied by | How |
|---|---|---|---|---|
| G-1 | R06/G0 acceptance | **Missing**: R06 PENDING | Owner | Review the T18 closeout evidence and the checklist below; record an explicit acceptance with date and SHA |
| G-2 | Separate G1/T19 authorization | **Missing** | Owner | One written authorization naming the workspace (`afc7afb6-…91dd`), the company/dataset, the selected connection, the purpose, the read scope and the execution window |
| G-3 | Accountant confirmation | **Missing** | Authorized accountant | Confirm the intended accounting dataset, remote user ID, money unit (Rial or Toman) and the small comparison sample |
| G-4 | Exactly one connection, current contract | **Missing**. Six identical «آسان (بدون سرور) 006» connections (`6592f04a`, `b1e523bb`, `65ac34c1`, `ac24bf03`, `a9393256`, `e85169c6`); stored contract `2026-11-1` (one with none) versus current `2026-11-2`; no base currency; `datasetBindingId` empty on all | Owner selects; operator saves | Owner names one connection, or approves a new one. Recheck that connection only, through the existing connection save/recheck flow. No bulk upgrade and no change to the default connection. |
| G-5 | Approved destination | **Missing**: base URL and IPv4 empty | Owner / network operator | HTTPS gateway base URL plus its public IPv4 pin. TLS hostname validation, SNI, no redirects, bounded timeout and size, and the route allowlist are already enforced (T16). No unapproved probe. |
| G-6 | New read-only Asan credential | **Missing**. The exposed Asan-side credential is `BLOCKED_EXTERNAL` and must never be reused. The P07 rotation covered only the Dev accounts. | Authorized operator | Issue a new read-only gateway credential and set `ASAN_TUNNEL_TOKEN` through the application-variable mechanism, outside Git and outside chat. No administrator or write credential. |
| G-7 | Binding | **Missing**: connection ID, dataset ID, remote user ID and generation are empty | Operator, after G-1 to G-6 | Set the `ASAN_APPROVED_READ_*` values to the selected connection, its dataset label, the remote user and a new UUIDv4 generation. These must match the saved connection, which the code checks. |
| G-8 | Kill switch | OFF (correct until G-1 to G-7 are done) | Operator, at the start of the approved window | `ASAN_APPROVED_READ_ENABLED=true` only inside the window. Clear it at the end. |
| G-9 | Tenant identity | Not verifiable yet | Accountant / provider | Independent evidence of the actual company/database before any catalog or customer read. The dataset label is an assertion, not proof. |

## 3. Real comparison matrix

Status for every field: **NOT_RUN** (blocked by G-1 to G-9). No real data was read.

| Field | Status |
|---|---|
| Connection and dataset identity; API version and routes | NOT_RUN |
| Products and services (codes, names) | NOT_RUN |
| Customers | NOT_RUN |
| Main and secondary units, conversion ratios | NOT_RUN |
| Product groups; price tiers and base/list mapping | NOT_RUN |
| Warehouses and stock (known versus unknown) | NOT_RUN |
| Customer pricing groups | NOT_RUN |
| Sales representatives and visitor codes | NOT_RUN |
| Rial/Toman precision; explicit zero versus absent price | NOT_RUN |
| Tax, discount and rounding-header semantics | NOT_RUN |
| Financial reports and recent pro-formas | NOT_RUN |

## 4. Unchanged dispositions

- **A18:** the server-wide status filter stays deferred to R07.
- **A20:** final provider acceptance stays with R07 and needs T19/T20 evidence.
- **Enterprise record-level check:** stays `BLOCKED_BY_ENTERPRISE_LICENSE`; it must run on a licensed instance before production use of Enterprise record-level rules.
- **R02, R05 and R06** stay open. No acceptance is on record.

## 5. Readiness checklist (فارسی)

وضعیت فعلی: آمادهٔ فنی؛ هیچ درخواست واقعی به آسان ارسال نشده و همهٔ کلیدهای تأیید خاموش است.

**الف) بازبینی‌های باز (بدون چرخهٔ آزمون جدید)**
1. R02: فهرست قیمت، تطبیق سطوح قیمت (پایه و فهرست)، صفرِ صریح در برابر «نامشخص»، و نمونهٔ ۷٬۸۰۰٬۰۰۰ (۵٪) + ۶۲۰٬۰۰۰ (۱۰٪) با جمع ۸٬۷۶۴٬۸۰۰ ریال.
2. R05: ارسال به Mock، جلوگیری از ارسال تکراری، و «سوابق تبادل اطلاعات حسابداری».
3. R06/G0: پذیرش صریح شواهد T18 (گزارش `verification-t18-closeout/T18-CLOSEOUT-T19-REPORT.md`).

**ب) مجوز و اطلاعات لازم برای خواندن واقعی آسان**
4. مجوز کتبی T19: فضای کاری، شرکت/پایگاه دادهٔ حسابداری، اتصال انتخاب‌شده، هدف، دامنهٔ فقط‌خواندنی و بازهٔ زمانی.
5. انتخاب **یک** اتصال آسان از شش اتصال هم‌نام «آسان (بدون سرور) 006» (یا تأیید ساخت اتصال جدید)؛ سپس ذخیره و بررسی مجدد همان اتصال برای نسخهٔ قرارداد `2026-11-2`.
6. نشانی HTTPS درگاه تأییدشده و IPv4 عمومی آن.
7. اعتبارنامهٔ **جدید و فقط‌خواندنی** آسان؛ فقط توسط متصدی مجاز در تنظیمات برنامه ثبت شود، نه در Git و نه در گفتگو. اعتبارنامهٔ افشاشدهٔ قبلی هرگز استفاده نشود.
8. تأیید مسئول حسابداری: پایگاه داده، شناسهٔ کاربر آسان، واحد پول (ریال یا تومان)، و نمونهٔ کوچک برای مقایسه.
9. پس از موارد بالا، متصدی مجاز مقادیر `ASAN_APPROVED_READ_*` و یک شناسهٔ نسل جدید را ثبت و کلید خواندن را فقط در بازهٔ تأییدشده روشن می‌کند؛ پایان بازه، خاموش.

پس از تکمیل این موارد، همین تسک (T19) ادامه می‌یابد؛ هیچ ثبت یا تغییر در آسان و هیچ ورود داده به CRM انجام نمی‌شود.

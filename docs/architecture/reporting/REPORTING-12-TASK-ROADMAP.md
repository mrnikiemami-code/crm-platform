# CRM — برنامه مستقل ۱۲ تسکی گزارش‌ساز عمومی و قالب چاپ

Date: 2026-12-07. Status: **PARKED / PLANNED_PROPOSAL — 0/12 accepted, 0/4 reviews**.
Reference: [Stimulsoft 2017.2.4 POC recovery](STIMULSOFT-2017-POC-RECOVERY.md). This roadmap records the proposed future direction, not authority to start. Owner authorized archival only. No change to [Goal 040's 20-task plan](../goal-040/CRM-129-GOAL-040-20-TASK-EXECUTION-ROADMAP.md). Use RPT01–RPT12 and RR01–RR04 to avoid collision with Goal 040's R01–R07. Before resumption verify current branch, archive status, actual implementation and owner-approved PDF, review security and licensing feasibility; no deployment or vendor distribution under unverified rights.

## هدف و قواعد معماری

گزارش‌ساز عمومی مبتنی بر مدل داده و مجوزهای Twenty برای موجودیت‌های مجاز استاندارد و سفارشی؛ طراح مستقل، منابع داده مجاز، روابط، فیلتر، مدیریت قالب، چاپ و خروجی. دو نوع provider: نسخه تثبیت‌شده سند (historical immutable) و گزارش عمومی روی داده فعلی (live authorized). هیچ اتصال مستقیم به SQL/credential توسط Designer؛ هیچ محاسبه مالی رسمی توسط قالب؛ عدم دسترسی به اطلاعات فضای کاری دیگر، فیلدهای محرمانه، اجرای کد/درخواست شبکه دلخواه. حفظ موتور رسمی React-PDF و قرارداد پیش‌فاکتور فعلی. Stimulsoft فقط یکی از adapterها، نسخه و قرارداد font/PDF repair قفل‌شده، امکان تعویض موتور. قدیمی بودن و ریسک licensing/security ممکن است انتخاب موتور نهایی را تغییر دهد؛ تصمیم بعد از بررسی مستند، نه بازنویسی بی‌دلیل.

No new branch/port/DB without separate owner authorization; use existing Dev and fast loop. No vendor libraries, keys, fonts or restricted assets in Git without rights. No global patch in main CRM realm; isolate engine at code/network/resource boundary. Use synthetic data until permissions and runtime are proven. Existing official document output never silently switches to this engine. Existing Goal 040 precedence is unchanged. Architect owns architecture; Cursor execution when approved. Each task has independent commit/push, focused tests, real user scenario and recovery update; no repeated broad loops. Each review stops before next package. Technical and owner acceptance recorded separately; BLOCKED is not PASS. A license blocker precludes executing that engine under unverified rights; design interfaces with synthetic fixtures or alternate permitted engine only with architect decision.

## بسته ۱ — معماری و موتور

### RPT01 — معماری و انتخاب موتور
Dependency: owner explicitly resumes + archive reviewed. Inventory existing reporting/metadata/permission/sealed-document services, decide module boundaries, data provider and engine interface; separate official document and general reports, decide license/maintained-engine feasibility early, record ADR and threat model. Do not copy POC into product blindly. Define schemas, identifiers, resource bounds and compatibility policy.
Technical acceptance: explicit decisions + dependency graph, no duplicate financial authority, no product engine activated. User test: view a clickable mock of report/template flow and choose scope/engine constraints.

### RPT02 — محیط ایزوله Stimulsoft و PDF فارسی
Dependency RPT01 and verified permission for trial/development. Preserve actual tested POC; isolate Designer/Viewer/global save hook from CRM (sandboxed runtime, strict data/IPC boundary, no arbitrary URL or network, scoped font/GSUB/repair); route custom/native Save through same validated PDF pipeline. Remove raw fallback; no claim based on file size. If engine unlicensed or insecure, BLOCKED and present alternative.
Technical acceptance: approved synthetic PDFs 5/30/100, actual downloaded bytes for both paths, pdffonts/outline/render/extraction, mixed FA/EN/ZWNJ, no host prototype/global bleed or unauthorized egress, official CRM PDF unchanged. User test: edit, save MRT, preview and print readable Persian in isolated designer.

### RPT03 — قرارداد عمومی موتور گزارش
Dependency RPT02 (or approved engine alternative). Implement typed engine interface, template format/version, capability discovery, render/preview/export errors, deterministic context, adapter-local repair, test double. Distinguish designer capability from export capability. Existing React-PDF path kept intact; no generic financial rewrite.
Acceptance: engine selection and validation through one interface; missing/unsupported engine refused, synthetic adapter contract tests and dependency boundaries; user can preview a template and see engine/error state.
**RR01 — STOP_FOR_OWNER_REVIEW:** working isolated designer, readable export and architecture decision; no CRM data connection yet.

## بسته ۲ — Metadata و روابط

### RPT04 — کاتالوگ پویای موجودیت‌ها
Dependency RR01. Authorized server-side discovery of existing native Metadata objects (standard + custom), stable workspace metadata identities, report-eligible allowlist/policy, localized aliases, exclude internal/secret objects. No browser-wide dump or DB schema introspection by designer.
Acceptance: new permitted custom object becomes selectable via catalog without engine code changes; forbidden and cross-tenant objects absent; deletion/rename compatibility tracked. User test: select standard and permitted custom entity in source picker.

### RPT05 — فیلدها و انواع داده
Dependency RPT04. Map native field types to engine-neutral schema with display/technical identity, nulls, composites, currency/decimal precision, dates/timezone and translation. Exclude protected fields and unsupported types with explanation; schema version and stale template diagnostics.
Acceptance: authorized field discovery, rename without broken technical ID, missing/incompatible field validation, no sensitive fields. User test: expand dictionary and drag authorized text/number/date fields.

### RPT06 — روابط و مسیرهای گزارش
Dependency RPT05. Derive relations from Metadata (MANY_TO_ONE/ONE_TO_MANY; many-to-many via junction, no fabricated primitive), stable cardinality and parent/child keys. Bound depth/fanout, cycles, pagination, dedup, join plan and permission checks at each hop. Bind safe logical tables and relations to engine dictionary, preserve aliases.
Acceptance: master/detail and junction fixture with exact records, zero-child/null link, cyclic/unauthorized path refused, no N+1/unbounded Cartesian product. User test: design Person/Company→quotation→lines report, and permitted junction example.
**RR02 — STOP_FOR_OWNER_REVIEW:** discover authorized dynamic entities, fields and relations; test on scoped synthetic or approved Dev records only.

## بسته ۳ — داده، امنیت و قالب

### RPT07 — پارامترها، فیلتر و دریافت داده
Dependency RR02. Typed parameter/filter/sort contract, server-enforced selection scope and original actor, reuse native query/authority; validated operators, bounded page/row/time/size limits, progress/cancellation, no arbitrary SQL or expression-driven data access. Snapshot vs live provider explicitly selected; no silent truncation.
Acceptance: scoped date/status/customer filters, exact results and totals, invalid filter/path rejected, cap/refusal and stable pagination. User test: filter permitted report and preview selected results.

### RPT08 — امنیت و جداسازی فضای کاری
Dependency RPT07. Object/field/row permissions at query and export, template CRUD and run/share ACL separate, tenant and actor bound to execution/cache, no embedded credentials or unrestricted script/connector/filesystem/network. Validate MRT on server (format, expressions, resources, limits), quarantine untrusted upload; isolated renderer, CSP/IPC and audit. Fail closed on permission revocation. Apply deny-first controls throughout RPT01–07 too, not postponed until here.
Acceptance: restricted role, cross-workspace ID, stale permissions, malicious MRT/external resource/oversized input, no leakage or egress; audit without sensitive payload. User test: allowed user runs report, restricted user sees only permitted records/fields.

### RPT09 — مدیریت و نسخه‌بندی قالب‌ها
Dependency RPT08. Native management area «قالب‌های چاپ و گزارش‌ها», authorized CRUD, default per document type/workspace, draft/published immutable template versions, engine/version/schema/fonts/assets metadata, compatibility checks, preview sample data, safe import/export and rollback. Persist through canonical server authority; localStorage not durable product storage.
Acceptance: create/edit/save/reopen, publish new version without mutating old, invalid import refusal, ownership/default uniqueness, version rollback policy. User test: create two A4 templates, set default, reopen and compare.
**RR03 — STOP_FOR_OWNER_REVIEW:** filters, permission boundaries and durable template management proven.

## بسته ۴ — اتصال محصول و تحویل

### RPT10 — اتصال به پیش‌فاکتور و سایر موجودیت‌ها
Dependency RR03. Existing record actions/context, select authorized template and preview/print. Quotation provider uses authenticated sealed revision and precomputed official totals/identity/date; draft clearly marked; no mutable live data substituted. Generic reports use current authorized provider. Preserve native navigation and current official PDF.
Acceptance: from actual Dev record choose template and print same canonical amounts; historical record unchanged after live data edits; unauthorized record/template refused. User test: compare official PDF and personalized copy of same quotation, run another permitted entity report.

### RPT11 — تولید PDF سمت سرور و حفظ تاریخچه
Dependency RPT10. Server-side adapter and resource-isolated execution, validated template/render context and output, no raw export route. Pin immutable version/assets/engine and sealed data reference for historical reproducibility; consider retention of actual bytes/hash with access controls. Re-prove target runtime (Linux/Node/production-equivalent) and all font/glyph/text/path tests, not only browser. Error handling and retry without duplicate history; no official engine replacement.
Acceptance: real server output 5/30/100 rows plus long/mixed fields, exact totals, embedded fonts/outline, render parity, historical stable revision and output policy; timeout and access failures. User test: download, print, reopen historical custom output.
 
### RPT12 — تحویل نهایی، امنیت و مجوز
Dependency RPT11. Independent final audit: license documented for deployment and distribution, maintained engine risk/alternatives, dependency inventory, actual UI/HTTP/DB/runtime evidence, security tests, load limits, template compatibility and existing official PDF regression; one coordinated build only when needed and authorized. Deployment/rollback and backup runbook, no production enablement by default.
Acceptance: no critical unclosed technical/security/license gates; artifacts and exact SHA; owner review. If old engine fails, block or decide a supported alternative rather than bypass license or hide defects.
**RR04 — STOP_FOR_OWNER_FINAL_REVIEW:** approved report designer, authorized dynamic data, durable templates and validated server PDF. Production release is a separate decision.

## دفتر پیشرفت

| Task | Status | Commit / evidence |
|---|---|---|
| RPT01 | NOT_STARTED | — |
| RPT02 | NOT_STARTED | — |
| RPT03 | NOT_STARTED | — |
| RPT04 | NOT_STARTED | — |
| RPT05 | NOT_STARTED | — |
| RPT06 | NOT_STARTED | — |
| RPT07 | NOT_STARTED | — |
| RPT08 | NOT_STARTED | — |
| RPT09 | NOT_STARTED | — |
| RPT10 | NOT_STARTED | — |
| RPT11 | NOT_STARTED | — |
| RPT12 | NOT_STARTED | — |

| Review | After | Status |
|---|---|---|
| RR01 | RPT03 | PENDING |
| RR02 | RPT06 | PENDING |
| RR03 | RPT09 | PENDING |
| RR04 | RPT12 | PENDING |

Per-task report: baseline and source tip, scoped changes/decisions, actual test commands/results and runtime identity, evidence and limitations, manual owner test URL and expected results, commit/push, architect decision, owner decision and next authorized step. No PASS for unexecuted test. Preserve evidence and gate status on chat loss.

**Next action now: archive-only handoff in POC recovery, not RPT01.** Reporting remains parked; Goal 040 remains independent and active. No product changes or runtime work by this document.

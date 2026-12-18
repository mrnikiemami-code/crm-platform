# T10 — Security, permissions, flags and scope (§19, §20, §21, E10, G53–G56)

Identities: `pilot.a@local.test` (role **Admin**: all settings and records) and `pilot.b@local.test` (role «دسترسی محدود به رکوردهای تخصیصی»: no settings authority; row-level predicate `person.assignee IS current member`). No role was created or widened.

## Authorization matrix

| Check | Method | Result | Class | Status |
|---|---|---|---|---|
| Authorized owner | all integration and browser workflows as pilot.a | succeed | INTEGRATION, BROWSER | PASS |
| Limited role, permitted read | browser W12: Person assigned to pilot.b, record tab card | card renders; «ارسال، اتصال و به‌روزرسانی فقط برای نقش دارای مجوز تنظیمات حسابداری فعال است.»; no send/link/review buttons; link contents hidden («مشاهده ارتباط حسابداری برای نقش شما مجاز نیست.») because the role cannot read `accountingPartyLink` | BROWSER | PASS |
| Limited role, CRM record outside its assignment | W12 (unassigned Person) + E10 | record status `FORBIDDEN`; card shows «برای این عملیات دسترسی کافی ندارید.»; no link data leaked | BROWSER, INTEGRATION | PASS |
| Limited role without create/update permission | E10 + W12 REST | `apply-parties` `FORBIDDEN`, `preview-party-push` `FORBIDDEN`, `execute-party-push` `FORBIDDEN`, `preview-parties-page` `FORBIDDEN`; row counts unchanged | INTEGRATION, BROWSER | PASS |
| Unauthorized API request | E10 anonymous `apply-parties` | HTTP `403` | INTEGRATION | PASS |
| Cross-workspace customer id | E10 preview push for customer id `00000000-0000-4000-8000-000000000001`, which is not a record of this workspace (the ORM is workspace-scoped, so another workspace's record is resolved the same way; no second workspace was created, §3) | `FORBIDDEN` | INTEGRATION | PASS |
| Unauthorized/other accounting connection | E10 preview with connection id `00000000-0000-4000-8000-000000000002`, not a connection of this workspace | `CONNECTION_INACTIVE` | INTEGRATION | PASS |
| Client-forged identity ignored | E10 apply with forged body fields `workspaceId` and `actor.workspaceMemberId` | ignored: the server uses the authenticated context and its own plan; the row is judged on its real data (`PARTY_TYPE_UNKNOWN`), nothing written | INTEGRATION | PASS |
| API key / app-only caller on a user-required operation | dispatch spec: `party-record-status` and party writes with an application context | `FORBIDDEN`; worker never called | UNIT | PASS |
| Settings authority vs record permission separated | `party-record-status` reads the CRM record with `unionOf: [roleId]`; actions and operation history need `accountingConnection` settings authority | dispatch spec "shows a record link to readers but keeps actions and history behind settings authority" | UNIT + BROWSER W12 | PASS |
| Worker execution scope | `apply-parties` runs the worker without the user's workspace identity; the server applies with the delegated authenticated user context; the original actor is stamped (`027d9706-…`) | integration G43 | INTEGRATION | PASS |

## Sensitive data

- Party preview rows are projected server-side to identity and review fields only (`projectPartyPreview`): credit limit, payment terms, settlement days, ledger codes and raw vendor observations never reach the browser through the mapping screen (dispatch spec "projects customer preview rows to identity and review fields only").
- Balance, credit and Cardex remain behind the existing `customer-finance` authority; T10 added no financial report (T12).
- Committed evidence uses synthetic fixtures only (tags `T10F…`, `T10B…`, generated national codes starting with `7`/`8`, synthetic mobiles). Tokens are minted in memory and never written; auth states live in `%TEMP%`, outside the repository. No connection secret is read or logged.

## Flags and capability gates (§20)

| Check | Result | Status |
|---|---|---|
| `ACCOUNTING_OUTBOUND_ENABLED=false` ⇒ zero remote mutation | preview `canExecute=false`, `blockedCode OUTBOUND_DISABLED`; execute `OUTBOUND_DISABLED`; vendor md5 unchanged; no ledger claim (G55) | PASS |
| Previous flag values recorded and restored | before `{ACCOUNTING_OUTBOUND_ENABLED: true, ACCOUNTING_DOCUMENT_EXPORT_ENABLED: true}`; restored in `finally`; cleanup re-reads both (integration and browser) | PASS |
| Document export not enabled for customer tests | `ACCOUNTING_DOCUMENT_EXPORT_ENABLED` never written by T10 suites | PASS |
| Inactive connection | `CONNECTION_INACTIVE` (E06 retirement, E10) | PASS |
| Mock-only execution / no live Asan (G56) | fixture connections `mock`, default connection `mock` (asserted at browser start); `nonMockOperationsThisRun 0`; no Asan credentials used | PASS |
| Live writes prohibited independently of flags | the Asan adapter is not instantiated by any T10 path; Mock adapter is selected by connection `adapterId` | PASS (STATIC) |

## Boundary (§21)

Not implemented, verified in the diff: salesperson / VisitorID mapping, issuer legal profile or snapshot, seller authorization (T11); price-list recommendation, settlement-term or due-date workflow, balance/credit/Cardex reporting, financial audit module (T12); no new quotation export behaviour. Source observations needed later (`accountGroup`, ledger codes, settlement days, credit) stay in the link `sourceProfile` untouched.

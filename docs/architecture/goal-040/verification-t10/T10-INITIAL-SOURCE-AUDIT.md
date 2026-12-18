# T10 — Initial source audit (§2, §4, §5)

Evidence class: **STATIC** (source inspection on branch `feat/crm129-g040-fast-dev`), with each finding closed by the **INTEGRATION** / **UNIT** proof named in the last column.

## Entry gate and baseline (§1)

| Check | Result |
|---|---|
| Required baseline `8b03762b247251cb5690b254d64942d42f2be68a` is an ancestor of HEAD | yes (`git merge-base --is-ancestor` exit 0, checked before source changes) |
| HEAD before T10 source changes | `5035645` (T09 gap closure, fast-forward pushed) |
| R03 owner acceptance | explicitly confirmed by the owner in this session ("Yes, R03 is explicitly accepted by the owner") |
| T09 residual gaps | owner chose "close the gaps first (G04, browser-driven transfer G50)"; closed and pushed in `5035645` before T10 |
| Architect authorization | owner answered "Yes, T10 start is authorized" |
| Installed app at start | `0.1.117` (now `0.1.120`, see T10-BUILD-DEPLOYMENT) |

## Canonical documents read (§2)

`CRM-129-GOAL-040-20-TASK-EXECUTION-ROADMAP.md`, `CRM-129-GOAL-040-ASAN-INTEGRATION-PLAN.md`, `PROGRESS.md`, `ARCHITECTURE-DEBT.md`, `CRM129-LOCALHOST-ORIGIN.md`, `goal-038/ASAN-DOMAIN-AND-WIRE-CONTRACT.md`, `verification-fast-dev/closure-customers.log` (historical 29/29), T09 final closure evidence and acceptance matrix.

## Component inventory and classification (§4)

| Component | Location | Classification | Reason |
|---|---|---|---|
| `AccountingPartyApplyService` | `twenty-server/.../services/accounting-party-apply.service.ts` | REUSE_AND_FIX | per-row transaction and locks correct; extended with explicit link target, per-category counts, explicit profile update, link reconciliation of uncertain pushes; **defect fixed**: ORM reads an unset text column as `''`, so `externalDocumentId = ''` was not treated as "no identity reported" |
| `AccountingPartyOutboundService` | `.../accounting-party-outbound.service.ts` | REUSE_AND_FIX | durable claim, IN_FLIGHT, conditional completion kept; extended with already-completed reporting, actor stamping, unsupported-field list, positive-integer vendor id guard, Mock vendor lock; **defect fixed**: plan selected composite fields (`name`, `phones`, `address`) directly, which the workspace ORM rejects |
| `AccountingPartyWriteGuardService` | server | REUSE_UNCHANGED | the app may write accounting customer fields on native Person/Company only inside an in-process scope bound to the exact authenticated user, object, operation and record, with a verified actor stamp |
| `AccountingOperationDispatchService` | `.../accounting-operation-dispatch.service.ts` | EXTEND_EXISTING | added `party-record-status` (record surface), party preview projection (strips credit/terms/ledger observations), Mock vendor lock for item push/export |
| `AccountingConnectionAuthorityService` | server | REUSE_UNCHANGED | exclusive connection lock on retire/settings |
| `QuotationPermissionService` | server | REUSE_UNCHANGED | `resolveSettingsAuthority`, `resolveRoleId` |
| `WorkspaceOrmManager` | server core | REUSE_UNCHANGED | real transactions and role-scoped repositories (`unionOf: [roleId]`) |
| Connection / identity lock utilities | `utils/accounting-connection-lock.util.ts` | EXTEND_EXISTING | added `acquireMockVendorStateLock` (taken last) |
| Accounting import service (worker) | `quotation/src/services/accounting-import.service.ts` | EXTEND_EXISTING | explicit link target, field-scoped profile update, reviewed versions, specific refusal codes |
| Party outbound logic (worker) | `quotation/src/services/accounting-party-outbound.service.ts`, `logic-functions/accounting-outbound.ts` | EXTEND_EXISTING | full-replacement preview (changes / preserved / unsupported), candidates for explicit linking, `blockedCode` with `canExecute` |
| Party matching / import-plan policies | `accounting-party-identity.service.ts`, `domain/accounting/import-plan.ts` | EXTEND_EXISTING | stable `conflictCode`, reverse-link index, `changeKind`, `profileChanges`, `crmUpdatedAt` |
| Native Person/Company mapping | `partyCrmFields`, `buildPartyOutboundProfile` | REUSE_AND_FIX | inbound mapping kept; outbound select corrected (above) |
| Party query/mutation builders | app record API | REUSE_UNCHANGED | |
| Accounting adapter contract | `domain/accounting/adapter.ts` | REUSE_UNCHANGED | |
| Asan party wire mapping | `adapters/asan/asan-customer.ts` | REUSE_UNCHANGED | no vendor call in T10 |
| Mock adapter + fixtures | `adapters/mock/mock-adapter.ts`, `mock-profiles.ts` | REUSE_AND_FIX | `mock-*` ids incompatible with outbound readback (§5.3); writable fields not limited to Asan contract; update not full replacement |
| Mock durable storage (T09) | `core."keyValuePair"` `acct-mock-catalog:v1:<connectionId>` | REUSE_AND_FIX | single-document state without compare-and-set ⇒ lost updates under concurrency (§5.4) |
| Accounting party link object | `_accountingPartyLink` | REUSE_UNCHANGED | no schema change |
| Operation ledger | `_accountingSyncOperation` (`PARTY_CREATE`, `PARTY_UPDATE`) | REUSE_UNCHANGED | LINK uses the mapping + `RECONCILED_BY_LINK`, no new kind |
| Accounting customer section (settings) | `components/accounting/accounting-customer-section.tsx` | EXTEND_EXISTING | type/state/conflict filters, per-category result panel, linking dialog |
| Outbound customer actions | `accounting-party-ui.tsx` (extracted shared flow) | EXTEND_EXISTING | preview/confirm/link flow shared by settings and record surfaces |
| Native Person/Company record surface | existing «اسناد حسابداری» record tab (`accounting-documents.tsx`) | EXTEND_EXISTING | `AccountingCustomerLinkCard` added inside the existing tab; no new tab |
| Shared dialogs / notifications / search / pagination | `confirmAccountingAction`, `enqueueSnackbar`, bounded `preview-parties-page` | REUSE_UNCHANGED | |
| Any component | — | MISSING_REQUIRED: none | every capability reused or extended; no parallel model or service |

## Focused findings (§5)

| # | Question | Finding at baseline | Correction | Proof |
|---|---|---|---|---|
| 5.1 | Is explicit link to an existing unlinked remote customer implemented? | Outbound exposed CREATE/UPDATE only. A CREATE for a customer that already exists remotely was simply refused. | Linking is a local mapping write, so it reuses the **inbound** authority (`apply-parties` with explicit `internalPartyId` + `partyType`) instead of a second customer write path. Outbound preview now returns `blockedCode: ASAN_CUSTOMER_ALREADY_EXISTS` with the matching vendor candidates; the UI offers «اتصال به این مشتری». The link closes any uncertain push for the same customer as `CANCELLED / RECONCILED_BY_LINK` in the same row transaction. | E03 (`vendorCopiesAdded: 0`, `nextMode: UPDATE`), E07, browser W09 |
| 5.2 | Inbound transaction semantics | Each row commits independently in its own Workspace ORM transaction; a whole-batch rollback is **not** claimed. | Kept. Results are now reported per row (`CREATED_CUSTOMER`, `LINKED`, `LINK_UPDATED`, `PROFILE_UPDATED`, `UNCHANGED`, `REFUSED`) with counts incl. `notProcessed`; the UI shows written vs. not-processed after a failing batch. | G29, E05, browser W14 |
| 5.3 | Mock identity compatibility | Mock fallback created `mock-<n>` ids (historical log shows `mock-party-7`) while the outbound authority accepts only a positive integer vendor id. | Mock now assigns a positive integer above 100 like Asan `PersonCode`; production validation unchanged; a link to a non-numeric id is refused before any worker call (`ACCOUNTING_PARTY_REMOTE_ID_INVALID`). | server spec "refuses a link whose vendor identity is not a positive integer…", G32 (`externalPartyId: 1124691076`) |
| 5.4 | Mock durability | Customer writes are part of the T09 KV document and are visible across requests/workers; but the document is read-modify-write without compare-and-set. | Every mutating Mock request takes `acquireMockVendorStateLock` last, after customer/item/quotation locks, held until the worker returns. No new storage. | E06 `distinct` writes both present, `catalogPreserved: true`; G50/G51 |
| 5.5 | Outbound reconciliation | Durable claim committed before dispatch, IN_FLIGHT, conditional completion and `MANUAL_EXPORT_REQUIRED` present. | Kept; added explicit already-completed result, replay block for open states, pre-write refusals recorded as not sent (re-claimable), second exact read after claim. No blind replay. | E07, E08, G45/G46, server spec "records a pre-write worker refusal as not sent…" |

## Defects found by real execution (not visible to mocked unit tests)

1. **Outbound composite select** — `AccountingPartyOutboundService.plan()` selected `name`, `phones`, `emails`, `address` directly; the Workspace ORM only accepts composite sub-columns. Every real outbound preview failed. Fixed to select sub-columns (`nameFirstName`, `phonesPrimaryPhoneNumber`, `accountingAddressAddressStreet1`, …); regression spec "reads composite customer fields through their ORM sub-columns".
2. **Empty-string vendor identity** — the ORM returns `''` for an unset `externalDocumentId`; the link reconciliation filter tested only `null`, so a `FAILED_RETRYABLE` push with no reported identity stayed open after an explicit link. Fixed with `isNonEmptyString`; regression spec operation `open-empty`.
3. **Customer table status cell layout (D05)** — found by reviewing the 0.1.119 browser screenshots (`browser/t10b-1440x900-W14-result-1797580779526.png`): the host table cell is a flex row, so the T10 conflict reason was squeezed beside the status badge (one word per line) and the long badge «پیشنهاد اتصال به مشتری موجود» overflowed under the «بررسی تغییرات» button. Fixed in 0.1.120 by stacking badge and reason in a column at full cell width and widening the status column minimum (name column narrowed by the same amount, table minimum width unchanged at 840px). Re-verified by the full browser suite on 0.1.120.

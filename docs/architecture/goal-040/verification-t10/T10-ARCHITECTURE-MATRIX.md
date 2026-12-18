# T10 — Architecture matrix, lock audit and final architecture audit (§4, §16, §30)

## Capability matrix (§4)

| Capability | Existing implementation | Defect or gap | Required correction (done) | Class |
|---|---|---|---|---|
| Inbound preview | `preview-parties-page` (worker planner, bounded paging, snapshot cache) | no stable conflict reason; credit/terms visible in rows | `conflictCode`, `changeKind`, `profileChanges`; dispatch `projectPartyPreview` keeps identity/review fields only | EXTEND_EXISTING |
| Inbound create Person/Company | `AccountingPartyApplyService` per-row tx | — | kept | REUSE_UNCHANGED |
| Inbound link existing | same service (`LINK_SUGGESTED`) | no explicit operator-chosen target; link could carry profile fields | explicit `internalPartyId`/`partyType` selection; link never edits CRM fields; field-scoped `updateProfile` only | EXTEND_EXISTING |
| Inbound result reporting | aggregate `createdParties/createdLinks/refused` | unchanged rows reported as refused; no not-processed count | per-row `results` + `counts` (created, links, updated links, profile updates, unchanged, refused, notProcessed, reconciledOperations) | REUSE_AND_FIX |
| Outbound create/update | `AccountingPartyOutboundService` + worker | composite select defect; `mock-*` ids; partial-merge update | sub-column select; integer ids; full replacement with carry-forward | REUSE_AND_FIX |
| Outbound link existing remote | — (CREATE refused only) | gap | reuse inbound authority with explicit target; outbound preview returns candidates and `ASAN_CUSTOMER_ALREADY_EXISTS` | EXTEND_EXISTING (no new write path) |
| Outbound preview | CREATE/UPDATE plan | no preserved/unsupported list | `changes`, `preserved`, `unsupported`, `candidates`, `blockedCode`, fingerprint binding | EXTEND_EXISTING |
| Readback | worker readback after write | — | kept; positive-integer id, type, profile identity, version checked before `SUCCEEDED` | REUSE_UNCHANGED |
| Operation ledger | `_accountingSyncOperation` PARTY_CREATE/PARTY_UPDATE | empty-string identity defect | `isNonEmptyString`; LINK closes open pushes as `RECONCILED_BY_LINK` | REUSE_AND_FIX |
| Mock durability | KV document per connection | lost update under concurrency | `acquireMockVendorStateLock` (last) | REUSE_AND_FIX |
| Record surface | «اسناد حسابداری» record tab | no customer relationship view | `AccountingCustomerLinkCard` inside the existing tab + read-only `party-record-status` | EXTEND_EXISTING |
| Settings surface | accounting customer section | no type/conflict filter, no per-category result | filters, result panel, linking dialog | EXTEND_EXISTING |
| Permissions | `QuotationPermissionService`, role-scoped ORM | — | reused unchanged; record status reads with caller role | REUSE_UNCHANGED |

No `MISSING_REQUIRED` component remained: every capability was delivered by reusing or extending an existing authority.

## Lock audit (§16)

All locks are PostgreSQL transaction-scoped advisory locks keyed by workspace.

| Path | Acquisition order |
|---|---|
| Inbound `apply-parties` | outer tx: connection work lock (shared) for the whole request → per row tx, keys sorted lexically: `accounting-party-customer` (workspace, type, CRM id) → `accounting-party-identity` (workspace, nationalCode / economicCode) → `accounting-party-source` (workspace, connection, external id) |
| Outbound preview/execute | outer tx: connection work lock (shared) → `accounting-party-customer` → `accounting-party-identity` (sorted) → `accounting-mock-vendor-state` (Mock only, mutating only) → finish tx: `accounting-party-source` |
| Item push / quotation export | connection work lock → `accounting-quotation-work` (export) → `accounting-mock-vendor-state` |
| Connection retire / settings | connection **exclusive** lock (`AccountingConnectionAuthorityService`) |

Result: one global order (connection → customer → identity → source; Mock vendor state is always the last lock of a request that writes the Mock). No inversion between inbound and outbound; no second locking system. The durable claim is inserted in a separate short transaction that commits before dispatch while the outer transaction keeps the customer/identity locks. Real concurrency evidence (not mocked locks): T10-REAL-CONCURRENCY.

## Final architecture audit (§30)

Diff inspected: `git diff 5035645 -- packages/` (24 modified files, 2 new UI files, 3 new verification scripts). New entry points: only the dispatch action `accounting-import-party-record-status` (read-only, user auth required, record read with the caller's role) and the `AccountingCustomerLinkCard` UI inside the existing record tab.

| Audit item | Verdict | Evidence |
|---|---|---|
| No parallel customer architecture | PASS | native `person`/`company` only; link object unchanged |
| No duplicate integration service | PASS | link reuses `AccountingPartyApplyService`; outbound reuses `AccountingPartyOutboundService` |
| No unauthorized schema changes | PASS | no object/entity/migration file in the diff; SDK plan after apply: "No changes" (`logs/sdk-plan-after-apply-0.1.119.log`, `logs/sdk-plan-after-apply-0.1.120.log`) |
| No unsupported vendor field write | PASS | Mock writable = Asan writable; preview `unsupported` list; E09 |
| No bypass of native record permissions | PASS | role-scoped repositories; W12 unassigned record ⇒ `FORBIDDEN` |
| No automatic identity merge | PASS | multiple hits ⇒ conflict; T10-IDENTITY-CONFLICT-MATRIX |
| No false success | PASS | E07/E08 `ACCOUNTING_PARTY_OUTCOME_UNCONFIRMED`, ledger not `SUCCEEDED` |
| No unsafe replay | PASS | `ACCOUNTING_PARTY_REPLAY_BLOCKED`; already-completed reported |
| No partial local customer/link state | PASS | E05 rollback, no orphan |
| No cross-workspace access | PASS | E10 `foreignCustomer: FORBIDDEN`; locks and ORM context keyed by workspace |
| No loss of remote-only fields | PASS | E09 preserved list |
| No Mock durability regression | PASS | G50/G51/G52; T09 price-transfer re-run (T10-REGRESSION-RESULTS) |
| No corruption of T09 price/version behaviour | PASS | preservation digests (T10-HISTORICAL-PRESERVATION) |
| No hidden accounting write on CRM save or quotation save | PASS | no hook added on native save; every vendor write is an explicit `execute-party-push`; flags-off G55 |
| No T11/T12 implementation | PASS | no salesperson/visitor, issuer, price-list recommendation, settlement or new finance report code in the diff |

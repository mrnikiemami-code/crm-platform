# EPI POC hardening — response to the architect review

**Status: `READY_FOR_ARCHITECT_EPI_POC_REVIEW`**

Assignment: [EPI architect review](EPI-ARCHITECT-REVIEW.md) (`4b9ccc59af9`). Same branch `feat/crm129-g040-fast-dev`, Dev `:3001` (server `:3002`), fixture users, roles and records only. No owner role, user or record was edited, no Enterprise/licence path was touched, no real entity was enrolled, T19 stayed `PREFLIGHT_OFF` and no Asan request was made. Quotation stays at 0.1.141 (not reinstalled). Evidence lives in [`hardening/`](hardening/).

## What changed in the product

The mutable scope-field marker no longer decides anything. Registration lives in one protected per-workspace declaration (`core."keyValuePair"`, key `ENTITY_PERMISSION_SCOPE_DECLARATION`, type `CONFIG_VARIABLE`, no user/application). It stores only stable universal identifiers (registry + anchor field, designated anchors, bindings) plus an audit trail (action, actor user-workspace, subject id, time; no secrets). It is changed only through ROLES-guarded metadata mutations that validate native metadata first:

- `registerEntityPermissionScopeRegistry`, `designateEntityPermissionScopeAnchor`, `registerEntityPermissionScopeBinding`, `retireEntityPermissionScopeSubject`, `forgetEntityPermissionScopeSubject`, query `entityPermissionScopeDeclaration`.
- The registry anchor field must be an active **unique** text field (native unique index, also covering soft-deleted rows). A binding is refused while any record is already linked to the bound object through another relation (pre-existing references cannot be grandfathered in).
- Anchors must be designated, active, ordinary custom objects of the same workspace, outside any registry or binding.

Evaluation is fail closed:

- Absent declaration: the workspace is unregistered and keeps native behaviour.
- Malformed, soft-deleted or wrong-type declaration: every custom object is denied.
- Missing, inactive or mismatched dependencies: the affected subject is denied. This covers the registry, anchor field, anchor object, scope field, a retargeted relation and a FILES field on a bound object.
- Retire: the subject is denied immediately. Forget: refused while registry rows or bound records still name the subject.

The gate stays inside the existing row-access policy and repository write paths (no new role/ACL store, no UI masking, no per-entity code). Reference reads require a live (non-deleted) target admitted by the full target policy, and the host object still needs its own base permission. Detach (null), re-link, rename of a referencing row, restore of a scoped record and async export are refused at the server.

Deployment: **one Fast Build** of `twenty-server` in this task (`dist` compiled 09:48, later than every non-test source file), copied into server and worker containers, no image rebuild. [`deploy-hash-parity.txt`](hardening/deploy-hash-parity.txt): 34 compiled permission-scope files, aggregate `ea02b900…` identical for local `dist`, `twenty-server-1` and `twenty-worker-1`.

## Runs

| Run | Fixtures | Result | Evidence |
|---|---|---|---|
| Pre-fix reproduction on `03095c05e59` | marker era | A1/A2/A3 all reproduced (5 findings) | `reproduction-evidence.json` |
| Declaration replay on marker-era fixtures | marker era | 7/7 | `declaration-replay-evidence.json` |
| Setup + verify (original POC-01..08) | `epi4`, 2,550 work records + 120 follow-ups | 4/4 + 69/69 | `verify-evidence-1797922160656.json`, `query-plans-1797922160656.txt` |
| Hardening A1–A6 | `epi4` | 47/47 | `hardening-epi4-evidence.json` |
| Browser, distinct sessions, Microsoft Edge | `epi4` | 13/13 | `ui-evidence.json`, `ui-*.png` |
| Regression (existing rules, Quotation, T19) | `epi4` | 16/16 | `regression-evidence.json` |
| Concurrency with reads and writes | `epi5` | 4/4 | `hardening-epi5-a5-evidence.json`, `setup-epi5-evidence.json` |

The earlier `epi3` cycle is archived as `*-epi3-*` (superseded by `epi4`, same assertions minus the additions below). Each cycle was cleaned up before the next one started.

## Findings matrix

Legend: **PASS** = executed live against Dev with SQL/API/browser assertion; **REFUSAL** = executed live, server refuses the path explicitly; **SOURCE** = source audit or unit test only; **BOUNDARY** = disclosed limit, not claimed.

### A1 — fail closed when registration changes

| Item | Class | Evidence (`hardening-epi4-evidence.json`) |
|---|---|---|
| Malformed declaration denies every custom object (list, by-id read, write); standard objects unaffected; stays closed across a server+worker restart | PASS | `a1.malformed-…`, `a5.restart-while-malformed-stays-closed` |
| Soft-deleted / wrong-type declaration denies every custom object | PASS | `a1.soft-deleted-…`, `a1.wrong-type-…` |
| Restoring the exact row reopens exactly (1,301 Tehran) | PASS | `a1.restored-…`, `a1.reinstated-…` |
| Retire registry / Tehran anchor / work binding: list, by-id and write closed, then re-register restores | PASS | `a1.retire-*` |
| Anchor field, scope field and **anchor object** deactivation fail closed, reactivation restores | PASS | `a1.*-deactivation-fails-closed` |
| Scope field **deleted**: follow-ups closed for list, by-id and write; work records unaffected | PASS | `a1.scope-field-delete-fails-closed` |
| Scope relation retarget refused natively; scope stays exact | REFUSAL | `a1.scope-field-retarget-refused-or-closed` |
| Old marker settings are inert (writing them changes nothing) | PASS | `a1.field-settings-cannot-alter-registration` |
| Every change audited (93 entries in the final row); members refused on mutations and query | PASS | `a1.declaration-changes-audited`, `a1.declaration-mutations-require-roles-setting`, `declaration-final.json` |
| Cleanup order: retire (deny) first, then remove by ledger id | PASS | `cleanup-epi4-evidence.json`, `cleanup-epi5-evidence.json` |
| Deleting the declaration row in the database returns the workspace to unregistered | BOUNDARY | `a1.boundary.row-deleted-in-database-returns-to-unregistered`: needs a database superuser; no API writes this key (config storage only writes `workspaceId IS NULL`, key-value service only accepts typed keys) |
| Batch/migration/app-apply metadata paths | SOURCE | Same evaluation applies because state is re-validated against current metadata on every cache recompute; app apply of these objects was not executed |

### A2 — anchor and registry invariants

| Item | Class | Evidence |
|---|---|---|
| Undesignated anchor, scoped/standard/registry object as anchor, plain object as registry refused | REFUSAL | `a2.only-designated-custom-anchors` |
| Missing anchor id refused (`anchor object not found`) | REFUSAL | `a2.missing-anchor-object-refused` |
| Foreign-workspace object id | SOURCE | Resolution only through the caller workspace's metadata maps, so it takes the refusal path above |
| Second registry row for an anchor refused (unique index) | REFUSAL | `a2.second-registry-row-for-anchor-refused` |
| 8 concurrent creates: exactly one winner | PASS | `a2.concurrent-registry-creates-single-winner` |
| Soft-deleted registry row closes the team and still blocks a replacement; restore reopens | PASS | `a2.soft-deleted-registry-row-blocks-replacement-until-restored` |
| Registry key immutable (repoint refused), member self-grant refused, standard anchor refused | REFUSAL | verify `write.registry-writable-only-by-operator-with-valid-anchor` |
| Forget refused while a registry row names the anchor | REFUSAL | `a2.anchor-lifecycle-retire-forget-guarded` |
| Broad-default and admin roles without explicit anchor grant see nothing | PASS | verify `team.broad-default-role-fails-closed`, `team.workspace-admin-broad-default-fails-closed` |
| Concurrent declaration changes serialised (no lost update) | PASS | `a5.concurrent-declaration-changes-serialised` |

### A3 — references

| Item | Class | Evidence |
|---|---|---|
| Legacy pre-linked rows (inserted directly in SQL) only readable with a live, readable target | PASS | `a3.reference-read-requires-live-readable-target` |
| Host object needs its own base permission | PASS | `a3.reference-host-needs-its-own-base-permission` |
| Detach to null, re-link, rename of other/deleted references refused | REFUSAL | `a3.reference-writes-guarded-including-detach` |
| Reverse nested reads scoped | PASS | `a3.reverse-nested-reference-scoped` |
| Soft-deleted scoped target not restorable | REFUSAL | `a3.soft-deleted-scoped-target-stays-unrestorable-by-api` |
| Binding refused while references exist (incl. `timelineActivity` morph target) | REFUSAL | `a3.binding-reregistration-refused-while-references-exist`, replay `replay.binding-refused` |
| Note/attachment/task link to scoped records refused; events and timeline suppressed | REFUSAL / PASS | verify `secondary.*`, `a6.attachment-link-to-scoped-record-refused` |
| Realtime push | SOURCE | Database events for scoped roots are not emitted, so nothing reaches realtime or the worker (worker side executed in A5) |

### A4 — team proof

| Item | Class | Evidence |
|---|---|---|
| Tehran A and B: two different users, same native role, same scope (1,301 each) | PASS | `a4.two-users-same-role-same-scope` |
| API: A is assignee; B sets `progressNote`, A reads it and changes `name`, B reads both; SQL confirms values, `updatedBy` per step, unchanged assignee and scope | PASS | `a4.team-members-share-assigned-record-sql-confirmed` |
| **Browser**, two concurrent sessions: B edits `Progress note` inline, A reloads and sees it, A edits it again, B sees A's value; SQL confirms `updatedBy` B then A, assignee and scope unchanged | PASS | `ui.team.inline-edits-visible-across-sessions-sql-confirmed`, `ui-team-a-sees-b.png`, `ui-team-b-sees-a.png` |
| Esfahan: Tehran record by direct URL renders an empty untitled shell; a real inline edit attempt does not change the row | PASS | `ui.esfahan.tehran-record-url-not-rendered-and-edit-not-persisted`, `ui-esfahan-tehran-record-url.png` |
| Esfahan API update of the Tehran record refused | REFUSAL | `a4.other-team-refused` |
| Supervisor: base `epiWorkRecord` read+update true, anchors read-only, reads 2,551, update refused and bulk update returns 0 rows | PASS | `a4.supervisor-base-update-true-anchors-read-only` |
| No-base user denied | PASS | `a4.no-base-permission-denied` |
| Read-only anchor gives read without update; grant set to none closes both users | PASS | `a4.revoke-removes-team-override-for-both-members` |
| **Override row removed** (`objectPermission` row count 0 in SQL): both users closed, B's update refused; re-adding restores | PASS | `a4.removing-explicit-override-row-closes-team` |
| Table counts in four browser sessions equal SQL scope counts | PASS | `ui.*.table-count-matches-sql-scope` |
| API key role and MCP intersection | PASS | verify `secondary.api-key-role-scoped`, `read.mcp-api-key-scoped` |

### A5 — concurrency, cache, restart, worker, lifecycle

| Item | Class | Evidence |
|---|---|---|
| Revoke/regrant loop with 3 concurrent readers: 2,331 / 2,269 observations, totals only `{full, 0}`, 0 leaked rows | PASS | `a5.concurrent-revoke-loop-never-partial-or-leaking` (epi4, epi5) |
| **24 committed changes** (8 role revoke/regrant + 4 binding retire/re-register pairs) under 2 readers + 2 writers: 6,919 reads, 1,298 writes to distinct records | PASS | `a5.concurrent-role-and-binding-changes-with-reads-and-writes-linearized` (`hardening-epi5-a5-evidence.json`) |
| — requests started after a commit and finished before the next change: closed reads opened 0 / 4,088, open reads denied 0 / 2,589, closed writes accepted or persisted 0 / 676, open writes lost 0 / 542, accepted≠persisted 0 | PASS | same |
| — requests straddling a change: 242 reads (none leaked), 80 writes (39 accepted, each persisted exactly as reported) | PASS | same |
| Restart of server and worker: scope preserved, old token still scoped | PASS | `a5.restart-preserves-declared-scope` |
| Worker: unscoped create produces 1 timeline row, scoped create produces 0 | PASS | `a5.worker-processes-unscoped-events-and-receives-none-for-scoped` |
| Lifecycle (markers inert, field deactivate/delete, anchor object deactivate, registry/anchor/binding retire, retarget, wrong relation) for list, count, by-id and write | PASS / REFUSAL | A1 rows above, verify `second-entity.*` |

**Linearization point:** a request's authorization (role permissions and declaration) is resolved once when its workspace context is built, before any query. A committed change (mutation returned) is visible to every request whose context is built afterwards; an in-flight request finishes under the snapshot it started with. The window table above is the executed proof; no stale regrant or stale denial was observed after a commit.

### A6 — export, files, automation

| Item | Class | Evidence |
|---|---|---|
| Real client CSV download (native `EXPORT_CSV` flag on the fixture role, removed afterwards): 1,302 rows = SQL scope, 0 Esfahan rows, no restricted column; command hidden without the flag | PASS | `ui.tehran.real-csv-contains-only-own-scope`, `ui.tehran.export-hidden-without-native-flag`, `ui.tehran.export-flag-removed` |
| Async export subscription refused for admin and member (`IS_ASYNC_CSV_EXPORT_ENABLED` absent; not enabled) | REFUSAL | `a6.async-export-refused` |
| FILES field on a bound object denies the object for everyone until removed | REFUSAL | `a6.files-field-on-bound-object-fails-closed` |
| Attachment link to a scoped record refused (so no signed link can exist) | REFUSAL | `a6.attachment-link-to-scoped-record-refused` |
| Manual workflow run in the worker acts as the initiator's role: plain step 1 row, scoped step 0 | PASS | `a6.automation-run-in-worker-is-scoped-by-initiator-role` |
| Roleless automation: a run without initiator falls back to the workspace admin role (scoped as above); the bypass branch is only reachable if the workspace has no admin role | SOURCE | Unit test; not reproduced live because it would require deleting the admin role (outside the no-role-change constraint) |

## Scale, plan and index

`epi4` dataset: 2,550 work records (Tehran 1,300 / Esfahan 1,250) plus 120 follow-ups.

- Page query: p50 6 ms, p95 8 ms over 66 samples. Count query: p50 5 ms, p95 5 ms.
- Queries per request are identical for `first: 10` and `first: 60`: workspace member 2, registry 4, work record 2. There is no N+1.
- Pagination returns 21 × 60 + 40 rows, all in scope.
- Plan: the gate is a hash join inside `WHERE`, before `LIMIT` and `COUNT`. The registry probe uses `IDX_UNIQUE_3a6b68c21a3d5d3f46e8ed27b09` on `anchorObjectUid`, 0.6 ms execution.
- The work-record table is small enough that the planner picks a sequential scan. The btree index on `scopeId` exists, as does the one on `assigneeId`.
- No claim is made beyond this dataset.

## Unit tests, typecheck, lint, logs

- Unit tests: `npx jest` passed 6 changed suites, 67/67. The suites cover the gate, write refusal, declaration parse, explicit grants, row-access policy and the record-crud context.
- Typecheck: `npx tsgo -p tsconfig.json --noEmit` in `twenty-server` found 0 errors.
- Lint: oxlint (type-aware) found 0 warnings and 0 errors, and `oxfmt --check` is clean on all 33 changed server files. These are the two commands behind `lint:diff-with-main`, whose shell syntax does not run on Windows.
- Logs over the run window contain one `Invalid core mapping for workflow 31c14071…`. That is the fixture workflow created through the API: native workflow dual-write behaviour, unrelated to the gate. The worker logged no errors.

## Fixtures and inventories

- Removal was only by ledger id after ownership checks: retire, workflows, bindings, API keys, linked rows by exact id, objects, forget, users, roles.
- Final state: 0 `epi*` objects, roles, tables and active fixture users.
- [`inventory-comparison.json`](hardening/inventory-comparison.json) against the pre-task baseline (`inventory-before.json`, 14 roles, 3 active users) shows 76 identical digests and 2 differences, both attributed:
  - native onboarding key-value rows of the soft-deleted fixture users, plus the emptied declaration row kept for its audit trail;
  - revoked fixture API keys, which the native revoke route keeps as rows.
- The declaration row ends empty, with 93 audit entries (`declaration-final.json`).
- Disclosure: the `epi5` setup overwrote the `epi4` `setup-evidence.json`. Its assertions were the same 4/4, and the `epi4` ledger keeps the fixture ids.

## Not claimed

- **Database superuser:** a superuser can delete the declaration row, which returns the workspace to unregistered (BOUNDARY).
- **Roleless automation:** the bypass branch is covered by source audit and unit test only (SOURCE).
- **App apply:** app apply of registered objects was not executed (SOURCE).
- **Refused, not implemented:** delete, restore, merge and import of scoped records; async export; FILES fields and attachments on scoped objects; scope transfer. Any expanded capability needs separate design approval.

# ACCESS-01 — Architect correction progress

Baseline: `57efd03316f0a1dd5b985e8f1dbb20cbd1875e3d` on `feat/crm129-g040-fast-dev`. Engine architecture confirmed; no rewrite.

| ID | Finding | Status |
|---|---|---|
| C01.01 | A1 explicit policy skips implicit inheritance | DONE |
| C01.02 | A2 implicit inheritance fail-open on broken metadata | DONE |
| C01.03 | A3 creator rule with broken inherit links | DONE |
| C01.04 | A4 complexity budget not shared | DONE |
| C01.05 | A8/A9 validator and runtime path divergence | DONE |
| C01.06 | A7/A11 active policy lifecycle protection | PARTIAL |
| C01.07 | A6/A12 application sync / upgrade protection | PARTIAL |
| C01.08 | A5 cache invalidation proven for real | TODO |
| C01.09 | A10 real business group model | TODO |
| C01.10 | Integrated acceptance and delivery | TODO |

## Checkpoint — 2026-12-24

`ACCESS_01_PAUSED_FOR_EXECUTION_WORKFLOW_REPAIR`. Incomplete checkpoint, not a
delivery.

Completed subtasks (source in working tree, uncommitted before this checkpoint):

- C01.01..C01.05: code + unit tests written.

Incomplete subtasks:

- C01.06: drop guards exist (`record-access-dropped-metadata.util.ts`, object,
  field and object-permission validators, explicit-removal error in
  `ObjectPermissionService`). Missing: stable three-state marker for a cleared
  JSONB policy vs never-defined, unit tests for the guards.
- C01.07: `objectPermission` added to `WORKSPACE_OWNED_PROPERTIES_BY_METADATA_NAME`.
  Missing: unit test for `keepWorkspaceOwnedProperties`.
- C01.08: R10 acceptance scenario not written.
- C01.09: R11 Tehran/Isfahan business-group scenario not written.
- C01.10: acceptance run, E01-E04 evidence, final delivery not done.

Half-done changes / known errors:

- C01.06 guard ordering bug: the orchestrator runs objectMetadata and
  fieldMetadata builders before objectPermission, but
  `publishObjectPermissionRecordAccessEntries` is only called inside
  `validateFlatObjectPermissionDeletion`, so the object/field deletion guards
  read an empty or stale module-level array. Module-level array is also shared
  across workspaces.
- Cleared `recordAccessPolicy` JSONB (null) is indistinguishable from
  never-defined and reopens records.
- `node_modules/twenty-shared` resolves to a stale `twenty-shared/dist` (Dec 5);
  local `packages/twenty-shared/dist` copy is required before typecheck/tests.

Last test state: not re-run in this checkpoint. Baseline A01-A12 passed before
the correction work; correction unit tests have not been run since edits.

Exact resume point: C01.06 — pass the object-permission entries into the
object/field deletion validators through the existing migration maps instead of
the module-level publisher, add the stable cleared/active/never marker, add
guard unit tests, then C01.07 test, R10, R11 and C01.10.

## Notes

### C01.01 — explicit policy vs implicit inheritance (A1)

`build-record-access-gate.util.ts` no longer returns early when an explicit
policy exists. `resolvePolicies` keeps the explicit policies and, when a
declared parent is itself restricted, appends an implicit `inherit` restriction
over every declared parent field. Both are combined with `AND`, so an explicit
`all` on the child can never lift the parent restriction. Objects without a
restricting parent keep their native behaviour.

### C01.02 — fail-closed implicit inheritance (A2)

`resolveImplicitInheritedRecordAccessPolicy` now returns a discriminated union
`none | broken | active` instead of an empty rule list. `readability:
INHERITED` without a declared parent field is `broken`, and every declared
parent field must resolve to a live relation whose target object exists in the
metadata maps. Any failure denies the object (`denied`), never opens it.

### C01.03 — creator rule (A3)

`compileEmptyInheritLinks` guards the creator rule with the empty-parent test of
every declared parent link, so a creator only admits a record with no parent
link at all. A parent link that resolves denies the creator path; broken
declared metadata is already denied one level up by C01.02.

### C01.04 — shared complexity budget (A4)

`RecordAccessEvaluation` (subquery count, budget, exhaustion flag) is created
once per root record by `buildRowAccessPolicy` and threaded through
`buildRecordAccessGate`, every referenced policy and the compiler
(`spendSubqueryBudget`). `Infinity` is gone; the limit is
`RECORD_ACCESS_LIMITS.maxSubqueriesPerEvaluation = 256` for the whole tree.
Exhaustion fails closed (`1=0` → `denied`).

Two engine defects found while proving R01/R04 and fixed here:
- `buildRowAccessPolicy.buildReferencedPolicy` dropped `evaluation`, so every
  nested policy started a fresh budget and a fresh exhaustion flag.
- The implicit-parent probe passed the current object in
  `visitedObjectMetadataIds`, so a restricted parent could be mistaken for a
  cycle and silently read as unrestricted.

## Approved execution plan — 2026-12-24

Plan reference: `docs/architecture/goal-040/access-01/PLAN.md`
Execution instructions: `docs/architecture/goal-040/access-01/EXECUTE.md`
Plan status: `ACCESS_01_APPROVED_PLAN_PERSISTED`.
The seven-phase approved plan starts from this checkpoint. Prior C01.x work is
not architect-accepted until re-verified under the phase acceptance criteria.

### Phase 1 — Local resolution and baseline typecheck (F17)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: build local twenty-shared, verify destination realpath, create local link, run full baseline typecheck
- Next action: start phase 1

### Phase 2 — Record access evaluation core (F01, F02, F03, F04, F05, F07)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: all phase 2 changes and targeted verification
- Next action: after phase 1

### Phase 3 — Lifecycle schema/migration, policy lifecycle, membership, permission inheritance and cache invalidation (F13, F10, F06, F08, F14)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: lifecycle column migration and backfill first, then lifecycle, membership/Member path, Explicit Grants and real cache invalidation
- Next action: after phase 2

### Phase 4 — Metadata drop guards without global state (F09, F11)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: remove global state, authoritative pre-migration snapshot, workspace migration lock covering snapshot/validation/apply, complete drop guards
- Next action: after phase 3

### Phase 5 — Application sync protection (F12)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: workspace-owned lifecycle state, manifest converter, sync tests
- Next action: after phase 4

### Phase 6 — Real dynamic business grouping and read path coverage (F15, F16)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: R11 including real Customers membership, Root/Joined Query and dependent system object coverage
- Next action: after phase 5

### Phase 7 — Final acceptance and evidence (F18)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: run A01–A12 and R01–R12 once, final full typecheck, produce E01–E04
- Next action: after phase 6

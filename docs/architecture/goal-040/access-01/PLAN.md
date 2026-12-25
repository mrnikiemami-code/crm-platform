# ACCESS-01 — Approved Correction Plan

Status: `ACCESS_01_PLAN_APPROVED`
Repository: `mrnikiemami-code/crm-platform`
Branch: `feat/crm129-g040-fast-dev`
Baseline implementation: `57efd03316f0a1dd5b985e8f1dbb20cbd1875e3d`
Current correction checkpoint: `c77a68c42ad080a359751475c9d71053dbfe590a`
Checkpoint status: `ACCESS_01_PAUSED_FOR_EXECUTION_WORKFLOW_REPAIR`

This document is the single authoritative reference for the ACCESS-01 correction work. It is self-contained: it lists every finding, the agreed technical solution, the final seven-phase order, affected files and functions, dependencies, acceptance criteria, the traceability matrix, and the architectural constraints. Do not re-open architecture decisions confirmed here. Execute with `EXECUTE.md`.

## Current execution authority

Phase 3 is accepted with deferred historical migration gates (mandatory ACCESS-04, not PASS). Phase 4 is authorized under §10, P4.01–P4.10 and the latest binding owner direction. Earlier phase-specific stop instructions, §9 planning exit, historical estimates and candidate architecture alternatives are retained only for traceability and do not override current execution. EXECUTE.md is the current dispatch; CORRECTION-PROGRESS.md records actual status; ACCEPTANCE.md distinguishes executed evidence from planned gates. No new security revision column or independent cache architecture is authorized. Stop before Phase 5.

## 1. Objective

Fix every finding F01 through F18 without rewriting the confirmed ACCESS-01 architecture. One central native Record Access engine stays in place. All corrections are incremental and must preserve native Twenty behaviour for objects without a policy.

## 2. Non-negotiable Architectural Constraints

- Use native Twenty architecture only.
- One central Record Access engine: `buildRowAccessPolicy -> buildRecordAccessGate -> compileRecordAccessPath`.
- No Enterprise License dependency.
- No Cerbos or external authorization service.
- No new PostgreSQL RLS.
- No parallel engine or parallel table; the policy lifecycle marker lives on the existing `objectPermission` row.
- No unnecessary rewrite.
- Preserve native behaviour for objects without a policy.
- Policy erasure or damage must never increase access (fail-closed).
- Preserve Workspace isolation.
- Use the authenticated AuthContext; never trust a member id supplied by the request.
- Parameterized SQL only.
- No in-memory record filtering after fetching data.
- Preserve operation independence (read, create, update, delete, restore, destroy).
- Do not pull ACCESS-02, ACCESS-03, ACCESS-04 or ACCESS-05 work into this plan.

## 3. Findings F01–F18

For each finding: checkpoint status, technical solution, files/functions, dependencies, acceptance criteria.

### F01 — Explicit policy combined with implicit inheritance

**Checkpoint status:** DEFECTIVE.

`hasGuardedCreatorRuleSet` in `build-record-access-gate.util.ts` can prevent the implicit parental restriction from being added when an explicit policy already looks like an inherit+creator rule set. It is not valid across all policy combinations, multiple parents, Creator rules and mixed paths.

**ANY/ALL semantics (exact, native Twenty behaviour):**

- Inside a single `RecordAccessRuleSet`, `match: 'any'` compiles to OR of its rules and `match: 'all'` compiles to AND of its rules (`compileRecordAccessRuleSet`).
- Independent policies are never merged into one rule set. Every explicit policy of every role and the implicit parental restriction is compiled separately, and their results are combined with `AND`. Therefore an explicit `all` or `any` policy can never cancel another independent policy or an implicit restriction.
- Multiple parents of an object with `readability: INHERITED`: the native implicit policy is one rule set with `match: 'any'` over the declared parent links, plus a guarded Creator rule. A record is admitted through any parent the subject may read, subject to the Creator guard. This implicit policy is ANDed as an independent policy with any explicit policy.
- Branches of one relation (MORPH siblings, M2O/O2M directions) are not independent policies. The compiler ORs branches only to match the relation; every branch must be valid, and a broken branch makes the relation broken/fail-closed.
- `all` with several inherit rules requires every inherit condition; `any` requires at least one, while the rule set as a whole is still ANDed with other independent policies.

**Solution:**

- Remove `hasGuardedCreatorRuleSet` and its guard condition from `buildRecordAccessGate`.
- Whenever `parentFieldUniversalIdentifiers.length > 0` and `hasAnyImplicitParentRestricted(...)`, always append the implicit restriction as a separate policy; combine it with explicit policies using AND.
- `buildImplicitRestriction` must match `resolveImplicitInheritedRecordAccessPolicy`: inherit rules for every declared parent plus a Creator rule guarded by `compileEmptyInheritLinks`.
- Explicit `all` cannot lift a parents' restriction.
- Creator cannot bypass a restricted parent.
- Orphans without any live parent link keep native Creator behaviour.
- Objects without any policy and without restricted parents keep native behaviour.
- Multiple explicit policies and multiple roles keep AND semantics.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/build-record-access-gate.util.ts`
  - remove `hasGuardedCreatorRuleSet`
  - `buildImplicitRestriction`
  - `buildRecordAccessGate`
- Tests:
  - `packages/twenty-server/src/engine/twenty-orm/record-access/utils/__tests__/build-record-access-gate.util.spec.ts`
  - `packages/twenty-server/src/engine/twenty-orm/record-access/__tests__/record-access-acceptance.postgres.spec.ts`

**Dependencies:** F02, F03, F04.

**Acceptance criteria:**

- For an `INHERITED` object with several parents, explicit `read: 'all'` cannot open a record linked to a forbidden parent.
- Explicit `any` containing `creator` and `inherit` cannot bypass other declared parents.
- Creator still sees an orphan record, and never sees a record linked to a restricted parent.
- R01 and multi-parent / multi-policy / Creator tests pass.

### F02 — Broken metadata and fail-open in implicit inheritance

**Checkpoint status:** INCOMPLETE.

`resolveImplicitInheritedRecordAccessPolicy` returns `none | broken | active`, and `resolveParentFieldUniversalIdentifiers` returns `broken` for surface failures. Remaining gap: `resolveRecordAccessRuntimeStep` returns `[]` both for a valid relation with no branch and for broken metadata. This hides a broken MORPH sibling when another sibling is valid, and hides a broken O2M inverse relation.

**Required cases (all must be fail-closed):**

- undefined parent field
- deleted parent field
- invalid field
- wrong field type
- wrong field ownership
- invalid relation target
- MORPH with a broken branch
- several parents where one is broken
- cyclic paths

**Solution:**

- Introduce a strict branch resolution result: `{ kind: 'resolved', branches } | { kind: 'broken', reason }` (or equivalent shared helper).
- Separate "valid relation with no branch" from "broken metadata" everywhere `[]` is currently used ambiguously.
- `isParentFieldResolved` must verify:
  - field exists and its `objectMetadataId` equals the current object
  - field is a relation or morph relation
  - for MORPH, every sibling in the same morph group on the same object resolves; one broken sibling makes the relation broken
  - for O2M, the inverse field exists, belongs to the target object and is M2O
  - target object exists in `flatObjectMetadataMaps` by id and universal identifier
- Any broken parent makes the whole object policy `broken` and therefore `denied`; never dropped.
- Cycles remain fail-closed with `visitedObjectMetadataIds`.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/resolve-record-access-runtime-step.util.ts`
  - `toBranch`, `resolveRecordAccessRuntimeStep`
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/build-record-access-gate.util.ts`
  - `isParentFieldResolved`, `areParentFieldsResolved`, `resolveParentFieldUniversalIdentifiers`
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/build-implicit-inherited-record-access-policy.util.ts`
- Tests in `build-record-access-gate.util.spec.ts` and `record-access-acceptance.postgres.spec.ts`

**Dependencies:** F03, F05 (shared strict resolver).

**Acceptance criteria:**

- All listed broken cases resolve to `denied` in R02 unit tests.
- A broken MORPH sibling or one broken parent among several denies the whole object.
- A valid-but-empty relation is distinguishable from a broken relation.
- No damage becomes "no restriction".

### F03 — Creator rule and broken inherit links

**Checkpoint status:** DEFECTIVE.

`compileEmptyInheritLinks` currently returns `RECORD_ACCESS_TRUE_SQL` when `branches.length === 0`, which is fail-open. Broken metadata is also conflated with a valid empty relation, and Creator must be checked across ANY, ALL and multiple independent policies.

**Solution — creator guard distinguishes four states:**

1. **Broken metadata / deleted field / invalid target / MORPH with a broken sibling:** return `RECORD_ACCESS_FALSE_SQL` (`1=0`) for both the Creator guard and the inherit rule.
2. **Genuinely empty relation:**
   - M2O: the FK column is actually `NULL`.
   - O2M: no child row exists at all (not even soft-deleted).
   - MORPH: every valid morph sibling's FK is `NULL`/empty.
   Returning TRUE for the emptiness test only in these cases is correct.
3. **Soft-deleted or missing parent / non-live parent row:**
   - M2O with a non-NULL FK must be probed without a `deletedAt` filter; a parent row that is missing or soft-deleted does not count as empty, so the Creator guard returns FALSE.
   - O2M with any child row that is soft-deleted or otherwise non-live still means the relation is not empty, so Creator returns FALSE.
4. **Live parent present:** relation exists, so Creator guard returns FALSE and only the inherit rule with the parent's policy can admit the record.

Key rule: the mere absence of a live parent row does not by itself grant Creator access. Creator is admitted only when the parent link is genuinely absent. These probes spend the shared budget from F04.

Also:

- `compileEmptyInheritLinks` returns `RECORD_ACCESS_FALSE_SQL` when `branches.length === 0` or strict resolution reports broken.
- The check covers every declared parent field (`declaredParentFieldUniversalIdentifiers`) and every inherit field in the rule set.
- In an `any` rule set with `creator` + `inherit`, Creator is allowed only if all parent links are genuinely empty.
- In an `all` rule set, Creator alone cannot open a broken inherit or forbidden parent.
- Across multiple independent ANDed policies, a Creator policy cannot be separated from a parental restriction.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/compile-record-access-path.util.ts`
  - `compileEmptyInheritLinks`
  - `compileRecordAccessRuleSet`
  - `compilePath`
  - `compileRule`
- Tests:
  - `build-record-access-gate.util.spec.ts` (R03, multi-policy, ALL/ANY)
  - `record-access-acceptance.postgres.spec.ts`

**Dependencies:** F02 (strict resolver), F01 (policy combination).

**Acceptance criteria:**

- Creator never sees a record attached to a forbidden parent.
- Creator cannot use a broken/deleted inherit link as an "empty parent".
- A deleted or inaccessible parent is never treated as empty.
- ANY, ALL, multi-policy and R03 tests pass.

### F04 — Shared complexity budget

**Checkpoint status:** INCOMPLETE.

`RecordAccessEvaluation` and the shared budget exist and are threaded by `buildRowAccessPolicy`. Proof and hardening remain for all paths:

- every early-return path
- exhaustion while probing a parent (implicit parent probe)
- Creator and `compileEmptyInheritLinks` subqueries
- MORPH and multi-branch paths
- multi-policy combinations
- never returning `open` after exhaustion
- never resetting the budget in recursive calls

**Solution:**

- Thread `evaluation` non-optionally through the entire evaluation tree, including all `buildReferencedPolicy` calls.
- Check `evaluation.isExhausted` before producing any result; exhaustion at any layer must end in `denied`.
- `spendSubqueryBudget` and all compile paths (MORPH multi-branch, Creator guard, parent probe) use the same counters (`maxSubqueriesPerEvaluation = 256`, `maxInheritanceDepth = 4`).
- If a parent probe exhausts budget, the result must not become `open` or continue normally; the whole evaluation is `denied`.
- `buildImplicitRestriction` and `hasAnyImplicitParentRestricted` do not create a fresh budget.
- Unit tests with small budget (`maxSubqueryCount = 1, 2, 3`) cover Creator subqueries, MORPH siblings, multi-policy with `all` plus a gated policy, multi-level inheritance and mid-policy exhaustion.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/constants/record-access-limits.constant.ts`
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/build-record-access-gate.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/compile-record-access-path.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/types/row-access-policy.type.ts` if stronger typing of `evaluation` is needed
- `build-record-access-gate.util.spec.ts`

**Dependencies:** F01, F02, F03, F05.

**Acceptance criteria:**

- Budget is never reset in any recursive call.
- Any exhaustion at any depth or branch yields `denied`; no `open` or open SQL condition follows.
- R04 with MORPH, Creator, multi-policy and multi-level parent scenarios passes.

### F05 — Validation and Runtime divergence

**Checkpoint status:** DEFECTIVE.

- `resolveStepAcrossMorphSiblings` flattens with `flatMap` and drops a broken sibling; it returns `undefined` only when no siblings resolved at all. One valid plus one broken sibling is wrongly treated as valid.
- Validator does not fully check O2M inverse field existence/validity/ownership the way runtime requires.
- `getMorphSiblingTargets` drops siblings without a target.
- Runtime `toBranch` returns `[]` for invalid target/inverse, indistinguishable from "no branch".

**Solution:**

- One shared resolution logic for path steps and branches so validation and runtime interpret identically (see F02 strict result). Check:
  - field existence
  - field ownership by current object
  - type RELATION or MORPH_RELATION
  - valid relationType
  - for O2M: inverse field exists, is valid and is M2O
  - for MORPH: every sibling with same `morphId` on same object resolves; a broken sibling invalidates the whole path
  - every branch target exists in the object set
  - for a member rule, every final branch target is really `workspaceMember`
- Cover Direct, Reverse, Junction and MORPH in unit and PostgreSQL tests.
- Reject inheritance cycles, enforce path/rule limits.
- Native valid paths remain unchanged.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/resolve-record-access-path-step.util.ts`
  - `resolveRecordAccessPathStep`, `resolveRecordAccessPath`, `resolveStepAcrossMorphSiblings`
  - add inverse relation target metadata (e.g. `relationTargetFieldUniversalIdentifier`) to `RecordAccessPathField` if needed
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/resolve-record-access-runtime-step.util.ts`
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/validate-record-access-configuration.util.ts`
  - `getMorphSiblingTargets`, `getInheritedObjectUniversalIdentifiers`, path validation loop
- `packages/twenty-server/src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/services/flat-object-permission-validator.service.ts` (ensure field metadata maps include inverse/morph data)
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/__tests__/validate-record-access-configuration.util.spec.ts`

**Dependencies:** F02 (strict resolver), F06 (no invalid member paths).

**Acceptance criteria:**

- Validation and runtime give identical results for Direct, Reverse, Junction and MORPH.
- A MORPH with one broken branch is rejected by validation.
- O2M with deleted/invalid inverse is rejected.
- Valid native paths unchanged.
- R05 and existing validator unit tests pass.

### F06 — Membership validity and access revocation

**Checkpoint status:** NEEDS PROOF / INCOMPLETE.

- `WorkspaceRepository` derives the member id only from `isUserAuthContext(authContext)` (correct base).
- `JwtAuthStrategy` has inconsistent member resolution: one path does not check `deletedAt` while another does. Both must be consistent.
- `GlobalWorkspaceMemberListener` invalidates `flatWorkspaceMemberMaps` on workspaceMember events.
- Current A09 uses direct SQL and manual cache reload, which does not prove real invalidation.
- Direct Member-rule path and FK comparison must prove live membership, not just scalar FK equality.

**Solution:**

- Unify member resolution in every `JwtAuthStrategy` path:
  - derive `workspaceMemberId` only from `flatWorkspaceMemberMaps.idByUserId[user.id]` in the AuthContext workspace
  - reject soft-deleted (`deletedAt` set) or missing membership
  - preserve workspace isolation (member/userWorkspace belong to same workspace)
- In `WorkspaceRepository`, `subject.workspaceMemberId` comes only from authenticated AuthContext; no request field can supply it.
- **Direct Member rule and FK path:** do not rely solely on scalar comparison `alias.fk = :workspaceMemberId`. Prove a live membership row in the same workspace inside SQL from the central engine: equivalent `EXISTS` on `workspaceMember` matching the FK (or equivalent join with live-row condition) and `deletedAt IS NULL`. Multi-step member paths must also prove the final WorkspaceMember target row exists and is live. Workspace isolation is enforced in both AuthContext and SQL. These checks consume the shared F04 budget.
- Membership revocation and role changes from real Service/API/Listener paths must invalidate or change the next request's result.
- Multiple memberships/roles must not duplicate rows (`EXISTS`, no extra DISTINCT; verify Count).
- Rewrite A09 to use real services/mutations for removing membership and changing permissions, without manual SQL reload or manual cache loading.

**Files and functions:**

- `packages/twenty-server/src/engine/core-modules/auth/strategies/jwt.auth.strategy.ts` (member resolution and `deletedAt`)
- `packages/twenty-server/src/engine/twenty-orm/repository/workspace-repository.ts` (`resolveRowAccessPolicySubject`)
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/compile-record-access-path.util.ts` (direct member path live check)
- `packages/twenty-server/src/engine/core-modules/user/services/global-workspace-member.listener.ts` (events)
- role-target membership paths if extra invalidation needed
- `packages/twenty-server/src/engine/twenty-orm/record-access/__tests__/record-access-acceptance.postgres.spec.ts`
- auth strategy tests

**Dependencies:** F14 (real invalidation proof), F15 (group membership revocation).

**Acceptance criteria:**

- Deleted or soft-deleted membership grants no access on the next request.
- User-supplied member id is never trusted.
- Workspace isolation holds.
- Multiple memberships do not duplicate List/Count rows.
- Direct Member/FK paths prove live WorkspaceMember existence in SQL.
- R06 and A09 pass with real paths and no manual cache load.

### F07 — Child and parent operation independence

**Checkpoint status:** INCOMPLETE / DEFECTIVE in edge cases.

`compileInheritTerminal` currently chooses only `update` on the parent when `requireParentWritable === true && isWrite`, dropping the parent's `select` check. If the parent's update scope is wider than its read scope, Update permission replaces Read permission, violating architecture.

**Solution:**

- In `compileInheritTerminal`:
  - always evaluate the parent policy with `operationType: 'select'`
  - when `isWrite && rule.requireParentWritable === true`, additionally evaluate the parent policy with `operationType: 'update'`
  - combine both conditions with `AND` and merge parameters
  - if either is `denied`, result is `RECORD_ACCESS_FALSE_SQL`; if both `open`, `TRUE`; otherwise combine gated conditions with `AND`
- `requireParentWritable` applies only to writes within ACCESS-01; no ACCESS-02 behaviour.
- Verify independence of read, create, update, delete, restore and destroy scopes.

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/compile-record-access-path.util.ts` (`compileInheritTerminal`)
- `packages/twenty-server/src/engine/twenty-orm/utils/build-row-access-policy.util.ts` if a helper for multi-scope parent evaluation is needed
- tests in `build-record-access-gate.util.spec.ts` and `record-access-acceptance.postgres.spec.ts`

**Dependencies:** F01, F02, F03.

**Acceptance criteria:**

- Viewing the parent is always a condition of inheritance.
- Parent Update never replaces parent Read.
- Child operation permission stays independent of parent edit permission.
- Read, Create, Update, Delete, Restore policies remain independent.
- F07/R01/R05 tests pass.

### F08 — Object permission inheritance

**Checkpoint status:** INCOMPLETE.

- `applyObjectPermissionInheritance` runs at cache compute time (`WorkspaceRolesPermissionsCacheService`), capping the four object operation flags along the DAG; cycle or unknown source calls `denyEverything`.
- `computePermissionIntersection` ANDs roles and concatenates `recordAccessPolicies`.
- Gap: `explicitObjectRecordsGrants` is not capped after inheritance; a parent with `canRead=false` can leave child explicit grants `true`, and residual EPI paths read those grants.
- Must prove Explicit Grants and other permission paths cannot bypass inherited restriction; field permissions preserved and never raised.

**Solution:**

- In `applyObjectPermissionInheritance`, also cap `explicitObjectRecordsGrants` by parents' capped values (`canReadObjectRecords &&= sourceCanRead`, `canUpdateObjectRecords &&= sourceCanUpdate`), and set it false in `denyEverything` for cycle/unknown source.
- Ensure calculation only happens in `computeForCache`, not per record.
- `computePermissionIntersection` intersects grants across roles; no single role can lift an inherited deny.
- Unit tests: explicit grant on child while parent read false; cycle/unknown source; multiple roles with different caps; `restrictedFields` unchanged.
- Preserve native multi-role behaviour.

**Files and functions:**

- `packages/twenty-server/src/engine/metadata-modules/role/utils/apply-object-permission-inheritance.util.ts` (`denyEverything`, `applyObjectPermissionInheritance`)
- `packages/twenty-server/src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts`
- `packages/twenty-server/src/engine/twenty-orm/utils/compute-permission-intersection.util.ts`
- tests: `apply-object-permission-inheritance.util.spec.ts`, `explicit-object-records-grants.spec.ts`, `compute-permission-intersection.util.spec.ts`

**Dependencies:** F10 (policy lifecycle), F14 (cache).

**Acceptance criteria:**

- Inheritance never raises access.
- Explicit Grants cannot bypass parental restriction.
- Field permissions are neither bypassed nor changed.
- Cycle and unknown source fully deny.
- Calculation runs in cache layer.
- A07 and F08 tests pass.

### F09 — Global state and race condition

**Checkpoint status:** DEFECTIVE.

- `publishedEntries` module-level array in `record-access-dropped-metadata.util.ts` is shared across requests and workspaces.
- Orchestrator runs `objectMetadata` then `fieldMetadata` builders before `objectPermission`; `publishObjectPermissionRecordAccessEntries` only runs inside `validateFlatObjectPermissionDeletion`, so guards read empty/stale/foreign data.
- `getRelativePathFields` only extracts `inherit`, missing `member`.

**Solution:**

- Remove `publishedEntries` and `publishObjectPermissionRecordAccessEntries` completely. No singleton/registry replacement.
- Make `getActiveRecordAccessDroppedByMetadata` pure with explicit inputs: objectPermission entries for the same workspace/migration, dropped object ids, dropped field ids, dropped role ids.
- **Authoritative pre-migration data source:** the stable `from` flat entity map snapshot read at the start of that migration (including `flatObjectPermissionMaps` and required metadata maps). Optimistic maps alone are not a sufficient decision basis. When a per-entity validator does not have the snapshot, it must read the same workspace's `core.objectPermission` and metadata in the same transaction/context of the same migration; no module state, no optimistic-mutating map for guard decisions. The guard decides on pre-migration policies: if one migration clears an active policy and drops its object/field/role together, the drop is blocked; clearing must already be committed in a previous migration.
- **Concurrent migrations of the same workspace / migration concurrency:** acquire the workspace migration lock (workspace migration/transactional advisory lock consistent with the existing runner) so it covers snapshot acquisition, validation and applying the migration as one integrated critical section. The snapshot is taken under that lock and source change is checked before apply; on conflict abort/retry instead of continuing with a stale snapshot. No cross-workspace leaking.
- Add sequential/concurrent tests for two workspaces and two back-to-back/or overlapping migrations.

**Files and functions:**

- `packages/twenty-server/src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/utils/record-access-dropped-metadata.util.ts`
- `packages/twenty-server/src/engine/workspace-manager/workspace-migration/workspace-migration-builder/validators/services/flat-object-metadata-validator.service.ts`
- `.../flat-field-metadata-validator.service.ts`
- `.../flat-role-validator.service.ts` (F11)
- `packages/twenty-server/src/engine/metadata-modules/flat-entity/types/metadata-validation-related-metadata-names.type.ts` or `additionalCacheDataMaps` wiring
- validators module wiring
- migration runner/orchestrator lock and snapshot integration
- new validator/orchestrator tests

**Dependencies:** F10 (policy state), F11 (guard extension).

**Acceptance criteria:**

- No shared module-level state or replacement singleton.
- Object/field/role guards use valid same-migration/workspace pre-migration data.
- Simultaneous drops cannot bypass the guard.
- Two workspaces and concurrent migrations show no leak or race; lock spans snapshot, validation, apply.
- Tests for two workspaces and two migrations show no leak.

### F10 — Access policy lifecycle

**Checkpoint status:** NOT DONE.

`recordAccessPolicy` is nullable JSONB and `NULL` cannot distinguish never-defined, damaged active policy, and explicitly cleared policy. Cache treats a null policy as "no policy" and can open access.

**Solution:**

- Add a native state column on the same `objectPermission` table (no new parallel table/engine): `recordAccessPolicyState: 'never_defined' | 'active' | 'cleared'`. Add it nullable in the fast instance command so pre-existing rows are "unknown" and distinguishable; default `'never_defined'` only for new rows after backfill.
- Lifecycle rules:
  - `never_defined`: no policy was ever defined; native behaviour.
  - `active`: policy must be valid; if JSONB is null, missing or invalid JSON → damaged fail-closed; cache maps it to `[null]` so the gate always denies.
  - `cleared`: set only through the allowed `ObjectPermissionService` explicit path with `recordAccessPolicy: null`; null policy and native behaviour returns.
  - Inconsistency (`cleared` with non-null JSONB, or `never_defined` with non-null JSONB, or `active` with null/invalid JSONB) must fail closed, never open.
  - Backfill rule (see F13): if there is valid evidence of a previously active policy, JSONB null must not become `never_defined`.
- Atomic transition:
  - `ObjectPermissionService` builds state and policy in one flat entity update / one DB UPDATE on the same row.
  - Omitted `recordAccessPolicy` (`undefined`) preserves current state; explicit `null` → `cleared`; valid policy → `active`.
  - `recordAccessPolicyState` is not user-settable in upsert input; derived from policy and allowed path.
- Row deletion:
  - deleting an `active` row is forbidden until explicitly cleared via allowed path
  - `cleared`/`never_defined` rows follow F11 deletion rules
- Backfill existing data:
  - non-null `recordAccessPolicy` → `active`
  - null `recordAccessPolicy` in pre-column historical data → `never_defined`, except where valid evidence of a prior active policy exists (then keep `active`/preserve restriction; see F13)
  - existing invalid policy JSON → `active` so fail-closed remains
- Historical limitation explicitly documented: pre-column rows where both "never defined" and "explicitly cleared" were stored as NULL cannot be distinguished from data alone; the three-state marker is reliable only for state written after this change. Where valid evidence of prior active policy exists (e.g. audit/history, prior active marker), null JSONB is not converted to never-defined.
- `WorkspaceRolesPermissionsCacheService` uses one shared lifecycle helper; no duplicate logic.
- DTO may expose state read-only for display.

**Files and functions:**

- `packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.entity.ts`
- `packages/twenty-server/src/engine/metadata-modules/object-permission/dtos/object-permission.dto.ts`
- `packages/twenty-server/src/engine/metadata-modules/object-permission/dtos/upsert-object-permissions.input.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-entity/constant/all-entity-properties-configuration-by-metadata-name.constant.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-object-permission/utils/from-create-object-permission-input-to-universal-flat-object-permission.util.ts`
- `packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.service.ts`
- `packages/twenty-server/src/engine/metadata-modules/role/services/workspace-roles-permissions-cache.service.ts`
- new record-access lifecycle helper
- tests R07/R08 unit and PostgreSQL

**Dependencies:** F09, F11, F12, F13, F14.

**Acceptance criteria:**

- Three states are stable and distinguishable.
- Damaged active policy fails closed.
- Intentional removal only via allowed path.
- State + JSONB change atomic.
- Backfill preserves active/damaged policies and never rewrites cleared/active on rerun.
- State/data inconsistency never opens access.
- Direct delete of active row is blocked.
- R07/R08 tests pass.

### F11 — Dropping referenced metadata

**Checkpoint status:** INCOMPLETE.

Current guard only covers policy-owning objects and `inherit` fields, and lacks valid same-migration data (F09). Missing:

- `member` paths
- Role deletion guard for active policy / permission inheritance
- cascading objectPermission deletion via object or role
- `inheritsObjectPermissionsFrom` referenced source object deletion
- inverse, Junction and MORPH dependencies including inverse relation fields
- simultaneous dependency drops in one migration
- implicit readability metadata (`readabilityParentFieldUniversalIdentifiers`)
- Metadata Native and Application Sync paths

**Solution (pure workspace-scoped guard on top of F09/F10):**

- **Object deletion:**
  - object has active objectPermission or active `inheritsObjectPermissionsFrom`
  - object appears as target/source in any other entry's policy via `inherit` or `member` or implicit readability
  - object referenced in another entry's `inheritsObjectPermissionsFrom`
- **Field deletion:**
  - field is in any step of `inherit` or `member` path of an active (or damaged) policy
  - field is the required inverse field of an O2M step
  - field is part of a morph group used in a path
  - field is in `readabilityParentFieldUniversalIdentifiers` of an `INHERITED` object
- **Role deletion:**
  - in `FlatRoleValidatorService`, using the same migration's `flatObjectPermissionMaps`, reject deleting a Role that has any active objectPermission or active `inheritsObjectPermissionsFrom`; allowed path is explicit policy clear first
- **ObjectPermission deletion:**
  - active row (per F10 state) cannot be deleted except explicit clear via allowed path; cascade guards use same rule
- **Simultaneous drops:**
  - guard uses pre-migration authoritative data; dropping object + field + role + objectPermission together cannot bypass; prior cleared state must already be persisted in an earlier migration
- **Application Sync / Metadata Native:**
  - same pipeline/validators must block unsafe drops/changes through Manifest; system build must not have an open bypass (only explicit, documented internal upgrade allowlist if strictly required)
- `getRelativePathFields` covers both `inherit` and `member`; damaged policy remains blocking.

**Files and functions:**

- `record-access-dropped-metadata.util.ts` (rewrite)
- `flat-object-metadata-validator.service.ts`
- `flat-field-metadata-validator.service.ts`
- `flat-object-permission-validator.service.ts`
- `flat-role-validator.service.ts`
- related metadata maps for validation
- unit tests for guard and integration tests for orchestrator and Application Sync

**Dependencies:** F09, F10, F12, F13.

**Acceptance criteria:**

- Deleting used/active Object, Field, Role, ObjectPermission is blocked.
- Member and Inherit paths covered.
- Cascade, simultaneous drops and inverse/Junction/MORPH dependencies are not allowed.
- Native Metadata and Application Sync paths blocked identically.
- Active policies are never removed before authorized clear/replacement.

### F12 — Application Sync

**Checkpoint status:** INCOMPLETE / NEEDS PROOF.

`recordAccessPolicy` and `inheritsObjectPermissionsFrom` were added to `WORKSPACE_OWNED_PROPERTIES_BY_METADATA_NAME.objectPermission`, used via `keepWorkspaceOwnedProperties` in `buildFromToAllUniversalFlatEntityMaps`. Missing tests for objectPermission, reinstall/update/uninstall proof, and after F10 the lifecycle state must also be workspace-owned.

**Solution:**

- Add `recordAccessPolicyState` to workspace-owned properties of `objectPermission`.
- Manifest converter for new rows sets `recordAccessPolicy: null`, `inheritsObjectPermissionsFrom: null`, `recordAccessPolicyState: 'never_defined'`.
- Keep all three properties from workspace in `keepWorkspaceOwnedProperties`.
- Prove via tests:
  - creating/reinstalling an application does not overwrite workspace active policy
  - updating application/manifest sending null does not clear policy
  - metadata deletion/change via manifest is blocked by F11 guards
  - uninstall/reinstall forbids active removal and preserves workspace policy
  - lifecycle marker survives Sync and cannot become `never_defined`

**Files and functions:**

- `packages/twenty-server/src/engine/metadata-modules/flat-entity/constant/workspace-owned-properties-by-metadata-name.constant.ts`
- `packages/twenty-server/src/engine/metadata-modules/flat-entity/utils/keep-workspace-owned-properties.util.ts` (null/undefined handling if needed)
- `packages/twenty-server/src/engine/core-modules/application/application-manifest/converters/from-object-permission-manifest-to-universal-flat-object-permission.util.ts`
- `application-manifest-migration.service.ts` / `application-sync.service.ts` (verify/test)
- `keep-workspace-owned-properties.util.spec.ts` and converter spec
- Integration test for Update/Reinstall/Uninstall

**Dependencies:** F10, F11, F13.

**Acceptance criteria:**

- Sync never nulls/opens policy, permission inheritance or lifecycle state.
- Reinstall, Update, Uninstall/Reinstall behave per R09.
- Manifest metadata deletion hits F11 guard.
- R09 and unit tests pass.

### F13 — Upgrade and Migration from previous version

**Checkpoint status:** INCOMPLETE.

Existing fast command `2-42-instance-command-fast-1798032600000-add-record-access-policy-to-object-permission.ts` adds the two columns idempotently. Missing: lifecycle state column/backfill, full upgrade path proof from previous state, EPI compatibility proof, idempotency proof, no removal of active restriction before valid replacement.

**Solution:**

- New Fast Instance command adds nullable `recordAccessPolicyState` column (`ADD COLUMN IF NOT EXISTS ...`, `down` drops safely).
- New Workspace command backfills only rows with `state IS NULL`:
  - non-null `recordAccessPolicy` (valid or invalid JSON) → `active`
  - null `recordAccessPolicy` → `never_defined`, unless valid evidence of a previously active policy exists; then keep/preserve active and never convert to `never_defined` (requirement 1 of final approval)
  - never overwrite existing `active` or `cleared`
- Epoch-ms must be a real timestamp strictly greater than every existing command in `packages/twenty-server/src/database/commands/upgrade-version-command/2-42/` (greater than `1798032600002`), with both `up` and `down`. Re-running migration is idempotent and never rewrites existing `cleared` or `active` state (requirement 5).
- Preserve prior EPI data: existing triggered declaration stays; active/malformed remains denied via `isResidualEntityPermissionScopeDeclaration`; the existing retired-removal command only deletes empty/retired declarations.
- No ACCESS-04 Enterprise policy migration here.
- No destructive DROP/Alter on active policy data; changes additive and idempotent.
- Real execution proof: apply twice; upgrade from pre-column state with existing JSONB; preserve active policies and native behavior for workspaces without policy; EPI compatibility; down then up in isolated test env.

**Files and functions:**

- `packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.entity.ts`
- `packages/twenty-server/src/database/commands/upgrade-version-command/2-42/`
  - new Fast Instance command for state column
  - new Workspace command for backfill
  - upgrade-command-name constants
  - `2-42-upgrade-version-command.module.ts`
- Upgrade/migration tests and SQL evidence in E03

**Dependencies:** F10, F11, F12.

**Acceptance criteria:**

- Real upgrade path preserves existing access.
- Workspaces without policy keep native behaviour.
- Backfill of state is correct and never converts active-damaged to never-defined; reruns preserve cleared/active.
- EPI data compatible.
- Repeated migration idempotent.
- No ACCESS-04 Enterprise policy migration added.

### F14 — Real cache invalidation

**Checkpoint status:** NOT DONE.

Current A09 uses direct SQL and manual `loadPermissionsFromDatabase`, which is not real invalidation. Graph analysis confirmed real path `upsertObjectPermissions -> validateBuildAndRunWorkspaceMigration -> WorkspaceMigrationRunnerService.executeRun -> invalidateCache -> invalidateAndRecompute`. Must prove changes through real application path and next request without restart or manual reload.

**Solution:**

- Rewrite A09/R10 using real paths:
  1. policy change via real `ObjectPermissionService.upsertObjectPermissions` / GraphQL mutation → automatic invalidation of `rolesPermissions` → next request reflects new policy without `loadPermissionsFromDatabase`
  2. role permission change via real `RoleService`/GraphQL → effect on next request
  3. membership change via real roleTarget / membership paths
  4. membership removal via real delete/destroy/soft-delete on workspaceMember or group membership → listener invalidation → next request denies
- Verify:
  - `WorkspaceMigrationRunnerService` invalidates `rolesPermissions` for objectPermission changes and roles
  - workspaceMember delete produces database batch event consumed by `GlobalWorkspaceMemberListener`
  - stale cache never opens access
  - no manual reload/restart in tests

**Files and functions:**

- `packages/twenty-server/src/engine/workspace-manager/workspace-migration/workspace-migration-runner/services/workspace-migration-runner.service.ts` (`invalidateCache`)
- `packages/twenty-server/src/engine/core-modules/user/services/global-workspace-member.listener.ts`
- `packages/twenty-server/src/engine/metadata-modules/object-permission/object-permission.service.ts`
- Existing PostgreSQL acceptance spec (A09: remove the manual-reload claim and reference the real integration scenario); native GraphQL integration suite (A09/R10 authoritative runtime proof).
- roleTarget/workspaceMemberRole listeners if needed

**Dependencies:** F06 and F10. Basic native role assignment and workspace membership revocation are Phase 3 requirements. Dynamic business-group membership scenarios remain F15 / Phase 6; they are not prerequisites for F14.

**Architect amendment — concrete test execution route (2026-12-24):**

- Finish the remaining Phase 3 source corrections and focused unit/SQL tests before attempting the runtime integration scenario. Do not block those corrections on test harness setup.
- Reuse Twenty's existing application integration harness, not a new standalone DI fixture. Verified repository entry points under `packages/twenty-server/test/integration/`:
  - `utils/setup-test.ts` starts the actual application using `createApp`, initializes the raw datasource and listens on the configured test port.
  - `graphql/suites/role/object-permissions.integration-spec.ts` uses the real metadata API, role creation and object-permission upsert factories.
  - `metadata/suites/role/successful-update-workspace-member-role.integration-spec.ts` uses the real workspace-member role mutation.
  - `graphql/suites/settings-permissions/workspace-members.integration-spec.ts` provides existing workspace-member request patterns.
- Add one focused integration spec alongside the existing GraphQL role tests, reusing existing authenticated metadata/data API helpers and role/member setup/cleanup conventions. Extend an existing operation factory only if required to send the record-access policy. Do not create `phase-three-cache.fixture.ts`, reconstruct Nest DI, manually instantiate migration handlers, or retrofit the minimal ORM acceptance datasource (`entities: []`) into an application.
- Use a disposable test workspace or existing isolated integration test database with dedicated test records, roles and identities. Never modify owner/business records. Verify that the application under test actually runs the candidate Phase 3 source and schema; an older running DEV build is not evidence. Reuse existing test configuration; do not create new ports, services, branches or worktrees. Running DEV API is an alternative only if candidate source/schema and isolation are proven.
- For each scenario: (1) authenticate a non-admin subject and make a real data request to warm the permission cache; assert exact allowed/denied record IDs; (2) perform the authorized mutation using a separate admin identity and assert successful completion; (3) immediately make the next real data request with the same subject credentials, assert exact changed IDs or expected authorization denial. No sleep, retry-until-pass, manual cache reload, cache flush, restart, direct SQL mutation or mocked invalidation. Include grant and revoke for policy, role permission and native role assignment; include workspace membership removal as the final destructive scenario with a dedicated disposable identity. Verify an unaffected control subject/workspace remains unchanged. Cache-expiry behavior must not reopen access; use existing cache test facilities where available, without substituting them for runtime proof.
- Keep the existing isolated PostgreSQL harness for SQL/ORM behavior (including live member predicate). Its manual reload is fixture setup only, not evidence of automatic invalidation. A09/R10 runtime evidence may live in the same focused integration spec; cross-reference scenario IDs in the PostgreSQL acceptance report and final evidence matrix. Do not duplicate the same runtime scenario across two harnesses.
- Execute the focused integration spec once after source corrections; rerun affected checks only after a relevant fix. If existing integration setup cannot run safely under current constraints, record the exact failed command, error and missing prerequisite, preserve completed source/test work, and mark A09/R10 NOT VERIFIED. Do not invent a passing result or mark Phase 3 ready; stop at the Phase 3 boundary after remaining feasible work. Any additional build/infrastructure authorization is a separate architect decision, not an automatic fallback.

**Acceptance criteria:**

- Policy, Role permission, membership and membership removal changes take effect on next request via real paths.
- No manual cache load or service restart in test.
- Expired cache never opens access.
- R10 and rewritten A09 pass.

### F15 — Real dynamic business grouping

**Checkpoint status:** NOT DONE.

Existing A02/A03 use Opportunity/Person fixtures; the required business scenario is not written.

**Required data model and scenario:**

- Dynamic object `salesGroup` with real rows: `Tehran`, `Isfahan`, `Customers`.
- Dynamic junction object `salesGroupMembership` with `group` (M2O to salesGroup) and `member` (M2O to workspaceMember).
- Parent business object (e.g. `salesAccount` / `customer`) with `group` M2O to salesGroup.
- Child object (e.g. `salesNote` / `customerContact`) inheriting access from parent (explicit inherit or `INHERITED`).
- One shared Role with policy on the parent, e.g. `read: { match: 'any', rules: [{ kind: 'member', path: [group -> memberships -> member] }] }` (or equivalent native path).
- Four users with same Role:
  - Alice: member of `Tehran` and `Customers`
  - Bob: member of `Isfahan`
  - Carol: member of `Tehran` and `Isfahan` (multi-group)
  - Dave: initially no membership
- **The `Customers` group participates as a real group membership and access determination, not merely a created group row:** it has membership rows, business records attached to it, and access via the same live `member` path on the junction is asserted.
- Verify:
  - each user sees only records of their groups; Alice sees Customers records only because of real Customers membership
  - Bob/Carol/Dave do not see Customers records unless members
  - Carol sees both Tehran and Isfahan without duplicate rows (Count equals real count)
  - Dave sees nothing initially; adding Dave to Customers grants access on next request; removing membership revokes it
  - membership removal/change of Carol in Tehran/Isfahan takes effect
  - child records inherit correctly and hidden parent hides child
  - no duplicate records
  - no new Role per group; Role count constant
  - second workspace with same group names is isolated from first

**Files and functions:**

- `packages/twenty-server/src/engine/twenty-orm/record-access/__tests__/record-access-acceptance.postgres.spec.ts` (R11)
- `packages/twenty-server/src/engine/twenty-orm/record-access/utils/__tests__/record-access.fixture.ts` (salesGroup, salesGroupMembership, salesAccount, salesNote)
- fix member/inherit resolver/compiler only if a defect is found, without architecture change

**Dependencies:** F01, F02, F03, F05, F06, F14.

**Acceptance criteria:**

- Four users with one Role and different memberships get expected R11 results.
- Multi-group membership yields no duplicate records.
- Membership removal/change takes effect on next request.
- Parent-to-child inheritance works.
- Workspaces are isolated.
- Customers group access is proven through real membership, not just group existence.
- No new Role per group.

### F16 — Read path coverage

**Checkpoint status:** NEEDS PROOF.

`WorkspaceRepository.applyRowLevelPermissionPredicates` applies policy to root alias and join aliases; current A10 covers List, FindOne, Count, Search, GroupBy, Aggregate, Nested Relation. Must also prove Root Query and Joined Query, no in-memory post-filtering, and dependent system objects against explicit `all`, Creator and native permission.

**Solution:**

- Add targeted tests for:
  - Root Query via real GraphQL root resolver/service `findMany`/`findOne`
  - Joined Query using `createQueryBuilder` with `innerJoin`/`leftJoin` to a restricted relation target; inspect SQL to confirm policy applied to join alias and no leaked records
  - List, FindOne, Count, Search, GroupBy, Aggregate, Nested Relations after core changes
- Dependent system objects: Note, Task, Attachment, TimelineActivity, CalendarEventTarget, MessageThreadTarget:
  - with native permission grant + explicit `read: 'all'` + Creator rule, mandatory parent inheritance still applies
  - broken metadata or forbidden parent denies
  - native behaviour preserved for workspace without policy
- Do not include CRUD mutations or Workflow paths belonging to ACCESS-02/ACCESS-03.

**Files and functions:**

- tests: `record-access-acceptance.postgres.spec.ts` (extend A10/A11 with Root and Joined Query)
- if a gap is found: `workspace-repository.ts`, `build-row-access-policy.util.ts`, `workspace-select-query-builder.ts` (only if join alias coverage needs it)

**Dependencies:** F01, F02, F03, F05.

**Acceptance criteria:**

- List, FindOne, Count, Search, GroupBy, Aggregate, Nested Relations, Root Query, Joined Query all pass through the central engine with correct SQL.
- Dependent system objects cannot bypass mandatory parent inheritance even with explicit policy, Creator or native permission.
- No in-memory record filtering.
- A10/A11 and R16 tests pass.

### F17 — Local dependency resolution and typecheck

**Checkpoint status:** DEFECTIVE in resolution environment.

Observed: `D:\CrmSource\twenty-g040-phase1\node_modules` is a junction to `D:\CrmSource\twenty\node_modules`; `node_modules\twenty-shared` is a junction to `D:\CrmSource\twenty\packages\twenty-shared` with stale dist (2026-12-05), while local `packages\twenty-shared\dist` is newer (2026-12-23). Typecheck errors must be separated from baseline.

**Definite chosen method:**

1. Build local `packages/twenty-shared` output in this worktree using the package's official build script.
2. Before creating a local link, check the realpath of the destination directory (`packages/twenty-server/node_modules/twenty-shared` / resolved target) to ensure no write operation ever lands in the external repo `D:\CrmSource\twenty`. Create local link inside this worktree `packages/twenty-server/node_modules/twenty-shared` pointing to `../../twenty-shared` (this workspace only).
3. Verify that TypeScript, Jest and Runtime of `twenty-server` all resolve to this workspace's `packages/twenty-shared/dist` (realpath check in all three environments).
4. Run full standard project typecheck with the normal complete tsconfig; no restricted tsconfig, no excluded files, no artificial mapping or partial typecheck accepted.
5. Record baseline errors once in phase 1 and separate baseline from new errors.
6. No changes/copies on the external repo `D:\CrmSource\twenty`.

**Files:**

- workspace environment: local `packages/twenty-shared/dist` build, local link/existing untracked config
- documentation of commands in execution report; no unrelated tracked file changes

**Dependencies:** prerequisite for all execution phases; especially F18.

**Acceptance criteria:**

- Output used in workspace is local `packages/twenty-shared/dist`.
- `D:\CrmSource\twenty` untouched.
- Typecheck shows only baseline errors or zero new errors, baseline/new separated.
- TS, Jest, Runtime all resolve locally.

### F18 — Final ACCESS-01 acceptance

**Checkpoint status:** NOT DONE.

**Solution:**

After all previous phases, perform final acceptance on isolated PostgreSQL environment:

- A01–A12 baseline scenarios
- R01–R12 correction scenarios
- Explicit coverage of F07, F08, F11 in appropriate scenarios (F07 in R01/R05 Read/Update parent independence; F08 in R07/A07 Explicit Grants and object permission inheritance; F11 in R07/R08 drop guards and allowed removal)
- Generate delivery evidence only in final delivery stage:
  - E01: actual source changes and final diff
  - E02: expected/actual results of each scenario (A01–A12 and R01–R12)
  - E03: SQL, inheritance, Cache, Sync and Migration evidence, including before/after and proof of no manual cache reload
  - E04: delivery status, changed files list and final Commit (no AI attribution from commit message per AGENTS)

**Files:** acceptance spec, unit tests, delivery docs under `docs/architecture/goal-040/access-01/`.

**Dependencies:** phases 1–6.

**Acceptance criteria:**

- A01–A12 and R01–R12 pass.
- No finding F01–F18 without coverage/proof.
- E01–E04 produced and reviewed.
- Typecheck no new errors; lint/format clean.
- Final status ready for architect review.

## 4. Final Seven-Phase Execution Plan

The order below places schema/upgrade/backfill of the lifecycle column at the start of phase 3, before any test depending on it; phase 3 no longer depends on phase 5. Phase 5 now contains only application sync (F12).

| Phase | Capability delivered | Findings | Prerequisites | Targeted end-of-phase verification |
|---|---|---|---|---|
| 1 | Definite local resolution and full baseline typecheck | F17 | Graphify update | local build + realpath check in TS/Jest/Runtime + once full baseline typecheck |
| 2 | Record access evaluation core: explicit/implicit combination, fail-closed inheritance, Creator guard, shared budget, validation/runtime parity, Read/Update parent independence | F01, F02, F03, F04, F05, F07 | Phase 1 | related unit tests + R01–R05/F07 scenarios once |
| 3 | Three-state lifecycle schema/upgrade/backfill migration executed first; policy lifecycle; membership validity including direct Member/FK path; object permission inheritance; real cache invalidation | F13, F10, F06, F08, F14 | Phase 2 | execute Fast Instance column command and Workspace backfill on test DB first; then related unit and PostgreSQL tests for three-state lifecycle, membership/Member path, Explicit Grants, R06/R08/R12 once; A09/R10 via native application integration per F14 |
| 4 | Remove global state; complete metadata drop guards with pre-migration snapshot and workspace lock | F09, F11 | Phase 3 (especially F10) | guard tests for Object/Field/Role/ObjectPermission drops, simultaneous/cascade drops, two workspaces and concurrency once |
| 5 | Complete Application Sync protection for policy, inheritance and lifecycle state | F12 | Phase 3 (F10), Phase 4 (F11) | unit tests for Converter/KeepWorkspaceOwned and once Update/Reinstall/Uninstall Sync scenario (R09) |
| 6 | Real dynamic business grouping including Customers group and complete read path/system object coverage | F15, F16 | Phases 2, 3, 4 | once R11, Root/Joined Query and extended A10/A11/R16 tests |
| 7 | Comprehensive ACCESS-01 acceptance and E01–E04 evidence | F18 | Phases 1–6 | once full A01–A12 and R01–R12, final full typecheck with baseline separation, produce E01–E04 |

Dependencies after correction:

- Phase 3 does not depend on phase 5.
- Lifecycle state column migration and backfill run at the beginning of phase 3 before any test depending on `recordAccessPolicyState`.
- F12 in phase 5 depends only on F10 output (phase 3) and F11 output (phase 4).

### Per-phase details

#### Phase 1 — Local Resolution and Full Baseline Typecheck (F17)

- Deliverable: reliable TypeScript, Jest and Runtime resolution in this worktree without touching the external repo.
- Source/environment changes:
  - local `twenty-shared` build
  - verify realpath of destination before creating local link under `packages/twenty-server/node_modules/twenty-shared` -> `../../twenty-shared`
  - run full baseline typecheck once and record baseline errors
- Targeted verification once:
  - realpath resolution in TS/Jest/Runtime
  - one small Record Access unit test to sanity check test runner
  - full typecheck baseline (not partial)
  - confirm `D:\CrmSource\twenty` untouched

#### Phase 2 — Record Access Evaluation Core (F01, F02, F03, F04, F05, F07)

- Deliverable: central engine with fail-closed handling of explicit/implicit policies, Creator, broken metadata/MORPH, shared budget, validation/runtime parity, Read+Update parent conditions.
- Source changes:
  - remove `hasGuardedCreatorRuleSet`; always append implicit restriction with AND
  - shared strict branch resolver for MORPH/O2M/inverse
  - fix `compileEmptyInheritLinks` to fail-closed with four-state distinction
  - combine parent Read + optional Update in `compileInheritTerminal`
  - guarantee no budget reset/leak
  - unify validation and runtime
  - update unit tests/fixtures
- Targeted verification once:
  - `build-record-access-gate.util.spec.ts`
  - `validate-record-access-configuration.util.spec.ts`
  - R01–R05/F07 unit or base PostgreSQL tests once

#### Phase 3 — Lifecycle Schema/Migration, Policy Lifecycle, Membership, Permission Inheritance and Cache (F13, F10, F06, F08, F14)

- Deliverable: three-state policy model persisted and migrated before dependent tests; AuthContext/member validity; explicit grant caps; real cache invalidation.
- Source changes:
  - new Fast Instance column command (nullable state) + Workspace backfill command (F13 order; before dependent tests)
  - state model and lifecycle helper
  - atomic transitions in `ObjectPermissionService`
  - cache handling for three states and fail-closed damage
  - consistent JwtAuthStrategy member resolution with deletedAt/workspace isolation
  - direct Member rule/FK live WorkspaceMember proof in SQL
  - cap `explicitObjectRecordsGrants` and deny on cycles/unknown source
  - verify/complete cache invalidation in runner and listeners
  - rewrite A09 and add R10 with real services; add R06/R08/R12
- Targeted verification once:
  - execute Fast Instance command and Workspace backfill migration on isolated test DB, including rerun idempotency promise (clear/active preserved)
  - related unit tests for lifecycle, permission inheritance, permission intersection, auth member resolution
  - PostgreSQL tests for membership/Member path, R06/R08/R12 once; A09/R10 via the existing native application integration route specified in F14, after remaining source corrections. A blocked runtime proof does not block other corrections and does not qualify Phase 3 as ready.

##### Approved Phase 3 final amendment

- An absent object permission row retains native behavior. A stored row with missing/unknown marker, invalid active policy, or conflicting payload denies. Preserve atomic policy/state writes and existing correct F06/F08 behavior.
- Add a native Slow Instance finalizer, leaving the committed commands intact. Use set-based, idempotent classification of the eligible legacy cohort, preserve decided markers and JSONB, and stop on ambiguous missing-marker/SQL-null rows. Treat JSONB literal null as restricted. In transactional `up`, assert no null markers before applying `DEFAULT 'never_defined'` and `NOT NULL`; `down` removes only those two constraints. Verify the normal order, the already-advanced resume route with the native instance runner (no forced version bypass on populated targets), empty installs, reruns and rollback/reapply. Use one migration process with no concurrent writers, not a custom coordinator.
- Verify lifecycle and production permission materialization; PostgreSQL A07 proves the explicit parent cap independently of field restrictions, R06 proves live membership, R08 asserts exact permission denial with native read granted, and R12 proves migration compatibility. F14 requires three distinct proofs: immediate native next request with unchanged credentials and unaffected control; focused existing membership listener/cache invalidation; deterministic revoked-permission expiry at the current cache seam. No alternate harness, reload, retry, or restart as evidence.
- SQL fixture may reset only `core` and the schema derived from `20202020-a001-4001-8001-000000000001` in verified disposable `access01_acceptance_test`. Use existing `test` for native init and light seed only after verifying emptiness or exclusive allocation. No broad reset. Verify cache, queue (including inherited/fallback URL), and Pub/Sub isolation; one temporary dedicated Redis instance is authorized if needed, internal or loopback only. Never touch shared Dev Redis. Use temporary `.env.test` overrides only with exact restoration, native harness port 4000, and leave main Dev at localhost:3001 unchanged. Remove only the temporary Redis instance and stop only task-owned processes. Stop an affected operation if safety cannot be proven.
- Record actual expected/observed results, TypeScript and formatting checks, environment restoration, and migrated candidate identity. No Phase 4 work; unavailable runtime proof remains blocked.

#### Phase 4 — Metadata Drop Guards without Global State (F09, F11)

- Deliverable: no module global state; workspace-scoped pre-migration drop guards in all deletion paths with integrated workspace lock.
- Source changes:
  - remove `publishedEntries`/publisher
  - pure full dependency extraction (Member + Inherit + `inheritsObjectPermissionsFrom` + implicit readability + inverse)
  - object/field/role/objectPermission validators
  - authoritative `from` snapshot or same-transaction DB read
  - create workspace migration lock covering snapshot acquisition, validation and apply as one critical section
  - cover Metadata Native and Application Sync paths
- Targeted verification once:
  - unit guard tests for all drop types
  - sequential/concurrent test for two workspaces and overlapping migrations
  - simultaneous/cascade drop tests
  - Application Sync path test

#### Phase 5 — Application Sync Protection (F12)

- Deliverable: Sync/Reinstall/Update cannot reset policy/inheritance/state or open access.
- Source changes:
  - add lifecycle state to workspace-owned properties
  - manifest converter state default for new rows
  - verify `keepWorkspaceOwnedProperties` handling with null/values
- Targeted verification once:
  - unit tests `keep-workspace-owned-properties.util.spec.ts` and converter spec
  - integration Update/Reinstall/Uninstall test (R09)

#### Phase 6 — Real Dynamic Business Grouping and Read Path Coverage (F15, F16)

- Deliverable: real business group scenario including Customers membership and full read path coverage with dependent system objects.
- Source/test changes:
  - R11 `salesGroup`, `salesGroupMembership`, `Customers` real membership, users, parent-child inheritance
  - extend A10/A11 with Root Query and Joined Query; verify all read paths
  - verify system objects against explicit all/Creator/native permission
  - fix resolver/compiler/query builder only if a defect found
- Targeted verification once:
  - R11 PostgreSQL run
  - extended A10/A11/R16 tests
  - inspect generated SQL for join alias policy and absence of in-memory post-filter

#### Phase 7 — Final ACCESS-01 Acceptance and Evidence (F18)

- Deliverable: full acceptance and delivery evidence.
- Source/docs:
  - run all A01–A12 and R01–R12 once on isolated PostgreSQL
  - produce E01 (source diff), E02 (expected/actual), E03 (SQL/inheritance/Cache/Sync/Migration evidence), E04 (delivery status and final commit)
  - final full typecheck with baseline separation, lint/format
- Targeted verification once:
  - complete acceptance suite
  - confirm no manual cache reload in Cache tests
  - traceability checklist against F01–F18

## 5. Execution and Verification Discipline

- Run targeted verification for each phase once after completing that phase; do not run repeated tests or typecheck mid-phase.
- Full typecheck only in phase 1 (baseline) and phase 7 (final). An intermediate full typecheck is allowed only if shared type boundaries genuinely changed, documented with technical reason, and at most once. No restricted or artificial typecheck accepted.
- A failed test may be re-run after the relevant source is fixed. Re-running a test without a change or technical reason is forbidden.
- Avoid repeated file reads without technical reason and repeated test runs.
- Comprehensive acceptance (A01–A12 and R01–R12) only in phase 7.
- Update `CORRECTION-PROGRESS.md` after each phase; do not mark prior unapproved work as architect-accepted.
- Continue phase to phase without intermediate architect approval unless blocked by a real blocker, architecture change requiring approval, or final delivery.

## 6. Traceability Matrix (F01–F18)

| Finding | Phase | Checkpoint status | Primary files/functions | Acceptance scenario |
|---|---|---|---|---|
| F01 | Phase 2 | DEFECTIVE | `build-record-access-gate.util.ts` `hasGuardedCreatorRuleSet`, `buildImplicitRestriction` | R01 |
| F02 | Phase 2 | INCOMPLETE | `build-record-access-gate.util.ts`, `resolve-record-access-runtime-step.util.ts` | R02 |
| F03 | Phase 2 | DEFECTIVE | `compile-record-access-path.util.ts` `compileEmptyInheritLinks` | R03 |
| F04 | Phase 2 | INCOMPLETE | `build-record-access-gate.util.ts`, `compile-record-access-path.util.ts`, `build-row-access-policy.util.ts` | R04 |
| F05 | Phase 2 | DEFECTIVE | `resolve-record-access-path-step.util.ts`, `validate-record-access-configuration.util.ts` | R05 |
| F06 | Phase 3 | NEEDS PROOF | `jwt.auth.strategy.ts`, `workspace-repository.ts`, `compile-record-access-path.util.ts`, `global-workspace-member.listener.ts` | R06 + A09 |
| F07 | Phase 2 | INCOMPLETE | `compile-record-access-path.util.ts` `compileInheritTerminal` | R01/R05 parent Read/Update independence |
| F08 | Phase 3 | INCOMPLETE | `apply-object-permission-inheritance.util.ts`, `compute-permission-intersection.util.ts`, `workspace-roles-permissions-cache.service.ts` | A07/R07 object permission inheritance |
| F09 | Phase 4 | DEFECTIVE | `record-access-dropped-metadata.util.ts`, validators, orchestrator/runner lock | R07/R11 drop guards + concurrency |
| F10 | Phase 3 | NOT DONE | `object-permission.entity.ts`, `object-permission.service.ts`, cache, lifecycle helper | R07/R08 |
| F11 | Phase 4 | INCOMPLETE | `record-access-dropped-metadata.util.ts`, `flat-*-validator.service.ts` | R07 drop guards |
| F12 | Phase 5 | INCOMPLETE | `workspace-owned-properties...constant.ts`, manifest converter, `keep-workspace-owned-properties.util.ts` | R09 |
| F13 | Phase 3 | INCOMPLETE | `2-42` upgrade commands, `object-permission.entity.ts` | R12 |
| F14 | Phase 3 | NOT DONE | `workspace-migration-runner.service.ts`, listeners, acceptance spec | R10 |
| F15 | Phase 6 | NOT DONE | `record-access-acceptance.postgres.spec.ts`, fixture | R11 |
| F16 | Phase 6 | NEEDS PROOF | `workspace-repository.ts`, acceptance spec | A10/A11/R16 |
| F17 | Phase 1 | DEFECTIVE (resolution env) | local `twenty-shared` dist/resolution, local link | full typecheck baseline/no new errors |
| F18 | Phase 7 | NOT DONE | all tests and E01–E04 docs | A01–A12 + R01–R12 + E01–E04 |

## 7. Delivery Evidence (Phase 7 Only)

- E01: actual source changes and final diff.
- E02: expected and actual result for each scenario A01–A12 and R01–R12.
- E03: SQL, inheritance, Cache, Sync and Migration evidence including proof of no manual cache reload.
- E04: delivery status, changed files list and final Commit.

Evidence is produced only at final delivery after phase 7 acceptance, not after intermediate changes.

## 8. Change Record — Architect Corrections Incorporated

1. **F01:** exact ANY/ALL semantics for multiple parents; independent policy AND vs relation-branch OR.
2. **F03:** Creator guard distinguishes soft-deleted/missing parent, broken relation and genuinely empty relation; absence of a live row does not alone grant Creator.
3. **F06:** membership validity also proven on direct Member path and Foreign Key through live WorkspaceMember checks in SQL.
4. **F09/F11:** authoritative pre-migration data is the `from` snapshot (or same-transaction store read), not optimistic maps alone; workspace migration lock covers snapshot acquisition, validation and apply; same-workspace concurrent migrations handled.
5. **F10/F13:** backfill never converts active-damaged policy or valid-evidence prior active policy to `never_defined`; historical data limitation documented; rerun never overwrites existing `cleared` or `active`.
6. **F17:** definite local resolution method with realpath check before local link creation; TS, Jest and Runtime all use this workspace's `twenty-shared`; no external changes and no restricted/artificial typecheck.
7. **Phase order:** lifecycle state migration and backfill run at the start of phase 3 before dependent tests; phase 3 no longer depends on phase 5.
8. **F15:** `Customers` group tested through real membership and access determination, not just group creation.
9. **Execution:** targeted verification once per phase; failed test rerun allowed after related source fix; no repeated step without change/reason; comprehensive acceptance only in phase 7.
10. **Migration concurrency:** workspace lock integrates snapshot, validation and apply.
11. **Backfill evidence:** valid evidence of prior active policy prevents JSONB-NULL → `never_defined`.
12. **Resolution safety:** check realpath of destination before creating local link; no write on external repo.

## 9. Phase 4 source audit and proposal (historical; superseded by §10)

**Audit baseline:** `faa2d8a517d1136ca24df26e2ece1cdff0664137`, `feat/crm129-g040-fast-dev`. Local HEAD and the remote ref matched before the audit. A depth-1, 550-token query of the existing Graphify graph located the migration orchestrator and drop utility; findings below were checked against source. No build, test execution, database write, or source/test change was performed. No Phase 4 runtime result is claimed.

**Owner decisions:** Phase 3 is accepted with the historical native upgrade and advanced resume gates deferred to ACCESS-04. Both must still pass before production acceptance. Retain the separate PostgreSQL 14/14, fresh current-schema initialization, native A09/R10 and focused Phase 3 evidence. This proposal does not change the five ACCESS tasks, the existing approved requirements above, or the scope of Phase 5. It authorizes no implementation.

### Independent source findings

Server paths in this section are relative to `packages/twenty-server`. `WM` below means `src/engine/workspace-manager/workspace-migration`.

| Finding | Verdict and source evidence |
|---|---|
| A. Global state | **Confirmed.** `WM/workspace-migration-builder/validators/utils/record-access-dropped-metadata.util.ts:21-31,55-114` uses an unkeyed module array. `validateFlatObjectPermissionDeletion` publishes from an **optimistic** map only when its delete validator runs (`flat-object-permission-validator.service.ts:315-331`). Object, field and role builders precede object permission (`WM/services/workspace-migration-build-orchestrator.service.ts:165-235`); some builds never call the publisher. Object and field validators read it (`flat-object-metadata-validator.service.ts:174`, `flat-field-metadata-validator.service.ts:356`). Stale, missing and foreign data are possible by construction; locking alone would not correct the data source or order. No cross-workspace runtime outcome was exercised. |
| B. Direct object-permission protection | **Confirmed, with a boundary.** `validateFlatObjectPermissionDeletion` checks row existence, the shared `isRecordAccessPolicyRowActive`, nonempty `inheritsObjectPermissionsFrom` and native role editability (`flat-object-permission-validator.service.ts:341-379`). Keep those checks; remove only the publisher there unless a focused defect warrants more. They apply to explicit permission-row actions, not all parent removals, and do not supply authoritative pre-migration semantics by themselves. |
| C. Role deletion | **Confirmed; a guard is required.** `RoleResolver.deleteOneRole` calls `RoleService.deleteManyRoles`; the native matrix declares role deletions, not permission deletions (`src/engine/metadata-modules/role/role.service.ts:342-441`). `validateFlatRoleDeletion` has no record-access dependency check. The delete role handler deletes the role through the runner and the object-permission entity has `ON DELETE CASCADE` for both role and object (`src/engine/metadata-modules/object-permission/object-permission.entity.ts:33-53`). This is referential cleanup, not policy validation. More importantly, `deleteManyRoles` rebinds users, API keys and agents **before** submitting the delete (`role.service.ts:416-426,508-583`); neither a validator-only nor an unlocked preflight fix makes a rejected deletion free of authorization side effects. Keep native default-role, editability, actor-lockout and target eligibility rules. |
| D. Dependency traversal | **Confirmed and refined.** `getRelativePathFields` only sees `inherit` path field IDs. The guard has no lifecycle marker, no full relation graph, and no incoming permission-inheritance edge check. `resolveRecordAccessPath` and `resolveRecordAccessRelationStep` already handle branching, terminal targets and reverse inverse-field resolution; `resolveRecordAccessRuntimeStep` also verifies ORM mapping of all MORPH branches. Junctions are ordinary consecutive path hops, not a new relation kind. `validateRecordAccessConfiguration` enforces `workspaceMember` terminals; `compile-record-access-path.util.ts` uses live membership metadata and checks. `resolveRecordAccessPolicyLifecycle` must classify an existing row; raw JSON presence is not equivalent. `resolveImplicitInheritedRecordAccessPolicy` and `resolveParentFieldUniversalIdentifiers` supply implicit policy and effective parent selection; `resolveInheritedReadabilityParents` is an existing record-share consumer to cross-check, not a substitute for gate semantics. `applyObjectPermissionInheritance` works per role across source objects. |
| E. App Sync ownership | **Confirmed; no duplicate implementation.** `src/engine/metadata-modules/flat-entity/constant/workspace-owned-properties-by-metadata-name.constant.ts:17-19` lists all three fields; `from-object-permission-manifest-to-universal-flat-object-permission.util.ts:39` already initializes `never_defined`. The manifest operation builder and `buildFromToAllUniversalFlatEntityMaps` use `keepWorkspaceOwnedProperties`. This protects retained rows during merge; it is not a guard for deletions, including cascade. Phase 4 proves the shared drop invariant at the manifest boundary, not the full Phase 5 Update/Reinstall/Uninstall ownership matrix. |

### Native boundary findings and recommendation

- **Snapshot and writer convergence.** `WorkspaceMigrationValidateBuildAndRunService` loads related maps, expands side effects (except the legacy literal path), computes the maps and calls `validateBuildAndRunWorkspaceMigrationFromTo`; that method builds before calling `WorkspaceMigrationRunnerService.run` (`WM/services/workspace-migration-validate-build-and-run-service.ts:87-207,279-386`). `WorkspaceMigrationFlatEntityMapsService` only puts affected entity types into normal `fromToAllFlatEntityMaps`; `dependencyAllFlatEntityMaps` is filtered by involved application IDs (`:50-82,107-185,189-225`). `setupOptimisticCache` initializes mutable working maps from those maps. Neither the application slice nor optimistic maps are a complete workspace dependency snapshot. Object and field API services explicitly build delete matrices including related metadata (`ObjectMetadataService.deleteOneObject`, `FieldMetadataService.deleteOneField`); side-effect expansion can add further actions. Use the actual expanded actions plus database/handler cascades, not the original request arrays. A direct builder invocation is not authorization to apply its output.
- **Application paths.** `ApplicationManifestMigrationService.syncMetadataFromManifest` computes manifest operations and calls the record-based migration service; `ApplicationManifestMigrationService.syncPreInstallLogicFunctionFromManifest`, `ApplicationSyncService.runUninstall`, and `TwentyStandardApplicationService.synchronizeTwentyStandardApplicationOrThrow` use the direct from/to entrypoint. In `runUninstall` the application slice is used as `from`, with empty `to` and `isSystemBuild: true` (`application-sync.service.ts:374-446`). The uninstall hook currently runs before migration validation; application deletion and resource cleanup follow a successful migration. A rejected metadata deletion must leave native application/metadata intact. Hook ordering is a separate approval point below. Full workspace erasure is a separate lifecycle, not an application uninstall exemption.
- **Current transaction boundary and exact limitation.** The runner retrieves cached maps and application data before `queryRunner.startTransaction()` (`WM/workspace-migration-runner/services/workspace-migration-runner.service.ts:243-343`), then executes handlers, commits, rolls back, invalidates and runs existing post-commit side effects (`:342-561`). The existing boundary can remain unchanged only if a transaction-owned workspace lock and final authoritative validation are added immediately after transaction start and before the first handler. Prebuilt actions and transpilation still came from unlocked, potentially stale caller/app-slice maps. Final validation must bind each protected destructive action to the source identity and coverage it was built from, including expanded relation/permission cascades and role-target intent. If that binding cannot be complete for a caller, reject or rebuild from locked rows before any handler. Current object IDs alone do not prove freshness. The existing `lock_timeout`, `WORKSPACE_SCHEMA_DDL_LOCKED`, session advisory helper and metadata-version increment are not this fence. Repo precedent for a transaction-owned advisory lock exists in `src/database/commands/agent-history/agent-history-migration.service.ts`.
- **Recommended minimum architecture.** Preserve runner transaction ownership, action execution, rollback, cache invalidation and after-commit behavior. Add one pure, workspace-scoped F09/F11 check in the existing transversal validation stage, but perform authoritative final validation after the runner transaction starts and before any native handler. Acquire the transaction-owned workspace lock first; read workspace-wide committed object, field, role, roleTarget and permission rows on that same query runner without Redis publication; validate the expanded action plan, cascade footprint and source freshness. Rebuild protected actions from locked rows or reject with an explicit stale-operation conflict when action provenance, source coverage, omitted rows, role-target intent or permission update intent cannot be proven. A clear or inheritance detachment in the candidate cannot subtract dependencies committed in `from`; only a separately persisted authorized release can. Do not exempt `isSystemBuild`. Keep unrelated native edits/deletes and compatible updates working.
- **Lock and writer participation.** Use the existing transaction-owned `pg_advisory_xact_lock(hashtextextended(...))` pattern (`src/database/commands/agent-history/agent-history-migration.service.ts:388`) on the runner query runner with a namespaced workspace key. The lock must be acquired by every protected migration and policy writer, not only by the runner. Normal role-target create/delete/update paths converge through `RoleTargetService` and the migration runner; object-permission upsert also converges through it. However, `RoleService.deleteManyRoles` currently calls `rebindTargetsOfRoleToDeleteToDefaultRole` before the role-only migration (`role.service.ts:416-421,507-583`), and that rebind uses separate service calls/cache reads, so it is not atomic with the delete and can mutate assignments before validation. `UserWorkspaceService.deleteUserWorkspace` directly deletes role targets (`user-workspace.service.ts:353-367`), and workflow cleanup can directly delete an unused agent-only role (`ai-agent-role.service.ts:167-205`). These are protected writer/entrypoint gaps that must be included in the boundary or explicitly classified as offline/quiesced; no guard may silently claim complete serialization.
- **Role-target feasibility, ordering and side effects.** `computeOrderedMigrationActions` places role deletes before role-target creates/updates and only places explicit role-target deletes before agent deletes (`WM/utils/compute-ordered-migration-actions.util.ts:48-60`). `RoleTargetEntity` enforces one target kind with workspace-scoped uniqueness for users, agents and API keys, while role FK deletion cascades (`role-target.entity.ts:20-45`). The native update handler performs a workspace-scoped transactional `UPDATE` on the existing runner query runner (`update-role-target-action-handler.service.ts:50-60`). Cache invalidation includes role maps, target maps, user/API-key maps and agent target maps (`workspace-migration-runner.service.ts:66-82,95-132`). This makes existing roleTarget update actions a feasible atomic rebind mechanism, but source inspection does not yet prove that the action builder can preserve all current target eligibility/error mapping and notification semantics, or that action ordering is sufficient when a role delete and target updates coexist. Implementation must first prove those conditions; otherwise retain native rebind only after a locked preflight and stop for architect review of a narrowly scoped transaction-aware change. No role-target service rewrite is approved. A rejected multi-role deletion must not change any assignment.
- **Dependency footprint.** Index once per relevant workspace migration by object/field/role universal identifier and role/object permission pair. For all default and operation-scoped `member` and `inherit` rules, include the source, each resolved hop/owner/target, the required reverse inverse and all declared MORPH branch fields and targets. Use the repository's actual successor graph, not names. Include direct FK/record membership terminal object and required identity/live-row metadata, plus native owner/creator backing fields where used. Include `INHERITED` object configuration, explicit and effective fallback parent relations and their branch dependencies, and same-role permission inheritance source/recipient/cascading rows. Track compatible updates separately from removing a previously required relationship, branch, identity or effective parent. No SQL compilation or second permission evaluator is needed. When a strict resolver cannot resolve a branch, retain declared edges/known endpoints as diagnostics; do not turn unknown into an empty safe set. For fully opaque damage, block deletion of the owning row/role/object and metadata changes whose safety cannot be established; an unrelated role/application with no intersecting dependency is not automatically blocked. Recommended conservative default when an opaque policy prevents proving object/field disjointness: reject the ambiguous destructive structural change with a clear repair/clear path. Approve this availability trade-off explicitly.
- **Other writers and teardown.** The normal object, field, role, roleTarget and object-permission APIs converge through the migration path, while direct runner callers found in upgrade commands are search-vector/backfill maintenance routes, not record-access permission deletions. The workspace hard-delete lifecycle uses a separate session advisory lock and deletes members, metadata and schema outside the migration runner (`workspace.service.ts:691-769`); it must be treated as an explicit full-workspace teardown and either quiesced against active migration or covered by a supported lifecycle exclusion. App deletion occurs after successful uninstall migration in a separate transaction. Orphan cleanup and agent-role cleanup are maintenance paths, not active API flows, but must be classified in the implementation inventory rather than assumed safe.
- **Alternatives rejected.** Reordering builders or replacing the array with a workspace-keyed singleton still uses the wrong state. Passing a snapshot to four independent validators repeats traversal, misses migration-wide cascade/rewire decisions, and does not fix the writer race. A late runner-only lock, a Redis lock or optimistic final-state check leaves gaps. Database triggers, a new coordinator, a bespoke cache or a broad role service rewrite violate minimum modification of tested native source. Reuse the existing failure pipeline, builders, action handlers, transaction and cache/event path.

### Architect audit addendum: lock, freshness and scalability

**Evidence baseline:** `66e1d58d50af6e5781c393499e10a583724e7b38` on `feat/crm129-g040-fast-dev`. Source inspection only. The following findings supersede conflicting recommendations above; they are not implementation approval or runtime evidence.

**Native mechanisms verified.** `src/database/commands/agent-history/agent-history-migration.service.ts:376-397` starts a `QueryRunner` transaction, acquires `pg_advisory_xact_lock(hashtextextended($1, 0))` on it, performs the work, then commits or rolls back. Reuse that pattern with a new metadata-purpose key, not the agent-history key or the session lock helper. `WorkspaceCacheRowsBatchLoader` accepts a `getRepository(...).find` source and scopes its reads by `workspaceId` (`workspace-cache-rows-batch-loader.ts:28-32,75-78,233-252`). A transaction manager adapter fits that shape; do not call the shared cache recompute pipeline. Reuse the row requirements, mappers and lookup indexes. The loader only reads registered workspace-scoped entities, so read the workspace row and any eligibility/ownership rows not covered by its registry explicitly with the same manager. Keep stored lifecycle distinctions needed by the existing resolver; do not let mapper defaults or JSON normalization turn missing or damaged state into `never_defined`.

`WorkspaceMigrationRunnerService.run` already owns the transaction, handler dispatch, rollback and cache publication. Its initial maps and app lookup are pre-transaction (`:243-343`); native handler transpilation happens **inside** dispatch (`:361-382`) but uses those maps unless replaced. `WorkspaceEntity.metadataVersion` has a GraphQL deprecation reason (`workspace.entity.ts:248-253`); it still has callers, and this runner advances it after object/field changes, not on every policy or target change (`workspace-migration-runner.service.ts:56-82,95-125`). `ObjectPermissionEntity`, `SyncableEntity` and `WorkspaceRelatedEntity` do not declare `VersionColumn`. Native permission update/delete handlers match `{ id, workspaceId }`, not an expected revision. A per-row revision alone would not validate a missing row, a cross-entity edge, or an FK cascade. No version column, table, trigger, parallel lock subsystem or new migration runner is justified.

**Writer boundary.** The checked-in branch does **not** satisfy a shared locking contract. The plan below gives each identified writer a disposition; no claim of complete participation is valid until those entrypoints are wired or excluded and the native acceptance gate passes. Classify by what can change or cascade, not by `isSystemBuild`, caller name or the presence of an explicit delete.

| Path | Source finding and minimum disposition |
|---|---|
| Object and field metadata APIs, standard app sync, manifest apply/cleanup, role and object-permission APIs, role-target assignment (users/API keys/agents) | Both operation-record variants and direct from/to converge in `WorkspaceMigrationValidateBuildAndRunService`. Use one required protected apply check at `WorkspaceMigrationRunnerService.run`, including creates, updates, deletes and semantic relation changes. Include agent deletes that cascade into targets. Dry runs are advisory and read-only. Preserve ordinary non-domain migration actions. |
| Policy upsert, role assignment and default-role edits | `ObjectPermissionService.upsertObjectPermissions` resolves omissions against earlier rows and may return an apparent no-op (`:142-200,207-272`); capture the original role-scoped row set and raw omission/clear intent there. `RoleTargetService.createMany` derives replacement deletes from its earlier target read (`:59-121`); retain that target-set expectation. `WorkspaceService.updateWorkspaceById` saves a previously read full entity (`:291-294,397-404`); serialize the `defaultRoleId` write on the same key and prevent an unrelated settings save from restoring a stale default. Bootstrap default-role and Dev seeder writes must be isolated to initialization/disposable operation or participate if available on an active workspace. |
| Role deletion and workflow cleanup | GraphQL and the native role tool converge on `RoleService.deleteManyRoles`. Workflow agent-step cleanup is an **active** writer: `workflow-version-step-operations.workspace-service.ts:121-145` calls `AiAgentRoleService.deleteAgentOnlyRoleIfUnused`, which currently checks assignments then deletes the core role directly (`:167-205`). Replace that direct delete with a guarded native role migration preserving cleanup-specific intent; recheck agent-only status and the expected assignment set under the lock. Do not substitute the ordinary default-role rebind for cleanup or keep an unguarded repository delete. |
| Membership, API keys and agent target liveness | `UserWorkspaceService.deleteUserWorkspace` directly deletes user targets; `RoleTargetEntity` also has cascading API-key and agent FKs. Fence the direct target deletion and relevant liveness changes in their own existing native transaction, or use a verified same-manager row-lock/recheck for a concrete target-only state change, with a documented lock order. API-key revocation is a liveness change, not a role deletion. Preserve revocation and membership-removal semantics; ordinary business-record changes, including live membership checked by the runtime, are not metadata plans. Do not claim that row locks replace the workspace fence for policy or structural writers. |
| App uninstall and failed-install cleanup | Direct/queued uninstall and failed-install cleanup reach `ApplicationSyncService.runUninstall`, then `ApplicationService.delete` in a separate transaction (`application.service.ts:697-746`). `SyncableEntity.applicationId` uses `ON DELETE CASCADE`; a successful earlier app-scoped migration, including a zero-action result, does not prove the application-row delete is safe. Acquire the same key in the existing app-delete transaction before mutation and fail closed if protected owned rows remain or appeared; check the locked app identity and use the same guard for any supported cascade. Do not change hook ordering: the hook may already have run. On a runner refusal, application and runtime resources remain intact. If the later app-row check refuses, do not delete the app or its runtime resources; an already committed earlier migration cannot be undone by this check. If all-or-nothing across these two native commits is required, stop for architect review rather than introduce a new lifecycle. |
| Historical and maintenance writers; workspace erasure | Direct runner callers in 2-18, 2-20 and 2-35 are search-vector actions; preserve only the exact audited action shape, with native identity validation and the workspace key if they touch the guarded projection. Other upgrade commands directly write field metadata and permission lifecycle (including 2-42). They must have documented, enforced exclusion from live writers during upgrade; `WORKSPACE_SCHEMA_DDL_LOCKED` alone does not fence direct SQL. The orphan command queries missing workspace IDs including soft-deleted workspace rows in its existence check; restrict destructive use to an excluded maintenance window. Normal App Sync is not maintenance. `WorkspaceService.deleteWorkspace` hard purge uses a different session lock and multiple steps; require a supported terminal workspace admission/drain exclusion before purge, including stale in-flight applies, or stop for architect review. Do not rewrite committed upgrades or assume the teardown lock cooperates with the metadata lock. |

**Source-level correctness argument for keeping `startTransaction` where it is.** Prefer rejection over a second build. On protected apply, acquire the workspace key with the runner's existing bounded lock wait before the first handler; take the authoritative read after acquisition on that manager using fresh-statement visibility. Then compare the exact input that produced the plan against the locked projection: workspace/app identity, row IDs and universal IDs, relevant before-values and relations, and equality of the covered source sets, including rows previously absent. Capture expectations at the original read, not from a newer cache immediately before dispatch. A manifest/from-to scope must compare its complete owned set for inferred deletes, but the guard must read dependencies across all apps. For a patch, compare every input value used to fill omitted fields; for relation expansion, compare reciprocal edges, branches and affected row sets; for rebind, compare live targets, actor/default-role checks and destination eligibility. If complete action provenance or before-values are missing, reject rather than re-label the stale payload. Validate actual ordered action types, identities, values and expanded/implicit FK effects; pass the verified list and authoritative resolution maps to dispatch so validation and execution cannot select different rows. A protected authoritative no-op that signifies successful removal or upsert must check freshness too; a dry run never authorizes apply.

Given those conditions, a competing writer that committed first is visible to the locked read: a changed input or new dependency either invalidates the plan or is evaluated by the guard. A competing writer behind the lock cannot change that dependency between validation and dispatch; once admitted, it must validate its own inputs, including referenced metadata. The transaction releases the lock on commit or rollback independently of cache publication. This argument is conditional on the writer matrix, not a proof that the current branch is safe. If a route cannot provide complete membership/source coverage or share the fence, reject its protected operation and stop for review; relocating the runner start would not fence a direct writer or repair already-resolved caller input. Keep the native SQL rollback/release; because the current catch calls rollback handlers for the whole planned list (`:438-507`), add a narrow pre-dispatch refusal path that skips action compensation and publication when no handler ran. Preserve existing compensation after action execution begins.

**Minimum role and App Sync changes.** Native `roleTarget` update can change `roleUniversalIdentifier` in place, and the update validator checks exactly one target kind and destination assignability. The current order is **not** sufficient: role delete cascades the target away before the later `UPDATE`, whose handler does not check `affected`. In `compute-ordered-migration-actions.util.ts`, put only the validated rebind updates to an already-existing, surviving default role before deletion of their source roles; leave unrelated ordering intact. Keep the native handler, constraints (workspace + principal uniqueness), normal assignment services and runner cache invalidation. In `RoleService` replace only the pre-run assignments with target-update intent and preserve caller errors for default/actor/editability and target ineligibility, including native filtering of revoked API keys and handling of inactive or missing targets. Under the lock prove exact target cardinality and distinguish explicit removals from rebinds. Verify transactional rollback after a rebind action and warm-cache user/API-key/agent observations in the later acceptance run. Do not fall back to a separate preflight followed by out-of-transaction assignments.

Keep native App Sync merge, converters and hooks. `keepWorkspaceOwnedProperties` accepts only `isDefined` values (`:42-53`), which excludes `null`; therefore blanket preservation for damaged stored nulls is not source-proven. Reject an unintended policy/state transition from locked persisted values at protected apply. Do not introduce an ownership bypass to let app-owned policies be cleared; verify the supported authorized route before claiming that control. Reuse native transversal failure reporting, but run the **one** pure authoritative F09/F11 dependency check immediately before dispatch, not on optimistic maps. Remove the module-global publisher/readers and preserve existing local validators. The architect has approved conservative denial for damage whose disjointness cannot be proven and removal of an implicit-only leaf when no protected permission row or surviving consumer depends on it; those are no longer open policy decisions.

**Scalability boundary, source only.** Place the metadata key only on the classified mutation boundaries above. `WorkspaceRepository` attaches access predicates to SQL (`workspace-repository.ts:2059,2099-2175,2296-2311`). `SearchService` uses a workspace repository with bounded result reads (`search.service.ts:112-138,286-380,405-482`); chart reporting delegates to the common group-by runner (`chart-data-query.service.ts:248-263`). These ordinary data paths do not call the migration runner or need the proposed metadata lock. `CommonBaseQueryRunnerService:143-167` does support **other**, opt-in transaction locks for registered business hooks; the claim is not that all CRM record operations are lock-free. Ordinary SQL locks and possible DDL contention remain independent of the advisory key.

`buildRowAccessPolicy` and `compile-record-access-path.util.ts:135-258,308-409` emit SQL predicates, including correlated `EXISTS`/`NOT EXISTS` for membership, relations and inherited policies. PostgreSQL evaluates them with the record query. Normal access evaluation does not pre-enumerate every authorized record ID or load all candidate business records into application memory. This does not mean writes never materialize data: `WorkspaceRepository.resolveWritableRecordIds` checks only the supplied IDs (`:1467-1489`), and `runMutation` can count candidates and load matched event snapshots before mutation (`:1492-1539,2023-2059`). Nested/branched predicates and per-alias compilation can grow SQL and planning cost even with configured depth, path and subquery budgets; join selectivity, indexes and large bulk snapshots remain performance questions. On the metadata side, snapshot/index cost scales with workspace metadata, and native DDL can extend lock hold time. Load only needed columns and sets, index once, keep Redis/publication and external hooks outside the lock, and keep ordinary query paths unchanged. Million-record benchmarks and unrelated runtime tuning remain in ACCESS-05; no benchmark was run.

### Proposed work packages

The file names below locate the planned edits; proposed new test files are not present at the audit baseline. Estimates are engineering hours including local focused verification, not calendar commitments.

| ID | Objective and existing implementation | Required change and exact touch points | Depends on | Acceptance and verification | Hours |
|---|---|---|---|---|---:|
| P4.01 | Make source provenance and protected-entrypoint coverage explicit without moving the runner transaction. | Add a small protected-operation contract to the existing migration argument/orchestrator types and `WorkspaceMigrationValidateBuildAndRunService`: record caller source coverage, expanded action identity, destructive intent and whether the operation is a full-workspace or app slice. Thread it through `WorkspaceMigrationFlatEntityMapsService` and the existing runner call. Classify normal object/field/role/roleTarget/permission APIs, manifest and standard-app sync, uninstall, role rebind, membership removal, workflow cleanup, legacy matrix and direct prebuilt runner routes. | Architect approval | Contract checks show app-filtered or stale inputs cannot be treated as authoritative; non-domain maintenance actions retain native behavior; every protected writer has a boundary classification. | 3–4 |
| P4.02 | Serialize the authoritative decision and native write while preserving runner ownership. | Keep `WorkspaceMigrationRunnerService` as transaction owner. Immediately after `startTransaction`, acquire a namespaced workspace `pg_advisory_xact_lock` on its query runner, load authoritative workspace-wide rows without Redis publication, validate the expanded action/cascade footprint and source provenance, then execute existing handlers. Rebuild protected actions from locked rows or return a stale-operation conflict; do not start a second transaction or move ownership to the public service. Include policy upsert and all protected writers in the lock contract. | P4.01 | Real PostgreSQL: same workspace waits or returns bounded conflict before first handler, distinct workspace proceeds, lock releases on commit/rollback, stale app-slice/action plans fail closed, and dry-run remains write-free. No new lock subsystem, Redis lock, schema or transaction coordinator. | 5–8 |
| P4.03 | Gate deletes centrally without shared state. Existing transversal validation and native failure aggregation are reusable. | Rewrite the drop utility as pure, called at the runner's locked pre-dispatch boundary with the verified actions and committed snapshot. Reuse the native transversal report shape and translate it at `WorkspaceMigrationValidateBuildAndRunService`; do not add a second guard in the build orchestrator. Remove publisher and object/field global readers; retain `validateFlatObjectPermissionDeletion` local rules. Reuse stable permissions code and native structured report/interceptor. | P4.01–02 | Unit: previous migration and second workspace cannot influence results; inactive unrelated deletes pass; batch clear-plus-drop and simultaneous drops see the original committed row. No global mutable state. | 2–3 |
| P4.04 | Account for explicit policy graph and terminals. Strict path resolution already exists. | Extend the pure drop utility with an adapter to `resolveRecordAccessPath`, `resolveRecordAccessRelationStep`, `getRecordAccessPolicyRuleSets` and `resolveRecordAccessPolicyLifecycle`; expose only missing identity/branch facts from helpers if needed. Compare selected semantic relation changes on before/after structural maps. | P4.03 | Table-driven tests for both rule types, default and operation scope, source/target/intermediate, reverse, junction, every MORPH branch, terminal, valid policy versus damaged/unknown/inconsistent state, and unrelated field or benign change. | 3–5 |
| P4.05 | Account for implicit readability and permission inheritance. Both have existing runtime semantics. | Add implicit effective parent and declared dependency projection in the same utility using `build-implicit-inherited-record-access-policy.util.ts`, `resolveParentFieldUniversalIdentifiers` and existing relation projection. Index incoming/outgoing `inheritsObjectPermissionsFrom` using `apply-object-permission-inheritance.util.ts` semantics; do not change grants or query compilation. | P4.04 | Unit coverage for explicit and inferred implicit parents, multiple/branch parents, incoming source and recipient rows, same-role transitive dependencies and valid prior committed release. | 2–3 |
| P4.06 | Enforce role/object cascades and atomic role rebind with minimum native change. Existing native role deletion rebinds early; parent FK cascades skip explicit row validation. | Add cascade coverage to the one guard. First prove whether current `roleTarget` update actions can represent the existing user/API-key/agent rebind intent inside the runner transaction, preserving target eligibility, workspace uniqueness/check constraints, action ordering, error mapping, notifications and cache invalidation. If yes, assemble those existing actions in the guarded transaction and remove only the pre-run mutation. If no, stop for architect review of the smallest transaction-aware adaptation; do not rewrite ordinary role assignment services. Leave role/permission validator native checks intact. | P4.02–05 | Native API denial preserves role, permission row and every binding; unrelated and previously cleared roles still rebind/delete correctly. Prove batch rejection, uniqueness/eligibility failures and rollback. | 5–8 |
| P4.07 | Make manifest removal, uninstall and system builds use the same gate without redesigning lifecycle. Workspace-owned merge already exists. | Adapt snapshot/diff call sites in `ApplicationManifestMigrationService`, `ApplicationSyncService.runUninstall` and `TwentyStandardApplicationService` as needed. Use all workspace parents/permissions even if caller only owns one app. Keep converter and ownership definitions intact. The uninstall hook currently precedes migration validation, so document and test that a rejected uninstall preserves application/metadata but cannot claim hook atomicity; do not hold the DB lock across user code unless separately approved. | P4.02–06 | Native integration rejects a cross-app referenced removal by manifest update and system-build uninstall, permits unrelated removal and permitted uninstall, and preserves metadata/application on refusal. Residual hook effects are explicitly recorded. Preserve additive/dry-run behavior. | 3–5 |
| P4.08 | Prove rejection preserves authorization using the native workspace fixture. Existing A09/R10 tests access revocation, not destructive migrations. | Add `test/integration/metadata/suites/record-access/record-access-metadata-drop.integration-spec.ts` (proposed) using `createNativeRecordAccessWorkspace`, existing role/object/field API and manifest helpers; add focused tests beside new validation utility and orchestration. Use native migration service for a multi-entity matrix not exposed by one GraphQL mutation. | P4.03–07 | Run the API/manifest rows in the matrix below: stable validation reports, no partial metadata/role changes, still-restricted reads and positive controls, not merely expected error text. | 3–5 |
| P4.09 | Prove concurrency, freshness, writer coverage and damaged-row guard against real storage. Existing scoped PostgreSQL fixture and native integration environment are available. | Add focused lock/snapshot cases within the native migration integration harness and a small damaged-state case reusing `record-access-acceptance.postgres.spec.ts` fixture if native APIs cannot author damage. Exercise stale caller inputs, stale action construction, simultaneous policy changes, role rebind overlap, membership removal, workflow cleanup classification and full workspace teardown exclusion. Use deterministic test synchronization and native application of decisions; corrupt state only in the disposable PostgreSQL fixture. | P4.02, P4.06–08 | Same-workspace serial ordering (or explicit busy/conflict), cross-workspace isolation even with shared standard universal IDs, stale plans fail closed or rebuild, every protected writer is serialized/classified, rollback/release, and stored damaged-state denial. Positive controls included. | 5–8 |
| P4.10 | Record evidence and enforce the delivery boundary. Existing acceptance and correction records already distinguish native from SQL evidence. | Update `ACCEPTANCE.md` and `CORRECTION-PROGRESS.md` after actual Phase 4 verification; run formatting/diff and affected tests once. No Phase 5 or ACCESS-04 execution here. | P4.01–09 | Report actual command/suite results, candidate SHA, conflict/rollback evidence, and unverified items. No changes to accepted Phase 3 evidence or unrelated sources. | 1–2 |

**Revised estimate after the addendum: 42–66 engineering hours** (about 5–8 working days), excluding architect review, environment outages, the deferred ACCESS-04 gates and ACCESS-05 benchmarks. The table's base rows sum to 32–51 hours. The audit adds 10–15 hours: 3–4 for original-input capture, authoritative no-ops and pre-dispatch refusal (P4.01–03); 3–5 for direct writers, teardown exclusion and the second app-delete transaction (P4.06–07); and 4–6 for native regression evidence at these boundaries (P4.08–09). This estimate covers the minimum adaptations above, not redesign of teardown, App Sync, role assignment or the runner.

### Acceptance matrix (planned, not executed)

| Gate | Native or focused evidence | Required result and control |
|---|---|---|
| F09 source and ordering | Pure guard and orchestrator tests with untouched `from` and mutated optimistic/action maps | Order-independent, no published state, no interference between sequential workspace builds. Clear/rebind in the same destructive batch cannot erase the prior dependency; an unrelated action still succeeds. |
| F11 relation footprint | Targeted tests using current strict path fixtures; representative native relation field/target deletion with a real stored policy | Cover direct, reverse inverse, junction intermediate, MORPH branch and workspace-member terminal; reject change that breaks a committed dependency, allow label-only edits and unrelated field/object deletion. |
| F11 implicit and permission inheritance | Focused parent/inheritance cases plus native object or field dependent-drop case | Declared and effective parent edges survive; incoming/source permission inheritance and active/damaged own rows block the appropriate cascade. Unrelated permission rows and metadata remain deletable. |
| F11 direct, cascade and batch | Native object/field/role API and real migration service with a combined matrix; direct object-permission deletion via the native builder/runner route | Denial leaves metadata, physical schema, rows, role targets and exact restriction unchanged. Default-role/editability controls remain; prior committed clear/detachment permits valid deletion; same-batch clear does not. |
| F11 damaged state | Existing lifecycle cases reused; one scoped PostgreSQL fixture gate using real stored rows and native guard path | Active SQL/JSON null, malformed JSONB payload and other lifecycle mismatches remain protected, with an actionable repair path. Ordinary requests cannot create test damage. |
| F11 App Sync | Existing native manifest update and uninstall helpers exercised with caller and policy in different app scopes | Same failure even on system-build uninstall; application and referenced metadata remain. Unrelated update/deletion/uninstall succeeds. Full F12 R09 ownership/reinstall acceptance remains Phase 5. |
| F09 concurrency and cleanup | Native calls coordinated at a transaction boundary against real PostgreSQL and isolated Redis; no mocked authorization and no sleeps | Cover both writer orders, stale permission patches and apparent no-ops, new rows omitted by an old app slice, changed relation expansion and reassignment inputs, and intervening protected rows before application-row deletion. Verify workflow cleanup and the audited direct writer/exclusion paths. Same-workspace writes serialize or return a bounded conflict; a second workspace progresses independently. After rollback or rejection, another valid mutation completes; warm-cache observations agree with committed metadata. |
| F09 workload boundary | Source assertion of lock call sites plus representative native record/search/report regression checks in the affected suite after approval | The proposed metadata advisory key is absent from ordinary record evaluation; record visibility and writes still use existing SQL predicates. No benchmark or result-size performance claim in Phase 4. |

**Shortest verification pass after approval:** run the new/affected focused guard/orchestrator suites, one scoped native integration gate using the existing `test` database, isolated Redis and `createNativeRecordAccessWorkspace`, and the new PostgreSQL case(s) only on `access01_acceptance_test`. Use existing app/metadata API helpers, assert stable error codes plus database/API state and representative record visibility; use a deterministic barrier rather than timing or repeated retries. No Apple demo seed, shared DEV, browser, new database/container, manual cache reload, security mock, or blanket re-run of A09/R10, the 14 PostgreSQL cases, or historical upgrades. Run a package typecheck once only if the shared migration type boundary changed, per the approved plan's verification discipline. Reuse unaffected results.

### Architect decisions and stop conditions

1. **Transaction and workload scope.** Approve preserving the existing runner transaction as the owner. Add a transaction-owned workspace lock and authoritative final validation immediately after transaction start and before the first native handler. Verify nested call avoidance, action freshness/provenance, complete protected-writer participation, post-commit publication, stable conflict reporting and lock duration. Document the roleTarget action option as the minimum path if it preserves rebind semantics; if not, stop for a narrowly scoped architect decision. Keep unrelated non-domain writes, filesystem/network work and cache recompute outside the security transaction wherever possible. A failed migration must leave no partial protected DDL, metadata or rebinds.
2. **Damaged policies and implicit consumer removal.** Approve conservative denial when disjointness cannot be established; do not turn damaged state into absent policy. Recommend permitting removal of an implicit-only consumer when no protected permission row and no *surviving* consumer depends on it; enforce prior committed clear/detachment for active explicit rows and retain guard for parent sources, including when both are proposed for deletion together. If the intended rule is stricter for implicit-only leaf removal, settle it before implementation.
3. **Uninstall hooks and full workspace deletion.** A rejected app uninstall must not remove the application or runtime resources. A hook may already have run at baseline; do not hold the DB lock across user code or claim hook side effects are atomic. Keep hook behavior outside F09/F11 unless architect approves a lifecycle change; if required, propose a guarded preflight plus final locked validation and explicitly define residual hook-side-effect semantics. Full authorized workspace erasure uses its own lifecycle (`WorkspaceService.deleteWorkspace`) and is not an active-workspace migration exception. If it can overlap an active migration, require supported quiescence/exclusion before approval; do not silently change erasure semantics.
4. **Other writers and rollback.** Confirm remaining protected direct/legacy writers, including membership roleTarget deletion, workflow agent-role cleanup and full workspace teardown, must use the same boundary or are explicitly offline/quiesced with a supported lifecycle exclusion. Do not amend committed historical commands or bypass the guard in system mode. No schema/format/permission-engine change is proposed. Roll back failed transactions through the runner. If a deployed fix must be reverted later, stop destructive metadata operations until equivalent protection is restored; reverting the change must not be treated as permission to make unsafe drops. A new lock service, bespoke cache, trigger, data migration or broad rewrite requires separate approval.

**Planning exit:** `ACCESS_01_PHASE_4_MINIMAL_PLAN_READY_FOR_ARCHITECT_REVIEW`. Stop here; explicit Chief Architect approval is required before any implementation or runtime acceptance work.


## 10. Chief Architect decision — shortest safe Phase 4 execution

This section supersedes conflicting implementation choices, estimates and planning stop markers in §9; §9 remains the source audit record. Scope is F09/F11 only. No new planning cycle. Speed is the primary optimization subject to fail-closed correctness and preserving native behavior. Do not claim complete writer coverage until the implementation gate proves it.

### Binding implementation decisions

- Keep the existing runner transaction, native handlers, cache publication and rollback. Use one workspace-namespaced transaction advisory key, existing bounded lock wait, same QueryRunner manager, fresh READ COMMITTED statements after acquisition. No version column, schema migration, new runner, Redis lock or general transaction framework.
- Reuse WorkspaceCacheRowsBatchLoader and existing mappers where compatible. One authoritative projection of required metadata, indexed once. Compare original source expectations (including absent rows, complete relevant sets, omitted patch values and app ownership) against locked rows; reject stale or incomplete intent with a stable conflict. Do not rebuild twice or introduce a generic provenance framework. Carry only inputs actually consumed by protected actions. Validate and dispatch the same verified actions and resolution maps. Protected no-ops must also check their original inputs. Dry-run remains advisory. Pre-dispatch refusal must not compensate unexecuted actions.
- One pure dependency guard, no global publisher, reuse existing strict relation/lifecycle/inheritance helpers. Protect committed explicit and implicit dependencies, role/object/app cascades, damaged state and same-batch clear/drop. Allow unrelated changes and approved implicit-only leaves. No changes to runtime SQL compiler.
- Role deletion: use native roleTarget updates before source-role delete only for verified surviving default-role rebinds; preserve eligibility, exact target set, actor/default restrictions, native cache and rollback. Do not rewrite ordinary assignment. Check affected cardinality for the rebind. Workflow agent-only cleanup: retain automatic cleanup for safe roles, but skip protected or uncertain cleanup (leave unused role); perform the eligibility/assignment/dependency check and deletion under the same workspace fence, preferably native guarded migration. Never use ordinary default-role rebind for cleanup. No workflow redesign.
- Membership: inspected deleteUserWorkspace has NO explicit shared transaction. Soft deletion gates access by membership; hard deletion directly deletes RoleTarget then membership. Do not pretend an existing transaction exists. Use the smallest same-manager transaction/fence for relevant direct target/liveness writes where needed to serialize rebind; revocation must remain allowed. Verify API-key/agent cascade and liveness paths; no blanket lock on business-record writes.
- Default role: updateWorkspaceById spreads a previously read entire entity into save. Prevent unrelated settings saves from restoring stale defaultRoleId; fence explicit default-role changes only. Preserve unrelated DNS/settings behavior.
- ApplicationService.delete has its own transaction and updates file references before deleting the app. Acquire same key and recheck locked app identity and remaining owned/cascade dependencies BEFORE first update. Keep existing hook and storage ordering. Earlier committed migration cannot be rolled back by later refusal; no claim of cross-transaction atomicity. No App Sync redesign; F12 full ownership/reinstall acceptance remains Phase 5.
- Historical maintenance and terminal workspace purge: no rewrite of historical commands or teardown. Prove existing operational exclusion/admission drain for overlapping protected writes, or fail closed at affected boundary and report precise blocker. Do not silently disable normal workspace deletion or assume its session lock is the same fence. Audit actual direct writers using targeted rg/call sites, not full graph rebuild. Existing direct search-vector routes may retain native behavior only for verified non-domain action shapes.
- Keep lock off ordinary CRM reads/writes/search/reporting. ACCESS-05 owns million-record benchmark. No new infrastructure, branch, worktree, port, database, browser run or intermediate full build.

### Ten execution packages (replace §9 estimates and execution sequence)

| ID | Deliverable | Local acceptance |
|---|---|---|
| P4.01 | Targeted writer inventory and minimal source expectation contract | Every protected route classified; missing provenance rejected; no generic framework |
| P4.02 | Shared transaction key, fresh projection, stale/no-op check and pre-dispatch refusal | Same manager; no handler on conflict; existing rollback/publication retained |
| P4.03 | Pure central guard; remove global publisher | No cross-workspace/order leakage; committed snapshot used |
| P4.04 | Explicit dependency footprint using strict helpers | Direct/reverse/junction/MORPH/member terminal and benign changes |
| P4.05 | Implicit parents and permission inheritance | Protect incoming/source dependencies; approved leaf and prior clear controls |
| P4.06 | Native role rebind ordering, guarded workflow cleanup, direct target/default-role boundary | No partial rebind, no lost revocation, safe cleanup preserved |
| P4.07 | App slice freshness and final app-delete guard; maintenance exclusion | Cross-app dependency protected; no lifecycle rewrite; exact exclusion proof or blocker |
| P4.08 | One focused native integration suite using existing fixture | Real rejection preserves metadata, schema, bindings and record restriction; positive controls |
| P4.09 | Deterministic real PG concurrency and damaged-state cases | Both writer orders, stale/no-op/app slice, cross-workspace, rollback/release, direct writer coverage |
| P4.10 | Final affected verification and evidence in existing records | Actual results and SHA, no repeated unaffected suites, no Phase 5 |

Execute in dependency order; combine overlapping tests and use existing fixtures. No formal report per subtask, no repeated source reads or speculative refactors. One affected typecheck if shared types change, one focused native gate and scoped PG cases, no full regression or browser. Keep existing test DBs and isolated Redis. Final evidence only in ACCEPTANCE.md and CORRECTION-PROGRESS.md. Existing §9 acceptance matrix remains binding except that maintenance exclusion is a source/operational proof, not a mandate to redesign teardown.

The prior 42–66h estimate is not an approved commitment; it includes alternatives and broader verification. Do not replace it with an invented duration. Optimize actual execution by reuse and eliminating duplicated work; report actual elapsed time and any concrete blocker. No arbitrary time cutoff or security shortcut.

Architect approves this bounded implementation direction, not a claim that all writers have already been proven. Stop only for a concrete unresolved security boundary, incompatible native contract requiring broader redesign, or failed acceptance that cannot be fixed within scope. No further planning-only round. Final marker: `ACCESS_01_PHASE_4_READY_FOR_ARCHITECT_REVIEW` only after actual acceptance; otherwise report exact blocker. Do not start Phase 5.


### Security re-audit amendment (binding before implementation)

- Authorization is conditional, not a security certification. Before implementation of each boundary, verify actual callers and direct repository/SQL/cascade writers; do not infer completeness from names. Unknown protected paths must fail closed, not be silently exempted.
- Cache publication is a separate security boundary: runner commits before invalidateCache and catches publication failures. Verify that concurrent recomputation cannot publish an older permissive snapshot after a newer restrictive commit, and that failed publication cannot leave a permissive cache usable by subsequent requests. Reuse existing cache consistency mechanisms if sufficient. Test warm-cache restrictive update/revocation, two commits with reversed publication completion, and publication failure. If native mechanisms cannot guarantee safe subsequent authorization, stop for a narrow architect decision; do not introduce a global lock on record reads or claim Phase 3 proves these new races. In-flight requests and post-success requests must be distinguished explicitly.
- Workspace teardown uses a different session advisory lock and a multi-step purge. A workspace existence check alone is not admission/drain proof. Verify no new or stale protected apply can enter after terminal admission closes, and no in-flight apply can overlap destructive purge. Do not hold the transaction key across nested uninstall calls or external hooks. If existing lifecycle cannot prove exclusion, stop before claiming completion; do not silently disable deletion.
- No-op success must be covered at BOTH ObjectPermissionService early return and orchestrator zero-action return; dry-run cannot authorize later execution. Validate original intent and all authorization-relevant source sets, not just action target rows. Include authorization of the acting principal and default-role eligibility if they can change while waiting; no stale privileged mutation after revocation.
- Direct workflow cleanup skip is allowed only after authoritative locked eligibility/dependency evaluation; never swallow arbitrary database or authorization errors. For application final delete, reject any unexpected remaining protected metadata/cascade before file reference changes. Verify SQL NULL vs JSON null lifecycle distinction is preserved by projection.
- Bound lock acquisition before any protected read/write; ensure transaction rollback/release on every refusal, including acquisition timeout. No nested independent transaction acquiring the same key. Use a consistent lock order for direct target writers. Verify no compensation for unexecuted handlers.
- Final acceptance must distinguish source proof from runtime evidence. No claim of zero security bugs. These targeted gates replace duplicated tests, not the required security controls. Existing scope and ten packages remain unchanged.


### Final route consolidation and cache finding

Use the two existing orchestration inputs (operation record/matrix and direct from/to) and one runner apply boundary. Agent create/update/delete already uses the matrix; manifest main sync uses record, preinstall uses from/to; standard sync uses from/to and legacy matrix. Do not add per-service locks to these callers. Capture only original consumed inputs at callers where they are resolved before orchestration (permission patch/no-op, target replacement, app slice, rebind). Preserve additive preinstall behavior. Direct exceptions: workflow role cleanup, membership hard/soft liveness, API key revoke/update and failed-create direct delete (FK cascade), explicit default-role changes, final application delete, maintenance/terminal purge. Classify actual write effects, not every method of those services. WorkspaceScopedRepository.delete merely scopes criteria; it is not a transaction fence. Do not globally modify that repository.

Cache audit: WorkspaceCacheService.invalidateAndRecompute clears memoizer, flushes, recomputes, clears memoizer again. checkLocalTTL permits local fresh entries; recomputeDataFromProvider reads rows through coreDataSource, mints random UUID hashes, updates local entries then mset publishes Redis data/hash without a visible generation comparison in this method. These are concrete race candidates, not a proven exploit. Inspect the read admission/memoizer and storage contracts before selecting a fix. Do not mistake random hashes for ordered revisions or merely serialize postcommit publishers while leaving ordinary recovery publishers unfenced. Prove restrictive update and failed publication across processes, including recovery and local TTL. If not already safe, present the smallest security-only correction and stop for architect approval if it requires new infrastructure or ordinary read-path changes. No blanket cache rewrite. This gate is mandatory; do not claim the existing cache is safe.

Fast execution: use one shared source expectation projection and one guard; reuse native mapping and fixtures. Group direct exceptions by common transaction helper only if needed, no generic framework. Combine overlapping acceptance scenarios, not their assertions. No further speculative plan expansion. Remaining historical/direct writer completeness and cache safety are explicit unresolved gates, not certified findings.


### Cache implementation decision gate — source audit refinement

Concrete source evidence: WorkspaceCacheService LOCAL_TTL_MS=100 and MEMOIZER_TTL_MS=10000. getOrRecomputeWithHashes wraps the entire local/Redis validation in PromiseMemoizer; a resolved memo hit returns directly until expiry. PromiseMemoizer generation symbols prevent a cleared pending entry from reinserting into that local memoizer, but do not fence provider Redis publication or other processes. CacheStorageService.mset has no expected-generation predicate; runScript and setIfAbsent exist, but Redis CAS alone cannot make a PostgreSQL commit atomic with Redis. WorkspaceRolesPermissionsCacheService derives grants from role, objectPermission, fieldPermission, flags, legacy predicates and object metadata; do not protect only recordAccessPolicy JSON.

Before coding a cache fix, trace actual authorization consumers and any independent request-level freshness mechanism. If none exists, do not promise immediate cross-process revocation from TTL, local clear, random UUID or postcommit retries. Compare only two bounded options: (A) reuse a proven existing authoritative security generation/admission mechanism, if present; (B) propose a minimal durable workspace security revision committed with protected writes and checked at the common authorization admission, with cache snapshots tagged by that revision. B is NOT authorized schema/read-path work yet. A revision check must not enumerate business records, must fail closed on unavailable authority, and must not relabel stale snapshots with a fresh revision; use coherent snapshot or before/after revision verification and reject/retry on mismatch. Redis conditional publication may optimize but is not the durable authority. Do not reuse deprecated metadataVersion without proving its semantics and all writers. No blanket TTL reduction, per-record database reads, global cache rewrite, or Redis lock workaround. If B is necessary, return a narrowly scoped decision with exact consumers/writers and cost before implementing it. The previous no-new-column preference is not a reason to accept stale authorization.

Minimal deterministic proof: two independent cache instances, warm permissive state, restrictive committed update, new authorization admission on second instance, delayed old provider completion, and injected publication failure. Include rollback positive control. Reuse existing test infrastructure and one suite; no sleeps or broad regression. This is an unresolved security gate, not a claim of exploit reproduction or completed audit.


### Confirmed source-level cache insufficiency and authorization boundary

WorkspaceAuthContextMiddleware builds identity, not a security revision. WorkspaceOrmManager.loadWorkspaceContext obtains rolesPermissions, userWorkspaceRoleMap, apiKeyRoleMap and relation metadata via getOrRecompute. WorkspaceDataSourceService.getDataSource passes permissionsPerRoleId unchanged. WorkspaceDataSource.buildRepositoryForObjectMetadataId resolves permissions from that captured map and passes them to WorkspaceRepository; nested repositories and transaction repositories reuse the captured map. AsyncLocalStorage is context isolation, not freshness. PermissionsService separately consumes cached flatRoleMaps/flatRolePermissionFlagMaps and rolesPermissions; an ORM-only correction is therefore insufficient for metadata mutation admission. Source-level counterexample: process B holds a resolved permissive memo entry, process A commits a restriction and clears its own memoizer, B admits a new context with the same key before expiry and receives the old map. No independent revision check exists in this inspected chain. Runtime reproduction and full consumer inventory remain mandatory; do not label this an executed exploit.

Define the guarantee as new authorization admissions after a restrictive commit, not retroactive cancellation of already admitted operations. Long-lived contexts, nested repositories, explicit role configs, jobs and transaction reuse must be classified; never allow a newly admitted operation to reuse a stale context merely because it is nested. Preserve existing system bypass semantics only within their approved scope; ACCESS02/03 still own their existing bypass/write gates. A candidate durable workspace revision must cover both ORM and administrative authorization, coherent metadata and role bindings, and primary reads (not replica lag). Do not approve schema/read-path changes until the remaining consumers and native alternatives are audited. No per-record checks. Keep the cache gate open and report actual evidence separately from source reasoning.


### Upstream-first cache correction audit

Independent inspection of twentyhq/twenty main, WorkspaceCacheService blob 04f2f5b7bfbba18688aec84f02412c9d7dba7cd3, confirms upstream already has WorkspaceCacheReadOptions.checkFreshness, bypass of local TTL and memoizer when true, expectedHash invalidation, msetAndMdel, conditional PUBLISH_WORKSPACE_CACHE_SCRIPT and stale memo-key clearing. Default checkFreshness is false. Upstream WorkspaceOrmManager inspected does not explicitly request checkFreshness; upstream migration runner still commits before cache publication. Thus upstream is a valuable implementation reference but not proof of durable postcommit authorization freshness. Conditional publication rejection also needs inspection of the returned computed data, not just Redis writes. Prefer narrowly backporting relevant proven upstream changes over inventing cache machinery, only after checking compatibility and exact upstream commit ancestry. No full upstream merge, no blanket cache refactor, no assumption that Redis CAS closes PostgreSQL/Redis commit failure. Separate inherited native risks from custom record-access regressions; retain existing ACCESS02/03 boundaries. Compare the minimal upstream-based correction against durable revision admission only after proving residual gaps and identifying actual security consumers. No implementation authorization for new schema/read path yet. Source comparison is not runtime reproduction.


### Upstream conditional publication: confirmed residual gap

Upstream WorkspaceCacheService lines 322–395 and 730–887 (blob 04f2f5b7bfbba18688aec84f02412c9d7dba7cd3): recomputeDataFromProvider assigns result.data and result.hashes before checking published[index]. Rejected publication sets hasUnpublishedEntries but returns computed data; getOrRecomputeProviderEntries merges it into returned data even with checkFreshness=true. This prevents stale cache overwrite but does not guarantee rejection of stale data at authorization admission. Do not cherry-pick this behavior as a security fix. Also the DB rows loader is not visibly a single coherent transactional snapshot in this method. For security-only admission, rejected publication must trigger bounded authoritative reload or denial; no stale fallback. This is source evidence, not a runtime exploit.

Decision sequence within P4.01/P4.02 (no extra task): (1) inspect native upstream changes and their dependencies; (2) establish exact security admission consumers and protected writers; (3) reject upstream-only freshness as a durable guarantee because postcommit invalidation failure remains; (4) compare narrow primary-DB coherent security snapshot per admission versus durable workspace revision with cached coherent snapshots. Measure metadata query count and latency, not business record count. The former avoids schema changes but may be costly; the latter adds a small schema/write contract and a primary revision lookup. Neither is authorized until exact scope/cost is reviewed. Do not backport unrelated cache packing, derived-provider or metrics refactors. Minimal proof must include rejected CAS returned data, cross-process memo hit, commit/publication failure, rollback, and mixed-generation role bindings/permissions. Reuse one deterministic suite. Keep all existing Phase 4 guards and ten packages; no further speculative architecture expansion.


### Binding owner direction — native-first, no invention (2026-12-25)

Supersedes the candidate revision/schema implementation direction, not the security acceptance requirements. Prefer existing Twenty invalidation and upstream fixes, then minimal corrections to those mechanisms, then standard PostgreSQL/Redis facilities only if necessary. No new security revision column, independent cache subsystem, ORM redesign, or new framework is authorized. A durable revision remains a rejected-for-now comparison, not an implementation task. Do not repeatedly reopen speculative architecture.

Within P4.01, trace the native invalidation contract and exact upstream fixes/dependencies: immediate postcommit invalidation, cross-process freshness at actual authorization consumers, conditional publication and rejection handling, and failure/recovery. Inspect whether native facilities can provide the required admission guarantee under rollback, process termination and Redis unavailability; do not equate successful invalidation with durable correctness. Compare existing mechanisms before proposing any addition. Preserve native cache for ordinary non-security reads; do not globally disable memoization or add per-record queries. If native correction is sufficient, use the smallest compatible patch and one deterministic focused suite. If insufficient, record a concrete counterexample, exact remaining gap, smallest alternatives and cost, then obtain architect decision before expanding scope. No full upstream merge, unrelated refactor, extra task, or intermediate build. Continue other independent P4 work; do not treat this open gate as a reason for endless planning or claim phase acceptance before closure.


### Focused source closure: role rebind and terminal lifecycle

RoleService blob 33e56e4abfa287bb6112f58494bf4232683309c0 confirms pre-run rebind at lines 416–421 and native rollback TODO at 507. FlatRoleTargetValidatorService (validators/services path) validates update by merging existing target with patch, requiring exactly one principal, existing destination role and native assignability. Reuse this validator and existing update handler; no new role assignment service or validator. P4.06 implementation direction is settled: collect native rebind intent without mutation, validate exact committed target set and surviving default role under existing runner transaction fence, order only these updates before source-role deletion, assert affected cardinality, preserve native eligibility/error semantics. Verify builder compatibility and rollback in existing focused suite; do not claim runtime proof yet.

WorkspaceService blob 87c79b5f44ffcec5ace024f101c2c69c36f62acb confirms soft deletion marks workspace only after membership removal and hard deletion uses existing application-uninstall session lock. WorkspaceDeletionApplicationUninstallJob uses the same native session lock and checks isWorkspaceDeletionPending before hooks. WorkspaceAuthGuard checks request.workspace presence only; it is not an authoritative drain barrier. P4.07 must reuse native lifecycle and lock ordering, not create a new lifecycle framework. Inspect all hard-delete callers and hook/runner nesting before deciding whether existing lifecycle excludes protected writers. A pending/deleted workspace check alone does not drain already admitted mutations. Do not acquire a session lock recursively or hold a transaction lock across hooks. If no native exclusion can be proven, report exact overlapping caller and smallest correction; do not silently disable deletion.

Cache direction remains native-first and not technically closed: immediate invalidation, cross-process admission and rejected publication handling must be demonstrated; PostgreSQL commit versus Redis failure remains an unresolved boundary. No new schema or independent cache mechanism authorized. This amendment settles the role implementation choice, narrows terminal lifecycle investigation and preserves the outstanding cache/writer inventory gates. It is not full source or runtime certification.


### Binding Phase 4 execution closure — performance, speed, native-first (2026-12-25)

This section supersedes earlier speculative cache alternatives and planning-only gates. Every remaining issue has an execution owner within the existing ten P4 packages; none may disappear from acceptance. No extra phase, branch, worktree, port, dependency, schema column, independent cache, ORM redesign, intermediate build or browser suite.

**P4.01/P4.02 — cache decision and implementation:** Reject reuse of deprecated WorkspaceEntity.metadataVersion (entity blob 5bc9579c907b66ab64ffa555dfded070e4fd3f0f; explicitly scheduled for removal). Runner blob 76e9cd6553532333daf43dc576e21cd45c98146b increments it only for object/field metadata after commit and after cache rebuild; WorkspaceService full-entity save also risks stale overwrite. Reject full security metadata reload per ordinary admission as default due to cost. Select narrow upstream-compatible backport of checkFreshness, atomic hash/data invalidation and conditional publication (upstream blob 04f2f5b7bfbba18688aec84f02412c9d7dba7cd3), only necessary dependencies. At actual security admissions bypass stale local memo/TTL, retain valid local computed data after hash verification, and reject/retry boundedly any rejected publication or mixed snapshot; never return stale grants. Keep ordinary non-security cache unchanged. Inventory ORM, administrative permissions, user/API/application identity and job/context admission consumers and all relevant writers; classify existing system bypasses without expanding ACCESS02/03. No per-record checks, no routine full permission recomputation, no global read lock.

**Mandatory cross-store closure:** Redis hash/CAS alone does not prove postcommit freshness. Within P4.02 evaluate native precommit invalidation and prevention of premature recomputation using existing transaction/advisory-lock and cache facilities. Explicitly prove failure before commit, commit then process death, Redis outage/recovery including stale restored state, rollback, concurrent rebuild and mixed-generation bindings. Missing/unavailable authority must deny rather than accept old grants. Do not claim pre/post invalidation or Redis Pub/Sub alone is sufficient. If native mechanisms cannot meet this contract, report concrete counterexample and smallest measured alternative for explicit owner decision (no unauthorized schema/read-path expansion). This is a blocking acceptance condition, not an optional follow-up or permission to loop on planning. Continue independent P4 work while resolving it. Do not weaken the new-admission-after-commit guarantee or retroactively cancel already admitted operations.

**P4.06/P4.07 — remaining direct writers and teardown:** Complete targeted source inventory of repository/SQL/cascade writers and map each to existing runner or narrow same-manager fence. Retain settled native role-target rebind direction above. CleanerWorkspaceService confirms onboarding, suspended and billing-deactivated cleanup converge on WorkspaceService.deleteWorkspace after soft deletion; this is not proof of all callers. Audit remaining direct hard-delete callers, hook nesting, workspace liveness and terminal drain; use existing lifecycle and application-uninstall lock ordering, ensure no new protected mutation after terminal closure and no overlap with purge. No recursive session lock or transaction lock across external hooks. Preserve native deletion and maintenance behavior; concrete unresolved overlap blocks acceptance.

**P4.08/P4.09/P4.10 — one focused proof and closure:** Reuse existing isolated PostgreSQL/native fixtures. One deterministic suite covers two independent warm cache instances, restrictive role/policy/binding commit, reversed recompute completion, rejected publication return, mixed snapshots, Redis publication failure/process death/recovery, rollback positive control, and terminal admission/drain plus direct writer guards. Measure before/after warm authorization latency (p50/p95), Redis round trips, primary DB query count, cold rebuild and change cost with representative role/object/field counts; report actual measurements, no invented thresholds or PASS. No per-record overhead; no routine full rebuild. Reuse existing ACCESS05 scale benchmarks rather than duplicating them. Record exact changed paths, evidence and unresolved blockers in existing ACCEPTANCE/CORRECTION-PROGRESS. Phase 4 marker only when all mandatory gates actually pass; no Phase 5 until architect review. Source findings are not runtime certification.

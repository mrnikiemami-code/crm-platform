# ACCESS-01 — Approved Correction Plan

Status: `ACCESS_01_PLAN_APPROVED`
Repository: `mrnikiemami-code/crm-platform`
Branch: `feat/crm129-g040-fast-dev`
Baseline implementation: `57efd03316f0a1dd5b985e8f1dbb20cbd1875e3d`
Current correction checkpoint: `c77a68c42ad080a359751475c9d71053dbfe590a`
Checkpoint status: `ACCESS_01_PAUSED_FOR_EXECUTION_WORKFLOW_REPAIR`

This document is the single authoritative reference for the ACCESS-01 correction work. It is self-contained: it lists every finding, the agreed technical solution, the final seven-phase order, affected files and functions, dependencies, acceptance criteria, the traceability matrix, and the architectural constraints. Do not re-open architecture decisions confirmed here. Execute with `EXECUTE.md`.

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

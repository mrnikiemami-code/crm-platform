# ACCESS-01 — Progress

Plan: `docs/architecture/goal-040/NATIVE-ACCESS-FINAL-IMPLEMENTATION-PLAN.md`. Read this file first after any context change.

| ID | Subtask | Status |
|---|---|---|
| 01.01 | Contract | DONE |
| 01.02 | Native storage | DONE |
| 01.03 | Validation and fail-closed | DONE |
| 01.04 | Personal access | DONE |
| 01.05 | Group access and ANY/ALL | DONE |
| 01.06 | Record inheritance | DONE |
| 01.07 | Object permission inheritance and role cache | DONE |
| 01.08 | ORM wiring | DONE |
| 01.09 | EPI core replacement | DONE |
| 01.10 | Acceptance and delivery | DONE |

## Notes

### 01.01
- `twenty-shared/src/types/RecordAccessPolicy.ts`: `version: 1`, per-operation scopes (read, create, update before/after, delete, restore, destroy); missing scopes follow `read`, `update.after` follows `update.before`.
- `ObjectPermissions.recordAccessPolicies?: (RecordAccessPolicy | null)[]` (one per effective role, AND); `null` = stored policy that did not parse, denies.
- `parseRecordAccessPolicy` (strict, unknown keys rejected, uuids only) and `resolveRecordAccessScope` in `twenty-shared/utils`.
- Parser and scope resolver tests: `parseRecordAccessPolicy.test.ts` (11 PASS).

### 01.02
- `objectPermission.recordAccessPolicy` (jsonb) and `inheritsObjectPermissionsFrom` (uuid[] of object universal identifiers), wired through entity, flat/universal flat (derived), property config, DTO, upsert input, create conversion, upsert update/delete, manifest converter (`null`).
- Instance command `2-42-instance-command-fast-1798032600000-add-record-access-policy-to-object-permission` (hand-written: the generator needs a server build).
- Upsert input: omitted keeps the stored value, `null` removes explicitly; dropping a row that carries a policy is rejected (`RECORD_ACCESS_POLICY_REMOVAL_MUST_BE_EXPLICIT`).
- Local typecheck note: root `node_modules` is a junction to `D:\CrmSource\twenty`; server typecheck/tests use an untracked `packages/twenty-server/tmp-access01-tsconfig.json` mapping `twenty-shared/*` to this worktree's dist.

### 01.03
- `validateRecordAccessConfiguration` (record-access/utils) wired into create/update of `FlatObjectPermissionValidatorService`; `objectPermission` validation now also loads `fieldMetadata`.
- Checks: strict parse, relation-only paths owned by the current object, member path ends at workspaceMember, path/rule/step budget, inherit cycle per role, `inheritsObjectPermissionsFrom` unknown/self/cycle. Code `INVALID_RECORD_ACCESS_POLICY`.
- Role managers only: class-level `SettingsPermissionGuard(PermissionFlagType.ROLES)` on `RoleResolver` (covers `upsertObjectPermissions`).
- Cache invalidation reused: runner invalidates `rolesPermissions` on `flatObjectPermissionMaps` change; field changes need none because policies are compiled per query against current field maps (deleted field = FALSE).

### 01.04–01.06
- `record-access/utils`: `build-record-access-gate`, `compile-record-access-path`, `resolve-record-access-runtime-step`, `build-implicit-inherited-record-access-policy`, `resolve-record-access-scope-for-operation`, `resolve-record-access-path-step`, `validate-record-access-configuration`; limits in `record-access/constants`.
- Member on direct M2O to workspaceMember = `alias."fk" = :param` (no join); other steps = `EXISTS` with live-row bound; O2M uses inverse FK; MORPH = OR over morph siblings; creator = `createdByWorkspaceMemberId`, guarded by "all inherit links empty" in `any` sets.
- `subject.workspaceMemberId` from `isUserAuthContext(authContext)` only (repository) and the stored subscriber auth context (realtime publisher). Missing member = FALSE.
- Inherit terminal = full `buildRowAccessPolicy` of the parent (object permission included; `update` only with `requireParentWritable` on writes). Cycle = `visitedObjectMetadataIds` deny; depth and 12-subquery budget deny.
- Unit: `build-record-access-gate.util.spec.ts` 14 PASS, `validate-record-access-configuration.util.spec.ts` 8 PASS.

### 01.07
- `WorkspaceRolesPermissionsCacheService` reads `recordAccessPolicy` (parsed; unparseable = `null` = deny) and `inheritsObjectPermissionsFrom` per object permission row, then `applyObjectPermissionInheritance` per role: DAG in dependency order, `canX &&= source.canX` (never raises), cycle/unknown source = all false; field permissions untouched.
- `computePermissionIntersection` concatenates `recordAccessPolicies` across roles (all must hold); roles and default role data untouched.
- New columns carry `@WasIntroducedInUpgrade` (constant in `2-42/add-record-access-policy-to-object-permission-upgrade-command-name.constant.ts`).
- Unit: `apply-object-permission-inheritance.util.spec.ts` 5 PASS.

### 01.08
- Central point `buildRowAccessPolicy` (object permission, residual EPI guard, record access gate, record share gate, role predicate). Applied by `WorkspaceRepository.onBeforeExecute` / `applyRowLevelPermissionPredicates` to the root alias and every join alias, so find, findOne, count, query-builder groupBy/aggregate/search and nested relation queries all pass through it; update/delete/restore WHERE use the operation scope.
- Implicit INHERITED policy (note, task, attachment, timelineActivity, noteTarget, taskTarget, calendarEventTarget, messageThreadTarget) from readability parent fields; open when every parent is open, denied parent hides the child.
- Contract stubs: `WorkspaceRepositoryOptions.recordAccessFloor`, `WorkspaceRepository.assertWrittenRecordsAdmitted(ids, floor?)` (no behaviour), empty `record-access/constants/system-context-call-sites.constant.ts`.

### 01.09
- State (read-only): `default` DB workspace `afc7afb6` (4d) has a declared key with 0 registries, 0 anchors, 0 bindings (93 audit entries); other workspaces and `vnative` have none. No active EPI anywhere.
- Removed: EPI read gate `build-entity-permission-scope-gate.util.ts` (+ spec, replaced by native compiler tests) and the declaration API (`EntityPermissionScopeDeclarationModule`, resolver, service; frontend never used it).
- Compatibility: `isResidualEntityPermissionScopeDeclaration` denies ordinary custom objects while an active or malformed declaration remains; empty/retired/absent = native.
- Commands: read-only `epi:inventory`; `2-42-workspace-command-1798032600002-remove-retired-entity-permission-scope-declaration` deletes only an empty/retired declaration, errors on active/malformed. Not run against any database. Unit: `classify-entity-permission-scope-declaration.util.spec.ts`.
- Kept for later tasks (no license dependency): declaration cache service/module, `parse-…`, `get-entity-permission-scope-index` (`isOrdinaryCustomObject`, `isEntityPermissionScopedObject`), `resolve-admitted-anchor-…`, `resolve-entity-permission-scope-write-refusal`, explicit grants type.
- Hookups: ACCESS-02 replaces `WorkspaceRepository` EPI write methods (`assertInsertedEntityPermissionScopesAreAdmitted`, ungated count, event suppression), `common-api-context-builder.service.ts:110`, `record-export.workspace-service.ts:549-570` and fills `assertWrittenRecordsAdmitted`; ACCESS-03 sets `recordAccessFloor` in `WorkspaceDataSource.buildRepositoryForObjectMetadataId` and fills `SYSTEM_CONTEXT_CALL_SITES`; ACCESS-04 removes the residual guard and remaining EPI files once no workspace holds a declaration.
- Known gap (fail-closed already, see 01.10): deleting a field/object referenced by an active policy is not yet rejected by the validator; the compiled policy then yields FALSE (denied), never open.

### 01.10
- Real-PG acceptance A01-A12: 12/12 PASS on isolated `access01_acceptance_test`; regression 99 suites / 905 tests PASS; typecheck, oxlint, prettier clean. Evidence: `access-01/ACCEPTANCE.md`.
- Final status: ACCESS_01_CORE_READY_FOR_ARCHITECT_REVIEW.
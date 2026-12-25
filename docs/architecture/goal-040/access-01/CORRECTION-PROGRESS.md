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

- Status: DONE (not architect-accepted)
- Completed work: built local `packages/twenty-shared/dist` with the official package build commands (`npx vite build`, `npx tsgo -p tsconfig.lib.json --declaration --emitDeclarationOnly --noEmit false --outDir dist --rootDir src`, `npx tsc-alias`); verified destination realpath (`packages/twenty-server` is not a link) before creating a local junction `packages/twenty-server/node_modules/twenty-shared -> D:\CrmSource\twenty-g040-phase1\packages\twenty-shared`; verified TS (`tsgo --listFiles` resolves `D:/CrmSource/twenty-g040-phase1/packages/twenty-shared/dist/...`), Jest (`require.resolve('twenty-shared/utils')` resolves the worktree dist) and Runtime (node resolves the worktree dist and exposes `parseRecordAccessPolicy`).
- Verification result: full baseline typecheck `npx tsgo -p tsconfig.json --noEmit` in `packages/twenty-server` exit 0, zero baseline errors. No file written under `D:\CrmSource\twenty` (only pre-existing untracked docs listed by external repo status; unchanged).
- Remaining work: none for phase 1
- Next action: phase 2

### Phase 2 — Record access evaluation core (F01, F02, F03, F04, F05, F07)

- Status: DONE (not architect-accepted)
- Completed work:
  - F01: removed `hasGuardedCreatorRuleSet`; explicit policies and the implicit parental restriction are compiled separately and ANDed. `buildImplicitRestriction` mirrors `resolveImplicitInheritedRecordAccessPolicy` (declared parent inherit rules + guarded Creator).
  - F02/F05: shared strict relation step resolver `resolve-record-access-relation-step.util.ts` returns `{ kind: 'resolved', branches } | { kind: 'broken', reason }`; runtime step resolver, path validator and configuration validator use it, so broken MORPH siblings, broken O2M inverse, wrong ownership/type/target all fail closed.
  - F03: `compileEmptyInheritLinks` returns `1=0` for broken metadata and distinguishes genuinely empty relations (NULL FK, zero child rows, all morph siblings NULL) from missing/soft-deleted parents; creator is guarded in ANY and ALL sets against every declared parent field and rule-set inherit link.
  - F04: `RecordAccessEvaluation` budget is threaded through all referenced policy calls including `buildImplicitRestriction`/probe paths; exhaustion always ends in `denied`.
  - F07: `compileInheritTerminal` always evaluates the parent for `select` and ANDs the `update` parent scope only when `requireParentWritable === true` on a write.
  - Updated fixtures/mocks for strict universal-identifier resolution and phase-2 unit specs.
  - Updated A11 acceptance expectation: orphan creator note 5 is admitted by the guarded creator rule; dependent system objects with a denied parent return empty (no native exception) instead of opening.
- Verification result:
  - unit: `build-record-access-gate.util.spec.ts`, `validate-record-access-configuration.util.spec.ts`, `build-row-access-policy.util.spec.ts` — 3 suites, 38/38 tests passed.
  - PostgreSQL: `record-access-acceptance.postgres.spec.ts` against isolated `access01_acceptance_test` (twenty-db-1) — 12/12 passed.
- Remaining work: none for phase 2
- Next action: phase 3

### Phase 3 — Lifecycle schema/migration, policy lifecycle, membership, permission inheritance and cache invalidation (F13, F10, F06, F08, F14)

- Final execution approved from baseline `18d7576ba52279193efee1f6df4bcc70d5f80cec`; see the approved Phase 3 final amendment in `PLAN.md` for acceptance and isolation boundaries. The following baseline evidence is retained separately from final candidate verification. No Phase 4 work.
- F13/F10: retained the fast nullable column and workspace backfill from the previous commit. Added upgrade, down/up, workspace isolation and rerun assertions to the existing PostgreSQL acceptance spec. Creation defaults omitted policy to `never_defined` in the native converter, not via a database default. Explicit null sets `cleared`; omission on update preserves the previous marker. Metadata validation also protects damaged active rows. Historical SQL NULL alone cannot establish a previous restriction. No new evidence source for lost history was identified.
- F06/F08: bind user workspace to the authenticated user, resolve live membership from the workspace map instead of token claims, cap inherited explicit grants by parent permissions, and cover cycles, unknown parents and intersections. Added live direct and multi-step membership checks in the SQL suite.
- F14: replaced the manual A09 reload claim with `test/integration/graphql/suites/role/record-access-invalidation.integration-spec.ts` (A09/R10). Uses native sign-up, separate subject/control credentials, disposable records and roles, admin policy/role/assignment mutations and final subject removal. No manual cache reload, SQL mutation or retries in that scenario. No cache implementation change or invalidation success claimed.
- Passed: focused Jest, 8 suites, 86/86 tests, 43.02 s (JWT, inheritance, intersection, explicit grants, lifecycle, residual declaration classification and two local cache helper suites). Changed-file TypeScript diagnostics: 12 server files, no diagnostics. Formatting and diff whitespace checked. No full typecheck or combined acceptance run.
- PostgreSQL NOT VERIFIED: connection using test configuration to `localhost:5432/access01_acceptance_test` failed `28P01` (password authentication failed). Auto mode blocked credential reuse and the focused Jest run of `record-access-acceptance.postgres.spec.ts` before execution because its existing setup drops and recreates the fixture and `core` schemas. No Phase 3 migration ran. R06/R08/R12, affected SQL regressions, upgrade/down/up, idempotency and EPI compatibility remain unverified. Earlier Phase 2 results do not cover these edits.
- A09/R10 NOT VERIFIED: read-only `psql` inspection of `test` in `twenty-db-1` returned `test||` for the database and the two required relations (`core.workspace`, `core."objectPermission"`); zero non-system tables. `docker port twenty-redis-1` exposed the Dev Redis on 6379. `jest-integration.config.ts` overrides environment from `.env.test` (database `/test`, Redis `localhost:6379`). No isolated seeded candidate schema/cache was available. The integration command was not started, not a Jest failure. No reset, seed, flush or service changes.
#### Final execution checkpoint

Status: `ACCESS_01_PHASE_3_PARTIAL_BLOCKED`. Source and test corrections are in this delivery; the database migration and native HTTP acceptance have not run. The evidence above is from the earlier checkpoint, not this candidate.

- P3.01: an absent object-permission row still uses native authorization. An existing row with missing/unknown state, bad active policy or conflicting payload materializes a denial sentinel. Existing write semantics are unchanged.
- P3.02: the 2.42 slow instance finalizer rejects ambiguous SQL-null rows before changing data, preserves decided markers and payloads, and enforces the default and NOT NULL only after checking for unclassified rows. `down` removes only those constraints. The production registry/sequence-reader test confirmed fast instance → slow instance → workspace. No native runner execution, including advanced-target resume, was observed.
- P3.03/P3.04: strengthened A07 and R08 and retained R06 direct and multi-step membership checks. No F06/F08 production rewrite. The candidate PostgreSQL suite did not run.
- P3.05/P3.06: native A09/R10 assertions and checked teardown are in the existing integration suite. Focused membership listener/cache recomputation and permission expiry tests passed independently. Neither is a substitute for the blocked native HTTP run.
- Verification: 78 tests across 8 focused Jest suites passed; the separate upgrade-order test passed (79 tests across 9 suites total). Formatting and `git diff --check` passed. Direct server typecheck exited 2 with no diagnostics in changed files: two `OrmFlatFieldMetadata` projection diagnostics at `resolve-record-access-runtime-step.util.ts:67,73` and one unused directive in the pre-existing untracked `tmp-check-orm.spec.ts:10`.
- SQL isolation stop: read-only preflight identified `access01_acceptance_test` on existing `twenty-db-1`, with only `core` and the designated workspace schema. A separate idle client was present, exclusive disposable allocation was not established, and `ACCESS01_TEST_DATABASE_URL` was unset. The disposable schema reset and migration were not attempted.
- Native isolation stop: read-only preflight found `test` empty, but the effective host connection to `localhost:5432/test` from the native test configuration failed `28P01`. No initialization, light seed or harness start. Cache and Pub/Sub use `REDIS_URL`; queue may use `REDIS_QUEUE_URL` or fall back to `REDIS_URL`. The existing test Redis endpoint was Dev, not isolated, and no temporary endpoint was started because PostgreSQL preflight failed.
- Cleanup: `.env.test` remained byte-for-byte unchanged. No persistent environment changes, resets, Dev mutations or task-owned services to tear down. Historical scratch evidence was preserved and excluded from this delivery.

Remaining gates and expected/actual results are recorded in `ACCEPTANCE.md`. No Phase 4 work started.

#### Final fast-closure attempt

- Local and remote started at architect correction `426a99ae8e0e14f445d21f328e4c7ddbf3f53c76`; fast-forward reported up to date. The production fix was not rewritten. The new runtime-step regression passed all three cases, including rejection of a partially mapped MORPH and direct/reverse native controls.
- The direct server typecheck reported no production or new test diagnostics. Its only diagnostic was `TS2578` in the unrelated untracked `tmp-check-orm.spec.ts:10`; that file was preserved.
- Confirmed the two named test databases on `twenty-db-1` and confirmed the Dev app and worker use `default`. Auto mode blocked the authorized `DROP DATABASE ... WITH (FORCE)` operation before execution (`Cloud Storage Mass Delete`). A non-destructive check found `test` empty; auto mode separately blocked provisioning the scoped login and grants on `test` (`Permission Grant`). Verified that no temporary role or credential file was created. Neither PostgreSQL acceptance nor native A09/R10 ran. No command used `--force` to bypass native upgrade checks.
- A task-only Redis container started on a loopback port and passed `PING`. No app, cache, queue or Pub/Sub test was started. Auto mode blocked stopping and removing the task container (`Interfere With Workloads`); it remained running at the last check as `access01-phase3-redis`. `.env.test` remained byte-for-byte unchanged, and Dev Redis was not modified.
- Status remains `ACCESS_01_PHASE_3_PARTIAL_BLOCKED`. No Phase 4 or ACCESS-02 work started.

#### PostgreSQL acceptance checkpoint

- Reset and recreated only `access01_acceptance_test` and `test` on `twenty-db-1`. TCP authentication passed on both as the temporary non-superuser owner. Dev database and shared Redis were not touched.
- The existing PostgreSQL suite passed 14/14 in 5.086 s at candidate `1c53b7f817a90467f95a0d1e286ad783d098354f`. It covered A07, R06, R08, R12, retired EPI behavior, and the migration fixture. An initial run passed all test assertions but exited 1 at teardown because the optional evidence path was an empty string; the clean run left it unset. Direct inspection confirmed `NOT NULL` and `DEFAULT 'never_defined'` in the fixture.
- Native runner execution (fresh initialization, normal upgrade and advanced resume), light seed, and A09/R10 did not run. The attempted local launcher write for a temporary `.env.test` override was blocked (`Credential Materialization`). `.env.test` remained byte-for-byte unchanged; the native database remained empty. The scoped login and isolated loopback Redis were retained for native acceptance and future isolated regression runs.

#### Restored DEV snapshot and reusable test environment

- Used `pg_dump --format=custom` in `twenty-db-1` against DEV `default` with read-only transactions. `pg_restore --list` verified the archive (3,217 lines); the transactional restore into `test` succeeded. Verified as the scoped role: 4 workspaces, 203 object metadata rows, 4,096 field metadata rows, and 205 upgrade receipts before the native upgrade attempt. No writes to the DEV database or shared Redis.
- The runtime import of `WorkspaceIteratorService` is required: before the correction, Nest failed to resolve constructor argument 0; after it, the native command reached the database and invoked the registered backfill. The correction does not change migration order, receipts, or SQL.
- Native `upgrade --verbose` on the restored target exited 1. The backfill reached all four workspaces but failed with PostgreSQL `42703` (`column "recordAccessPolicyState" does not exist`). The policy columns and their fast-instance receipts were absent. After the Auto-mode block was lifted, the unforced `run-instance-commands --include-slow` ran on `test` and exited 1 before migration: none of the four workspaces had the required `2.41.0_SeedObjectInitialViewCommand_1789565000000` receipt, although all four had `2.42.0_InstallRecordAccessSyncCommand_1794600000000`. Neither receipts nor safety checks were overridden. The default Apple seed workspace was also absent. A09/R10 did not run and its membership-removal assertions remain unchanged. The restored copy is not evidence for fresh initialization, normal upgrade from an older fixture, or advanced-target resume.
- Keep `test` for native integration and `access01_acceptance_test` exclusively for the PostgreSQL acceptance fixture. Both use the existing PostgreSQL service at `127.0.0.1:5432` with the scoped `access01_phase3_runner` login. Set `PG_DATABASE_URL` to the authenticated `/test` connection for native runs; set `ACCESS01_TEST_DATABASE_URL` to the authenticated `/access01_acceptance_test` connection for the fixture. The credential state is local at `%TEMP%\access01-phase3-closure-local.json`, with access limited to the current account, SYSTEM, and Administrators. Never place it in Git or logs.
- For native runs, set `NODE_ENV=test`, `SERVER_URL=http://localhost:4000`, `REDIS_URL=redis://127.0.0.1:62722`, and `REDIS_QUEUE_URL=redis://127.0.0.1:62722`. Verify cache, queue, and Pub/Sub against `access01-phase3-redis` before executing; do not inherit DEV endpoints. The local launcher is `%TEMP%\access01-phase3-native.cjs`. It applies temporary settings and restores `.env.test` byte-for-byte; the original file is not the isolated configuration. The container stays in place but has no automatic restart policy.
- Retain the verified archive at `twenty-db-1:/tmp/access01-phase3-dump.sgiYqV6q/dev.dump` (mode `0600` in a `0700` directory; SHA-256 `203c8c0fb6aacba981d5cd5a28013b5d7aa75c2a7f7d03b80add37b39d5262c1`). It is outside Git; the container-local archive and OS temp files do not survive container replacement or temp-file cleanup, respectively. Do not remove the test databases, test Redis, or backup as Phase 3 cleanup.
- Status: `ACCESS_01_PHASE_3_PARTIAL_BLOCKED`. No Phase 4 or ACCESS-02 work started.

#### Fresh current-schema test initialization

- Replaced only the backed-up application schemas in `test`, without dropping either test database. Ran the existing TypeORM `migration:run` with the core datasource, then ran `run-instance-commands --include-slow` with no `--force`. Both exited 0. Verified the two record-access fast receipts and the finalizer receipt, all completed and non-initial. Verified JSONB policy storage, the inheritance array, and `recordAccessPolicyState NOT NULL DEFAULT 'never_defined'`. There were no provisioned workspaces during the instance run; this is fresh schema evidence, not a historical data backfill or advanced resume.
- After switching the local test storage path to the ignored `.local-storage/access01-phase3`, `workspace:seed:dev --light` created the ACTIVE Apple workspace, its schema, users, roles, and opportunity metadata. It exited 0 but logged `Resource path must not contain backslashes` in logic-function prefill on Windows, so the full light seed is not verified. A09/R10 was blocked before launch by Auto mode (`Credential Materialization` for the temporary `.env.test` override); no HTTP or membership-removal result is claimed.
- `.env.test` was restored byte-for-byte. Both databases, isolated Redis, local test storage, and the verified backup were retained. The separate PostgreSQL fixture remains 14/14; it was not rerun. Phase 3 remains `ACCESS_01_PHASE_3_PARTIAL_BLOCKED`.

#### Native A09/R10 execution and seed blocker

- When Manual mode allowed the launch, the first native Jest run ran out of heap. With the repository's 6144 MiB heap setting, the existing `record-access-invalidation.integration-spec.ts` harness started on port 4000 and reached HTTP. Jest exited 1 (one suite and one test failed): the first admin `objects` query at line 128 returned `FORBIDDEN` / `FORBIDDEN_EXCEPTION` (`User is not a member of the workspace`). Read-only inspection confirmed zero `workspaceMember` records in the Apple workspace. Subject and control setup, same-bearer revocation, membership removal, and checked teardown were not reached. The independent listener and expiry passes are not HTTP evidence.
- A local candidate normalizes generated logic-function handler keys to POSIX paths without changing storage validation. Retrying `workspace:seed:dev --light` on the partial Apple workspace failed earlier in `TwentyStandardApplicationService.synchronizeTwentyStandardApplicationOrThrow`: `WorkspaceMigrationBuilderException: Multiple validation errors occurred while synchronizing twenty-standard application`. The logged report identifies an update of field `thread` (`48ea202f-ed6d-4ad9-8c9b-71a419b96237`); it does not expand the nested validation error. The command logged the failure despite exiting 0. It did not reach handler prefill, so the path candidate remains unverified and is not part of the acceptance commit.
- The missing prerequisite is a complete native Apple seed with a real admin workspace member. No supported workspace-scoped seed reset command was identified. Recovery that deletes the partial workspace or its schema is a `STOP_FOR_ARCHITECT` boundary. Preserve both databases, instance receipts, the isolated Redis and the verified DEV backup. If workspace-scoped recovery is approved, first take a rollback snapshot of the isolated `test` state; do not drop either database or bypass auth or migration checks. A09/R10 was not rerun after the seed failure.
- `.env.test` was restored after the runs. The separate PostgreSQL fixture remains 14/14 and fresh current-schema initialization remains PASS. Historical native upgrade and advanced resume remain unverified.

#### Approved Apple workspace recovery attempt

- Verified the isolated `test` database and its scoped login on `twenty-db-1`, the single incomplete Apple workspace and schema, zero native members, and the isolated cache, queue and Pub/Sub endpoints. Verified a private rollback archive of `test` at `twenty-db-1:/tmp/access01-apple-rollback.xrXkmiUV/test.dump` (1,103 TOC lines; SHA-256 `b2a932f6e70b9ae2bd3ff04e7a24acd009f8c4afa6ad89ff9a02030e7949e540`). The verified DEV backup was retained unchanged.
- Used `WorkspaceService.deleteWorkspace` for native hard deletion of the partial Apple workspace. Verified the workspace and schema were absent after deletion, and removed only the 1,005 seed-only user tombstones so the seed could reinsert those users. Removed the pending deletion jobs for that workspace from the isolated queue before reusing its fixed ID. Verified all 202 instance receipt rows were unchanged. The initialized core schema and both test databases were preserved.
- `LogicFunctionFromSourceHelperService.buildHandlerPaths` now constructs both resource keys with `path.posix.join`. A source-level check on Windows verified the exact source and built keys and confirmed the unchanged validator rejects traversal, absolute paths and backslashes. Its existing test suite passed 8/8. Direct server typecheck still reported only the unrelated `tmp-check-orm.spec.ts:10` (`TS2578`). Seed did not reach handler prefill.
- Ran `workspace:seed:dev --light` once after deletion. It exited 0 but logged `APPLICATION_NOT_FOUND` (`Could not find workspace custom and standard applications`) in `ApplicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow`. PostgreSQL contained both newly created application rows; the isolated Redis `flatApplicationMaps` entry held two IDs, neither matching the new rows. The recreated Apple workspace remains `PENDING_CREATION`, with no `workspaceMember` table and no opportunity metadata. A complete native seed with a real admin membership is still required. No second seed, cache override, or A09/R10 rerun was attempted, and the HTTP assertions were not changed.
- Both test databases, the isolated Redis and both verified archives were retained. `.env.test` was restored byte-for-byte. DEV was not modified, and previously successful acceptance checks were not repeated. Final status: `ACCESS_01_PHASE_3_PARTIAL_BLOCKED`.

#### Minimal native A09/R10 fixture

- Replaced the Apple seed dependency with `createNativeRecordAccessWorkspace`, a reusable fixture helper that uses native GraphQL signup, workspace creation, token exchange and activation. The test verified an ACTIVE workspace and a real administrator workspace member. The suite used the resulting admin token and invite to provision two ordinary users, assign native roles, query standard opportunity metadata and create the two test records. Native activation retains its built-in provisioning; no dev seed, direct SQL fixture writes, or security mocks were used.
- The existing HTTP integration suite passed: 1 suite, 1 test, exit 0, 6.933 s total. Every original assertion ran: exact subject/control visibility after policy, role and assignment changes, `UNAUTHENTICATED` after native membership removal with the original subject bearer, both records still visible to the control, and checked teardown. This is independent of the prior membership listener and expiry evidence.
- The launcher verified isolated loopback Redis for cache, queue and Pub/Sub and restored `.env.test` byte-for-byte. No Apple reseed or cleanup was needed. Both test databases, isolated Redis and verified backups were retained; DEV was not modified. The scoped SQL fixture remains 14/14 and fresh current-schema initialization remains PASS; neither was repeated. Direct server typecheck reported only the unrelated `tmp-check-orm.spec.ts:10` (`TS2578`).
- Current architect disposition: `ACCESS_01_PHASE_3_ACCEPTED_WITH_DEFERRED_MIGRATION_GATES`. Historical native upgrade and advanced resume remain mandatory in ACCESS-04, not PASS. Current-schema HTTP evidence does not cover them.

### Phase 4 — Metadata drop guards without global state (F09, F11)

- Status: APPROVED_FOR_EXECUTION (P4.01–P4.10; PLAN.md §10 and latest owner direction)
- Completed work: source/design audit only; no Phase 4 implementation claimed.
- Verification result: not run
- Remaining work: execute the binding ten packages, including native-first cache decision gate and protected writer coverage.
- Next action: P4.01; continue independent packages where possible. Stop before Phase 5.

### Phase 5 — Application sync protection (F12)

- Status: TODO
- Completed work: none
- Verification result: not run
- Remaining work: verify existing workspace-owned lifecycle and manifest converter implementation; correct only proven gaps and run targeted sync tests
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

# ACCESS-01 — Acceptance evidence

Suite: `packages/twenty-server/src/engine/twenty-orm/record-access/__tests__/record-access-acceptance.postgres.spec.ts`.

- Runs only when `ACCESS01_TEST_DATABASE_URL` points to the isolated `access01_acceptance_test` database (the name is asserted) on `twenty-db-1`. No business database is read or written.
- Real path: the standard-application metadata creates real workspace tables and enums. The 2-42 instance command `up` adds the new `objectPermission` columns, and policies are stored as JSONB. The role cache is computed with `WorkspaceRolesPermissionsCacheService.computeForCache`. Queries go through `WorkspaceDataSource.getRepository` and `WorkspaceRepository` as a `user` auth context with `unionOf` roles.
- Command: `npx jest <suite> --config=<server jest config>` with `ACCESS01_TEST_DATABASE_URL` set (and `ACCESS01_EVIDENCE_FILE` to dump captured SQL).

## E02 — Acceptance table

| ID | Expected allowed / denied | Actual | Status | Test |
|---|---|---|---|---|
| A01 | Owner or creator sees deals 1, 3, 7, 8; deal 2 is hidden. Under the inherit role, deal 3 (created by Alice, parent person hidden) stays hidden. | as expected | PASS | `A01 personal and creator…` |
| A02 | Same role: Alice sees only the Acme person, Bob only the Globex person | as expected | PASS | `A02 members with the same role…` |
| A03 | Carol, in two groups with two memberships in Acme, sees two people; the count is 2 | as expected | PASS | `A03 multi-group membership…` |
| A04 | company to person to opportunity (two levels): allowed deal 1; denied deal 2 | as expected | PASS | `A04 direct and multi-level…` |
| A05 | Reverse (company via opportunities): Acme and Initech. Junction plus MORPH (note via noteTargets to opportunity/company/person): notes 1 and 3 for Alice, 2 and 4 for Bob. | as expected | PASS | `A05 reverse, junction and morph…` |
| A06 | ALL: deal 1 only. ANY: deals 1, 4, 6, 7. | as expected | PASS | `A06 ANY and ALL…` |
| A07 | Phase 3: an explicit child grant cannot widen the parent's update cap, even on unrestricted `position`; the separate `jobTitle` restriction remains. | Explicit child update was denied; the native control updated `position`; the independent `jobTitle` assertion passed. | PASS | `A07 object permission inheritance…` |
| A08 | An unparseable policy, an unknown field path or an inherit cycle each give `PERMISSION_DENIED`; a valid policy returns 4 rows | as expected | PASS | `A08 broken policy…` |
| A09 / R10 | Native immediate next-request revocation with unchanged credentials and an unaffected control. Membership listener and permission expiry are separate evidence layers. | Every original HTTP assertion and checked teardown passed with the native workspace fixture. After membership removal the same subject bearer received `UNAUTHENTICATED`; the control still saw both expected opportunities. | PASS | `record-access-invalidation.integration-spec.ts` |
| A10 | find (4), findOne allowed/denied (record/null), count (4), full-text search (4), groupBy stage {NEW:2, MEETING:2}, aggregate (4 rows, 3 companies), nested `company.opportunities` (1 vs 3 for the native role) | as expected | PASS | `A10 list, findOne…` |
| A11 | Implicit inheritance: note 1/3/4/5, task, attachment, timelineActivity only for the visible deal. With the parent object unreadable, calendarEventTarget and messageThreadTarget are empty for the restricted role but visible for the native role. | as expected | PASS | `A11 dependent system objects…` |
| A12 | No policy and no Enterprise: all 8 deals and 5 notes are visible, and no record-access SQL is added | as expected | PASS | `A12 without an Enterprise license…` |

Historical results, not final Phase 3 candidate evidence: SQL `12 passed, 12 total`; targeted regression `99 suites, 905 tests passed`; twenty-shared parser `11 passed`.

### Final Phase 3 candidate gates

| Gate | Expected | Actual |
|---|---|---|
| Lifecycle and permission materialization | Missing row keeps native authorization; missing/invalid state on a stored row fails closed. | PASS in focused Jest. |
| Upgrade sequence | Registered finalizer follows the fast column command and precedes workspace commands. | PASS via native registry and sequence reader; not a database upgrade run. |
| Runtime MORPH regression | Valid MORPH branches and direct/reverse native relations resolve; one unmapped MORPH branch rejects the entire runtime step. | PASS, all three focused cases on architect correction `426a99ae8e0e14f445d21f328e4c7ddbf3f53c76`. |
| Production TypeScript | No production source diagnostic. | PASS for production source. The server typecheck exited 2 solely for the unrelated untracked `tmp-check-orm.spec.ts:10` (`TS2578`). |
| PostgreSQL authentication | Scoped non-superuser authenticates to both disposable databases. | PASS. Verified both over TCP on the existing PostgreSQL service. |
| Migration fixture / R12 | Preserve decided state and JSONB, reject ambiguous legacy rows, enforce default and NOT NULL, retain retired EPI compatibility, and verify rerun and rollback/reapply. | PASS in the PostgreSQL fixture. Direct inspection confirmed `NOT NULL` and `DEFAULT 'never_defined'`. |
| Fresh current-schema initialization | Apply the native fast and slow instance commands on an empty application schema without a version bypass. | PASS. After the existing TypeORM migrations, unforced `run-instance-commands --include-slow` exited 0 on `test` with no provisioned workspaces. Verified both record-access fast receipts, the finalizer receipt, and `recordAccessPolicyState NOT NULL DEFAULT 'never_defined'`. This does not exercise the finalizer data hook on legacy rows. |
| Historical native upgrade | Run against an eligible legacy workspace state without a forced version bypass. | BLOCKED on the restored snapshot in `test`: `upgrade --verbose` exited 1 when the workspace backfill reached a missing record-access column (`42703`). Unforced `run-instance-commands --include-slow` also exited 1 because the 2.41.0 `SeedObjectInitialViewCommand` receipt was absent. |
| Historical advanced resume | Resume native upgrade from a documented, eligible advanced state without a forced version bypass. | UNVERIFIED. No eligible advanced legacy state was available. Current-schema initialization and the separate PostgreSQL fixture do not prove native resume. |
| A07 / R06 / R08 and SQL regressions | Explicit parent cap denies independent of field restriction; live direct and multi-step membership determines access; damaged state gives `PERMISSION_DENIED` while native read is granted. | PASS. All 14 cases passed in the existing PostgreSQL suite. |
| A09 / R10 native HTTP | Same subject credentials see immediate next-request restrictions after policy, role, assignment and membership changes; control still sees the expected records. | PASS. The focused native Jest run exited 0 (1 suite, 1 test, 6.933 s) on `test` with isolated Redis. Native GraphQL signup and activation provisioned a new workspace with a real administrator, independent of the Apple seed. The test used native opportunity metadata, two ordinary users, native roles and two owned opportunities. All original assertions and checked teardown passed. |
| F14 membership event and expiry | Existing listener invalidates the warm member map; expired memo/cache values reflect revoked permissions. | PASS in two focused tests, independently of native HTTP. |

## E03 — Real parameterized SQL (captured from `pg` during the suite)

The schema `workspace_1wgvd1mlzan93ry3bxi9nvgg1` is shortened to `ws`. `$1` and `$2` are Alice's workspace member id `…0001-…000000000001`.

Personal (role `personal`: `any[member owner, creator]`). Allowed: deals 1, 3, 7, 8. Excluded: 2, 4, 5, 6.

```sql
SELECT "opportunity"."id" AS "opportunity_id" FROM "ws"."opportunity" AS "opportunity"
WHERE (((("opportunity"."ownerId" = $1) OR ("opportunity"."createdByWorkspaceMemberId" = $2))))
  AND "opportunity"."deletedAt" IS NULL
```

Group (role `group`: person to company to opportunities to owner). Allowed: Acme person. Excluded: Globex person.

```sql
SELECT "person"."id" AS "person_id" FROM "ws"."person" AS "person"
WHERE (((EXISTS (SELECT 1 FROM "ws"."company" AS "ra_9e641246"
  WHERE ("ra_9e641246"."id" = "person"."companyId")
    AND (("ra_9e641246"."deletedAt" IS NULL OR ("person"."deletedAt" IS NOT NULL AND "ra_9e641246"."deletedAt" >= "person"."deletedAt")))
    AND (EXISTS (SELECT 1 FROM "ws"."opportunity" AS "ra_3a375433"
      WHERE ("ra_3a375433"."companyId" = "ra_9e641246"."id")
        AND (("ra_3a375433"."deletedAt" IS NULL OR ("ra_9e641246"."deletedAt" IS NOT NULL AND "ra_3a375433"."deletedAt" >= "ra_9e641246"."deletedAt")))
        AND ("ra_3a375433"."ownerId" = $1)))))))
  AND "person"."deletedAt" IS NULL
```

Inherited (role `inherit`: opportunity to pointOfContact to company to accountOwner, or creator with no parent). Allowed: deals 1 and 8. Excluded: deal 3 (creator, but its parent is hidden) and deals 2, 4, 5, 6, 7.

```sql
SELECT "opportunity"."id" AS "opportunity_id" FROM "ws"."opportunity" AS "opportunity"
WHERE ((((EXISTS (SELECT 1 FROM "ws"."person" AS "ra_39624089"
  WHERE ("ra_39624089"."id" = "opportunity"."pointOfContactId")
    AND (("ra_39624089"."deletedAt" IS NULL OR ("opportunity"."deletedAt" IS NOT NULL AND "ra_39624089"."deletedAt" >= "opportunity"."deletedAt")))
    AND ((EXISTS (SELECT 1 FROM "ws"."company" AS "ra_ae0948dc"
      WHERE ("ra_ae0948dc"."id" = "ra_39624089"."companyId")
        AND (("ra_ae0948dc"."deletedAt" IS NULL OR ("ra_39624089"."deletedAt" IS NOT NULL AND "ra_ae0948dc"."deletedAt" >= "ra_39624089"."deletedAt")))
        AND (("ra_ae0948dc"."accountOwnerId" = $1)))))))
  OR (("opportunity"."createdByWorkspaceMemberId" = $2) AND ("opportunity"."pointOfContactId" IS NULL)))))
  AND "opportunity"."deletedAt" IS NULL
```

## Open points for architect review

- Write after-state admission (`assertWrittenRecordsAdmitted`) is a contract stub; create/update-after enforcement is ACCESS-02 scope. Update/delete/restore already filter on the before-scope.
- Deleting a field or object referenced by an active policy is not rejected by the validator yet; the policy then compiles to FALSE (denied), never open.
- A11 took about 1.5 s on the first implicit-inheritance query (morph fan-out across every target object); memoization and performance are ACCESS-05 scope.

## Current architect disposition and Phase 4 gates (planned, not executed)

Phase 3: ACCESS_01_PHASE_3_ACCEPTED_WITH_DEFERRED_MIGRATION_GATES. Historical native upgrade and advanced resume are mandatory ACCESS-04 gates; their BLOCKED/UNVERIFIED results above are unchanged. Existing A09/R10 PASS is limited to the executed native fixture, not multi-process concurrency or publication failure.

| Phase 4 gate | Required result | Actual |
|---|---|---|
| F09/F11 authoritative guard | No global state; committed dependency and cascade checks before handlers; stale/no-op refusal; unrelated native edits allowed | NOT RUN |
| Protected writer coverage | Shared transaction boundary or proven safe exclusion; atomic rebind; direct writers and terminal teardown classified | NOT RUN |
| Concurrency | Same-workspace serialization or bounded conflict; cross-workspace independence; rollback and release; damaged state denied | NOT RUN |
| Native cache security | New admissions after restrictive commit cannot use stale permissions or bindings; deterministic cross-process, rejected publication, publication failure, rollback and mixed-generation checks | NOT RUN |
| Native-first scope | Smallest compatible existing/upstream correction; no unauthorized schema or framework; concrete blocker if insufficient | NOT RUN |
| Delivery | Focused affected verification and actual candidate SHA; no Phase 5 execution | NOT RUN |

PLAN.md §10 and its latest binding owner direction govern implementation. Historical §9 acceptance matrix remains applicable where not superseded. No Phase 4 acceptance is claimed by this documentation update.

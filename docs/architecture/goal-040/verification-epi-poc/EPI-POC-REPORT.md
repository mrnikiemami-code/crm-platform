# Entity permission inheritance POC: READY_FOR_ARCHITECT_EPI_POC_REVIEW

Handoff: `docs/architecture/CRM-ENTITY-PERMISSION-INHERITANCE-POC-HANDOFF.md` at `d8a59b19ca5`. Same branch (`feat/crm129-g040-fast-dev`), Dev :3001 with the server on :3002, one Fast Build of the server `dist` into the existing server and worker containers. No image rebuild, no new port, branch or database, and no existing role edited. Quotation stays at 0.1.141, T19 preflight `PREFLIGHT_OFF`, zero Asan requests.

All eight gates pass on the final run: **69/69 API/SQL checks, 4/4 browser checks, 16/16 regressions, 42 focused unit tests**. Every surface is either proven scoped or refused explicitly through its standard route. All fixtures were removed by exact ledger id; residuals are listed below.

## How it works (native infrastructure only)

No role table, ACL table or second evaluator was added. The proof combines three native pieces.

- **Anchor object**: an ordinary custom object (for example `epiSalesTehran`) that stands for one permission scope. A role "has" the scope when it holds an **explicit native object override** granting read (and update for writes) on that anchor. Overrides are edited with the native `upsertObjectPermissions` route; the permission cache now keeps whether the grant came from the role's own override (`explicitObjectRecordsGrants`), so read-all roles and admins do **not** inherit scopes.
- **Registry object** (`epiAccessScope`): one row per scope with a label and a TEXT field holding the anchor object's universal identifier. It stores no users, roles or grants.
- **Binding**: the business object's MANY_TO_ONE relation to the registry carries a settings marker (`entityPermissionScope`) with universal identifiers only. Registering a second entity is a metadata update; unregistering removes the marker.

The gate runs inside the existing row-access policy (`build-row-access-policy.util.ts`), so every native read path receives it: a correlated `EXISTS` against the registry, placed in the `WHERE` before count, group-by and `LIMIT`. Writes go through the existing repository paths (`runInsert`, `runBatchUpdate`, `runMutation`) with explicit refusals. Invalid or ambiguous bindings fail closed.

| Changed source | Role |
|---|---|
| `twenty-orm/entity-permission-scope/**` (new) | Index of bindings, gate builder, anchor admission, write refusals, types |
| `twenty-orm/utils/build-row-access-policy.util.ts` | Adds the gate as the first condition |
| `twenty-orm/repository/workspace-repository.ts` | Write refusals, insert scope check (`FOR SHARE`), no partial bulk update, event suppression for scoped objects |
| `role/services/workspace-roles-permissions-cache.service.ts`, `compute-permission-intersection.util.ts` | Track explicit grants and intersect them for app/API-key actors |
| `record-crud/services/common-api-context-builder.service.ts` | Refuses role-less (system bypass) automation access to scoped objects |

## Gates

| Gate | Result | What was proven (fixture users only) |
|---|---|---|
| POC-01 native metadata | 6/6 | Five custom non-system objects; binding by universal identifiers; fixture roles default-deny with native overrides; registry has label + anchor only; scope FK indexed |
| POC-02 team | 8/8 | Tehran 1,304 / Esfahan 1,250 / Supervisor and Operator both; read-all role and workspace admin see 0 (fail closed); anchor without base permission is denied; registry rows scoped the same way |
| POC-03 read | 19/19 | Table pagination (22 pages, exact ids), form by id → not found, picker filter, search (object path and multi-object path), join registry → records, nested reverse and many-to-one relations, group-by and count, REST list/one/group-by, duplicates, MCP through the API key (catalog, find-many, filter, find-one), export path |
| POC-04 write | 20/20 | Create own/other/no scope/unknown scope; mixed bulk create all-or-nothing; read-only role cannot create; update other scope both directions → not found; bulk update across scopes refused with no partial write; scope reassignment refused even for Operator; assignee independent; soft-delete, destroy, restore, upsert/import, merge refused; REST create/patch refused; registry writable only by Operator with a valid custom anchor, anchor cannot be repointed |
| POC-05 revoke | 4/4 | Anchor override removed → 0 rows and create refused in the same session, re-grant restores; registry row soft-deleted → fails closed and restore returns; role switched to read-all → 0; one anchor removed from a two-anchor role leaves only the other |
| POC-06 secondary | 5/5 | API-key actor scoped over GraphQL and REST; restricted field rule preserved; attachment and note links to scoped records refused; scoped events suppressed (0 timeline rows); file attachment on the registry refused |
| POC-07 second entity | 3/3 | `epiFollowUp` scoped with no code change (60/60/120/0, cross-scope create refused, search empty); unregister → links refused, re-register → own-scope create works; a binding on the wrong relation (assignee → workspaceMember) fails closed and recovers when removed |
| POC-08 scale | 4/4 | 2,554 mixed records; page p50 6 ms / p95 9 ms (66 pages), count p95 5 ms; identical table scans for first:10 and first:60 (no N+1); plan shows the hash join before `LIMIT` and `COUNT` (`query-plans-*.txt`) |

Browser on :3001 (`ui-evidence.json`, screenshots): Tehran and Esfahan tables show only their own rows, the other scope's anchor is absent from navigation, and opening the other scope's record URL renders an empty shell with no data.

![Tehran table](ui-tehran-table.png)

## Explicit refusals and limits

- **Global search without an object list** is refused for any restricted role. This is existing Twenty behaviour (the read-all fixture role is refused because of `workflow`). Multi-object search over the objects the role can read is scoped and proven; the admin sees no EPI rows.
- **Delete, restore, upsert/import, merge, bulk update across scopes, links from attachments/notes/timeline** are refused for scoped records in this POC rather than half-supported.
- **Async CSV export** flag is absent in this workspace; export uses the same scoped find path proven above. **Automations without a role** are refused at the record-crud entry (unit-tested); app intersection is unit-tested and proven at runtime through the API-key actor.
- The scope marker can be edited by users holding the native data-model permission; unregistering is therefore an operator action and should be audited if this moves beyond the POC.
- The bulk-update refusal message reveals only that some targeted ids are not writable.

## Fixture lifecycle and safety

- Created through native routes only: objects/fields (`createOneObject`, `createOneField`, `updateOneField`), roles (`createOneRole`, `upsertObjectPermissions`, `upsertFieldPermissions`), users (`signUpInWorkspace` + `updateWorkspaceMemberRole`), one API key. Passwords and tokens lived only in `%TEMP%` and were deleted; the evidence scan for tokens and passwords is empty.
- Every id is recorded in `fixture-ledger.json`. `epi-poc-cleanup.cjs` unregisters the bindings, revokes the API key, deactivates and deletes the five objects, removes the six members, then deletes the six roles, each after checking the label, email or name prefix and the recorded id. Nothing is deleted by time or by pattern alone.
- Cleanup needed three runs (`cleanup-evidence.json`). After native member removal the cached user-workspace role map still listed the removed members, so `deleteOneRole` failed; a description update on the fixture role (a native role migration) invalidates that cache and the delete then succeeds.
- During the first verify run the revoke step sent a single-object list to `upsertObjectPermissions`, which replaces the whole override set, and wiped the Tehran and Supervisor fixture overrides. Only fixture roles were affected; they were restored and the harness now always sends the full list.

**Inventory** (`inventory-before.json`, `inventory-after.json`, `inventory-comparison.json`): 63 digests identical, including roles, role targets, object/field permissions, predicates, object and field metadata, views, application variables, applications and feature flags. 15 differences, all attributed:

- 13 data tables: same rows; the before digest used an unordered column list. Recomputed with the original order they match exactly. The script now orders columns.
- `keyValuePair` +10: native onboarding flags of the six soft-deleted fixture users (exact user ids).
- `apiKey` +1: the fixture key "EPI-POC Tehran key", revoked; native revoke keeps the row.
- The six fixture users are soft-deleted by the native route. No existing session was revoked.

## Regressions and gates

- Existing assignee rules of the restricted role match SQL exactly on person, eventLead, eventRegistration, registrationPayment and salesInteraction; admin counts on eight unregistered objects match SQL; an unrelated role cannot reach EPI objects (`regression-evidence.json`).
- Unit: 139 suites / 1,291 tests across twenty-orm, subscriptions, workflow trigger, common API, record share/export, roles, permissions and search, plus the new record-crud suite (42 focused). `tsgo` clean, oxlint/oxfmt clean.

## Installed artifact

Server and worker containers serve the built `dist` byte-for-byte (`deploy-hash-parity.txt`, rechecked after cleanup): `workspace-repository.js` `b838444f`, `build-row-access-policy.util.js` `324dc330`, `build-entity-permission-scope-gate.util.js` `52d5423d`, `workspace-roles-permissions-cache.service.js` `77c98f14`, `common-api-context-builder.service.js` `d1e672a1`, `main.js` `0f39976d`. Health 200 on :3002, front 200 on :3001.

## Reproduce

From `packages/twenty-apps/internal/quotation` with `CRM129_PILOT_A_PASSWORD` and `CRM129_PILOT_B_PASSWORD` set: `epi-inventory.cjs <out>` → `epi-poc-setup.cjs` → `epi-poc-verify.cjs` → `epi-poc-ui.cjs` → `epi-poc-regression.cjs` → `epi-poc-cleanup.cjs` → `epi-inventory.cjs <out>` → `epi-inventory-compare.cjs` (all under `scripts/epi-poc/`).

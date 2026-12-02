# CRM — Department Tasks, native metadata first

**Decision date:** 2026-12-02  
**Delivery task:** CRM-DEPARTMENT-TASKS-NATIVE-METADATA  
**Status:** OWNER_DIRECTION_RECORDED / IMPLEMENTATION_NOT_STARTED / INTRANET_RELEASE_GATE_OPEN  
**Audited source:** `feat/crm129-g040-fast-dev` @ `f6aec5cd85f83c33b918292e063ffd1e62aa1860`  
**Owner objective:** four isolated operational task areas ready for the next CRM intranet installation; deliver the useful interim capability in one bounded end-to-end task before undertaking a proper general organizational hierarchy.

## 1. Binding product decision

Use four separate custom entities, with the same essential task experience and one shared metadata definition pattern. Do not build a new task engine or a general Department/DepartmentMembership hierarchy in this slice. Use the existing Twenty object-level permissions, native table, record form, member selector, status/board, filters and existing Record Access/assignee mechanisms. Preserve the standard Task object and all existing records, roles and features. Four physical object definitions do NOT imply four copies of application logic.

| Stable proposed singular name | Persian plural label | English label |
| --- | --- | --- |
| salesTask | وظایف فروش | Sales tasks |
| financeTask | وظایف مالی | Finance tasks |
| commercialTask | وظایف بازرگانی | Commercial tasks |
| contentTask | وظایف تولید محتوا | Content tasks |

Names above are architecture defaults; check conflicts against real metadata and do not overwrite pre-existing objects. Use stable universal identifiers, canonical icons and deterministic definitions; no per-install random identity. All four sections operate in the same workspace, not four workspaces/databases. The general manager can see every section, each department manager only their own, and each ordinary member only tasks assigned to them in their own section.

## 2. Source evidence and limits

- [TaskWorkspaceEntity](../../packages/twenty-server/src/modules/task/standard-objects/task.workspace-entity.ts): title, bodyV2, dueAt, status, actor metadata, assignee/assigneeId and position already exist; task-specific target, attachment and timeline relations are not automatically inherited by custom entities.
- [WorkspaceMemberWorkspaceEntity](../../packages/twenty-server/src/modules/workspace-member/standard-objects/workspace-member.workspace-entity.ts): existing member identities and assignedTasks; no department field in this standard entity.
- [Record Access app](../../packages/twenty-apps/internal/record-access): existing [assignee field shape](../../packages/twenty-apps/internal/record-access/src/domain/assignee-field.ts) and [idempotent metadata script](../../packages/twenty-apps/internal/record-access/scripts/create-assignee-fields.ts) establish nullable MANY_TO_ONE relation to workspaceMember, assigneeId join column, existing users only. Reuse these semantics, helpers and verification; do not create a parallel user table.
- [Assigned-records role](../../packages/twenty-apps/internal/record-access/src/roles/assigned-records.role.ts): dynamic RLS predicate comparing assignee to acting WorkspaceMember id, deny-by-default and explicit denial of sensitive system objects. It currently covers customer/funnel objects, not the proposed task entities; its current grants must not be replaced or widened.
- [CustomerOwnershipService](../../packages/twenty-server/src/modules/record-access/services/customer-ownership.service.ts): server-side owner stamping for Person and listed dependent records. This is customer-specific; do not attach tasks to customer ownership triggers or assume it protects these new objects.
- [RoleEntity](../../packages/twenty-server/src/engine/metadata-modules/role/role.entity.ts) supports object/field/row permissions. [RLS service](../../packages/twenty-server/src/engine/metadata-modules/row-level-permission-predicate/services/row-level-permission-predicate.service.ts) gates its management API on valid Enterprise plan and RLS entitlement; the actual deployed entitlement and supported existing manifest path must be confirmed in Dev. Do not bypass license, entitlement, or access controls. If the supported current mechanism cannot enforce personal visibility, fail the acceptance gate; do not silently ship department-wide member access.
- Native [record-table](../../packages/twenty-front/src/modules/object-record/record-table) and [record-board](../../packages/twenty-front/src/modules/object-record/record-board) exist. Their actual custom-object board and member selector behavior must be proven, not merely inferred.
- This audit is source-only. No live workspace metadata, roles, database, license state, deployment or user-session isolation was verified by the architect.

## 3. Minimal common task contract

Reuse native field types, form/layout, table and board. No custom React table or Kanban. Stagewise is not needed for native metadata-only UI. Use the standard Task naming/behavior where supported:

| Field | Meaning |
| --- | --- |
| title (or native primary label equivalent) | Required task title |
| bodyV2 (or equivalent native rich text) | Task description and result notes |
| assignee / assigneeId | Nullable relation to existing WorkspaceMember; one responsible person |
| status | Native SELECT; exactly three stable options initially |
| dueAt | Due date/time, native date handling |
| priority | Optional native SELECT: low/normal/high (default normal; no complex escalation) |
| createdBy, updatedBy, createdAt, updatedAt | Platform-owned audit/actor metadata; reuse native fields, never trust client actor values |
| position | Native board ordering, if supported/required |

Status values and labels: TODO = انجام نشده / To do (default); IN_PROGRESS = در حال انجام / In progress; DONE = انجام شده / Done. Confirm supported board grouping and persistence. Status can be changed via native form/table/board according to permissions. No invented approval status, subtasks, mandatory workflow engine, time tracking or custom notification system in this initial slice. Existing native activity/attachment/notification capabilities can be used only if they are supported and correctly scoped; do not claim full parity with standard Task. If not available, record explicit non-scope; no unsafe links to shared activities.

Each department gets native table and board views, Persian/English labels and standard navigation, filtering (including status, assignee and due date), sorting, pagination and search. No bulk client-side retrieval of every task. Members and managers use current CRM accounts; do not create a parallel login, user directory or manual duplicate users.

## 4. Authority and workflow (mandatory)

General manager is a business role, not automatically a system/security administrator. They can create, read, assign and track tasks in all four objects. A department manager can create, read, assign/reassign and track all tasks in their own object only. An ordinary member can read/update only their assigned tasks in their own object, including status/result; cannot reassign ownership, change role or grant access. Managers may create an unassigned task in their own queue (invisible to ordinary members until assigned). A manager assigns to a member of their own department; general manager assigns to a member of the task's target department. Only authorized managers may assign/reassign; enforce both source task access and eligible target member server-side, not merely a filtered picker. If no eligible member, leave unassigned with a clear validation/error.

Use object-level grants as the first department boundary; use the current supported dynamic assignee predicate for members within that boundary. Department manager role has no assignee row predicate for its department; member role does. Other department objects must be explicitly denied (including read/update/delete and applicable create paths). Department roles must not gain rights to unrelated business records/settings, and existing permissions for sales/customer/other functions must be preserved. Inspect actual role cardinality and effective permissions before combining grants; do not assume role stacking or that an added role can only narrow rights. Use a single reusable policy/role-template definition; no per-user roles. Inactive/unassigned/unmapped users must not get access by default. Membership can initially be derived from authorized existing role assignment; no full org hierarchy or Department table in this slice. If current membership cannot be represented safely, report the precise blocker rather than invent a second authorization system.

| Actor | Own department | Other departments | Assignee changes |
| --- | --- | --- | --- |
| General manager | All records | All records | Eligible members in target department |
| Department manager (4 types) | All records | Denied | Own eligible department members |
| Department member (4 types) | Assigned-to-self only | Denied | Denied |
| Unmapped/no permission | Denied | Denied | Denied |

Example: general manager creates a Finance task to review receivables; finance manager assigns a finance member; member sets In progress then Done and records result; finance manager and general manager see progress/result; commerce manager and members cannot know it exists through task views, URLs, search, counts, API, files, notifications or events. Reassignment removes old assignee access and grants new assignee access; the task remains in Finance. Do not implement cross-department task transfer now. Default deny for destructive operations unless explicitly authorized by existing policy; no automatic deletion.

## 5. One bounded delivery task

Follow [CRM feature delivery protocol](../CRM_FEATURE_DELIVERY_PROTOCOL.md) and CLAUDE.md. Cursor implements one end-to-end task, not separate audit/setup/build/design tickets. Before any schema/security write inspect real Dev metadata, role assignments and entitlement; capture non-secret before-state and a safe rollback. Respect the protocol's mandatory STOP_FOR_ARCHITECT before any unapproved shared security/schema change; the scope here approves the interim design decision only, not broad permission changes, destructive operations, production or intranet deployment.

1. Confirm active branch, current checkout and existing uncommitted work; use current approved Dev :3002, existing HMR/host/database/ports, no new branch/worktree unless owner approves. Avoid colliding with quotation/Stagewise changes. Resolve metadata conflicts and determine supported role/assignee mechanism using current installation.
2. Define all four objects/fields/views/navigation through one deterministic metadata template and supported SDK/metadata path, with stable IDs. Prefer an installable/versioned app or repository-native repeatable metadata provisioning according to existing architecture; record exact commands and artifact. No manual-only configuration in Dev. No raw SQL bypass or four duplicated forms/services. Use existing member picker; only a narrowly scoped shared server validation hook is allowed if the native permission path cannot validate manager reassignment within department and the architect approves its boundary.
3. Define/reconcile roles and predicates with least privilege; preserve existing users' unrelated grants and do not modify production roles. Use temporary non-admin test actors in Dev. Validate eligible assignee at server boundary for create/update/bulk/import/workflow paths that exist, or deny unsupported paths. Do not add customer-specific triggers to task objects.
4. Verify actual user journeys plus adversarial negative access in one focused runtime cycle. Confirm no regression in standard Task, Person/Company, existing Record Access role and relevant CRM functions. No fake PASS; keep user out of routine environment troubleshooting.
5. Commit/push definitions, provisioning/rollback, acceptance evidence and update canonical recovery. Report task ID, status, SHA, installation instructions, evidence IDs, remaining blockers. Stop for architect/user acceptance. No deployment to intranet in this task.

## 6. Acceptance gates (all mandatory unless explicitly noted as future)

| ID | Expected verified result |
| --- | --- |
| DT01 | Four independently permissioned objects, stable metadata IDs, no duplicate objects/fields on repeat install; old Task preserved. |
| DT02 | Native Persian/English table/board/form, three exact statuses, persisted TODO → IN_PROGRESS → DONE, filter/sort/page/search, no new UI engine. |
| DT03 | General manager with non-technical role creates/reads/tracks each department; no settings-admin privilege required. |
| DT04 | Each of four managers can create/read/assign/reassign tasks only in own department; cross-department read/create/update/delete denied, including direct ID/API. |
| DT05 | Two members in same department: only assigned records visible, including no unassigned/peer task; member can edit permitted task content/status, cannot reassign/self-authorize or alter protected fields. Repeat across all four departments. |
| DT06 | Valid assignment and reassignment to eligible same-department member works; wrong-department or inactive user rejected server-side; old assignee loses access, new one gains access after refresh and in live events where applicable. |
| DT07 | Unauthorized visibility absent in navigation/table/board, direct URLs, GraphQL/REST, global search, related lookups, counts/aggregates, export, bulk and supported workflow/automation/app delegation paths. Deny unsupported paths explicitly. No cross-department notification, file, timeline or event leak where these surfaces exist; unsupported optional features documented, not falsely advertised. |
| DT08 | Missing role, missing/invalid membership, no assignment or changed role fail closed; permission cache invalidation/refresh and restart tested. No widening of legacy role/customer visibility; no credential leakage. |
| DT09 | Real Dev UI with separate authenticated non-admin actors + server/database evidence; existing Task, customer owner rule, standard member picker, financial and other unrelated roles preserved. No destructive reset. |
| DT10 | Versioned installation on a disposable clean Dev workspace or equivalent authorized isolated install rehearsal; repeat install/update, data preserved, rollback safe; exact package/manifest/commands and role mapping documented, no manual hidden step. |

Report PASS/PARTIAL/FAIL/NOT_RUN per ID; only all mandatory checks passing permits READY_FOR_ARCHITECT_REVIEW. Source-only, build-only, metadata-only, administrator-only or screenshots-only evidence is not acceptance. If RLS or safe assignment is unavailable, report BLOCKED with measured cause; do not substitute UI filters or four unrestricted member views. Do not purchase a license or change security policy without owner approval.

## 7. Intranet release gate (owner priority)

The four-department capability is a required precondition for the next CRM intranet installation/reinstallation. Track it explicitly as NOT READY until DT01–DT10 pass, the owner accepts the real workflow and the release artifact plus migration/metadata provisioning and role mapping are verified. Do not deploy/restart/migrate intranet :6080, touch live DB or transfer Dev fixture data without a separate explicit owner authorization. Prepare a reproducible installation bundle and instructions, including existing accounts-to-role mapping, non-destructive upgrade/backup and rollback. Test against the intended release candidate, not a different Dev build. A hand-configured Dev demo does not meet this requirement.

## 8. Future principled architecture (deferred, not abandoned)

After the interim release, revisit a general organization/department/membership model, manager hierarchy, cross-department transfer, group queues, assignment history, granular collaboration and unified task entity/policy. Keep the four interim entities semantically aligned, with stable ids and documented field/role mappings, so later migration can preserve records, assignees, statuses, dates and audit history. No fifth task table or automatic destructive consolidation now. Do not advertise the interim as a general organizational hierarchy. Advanced notifications/approval and full native Task activity parity are future decisions unless already supported securely.

## Recovery

Canonical architect recovery: [CRM-ARCHITECT-RECOVERY.md](CRM-ARCHITECT-RECOVERY.md). Platform recovery: [CRM-PLATFORM-RECOVERY.md](../../CRM-PLATFORM-RECOVERY.md). The quotation Accounting Documents task and other active streams are separate and remain unchanged. This document is the durable owner decision and acceptance contract, not proof of implementation or deployment.

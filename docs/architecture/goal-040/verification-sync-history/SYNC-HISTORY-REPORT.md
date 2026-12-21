# ACCOUNTING-SYNC-UX-REPAIR — «سوابق تبادل اطلاعات حسابداری»

Status: deployed on Dev (:3001). **STOP_FOR_OWNER_SYNC_HISTORY_UAT.** This repair does not close T18 or approve R07 and changes no other phase state.

## Audit result

- Ledger: `accountingSyncOperation`. Fields are `name`, `kind`, `state`, `attempts`, `internalEntityId`, `internalRevision`, `externalDocumentId`, `errorCode`, `correlationId`, `payloadFingerprint`, `payloadSnapshot` and the `connection` relation. The object is not UI-creatable or UI-editable. Server hooks refuse every generic write (`ACCOUNTING_SYNC_OPERATION_WRITE_FORBIDDEN` / `…_REMOVAL_FORBIDDEN`).
- Real kinds: `CATALOG_ITEM_CREATE/UPDATE/DEACTIVATE`, `QUOTATION_REVISION_PUSH`, `PARTY_CREATE/UPDATE`. All are outbound (CRM → accounting).
- Real states: `PENDING`, `IN_FLIGHT`, `SUCCEEDED`, `FAILED_RETRYABLE`, `FAILED_FINAL`, `MANUAL_EXPORT_REQUIRED`, `CANCELLED`.
- `internalEntityId` is untyped text, not a relation:
  - item operations hold the catalog item id;
  - customer operations hold the person or company id;
  - document pushes hold the quotation id.
- `name` is written by the send paths as a technical title (`KIND <uuid> rev N`).
- Owner data has 64 rows, all item operations: 62 succeeded, 1 `FAILED_FINAL` (`MONEY_UNIT_UNCONFIRMED`) and 1 `FAILED_RETRYABLE` (`TARGET_NOT_LINKED`).
  - Only 3 rows point to an item that still exists; the other 61 items no longer exist, not even soft-deleted.
  - `payloadSnapshot` is empty on every row.
- The native object table already searches, filters, sorts and pages. It cannot show a readable name without a schema change (a relation) or rewriting historical rows, and both are forbidden. The owner therefore approved a read-only report page.

## Architecture decisions

- **No schema change and no data rewrite.** The ledger object, fields, records, guards and send paths are unchanged. The object and view display labels were renamed to «سابقه / سوابق تبادل اطلاعات حسابداری» (labels only; names and ids unchanged).
- **One read-only server action, `accounting-sync-history-page`** (`AccountingSyncHistoryService`), behind the existing `/rest/quotation/actions` boundary:
  - **Filtering and paging:** search, kind, state, connection and date range are applied in SQL to the whole ledger. Results are ordered `createdAt DESC, id DESC`, with offset paging (25/50/100) and an exact total.
  - **Search** covers the reference code, the ledger title, and the names of items, customers and quotations: matching ids are found first (at most 200 per object type), then joined back with `IN`.
  - **Name resolution** uses one batched query per object type (item, person, company, quotation) for the rows on the page, so there are no per-row requests. Soft-deleted records keep their real name with «(حذف‌شده)». Records that no longer exist get the approved fallback «کالای / مشتری / سند حذف‌شده» plus the reference code when present.
  - **Permissions:** every read runs under the caller's own role, with no bypass. A role that cannot read the ledger gets `PERMISSION_DENIED`; a name the role cannot read is reported as unavailable instead of being borrowed.
  - **Read-only:** the action is SELECT-only. Write-shaped input is ignored. `payloadSnapshot` is never read; only its fingerprint is shown.
- **Report page:** `STANDALONE_PAGE` layout with one front component, `AccountingSyncHistoryPanel`. It reuses the shared settings table, `Badge`, `SearchField`, `Pager`, `SettingsDialog` and the native `<details>` component (`Details`).
  - Columns (right to left): نام، نوع عملیات، اتصال حسابداری، نتیجه، زمان عملیات (Jalali, Persian digits)، تعداد تلاش، کد مرجع حسابداری، عملیات.
  - The details dialog has a readable section with a Persian error explanation from the existing message catalog. If the catalog has no explanation for a code, it says so honestly instead of inventing one. A folded «اطلاعات فنی» section shows the operation id, entity id, revision, correlation id, technical error code, fingerprint and raw kind/state.
  - There are no create, edit, delete, retry or state controls. Server guards are the real protection; the missing buttons are not treated as security.
- **Navigation:** the OBJECT entry `9cd36a5e…` was replaced by the PAGE_LAYOUT entry «سوابق تبادل اطلاعات حسابداری» (`cc1792a8…`, same folder, position 5). The old row was removed only with the targeted `deleteManyNavigationMenuItems` mutation.

## Delivery

| Step | Result |
|---|---|
| Ancestor `7660ddba670` | present; no new remote commits, so nothing conflicts with T18 work |
| Plan `--no-delete` | 5 add (front component, page layout, tab, widget, nav item), 12 change (object/view labels, front-component checksums), 0 destroy |
| Plan with deletion inference | the only destroy is the old OBJECT nav item `9cd36a5e…` |
| Server Fast Build | `nx build twenty-server`; `dist` copied into `twenty-server-1` and `twenty-worker-1`; health 200; service hash `488cc993…` identical in the build output and both containers |
| App install | Quotation **0.1.138** via `apply --no-delete` (re-applied once after a column-width fix; same version) |
| Targeted removal | 1 row, `3bac1680-7dec-4a4f-8713-1bf69db100c9` (OBJECT) |
| Plan after | "No changes" |

No branch, worktree, port change, DB reset, Docker image rebuild or Asan request.

## Preservation (`snapshot-before.json` → `snapshot-after-acceptance.json`)

These are unchanged: objects, fields, viewFields, connections, **syncOperations `64:da667470…`**, item links, party links, quotations, sequence `QUOTATION:1405:85` and app variables.

Intended changes:
- views digest (one view renamed);
- page layouts 118 → 119;
- navigation 30 → 30 (one row swapped);
- installed version 0.1.137 → 0.1.138.

## Focused acceptance (`scripts/verify-sync-history-acceptance.cjs`, `acceptance-latest.json`) — 10/10 PASS

The fixture is one Mock connection with 32 fixture ledger rows: one success on an existing item, one `FAILED_FINAL` on a record that no longer exists, and 30 filler rows. Everything is removed afterwards (0 rows left), and the ledger digest is equal before and after.

1. The menu and page are named «سوابق تبادل اطلاعات حسابداری»; the old label is absent.
2. Rows show the resolved item name or the honest fallback, with Persian kind labels.
3. The main table contains no UUID, raw enum, correlation id, fingerprint or technical title.
4. Success and failure details are correct: the failure shows the Persian cause of `MONEY_UNIT_UNCONFIRMED`, and the technical section is folded by default. The table does not move when details open, and no secret-shaped text appears.
5. Search and filters cover the full set:
   - the unfiltered total equals the ledger (96);
   - filters by connection, state, kind, reference code, resolved item name and date range all return the expected totals;
   - an unknown kind is refused with `INVALID_INPUT`.
6. Paging: 25 + 7 rows with no overlap, newest first.
7. Direct GraphQL create and update are refused with `…_WRITE_FORBIDDEN`; delete and destroy with `…_REMOVAL_FORBIDDEN`. The row is unchanged, and the register ignores write-shaped input. The limited role (`pilot.b`) gets `PERMISSION_DENIED`.
8. History row count and digest are preserved.
9. Accounting Settings and «پیش‌نیازهای حسابداری» open.
10. The three earlier removed menus stay absent.

Unit tests:
- server: `accounting-sync-history.service.spec.ts` and `quotation-ui.controller.spec.ts`, 27/27;
- app: `accounting-sync-history-panel.test.tsx` 4/4, full app suite 1065 passed.

Server `tsgo` and app typecheck are clean, and oxlint is clean on the changed files.

The script reads the test-user passwords from `CRM129_PILOT_A_PASSWORD` and `CRM129_PILOT_B_PASSWORD`. It contains no credential.

Run 1 of the acceptance script had three test-script defects, fixed before the recorded runs: ZWNJ normalisation in expected strings, and the delete guard's own `…_REMOVAL_FORBIDDEN` code. Runs 2 and 3 passed; run 3 is after the column-width fix.

## Screenshots

- `sync-history-menu.png`: the accounting folder with the new entry.
- `sync-history-main-table.png`: the real owner history (64 records).
- `sync-history-success-details.png` and `sync-history-failure-details.png`: details dialogs on the fixture rows, with the technical section expanded.

## Limits and blockers (no blocker for UAT)

- The date filter uses presets (today, last 7, 30 or 90 days, all time). A custom Jalali date range would need a date-picker decision.
- Records that no longer exist cannot be searched by their former name, because it was never stored. They are found by reference code.
- New operations still store the technical title in `name`. The register resolves names at read time; changing the writers was out of scope.
- The native object page (now labelled «سوابق تبادل اطلاعات حسابداری») is still reachable by URL or search. It is no longer in the menu.
- A limited role without ledger read access sees an honest Persian refusal. Widening access is a role decision.
- No resend or retry action was added. That needs architect approval.

## Final repair (Quotation 0.1.139)

Baseline: architect commit `181eb01c2c2` on `feat/crm129-g040-fast-dev`. Same branch, same worktree, same database and ports. No schema, metadata-object or ledger change.

### Corrections

- **Search without truncation.** Name search no longer collects matching ids in memory. Each entity family adds one SQL subquery, built on the caller's role-scoped repository and passed through `applyRowLevelPermissions()`, and the subquery is embedded in the ledger query as `internalEntityId IN (subquery)`. Each subquery is scoped to its family's kinds, so a document row never matches an item name. Counting, ordering and paging stay in the database. Ordering is `createdAt DESC, id DESC`, which is deterministic on equal timestamps.
- **What search matches.** Item name and SKU, person full name in either order (`CONCAT_WS`), company name, quotation number and name, and the external reference.
- **Permissions on searched fields.** A field joins the search only when the caller can read it. Object denial, field denial and record-level predicates all hide a record's name from search, so search cannot be used to probe restricted names.
- **Connections.**
  - Page rows resolve their connection in one batched read, with no row cap.
  - The connection filter reads a new read-only action, `accounting-sync-history-connections`, which returns only `id`, `name` and `deleted`, never settings or secrets.
  - Deactivated connections are included and labelled «(غیرفعال‌شده)».
  - The list is capped at 500 entries with `hasMore`; when there are more, a name search appears.
- **Unavailable versus deleted.**
  - The register says «حذف‌شده» only when the caller could have seen the record and it is gone.
  - A record hidden by object, field or record permissions is shown as «… (اطلاعات آن برای شما در دسترس نیست)».
  - Person and Company are resolved independently, so either name still shows when the other object is restricted.
- **Technical details.**
  - Correlation id, internal revision and payload fingerprint are returned only to roles with accounting-settings authority (`canUpdateAllSettings`).
  - Other roles receive `technical: null`, and the dialog omits the section.
  - Optional ledger columns are only returned when the role can read them.
- **Validation.**
  - Every input is validated: search (100 characters at most, no control characters), kinds, states, connection id, ISO UTC instants with calendar round-trip, date-range order, page (1–100000, integer) and page size (25/50/100).
  - A malformed value returns `INVALID_INPUT` with the failing field. The page shows a Persian message for each field.
  - Valid requests from the previous version are still accepted.

### Install

- **Server Fast Build:** `nx build twenty-server`, copied into the server and worker containers; health 200. The service hash `b996f07c…4d4ec` is identical in the build output and both containers.
- **Quotation app:** `0.1.139`, installed with `apply --no-delete` using the repository's own CLI.
  - Plan before: 0 to add, 20 to change (logic-function and front-component checksums only), 0 to destroy.
  - Plan after: "No changes".
  - An earlier `apply` attempt with the npm `twenty` CLI had already synced, then stopped at its API-client step because that CLI expects a newer server schema. The rerun with `dev:cli` completed every step.
- **Snapshot** before (`final-snapshot-before.json`) against after (`final-snapshot-after.json`): objects, fields, views, view fields, page layouts, navigation, connections, sync operations, item and party links, quotations, sequence and app variables are identical. Only the installed version changed, from 0.1.138 to 0.1.139.

### Focused verification (`scripts/verify-sync-history-final.cjs`, `final-verification-latest.json`)

The fixtures are all tagged and removed afterwards (0 left):
- 2,500 ledger rows;
- 230 catalog items, one person and one company;
- 206 connections plus one deactivated connection;
- one ledger row and connection in another workspace;
- temporary roles assigned to `pilot.b`, whose original role is restored.

| # | Check | Outcome |
|---|---|---|
| 1 | Search with more than 200 matches | 230 matches over 3 pages, 230 distinct rows, item family only. SKU and reference searches each find 1. |
| 2 | 2,500 rows: filters and date range | Connection 2,290; `FAILED_FINAL` 293; party kinds 687; retryable documents 49; date window 500. Each equals the SQL count. |
| 3 | Full-name customer search | First-last 1, last-first 1, company 1. |
| 4 | Person restricted / Company restricted | Without Person: the person shows as UNAVAILABLE, the company name is shown, person-name search finds 0 and company search 1. Without Company: the reverse. A field-denied SKU is not searchable (0) while item names still are. The Person object itself is refused by GraphQL. |
| 5 | Cross-workspace denial | The other workspace's reference, connection id and connection name each return 0, for the admin and for the restricted role. |
| 5 | Record-level predicates | **BLOCKED_BY_ENTERPRISE_LICENSE (not PASS).** Creating a predicate returns `ROW_LEVEL_PERMISSION_FEATURE_DISABLED`: this instance has no Enterprise RLS entitlement. The only role with stored predicates (`pilot.b`'s) has no ledger read. Existing roles and the licensing mechanism were left unchanged. Evidence kept: unit coverage (a gated subject resolves to UNAVAILABLE, and gated search subqueries carry the predicate) and the live cross-workspace check above. |
| 6 | More than 200 connections | 231 options (207 fixture), `hasMore` false, the deactivated connection flagged, keys `id/name/deleted` only. Name search returns 6. The row on connection 205 is named; rows on the deleted connection are DELETED with their name. |
| 7 | Invalid input and date ranges | 14 malformed requests each return `INVALID_INPUT` with the right field. The previous valid shape is accepted. |
| 8 | Technical-detail authorization | The admin sees the technical keys. The restricted roles get `canViewTechnical: false` and `technical: null` on every row. The browser dialog has no technical section. |
| 9 | Legacy direct URL | `pilot.b` (original role): the register returns `PERMISSION_DENIED`, GraphQL `accountingSyncOperations` returns `FORBIDDEN`, and the browser at `/objects/accountingSyncOperations` shows "Object not shared" with no ledger text. |
| 10 | Read-only | Create, update, delete and destroy through GraphQL are refused for both the admin and the restricted role (`…_WRITE_FORBIDDEN` / `…_REMOVAL_FORBIDDEN`). The row is byte-identical afterwards, and write-shaped register input is ignored. The page offers no write control. |
| 11 | Stable pagination | All 23 pages of the 2,290-row connection, and all 26 pages of the whole 2,564-row register, equal the database order exactly. That includes 1,830 neighbouring pairs with equal timestamps. |
| 12 | Historical preservation | The owner ledger digest `64:da667470…480d` is identical before and after, and the other workspace's ledger count is unchanged. |

Unit and static checks:
- server: `accounting-sync-history.service.spec.ts` and `quotation-ui.controller.spec.ts`, 49/49, `tsgo` clean;
- app: `accounting-sync-history-panel.test.tsx` 8/8, `tsgo` clean;
- oxlint clean on the changed files.

### Licensing limitation and production acceptance requirement

Live record-level verification is `BLOCKED_BY_ENTERPRISE_LICENSE` on this instance. The owner chose to proceed (option A): no existing role or permission was modified, authorization was not bypassed, and the licensing mechanism was not changed.

**Mandatory production acceptance requirement:** if Enterprise record-level rules will be used in production, the live record-level check must pass on an instance with the Enterprise RLS entitlement before that use is accepted. The check is `F05b-record-level-restrictions` in `scripts/verify-sync-history-final.cjs`. It requires that:

- ledger rows outside the predicate are invisible in the register and through the legacy object;
- an item outside the predicate shows as UNAVAILABLE, not deleted;
- that item's name is not searchable.

### Final screenshots

- `final-main-table.png`: the real owner history before any fixture existed.
- `final-search-over-200.png`: 230 matches, page 1 of 10.
- `final-customer-details-admin.png`: full-name result with the technical section, for the settings admin.
- `final-connection-filter.png`: a deactivated connection selected from more than 200 options.
- `final-restricted-details-no-technical.png`: Person-restricted role; the customer is shown as unavailable and there is no technical section.
- `final-restricted-register-refused.png` and `final-restricted-legacy-url.png`: a role without ledger read, refused on the register and on the legacy URL.

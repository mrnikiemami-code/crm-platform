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

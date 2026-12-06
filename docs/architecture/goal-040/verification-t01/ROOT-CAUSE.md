# T01 — Root cause

## Symptom

UI «ذخیره پیش‌نویس» returned HTTP 201 with
`{ success:false, code:"PERMISSION_MISSING" }` and no draft row.

## Cause (exact)

1. `quotation-draft-form` called the logic-function route
   `/s/quotation/save-draft` via `callAppRoute`.
2. That route authenticates with the **application access token**.
3. Nest `QuotationDraftPersistenceService.saveDraft` requires both
   `quotation.edit` **and** a resolvable `roleId` for RLS
   (`unionOf: [roleId]`).
4. `QuotationPermissionService.resolveRoleId` returns `null` for
   `authContext.type === 'application'`.
5. Save was therefore rejected with `PERMISSION_MISSING`
   («quotation draft requires an actor role»), even though the
   application branch grants commercial `quotation.edit`.

This is **not** a stale Server/Worker image gap for the application
permission branch: the running image already had that branch. The
blocker was the **actor identity** on the write path.

## Fix

Route draft save through the existing host session bridge
(`callQuotationRoute` → `POST /rest/quotation/actions` with
`credentials: 'include'`), after adding `save-draft` to
`ALLOWED_QUOTATION_ACTIONS`. The client sends the already-computed
`AtomicSaveRequest` from `buildDraftQuotationSaveRequest(preview.fullPlan)`.

No permission check was weakened. Application-token save remains
unable to obtain `roleId` by design.

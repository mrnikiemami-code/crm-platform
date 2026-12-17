# T09 Real ORM Rollback

Production path: authenticated `POST /rest/quotation/actions` → `accounting-import-apply-items` → worker `prepare-items` → Nest `AccountingItemApplyService.apply` (Workspace ORM transaction).

## S02 Forced mid-batch failure

- Seeded conflicting stable catalog identity for the second selection.
- Applied a 2-item Nest batch.
- Result: `success=false` with `CATALOG_IDENTITY_CONFLICT`.
- Independent SQL: first-row catalog item and link counts unchanged vs before (full transaction rollback).

Evidence: `t09-final-closure-http-latest.json` → `S02-forced-batch-rollback`.

# T09 architect rejection repair — final report

## Stopping condition

**T09_BLOCKED_WITH_EVIDENCE**

## Identity

| Field | Value |
|---|---|
| Required baseline HEAD | `4a529fb083a82dca787f460d4758796057996688` |
| Installed app | `0.1.115` / `INSTALLED` |
| Runtime | `http://localhost:3001` (API `:3002`) |
| Single-workspace flags | `FRONTEND_URL=http://localhost:3001`, `IS_MULTIWORKSPACE_ENABLED=false`, `DEFAULT_SUBDOMAIN=glorious-aqua-whale` |
| Apply-service dist hash | `dc89d4b76c1a4c73` host = server = worker |

## Repairs landed

1. Confirmed/restored permanent localhost origin via existing single-workspace compose overlay (no hosts/subdomain workaround).
2. Removed hardcoded DB password from `verify-t09-pg-atomicity.cjs`; rotated Postgres credential into local `.env` (outside repo); never printed.
3. Consolidated draft price mutations into `PriceListVersionService.applyAccountingDraftPatchesInScope` (same Workspace ORM transaction, role permission, DRAFT-only).
4. Server returns committed `draftVersionReceipts`; UI refuses arbitrary refreshed timestamps between batches.
5. Explicit draft selection only (no automatic first-draft).
6. Read-only Nest `preview-price-transfer` with additions/updates/missing amounts before confirm.
7. Corrected acceptance matrix withdraws unconditional G01–G52 PASS.
8. Fast Build + runtime refresh completed; app `0.1.115` installed (client-gen still fails).

## Still blocked / not claimed as integration PASS

- Nest production-path Workspace ORM apply rollback/concurrency (SQL advisory-lock script remains SIMULATED relative to Nest apply).
- Real concurrent Nest import + draft save/publish races over HTTP.
- Full browser/HTTP inbound-outbound Mock, limited-role, cancel/retry, multi-batch suite.
- Historical quotation / unrelated price / relationship before-after readbacks.
- SDK client-generation (`applicationCoreGraphqlSchema` missing) — **BLOCKED_EVIDENCE**, not PASS.
- T08 visual harness result: see `t08-visual-localhost-repair.log` (must be PASS to claim G03).

## Owner / next

Do not start T10. Do not claim R03 accepted. Continue only on the blocked evidence items above.

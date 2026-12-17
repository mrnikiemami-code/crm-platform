# T09 — Architect rejection repair acceptance matrix

Baseline HEAD required: `4a529fb083a82dca787f460d4758796057996688`  
Installed app after repair: `quotation@0.1.115` / `INSTALLED`  
Evidence root: `docs/architecture/goal-040/verification-t09/`

Legend:
- **PASS** — executed integration / runtime evidence for this repair
- **UNIT** — unit/Vitest/Jest only (not integration PASS)
- **SIMULATED** — disposable or direct-SQL lock/fixture path (not Nest apply path)
- **BLOCKED_EVIDENCE** — mandatory evidence missing or unresolved

| Gate / requirement | Status | Notes |
|---|---|---|
| Localhost origin single-workspace overlay | PASS | `FRONTEND_URL=http://localhost:3001`, `IS_MULTIWORKSPACE_ENABLED=false`, `DEFAULT_SUBDOMAIN=glorious-aqua-whale` on server+worker after recreate |
| Exposed hardcoded DB credential removed | PASS | `verify-t09-pg-atomicity.cjs` uses `db-connection.cjs` only; leaked fallback deleted |
| DB credential rotated | PASS | Postgres role password rotated; `.env` updated outside repo; value never printed |
| Shared draft pricing authority | PASS (source) | `PriceListVersionService.applyAccountingDraftPatchesInScope` used from ItemApply inside same TX |
| Explicit draft selection (no auto first) | PASS (source) | `selectedVersionId` starts null; empty `<option>` required |
| Server draft revision receipts | PASS (source+unit) | Apply outcome returns `draftVersionReceipts`; UI applies only those between batches |
| Read-only price-transfer preview | PASS (source) | Nest `preview-price-transfer` + UI confirmation uses preview counts |
| Direct-SQL rollback as Nest ORM proof | SIMULATED | Live schema advisory-lock script PASS; **not** Nest `AccountingItemApplyService` production-path integration |
| Real concurrent Nest imports / draft publish races | BLOCKED_EVIDENCE | Production lock keys exercised in SQL script only; Nest/HTTP concurrent apply+publish not executed |
| Browser inbound/outbound Mock + limited-role + cancel/retry/multi-batch | BLOCKED_EVIDENCE | Not re-executed as full browser/HTTP suite in this repair |
| Historical quotation / unrelated price / relationship before-after | BLOCKED_EVIDENCE | Not executed as dedicated before/after readback suite |
| T08 12 visual findings on localhost:3001 | see visual log | Harness re-run recorded under `t08-visual-localhost-repair.log` |
| SDK client-generation | BLOCKED_EVIDENCE | Apply installs; client-gen still fails on missing `applicationCoreGraphqlSchema` Query field. Gate is **blocked**, not PASS |
| Fast Build + hash match | PASS | host/server/worker `accounting-item-apply.service.js` = `dc89d4b76c1a4c73…` |
| Prior unconditional G01–G52 PASS claim | WITHDRAWN | Replaced by this corrected matrix |

## Stopping condition

**T09_BLOCKED_WITH_EVIDENCE** — product repairs landed and several environment/security gates PASS, but mandatory Nest ORM integration concurrency, full browser/HTTP acceptance, historical readbacks, and SDK client-gen remain unresolved or unit/simulated only.

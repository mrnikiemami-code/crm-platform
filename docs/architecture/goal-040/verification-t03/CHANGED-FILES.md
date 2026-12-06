# T03 — Changed files

## Product / Nest
- `packages/twenty-server/src/modules/quotation/utils/quotation-draft-totals.util.ts` — Hamilton document-discount recompute
- `packages/twenty-server/src/modules/quotation/services/quotation-pdf.service.ts` — sealed PDF without mandatory live customer
- `packages/twenty-server/src/modules/quotation/utils/__tests__/quotation-draft-totals.util.spec.ts`
- `packages/twenty-server/src/modules/quotation/services/__tests__/quotation-pdf.service.spec.ts`

## App / Money Domain
- `packages/twenty-apps/internal/quotation/src/domain/money/__tests__/document-discount-and-payable.test.ts` — 53273 IRR vector
- `packages/twenty-apps/internal/quotation/scripts/generate-t03-payload.ts`
- `packages/twenty-apps/internal/quotation/scripts/verify-t03-financial-pdf-runtime.cjs`

## Evidence / ledger
- `docs/architecture/goal-040/verification-t03/*`
- `docs/architecture/CRM-ARCHITECT-RECOVERY.md`
- `docs/architecture/goal-040/CRM-129-GOAL-040-20-TASK-EXECUTION-ROADMAP.md`

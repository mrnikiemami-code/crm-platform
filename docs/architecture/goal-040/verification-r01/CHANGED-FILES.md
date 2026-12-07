# R01 final closure — changed files

## Product

- `packages/twenty-front/.../quotationRegisterInvalidation.ts` — recognize register by `name === 'accounting-documents'` as well as universal id
- `packages/twenty-front/.../FrontComponentRenderer.tsx` — subscribe/remount using name + metadata universal id
- `packages/twenty-front/.../quotationRegisterInvalidation.test.ts` — coverage for name identity
- `packages/twenty-apps/internal/quotation/.../quotation-draft-form.tsx` — scroll empty issuer into view after hydrate
- `packages/twenty-server/.../quotation-ui.service.ts` — map `issuerLegalName` → `issuerLabel` on document list
- `packages/twenty-server/.../quotation-ui.service.spec.ts` — expect issuer label from legal name

## Evidence / harness

- `docs/architecture/goal-040/verification-r01/verify-r01-final-closure.cjs`
- `docs/architecture/goal-040/verification-r01/r01-final-results.json`
- `docs/architecture/goal-040/verification-r01/FINAL-CLOSURE-TEST-RESULTS.md`
- `docs/architecture/goal-040/verification-r01/ROOT-CAUSE.md`
- screenshots `r01-final-*.png`, run logs

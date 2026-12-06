# T02 — Changed files

| File | Why |
|---|---|
| `packages/twenty-server/.../quotation-revision.service.ts` | Pre-insert `readSealedQuotation` fail-closed before writing a seal |
| `packages/twenty-server/.../quotation-revision.service.spec.ts` | Cover UNIT_MAPPING refusal + seal happy path (9/9) |
| `packages/twenty-apps/internal/quotation/src/objects/quotation-revision.object.ts` | Document SDK NOT NULL limitation; keep `{}` / nullable `issuedAt` with Nest+GraphQL authority |
| `packages/twenty-apps/internal/quotation/scripts/dev-exercise-crm129-revision-seal.cjs` | Positive fixture: resolve active unit + `unitRecordId`/`unitCode` |
| `packages/twenty-apps/internal/quotation/scripts/verify-t02-issuance-runtime.cjs` | Session issuance gate T02-01…14 |
| `docs/architecture/goal-040/verification-t02/*` | Evidence pack |
| Roadmap + Architect Recovery | Ledger / STOP |

No parallel issuance engine, storage model, or API. No Docker rebuild.
No migration (unnecessary; live data already non-empty / non-null).

# T01 — Changed files

## Original fix (`672eaf31219`)

| File | Why |
|---|---|
| `packages/twenty-front/.../quotationRouteAllowList.ts` | Allow `save-draft` on user-session host bridge |
| `packages/twenty-front/.../quotationRouteAllowList.test.ts` | Assert allow-list includes `save-draft` |
| `packages/twenty-apps/internal/quotation/src/components/quotation-draft-form.tsx` | Session `callQuotationRoute` + atomic plan |

## Architect audit closure (this tip)

| File | Why |
|---|---|
| `packages/twenty-apps/internal/quotation/scripts/verify-t01-draft-save-runtime.cjs` | Harden T01-05/07/08/10/11, tamper check, no hardcoded secrets |
| `docs/architecture/goal-040/verification-t01/*` | Evidence + SECURITY-CREDENTIALS |
| Roadmap + Architect Recovery | Ledger / recovery status |

No parallel API, form, or permission service. No Docker rebuild.

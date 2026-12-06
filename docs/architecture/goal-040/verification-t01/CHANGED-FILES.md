# T01 — Changed files

| File | Why |
|---|---|
| `packages/twenty-front/.../quotationRouteAllowList.ts` | Allow `save-draft` on the user-session host bridge |
| `packages/twenty-front/.../quotationRouteAllowList.test.ts` | Assert allow-list includes `save-draft` |
| `packages/twenty-apps/internal/quotation/src/components/quotation-draft-form.tsx` | Save via `callQuotationRoute` + atomic plan instead of app-token logic function |
| `packages/twenty-apps/internal/quotation/scripts/verify-t01-draft-save-runtime.cjs` | Real-UI / HTTP / DB harness for T01-01…12 |
| `docs/architecture/goal-040/verification-t01/*` | Evidence pack |
| `docs/architecture/goal-040/CRM-129-GOAL-040-20-TASK-EXECUTION-ROADMAP.md` | Ledger status |
| `docs/architecture/CRM-ARCHITECT-RECOVERY.md` | Recovery note |

No parallel API, form, or permission service was introduced.

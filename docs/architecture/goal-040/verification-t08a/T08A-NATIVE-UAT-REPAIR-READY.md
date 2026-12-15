# T08-A — READY_FOR_OWNER_UAT (native repair)

- Branch: `feat/crm129-g040-fast-dev`
- Architect authorization SHA: `63c9bc1c03939e92c1570ac33c56bbd495b2a3fa`
- Quotation app: `0.1.107` applied on `dev-crm129` (plan after apply: No changes)
- Fast Dev: host `nx build twenty-server` + `docker cp` into `twenty-server-1` / `twenty-worker-1` (no Docker image rebuild)
- Front: Vite `http://localhost:3001`

## Repair applied

- Removed standalone Prices navigation (`86fba6c7-8983-42dd-9423-8288c262a421`)
- Price object UI read-only; list validity dates / prices / versions relations non-editable in native forms
- Direct GraphQL `createPrice` / `deletePrice` / `deletePrices` refused for Admin (`PRICE_WORKSPACE_REQUIRED` / `PRICE_UNSAFE_OPERATION`)
- INDEX views reconciled: legacy `validFrom` / `validTo` / `isDefault` / `prices` / `versions` columns hidden; Redis view-field cache flushed

## Browser gate

Harness: `packages/twenty-apps/internal/quotation/scripts/verify-t08a-native-uat-repair.cjs`  
Evidence: `docs/architecture/goal-040/verification-t08a/repair-1797345257125/`

| Check | Result |
|---|---|
| Nav destroyed (SQL) | PASS |
| INDEX legacy columns hidden (SQL) | PASS |
| No standalone Prices nav | PASS |
| List index columns (name/currency/code/active + system) | PASS — no validity/default/relation headers |
| Create form — no legacy date inputs | PASS |
| Versioned workspace opens | PASS |
| Prices index — no delete menuitem | PASS |
| Admin GraphQL delete/create rejected; row intact | PASS |

Owner path: Catalog → فهرست‌های قیمت → permanent list → «مدیریت قیمت‌ها» / versioned workspace.  
Example: `http://localhost:3001/object/priceList/b2ab658c-7972-4a81-9ae8-3e38cbd93ff2`

Stop for owner UAT. No redesign. No T08-B/T09 expansion.

# T08-A — READY_FOR_REAL_OWNER_UAT

- Branch: `feat/crm129-g040-fast-dev`
- Base authorization SHA: `802e34c37d35e03abc088862a83c601c8be984a0`
- Quotation app: `0.1.106` INSTALLED on `dev-crm129`
- Runtime image (unchanged): `twenty-dev/crm129:1c6346fb7343d8ad154f70406e80f6c91628e97c` with Fast Dev `docker cp` of host `twenty-server/dist`
- Front: Vite `http://localhost:3001`
- API: `http://localhost:3002` healthz ok

## Delivered

- Stable `priceList` identity retained; new `priceListVersion` object; prices attach to versions
- Native workspace replaces one-row membership editor (approved bulk + version chrome)
- Actions: workspace load/migrate, create draft (copy/empty), bulk save, publish with interval plan, history/read-only lock
- Resolution prefers published version covering the UTC day; legacy per-price dates only until a list is migrated
- Customer/accounting maps still store the permanent list id

## Migration evidence (IRR-DEFAULT)

- List `b2ab658c-7972-4a81-9ae8-3e38cbd93ff2`
- Classification `COMPATIBLE_DISJOINT_LABELS` (369 open + 9 dated `2026-11-29`, 0 overlapping items)
- Result: 1 published version, 378 prices attached; list id and accounting-connection counts unchanged

## Tests

- R02 harness `verify-r02-owner-readiness.cjs`: **13/13** (evidence under `verification-r02-owner-readiness/`)
- Persistence smoke `verify-t08a-version-persistence.cjs`: migrate → draft copy → save → publish → history → locked (**EXIT 0**)
- Focused Jest/Vitest for version policy/service/API/parser (previously green on this branch)

## Owner URL

Open any price list, e.g.  
`http://localhost:3001/object/priceList/b2ab658c-7972-4a81-9ae8-3e38cbd93ff2`  
Use tab/workspace «قیمت‌ها» or command «مدیریت قیمت‌ها». Login: Continue with Email (prefilled).

Stop for real owner UAT. No T08-B/T09 expansion.

# T09 — Security / permission regression

| Gate | Status | Evidence |
|---|---|---|
| G36 limited-role / unauthorized API | PASS (unit) | `AccountingItemApplyService` refuses non-user / missing `accountingConnection` settings authority before any transaction |
| G47 no real Asan writes | PASS | Writer asserts `adapterId === 'mock'`; live import remains `ASAN_LIVE_IMPORT_NOT_APPROVED` |
| G15 stale dataset/adapter | PASS (policy) | `resolveDraftPriceTargets` → `ACCOUNTING_CONNECTION_CHANGED` |
| G14 stale mapping revision | PASS (policy+unit) | `PRICE_TIER_MAPPING_CHANGED` |
| Temporary unversioned prohibition | PASS | `applyPrices:true` without valid `draftPriceTransferRequest` → `PRICE_VERSION_TARGET_REQUIRED` with zero writes |

No live Asan credentials exercised. Mock only.

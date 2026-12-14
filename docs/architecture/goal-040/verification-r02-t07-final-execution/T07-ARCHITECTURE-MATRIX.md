# T07 ARCHITECTURE MATRIX — final execution

| # | Criterion | Result | Evidence |
|---|-----------|--------|----------|
| 1 | Mandatory independent mapping revision | PASS | SHA-256 `mappingRevision` on get; nonce on save (`accounting-connection-authority.service.ts`) |
| 2 | Successful save changes revision | PASS | Sequential save `9d7e00…` → `1db396…` (`raw/concurrent-and-preview.json`) |
| 3 | Concurrent same-revision cannot overwrite | PASS | Promise.all: winners=1, loser `PRICE_TIER_MAPPING_CHANGED` (DB-backed REST) |
| 4 | Missing revision rejected | PASS | `INVALID_INPUT` |
| 5 | Stale revision rejected | PASS | `PRICE_TIER_MAPPING_CHANGED` |
| 6 | Dataset/source identity invalidation | PASS | wrong dataset/adapter → `ACCOUNTING_CONNECTION_CHANGED` |
| 7 | Currency sample from actual source dataset | PASS | Import page row `1001` `priceUnits=450000` `mock-cat6-v1` then preview |
| 8 | Preview read-only commercial state | PASS | catalog/price/priceList fingerprints identical before/after preview |

Additional: currency mismatch refused; unavailable price list refused; jest 27/27.

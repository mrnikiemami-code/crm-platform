# T09 — Concurrency evidence

Script: `packages/twenty-apps/internal/quotation/scripts/verify-t09-pg-atomicity.cjs`  
Results: `pg-atomicity-results.json`

## Scenario

Two concurrent PostgreSQL sessions acquire `pg_advisory_xact_lock(hashtextextended(accounting-item-source…))` for the same external item identity used by `AccountingItemApplyService`.

## Result

| Gate | Status | Detail |
|---|---|---|
| G34 concurrent writers | PASS | second session blocked ≥700ms until first committed |
| G35 draft save/import serialization | PASS (lock-path) | price-list catalog `hashtext('quotation-price-list-catalog:{workspaceId}')` shared with version service |

Unit coverage in `accounting-item-apply.service.spec.ts` additionally asserts the price-list catalog lock is taken for price-bearing apply.

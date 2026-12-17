# T09 — Transaction rollback evidence

Script: `packages/twenty-apps/internal/quotation/scripts/verify-t09-pg-atomicity.cjs`  
Workspace schema: `workspace_aemygqnvl0yhlv0fg3qwjt525`  
Results: `pg-atomicity-results.json`

## Method

1. Begin a real PostgreSQL transaction on the existing Dev database.
2. Acquire the production lock keys used by `AccountingItemApplyService` (`quotation-price-list-catalog:{workspaceId}` then sorted item identity advisory locks).
3. Insert catalog item, price list, draft version, versioned price row (`priceListVersionId` set, `validFrom`/`validTo` null), and accounting link against an existing Mock connection FK.
4. Force `SELECT 1/0` and roll back.
5. Read back fixture IDs — all counts must be zero.

## Result

| Gate | Status | Detail |
|---|---|---|
| G32 forced mid-batch failure | PASS | rollback after item/price/link inserts |
| G33 no orphans | PASS | zero remaining fixture rows |

Disposable-table suites remain historical; this run uses the live workspace tables with isolated fixture IDs that are cleaned up after the commit-path proof.

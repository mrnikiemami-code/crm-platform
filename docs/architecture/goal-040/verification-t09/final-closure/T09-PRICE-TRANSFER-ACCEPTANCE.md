# T09 Targeted Price Transfer Acceptance

Suite: `packages/twenty-apps/internal/quotation/scripts/verify-t09-price-transfer-acceptance.cjs`
Results: `t09-price-transfer-latest.json` (timestamped copies alongside) · log: `price-transfer-run.log`.

Every gate runs through the authenticated production path `POST /rest/quotation/actions`, then the Nest
`AccountingItemApplyService` inside one Workspace ORM transaction. Database state is read back independently with SQL
on the existing dev database. The target is the RIAL Mock connection `8343ab54-…`. Fixture price lists, versions and
items are isolated, and the suite hard-deletes the items it created. Owner catalog items are only link targets.

Exit 0 and `T09_PRICE_TRANSFER_ACCEPTANCE_OK`: P01–P10 all PASS.

| Requested gate | Suite gate | Result | What was proven |
|---|---|---|---|
| 1. Mock tier mappings and writable draft destinations | P01 | PASS | Two fixture price lists with DRAFT versions. Mapping `SellPrice` and `SalesPrice#1` saved through `accounting-connection-price-tier-mappings-save` with the expected adapter version, dataset binding and mapping revision. `wrotePrices=false`. |
| 2. Multi-item, multi-tier inbound | P02 | PASS | Items 1001 and 1002, two tiers each. SQL readback: sell `450000.000000` / `2000000.000000`, sales `420000.000000` / `1850000.000000`. Version IDs, link IDs (`LINKED`) and the two server receipts match the DB. A pre-seeded stale member row was updated in place. An unrelated seeded draft row and the CRM-owned item identity are unchanged. No duplicate memberships. |
| 3. Failure after real price writes rolls back | P03 | PASS | A mismatched-price-list row on the second item makes the second sell patch fail after the first item's writes. Result `PRICE_VERSION_SAVE_FAILED`. Link, sell and sales counts for the first item are 0 and the draft digest is identical. |
| 4. Import vs draft save and publication | P04 | PASS | Import vs save with the same `expectedUpdatedAt`: exactly one succeeds, the loser gets `PRICE_VERSION_STALE` and leaves no link. Import vs publish: exactly one wins. If publish wins, the version is `PUBLISHED` and its price-row count is unchanged. If import wins, the loser gets `PRICE_VERSION_STALE`. A later save on a published version gets `PRICE_VERSION_LOCKED`. |
| 5. Read-only price preview | P05 | PASS | `accounting-import-preview-price-transfer` with a valid two-target draft request. `wrotePrices=false`, `wroteCatalog=false`. Draft digests, both draft `updatedAt` values and the IRR, quotation and revision digests are unchanged. |
| 6. Actual published-version rejection | P06 | PASS | A published fixture version used as the destination → `PRICE_VERSION_LOCKED`, no link created. Not skipped. |
| 7. 26-item preview and transfer in 25+1 | P07 | PASS | Preview of 25 then 1: zero writes and unchanged draft revision. Apply of 25 → 25 prices, server receipt. Replaying the stale receipt → `PRICE_VERSION_STALE`. Apply of the +1 batch with the server receipt → 1 price. 26 links in total. Catalog pagination is not used as evidence. 26 free priced rows exist because the suite creates the missing remote rows through production outbound CREATE on isolated numeric-SKU items. |
| 8. Outbound price-only update | P08 | PASS | Outbound CREATE persists an `accountingItemLink` (non-empty id and external id; this required a defect fix, see below). Remote readback: price 1500, name, code. After a local rename, a stale `observedRemoteVersion` → `CONFLICT_REMOTE_CHANGED` with no write and no update operation. The price-only update → `UPDATE_PRICES`; remote price 1750; name, code and sales tiers unchanged. The link id is unchanged. An identical replay → `ALREADY_SUCCEEDED`, with one operation, one link and one remote item. |
| 9. Unrelated and historical data unchanged | P09 | PASS | Before/after digests: IRR-DEFAULT versions; known quotation; all its revisions; accounting `priceGroupMappings`; quotation and quotation-line `selectedPriceListId`; every price row and version of every non-fixture price list. All identical. |
| Refusal matrix | P10 | PASS | Stale draft revision, stale mapping revision, stale adapter version, stale dataset binding, no implicit default list, missing amount, 26-selection capacity, duplicate source tier, unsupported tier, currency-mismatched destination (refused at mapping) and an already-effective published version. Each apply refusal is checked against a zero-write snapshot. |

## Defects found and fixed during this task

1. **`ACCOUNTING_CONNECTION_CHANGED` on every priced request** (`accounting-price-draft-target.policy.ts`). An empty stored
   dataset binding was compared with the null binding the client confirms. The policy now normalizes a blank
   `adapterVersion` and `datasetBindingId` to null before comparing. A unit test covers both the match and the mismatch.
2. **Outbound CREATE never persisted the link** (`accounting-outbound.service.ts`, app `0.1.117`). After a successful vendor
   create, no `accountingItemLink` was written, so the next push was another CREATE. The service now creates the link and
   fails the operation as retryable if the link is not confirmed. An outbound service test covers this.
3. **Suite hygiene.** Earlier cleanup soft-deleted items that still held their SKU and stable id. That exhausted the Mock free-row
   pool across reruns and soft-deleted two owner items; the owner items were restored. Cleanup now hard-deletes only items the run
   created. The legacy HTTP suite now uses the RIAL connection, which has the larger free pool. The localhost smoke waits for
   hydration instead of a fixed 800 ms.

## Independence and limits

- All counts, amounts, version IDs and links come from direct SQL, not from API responses alone.
- The 26-item run writes only to fixture drafts. The owner items it links are not modified (identity digest in P02).
- P03 forces failure with a fixture row. It does not patch production code, so the failure is real ORM rollback.
- Historical closed-range published versions cannot be created through the product (publish refuses past start dates), so
  that refusal is covered by the same state check and unit tests only (see G12 in the matrix).
- A browser-driven selected or bulk price transfer was not executed; see G50 in the matrix.

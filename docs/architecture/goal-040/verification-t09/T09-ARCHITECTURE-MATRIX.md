# T09 — Architecture matrix

Baseline: `903d3c7cda8b3d1646a2449fb639a9a87b570859`  
Branch: `feat/crm129-g040-fast-dev`  
App: `quotation@0.1.114`

| Area | Contract reused | Implementation |
|---|---|---|
| Explicit draft destinations | `accounting-price-draft-target.policy.ts` | `parseDraftPriceTransferRequest`, `resolveDraftPriceTargets`, `planDraftPricePatches` |
| Mapping revision | `price-tier-mapping.util.ts` `priceTierMappingRevision` | Shared with T07 settings authority; stale revision refused |
| Atomic inbound writer | `AccountingItemApplyService` | Version-aware path replaces temporary prohibition only when a valid draft transfer request is present |
| Dispatch | `AccountingOperationDispatchService` | Passes `draftPriceTransferRequest` into Nest apply; worker still prepares trusted plan only |
| Worker preparation | `prepareItemImport` | Attaches exact `tiers[]` via `collectObservedTierAmounts` + `asanUnitsToCrmMicros` |
| Lock order | connection → currency → unit → price-list catalog → sorted item keys | Preserved; price-list catalog lock acquired only for price-bearing batches |
| Draft semantics | `PriceListVersionService` / `BULK_PRICE_ROW_LIMIT=2000` | Insert/update memberships in selected draft; `priceListVersionId` set; `validFrom`/`validTo` null; no publish |
| BASE mapping | T07 | Still not reinterpreted as a list destination; missing PRICE_LIST destinations refuse transfer |
| Outbound | existing `previewItemPush` / `executeItemPush` + Mock adapter | Nest/worker contracts preserved; Mock catalog durable via workspace KV (`mock-durable-catalog`) keyed by connectionId |
| UI modes | catalog section | «انتقال کالا بدون قیمت» and «انتقال کالا همراه با قیمت» with explicit draft pickers |

No parallel catalog/pricing/accounting architecture introduced.

# T04 focused tests / typecheck (pre-runtime)

- HEAD: `c444cb990a5fbfd1290508ef957d8de599e9ccae`
- `catalog-base-price-write-guard.service.spec.ts`: **18/18 PASS**
- quotation vitest `catalog-upsert` + `quotation-persist`: **12/12 PASS**
- `tsgo` twenty-server: PASS
- `tsgo` / `yarn typecheck` quotation: PASS

SDK plan (additive only): **10 to add, 4 to change, 0 to destroy** — creates `basePriceExact` / `basePriceCurrencyCode` field metadata, view fields, form widgets; updates `save-catalog-item`, `catalog-item-form`, related checksums. See `sdk-plan.txt`.

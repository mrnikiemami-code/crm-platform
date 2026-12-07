# T04 rollback

1. Redeploy prior image `twenty-dev/crm129:e811f30444c5d8b7d1635bd8468fa85a36595a5e` via CRM129 compose overlays if needed.
2. Do not drop `basePriceExact` / `basePriceCurrencyCode` columns or delete populated prices.
3. Soft-deleted harness CatalogItem rows use name prefix `T04-`.

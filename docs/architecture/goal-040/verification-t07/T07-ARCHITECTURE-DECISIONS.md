# T07 — Architecture decisions

1. **Storage in `financialSettings.priceTierMappings`**  
   Avoids a new SDK/metadata field and migration. Nested JSON keeps mappings with the connection record that already owns currency/tax settings. Merge helper preserves unrelated financialSettings keys on ordinary connection save.

2. **No parallel pricing model**  
   Destinations are only CRM base price or existing `PriceList` rows. Validation requires active IRR lists (canonical commercial currency for this workspace path).

3. **No inference**  
   Unknown source kinds mark `review-required`. Missing vs explicit zero are distinct in preview. Duplicate source→destination conflicts reject the document. No default PriceList assignment.

4. **Preview is read-only**  
   Preview resolves sample/mock amounts and optional current CRM values when authorized; returns write flags always false. Catalog transfer remains T09.

5. **Localhost single-workspace**  
   Dev-only compose overlay disables multi-workspace host rewriting while preserving production multi-workspace code paths and the existing workspace id/subdomain binding.

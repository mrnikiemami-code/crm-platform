# T07 ARCHITECTURE MATRIX

| ID | Defect | Result | Fix location |
|----|--------|--------|--------------|
| ARCH-01 | Hardcoded preview values | PASS | Removed fiction defaults; `SAMPLE_REQUIRED` without observation |
| ARCH-02 | Stale mappings after dataset change | PASS | `isPriceTierMappingBindingStale`; invalidate on bind/version bump |
| ARCH-03 | Optional version / overwrite | PASS | Mandatory expected adapter version (non-empty) + dataset binding id; exclusive lock |
| ARCH-04 | Validity-date enforcement | PASS | List filter + `normalizePriceValidity` on pricingDay |
| ARCH-05 | Assumed IRR source currency | PASS | `readConnectionCommercialCurrency`; refuse when unknown |
| ARCH-06 | Permission bypass on settings reads | PASS | User get/preview uses `unionOf:[role]` for connection |
| ARCH-07 | CRM price selection incomplete | PASS | Preview CRM amounts via `resolveQuotationCatalogPrice` |
| ARCH-08 | Read-only preview proof | PASS | Jest asserts no catalog/price writes; SQL commercial fingerprint recorded |

Tests: accounting-connection-authority.service.spec.ts (26), price-tier-mapping.util.spec.ts (3).

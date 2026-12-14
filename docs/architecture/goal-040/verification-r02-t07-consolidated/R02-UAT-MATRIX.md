# R02 UAT MATRIX

| ID | Defect | Result | Evidence |
|----|--------|--------|----------|
| UAT-01 | Persian digits in base price | PASS | Create form accepted `۲۵۰٬۰۰۰` → stored `250000.000000`; display uses `formatExactPriceForDisplay` |
| UAT-02 | Thousands separators | PASS | Grouping via `formatExactAmountInput` / display helper |
| UAT-03 | Catalog currency selector | PASS | Form showed `ریال ایران`; mutation sent `basePriceCurrencyCode: IRR` |
| UAT-04 | Catalog item creation | PASS | GraphQL 200 + SQL row `R02CAT-1797260100` |
| UAT-05 | Price-list currency selector | PASS | Form showed `ارز` / `ریال ایران` (DOM text) |
| UAT-06 | Price-list creation | PASS | SQL `code=12544`, `currencyCode=IRR`, id `3b5cc2ed-…` |
| UAT-07 | Visible save errors | PASS | Architect toast path + settlement keep-draft (`SidePanelRecordCreationFormPage`) |
| UAT-08 | Create unlock/retry | PASS | `submittingRef` + finally unlock; settle lock; native company showed saving then success |

Persistence: `raw/persistence-verify.txt`
